"""Validate and store a photo sent by the app (chef photo, kitchen image).

Round 3, R2. Only JPEG, PNG and WebP are accepted, checked by their first bytes (the declared
content type is not trusted). The size limit is AI_MAX_IMAGE_SIZE_BYTES (the app resizes photos
before sending). The image content is never logged.
"""

from __future__ import annotations

from fastapi import UploadFile
from starlette.concurrency import run_in_threadpool

from app.core.config import settings
from app.core.exceptions import AppError, ValidationError
from app.integrations.storage.service import StorageError, StorageService


class ImageTooLargeError(AppError):
    status_code = 413
    error_code = "IMAGE_TOO_LARGE"
    message = "The photo is too large. Send a smaller photo."


class ImageStorageUnavailableError(AppError):
    status_code = 503
    error_code = "IMAGE_STORAGE_UNAVAILABLE"
    message = "Photos cannot be saved right now. Try again later."


def image_kind(data: bytes) -> str | None:
    """Return "jpeg", "png" or "webp" from the file's first bytes, else None."""
    if data.startswith(b"\xff\xd8\xff"):
        return "jpeg"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "png"
    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "webp"
    return None


async def read_image(file: UploadFile) -> bytes:
    """Read an uploaded image, enforcing the size limit and the allowed formats."""
    limit = settings.AI_MAX_IMAGE_SIZE_BYTES
    data = await file.read(limit + 1)
    if not data:
        raise ValidationError("No photo was sent.")
    if len(data) > limit:
        raise ImageTooLargeError()
    if image_kind(data) is None:
        raise ValidationError("Send a JPEG, PNG or WebP photo.")
    return data


async def store_image(storage: StorageService, data: bytes, folder: str) -> str:
    """Upload to the configured storage and return its URL (blocking I/O off the event loop)."""
    try:
        return await run_in_threadpool(storage.upload_image, data, folder)
    except StorageError as exc:
        raise ImageStorageUnavailableError() from exc
