"""Arq worker entry point.

Run with:
    arq app.workers.scheduler.WorkerSettings

Tasks:
    send_push_notification   — fire-and-forget push to chef device
    sync_order_to_food_bundles — POST order to Food Bundles API after submit

Cron jobs (UTC):
    refresh_catalog          — hourly, pulls latest products from Food Bundles API
    send_low_stock_reminders — hourly; each kitchen at 07:00 in its own time zone
    refresh_exchange_rates   — at startup, 01:15 and 13:15; the only writer of exchange_rates
    purge_deleted_accounts   — daily at 02:30; personal data of accounts past their deletion date
"""

from __future__ import annotations

from typing import Any, ClassVar

from arq import cron
from arq.connections import RedisSettings

from app.core.config import settings
from app.workers.tasks.account_deletion import purge_deleted_accounts
from app.workers.tasks.catalog_refresh import refresh_catalog
from app.workers.tasks.daily_reminders import send_low_stock_reminders
from app.workers.tasks.exchange_rates import refresh_exchange_rates
from app.workers.tasks.order_sync import sync_order_to_food_bundles
from app.workers.tasks.push_notifications import send_push_notification


async def startup(ctx: dict) -> None:  # type: ignore[type-arg]
    import structlog

    structlog.get_logger(__name__).info("worker_startup")


async def shutdown(ctx: dict) -> None:  # type: ignore[type-arg]
    import structlog

    structlog.get_logger(__name__).info("worker_shutdown")


class WorkerSettings:
    redis_settings = RedisSettings.from_dsn(settings.REDIS_URL)
    on_startup = startup
    on_shutdown = shutdown

    functions: ClassVar[list[Any]] = [
        send_push_notification,
        sync_order_to_food_bundles,
    ]

    cron_jobs: ClassVar[list[Any]] = [
        # Refresh catalog every hour at :00
        cron(refresh_catalog, hour=None, minute=0),
        # Low-stock reminders: every hour; each kitchen is picked at its own local 07:00
        cron(send_low_stock_reminders, hour=None, minute=0),
        # Exchange rates: twice a day, so one failed run is retried the same day
        # (also once at startup, so a fresh deploy has rates and passes check_worker).
        cron(refresh_exchange_rates, hour={1, 13}, minute=15, run_at_startup=True),
        # Account deletion (S6): accounts whose grace period is over lose their personal data.
        cron(purge_deleted_accounts, hour=2, minute=30),
    ]

    # Heartbeat key read by `arq ... --check` (the container health check), every 60 s.
    health_check_interval = 60

    # Keep job results for 24 h for debugging
    keep_result = 86_400
    # Retry failed jobs once after 60 s
    max_tries = 2
