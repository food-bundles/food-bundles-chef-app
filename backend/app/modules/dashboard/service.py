"""Home history (round 3, R6). Read only: counts per kitchen day from existing tables."""

from __future__ import annotations

from collections import defaultdict
from datetime import UTC, date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.commands import CANCELLED, DECLINED, HANDED, SERVED
from app.modules.commands.models import Command
from app.modules.dashboard.schemas import HomeDay, HomeHistoryResponse
from app.modules.inventory.models import InventoryEntry
from app.modules.kitchens.models import Kitchen
from app.modules.receiving.models import DeliveryReceiving
from app.shared.kitchen_time import kitchen_today, kitchen_zone

COUNT_ENTRY = "count"


class HomeHistoryService:
    def __init__(self, db: AsyncSession) -> None:
        self._db = db

    async def history(
        self, kitchen: Kitchen, days: int, now: datetime | None = None
    ) -> HomeHistoryResponse:
        """Commands, received lines and stock counts per kitchen day, for the last `days` days
        (today included). Days with no data are left out; newest first."""
        tz = kitchen_zone(kitchen)
        today = kitchen_today(kitchen, now)
        first = today - timedelta(days=days - 1)
        since = datetime.combine(first, time.min, tzinfo=tz).astimezone(UTC)
        per_day: dict[date, HomeDay] = defaultdict(lambda: HomeDay(day=today))

        def bucket(day: date) -> HomeDay:
            row = per_day[day]
            row.day = day
            return row

        commands = await self._db.execute(
            select(Command.service_date, Command.status).where(
                Command.kitchen_id == kitchen.id,
                Command.service_date >= first,
                Command.service_date <= today,
            )
        )
        for service_date, status in commands.all():
            row = bucket(service_date)
            row.commands_total += 1
            if status in (SERVED, HANDED):
                row.commands_served += 1
            elif status == CANCELLED:
                row.commands_cancelled += 1
            elif status == DECLINED:
                row.commands_declined += 1

        received = await self._db.execute(
            select(DeliveryReceiving.received_at).where(
                DeliveryReceiving.kitchen_id == kitchen.id,
                DeliveryReceiving.received_at >= since,
            )
        )
        for (at,) in received.all():
            day = _local_day(at, tz)
            if first <= day <= today:
                bucket(day).lines_received += 1

        counts = await self._db.execute(
            select(InventoryEntry.recorded_at).where(
                InventoryEntry.kitchen_id == kitchen.id,
                InventoryEntry.entry_type == COUNT_ENTRY,
                InventoryEntry.recorded_at >= since,
            )
        )
        for (at,) in counts.all():
            day = _local_day(at, tz)
            if first <= day <= today:
                bucket(day).stock_counts += 1

        last_count_at = (
            await self._db.execute(
                select(func.max(InventoryEntry.recorded_at)).where(
                    InventoryEntry.kitchen_id == kitchen.id,
                    InventoryEntry.entry_type == COUNT_ENTRY,
                )
            )
        ).scalar_one_or_none()

        return HomeHistoryResponse(
            today=today,
            last_count_at=_aware(last_count_at) if last_count_at else None,
            days=sorted(per_day.values(), key=lambda d: d.day, reverse=True),
        )


def _aware(at: datetime) -> datetime:
    """SQLite returns naive UTC datetimes; Postgres returns aware ones."""
    return at if at.tzinfo else at.replace(tzinfo=UTC)


def _local_day(at: datetime, tz: ZoneInfo) -> date:
    return _aware(at).astimezone(tz).date()
