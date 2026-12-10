"""make menu item price optional

Revision ID: m8h3j5k2n9p1
Revises: k7f8d2e3b9a1
Create Date: 2026-11-27 16:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'm8h3j5k2n9p1'
down_revision: Union[str, None] = 'k7f8d2e3b9a1'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """
    Phase 4: Make menu item selling_price optional.
    
    Chefs no longer required to enter prices for dishes.
    Requisitions and ordering workflows don't depend on menu prices.
    """
    # Make selling_price nullable
    op.alter_column(
        'menu_items',
        'selling_price',
        existing_type=sa.Numeric(precision=14, scale=2),
        nullable=True
    )


def downgrade() -> None:
    """
    Rollback: Make selling_price required again.
    
    WARNING: This will fail if any menu_items have NULL selling_price.
    """
    # First update any NULL values to 0 (or fail)
    op.execute(
        "UPDATE menu_items SET selling_price = 0 WHERE selling_price IS NULL"
    )
    
    # Then make it NOT NULL
    op.alter_column(
        'menu_items',
        'selling_price',
        existing_type=sa.Numeric(precision=14, scale=2),
        nullable=False
    )
