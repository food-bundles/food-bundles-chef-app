from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.integrations.sms.factory import get_sms_provider
from app.modules.authentication.dependencies import get_current_chef
from app.modules.authentication.schemas import (
    OtpRequestResponse,
    OtpRequestSchema,
    OtpVerifySchema,
    RefreshRequest,
    TokenResponse,
)
from app.modules.authentication.service import AuthenticationService
from app.modules.chefs.models import Chef
from app.modules.chefs.repository import ChefRepository
from app.modules.chefs.schemas import (
    ChefProfileResponse,
    ChefProfileUpdateRequest,
    PushTokenRequest,
)
from app.shared.locale_defaults import get_locale_defaults_from_phone
from pydantic import BaseModel


class LocaleDefaultsResponse(BaseModel):
    """Auto-detected locale defaults from phone country code (Phase 3)."""
    
    country: str
    currency: str
    timezone: str
    needs_timezone_confirmation: bool

router = APIRouter(prefix="/auth", tags=["authentication"])


def _get_service(db: AsyncSession = Depends(get_db)) -> AuthenticationService:
    return AuthenticationService(db=db, sms=get_sms_provider())


@router.post("/otp/request", response_model=OtpRequestResponse, status_code=200)
async def request_otp(
    body: OtpRequestSchema,
    service: AuthenticationService = Depends(_get_service),
) -> OtpRequestResponse:
    expires_in = await service.request_otp(body.phone_number)
    return OtpRequestResponse(
        message="OTP sent successfully.",
        expires_in_seconds=expires_in,
    )


@router.post("/otp/verify", response_model=TokenResponse, status_code=200)
async def verify_otp(
    body: OtpVerifySchema,
    service: AuthenticationService = Depends(_get_service),
) -> TokenResponse:
    return await service.verify_otp_and_authenticate(body.phone_number, body.code)


@router.post("/token/refresh", response_model=TokenResponse, status_code=200)
async def refresh_token(
    body: RefreshRequest,
    service: AuthenticationService = Depends(_get_service),
) -> TokenResponse:
    return await service.refresh_tokens(body.refresh_token)


@router.post("/logout", status_code=200)
async def logout(
    body: RefreshRequest,
    service: AuthenticationService = Depends(_get_service),
) -> dict:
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
    """Update the authenticated chef's name, email or language."""
    changes = body.model_dump(exclude_unset=True)
    if "name" in changes:
        name = (changes["name"] or "").strip()
        current_chef.name = name or None
    if "email" in changes:
        current_chef.email = changes["email"] or None
    if changes.get("preferred_locale"):
        current_chef.preferred_locale = changes["preferred_locale"]
    repo = ChefRepository(db)
    await repo.update(current_chef)
    return ChefProfileResponse.model_validate(current_chef)


@router.put("/me/push-token", status_code=200)
async def register_push_token(
    body: PushTokenRequest,
    current_chef: Chef = Depends(get_current_chef),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Register or update the Expo push token for the authenticated chef."""
    current_chef.expo_push_token = body.token
    repo = ChefRepository(db)
    await repo.update(current_chef)
    return {"message": "Push token registered."}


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
