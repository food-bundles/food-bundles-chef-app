"""Chef photo, kitchen image and the one-time AI notice (round 3, R2)."""

from __future__ import annotations

from collections.abc import Iterator

import pytest
from app.core.security import create_access_token
from app.integrations.storage.service import StorageError, StorageService, get_storage_service
from app.main import app
from app.modules.chefs.models import Chef
from app.shared.image_upload import image_kind
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

pytestmark = pytest.mark.asyncio

JPEG = b"\xff\xd8\xff\xe0" + b"\x00" * 64
PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64
_PHONE = [0]


class FakeStorage(StorageService):
    """Keeps uploads in memory; never reaches a real storage service."""

    def __init__(self, fail: bool = False) -> None:
        self.fail = fail
        self.uploads: list[tuple[str, int]] = []
        self.kinds: list[str] = []

    def upload_image(
        self, image_bytes: bytes, folder: str = "deliveries", kind: str = "jpeg"
    ) -> str:
        if self.fail:
            raise StorageError("down")
        self.uploads.append((folder, len(image_bytes)))
        self.kinds.append(kind)
        return f"https://img.test/{folder}/{len(self.uploads)}.jpg"


@pytest.fixture
def storage() -> Iterator[FakeStorage]:
    fake = FakeStorage()
    app.dependency_overrides[get_storage_service] = lambda: fake
    yield fake
    app.dependency_overrides.pop(get_storage_service, None)


async def _chef(db: AsyncSession) -> dict[str, str]:
    _PHONE[0] += 1
    chef = Chef(phone_number=f"+2507882{_PHONE[0]:05d}", name="Aline")
    db.add(chef)
    await db.flush()
    return {"Authorization": f"Bearer {create_access_token(str(chef.id))}"}


async def _kitchen(client: AsyncClient, h: dict[str, str]) -> str:
    body = {
        "name": "Photo Kitchen",
        "currency": "RWF",
        "timezone": "Africa/Kigali",
        "country": "RW",
    }
    resp = await client.post("/api/v1/kitchens", json=body, headers=h)
    assert resp.status_code == 201, resp.text
    return str(resp.json()["id"])


def test_image_kind_reads_the_first_bytes() -> None:
    assert image_kind(JPEG) == "jpeg"
    assert image_kind(PNG) == "png"
    assert image_kind(b"RIFF\x00\x00\x00\x00WEBPVP8 ") == "webp"
    assert image_kind(b"%PDF-1.7") is None
    assert image_kind(b"") is None


async def test_chef_photo_is_saved_shown_and_removed(
    client: AsyncClient, db: AsyncSession, storage: FakeStorage
) -> None:
    h = await _chef(db)
    assert (await client.get("/api/v1/auth/me", headers=h)).json()["photo_url"] is None

    resp = await client.put(
        "/api/v1/auth/me/photo", files={"file": ("me.jpg", JPEG, "image/jpeg")}, headers=h
    )
    assert resp.status_code == 200, resp.text
    assert resp.json()["photo_url"] == "https://img.test/chefs/1.jpg"
    assert storage.uploads == [("chefs", len(JPEG))]
    me = (await client.get("/api/v1/auth/me", headers=h)).json()
    assert me["photo_url"] == "https://img.test/chefs/1.jpg"

    removed = await client.delete("/api/v1/auth/me/photo", headers=h)
    assert removed.status_code == 200
    assert removed.json()["photo_url"] is None


async def test_a_file_that_is_not_an_image_is_refused(
    client: AsyncClient, db: AsyncSession, storage: FakeStorage
) -> None:
    h = await _chef(db)
    resp = await client.put(
        "/api/v1/auth/me/photo",
        files={"file": ("me.jpg", b"%PDF-1.7 not a photo", "image/jpeg")},
        headers=h,
    )
    assert resp.status_code == 415
    assert resp.json()["error"]["code"] == "IMAGE_TYPE_NOT_ALLOWED"
    assert storage.uploads == []


async def test_a_photo_over_the_limit_is_refused(
    client: AsyncClient, db: AsyncSession, storage: FakeStorage, monkeypatch: pytest.MonkeyPatch
) -> None:
    from app.core import config

    monkeypatch.setattr(config.settings, "AI_MAX_IMAGE_SIZE_BYTES", 32)
    h = await _chef(db)
    resp = await client.put(
        "/api/v1/auth/me/photo", files={"file": ("me.jpg", JPEG, "image/jpeg")}, headers=h
    )
    assert resp.status_code == 413
    assert "larger than 1 KB" in resp.json()["error"]["message"]  # the limit is stated
    assert storage.uploads == []


async def test_storage_down_gives_503_and_keeps_the_old_photo(
    client: AsyncClient, db: AsyncSession, storage: FakeStorage
) -> None:
    h = await _chef(db)
    await client.put(
        "/api/v1/auth/me/photo", files={"file": ("me.jpg", JPEG, "image/jpeg")}, headers=h
    )
    storage.fail = True
    resp = await client.put(
        "/api/v1/auth/me/photo", files={"file": ("me.png", PNG, "image/png")}, headers=h
    )
    assert resp.status_code == 503
    me = (await client.get("/api/v1/auth/me", headers=h)).json()
    assert me["photo_url"] == "https://img.test/chefs/1.jpg"


async def test_kitchen_image_is_saved_listed_and_removed(
    client: AsyncClient, db: AsyncSession, storage: FakeStorage
) -> None:
    h = await _chef(db)
    kid = await _kitchen(client, h)
    resp = await client.put(
        f"/api/v1/kitchens/{kid}/image", files={"file": ("k.png", PNG, "image/png")}, headers=h
    )
    assert resp.status_code == 200, resp.text
    assert resp.json()["image_url"] == "https://img.test/kitchens/1.jpg"
    listed = (await client.get("/api/v1/kitchens", headers=h)).json()
    assert [k["image_url"] for k in listed if k["id"] == kid] == ["https://img.test/kitchens/1.jpg"]

    removed = await client.delete(f"/api/v1/kitchens/{kid}/image", headers=h)
    assert removed.status_code == 200
    assert removed.json()["image_url"] is None


async def test_another_chef_cannot_set_the_kitchen_image(
    client: AsyncClient, db: AsyncSession, storage: FakeStorage
) -> None:
    owner = await _chef(db)
    kid = await _kitchen(client, owner)
    other = await _chef(db)
    resp = await client.put(
        f"/api/v1/kitchens/{kid}/image", files={"file": ("k.png", PNG, "image/png")}, headers=other
    )
    assert resp.status_code in (403, 404)
    assert storage.uploads == []  # nothing stored for a kitchen the chef does not own


async def test_ai_notice_acceptance_is_recorded_once(client: AsyncClient, db: AsyncSession) -> None:
    h = await _chef(db)
    me = (await client.get("/api/v1/auth/me", headers=h)).json()
    assert me["ai_disclosure_accepted_at"] is None

    first = await client.patch(
        "/api/v1/auth/me", json={"ai_disclosure_accepted_at": "2026-12-15T08:00:00Z"}, headers=h
    )
    assert first.status_code == 200, first.text
    again = await client.patch(
        "/api/v1/auth/me", json={"ai_disclosure_accepted_at": "2026-12-16T08:00:00Z"}, headers=h
    )
    assert again.json()["ai_disclosure_accepted_at"].startswith("2026-12-15")


GIF = b"GIF89a" + b"\x00" * 64


async def test_a_gif_is_refused_with_a_clear_message(
    client: AsyncClient, db: AsyncSession, storage: FakeStorage
) -> None:
    h = await _chef(db)
    kid = await _kitchen(client, h)
    resp = await client.put(
        f"/api/v1/kitchens/{kid}/image", files={"file": ("k.gif", GIF, "image/gif")}, headers=h
    )
    assert resp.status_code == 415
    assert resp.json()["error"]["message"] == "Only JPEG, PNG or WebP photos can be saved."
    assert storage.uploads == []


async def test_a_gif_renamed_to_jpg_is_refused_by_its_bytes(
    client: AsyncClient, db: AsyncSession, storage: FakeStorage
) -> None:
    """The declared name and content type say JPEG; the first bytes say GIF."""
    h = await _chef(db)
    kid = await _kitchen(client, h)
    renamed = {"file": ("photo.jpg", GIF, "image/jpeg")}
    kitchen = await client.put(f"/api/v1/kitchens/{kid}/image", files=renamed, headers=h)
    assert kitchen.status_code == 415
    assert kitchen.json()["error"]["code"] == "IMAGE_TYPE_NOT_ALLOWED"
    me = await client.put("/api/v1/auth/me/photo", files=renamed, headers=h)
    assert me.status_code == 415
    assert storage.uploads == []


async def test_uploads_need_a_signed_in_chef(
    client: AsyncClient, db: AsyncSession, storage: FakeStorage
) -> None:
    h = await _chef(db)
    kid = await _kitchen(client, h)
    files = {"file": ("me.jpg", JPEG, "image/jpeg")}
    assert (await client.put("/api/v1/auth/me/photo", files=files)).status_code == 401
    assert (await client.put(f"/api/v1/kitchens/{kid}/image", files=files)).status_code == 401
    assert (await client.delete(f"/api/v1/kitchens/{kid}/image")).status_code == 401
    assert storage.uploads == []


async def test_the_stored_file_keeps_its_real_type(
    client: AsyncClient, db: AsyncSession, storage: FakeStorage
) -> None:
    h = await _chef(db)
    resp = await client.put(
        "/api/v1/auth/me/photo", files={"file": ("x.jpg", PNG, "image/jpeg")}, headers=h
    )
    assert resp.status_code == 200
    assert storage.kinds == ["png"]  # read from the bytes, not the declared type


def test_local_storage_names_the_file_by_its_type() -> None:
    url = StorageService().upload_image(PNG, "chefs", "png")
    assert url.startswith("/storage/chefs/")
    assert url.endswith(".png")
