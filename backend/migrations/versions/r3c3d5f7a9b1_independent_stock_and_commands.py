"""commands without a menu and stock items with a low-stock level

Revision ID: r3c3d5f7a9b1
Revises: r3b2c4d6e8f1
Create Date: 2026-12-15 16:00:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "r3c3d5f7a9b1"
down_revision: str | None = "r3b2c4d6e8f1"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Round 3 (R3): each section works on its own.

    - command_lines.menu_item_id becomes nullable: an "Other item" line has only a name
      (dish_name), a quantity and an optional price.
    - ingredients.low_stock_level: an optional level the chef sets on a stock item.
    """
    op.alter_column(
        "command_lines",
        "menu_item_id",
        existing_type=postgresql.UUID(as_uuid=True),
        nullable=True,
    )
    op.add_column("ingredients", sa.Column("low_stock_level", sa.Numeric(18, 4), nullable=True))


def downgrade() -> None:
    """Name-only command lines cannot be kept without a dish: they are removed first."""
    op.drop_column("ingredients", "low_stock_level")
    op.execute("DELETE FROM command_lines WHERE menu_item_id IS NULL")
    op.alter_column(
        "command_lines",
        "menu_item_id",
        existing_type=postgresql.UUID(as_uuid=True),
        nullable=False,
    )
