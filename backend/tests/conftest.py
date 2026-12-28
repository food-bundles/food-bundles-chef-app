from __future__ import annotations

import asyncio
import ipaddress
import os
import socket
import tempfile
from collections.abc import AsyncGenerator, Iterator
from typing import Any

# Set required env vars before any app module is imported so pydantic-settings
# can construct Settings() successfully in the test process.
os.environ.setdefault("SECRET_KEY", "test-secret-key-not-for-production-use")
os.environ.setdefault("DATABASE_URL", "sqlite+aiosqlite:///:memory:")
os.environ.setdefault("APP_ENV", "development")
# Never send a real SMS from the test suite. pydantic-settings reads backend/.env, which may
# select a real provider (e.g. OTP_PROVIDER=pindo); an environment variable wins over .env,
# so this is forced (not setdefault) to the in-process fake.
os.environ["OTP_PROVIDER"] = "mock"
# The same for every other outside service (round 3 follow-up): backend/.env may turn AI on with a
# real Anthropic / Meta key, upload to Cloudinary, or point at live Food Bundles. Tests that need a
# provider switch it on themselves with fake keys and a mocked transport.
os.environ["AI_ENABLED"] = "false"
os.environ["ANTHROPIC_API_KEY"] = ""
os.environ["MODEL_API_KEY"] = ""
os.environ["OBJECT_STORAGE_PROVIDER"] = "local"
os.environ["LOCAL_STORAGE_PATH"] = tempfile.mkdtemp(prefix="chef-test-storage-")
os.environ["CLOUDINARY_CLOUD_NAME"] = ""
os.environ["CLOUDINARY_API_KEY"] = ""
os.environ["CLOUDINARY_API_SECRET"] = ""
os.environ["SMS_API_KEY"] = ""
os.environ["FOOD_BUNDLES_CATALOG_PROVIDER"] = "mock"
os.environ["FOOD_BUNDLES_API_URL"] = ""
os.environ["FOOD_BUNDLES_API_KEY"] = ""
os.environ["EXCHANGE_RATE_API_KEY"] = ""
os.environ["EXPO_ACCESS_TOKEN"] = ""
# Nothing listens on port 1: the AI kill switch reads "not set" instead of the dev Redis.
os.environ["REDIS_URL"] = "redis://127.0.0.1:1/0"

import httpx
import pytest
import pytest_asyncio
from app.core.config import settings
from app.core.database import Base, get_db
from app.core.rate_limit import limiter
from app.integrations.sms.base import SmsProvider
from app.integrations.sms.mock_provider import MockSmsProvider
from app.main import app
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

# Use an in-memory SQLite database for tests (swap for PostgreSQL in CI if needed)
TEST_DATABASE_URL = "sqlite+aiosqlite:///:memory:"


@pytest.fixture(scope="session")
def event_loop_policy() -> asyncio.DefaultEventLoopPolicy:
    return asyncio.DefaultEventLoopPolicy()


class OutboundNetworkBlockedError(RuntimeError):
    """A test tried to reach a real host. Mock the transport instead."""


_LOCAL_HOSTS = {"localhost", "test", "testserver"}


def _is_local(host: str | None) -> bool:
    if not host:
        return True
    if host.lower() in _LOCAL_HOSTS:
        return True
    try:
        return ipaddress.ip_address(host).is_loopback
    except ValueError:
        return False


class NetworkGuard:
    """Records every attempt to reach a non-local host; the test fails afterwards.

    Recording matters: AI and storage code catch network errors (fallback, 503), so a raised
    error alone could be swallowed and the test would still pass.
    """

    def __init__(self) -> None:
        self.attempts: list[str] = []

    def block(self, what: str) -> OutboundNetworkBlockedError:
        self.attempts.append(what)
        return OutboundNetworkBlockedError(f"Real network call blocked in tests: {what}")


@pytest.fixture(autouse=True)
def network_guard(monkeypatch: pytest.MonkeyPatch) -> Iterator[NetworkGuard]:
    """Block real outbound HTTP (httpx real transports, which the Anthropic SDK also uses) and
    DNS lookups of non-local names. ASGITransport and httpx.MockTransport are not affected."""
    guard = NetworkGuard()
    real_getaddrinfo = socket.getaddrinfo

    def guarded_getaddrinfo(host: Any, *args: Any, **kwargs: Any) -> Any:
        name = host.decode() if isinstance(host, bytes) else host
        if not _is_local(name):
            raise guard.block(f"DNS {name}")
        return real_getaddrinfo(host, *args, **kwargs)

    real_sync = httpx.HTTPTransport.handle_request
    real_async = httpx.AsyncHTTPTransport.handle_async_request

    def guarded_sync(self: httpx.HTTPTransport, request: httpx.Request) -> httpx.Response:
        if not _is_local(request.url.host):
            raise guard.block(f"HTTP {request.method} {request.url.host}")
        return real_sync(self, request)

    async def guarded_async(
        self: httpx.AsyncHTTPTransport, request: httpx.Request
    ) -> httpx.Response:
        if not _is_local(request.url.host):
            raise guard.block(f"HTTP {request.method} {request.url.host}")
        return await real_async(self, request)

    monkeypatch.setattr(socket, "getaddrinfo", guarded_getaddrinfo)
    monkeypatch.setattr(httpx.HTTPTransport, "handle_request", guarded_sync)
    monkeypatch.setattr(httpx.AsyncHTTPTransport, "handle_async_request", guarded_async)
    yield guard
    if guard.attempts:
        pytest.fail(
            "This test tried to reach a real outside service: "
            + ", ".join(guard.attempts)
            + ". Mock the transport or the provider."
        )


@pytest.fixture(autouse=True)
def fresh_rate_limits() -> None:
    """Every test calls from the same address: start each one with unused limits."""
    limiter.reset()


@pytest.fixture(autouse=True)
def fake_sms_provider(monkeypatch: pytest.MonkeyPatch) -> None:
    """Second guard: every OTP request in a test goes to the fake provider.

    Even if a test changes settings.OTP_PROVIDER, the auth router's factory is replaced.
    """
    monkeypatch.setattr(settings, "OTP_PROVIDER", "mock")

    def _fake() -> SmsProvider:
        return MockSmsProvider()

    monkeypatch.setattr("app.modules.authentication.router.get_sms_provider", _fake)


@pytest_asyncio.fixture(scope="session")
async def test_engine():
    engine = create_async_engine(TEST_DATABASE_URL, echo=False)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    yield engine
    await engine.dispose()


@pytest_asyncio.fixture
async def db(test_engine) -> AsyncGenerator[AsyncSession, None]:
    factory = async_sessionmaker(test_engine, expire_on_commit=False, autoflush=False)
    async with factory() as session:
        yield session
        await session.rollback()


@pytest_asyncio.fixture
async def client(db: AsyncSession) -> AsyncGenerator[AsyncClient, None]:
    async def override_get_db() -> AsyncGenerator[AsyncSession, None]:
        yield db

    app.dependency_overrides[get_db] = override_get_db

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        yield ac

    app.dependency_overrides.clear()
