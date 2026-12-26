from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Literal

import structlog
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.exceptions import (
    AppError,
    OtpDeliveryError,
    OtpExpiredError,
    OtpMaxAttemptsError,
    OtpResendCooldownError,
    UnauthorizedError,
)
from app.core.security import (
    TOKEN_TYPE_REFRESH,
    create_access_token,
    create_refresh_token,
    decode_token,
    generate_otp,
    hash_password,
    verify_password,
)
from app.integrations.email.base import EmailProvider
from app.integrations.sms.base import SmsProvider
from app.modules.audit.service import AuditService
from app.modules.authentication.models import OtpChallenge, RefreshToken
from app.modules.authentication.repository import (
    OtpRepository,
    RefreshTokenRepository,
    chain_id,
    hash_token_id,
)
from app.modules.authentication.schemas import TokenResponse
from app.modules.chefs.models import Chef
from app.modules.chefs.repository import ChefRepository
from app.shared.enums import AuditEventType

logger = structlog.get_logger(__name__)

OtpChannel = Literal["sms", "email"]


@dataclass(frozen=True)
class OtpDispatch:
    """Where a sign-in code went and how long it is valid."""

    expires_in_seconds: int
    channels: list[OtpChannel]


def _as_utc(value: datetime) -> datetime:
    """SQLite (tests) returns naive datetimes; PostgreSQL returns aware ones."""
    return value if value.tzinfo is not None else value.replace(tzinfo=UTC)


def _otp_email_text(code: str, expiry_seconds: int) -> str:
    minutes = max(1, expiry_seconds // 60)
    return (
        f"Your Food Bundles Chef sign-in code is {code}.\n"
        f"It is valid for {minutes} minutes.\n\n"
        "If you did not ask for it, you can ignore this email. Never share this code."
    )


class AuthenticationService:
    def __init__(
        self,
        db: AsyncSession,
        sms: SmsProvider,
        email: EmailProvider | None = None,
    ) -> None:
        self._db = db
        self._sms = sms
        self._email = email
        self._otp_repo = OtpRepository(db)
        self._token_repo = RefreshTokenRepository(db)
        self._chef_repo = ChefRepository(db)

    async def request_otp(self, phone_number: str) -> OtpDispatch:
        """Send a sign-in code by SMS and to the email saved on the chef's account.

        The code goes only to an email already saved on the account (set after a verified
        sign-in), never to an address given with this unauthenticated request: otherwise anyone
        could sign in to someone else's phone number with their own email.

        Succeeds when at least one channel accepted the code. When none did, the challenge is
        removed (so the resend cooldown does not block the next try) and OTP_DELIVERY_FAILED is
        raised.
        """
        last = await self._otp_repo.get_latest_any_status(phone_number)
        if last is not None:
            created = last.created_at
            if created.tzinfo is None:
                created = created.replace(tzinfo=UTC)
            cooldown_boundary = created + timedelta(seconds=settings.OTP_RESEND_COOLDOWN_SECONDS)
            if datetime.now(UTC) < cooldown_boundary:
                raise OtpResendCooldownError()

        code = generate_otp()
        hashed = hash_password(code)

        challenge = OtpChallenge(
            phone_number=phone_number,
            hashed_code=hashed,
            expires_at=datetime.now(UTC) + timedelta(seconds=settings.OTP_EXPIRY_SECONDS),
        )
        await self._otp_repo.create(challenge)

        channels: list[OtpChannel] = []
        try:
            await self._sms.send_otp(phone_number, code)
            channels.append("sms")
        except AppError:
            # The provider logged the cause (without the phone number or the code).
            pass

        chef = await self._chef_repo.get_by_phone(phone_number)
        if chef is not None and chef.email and self._email is not None:
            try:
                await self._email.send(
                    chef.email,
                    "Your Food Bundles Chef sign-in code",
                    _otp_email_text(code, settings.OTP_EXPIRY_SECONDS),
                )
                channels.append("email")
            except Exception as exc:
                logger.warning("otp_email_failed", error=type(exc).__name__)

        if not channels:
            await self._otp_repo.delete(challenge.id)
            raise OtpDeliveryError()

        await AuditService(self._db).record(
            AuditEventType.AUTH_OTP_REQUESTED,
            details={"phone_suffix": phone_number[-4:], "channels": channels},
        )
        return OtpDispatch(expires_in_seconds=settings.OTP_EXPIRY_SECONDS, channels=channels)

    async def verify_otp_and_authenticate(self, phone_number: str, code: str) -> TokenResponse:
        """Verify OTP, upsert Chef, return JWT pair."""
        challenge = await self._otp_repo.get_latest_for_phone(phone_number)
        if challenge is None:
            raise OtpExpiredError()

        if challenge.attempts >= settings.OTP_MAX_ATTEMPTS:
            raise OtpMaxAttemptsError()

        await self._otp_repo.increment_attempts(challenge.id)

        if not verify_password(code, challenge.hashed_code):
            remaining = settings.OTP_MAX_ATTEMPTS - (challenge.attempts + 1)
            if remaining <= 0:
                raise OtpMaxAttemptsError()
            raise OtpExpiredError(f"Invalid code. {remaining} attempt(s) remaining.")

        await self._otp_repo.mark_verified(challenge.id)

        chef = await self._chef_repo.get_by_phone(phone_number)
        if chef is None:
            chef = Chef(phone_number=phone_number)
            self._db.add(chef)
            await self._db.flush()

        await AuditService(self._db).record(
            AuditEventType.AUTH_LOGIN,
            actor_id=chef.id,
            details={"phone_suffix": phone_number[-4:]},
        )
        return await self._issue_token_pair(chef)

    async def refresh_tokens(self, raw_refresh_token: str) -> TokenResponse:
        """Exchange a refresh token for a new pair (rotation).

        - Unknown, expired or revoked token: 401. A revoked token coming back (replaced or
          signed out) also revokes its whole family.
        - Token already exchanged whose successor was never used: the answer that carried the
          successor was lost (weak network), so the successor is revoked and replaced. The chef
          is not signed out by a lost answer.
        - Token already exchanged whose successor was used: someone else holds an old token.
          The whole family is revoked (both copies stop working) and the call gets 401.
        """
        payload = decode_token(raw_refresh_token, expected_type=TOKEN_TYPE_REFRESH)
        jti = payload.get("jti")
        if not jti:
            raise UnauthorizedError("Refresh token missing jti.")

        stored = await self._token_repo.find(jti)
        if stored is None or _as_utc(stored.expires_at) <= datetime.now(UTC):
            raise UnauthorizedError("Refresh token not found or revoked.")
        if stored.revoked:
            await self._revoke_reused(stored)
            raise UnauthorizedError("Refresh token not found or revoked.")
        if stored.rotated_at is not None:
            successor = (
                await self._token_repo.get(stored.replaced_by_id)
                if stored.replaced_by_id is not None
                else None
            )
            if successor is None or successor.revoked or successor.rotated_at is not None:
                await self._revoke_reused(stored)
                raise UnauthorizedError("Refresh token not found or revoked.")
            await self._token_repo.revoke_id(successor.id)

        chef = await self._chef_repo.get_by_id(stored.chef_id)
        if chef is None:
            raise UnauthorizedError("Chef not found.")

        await AuditService(self._db).record(
            AuditEventType.AUTH_TOKEN_REFRESHED,
            actor_id=chef.id,
        )
        return await self._issue_token_pair(chef, parent=stored)

    async def logout(self, raw_refresh_token: str) -> None:
        """Revoke the token's whole family: every token issued since that sign-in."""
        try:
            payload = decode_token(raw_refresh_token, expected_type=TOKEN_TYPE_REFRESH)
        except UnauthorizedError:
            return  # already invalid; silently ignore

        jti = payload.get("jti")
        if not jti:
            return
        stored = await self._token_repo.find(jti)
        if stored is None:
            return
        await self._token_repo.revoke_chain(stored)
        await AuditService(self._db).record(AuditEventType.AUTH_LOGOUT, actor_id=stored.chef_id)

    async def _revoke_reused(self, stored: RefreshToken) -> None:
        await self._token_repo.revoke_chain(stored)
        logger.warning("refresh_token_reused", chef_id=str(stored.chef_id))
        await AuditService(self._db).record(
            AuditEventType.AUTH_TOKEN_REUSED,
            actor_id=stored.chef_id,
        )

    async def _issue_token_pair(
        self,
        chef: Chef,
        *,
        parent: RefreshToken | None = None,
    ) -> TokenResponse:
        chef_id_str = str(chef.id)
        access = create_access_token(chef_id_str)

        raw_refresh = create_refresh_token(chef_id_str)
        refresh_payload = decode_token(raw_refresh, expected_type=TOKEN_TYPE_REFRESH)

        token_id = uuid.uuid4()
        stored_token = RefreshToken(
            id=token_id,
            jti=hash_token_id(refresh_payload["jti"]),
            chef_id=chef.id,
            expires_at=datetime.now(UTC) + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS),
            family_id=chain_id(parent) if parent is not None else token_id,
        )
        await self._token_repo.create(stored_token)
        if parent is not None:
            await self._token_repo.mark_rotated(parent.id, token_id)

        return TokenResponse(access_token=access, refresh_token=raw_refresh)
