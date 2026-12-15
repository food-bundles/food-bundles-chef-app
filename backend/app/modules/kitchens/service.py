from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import (
    CurrencyChangeNotAllowedError,
    KitchenAccessDeniedError,
    NotFoundError,
    ValidationError,
)
from app.modules.chefs.models import Chef
from app.modules.kitchens.models import Kitchen
from app.modules.kitchens.repository import KitchenRepository
from app.modules.kitchens.schemas import (
    KitchenCreateRequest,
    KitchenFeaturesUpdateRequest,
    KitchenUpdateRequest,
    check_service_hours,
)
from app.shared.enums import KitchenStatus
from app.shared.money_fields import exact_money

#: A create with the same name and city as a kitchen made this recently returns that kitchen.
DUPLICATE_WINDOW = timedelta(minutes=10)


def _normalise(value: str | None) -> str:
    """Compare names case- and space-insensitively ("  Test " == "test")."""
    return " ".join((value or "").split()).casefold()


class KitchenService:
    def __init__(self, db: AsyncSession) -> None:
        self._repo = KitchenRepository(db)

    async def list_kitchens(self, chef: Chef) -> list[Kitchen]:
        return await self._repo.list_for_chef(chef.id)

    async def create_kitchen(self, chef: Chef, data: KitchenCreateRequest) -> Kitchen:
        """Create a kitchen, or return the one this chef just created with the same name and city.

        A double tap, a retry after a lost response or a repeated onboarding pass used to create
        duplicates. Within DUPLICATE_WINDOW the same request returns the existing kitchen.
        """
        recent = await self._find_recent_duplicate(chef, data)
        if recent is not None:
            return recent
        kitchen = Kitchen(
            chef_id=chef.id,
            name=data.name,
            location=data.location,
            address=data.address,
            phone=data.phone,
            currency=data.currency,
            timezone=data.timezone,
            country=data.country,
            opening_time=data.opening_time,
            closing_time=data.closing_time,
        )
        return await self._repo.create(kitchen)

    async def _find_recent_duplicate(
        self, chef: Chef, data: KitchenCreateRequest
    ) -> Kitchen | None:
        name = _normalise(data.name)
        city = _normalise(data.location)
        cutoff = datetime.now(UTC) - DUPLICATE_WINDOW
        for kitchen in await self._repo.list_for_chef(chef.id):
            created = kitchen.created_at
            if created.tzinfo is None:
                created = created.replace(tzinfo=UTC)
            if (
                created >= cutoff
                and _normalise(kitchen.name) == name
                and _normalise(kitchen.location) == city
            ):
                return kitchen
        return None

    async def get_kitchen(self, chef: Chef, kitchen_id: uuid.UUID) -> Kitchen:
        return await self._require_owned(chef, kitchen_id)

    async def update_kitchen(
        self, chef: Chef, kitchen_id: uuid.UUID, data: KitchenUpdateRequest
    ) -> Kitchen:
        kitchen = await self._require_owned(chef, kitchen_id)

        if data.name is not None:
            kitchen.name = data.name
        if data.location is not None:
            kitchen.location = data.location
        if data.address is not None:
            kitchen.address = data.address
        if data.phone is not None:
            kitchen.phone = data.phone
        if data.currency is not None and data.currency != kitchen.currency:
            raise CurrencyChangeNotAllowedError()
        if data.timezone is not None:
            kitchen.timezone = data.timezone
        if data.country is not None:
            kitchen.country = data.country
        if data.price_step is not None:
            # Must be a whole number of the currency's smallest unit; 0 clears the override.
            kitchen.price_step = (
                None
                if data.price_step == 0
                else exact_money(data.price_step, kitchen.currency).amount
            )

        if data.opening_time is not None or data.closing_time is not None:
            opening = data.opening_time or kitchen.opening_time
            closing = data.closing_time or kitchen.closing_time
            try:
                check_service_hours(opening, closing)
            except ValueError as exc:
                raise ValidationError(str(exc)) from None
            kitchen.opening_time = opening
            kitchen.closing_time = closing

        return await self._repo.update(kitchen)

    async def archive_kitchen(self, chef: Chef, kitchen_id: uuid.UUID) -> Kitchen:
        kitchen = await self._require_owned(chef, kitchen_id)
        kitchen.status = KitchenStatus.ARCHIVED
        kitchen.archived_at = datetime.now(UTC)
        return await self._repo.update(kitchen)

    async def _require_owned(self, chef: Chef, kitchen_id: uuid.UUID) -> Kitchen:
        kitchen = await self._repo.get_by_id_and_chef(kitchen_id, chef.id)
        if kitchen is None:
            # Check if it exists at all to return the right error
            exists = await self._repo.get_by_id(kitchen_id)
            if exists is None:
                raise NotFoundError("Kitchen not found.")
            raise KitchenAccessDeniedError()
        return kitchen

    async def update_kitchen_features(
        self, chef: Chef, kitchen_id: uuid.UUID, data: KitchenFeaturesUpdateRequest
    ) -> Kitchen:
        """Update one or more feature flags for a kitchen."""
        kitchen = await self._require_owned(chef, kitchen_id)

        # Get current features or start with defaults
        features = kitchen.features or {}

        # Update only provided fields
        if data.stock is not None:
            features["stock"] = data.stock
        if data.requisition is not None:
            features["requisition"] = data.requisition
        if data.commands is not None:
            features["commands"] = data.commands
        if data.menu is not None:
            features["menu"] = data.menu
        if data.receiving is not None:
            features["receiving"] = data.receiving
        if data.assistant is not None:
            features["assistant"] = data.assistant
        if data.selling_prices is not None:
            features["selling_prices"] = data.selling_prices

        kitchen.features = features
        return await self._repo.update(kitchen)
