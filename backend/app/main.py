from __future__ import annotations

import asyncio
import uuid
from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, cast

import structlog
from fastapi import FastAPI, Request, status
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from slowapi.middleware import SlowAPIMiddleware

from app.api.router import api_router
from app.core.config import settings
from app.core.exceptions import AppError, error_content
from app.core.logging import configure_logging
from app.core.middleware import (
    AppVersionMiddleware,
    IdempotencyMiddleware,
    RequestIdMiddleware,
    SecurityHeadersMiddleware,
)
from app.core.rate_limit import limiter

configure_logging()
logger = structlog.get_logger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncGenerator[None, None]:
    from app.core.queue import connect as queue_connect
    from app.core.queue import disconnect as queue_disconnect

    logger.info(
        "startup",
        app=settings.APP_NAME,
        env=settings.APP_ENV,
        debug=settings.DEBUG,
    )
    from app.modules.ai.providers.health import check_configuration
    from app.modules.ai.providers.router import provider_router

    check_configuration()
    # Build the Anthropic SDK client now so the first chef request does not pay the import.
    primary = provider_router.providers().get("anthropic")
    if primary is not None and hasattr(primary, "warm_up"):
        await asyncio.to_thread(primary.warm_up)
    await queue_connect()
    yield
    await queue_disconnect()
    logger.info("shutdown", app=settings.APP_NAME)


app = FastAPI(
    title=settings.APP_NAME,
    version="0.1.0",
    docs_url="/docs" if settings.is_development else None,
    redoc_url="/redoc" if settings.is_development else None,
    openapi_url="/openapi.json" if settings.is_development else None,
    lifespan=lifespan,
)

# Attach limiter so slowapi can find it on the app state
app.state.limiter = limiter
# slowapi types its handler for RateLimitExceeded only; Starlette expects Exception.
app.add_exception_handler(RateLimitExceeded, cast(Any, _rate_limit_exceeded_handler))

# ── Middleware ─────────────────────────────────────────────────────────────────
# Order matters: outermost middleware runs first on request, last on response.
# SecurityHeaders wraps everything so headers are on every response including errors.
app.add_middleware(SecurityHeadersMiddleware)
app.add_middleware(SlowAPIMiddleware)
# Inside RequestId so replays still carry a request id and are logged.
app.add_middleware(IdempotencyMiddleware)
# Inside RequestId: a 426 for an app version the server no longer accepts (security hardening
# S2.4) still carries a request id and is logged with the version labels.
app.add_middleware(AppVersionMiddleware)
app.add_middleware(RequestIdMiddleware)
# When CORS_ORIGINS=["*"], allow_credentials must be False (browser spec).
# For specific origins, credentials (Authorization header) are allowed.
_cors_wildcard = settings.CORS_ORIGINS == ["*"]
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=not _cors_wildcard,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ── Routers ────────────────────────────────────────────────────────────────────
app.include_router(api_router)

# Photos saved with the local storage provider (development) are served from /storage; the
# file names are random. Cloudinary returns full https URLs and needs no mount.
if settings.OBJECT_STORAGE_PROVIDER == "local":
    _storage_dir = Path(settings.LOCAL_STORAGE_PATH)
    _storage_dir.mkdir(parents=True, exist_ok=True)
    app.mount("/storage", StaticFiles(directory=_storage_dir), name="storage")


# ── Error handlers ─────────────────────────────────────────────────────────────
@app.exception_handler(AppError)
async def app_error_handler(request: Request, exc: AppError) -> JSONResponse:
    request_id = request.headers.get("X-Request-ID", str(uuid.uuid4()))
    logger.warning(
        "app_error",
        error_code=exc.error_code,
        message=exc.message,
        path=request.url.path,
    )
    return JSONResponse(status_code=exc.status_code, content=error_content(exc, request_id))


@app.exception_handler(RequestValidationError)
async def validation_error_handler(request: Request, exc: RequestValidationError) -> JSONResponse:
    request_id = request.headers.get("X-Request-ID", str(uuid.uuid4()))
    return JSONResponse(
        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
        content={
            "error": {
                "code": "VALIDATION_ERROR",
                "message": "The request data is invalid.",
                # jsonable_encoder: validator errors carry the exception object in "ctx".
                "details": jsonable_encoder(exc.errors()),
                "request_id": request_id,
            }
        },
    )


@app.exception_handler(Exception)
async def unhandled_error_handler(request: Request, exc: Exception) -> JSONResponse:
    request_id = request.headers.get("X-Request-ID", str(uuid.uuid4()))
    logger.exception("unhandled_error", path=request.url.path)
    return JSONResponse(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        content={
            "error": {
                "code": "INTERNAL_ERROR",
                "message": "An unexpected error occurred.",
                "details": None,
                "request_id": request_id,
            }
        },
    )


# ── Health endpoints ───────────────────────────────────────────────────────────
@app.get("/health", tags=["health"])
async def health() -> dict[str, str]:
    return {"status": "ok", "app": settings.APP_NAME}


@app.get("/health/ready", tags=["health"])
async def readiness() -> dict[str, str]:
    from app.core.database import engine

    async with engine.connect():
        pass
    return {"status": "ready"}
