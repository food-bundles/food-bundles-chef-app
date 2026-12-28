from __future__ import annotations

import hashlib
import uuid
from datetime import UTC, datetime

from sqlalchemy import func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.authentication.models import OTP_PURPOSE_SIGN_IN, OtpChallenge, RefreshToken


class OtpRepository:
    def __init__(self, db: AsyncSession) -> None:
        self._db = db

    async def create(self, challenge: OtpChallenge) -> OtpChallenge:
        self._db.add(challenge)
        await self._db.flush()
        return challenge

    async def get_latest_for_phone(
        self, phone_number: str, purpose: str = OTP_PURPOSE_SIGN_IN
    ) -> OtpChallenge | None:
        """The newest unused, unexpired code of this purpose sent to the number."""
        result = await self._db.execute(
            select(OtpChallenge)
            .where(
                OtpChallenge.phone_number == phone_number,
                OtpChallenge.purpose == purpose,
                OtpChallenge.verified.is_(False),
                OtpChallenge.expires_at > datetime.now(UTC),
            )
            .order_by(OtpChallenge.created_at.desc())
            .limit(1)
        )
        return result.scalar_one_or_none()

    async def get_latest_any_status(self, phone_number: str) -> OtpChallenge | None:
        """Used for resend cooldown check regardless of expiry."""
        result = await self._db.execute(
            select(OtpChallenge)
            .where(OtpChallenge.phone_number == phone_number)
            .order_by(OtpChallenge.created_at.desc())
            .limit(1)
        )
        return result.scalar_one_or_none()

    async def count_since(self, phone_number: str, since: datetime) -> int:
        """How many codes (of any purpose) were sent to the number since this time."""
        result = await self._db.execute(
            select(func.count())
            .select_from(OtpChallenge)
            .where(OtpChallenge.phone_number == phone_number, OtpChallenge.created_at > since)
        )
        return result.scalar_one()

    async def use_attempt(self, challenge_id: uuid.UUID, max_attempts: int) -> bool:
        """Count one guess, saved at once; False when no guesses are left.

        Committed here on purpose: a wrong code is answered with an error, and an error rolls
        the request back, which would forget the guess. One UPDATE, so guesses sent at the same
        moment can't share a count.
        """
        result = await self._db.execute(
            update(OtpChallenge)
            .where(OtpChallenge.id == challenge_id, OtpChallenge.attempts < max_attempts)
            .values(attempts=OtpChallenge.attempts + 1)
            .execution_options(synchronize_session=False)
        )
        await self._db.commit()
        return result.rowcount == 1  # type: ignore[attr-defined, no-any-return]

    async def mark_verified(self, challenge_id: uuid.UUID) -> None:
        await self._db.execute(
            update(OtpChallenge).where(OtpChallenge.id == challenge_id).values(verified=True)
        )


def hash_token_id(jti: str) -> str:
    """SHA-256 (hex) of a refresh token's id: the form stored in the database."""
    return hashlib.sha256(jti.encode("utf-8")).hexdigest()


def chain_id(token: RefreshToken) -> uuid.UUID:
    """The family a refresh token belongs to (a pre-family token is its own family)."""
    return token.family_id or token.id


class RefreshTokenRepository:
    def __init__(self, db: AsyncSession) -> None:
        self._db = db

    async def create(self, token: RefreshToken) -> RefreshToken:
        self._db.add(token)
        await self._db.flush()
        return token

    async def find(self, jti: str) -> RefreshToken | None:
        """The stored row for a refresh token id in any state (revoked, rotated or expired).

        Rows are stored by the SHA-256 of the id. Rows written before that change hold the raw
        id and have no family; they keep working until they expire, so nobody is signed out by
        the upgrade.
        """
        result = await self._db.execute(
            select(RefreshToken).where(RefreshToken.jti == hash_token_id(jti))
        )
        stored = result.scalar_one_or_none()
        if stored is not None:
            return stored
        legacy = await self._db.execute(
            select(RefreshToken).where(RefreshToken.jti == jti, RefreshToken.family_id.is_(None))
        )
        return legacy.scalar_one_or_none()

    async def get(self, token_id: uuid.UUID) -> RefreshToken | None:
        result = await self._db.execute(select(RefreshToken).where(RefreshToken.id == token_id))
        return result.scalar_one_or_none()

    async def mark_rotated(self, token_id: uuid.UUID, successor_id: uuid.UUID) -> None:
        await self._db.execute(
            update(RefreshToken)
            .where(RefreshToken.id == token_id)
            .values(rotated_at=datetime.now(UTC), replaced_by_id=successor_id)
        )

    async def revoke_id(self, token_id: uuid.UUID) -> None:
        await self._db.execute(
            update(RefreshToken).where(RefreshToken.id == token_id).values(revoked=True)
        )

    async def revoke_chain(self, token: RefreshToken) -> None:
        """Revoke every token of the token's family (sign-out, or a replaced token reused)."""
        family = chain_id(token)
        await self._db.execute(
            update(RefreshToken)
            .where(or_(RefreshToken.family_id == family, RefreshToken.id == family))
            .values(revoked=True)
        )

    async def family_active(self, family_id: uuid.UUID) -> bool:
        """Whether a sign-in still holds a token that is not revoked (signing out revokes all).

        Rotation keeps the replaced token unrevoked, so a sign-in in use always has one.
        """
        result = await self._db.execute(
            select(RefreshToken.id)
            .where(
                or_(RefreshToken.family_id == family_id, RefreshToken.id == family_id),
                RefreshToken.revoked.is_(False),
            )
            .limit(1)
        )
        return result.first() is not None

    async def revoke_all_for_chef(self, chef_id: uuid.UUID) -> None:
        await self._db.execute(
            update(RefreshToken).where(RefreshToken.chef_id == chef_id).values(revoked=True)
        )
