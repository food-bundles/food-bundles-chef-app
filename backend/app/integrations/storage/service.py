"""Object storage service.

Supports local filesystem (dev) and Cloudinary (production).
Provider is selected by OBJECT_STORAGE_PROVIDER in settings.

Constraints:
- AI_MAX_IMAGE_SIZE_BYTES enforced before upload
- Never log raw image content
- Cloudinary credentials stay server-side; mobile never sees them
"""

from __future__ import annotations

import hashlib
import re
import time
import uuid
from pathlib import Path

import httpx
import structlog

from app.core.config import settings

logger = structlog.get_logger(__name__)


class StorageError(Exception):
    pass


_EXTENSIONS = {"jpeg": "jpg", "png": "png", "webp": "webp"}

_LOCAL_PREFIX = "/storage/"
# https://res.cloudinary.com/<cloud>/image/upload/[v<version>/]<public_id>.<ext>
_CLOUDINARY_URL = re.compile(
    r"^https://res\.cloudinary\.com/[^/]+/image/upload/(?:v\d+/)?(?P<public_id>[^?#]+?)\.[A-Za-z0-9]+$"
)


def cloudinary_public_id(url: str) -> str | None:
    """The public id of an image this service uploaded to Cloudinary, or None."""
    match = _CLOUDINARY_URL.match(url)
    return match.group("public_id") if match else None


class StorageService:
    """Upload a file and return a public URL.

    `transport` is for tests only (an httpx.MockTransport for the Cloudinary REST upload).
    """

    def __init__(self, transport: httpx.BaseTransport | None = None) -> None:
        self._transport = transport

    def upload_image(
        self, image_bytes: bytes, folder: str = "deliveries", kind: str = "jpeg"
    ) -> str:
        if len(image_bytes) > settings.AI_MAX_IMAGE_SIZE_BYTES:
            raise ValueError(
                f"Image exceeds {settings.AI_MAX_IMAGE_SIZE_BYTES} bytes. "
                "Resize to ≤ 1 MB before uploading."
            )
        provider = settings.OBJECT_STORAGE_PROVIDER
        if provider == "cloudinary":
            return self._upload_cloudinary(image_bytes, folder)
        return self._upload_local(image_bytes, folder, _EXTENSIONS.get(kind, "jpg"))

    def delete_image(self, url: str) -> None:
        """Remove an image this service stored, by the URL it returned (account deletion, S6).

        An image that is already gone counts as removed. Raises StorageError when the URL is
        not one of ours or the storage refused or could not be reached, so the caller can try
        again later.
        """
        if url.startswith(_LOCAL_PREFIX):
            self._delete_local(url[len(_LOCAL_PREFIX) :])
            return
        public_id = cloudinary_public_id(url)
        if public_id is None:
            raise StorageError("Unknown image address.")
        self._delete_cloudinary(public_id)

    def _delete_local(self, relative: str) -> None:
        base = Path(settings.LOCAL_STORAGE_PATH).resolve()
        path = (base / relative).resolve()
        if base not in path.parents:
            raise StorageError("Unknown image address.")
        path.unlink(missing_ok=True)
        logger.info("storage_local_delete")

    def _delete_cloudinary(self, public_id: str) -> None:
        """Signed destroy: POST /v1_1/<cloud>/image/destroy; "not found" counts as removed.

        ``invalidate`` also drops the cached copies on Cloudinary's CDN.
        """
        cloud = settings.CLOUDINARY_CLOUD_NAME
        api_key = settings.CLOUDINARY_API_KEY.get_secret_value()
        api_secret = settings.CLOUDINARY_API_SECRET.get_secret_value()
        if not (cloud and api_key and api_secret):
            raise StorageError("Image storage is not configured.")
        params = {
            "invalidate": "true",
            "public_id": public_id,
            "timestamp": str(int(time.time())),
        }
        signature = cloudinary_signature(params, api_secret)
        try:
            with httpx.Client(transport=self._transport, timeout=30.0) as client:
                resp = client.post(
                    f"https://api.cloudinary.com/v1_1/{cloud}/image/destroy",
                    data={**params, "api_key": api_key, "signature": signature},
                )
        except httpx.HTTPError as exc:
            raise StorageError("Image storage could not be reached.") from exc
        try:
            result = resp.json().get("result") if resp.status_code < 400 else None
        except ValueError:
            result = None
        if result not in ("ok", "not found"):
            logger.warning("storage_cloudinary_delete_refused", status=resp.status_code)
            raise StorageError("Image storage refused the deletion.")
        logger.info("storage_cloudinary_delete", public_id=public_id)

    def _upload_local(self, image_bytes: bytes, folder: str, extension: str = "jpg") -> str:
        base = Path(settings.LOCAL_STORAGE_PATH) / folder
        base.mkdir(parents=True, exist_ok=True)
        filename = f"{uuid.uuid4().hex}.{extension}"
        path = base / filename
        path.write_bytes(image_bytes)
        logger.info("storage_local_upload", path=str(path), size=len(image_bytes))
        # Return a relative path reference; in production this would be a full URL
        return f"/storage/{folder}/{filename}"

    def _upload_cloudinary(self, image_bytes: bytes, folder: str) -> str:
        public_id = f"{folder}/{uuid.uuid4().hex}"
        try:
            import cloudinary
            import cloudinary.uploader
        except ImportError:
            # The SDK is optional: use Cloudinary's documented signed upload REST call.
            url = self._upload_cloudinary_rest(image_bytes, public_id)
        else:
            cloudinary.config(
                cloud_name=settings.CLOUDINARY_CLOUD_NAME,
                api_key=settings.CLOUDINARY_API_KEY.get_secret_value(),
                api_secret=settings.CLOUDINARY_API_SECRET.get_secret_value(),
            )
            result = cloudinary.uploader.upload(
                image_bytes,
                public_id=public_id,
                resource_type="image",
                # Transformation: resize to safe max width and convert to JPEG
                transformation=[{"width": 1024, "crop": "limit", "quality": "auto"}],
            )
            url = str(result["secure_url"])
        logger.info(
            "storage_cloudinary_upload",
            public_id=public_id,
            # No content logged — only size metadata
            size=len(image_bytes),
        )
        return url

    def _upload_cloudinary_rest(self, image_bytes: bytes, public_id: str) -> str:
        """Signed upload: POST /v1_1/<cloud>/image/upload with a SHA-1 signature.

        The signature is SHA-1 of the signed parameters sorted by name, joined as
        "key=value&...", followed by the API secret. The secret is never sent or logged.
        """
        cloud = settings.CLOUDINARY_CLOUD_NAME
        api_key = settings.CLOUDINARY_API_KEY.get_secret_value()
        api_secret = settings.CLOUDINARY_API_SECRET.get_secret_value()
        if not (cloud and api_key and api_secret):
            raise StorageError("Image storage is not configured.")
        params = {"public_id": public_id, "timestamp": str(int(time.time()))}
        signature = cloudinary_signature(params, api_secret)
        try:
            with httpx.Client(transport=self._transport, timeout=30.0) as client:
                resp = client.post(
                    f"https://api.cloudinary.com/v1_1/{cloud}/image/upload",
                    data={**params, "api_key": api_key, "signature": signature},
                    files={"file": ("image", image_bytes, "application/octet-stream")},
                )
        except httpx.HTTPError as exc:
            raise StorageError("Image storage could not be reached.") from exc
        if resp.status_code >= 400:
            logger.warning("storage_cloudinary_rejected", status=resp.status_code)
            raise StorageError("Image storage refused the upload.")
        url = resp.json().get("secure_url")
        if not isinstance(url, str) or not url:
            raise StorageError("Image storage returned no URL.")
        return url


def cloudinary_signature(params: dict[str, str], api_secret: str) -> str:
    """Cloudinary's upload signature: the signed parameters (everything except file, cloud_name,
    resource_type and api_key) sorted by name, joined as "key=value&key=value", the API secret
    appended, then SHA-1 as hex (https://cloudinary.com/documentation/authentication_signatures)."""
    to_sign = "&".join(f"{k}={params[k]}" for k in sorted(params)) + api_secret
    return hashlib.sha1(to_sign.encode("utf-8"), usedforsecurity=False).hexdigest()


def get_storage_service() -> StorageService:
    return StorageService()
