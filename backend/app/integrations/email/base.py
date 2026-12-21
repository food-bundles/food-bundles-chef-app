from __future__ import annotations

from abc import ABC, abstractmethod


class EmailProvider(ABC):
    """Interface for sending email. Swap implementations via the EMAIL_PROVIDER env var."""

    @abstractmethod
    async def send(self, to: str, subject: str, text: str) -> None:
        """Send a plain-text email. Raises on failure."""


def mask_email(email: str) -> str:
    """`j***@example.com`: safe for logs (never log the full address)."""
    local, _, domain = email.partition("@")
    return f"{local[:1]}***@{domain}" if domain else "***"
