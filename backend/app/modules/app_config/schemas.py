from __future__ import annotations

from pydantic import BaseModel


class AppConfigOut(BaseModel):
    """What the app checks at launch: update prompts and server switches (no chef data)."""

    # Below this version the app shows "Update required" (null = no minimum).
    min_app_version: str | None
    # Below this version the app shows a dismissible "update available" banner (null = none).
    recommended_app_version: str | None
    # Ordering through Food Bundles in the app (assumption D2: off until a supervised live order).
    fb_ordering_enabled: bool
    android_store_url: str | None
    ios_store_url: str | None
