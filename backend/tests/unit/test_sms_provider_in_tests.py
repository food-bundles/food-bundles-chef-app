from __future__ import annotations

from app.core.config import settings
from app.integrations.sms.factory import get_sms_provider
from app.integrations.sms.mock_provider import MockSmsProvider
from app.modules.authentication import router as auth_router


def test_settings_select_the_fake_sms_provider() -> None:
    """The suite must never reach a real SMS gateway (conftest forces OTP_PROVIDER=mock)."""
    assert settings.OTP_PROVIDER == "mock"
    assert isinstance(get_sms_provider(), MockSmsProvider)


def test_auth_router_uses_the_fake_sms_provider() -> None:
    assert isinstance(auth_router.get_sms_provider(), MockSmsProvider)
