"""The test suite never reaches a real outside service (round 3 follow-up).

backend/.env can turn AI on with real keys, upload to Cloudinary and send SMS. conftest.py forces
fake or disabled providers and blocks real outbound HTTP and DNS; these tests prove both.
"""

from __future__ import annotations

import socket
from pathlib import Path

import httpx
import pytest
from app.core.config import settings
from app.integrations.storage.service import StorageService

from tests.conftest import NetworkGuard, OutboundNetworkBlockedError


def test_outside_providers_are_forced_off() -> None:
    assert settings.AI_ENABLED is False
    assert settings.ANTHROPIC_API_KEY.get_secret_value() == ""
    assert settings.MODEL_API_KEY.get_secret_value() == ""
    assert settings.OBJECT_STORAGE_PROVIDER == "local"
    assert settings.CLOUDINARY_API_SECRET.get_secret_value() == ""
    assert settings.OTP_PROVIDER == "mock"
    assert settings.SMS_API_KEY.get_secret_value() == ""
    assert settings.FOOD_BUNDLES_CATALOG_PROVIDER == "mock"
    assert settings.EXCHANGE_RATE_API_KEY.get_secret_value() == ""


def test_local_storage_writes_to_a_temporary_folder_not_the_repo() -> None:
    backend_root = Path(__file__).resolve().parents[2]
    storage = Path(settings.LOCAL_STORAGE_PATH).resolve()
    assert backend_root not in storage.parents
    url = StorageService().upload_image(b"\xff\xd8\xff\xe0test", "chefs")
    assert url.startswith("/storage/chefs/")


async def test_real_http_is_blocked_and_recorded(network_guard: NetworkGuard) -> None:
    async with httpx.AsyncClient() as client:
        with pytest.raises(OutboundNetworkBlockedError):
            await client.get("https://api.anthropic.com/v1/messages")
    with pytest.raises(OutboundNetworkBlockedError):
        httpx.post("https://api.cloudinary.com/v1_1/demo/image/upload")
    assert network_guard.attempts == [
        "HTTP GET api.anthropic.com",
        "HTTP POST api.cloudinary.com",
    ]
    network_guard.attempts.clear()  # expected here; any other test with an attempt fails


def test_dns_of_outside_names_is_blocked(network_guard: NetworkGuard) -> None:
    with pytest.raises(OutboundNetworkBlockedError):
        socket.getaddrinfo("api.pindo.io", 443)
    assert network_guard.attempts == ["DNS api.pindo.io"]
    network_guard.attempts.clear()
    assert socket.getaddrinfo("127.0.0.1", 80)  # local names still resolve


async def test_mocked_transports_still_work() -> None:
    transport = httpx.MockTransport(lambda request: httpx.Response(200, json={"ok": True}))
    async with httpx.AsyncClient(transport=transport) as client:
        resp = await client.get("https://api.anthropic.com/v1/models")
    assert resp.json() == {"ok": True}
