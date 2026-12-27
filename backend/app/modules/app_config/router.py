"""Public app configuration (security hardening S2).

No sign-in: the app reads it at launch and when it comes back to the foreground, with or
without a session. It holds no chef or kitchen data, only values from env vars, so there is
nothing to isolate per kitchen. The global per-IP rate limit applies.
"""

from __future__ import annotations

from fastapi import APIRouter

from app.core.config import settings
from app.modules.app_config.schemas import AppConfigOut

router = APIRouter(prefix="/app", tags=["app"])


def _or_none(value: str) -> str | None:
    text = value.strip()
    return text or None


@router.get("/config", response_model=AppConfigOut)
async def get_app_config() -> AppConfigOut:
    """Minimum and recommended app versions, store links and the Food Bundles ordering switch."""
    return AppConfigOut(
        min_app_version=_or_none(settings.MIN_APP_VERSION),
        recommended_app_version=_or_none(settings.RECOMMENDED_APP_VERSION),
        fb_ordering_enabled=settings.FB_ORDERING_ENABLED,
        android_store_url=_or_none(settings.ANDROID_STORE_URL),
        ios_store_url=_or_none(settings.IOS_STORE_URL),
    )
