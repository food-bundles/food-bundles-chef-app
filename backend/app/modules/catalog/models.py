"""
Catalog models for Food Bundles products and custom item requests (Phase 6).
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime
from decimal import Decimal
from typing import TYPE_CHECKING

from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Numeric,
    String,
    Text,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.shared.money import Money

if TYPE_CHECKING:
    from app.modules.kitchens.models import Kitchen


class CatalogProduct(Base):
    """A product available to order through the Food Bundles platform.

    Reference prices here are the last-known catalog price; actual prices
    on order lines may differ when the supplier invoices. The two are kept
    separate so cost reports show real actuals, not stale reference prices.
    """

    __tablename__ = "catalog_products"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    sku: Mapped[str] = mapped_column(String(50), unique=True, nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    category: Mapped[str] = mapped_column(String(80), nullable=False)
    unit: Mapped[str] = mapped_column(String(30), nullable=False)
    # Reference price in kitchen's currency (RWF). Null = price not yet known.
    reference_price: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    reference_price_minor: Mapped[int | None] = mapped_column(BigInteger)
    reference_price_currency: Mapped[str | None] = mapped_column(String(3))

    @property
    def reference_price_money(self) -> dict[str, str] | None:
        """{"amount", "currency"} from the minor-unit columns (None until set)."""
        if self.reference_price_minor is None or not self.reference_price_currency:
            return None
        return Money(int(self.reference_price_minor), self.reference_price_currency).to_api()

    description: Mapped[str | None] = mapped_column(Text)
    image_url: Mapped[str | None] = mapped_column(String(500))
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(UTC)
    )


class CustomItemRequest(Base):
    """
    Chef request for custom item not in Food Bundles catalog.

    Workflow:
    1. Chef searches catalog → not found
    2. Chef creates custom item request (this model)
    3. Request goes to FB admin for review
    4. If approved, item added to catalog
    5. Chef can order immediately (before review complete)
    """

    __tablename__ = "custom_item_requests"
    __table_args__ = (
        CheckConstraint(
            "status IN ('pending', 'approved', 'rejected', 'duplicate')",
            name="ck_custom_item_requests_status",
        ),
        CheckConstraint(
            "unit IN ('kg', 'g', 'L', 'mL', 'piece', 'pack', 'dozen', 'bundle')",
            name="ck_custom_item_requests_unit",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    kitchen_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("kitchens.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )

    # Item details provided by chef
    item_name: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str | None] = mapped_column(Text)
    category: Mapped[str | None] = mapped_column(String(50))  # vegetables, meat, dairy, etc.
    unit: Mapped[str] = mapped_column(String(20), nullable=False)  # kg, L, piece, etc.
    pack_size: Mapped[str | None] = mapped_column(String(50))  # "1kg bag", "500ml bottle", etc.

    # FB admin review
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="pending")
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    reviewed_by: Mapped[str | None] = mapped_column(String(200))  # Admin email/name
    rejection_reason: Mapped[str | None] = mapped_column(Text)

    # If approved, FB catalog_product_id (for reference)
    catalog_product_id: Mapped[str | None] = mapped_column(String(100))

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(UTC)
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(UTC),
        onupdate=lambda: datetime.now(UTC),
    )

    # Relationships
    kitchen: Mapped[Kitchen] = relationship(
        "Kitchen", back_populates="custom_item_requests", lazy="noload"
    )
