"""account deletion: deletion dates on chefs, purpose on sign-in codes

Revision ID: f4b6d8e0a2c5
Revises: e2c4d6f8a0b3
Create Date: 2026-12-28 09:00:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "f4b6d8e0a2c5"
down_revision: str | None = "e2c4d6f8a0b3"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Security hardening S6: account deletion with a 30-day grace period.

    Additive. Every existing code becomes a sign-in code (server default), so codes sent just
    before the upgrade still sign in.
    """
    op.add_column(
        "chefs", sa.Column("deletion_requested_at", sa.DateTime(timezone=True), nullable=True)
    )
    op.add_column("chefs", sa.Column("deletion_due_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("chefs", sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True))
    op.create_index("ix_chefs_deletion_due_at", "chefs", ["deletion_due_at"])
    op.add_column(
        "otp_challenges",
        sa.Column("purpose", sa.String(length=20), nullable=False, server_default="sign_in"),
    )


def downgrade() -> None:
    """Pending deletions are forgotten (those chefs keep their account); accounts already
    deleted stay anonymised."""
    op.drop_column("otp_challenges", "purpose")
    op.drop_index("ix_chefs_deletion_due_at", table_name="chefs")
    op.drop_column("chefs", "deleted_at")
    op.drop_column("chefs", "deletion_due_at")
    op.drop_column("chefs", "deletion_requested_at")
