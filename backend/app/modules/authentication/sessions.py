"""Sign-in sessions (security hardening S3).

A session is one sign-in: the family of refresh tokens issued from it. Access tokens carry its
id (`sid`). Signing out revokes the family (the app also signs out after "Forgot PIN" and 10
wrong PINs), so that sign-in's access tokens stop working at once instead of when they expire
(60 minutes).

Each answer is cached for SESSION_CHECK_CACHE_SECONDS in this worker. The worker that ends a
session drops its cached answer at once; other workers stop accepting it within the cache time.
"""

from __future__ import annotations

import time
import uuid

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.modules.authentication.repository import RefreshTokenRepository

_MAX_CACHED = 10_000
# session id -> (cached until, in time.monotonic() seconds; session still active)
_cache: dict[str, tuple[float, bool]] = {}


async def session_active(db: AsyncSession, session_id: str) -> bool:
    """Whether the sign-in `session_id` still holds a refresh token that is not revoked."""
    now = time.monotonic()
    hit = _cache.get(session_id)
    if hit is not None and hit[0] > now:
        return hit[1]
    try:
        family_id = uuid.UUID(session_id)
    except ValueError:
        return False
    active = await RefreshTokenRepository(db).family_active(family_id)
    if len(_cache) >= _MAX_CACHED:
        for key in [k for k, (until, _) in _cache.items() if until <= now]:
            del _cache[key]
        if len(_cache) >= _MAX_CACHED:
            _cache.clear()
    _cache[session_id] = (now + settings.SESSION_CHECK_CACHE_SECONDS, active)
    return active


def forget_session(session_id: uuid.UUID | str) -> None:
    """Drop the cached answer for a session this worker just ended."""
    _cache.pop(str(session_id), None)


def forget_all_sessions() -> None:
    """Drop every cached answer (every session of a chef ended, e.g. account deletion)."""
    _cache.clear()
