"""add chef photo, kitchen image and the AI notice acceptance

Revision ID: r3b2c4d6e8f1
Revises: r3a1b5c7d9e2
Create Date: 2026-12-15 14:00:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "r3b2c4d6e8f1"
down_revision: str | None = "r3a1b5c7d9e2"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Nullable columns only: existing rows keep working (null = initial / icon / notice due)."""
    op.add_column("chefs", sa.Column("photo_url", sa.String(length=500), nullable=True))
    op.add_column(
        "chefs",
        sa.Column("ai_disclosure_accepted_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column("kitchens", sa.Column("image_url", sa.String(length=500), nullable=True))


def downgrade() -> None:
    op.drop_column("kitchens", "image_url")
    op.drop_column("chefs", "ai_disclosure_accepted_at")
    op.drop_column("chefs", "photo_url")
