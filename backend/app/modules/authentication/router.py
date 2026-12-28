from __future__ import annotations

import uuid

from fastapi import APIRouter, BackgroundTasks, Depends, File, Request, UploadFile
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.exceptions import EmailTakenError, OtpDeliveryError, error_content
from app.core.rate_limit import AUTH_LIMIT, OTP_REQUEST_LIMIT, OTP_VERIFY_LIMIT, limit_by_ip
from app.integrations.email.factory import get_email_provider
from app.integrations.sms.factory import get_sms_provider
from app.integrations.storage.service import StorageService, get_storage_service
from app.modules.authentication.account_deletion import AccountDeletionService
from app.modules.authentication.dependencies import get_current_chef
from app.modules.authentication.schemas import (
    AccountDeletionCodeResponse,
    AccountDeletionConfirm,
    AccountDeletionResponse,
    OtpRequestResponse,
    OtpRequestSchema,
    OtpVerifySchema,
    RefreshRequest,
    TokenResponse,
)
from app.modules.authentication.service import SMS_FAILED_MESSAGE, AuthenticationService
from app.modules.chefs.models import Chef
from app.modules.chefs.repository import ChefRepository
from app.modules.chefs.schemas import (
    ChefProfileResponse,
    ChefProfileUpdateRequest,
    PushTokenRequest,
)
from app.shared.image_upload import read_image, store_image
from app.shared.locale_defaults import get_locale_defaults_from_phone


class LocaleDefaultsResponse(BaseModel):
    """Auto-detected locale defaults from phone country code (Phase 3)."""

    country: str
    currency: str
    timezone: str
    needs_timezone_confirmation: bool


router = APIRouter(prefix="/auth", tags=["authentication"])


def _get_service(
    background: BackgroundTasks,
    db: AsyncSession = Depends(get_db),
) -> AuthenticationService:
    return AuthenticationService(
        db=db,
        sms=get_sms_provider(),
        email=get_email_provider(),
        defer=background.add_task,
    )


@router.post(
    "/otp/request",
    response_model=OtpRequestResponse,
    status_code=200,
    dependencies=[Depends(limit_by_ip(OTP_REQUEST_LIMIT))],
)
async def request_otp(
    body: OtpRequestSchema,
    request: Request,
    background: BackgroundTasks,
    service: AuthenticationService = Depends(_get_service),
) -> OtpRequestResponse | JSONResponse:
    """Send a sign-in code. The answer is the same whether or not the number has an account.

    When the SMS provider refused the code, every number gets OTP_DELIVERY_FAILED (503). The
    answer is returned, not raised, so the challenge is saved: a copy emailed to the account's
    saved address (sent after this answer) stays valid.
    """
    dispatch = await service.request_otp(body.phone_number)
    if not dispatch.channels:
        request_id = request.headers.get("X-Request-ID", str(uuid.uuid4()))
        error = OtpDeliveryError(SMS_FAILED_MESSAGE)
        return JSONResponse(
            status_code=error.status_code,
            content=error_content(error, request_id),
            background=background,
        )
    return OtpRequestResponse(
        message="OTP sent successfully.",
        expires_in_seconds=dispatch.expires_in_seconds,
        channels=dispatch.channels,
    )


@router.post(
    "/otp/verify",
    response_model=TokenResponse,
    status_code=200,
    dependencies=[Depends(limit_by_ip(OTP_VERIFY_LIMIT))],
)
async def verify_otp(
    body: OtpVerifySchema,
    service: AuthenticationService = Depends(_get_service),
) -> TokenResponse:
    return await service.verify_otp_and_authenticate(body.phone_number, body.code)


@router.post(
    "/token/refresh",
    response_model=TokenResponse,
    status_code=200,
    dependencies=[Depends(limit_by_ip(AUTH_LIMIT))],
)
async def refresh_token(
    body: RefreshRequest,
    service: AuthenticationService = Depends(_get_service),
) -> TokenResponse:
    return await service.refresh_tokens(body.refresh_token)


@router.post("/logout", status_code=200)
async def logout(
    body: RefreshRequest,
    service: AuthenticationService = Depends(_get_service),
) -> dict[str, str]:
    await service.logout(body.refresh_token)
    return {"message": "Logged out."}


@router.get("/me", response_model=ChefProfileResponse)
async def get_me(
    current_chef: Chef = Depends(get_current_chef),
) -> ChefProfileResponse:
    return ChefProfileResponse.model_validate(current_chef)


@router.patch("/me", response_model=ChefProfileResponse)
async def update_me(
    body: ChefProfileUpdateRequest,
    current_chef: Chef = Depends(get_current_chef),
    db: AsyncSession = Depends(get_db),
) -> ChefProfileResponse:
    """Update the authenticated chef's profile.

    Only fields sent in the body change; a field sent as null is cleared (for example
    restaurant_id on disconnect). Before round 3 this saved only name, email and locale and
    silently dropped the rest, so onboarding_completed_at was never stored and the app
    restarted onboarding at every sign-in.
    """
    changes = body.model_dump(exclude_unset=True)
    if "name" in changes:
        name = (changes["name"] or "").strip()
        current_chef.name = name or None
    if "email" in changes:
        email = (changes["email"] or "").strip().lower() or None
        if email is not None and email != (current_chef.email or "").lower():
            # Sign-in codes also go to this address: one account per email.
            other = await ChefRepository(db).get_by_email(email)
            if other is not None and other.id != current_chef.id:
                raise EmailTakenError()
        current_chef.email = email
    if changes.get("preferred_locale"):
        current_chef.preferred_locale = changes["preferred_locale"]
    if changes.get("language"):
        # The chosen language also drives the locale used by AI and speech.
        current_chef.language = changes["language"]
        current_chef.preferred_locale = changes["language"]
    if "country" in changes:
        current_chef.country = changes["country"].upper() if changes["country"] else None
    if "tin" in changes:
        current_chef.tin = (changes["tin"] or "").strip() or None
    if "restaurant_id" in changes:
        current_chef.restaurant_id = changes["restaurant_id"] or None
    if "restaurant_name" in changes:
        current_chef.restaurant_name = (changes["restaurant_name"] or "").strip() or None
    if changes.get("onboarding_completed_at"):
        # Onboarding is completed once; a later null does not reopen it.
        current_chef.onboarding_completed_at = changes["onboarding_completed_at"]
    if changes.get("ai_disclosure_accepted_at") and current_chef.ai_disclosure_accepted_at is None:
        # Recorded once (the first time the notice was accepted); never cleared from the app.
        current_chef.ai_disclosure_accepted_at = changes["ai_disclosure_accepted_at"]
    repo = ChefRepository(db)
    await repo.update(current_chef)
    return ChefProfileResponse.model_validate(current_chef)


@router.put("/me/photo", response_model=ChefProfileResponse)
async def upload_my_photo(
    file: UploadFile = File(...),
    current_chef: Chef = Depends(get_current_chef),
    db: AsyncSession = Depends(get_db),
    storage: StorageService = Depends(get_storage_service),
) -> ChefProfileResponse:
    """Save the chef's photo (JPEG, PNG or WebP, at most 1 MB) and return the profile."""
    data = await read_image(file)
    current_chef.photo_url = await store_image(storage, data, "chefs")
    await ChefRepository(db).update(current_chef)
    return ChefProfileResponse.model_validate(current_chef)


@router.delete("/me/photo", response_model=ChefProfileResponse)
async def remove_my_photo(
    current_chef: Chef = Depends(get_current_chef),
    db: AsyncSession = Depends(get_db),
) -> ChefProfileResponse:
    """Remove the chef's photo; the app shows the initial again."""
    current_chef.photo_url = None
    await ChefRepository(db).update(current_chef)
    return ChefProfileResponse.model_validate(current_chef)


@router.put("/me/push-token", status_code=200)
async def register_push_token(
    body: PushTokenRequest,
    current_chef: Chef = Depends(get_current_chef),
    db: AsyncSession = Depends(get_db),
) -> dict[str, str]:
    """Register or update the Expo push token for the authenticated chef."""
    current_chef.expo_push_token = body.token
    repo = ChefRepository(db)
    await repo.update(current_chef)
    return {"message": "Push token registered."}


@router.post("/me/deletion/code", response_model=AccountDeletionCodeResponse)
async def send_account_deletion_code(
    current_chef: Chef = Depends(get_current_chef),
    db: AsyncSession = Depends(get_db),
) -> AccountDeletionCodeResponse:
    """Send a code by SMS to the account's own number to confirm its deletion (S6).

    A sign-in code cannot be used for this, and this code cannot sign in.
    """
    expires = await AccountDeletionService(db, get_sms_provider()).send_code(current_chef)
    return AccountDeletionCodeResponse(message="Code sent.", expires_in_seconds=expires)


@router.post("/me/deletion", response_model=AccountDeletionResponse)
async def confirm_account_deletion(
    body: AccountDeletionConfirm,
    current_chef: Chef = Depends(get_current_chef),
    db: AsyncSession = Depends(get_db),
) -> AccountDeletionResponse:
    """Delete the account after a grace period (S6, assumption D4).

    Every sign-in of the account ends now. Signing in again with a code before
    ``deletion_due_at`` cancels the deletion; after it the personal data is removed.
    """
    scheduled = await AccountDeletionService(db, get_sms_provider()).confirm(
        current_chef, body.code
    )
    return AccountDeletionResponse(
        deletion_due_at=scheduled.deletion_due_at, grace_days=scheduled.grace_days
    )


@router.get("/me/locale-defaults", response_model=LocaleDefaultsResponse | None)
async def get_my_locale_defaults(
    current_chef: Chef = Depends(get_current_chef),
) -> LocaleDefaultsResponse | None:
    """
    Get suggested country, currency and timezone from the chef's phone number (Phase 3).
    Returns null if the country is not supported or phone number is invalid.
    """
    if not current_chef.phone_number:
        return None

    defaults = get_locale_defaults_from_phone(current_chef.phone_number)
    if not defaults:
        return None

    return LocaleDefaultsResponse(
        country=defaults.country,
        currency=defaults.currency,
        timezone=defaults.timezone,
        needs_timezone_confirmation=defaults.needs_timezone_confirmation,
    )
