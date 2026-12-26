"""Version labels on every request log line; optional 426 for old app versions (S2.4)."""

from __future__ import annotations

import pytest
from app.core.app_version import client_platform_label, client_version_label, upgrade_required
from app.core.config import settings
from app.core.middleware import request_log_context
from httpx import AsyncClient

# Any signed-in route: without a token it answers 401, which proves the version gate let it in.
PROTECTED = "/api/v1/kitchens"


@pytest.fixture
def hard_minimum(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "MIN_APP_VERSION_HARD", "1.0.1")
    monkeypatch.setattr(settings, "BLOCK_UNVERSIONED_CLIENTS", False)


async def test_gate_is_off_without_a_hard_minimum(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(settings, "MIN_APP_VERSION_HARD", "")
    monkeypatch.setattr(settings, "BLOCK_UNVERSIONED_CLIENTS", True)
    response = await client.get(PROTECTED, headers={"X-App-Version": "0.1"})
    assert response.status_code == 401


@pytest.mark.usefixtures("hard_minimum")
async def test_old_version_gets_426_with_a_json_message(client: AsyncClient) -> None:
    response = await client.get(
        PROTECTED, headers={"X-App-Version": "1.0.0", "X-App-Platform": "android"}
    )
    assert response.status_code == 426
    body = response.json()
    assert body["error"]["code"] == "UPGRADE_REQUIRED"
    assert body["error"]["message"]
    assert response.headers.get("X-Request-ID")


@pytest.mark.usefixtures("hard_minimum")
async def test_current_and_newer_versions_pass(client: AsyncClient) -> None:
    for version in ("1.0.1", "1.0.1.0", "1.2"):
        response = await client.get(PROTECTED, headers={"X-App-Version": version})
        assert response.status_code == 401, version


@pytest.mark.usefixtures("hard_minimum")
async def test_unversioned_requests_pass_unless_blocked(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    # App 1.0.0 sends no version header; an unreadable one counts the same.
    assert (await client.get(PROTECTED)).status_code == 401
    assert (await client.get(PROTECTED, headers={"X-App-Version": "abc"})).status_code == 401
    monkeypatch.setattr(settings, "BLOCK_UNVERSIONED_CLIENTS", True)
    assert (await client.get(PROTECTED)).status_code == 426
    assert (await client.get(PROTECTED, headers={"X-App-Version": "abc"})).status_code == 426


@pytest.mark.usefixtures("hard_minimum")
async def test_app_config_and_health_are_never_refused(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(settings, "BLOCK_UNVERSIONED_CLIENTS", True)
    old = {"X-App-Version": "1.0.0"}
    assert (await client.get("/api/v1/app/config", headers=old)).status_code == 200
    assert (await client.get("/health", headers=old)).status_code == 200
    assert (await client.get("/api/v1/app/config")).status_code == 200


def test_settings_refuse_a_badly_written_hard_minimum() -> None:
    from app.core.config import Settings
    from pydantic import ValidationError

    with pytest.raises(ValidationError):
        Settings(MIN_APP_VERSION_HARD="latest")


def test_upgrade_required_rule() -> None:
    assert not upgrade_required("1.0.0", "", block_unversioned=True)
    assert upgrade_required("1.0.0", "1.0.1", block_unversioned=False)
    assert not upgrade_required("1.0.1", "1.0.1", block_unversioned=False)
    assert not upgrade_required(None, "1.0.1", block_unversioned=False)
    assert upgrade_required(None, "1.0.1", block_unversioned=True)
    assert upgrade_required("x", "1.0.1", block_unversioned=True)


def test_log_labels_never_carry_raw_header_text() -> None:
    assert client_version_label("1.0.1") == "1.0.1"
    assert client_version_label(" 1.0 ") == "1.0"
    assert client_version_label(None) == "none"
    assert client_version_label("1.0\nfake=log") == "invalid"
    assert client_platform_label("Android") == "android"
    assert client_platform_label("ios") == "ios"
    assert client_platform_label("symbian") == "other"
    assert client_platform_label("") == "none"


def test_request_log_context_reads_both_headers() -> None:
    headers = {"x-app-version": "1.0.1", "x-app-platform": "ios"}
    assert request_log_context(headers) == {"app_version": "1.0.1", "app_platform": "ios"}
    assert request_log_context({}) == {"app_version": "none", "app_platform": "none"}
