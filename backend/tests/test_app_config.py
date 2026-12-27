"""GET /api/v1/app/config: update prompts and server switches (security hardening S2.1)."""

from __future__ import annotations

import pytest
from app.core.app_version import parse_app_version, version_below
from app.core.config import Settings, settings
from httpx import AsyncClient
from pydantic import ValidationError


def test_code_defaults_keep_ordering_off_and_prompts_empty() -> None:
    fields = Settings.model_fields
    assert fields["FB_ORDERING_ENABLED"].default is False
    assert fields["MIN_APP_VERSION"].default == ""
    assert fields["RECOMMENDED_APP_VERSION"].default == ""
    assert fields["IOS_STORE_URL"].default == ""
    assert fields["ANDROID_STORE_URL"].default.endswith("?id=com.foodbundles.chefapp")


async def test_config_needs_no_sign_in_and_empty_values_are_null(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(settings, "MIN_APP_VERSION", "")
    monkeypatch.setattr(settings, "RECOMMENDED_APP_VERSION", "")
    monkeypatch.setattr(settings, "FB_ORDERING_ENABLED", False)
    monkeypatch.setattr(settings, "ANDROID_STORE_URL", "")
    monkeypatch.setattr(settings, "IOS_STORE_URL", "  ")

    response = await client.get("/api/v1/app/config")

    assert response.status_code == 200
    assert response.json() == {
        "min_app_version": None,
        "recommended_app_version": None,
        "fb_ordering_enabled": False,
        "android_store_url": None,
        "ios_store_url": None,
    }


async def test_config_returns_the_env_values(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(settings, "MIN_APP_VERSION", "1.0.1")
    monkeypatch.setattr(settings, "RECOMMENDED_APP_VERSION", "1.0.2")
    monkeypatch.setattr(settings, "FB_ORDERING_ENABLED", True)
    monkeypatch.setattr(settings, "ANDROID_STORE_URL", "https://play.example/app")
    monkeypatch.setattr(settings, "IOS_STORE_URL", "https://apps.example/app")

    response = await client.get("/api/v1/app/config")

    assert response.status_code == 200
    assert response.json() == {
        "min_app_version": "1.0.1",
        "recommended_app_version": "1.0.2",
        "fb_ordering_enabled": True,
        "android_store_url": "https://play.example/app",
        "ios_store_url": "https://apps.example/app",
    }


def test_settings_refuse_a_badly_written_version() -> None:
    with pytest.raises(ValidationError):
        Settings(MIN_APP_VERSION="v1.0")
    assert Settings(RECOMMENDED_APP_VERSION=" 1.2 ").RECOMMENDED_APP_VERSION == "1.2"


@pytest.mark.parametrize(
    ("text", "parsed"),
    [
        ("1.0.1", (1, 0, 1)),
        (" 2 ", (2,)),
        ("1.2.3.4", (1, 2, 3, 4)),
        ("1.2.3.4.5", None),
        ("v1.0", None),
        ("1.0.1-beta", None),
        ("", None),
        (None, None),
    ],
)
def test_parse_app_version(text: str | None, parsed: tuple[int, ...] | None) -> None:
    assert parse_app_version(text) == parsed


def test_version_below_pads_missing_groups() -> None:
    assert version_below((1, 0, 0), (1, 0, 1))
    assert not version_below((1, 0, 1), (1, 0, 1))
    assert not version_below((1, 0), (1, 0, 0))
    assert version_below((1, 0), (1, 0, 0, 1))
    assert not version_below((1, 10), (1, 9, 9))
