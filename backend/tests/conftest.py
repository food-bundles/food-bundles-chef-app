from __future__ import annotations

import asyncio
import os
from collections.abc import AsyncGenerator

# Set required env vars before any app module is imported so pydantic-settings
# can construct Settings() successfully in the test process.
os.environ.setdefault("SECRET_KEY", "test-secret-key-not-for-production-use")
os.environ.setdefault("DATABASE_URL", "sqlite+aiosqlite:///:memory:")
os.environ.setdefault("APP_ENV", "development")
# Never send a real SMS from the test suite. pydantic-settings reads backend/.env, which may
# select a real provider (e.g. OTP_PROVIDER=pindo); an environment variable wins over .env,
# so this is forced (not setdefault) to the in-process fake.
os.environ["OTP_PROVIDER"] = "mock"

import pytest
import pytest_asyncio
from app.core.config import settings
from app.core.database import Base, get_db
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
