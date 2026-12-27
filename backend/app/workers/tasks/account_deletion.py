"""Arq cron task: remove the personal data of accounts whose deletion grace period is over (S6)."""

from __future__ import annotations

import structlog
from starlette.concurrency import run_in_threadpool

from app.core.database import AsyncSessionFactory
from app.integrations.storage.service import get_storage_service
from app.modules.authentication.account_deletion import purge_due_accounts

logger = structlog.get_logger(__name__)


async def purge_deleted_accounts(ctx: dict) -> None:  # type: ignore[type-arg]
    """Daily: purge every account whose deletion is due (images first, then the data)."""
    storage = get_storage_service()

    async def delete_image(url: str) -> None:
        await run_in_threadpool(storage.delete_image, url)

    async with AsyncSessionFactory() as db:
        purged = await purge_due_accounts(db, delete_image)
    logger.info("accounts_purged", count=purged)
