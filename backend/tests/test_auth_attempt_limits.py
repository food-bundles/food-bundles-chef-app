"""Sign-in limits, tested with the real per-request transaction.

The shared ``client`` fixture keeps one session open for the whole test, so it can't show that an
error answer rolls the request back. Here every request gets its own session, as in production.
"""

from __future__ import annotations

from collections.abc import AsyncGenerator
from pathlib import Path

import pytest
import pytest_asyncio
from app.core import database
from app.core.config import Settings, settings
from app.core.database import Base
from app.main import app
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

pytestmark = pytest.mark.asyncio

REQUEST = "/api/v1/auth/otp/request"
VERIFY = "/api/v1/auth/otp/verify"
REFRESH = "/api/v1/auth/token/refresh"


@pytest_asyncio.fixture
async def real_client(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> AsyncGenerator[AsyncClient, None]:
    engine = create_async_engine(f"sqlite+aiosqlite:///{tmp_path / 'auth.db'}")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    factory = async_sessionmaker(engine, expire_on_commit=False, autoflush=False)
    monkeypatch.setattr(database, "AsyncSessionFactory", factory)
    monkeypatch.setattr("app.modules.authentication.service.generate_otp", lambda: "123456")
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        yield client
    await engine.dispose()


async def test_wrong_codes_are_counted_and_then_the_code_stops_working(
    real_client: AsyncClient,
) -> None:
    phone = "+250780009001"
    await real_client.post(REQUEST, json={"phone_number": phone})
    for _ in range(settings.OTP_MAX_ATTEMPTS):
        resp = await real_client.post(VERIFY, json={"phone_number": phone, "code": "000000"})
        assert resp.status_code != 200
    # The right code no longer opens the account: the guesses were used up
    resp = await real_client.post(VERIFY, json={"phone_number": phone, "code": "123456"})
    assert resp.status_code != 200
    assert resp.json()["error"]["code"] == "OTP_MAX_ATTEMPTS"


async def test_a_reused_refresh_token_really_ends_the_sign_in(real_client: AsyncClient) -> None:
    phone = "+250780009002"
    await real_client.post(REQUEST, json={"phone_number": phone})
    first = (
        await real_client.post(VERIFY, json={"phone_number": phone, "code": "123456"})
    ).json()["refresh_token"]
    second = (await real_client.post(REFRESH, json={"refresh_token": first})).json()[
        "refresh_token"
    ]
    third = (await real_client.post(REFRESH, json={"refresh_token": second})).json()[
        "refresh_token"
    ]
    # An old token comes back: someone else has a copy, so every copy must stop working
    assert (await real_client.post(REFRESH, json={"refresh_token": first})).status_code == 401
    assert (await real_client.post(REFRESH, json={"refresh_token": third})).status_code == 401


async def test_one_number_gets_a_limited_number_of_codes(
    real_client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(settings, "OTP_RESEND_COOLDOWN_SECONDS", 0)
    phone = "+250780009003"
    for _ in range(settings.OTP_MAX_PER_PHONE):
        assert (await real_client.post(REQUEST, json={"phone_number": phone})).status_code == 200
    resp = await real_client.post(REQUEST, json={"phone_number": phone})
    assert resp.status_code == 429
    assert resp.json()["error"]["code"] == "OTP_TOO_MANY_CODES"
    # Another number is not affected
    other = await real_client.post(REQUEST, json={"phone_number": "+250780009004"})
    assert other.status_code == 200


async def test_one_address_cannot_send_codes_to_many_numbers(real_client: AsyncClient) -> None:
    answers = [
        (
            await real_client.post(REQUEST, json={"phone_number": f"+2507800091{n:02d}"})
        ).status_code
        for n in range(31)
    ]
    assert answers[:30] == [200] * 30
    assert answers[30] == 429


SAFE = {
    "APP_ENV": "production",
    "SECRET_KEY": "x" * 40,
    "OTP_PROVIDER": "pindo",
    "DEBUG": False,
    "DATABASE_URL": "sqlite+aiosqlite:///:memory:",
}


@pytest.mark.parametrize(
    "unsafe",
    [
        {"OTP_PROVIDER": "mock"},
        {"SECRET_KEY": "short"},
        {"SECRET_KEY": "change-me-generate-with-openssl-rand-hex-32"},
        {"DEBUG": True},
    ],
)
async def test_production_refuses_development_settings(unsafe: dict[str, object]) -> None:
    Settings(**SAFE)
    with pytest.raises(ValueError, match="Unsafe production settings"):
        Settings(**{**SAFE, **unsafe})
