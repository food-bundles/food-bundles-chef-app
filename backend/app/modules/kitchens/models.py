from __future__ import annotations

import uuid
from datetime import UTC, datetime, time
from decimal import Decimal
from typing import TYPE_CHECKING, Any

from sqlalchemy import JSON, DateTime, ForeignKey, Numeric, String, Time
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.shared.enums import KitchenStatus

if TYPE_CHECKING:
    from app.modules.catalog.models import CustomItemRequest
    from app.modules.chefs.models import Chef


class Kitchen(Base):
    __tablename__ = "kitchens"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    chef_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("chefs.id", ondelete="CASCADE"), nullable=False, index=True
    )
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    location: Mapped[str | None] = mapped_column(String(300))
    address: Mapped[str | None] = mapped_column(String(500))
    phone: Mapped[str | None] = mapped_column(String(20))
    # ISO 4217, chosen at setup; changed only through the convert / relabel flow.
    currency: Mapped[str] = mapped_column(String(3))
    # IANA zone, chosen at setup (required by the API; no country default is assumed).
    timezone: Mapped[str] = mapped_column(String(50))
    # ISO 3166-1 alpha-2. Decides catalogue availability (FOOD_BUNDLES_COUNTRIES).
    country: Mapped[str | None] = mapped_column(String(2))
    # Optional latitude/longitude for transport fee calculation (Phase 6)
    latitude: Mapped[Decimal | None] = mapped_column(Numeric(10, 7))
    longitude: Mapped[Decimal | None] = mapped_column(Numeric(10, 7))
    # Step for suggested selling prices, in major units; null = the currency's default.
    price_step: Mapped[Decimal | None] = mapped_column(Numeric(14, 4))
    # Service hours in the kitchen's own time zone (Home's state: before service, service,
    # end of day). Closing is after opening on the same day.
    opening_time: Mapped[time] = mapped_column(
        Time, nullable=False, default=time(11, 0), server_default="11:00"
    )
    closing_time: Mapped[time] = mapped_column(
        Time, nullable=False, default=time(22, 0), server_default="22:00"
    )
    # Feature flags (Phase 2): JSON object with per-feature boolean flags
    # Default: stock=true, requisition=true, rest=false
    # JSONB on PostgreSQL; plain JSON on the SQLite database the test suite uses.
    features: Mapped[dict[str, Any]] = mapped_column(
        JSONB().with_variant(JSON(), "sqlite"), nullable=False, default=dict, server_default="{}"
    )
    # Kitchen image (round 3, R2): a URL from the image storage; null shows the icon.
    image_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    status: Mapped[str] = mapped_column(String(20), default=KitchenStatus.ACTIVE)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(UTC)
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(UTC),
        onupdate=lambda: datetime.now(UTC),
    )
    archived_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    @property
    def catalog_available(self) -> bool:
        """Food Bundles catalogue and catalogue requisitions are offered here."""
        from app.core.config import settings

        return bool(self.country) and self.country in settings.FOOD_BUNDLES_COUNTRIES

    @property
    def conversion_enabled(self) -> bool:
        """Currency conversion is offered here (CURRENCY_CONVERSION_ENABLED_COUNTRIES)."""
        from app.core.config import settings

        if settings.is_development:
            return True
        return bool(self.country) and self.country in settings.CURRENCY_CONVERSION_ENABLED_COUNTRIES

    chef: Mapped[Chef] = relationship("Chef", back_populates="kitchens", lazy="noload")
    custom_item_requests: Mapped[list[CustomItemRequest]] = relationship(
        "CustomItemRequest", back_populates="kitchen", lazy="noload"
    )
