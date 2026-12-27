from __future__ import annotations

import hashlib
import time
import uuid
from collections.abc import Mapping
from typing import Any

import structlog
from fastapi import Request, Response
from fastapi.responses import JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware, RequestResponseEndpoint
from starlette.types import ASGIApp

from app.core.app_version import client_platform_label, client_version_label, upgrade_required
from app.core.config import settings
from app.core.exceptions import UpgradeRequiredError, error_content

logger = structlog.get_logger(__name__)

# Security headers applied to every response
_SECURITY_HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "X-XSS-Protection": "1; mode=block",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy": "geolocation=(), microphone=(), camera=()",
    # HSTS — 1 year; enable only in production (set by SecurityHeadersMiddleware)
    "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
}


def _client_request_id(value: str | None) -> str | None:
    """Accept a client-supplied request id only if it looks like one (no log injection)."""
    if value and 8 <= len(value) <= 64 and value.replace("-", "").isalnum():
        return value
    return None


def request_log_context(headers: Mapping[str, str]) -> dict[str, str]:
    """App version and platform labels for every request log line (security hardening S2.4).

    Counting `request` lines by `app_version` shows the version mix in use ("none" = no
    version header, which includes app 1.0.0). Labels only, never the raw header text.
    """
    return {
        "app_version": client_version_label(headers.get("x-app-version")),
        "app_platform": client_platform_label(headers.get("x-app-platform")),
    }


class RequestIdMiddleware(BaseHTTPMiddleware):
    """Attach a request_id to every request and response (the app's X-Request-ID when valid)."""

    async def dispatch(self, request: Request, call_next: RequestResponseEndpoint) -> Response:
        request_id = _client_request_id(request.headers.get("x-request-id")) or str(uuid.uuid4())
        structlog.contextvars.clear_contextvars()
        structlog.contextvars.bind_contextvars(
            request_id=request_id,
            method=request.method,
            path=request.url.path,
            **request_log_context(request.headers),
        )

        start = time.perf_counter()
        response = await call_next(request)
        duration_ms = round((time.perf_counter() - start) * 1000, 2)

        response.headers["X-Request-ID"] = request_id

        log_fn = logger.warning if response.status_code >= 500 else logger.info
        log_fn(
            "request",
            status_code=response.status_code,
            duration_ms=duration_ms,
        )
        return response


# Never refused by the version gate: health checks, the app config the update screen reads,
# the AI ops endpoints (ops token, no app), API docs and stored photos (images send no headers).
_VERSION_GATE_EXEMPT = (
    "/health",
    "/api/v1/app/config",
    "/api/v1/ai/",
    "/docs",
    "/redoc",
    "/openapi.json",
    "/storage",
)


class AppVersionMiddleware(BaseHTTPMiddleware):
    """Answer 426 Upgrade Required to app versions the server no longer accepts (S2.4).

    Off unless MIN_APP_VERSION_HARD is set. A request without a readable X-App-Version (app
    1.0.0 sends none) passes unless BLOCK_UNVERSIONED_CLIENTS is true. Settings are read on
    every request.
    """

    async def dispatch(self, request: Request, call_next: RequestResponseEndpoint) -> Response:
        if (
            request.method == "OPTIONS"
            or request.url.path.startswith(_VERSION_GATE_EXEMPT)
            or not upgrade_required(
                request.headers.get("x-app-version"),
                settings.MIN_APP_VERSION_HARD,
                block_unversioned=settings.BLOCK_UNVERSIONED_CLIENTS,
            )
        ):
            return await call_next(request)
        bound_id = structlog.contextvars.get_contextvars().get("request_id")
        request_id = bound_id if isinstance(bound_id, str) else str(uuid.uuid4())
        error = UpgradeRequiredError()
        return JSONResponse(status_code=error.status_code, content=error_content(error, request_id))


_IDEMPOTENT_METHODS = {"POST", "PATCH", "PUT", "DELETE"}
_IDEMPOTENCY_TTL_SECONDS = 24 * 3600
_IDEMPOTENCY_MAX_ENTRIES = 5_000


class IdempotencyMiddleware(BaseHTTPMiddleware):
    """Replay the first successful response for a repeated `Idempotency-Key`.

    Keyed by (caller credential hash, method, path, key) so keys never collide across
    chefs. Only 2xx responses are stored, for 24 h. Used for AI-confirmed writes so a
    retry never records a sale, stock change or order twice.

    Process-local store: with several workers or instances, move it to Redis/DB.
    """

    def __init__(self, app: ASGIApp, **kwargs: Any) -> None:
        super().__init__(app, **kwargs)
        self._store: dict[str, tuple[float, int, bytes, str]] = {}

    async def dispatch(self, request: Request, call_next: RequestResponseEndpoint) -> Response:
        key = request.headers.get("idempotency-key")
        if request.method not in _IDEMPOTENT_METHODS or not key or not (8 <= len(key) <= 128):
            return await call_next(request)

        caller = hashlib.sha256(request.headers.get("authorization", "").encode()).hexdigest()[:16]
        store_key = f"{caller}:{request.method}:{request.url.path}:{key}"
        now = time.monotonic()
        hit = self._store.get(store_key)
        if hit and hit[0] > now:
            _, status, body, media_type = hit
            replay = Response(content=body, status_code=status, media_type=media_type)
            replay.headers["Idempotent-Replay"] = "true"
            return replay

        response = await call_next(request)
        if 200 <= response.status_code < 300:
            # call_next answers with a streaming response: read its body once to store it.
            chunks = response.body_iterator  # type: ignore[attr-defined]
            body = b"".join([chunk async for chunk in chunks])
            media_type = response.media_type or "application/json"
            self._store[store_key] = (
                now + _IDEMPOTENCY_TTL_SECONDS,
                response.status_code,
                body,
                media_type,
            )
            if len(self._store) > _IDEMPOTENCY_MAX_ENTRIES:
                for k in [k for k, v in self._store.items() if v[0] <= now]:
                    del self._store[k]
            return Response(
                content=body,
                status_code=response.status_code,
                headers={
                    k: v for k, v in response.headers.items() if k.lower() != "content-length"
                },
                media_type=media_type,
            )
        return response


class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    """Add security headers to every response."""

    async def dispatch(self, request: Request, call_next: RequestResponseEndpoint) -> Response:
        response = await call_next(request)
        for header, value in _SECURITY_HEADERS.items():
            response.headers.setdefault(header, value)
        return response
