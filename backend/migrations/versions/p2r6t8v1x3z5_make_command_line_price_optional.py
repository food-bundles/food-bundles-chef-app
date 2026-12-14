"""make command line price optional

Revision ID: p2r6t8v1x3z5
Revises: n9k4m7p2q5r8
Create Date: 2026-12-14 10:00:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "p2r6t8v1x3z5"
down_revision: str | None = "n9k4m7p2q5r8"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Menu selling prices are optional, so a command line may have no unit price."""
    op.alter_column(
        "command_lines",
        "unit_price",
        existing_type=sa.Numeric(precision=14, scale=2),
        nullable=True,
    )


def downgrade() -> None:
    """Make unit_price required again; lines without a price get 0."""
    op.execute("UPDATE command_lines SET unit_price = 0 WHERE unit_price IS NULL")
    op.alter_column(
        "command_lines",
        "unit_price",
        existing_type=sa.Numeric(precision=14, scale=2),
        nullable=False,
    )
