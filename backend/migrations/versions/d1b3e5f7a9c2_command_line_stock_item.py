"""command lines can take an item from stock ("From stock")

Revision ID: d1b3e5f7a9c2
Revises: r3c3d5f7a9b1
Create Date: 2026-12-26 12:00:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "d1b3e5f7a9c2"
down_revision: str | None = "r3c3d5f7a9b1"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Device bug B3: a command line may name a stock item (sold as it is, e.g. a soda).

    Nullable and additive: dish lines (menu_item_id) and "Other item" lines (name only) are
    unchanged. Accepting the command takes the line's quantity out of that item's stock.
    """
    op.add_column(
        "command_lines",
        sa.Column("ingredient_id", postgresql.UUID(as_uuid=True), nullable=True),
    )
    op.create_foreign_key(
        "fk_command_lines_ingredient_id",
        "command_lines",
        "ingredients",
        ["ingredient_id"],
        ["id"],
        ondelete="RESTRICT",
    )
    op.create_index("ix_command_lines_ingredient_id", "command_lines", ["ingredient_id"])


def downgrade() -> None:
    """A stock line keeps its name, quantity and price, so it becomes an "Other item" line."""
    op.drop_index("ix_command_lines_ingredient_id", table_name="command_lines")
    op.drop_constraint("fk_command_lines_ingredient_id", "command_lines", type_="foreignkey")
    op.drop_column("command_lines", "ingredient_id")
