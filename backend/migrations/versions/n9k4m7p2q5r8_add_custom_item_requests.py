"""add custom item requests table

Revision ID: n9k4m7p2q5r8
Revises: m8h3j5k2n9p1
Create Date: 2026-11-27 16:15:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = 'n9k4m7p2q5r8'
down_revision: Union[str, None] = 'm8h3j5k2n9p1'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """
    Phase 6: Add custom_item_requests table for chef-requested items not in catalog.
    """
    op.create_table(
        'custom_item_requests',
        sa.Column('id', postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column('kitchen_id', postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column('item_name', sa.String(length=200), nullable=False),
        sa.Column('description', sa.Text(), nullable=True),
        sa.Column('category', sa.String(length=50), nullable=True),
        sa.Column('unit', sa.String(length=20), nullable=False),
        sa.Column('pack_size', sa.String(length=50), nullable=True),
        sa.Column('status', sa.String(length=20), nullable=False, server_default='pending'),
        sa.Column('reviewed_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('reviewed_by', sa.String(length=200), nullable=True),
        sa.Column('rejection_reason', sa.Text(), nullable=True),
        sa.Column('catalog_product_id', sa.String(length=100), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "status IN ('pending', 'approved', 'rejected', 'duplicate')",
            name='ck_custom_item_requests_status'
        ),
        sa.CheckConstraint(
            "unit IN ('kg', 'g', 'L', 'mL', 'piece', 'pack', 'dozen', 'bundle')",
            name='ck_custom_item_requests_unit'
        ),
        sa.ForeignKeyConstraint(['kitchen_id'], ['kitchens.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id')
    )
    op.create_index(
        op.f('ix_custom_item_requests_kitchen_id'),
        'custom_item_requests',
        ['kitchen_id'],
        unique=False
    )


def downgrade() -> None:
    """
    Rollback: Remove custom_item_requests table.
    """
    op.drop_index(op.f('ix_custom_item_requests_kitchen_id'), table_name='custom_item_requests')
    op.drop_table('custom_item_requests')
