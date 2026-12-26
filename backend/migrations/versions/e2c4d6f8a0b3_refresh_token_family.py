"""refresh tokens: family, rotation link and rotation time (hashed ids)

Revision ID: e2c4d6f8a0b3
Revises: d1b3e5f7a9c2
Create Date: 2026-12-26 15:00:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "e2c4d6f8a0b3"
down_revision: str | None = "d1b3e5f7a9c2"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Device bug B1: refresh tokens rotate in families and are stored by the hash of their id.

    Additive and nullable. Existing rows (raw id, no family) keep working until they expire,
    so nobody is signed out by the upgrade. New rows store the SHA-256 of the id in ``jti``.
    """
    op.add_column(
        "refresh_tokens",
        sa.Column("family_id", postgresql.UUID(as_uuid=True), nullable=True),
    )
    op.add_column(
        "refresh_tokens",
        sa.Column("replaced_by_id", postgresql.UUID(as_uuid=True), nullable=True),
    )
    op.add_column(
        "refresh_tokens",
        sa.Column("rotated_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index("ix_refresh_tokens_family_id", "refresh_tokens", ["family_id"])


def downgrade() -> None:
    """Tokens issued after the upgrade are stored hashed, which the older code cannot read:
    chefs who signed in or refreshed since then must sign in again with a code."""
    op.drop_index("ix_refresh_tokens_family_id", table_name="refresh_tokens")
    op.drop_column("refresh_tokens", "rotated_at")
    op.drop_column("refresh_tokens", "replaced_by_id")
    op.drop_column("refresh_tokens", "family_id")
