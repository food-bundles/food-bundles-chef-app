"""Account deletion (security hardening S6, assumption D4).

A fresh SMS code confirms it; every sign-in ends at once; signing in again within the grace
period cancels it; afterwards the personal data is removed (images too) and the phone number
is free for a new, empty account.
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta
from pathlib import Path

import httpx
import pytest
from app.core.config import settings
from app.core.security import create_access_token
from app.integrations.storage.service import (
    StorageError,
    StorageService,
    cloudinary_public_id,
)
from app.modules.authentication.account_deletion import (
    deleted_phone_placeholder,
    purge_account,
    purge_due_accounts,
)
from app.modules.authentication.models import OtpChallenge
from app.modules.chefs.models import Chef
from app.modules.kitchens.models import Kitchen
from httpx import AsyncClient
from pydantic import SecretStr
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

ME = "/api/v1/auth/me"
REFRESH = "/api/v1/auth/token/refresh"
DELETION_CODE = "/api/v1/auth/me/deletion/code"
DELETION = "/api/v1/auth/me/deletion"
SIGN_IN_CODE = "135790"
DELETE_CODE = "246802"


@pytest.fixture(autouse=True)
def _codes(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("app.modules.authentication.service.generate_otp", lambda: SIGN_IN_CODE)
    monkeypatch.setattr(
        "app.modules.authentication.account_deletion.generate_otp", lambda: DELETE_CODE
    )
    monkeypatch.setattr(settings, "OTP_RESEND_COOLDOWN_SECONDS", 0)


def _bearer(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


async def _sign_in(client: AsyncClient, phone: str) -> dict:
    await client.post("/api/v1/auth/otp/request", json={"phone_number": phone})
    resp = await client.post(
        "/api/v1/auth/otp/verify", json={"phone_number": phone, "code": SIGN_IN_CODE}
    )
    assert resp.status_code == 200, resp.text
    return resp.json()


async def _ask_deletion(client: AsyncClient, access: str) -> httpx.Response:
    sent = await client.post(DELETION_CODE, headers=_bearer(access))
    assert sent.status_code == 200, sent.text
    return await client.post(DELETION, headers=_bearer(access), json={"code": DELETE_CODE})


async def _chef(db: AsyncSession, phone: str) -> Chef:
    return (await db.execute(select(Chef).where(Chef.phone_number == phone))).scalar_one()


@pytest.mark.asyncio
async def test_deletion_ends_every_sign_in_and_is_due_after_the_grace_period(
    client: AsyncClient, db: AsyncSession
) -> None:
    phone = "+250782240001"
    first = await _sign_in(client, phone)
    second = await _sign_in(client, phone)

    resp = await _ask_deletion(client, first["access_token"])

    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["grace_days"] == settings.ACCOUNT_DELETION_GRACE_DAYS
    due = datetime.fromisoformat(body["deletion_due_at"])
    expected = datetime.now(UTC) + timedelta(days=settings.ACCOUNT_DELETION_GRACE_DAYS)
    assert abs((due - expected).total_seconds()) < 120
    for tokens in (first, second):
        assert (await client.get(ME, headers=_bearer(tokens["access_token"]))).status_code == 401
        refresh = await client.post(REFRESH, json={"refresh_token": tokens["refresh_token"]})
        assert refresh.status_code == 401
    chef = await _chef(db, phone)
    assert chef.deletion_due_at is not None
    assert chef.deleted_at is None
    assert chef.phone_number == phone  # nothing removed before the grace period ends


@pytest.mark.asyncio
async def test_token_without_session_id_is_refused_while_deletion_is_pending(
    client: AsyncClient, db: AsyncSession
) -> None:
    phone = "+250782240002"
    tokens = await _sign_in(client, phone)
    assert (await _ask_deletion(client, tokens["access_token"])).status_code == 200
    chef = await _chef(db, phone)
    # Tokens issued before S3 carry no `sid`; the session check cannot end them.
    old_style = create_access_token(str(chef.id))
    assert (await client.get(ME, headers=_bearer(old_style))).status_code == 401


@pytest.mark.asyncio
async def test_a_sign_in_code_cannot_delete_and_a_deletion_code_cannot_sign_in(
    client: AsyncClient,
) -> None:
    phone = "+250782240003"
    tokens = await _sign_in(client, phone)
    # A fresh sign-in code waits for the number; it must not confirm a deletion.
    await client.post("/api/v1/auth/otp/request", json={"phone_number": phone})
    refused = await client.post(
        DELETION, headers=_bearer(tokens["access_token"]), json={"code": SIGN_IN_CODE}
    )
    assert refused.status_code == 400
    assert refused.json()["error"]["code"] == "OTP_EXPIRED"  # no deletion code was sent
    assert (await client.get(ME, headers=_bearer(tokens["access_token"]))).status_code == 200

    sent = await client.post(DELETION_CODE, headers=_bearer(tokens["access_token"]))
    assert sent.status_code == 200
    sign_in = await client.post(
        "/api/v1/auth/otp/verify", json={"phone_number": phone, "code": DELETE_CODE}
    )
    assert sign_in.status_code == 400


@pytest.mark.asyncio
async def test_wrong_deletion_code_changes_nothing(client: AsyncClient, db: AsyncSession) -> None:
    phone = "+250782240004"
    tokens = await _sign_in(client, phone)
    await client.post(DELETION_CODE, headers=_bearer(tokens["access_token"]))
    wrong = await client.post(
        DELETION, headers=_bearer(tokens["access_token"]), json={"code": "000000"}
    )
    assert wrong.status_code == 400
    assert (await client.get(ME, headers=_bearer(tokens["access_token"]))).status_code == 200
    assert (await _chef(db, phone)).deletion_due_at is None


@pytest.mark.asyncio
async def test_signing_in_during_the_grace_period_cancels_the_deletion(
    client: AsyncClient, db: AsyncSession
) -> None:
    phone = "+250782240005"
    tokens = await _sign_in(client, phone)
    assert (await _ask_deletion(client, tokens["access_token"])).status_code == 200

    again = await _sign_in(client, phone)

    assert again["deletion_cancelled"] is True
    assert again["is_new_account"] is False
    assert (await client.get(ME, headers=_bearer(again["access_token"]))).status_code == 200
    chef = await _chef(db, phone)
    assert chef.deletion_due_at is None
    assert chef.deletion_requested_at is None
    # A normal sign-in says nothing about deletion.
    assert (await _sign_in(client, phone))["deletion_cancelled"] is False


@pytest.mark.asyncio
async def test_purge_removes_personal_data_and_images_and_frees_the_number(
    client: AsyncClient, db: AsyncSession
) -> None:
    phone = "+250782240006"
    tokens = await _sign_in(client, phone)
    chef = await _chef(db, phone)
    chef.name = "Aline"
    chef.email = "aline@example.com"
    chef.photo_url = "/storage/chefs/a.jpg"
    chef.tin = "123456789"
    chef.expo_push_token = "ExponentPushToken[x]"
    kitchen = Kitchen(
        chef_id=chef.id,
        name="Aline's kitchen",
        currency="RWF",
        timezone="Africa/Kigali",
        phone="+250788000000",
        image_url="/storage/kitchens/k.jpg",
    )
    db.add(kitchen)
    await db.flush()
    assert (await _ask_deletion(client, tokens["access_token"])).status_code == 200
    chef.deletion_due_at = datetime.now(UTC) - timedelta(minutes=1)
    await db.flush()
    removed: list[str] = []

    async def delete_image(url: str) -> None:
        removed.append(url)

    purged = await purge_due_accounts(db, delete_image)

    assert purged >= 1
    assert sorted(removed) == ["/storage/chefs/a.jpg", "/storage/kitchens/k.jpg"]
    await db.refresh(chef)
    await db.refresh(kitchen)
    assert chef.phone_number == deleted_phone_placeholder(chef.id)
    assert (chef.name, chef.email, chef.photo_url, chef.tin, chef.expo_push_token) == (
        None,
        None,
        None,
        None,
        None,
    )
    assert chef.is_active is False
    assert chef.deleted_at is not None
    assert (kitchen.image_url, kitchen.phone, kitchen.status) == (None, None, "archived")
    assert kitchen.name == "Aline's kitchen"  # kept with its records (owner decides)
    codes = (
        (await db.execute(select(OtpChallenge).where(OtpChallenge.phone_number == phone)))
        .scalars()
        .all()
    )
    assert codes == []

    fresh = await _sign_in(client, phone)
    assert fresh["is_new_account"] is True


@pytest.mark.asyncio
async def test_purge_changes_nothing_when_the_storage_refuses(
    client: AsyncClient, db: AsyncSession
) -> None:
    phone = "+250782240007"
    await _sign_in(client, phone)
    chef = await _chef(db, phone)
    chef.name = "Eric"
    chef.photo_url = "/storage/chefs/e.jpg"
    await db.flush()

    async def refuse(url: str) -> None:
        raise StorageError("Image storage refused the deletion.")

    with pytest.raises(StorageError):
        await purge_account(db, chef, refuse)
    assert chef.phone_number == phone
    assert chef.name == "Eric"
    assert chef.deleted_at is None


def test_local_image_is_deleted_and_paths_outside_storage_are_refused(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    monkeypatch.setattr(settings, "OBJECT_STORAGE_PROVIDER", "local")
    monkeypatch.setattr(settings, "LOCAL_STORAGE_PATH", str(tmp_path))
    storage = StorageService()
    url = storage.upload_image(b"\xff\xd8\xff" + b"0" * 10, "chefs")
    stored = tmp_path / url.removeprefix("/storage/")
    assert stored.exists()

    storage.delete_image(url)
    assert not stored.exists()
    storage.delete_image(url)  # already gone counts as removed
    with pytest.raises(StorageError):
        storage.delete_image("/storage/../outside.jpg")
    with pytest.raises(StorageError):
        storage.delete_image("https://example.com/not-ours.jpg")


def test_cloudinary_public_id_from_url() -> None:
    url = "https://res.cloudinary.com/demo/image/upload/v1712345/chefs/0123abcd.jpg"
    assert cloudinary_public_id(url) == "chefs/0123abcd"
    assert cloudinary_public_id("https://res.cloudinary.com/demo/image/upload/k/x.png") == "k/x"
    assert cloudinary_public_id("https://example.com/image/upload/chefs/x.jpg") is None


@pytest.mark.parametrize(
    ("status", "result", "ok"),
    [(200, "ok", True), (200, "not found", True), (200, "error", False), (500, None, False)],
)
def test_cloudinary_destroy_is_signed_and_checked(
    monkeypatch: pytest.MonkeyPatch, status: int, result: str | None, ok: bool
) -> None:
    monkeypatch.setattr(settings, "CLOUDINARY_CLOUD_NAME", "demo")
    monkeypatch.setattr(settings, "CLOUDINARY_API_KEY", SecretStr("key"))
    monkeypatch.setattr(settings, "CLOUDINARY_API_SECRET", SecretStr("secret"))
    seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return httpx.Response(status, json={"result": result} if result else {})

    storage = StorageService(transport=httpx.MockTransport(handler))
    url = f"https://res.cloudinary.com/demo/image/upload/v1/kitchens/{uuid.uuid4().hex}.jpg"
    if ok:
        storage.delete_image(url)
    else:
        with pytest.raises(StorageError):
            storage.delete_image(url)
    assert seen[0].url.path == "/v1_1/demo/image/destroy"
    form = seen[0].content.decode()
    assert "signature=" in form
    assert "secret" not in form
