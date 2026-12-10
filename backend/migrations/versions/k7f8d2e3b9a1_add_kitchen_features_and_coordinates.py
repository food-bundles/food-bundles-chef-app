"""add kitchen features and coordinates

Revision ID: k7f8d2e3b9a1
Revises: h6e9f4a1d8c0
Create Date: 2026-11-19 00:00:00.000000

"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision = 'k7f8d2e3b9a1'
down_revision = 'h6e9f4a1d8c0'
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Add features JSONB column with default
    op.add_column('kitchens', sa.Column(
        'features',
        postgresql.JSONB(),
        nullable=False,
        server_default='{}'
    ))
    
    # Add latitude and longitude for transport fee calculation (Phase 6)
    op.add_column('kitchens', sa.Column(
        'latitude',
        sa.Numeric(precision=10, scale=7),
        nullable=True
    ))
    op.add_column('kitchens', sa.Column(
        'longitude',
        sa.Numeric(precision=10, scale=7),
        nullable=True
    ))
    
    # Set default feature flags for existing kitchens
    # Stock and Requisition enabled by default; Commands and Menu enabled if they have data
    op.execute("""
        UPDATE kitchens k
        SET features = jsonb_build_object(
            'stock', true,
            'requisition', true,
            'commands', EXISTS(SELECT 1 FROM commands WHERE kitchen_id = k.id LIMIT 1),
            'menu', EXISTS(SELECT 1 FROM menu_items WHERE kitchen_id = k.id LIMIT 1),
            'receiving', true,
            'assistant', true
        )
        WHERE features = '{}'
    """)


def downgrade() -> None:
    op.drop_column('kitchens', 'features')
    op.drop_column('kitchens', 'latitude')
    op.drop_column('kitchens', 'longitude')
