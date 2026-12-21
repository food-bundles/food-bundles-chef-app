from __future__ import annotations

import structlog

from app.integrations.email.base import EmailProvider, mask_email

logger = structlog.get_logger(__name__)


class MockEmailProvider(EmailProvider):
    """Development and test provider: keeps the messages in memory, never sends email.

    The message text (which may hold a sign-in code) is never logged.
    """

    def __init__(self) -> None:
        self.sent: list[tuple[str, str, str]] = []

    async def send(self, to: str, subject: str, text: str) -> None:
        self.sent.append((to, subject, text))
        logger.info("mock_email_sent", to=mask_email(to), subject=subject)
