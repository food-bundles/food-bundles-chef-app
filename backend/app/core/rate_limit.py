"""Rate limiting via slowapi (limits library backend).

Key rates applied:
  - OTP request  : 30 / 15 minutes per IP (and OTP_MAX_PER_PHONE per phone number)
  - OTP verify   : 60 / 15 minutes per IP (and OTP_MAX_ATTEMPTS per code)
  - Mobile networks put many phones behind one IP, so the strict limits are per number and
    these only stop one machine from trying many numbers.
  - Auth endpoints: 30 / minute per IP
  - General API  : 200 / minute per authenticated user (keyed on JWT sub)
  - Health checks: exempt (no limiter decorator applied)
"""
from __future__ import annotations

from collections.abc import Callable

from fastapi import Request
from limits import parse
from slowapi import Limiter
from slowapi.util import get_remote_address

from app.core.exceptions import TooManyRequestsError


def _get_key(request: Request) -> str:
    """Key by authenticated chef ID when available, otherwise by IP."""
    # JWT sub is bound to structlog context as "chef_id" after auth dependency runs.
    # For pre-auth endpoints (OTP) fall back to IP.
    chef_id: str | None = getattr(request.state, "chef_id", None)
    if chef_id:
        return f"chef:{chef_id}"
    return get_remote_address(request)


limiter = Limiter(key_func=_get_key, default_limits=["200/minute"])

# Stricter limits for OTP endpoints — import and apply in the auth router
OTP_REQUEST_LIMIT = "30/15minutes"
OTP_VERIFY_LIMIT = "60/15minutes"
AUTH_LIMIT = "30/minute"


def limit_by_ip(rule: str) -> Callable[[Request], None]:
    """A route dependency that refuses an address after ``rule`` requests to that route.

    A dependency and not ``@limiter.limit``: that decorator hides the types of a route written
    with postponed annotations, and FastAPI then refuses every request body.
    """
    item = parse(rule)

    def check(request: Request) -> None:
        if not limiter.limiter.hit(item, request.url.path, get_remote_address(request)):
            raise TooManyRequestsError()

    return check
