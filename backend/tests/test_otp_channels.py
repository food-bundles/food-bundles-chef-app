"""Sign-in codes by SMS and by the email saved on the account (device test, session 7).

Device bug B1: the answer never reveals whether a number has an account. It says "sms" when the
SMS provider accepted the code; the copy to the account's saved email is sent without saying so.
"""

from __future__ import annotations

import pytest
from app.core.exceptions import AppError
from app.integrations.email.base import EmailProvider
from app.integrations.email.mock_provider import MockEmailProvider
from app.integrations.sms.base import SmsProvider
from app.integrations.sms.mock_provider import MockSmsProvider
from httpx import AsyncClient

pytestmark = pytest.mark.asyncio

ROUTER = "app.modules.authentication.router"


class FailingSms(SmsProvider):
    async def send_otp(self, phone_number: str, code: str) -> None:
        raise AppError("Could not send verification code. Please try again.")


class FailingEmail(EmailProvider):
    async def send(self, to: str, subject: str, text: str) -> None:
        raise OSError("smtp down")


def _pin_code(monkeypatch) -> None:
    monkeypatch.setattr("app.modules.authentication.service.generate_otp", lambda: "424242")


async def _sign_in(client: AsyncClient, phone: str) -> dict:
    await client.post("/api/v1/auth/otp/request", json={"phone_number": phone})
    resp = await client.post(
        "/api/v1/auth/otp/verify", json={"phone_number": phone, "code": "424242"}
    )
    assert resp.status_code == 200
    return {"Authorization": f"Bearer {resp.json()['access_token']}"}


async def _expire_cooldown(monkeypatch) -> None:
    monkeypatch.setattr("app.core.config.settings.OTP_RESEND_COOLDOWN_SECONDS", 0)


async def test_new_phone_gets_sms_only(client: AsyncClient, monkeypatch) -> None:
    mail = MockEmailProvider()
    monkeypatch.setattr(f"{ROUTER}.get_email_provider", lambda: mail)
    resp = await client.post("/api/v1/auth/otp/request", json={"phone_number": "+250781110001"})
    assert resp.status_code == 200
    assert resp.json()["channels"] == ["sms"]
    assert mail.sent == []


async def test_saved_email_gets_a_copy_without_saying_so(client: AsyncClient, monkeypatch) -> None:
    _pin_code(monkeypatch)
    await _expire_cooldown(monkeypatch)
    mail = MockEmailProvider()
    monkeypatch.setattr(f"{ROUTER}.get_email_provider", lambda: mail)
    phone = "+250781110002"
    auth = await _sign_in(client, phone)
    patched = await client.patch(
        "/api/v1/auth/me", json={"email": "chef.two@example.com"}, headers=auth
    )
    assert patched.status_code == 200
    mail.sent.clear()

    resp = await client.post("/api/v1/auth/otp/request", json={"phone_number": phone})
    assert resp.status_code == 200
    assert resp.json()["channels"] == ["sms"]  # the same as for a number with no account
    assert len(mail.sent) == 1
    to, _subject, text = mail.sent[0]
    assert to == "chef.two@example.com"
    assert "424242" in text


async def test_sms_failure_still_emails_the_saved_address(client: AsyncClient, monkeypatch) -> None:
    _pin_code(monkeypatch)
    await _expire_cooldown(monkeypatch)
    mail = MockEmailProvider()
    monkeypatch.setattr(f"{ROUTER}.get_email_provider", lambda: mail)
    phone = "+250781110003"
    auth = await _sign_in(client, phone)
    await client.patch("/api/v1/auth/me", json={"email": "chef.three@example.com"}, headers=auth)

    monkeypatch.setattr(f"{ROUTER}.get_sms_provider", lambda: FailingSms())
    mail.sent.clear()
    resp = await client.post("/api/v1/auth/otp/request", json={"phone_number": phone})
    assert resp.status_code == 503  # the same answer as for a number with no account
    assert resp.json()["error"]["code"] == "OTP_DELIVERY_FAILED"
    assert len(mail.sent) == 1  # the copy still went to the saved address
    verify = await client.post(
        "/api/v1/auth/otp/verify", json={"phone_number": phone, "code": "424242"}
    )
    assert verify.status_code == 200


async def test_sms_failure_waits_the_usual_cooldown(client: AsyncClient, monkeypatch) -> None:
    """Every number waits the same cooldown after a failed SMS (a difference would reveal which
    numbers have an account with a saved email); after it, a new request works."""
    monkeypatch.setattr(f"{ROUTER}.get_sms_provider", lambda: FailingSms())
    monkeypatch.setattr(f"{ROUTER}.get_email_provider", lambda: FailingEmail())
    phone = "+250781110004"
    resp = await client.post("/api/v1/auth/otp/request", json={"phone_number": phone})
    assert resp.status_code == 503
    assert resp.json()["error"]["code"] == "OTP_DELIVERY_FAILED"

    monkeypatch.setattr(f"{ROUTER}.get_sms_provider", lambda: MockSmsProvider())
    again = await client.post("/api/v1/auth/otp/request", json={"phone_number": phone})
    assert again.status_code == 429
    assert again.json()["error"]["code"] == "OTP_RESEND_COOLDOWN"

    await _expire_cooldown(monkeypatch)
    later = await client.post("/api/v1/auth/otp/request", json={"phone_number": phone})
    assert later.status_code == 200


async def test_answers_do_not_reveal_registered_numbers(client: AsyncClient, monkeypatch) -> None:
    _pin_code(monkeypatch)
    await _expire_cooldown(monkeypatch)
    mail = MockEmailProvider()
    monkeypatch.setattr(f"{ROUTER}.get_email_provider", lambda: mail)
    registered = "+250781110009"
    auth = await _sign_in(client, registered)
    await client.patch("/api/v1/auth/me", json={"email": "chef.nine@example.com"}, headers=auth)

    known = await client.post("/api/v1/auth/otp/request", json={"phone_number": registered})
    unknown = await client.post("/api/v1/auth/otp/request", json={"phone_number": "+250781110010"})
    assert known.status_code == unknown.status_code == 200
    assert known.json() == unknown.json()

    monkeypatch.setattr(f"{ROUTER}.get_sms_provider", lambda: FailingSms())
    known = await client.post("/api/v1/auth/otp/request", json={"phone_number": registered})
    unknown = await client.post("/api/v1/auth/otp/request", json={"phone_number": "+250781110011"})
    assert known.status_code == unknown.status_code == 503
    known_error, unknown_error = known.json()["error"], unknown.json()["error"]
    assert known_error["code"] == unknown_error["code"] == "OTP_DELIVERY_FAILED"
    assert known_error["message"] == unknown_error["message"]


async def test_email_typed_on_request_is_ignored(client: AsyncClient, monkeypatch) -> None:
    """An address sent with the (unauthenticated) request never receives the code."""
    mail = MockEmailProvider()
    monkeypatch.setattr(f"{ROUTER}.get_email_provider", lambda: mail)
    resp = await client.post(
        "/api/v1/auth/otp/request",
        json={"phone_number": "+250781110005", "email": "attacker@example.com"},
    )
    assert resp.status_code == 200
    assert resp.json()["channels"] == ["sms"]
    assert mail.sent == []


async def test_email_failure_still_sends_sms(client: AsyncClient, monkeypatch) -> None:
    _pin_code(monkeypatch)
    await _expire_cooldown(monkeypatch)
    phone = "+250781110006"
    mail = MockEmailProvider()
    monkeypatch.setattr(f"{ROUTER}.get_email_provider", lambda: mail)
    auth = await _sign_in(client, phone)
    await client.patch("/api/v1/auth/me", json={"email": "chef.six@example.com"}, headers=auth)

    monkeypatch.setattr(f"{ROUTER}.get_email_provider", lambda: FailingEmail())
    resp = await client.post("/api/v1/auth/otp/request", json={"phone_number": phone})
    assert resp.status_code == 200
    assert resp.json()["channels"] == ["sms"]


async def test_email_is_one_account_only(client: AsyncClient, monkeypatch) -> None:
    _pin_code(monkeypatch)
    await _expire_cooldown(monkeypatch)
    first = await _sign_in(client, "+250781110007")
    second = await _sign_in(client, "+250781110008")
    ok = await client.patch("/api/v1/auth/me", json={"email": "Shared@Example.com"}, headers=first)
    assert ok.status_code == 200
    assert ok.json()["email"] == "shared@example.com"
    taken = await client.patch(
        "/api/v1/auth/me", json={"email": "shared@example.com"}, headers=second
    )
    assert taken.status_code == 409
    assert taken.json()["error"]["code"] == "EMAIL_TAKEN"
    # Saving the same address again on its own account is fine.
    again = await client.patch(
        "/api/v1/auth/me", json={"email": "shared@example.com"}, headers=first
    )
    assert again.status_code == 200
