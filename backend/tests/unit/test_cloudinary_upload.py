"""Cloudinary signed REST upload (used because the cloudinary SDK is not installed).

No real call: the request goes to an httpx.MockTransport. The signature must follow Cloudinary's
docs: SHA-1 of the signed parameters sorted by name ("key=value&key=value") followed by the API
secret; api_key and file are sent but not signed; the secret itself is never sent.
"""

from __future__ import annotations

import hashlib
import re

import httpx
import pytest
from app.core import config
from app.integrations.storage.service import StorageError, StorageService, cloudinary_signature
from pydantic import SecretStr

JPEG = b"\xff\xd8\xff\xe0" + b"\x00" * 32
SECRET = "test-secret-abc"  # a fake value for the signature check


@pytest.fixture(autouse=True)
def _cloudinary(monkeypatch: pytest.MonkeyPatch) -> None:
    s = config.settings
    monkeypatch.setattr(s, "OBJECT_STORAGE_PROVIDER", "cloudinary")
    monkeypatch.setattr(s, "CLOUDINARY_CLOUD_NAME", "demo-cloud")
    monkeypatch.setattr(s, "CLOUDINARY_API_KEY", SecretStr("1234567890"))
    monkeypatch.setattr(s, "CLOUDINARY_API_SECRET", SecretStr(SECRET))


def _form_fields(request: httpx.Request) -> dict[str, str]:
    body = request.read().decode("latin-1")
    fields = re.findall(r'name="([^"]+)"\r\n\r\n([^\r]*)\r\n', body)
    return dict(fields)


def test_signature_matches_cloudinarys_documented_example() -> None:
    # Example from Cloudinary's "Generating authentication signatures" page.
    params = {
        "eager": "w_400,h_300,c_pad|w_260,h_200,c_crop",
        "public_id": "sample_image",
        "timestamp": "1315060510",
    }
    assert cloudinary_signature(params, "abcd") == "bfd09f95f331f558cbd1320e67aa8d488770583e"


def test_rest_upload_sends_a_valid_signature_and_never_the_secret() -> None:
    seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return httpx.Response(
            200, json={"secure_url": "https://res.cloudinary.com/demo-cloud/x.jpg"}
        )

    url = StorageService(transport=httpx.MockTransport(handler)).upload_image(JPEG, "chefs")

    assert url == "https://res.cloudinary.com/demo-cloud/x.jpg"
    request = seen[0]
    assert request.method == "POST"
    assert str(request.url) == "https://api.cloudinary.com/v1_1/demo-cloud/image/upload"
    fields = _form_fields(request)
    assert fields["api_key"] == "1234567890"
    assert fields["public_id"].startswith("chefs/")
    expected = hashlib.sha1(
        f"public_id={fields['public_id']}&timestamp={fields['timestamp']}{SECRET}".encode(),
        usedforsecurity=False,
    ).hexdigest()
    assert fields["signature"] == expected
    assert SECRET not in request.read().decode("latin-1")


def test_a_refused_upload_raises_storage_error() -> None:
    transport = httpx.MockTransport(lambda request: httpx.Response(401, json={"error": "bad"}))
    with pytest.raises(StorageError):
        StorageService(transport=transport).upload_image(JPEG, "kitchens")


def test_missing_credentials_raise_before_any_request(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(config.settings, "CLOUDINARY_API_SECRET", SecretStr(""))
    calls: list[httpx.Request] = []
    transport = httpx.MockTransport(lambda r: calls.append(r) or httpx.Response(200))
    with pytest.raises(StorageError):
        StorageService(transport=transport).upload_image(JPEG, "kitchens")
    assert calls == []
