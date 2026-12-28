from __future__ import annotations

import uuid
from datetime import UTC, datetime
from typing import TYPE_CHECKING

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, String
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base

if TYPE_CHECKING:
    from app.modules.chefs.models import Chef


OTP_PURPOSE_SIGN_IN = "sign_in"
OTP_PURPOSE_DELETE_ACCOUNT = "delete_account"


class OtpChallenge(Base):
    __tablename__ = "otp_challenges"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    chef_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("chefs.id", ondelete="CASCADE"), index=True
    )
    # Phone stored separately so OTP can be requested before chef account exists
    phone_number: Mapped[str] = mapped_column(String(20), nullable=False, index=True)
    # hashed_code is the argon2 hash of the OTP — never store plaintext
    hashed_code: Mapped[str] = mapped_column(String(200), nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    attempts: Mapped[int] = mapped_column(Integer, default=0)
    verified: Mapped[bool] = mapped_column(Boolean, default=False)
    # What the code is for: a sign-in code cannot delete an account and a deletion code cannot
    # sign in (security hardening S6).
    purpose: Mapped[str] = mapped_column(
        String(20), nullable=False, default=OTP_PURPOSE_SIGN_IN, server_default=OTP_PURPOSE_SIGN_IN
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(UTC)
    )

    chef: Mapped[Chef | None] = relationship("Chef", back_populates="otp_challenges", lazy="noload")


class RefreshToken(Base):
    __tablename__ = "refresh_tokens"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    chef_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("chefs.id", ondelete="CASCADE"), index=True
    )
    # SHA-256 (hex) of the token's id: the raw id never reaches the database (device bug B1).
    # Rows written before that change hold the raw id and have no family_id.
    jti: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    device_id: Mapped[str | None] = mapped_column(String(200))
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    revoked: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(UTC)
    )
    # Every token issued from one sign-in shares a family (the first token's id). Using a
    # replaced token again revokes the whole family; signing out revokes it too.
    family_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), index=True)
    # Set when the token was exchanged for a new one (rotation).
    replaced_by_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    rotated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
