"""Account deletion (security hardening S6, assumption D4).

1. The signed-in chef asks for a code; it is sent by SMS to the account's own phone number.
2. The chef sends the code back. Every sign-in of the account ends at once and the deletion is
   due ACCOUNT_DELETION_GRACE_DAYS later (30 by default).
3. Signing in again with a code before then cancels the deletion.
4. A daily job (``purge_due_accounts``) removes the personal data of every account whose grace
   period is over.

What is removed and what is kept (and why) is written in ``purge_account``. The owner confirms
what the law requires to be kept.
"""

from __future__ import annotations

import uuid
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

import structlog
from sqlalchemy import delete, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.exceptions import (
    AppError,
    OtpDeliveryError,
    OtpExpiredError,
    OtpMaxAttemptsError,
    OtpResendCooldownError,
    OtpTooManyCodesError,
)
from app.core.security import generate_otp, hash_password, verify_password
from app.integrations.sms.base import SmsProvider
from app.integrations.storage.service import StorageError
from app.modules.audit.service import AuditService
from app.modules.authentication.models import (
    OTP_PURPOSE_DELETE_ACCOUNT,
    OtpChallenge,
    RefreshToken,
)
from app.modules.authentication.repository import OtpRepository, RefreshTokenRepository
from app.modules.authentication.sessions import forget_all_sessions
from app.modules.chefs.models import Chef
from app.modules.kitchens.models import Kitchen
from app.shared.enums import AuditEventType, KitchenStatus

logger = structlog.get_logger(__name__)

# Removes one stored image by its URL; raises StorageError when it could not.
DeleteImage = Callable[[str], Awaitable[None]]


def _as_utc(value: datetime) -> datetime:
    """SQLite (tests) returns naive datetimes; PostgreSQL returns aware ones."""
    return value if value.tzinfo is not None else value.replace(tzinfo=UTC)


def deleted_phone_placeholder(chef_id: uuid.UUID) -> str:
    """What replaces the phone number of a deleted account (unique, 20 characters at most).

    The number itself is free again: signing in with it later creates a new, empty account.
    """
    return f"deleted-{chef_id.hex[:12]}"


@dataclass(frozen=True)
class DeletionScheduled:
    deletion_due_at: datetime
    grace_days: int


class AccountDeletionService:
    def __init__(self, db: AsyncSession, sms: SmsProvider) -> None:
        self._db = db
        self._sms = sms
        self._otp_repo = OtpRepository(db)

    async def send_code(self, chef: Chef) -> int:
        """Send a deletion code by SMS to the chef's own number; returns its validity (s).

        The resend cooldown is shared with sign-in codes. Raises OtpDeliveryError when the SMS
        provider refused it (nothing is changed then, apart from the saved challenge).
        """
        phone = chef.phone_number
        last = await self._otp_repo.get_latest_any_status(phone)
        if last is not None:
            boundary = _as_utc(last.created_at) + timedelta(
                seconds=settings.OTP_RESEND_COOLDOWN_SECONDS
            )
            if datetime.now(UTC) < boundary:
                raise OtpResendCooldownError()
        since = datetime.now(UTC) - timedelta(minutes=settings.OTP_PHONE_WINDOW_MINUTES)
        if await self._otp_repo.count_since(phone, since) >= settings.OTP_MAX_PER_PHONE:
            raise OtpTooManyCodesError()

        code = generate_otp()
        await self._otp_repo.create(
            OtpChallenge(
                chef_id=chef.id,
                phone_number=phone,
                hashed_code=hash_password(code),
                expires_at=datetime.now(UTC) + timedelta(seconds=settings.OTP_EXPIRY_SECONDS),
                purpose=OTP_PURPOSE_DELETE_ACCOUNT,
            )
        )
        try:
            await self._sms.send_otp(phone, code)
        except AppError as exc:
            # The provider logged the cause (without the phone number or the code).
            # Keep the challenge although the answer is an error, so the cooldown still applies
            await self._db.commit()
            raise OtpDeliveryError() from exc
        await AuditService(self._db).record(
            AuditEventType.ACCOUNT_DELETION_CODE_SENT, actor_id=chef.id
        )
        return settings.OTP_EXPIRY_SECONDS

    async def confirm(self, chef: Chef, code: str) -> DeletionScheduled:
        """Check the deletion code, end every sign-in and schedule the deletion.

        Only a code sent for deletion is accepted (a sign-in code is refused), with the same
        attempt limit as sign-in codes. Asking again while a deletion is pending keeps the
        first due date.
        """
        challenge = await self._otp_repo.get_latest_for_phone(
            chef.phone_number, purpose=OTP_PURPOSE_DELETE_ACCOUNT
        )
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

        now = datetime.now(UTC)
        grace = settings.ACCOUNT_DELETION_GRACE_DAYS
        if chef.deletion_due_at is None:
            chef.deletion_requested_at = now
            chef.deletion_due_at = now + timedelta(days=grace)
        await RefreshTokenRepository(self._db).revoke_all_for_chef(chef.id)
        # Every sign-in of this chef ended: no worker may keep a cached "still active".
        forget_all_sessions()
        await self._db.flush()
        await AuditService(self._db).record(
            AuditEventType.ACCOUNT_DELETION_REQUESTED, actor_id=chef.id
        )
        due = _as_utc(chef.deletion_due_at) if chef.deletion_due_at else now
        return DeletionScheduled(deletion_due_at=due, grace_days=grace)


async def cancel_pending_deletion(db: AsyncSession, chef: Chef) -> bool:
    """Signing in again during the grace period cancels the deletion; returns True if it did."""
    if chef.deletion_due_at is None or chef.deleted_at is not None:
        return False
    chef.deletion_requested_at = None
    chef.deletion_due_at = None
    await db.flush()
    await AuditService(db).record(AuditEventType.ACCOUNT_DELETION_CANCELLED, actor_id=chef.id)
    return True


async def purge_account(db: AsyncSession, chef: Chef, delete_image: DeleteImage) -> None:
    """Remove the personal data of one account whose grace period is over.

    Removed:
    - the chef's name, phone number (replaced by a placeholder), email, photo (also from the
      image storage), TIN, linked restaurant, push token;
    - every kitchen's image (also from the storage) and phone number;
    - the sign-in codes and refresh tokens of the account.

    Kept, anonymised (no name, phone or email points to a person any more):
    - kitchens (archived) and their records: stock, deliveries, orders, commands, menus,
      recipes. Orders and payments may be records the law requires (tax, accounting); the
      owner confirms which ones and for how long.
    - audit events (actor id only, the last 4 digits of a phone at most, an IP address):
      security records.
    - the names of the kitchen's staff and "recorded by" names on commands: they belong to
      the staff, not to the chef; the owner decides whether to remove them too.
    - country and language (no person can be found from them).

    Images are removed first; if the storage refuses, nothing is changed and the job tries
    again on its next run.
    """
    kitchens = list(
        (await db.execute(select(Kitchen).where(Kitchen.chef_id == chef.id))).scalars().all()
    )
    urls = [chef.photo_url] if chef.photo_url else []
    urls += [k.image_url for k in kitchens if k.image_url]
    for url in urls:
        await delete_image(url)

    now = datetime.now(UTC)
    old_phone = chef.phone_number
    for kitchen in kitchens:
        kitchen.image_url = None
        kitchen.phone = None
        if kitchen.status != KitchenStatus.ARCHIVED:
            kitchen.status = KitchenStatus.ARCHIVED
            kitchen.archived_at = now

    chef.phone_number = deleted_phone_placeholder(chef.id)
    chef.name = None
    chef.email = None
    chef.photo_url = None
    chef.tin = None
    chef.restaurant_id = None
    chef.restaurant_name = None
    chef.expo_push_token = None
    chef.is_active = False
    chef.deleted_at = now

    await db.execute(
        delete(OtpChallenge).where(
            or_(OtpChallenge.chef_id == chef.id, OtpChallenge.phone_number == old_phone)
        )
    )
    await db.execute(delete(RefreshToken).where(RefreshToken.chef_id == chef.id))
    await db.flush()
    await AuditService(db).record(AuditEventType.ACCOUNT_DELETED, actor_id=chef.id)


async def purge_due_accounts(
    db: AsyncSession, delete_image: DeleteImage, now: datetime | None = None
) -> int:
    """Purge every account whose deletion is due; returns how many were purged.

    Each account is committed on its own, so one that fails (the image storage refused) does
    not hold back the others; it is tried again on the next run.
    """
    moment = now or datetime.now(UTC)
    due_ids = list(
        (
            await db.execute(
                select(Chef.id).where(
                    Chef.deletion_due_at.is_not(None),
                    Chef.deletion_due_at <= moment,
                    Chef.deleted_at.is_(None),
                )
            )
        )
        .scalars()
        .all()
    )
    purged = 0
    for chef_id in due_ids:
        chef = await db.get(Chef, chef_id)
        if chef is None:
            continue
        try:
            await purge_account(db, chef, delete_image)
            await db.commit()
            purged += 1
        except StorageError:
            await db.rollback()
            logger.warning("account_purge_storage_failed", chef_id=str(chef_id))
    return purged
