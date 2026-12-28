from __future__ import annotations

import uuid
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Literal

import structlog
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.exceptions import (
    AppError,
    OtpExpiredError,
    OtpMaxAttemptsError,
    OtpResendCooldownError,
    OtpTooManyCodesError,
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
from app.modules.authentication.account_deletion import cancel_pending_deletion
from app.modules.authentication.models import OtpChallenge, RefreshToken
from app.modules.authentication.repository import (
    OtpRepository,
    RefreshTokenRepository,
    chain_id,
    hash_token_id,
)
from app.modules.authentication.schemas import TokenResponse
from app.modules.authentication.sessions import forget_session
from app.modules.chefs.models import Chef
from app.modules.chefs.repository import ChefRepository
from app.shared.enums import AuditEventType

logger = structlog.get_logger(__name__)

OtpChannel = Literal["sms", "email"]


# Said to every number when the SMS provider refused the code (the same words whether or not
# the number has an account, and whether or not an email copy went out).
SMS_FAILED_MESSAGE = (
    "We could not send the SMS. If your account has an email address, the code was sent there; "
    "otherwise try again in a minute."
)


@dataclass(frozen=True)
class OtpDispatch:
    """How long the code is valid and whether the SMS provider accepted it.

    ``channels`` is ``["sms"]`` when the SMS provider accepted the code and ``[]`` when it
    refused it. It never says whether an email copy went out: that would reveal which numbers
    have an account (device bug B1).
    """

    expires_in_seconds: int
    channels: list[OtpChannel]


def _as_utc(value: datetime) -> datetime:
    """SQLite (tests) returns naive datetimes; PostgreSQL returns aware ones."""
    return value if value.tzinfo is not None else value.replace(tzinfo=UTC)


async def check_otp_quota(repo: OtpRepository, phone_number: str) -> None:
    """At most OTP_MAX_PER_PHONE codes to one number in the window (SMS cost, code guessing)."""
    since = datetime.now(UTC) - timedelta(minutes=settings.OTP_PHONE_WINDOW_MINUTES)
    if await repo.count_since(phone_number, since) >= settings.OTP_MAX_PER_PHONE:
        raise OtpTooManyCodesError()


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
        defer: Callable[..., None] | None = None,
    ) -> None:
        """``defer`` runs a job after the answer is sent (FastAPI ``BackgroundTasks.add_task``);
        without it the email copy of a sign-in code is sent before answering."""
        self._db = db
        self._sms = sms
        self._email = email
        self._defer = defer
        self._otp_repo = OtpRepository(db)
        self._token_repo = RefreshTokenRepository(db)
        self._chef_repo = ChefRepository(db)

    async def request_otp(self, phone_number: str) -> OtpDispatch:
        """Send a sign-in code by SMS, and a copy to the email saved on the chef's account.

        Nothing in the answer depends on whether the number has an account (device bug B1):
        ``channels`` only says whether the SMS provider accepted the code, and the email copy is
        sent after the answer (``defer``), so its delay reveals nothing either.

        The copy goes only to an email already saved on the account (set after a verified
        sign-in), never to an address given with this unauthenticated request: otherwise anyone
        could sign in to someone else's phone number with their own email.

        When the SMS provider refuses the code the challenge is kept (an emailed copy stays
        valid), the usual resend cooldown applies to every number, and ``channels`` is empty:
        the router answers OTP_DELIVERY_FAILED.
        """
        last = await self._otp_repo.get_latest_any_status(phone_number)
        if last is not None:
            cooldown_boundary = _as_utc(last.created_at) + timedelta(
                seconds=settings.OTP_RESEND_COOLDOWN_SECONDS
            )
            if datetime.now(UTC) < cooldown_boundary:
                raise OtpResendCooldownError()
        await check_otp_quota(self._otp_repo, phone_number)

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
        saved_email = chef.email if chef is not None else None
        email_copy = bool(saved_email) and self._email is not None
        if saved_email and self._email is not None:
            if self._defer is not None:
                self._defer(self._send_code_by_email, saved_email, code)
            else:
                await self._send_code_by_email(saved_email, code)

        await AuditService(self._db).record(
            AuditEventType.AUTH_OTP_REQUESTED,
            details={
                "phone_suffix": phone_number[-4:],
                "channels": list(channels),
                "email_copy": email_copy,
            },
        )
        return OtpDispatch(expires_in_seconds=settings.OTP_EXPIRY_SECONDS, channels=channels)

    async def _send_code_by_email(self, to: str, code: str) -> None:
        """Never raises: a failed email must not change the answer (nor reveal the account)."""
        if self._email is None:
            return
        try:
            await self._email.send(
                to,
                "Your Food Bundles Chef sign-in code",
                _otp_email_text(code, settings.OTP_EXPIRY_SECONDS),
            )
        except Exception as exc:  # any provider error is logged, never raised
            logger.warning("otp_email_failed", error=type(exc).__name__)

    async def verify_otp_and_authenticate(self, phone_number: str, code: str) -> TokenResponse:
        """Verify OTP, upsert Chef, return JWT pair.

        ``is_new_account`` in the answer is true when this sign-in created the account: the app
        then says "Create your profile" instead of "Welcome back". It is only told after a correct
        code, so it reveals nothing about other people's numbers.

        Signing in while the account's deletion is pending cancels it (``deletion_cancelled``,
        security hardening S6).
        """
        challenge = await self._otp_repo.get_latest_for_phone(phone_number)
        if challenge is None:
            raise OtpExpiredError()

        used = challenge.attempts
        if not await self._otp_repo.use_attempt(challenge.id, settings.OTP_MAX_ATTEMPTS):
            raise OtpMaxAttemptsError()

        if not verify_password(code, challenge.hashed_code):
            remaining = settings.OTP_MAX_ATTEMPTS - (used + 1)
            if remaining <= 0:
                raise OtpMaxAttemptsError()
            raise OtpExpiredError(f"Invalid code. {remaining} attempt(s) remaining.")

        await self._otp_repo.mark_verified(challenge.id)

        chef = await self._chef_repo.get_by_phone(phone_number)
        is_new_account = chef is None
        if chef is None:
            chef = Chef(phone_number=phone_number)
            self._db.add(chef)
            await self._db.flush()

        deletion_cancelled = await cancel_pending_deletion(self._db, chef)

        await AuditService(self._db).record(
            AuditEventType.AUTH_LOGIN,
            actor_id=chef.id,
            details={"phone_suffix": phone_number[-4:]},
        )
        pair = await self._issue_token_pair(chef, is_new_account=is_new_account)
        pair.deletion_cancelled = deletion_cancelled
        return pair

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
        """End the sign-in: revoke the token's whole family (every token issued since that
        sign-in). Its access tokens carry the family as their session id, so they stop working
        at once too (security hardening S3)."""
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
        forget_session(chain_id(stored))
        await AuditService(self._db).record(AuditEventType.AUTH_LOGOUT, actor_id=stored.chef_id)

    async def _revoke_reused(self, stored: RefreshToken) -> None:
        await self._token_repo.revoke_chain(stored)
        forget_session(chain_id(stored))
        logger.warning("refresh_token_reused", chef_id=str(stored.chef_id))
        await AuditService(self._db).record(
            AuditEventType.AUTH_TOKEN_REUSED,
            actor_id=stored.chef_id,
        )
        # The caller answers with an error, which rolls the request back: save this first
        await self._db.commit()

    async def _issue_token_pair(
        self,
        chef: Chef,
        *,
        parent: RefreshToken | None = None,
        is_new_account: bool = False,
    ) -> TokenResponse:
        chef_id_str = str(chef.id)
        token_id = uuid.uuid4()
        family_id = chain_id(parent) if parent is not None else token_id
        # The access token names its sign-in (session id = refresh token family), so signing
        # out ends it at once (security hardening S3).
        access = create_access_token(chef_id_str, {"sid": str(family_id)})

        raw_refresh = create_refresh_token(chef_id_str)
        refresh_payload = decode_token(raw_refresh, expected_type=TOKEN_TYPE_REFRESH)

        stored_token = RefreshToken(
            id=token_id,
            jti=hash_token_id(refresh_payload["jti"]),
            chef_id=chef.id,
            expires_at=datetime.now(UTC) + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS),
            family_id=family_id,
        )
        await self._token_repo.create(stored_token)
        if parent is not None:
            await self._token_repo.mark_rotated(parent.id, token_id)

        return TokenResponse(
            access_token=access,
            refresh_token=raw_refresh,
            is_new_account=is_new_account,
        )
