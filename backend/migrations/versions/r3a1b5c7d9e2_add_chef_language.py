"""add chef language

Revision ID: r3a1b5c7d9e2
Revises: p2r6t8v1x3z5
Create Date: 2026-12-15 09:00:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "r3a1b5c7d9e2"
down_revision: str | None = "p2r6t8v1x3z5"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """The language the chef chose (null = not chosen yet, so onboarding asks once).

    preferred_locale is not null with a default of "en", so it cannot tell "chose English" from
    "never asked". Chefs whose preferred_locale differs from the default clearly chose it, so
    they are backfilled.
    """
    op.add_column("chefs", sa.Column("language", sa.String(length=5), nullable=True))
    op.execute(
        "UPDATE chefs SET language = preferred_locale "
        "WHERE preferred_locale IS NOT NULL AND preferred_locale <> 'en'"
    )


def downgrade() -> None:
    """Drop the language column; preferred_locale keeps the chosen value."""
    op.drop_column("chefs", "language")
