from __future__ import annotations

import uuid

from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.exceptions import UnauthorizedError
from app.core.security import TOKEN_TYPE_ACCESS, decode_token
from app.modules.authentication.sessions import session_active
from app.modules.chefs.models import Chef

bearer_scheme = HTTPBearer(auto_error=False)


async def get_current_chef(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: AsyncSession = Depends(get_db),
) -> Chef:
    if credentials is None:
        raise UnauthorizedError("Missing Bearer token.")

    payload = decode_token(credentials.credentials, expected_type=TOKEN_TYPE_ACCESS)

    try:
        chef_id = uuid.UUID(payload["sub"])
    except (KeyError, ValueError) as exc:
        raise UnauthorizedError("Invalid token subject.") from exc

    # Security hardening S3: a token of a sign-in that ended (signed out, or a refresh token
    # reused) is refused at once. Tokens issued before session ids existed carry none and
    # keep working until they expire.
    session_id = payload.get("sid")
    if session_id is not None and not await session_active(db, str(session_id)):
        raise UnauthorizedError("This sign-in has ended. Sign in again.")

    result = await db.execute(select(Chef).where(Chef.id == chef_id, Chef.is_active.is_(True)))
    chef = result.scalar_one_or_none()
    if chef is None:
        raise UnauthorizedError("Chef account not found or deactivated.")
    # Security hardening S6: once deletion is asked, no token of the account works (tokens
    # issued before session ids existed carry no `sid`, so the check above misses them).
    # Signing in again with a code cancels the deletion and gives new tokens.
    if chef.deletion_due_at is not None:
        raise UnauthorizedError("This account is being deleted. Sign in again to keep it.")

    return chef
