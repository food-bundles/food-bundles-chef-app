from __future__ import annotations

from app.core.config import settings
from app.integrations.email.base import EmailProvider
from app.integrations.email.mock_provider import MockEmailProvider

_mock: MockEmailProvider | None = None


def get_email_provider() -> EmailProvider | None:
    """The configured email provider, or None when email is off (EMAIL_PROVIDER=none)."""
    global _mock
    if settings.EMAIL_PROVIDER == "mock":
        if _mock is None:
            _mock = MockEmailProvider()
        return _mock
    if settings.EMAIL_PROVIDER == "smtp":
        if not settings.SMTP_HOST or not settings.SMTP_FROM:
            return None
        from app.integrations.email.smtp_provider import SmtpEmailProvider

        return SmtpEmailProvider()
    return None
