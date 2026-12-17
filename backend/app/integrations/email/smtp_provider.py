from __future__ import annotations

import asyncio
import smtplib
import ssl
from email.message import EmailMessage

import certifi
import structlog

from app.core.config import settings
from app.integrations.email.base import EmailProvider, mask_email

logger = structlog.get_logger(__name__)

_TIMEOUT_SECONDS = 10.0


class SmtpEmailProvider(EmailProvider):
    """Email through any SMTP server (settings SMTP_*). Runs smtplib in a worker thread."""

    async def send(self, to: str, subject: str, text: str) -> None:
        message = EmailMessage()
        message["From"] = settings.SMTP_FROM
        message["To"] = to
        message["Subject"] = subject
        message.set_content(text)
        try:
            await asyncio.to_thread(self._send_sync, message)
        except (smtplib.SMTPException, OSError) as exc:
            # Never log the message text (it may hold a sign-in code) or the full address.
            logger.error("smtp_send_failed", to=mask_email(to), error=type(exc).__name__)
            raise
        logger.info("smtp_sent", to=mask_email(to))

    @staticmethod
    def _send_sync(message: EmailMessage) -> None:
        context = ssl.create_default_context(cafile=certifi.where())
        host, port = settings.SMTP_HOST, settings.SMTP_PORT
        password = settings.SMTP_PASSWORD.get_secret_value()
        if settings.SMTP_SECURITY == "ssl":
            with smtplib.SMTP_SSL(host, port, timeout=_TIMEOUT_SECONDS, context=context) as smtp:
                if settings.SMTP_USERNAME:
                    smtp.login(settings.SMTP_USERNAME, password)
                smtp.send_message(message)
            return
        with smtplib.SMTP(host, port, timeout=_TIMEOUT_SECONDS) as smtp:
            if settings.SMTP_SECURITY == "starttls":
                smtp.starttls(context=context)
            if settings.SMTP_USERNAME:
                smtp.login(settings.SMTP_USERNAME, password)
            smtp.send_message(message)
