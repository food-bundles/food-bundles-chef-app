"""Signing out ends the sign-in on the server at once (security hardening S3).

Access tokens carry their sign-in's id (`sid`: the refresh token family). Before S3 only the
refresh tokens were revoked at sign-out, and an access token kept working for up to 60 minutes.
"Forgot PIN" and 10 wrong PINs sign out in the app, so they end the sign-in the same way.
"""

from __future__ import annotations

import uuid

import pytest
from app.core.config import settings
from app.core.security import TOKEN_TYPE_REFRESH, create_access_token, decode_token
from app.modules.authentication.models import RefreshToken
from app.modules.authentication.repository import hash_token_id
from app.modules.authentication.sessions import forget_all_sessions, session_active
from httpx import AsyncClient
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

pytestmark = pytest.mark.asyncio

ME = "/api/v1/auth/me"
REFRESH = "/api/v1/auth/token/refresh"
LOGOUT = "/api/v1/auth/logout"


async def _sign_in(client: AsyncClient, monkeypatch: pytest.MonkeyPatch, phone: str) -> dict:
    monkeypatch.setattr("app.modules.authentication.service.generate_otp", lambda: "135790")
    monkeypatch.setattr(settings, "OTP_RESEND_COOLDOWN_SECONDS", 0)
    await client.post("/api/v1/auth/otp/request", json={"phone_number": phone})
    resp = await client.post(
        "/api/v1/auth/otp/verify", json={"phone_number": phone, "code": "135790"}
    )
    assert resp.status_code == 200
    return resp.json()


def _bearer(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def _sid(access_token: str) -> str:
    return str(decode_token(access_token)["sid"])


async def test_access_token_names_its_sign_in(
    client: AsyncClient, db: AsyncSession, monkeypatch: pytest.MonkeyPatch
) -> None:
    tokens = await _sign_in(client, monkeypatch, "+250782230001")
    jti = decode_token(tokens["refresh_token"], expected_type=TOKEN_TYPE_REFRESH)["jti"]
    row = (
        await db.execute(select(RefreshToken).where(RefreshToken.jti == hash_token_id(jti)))
    ).scalar_one()
    assert _sid(tokens["access_token"]) == str(row.family_id)


async def test_old_access_and_refresh_tokens_refused_after_sign_out(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    tokens = await _sign_in(client, monkeypatch, "+250782230002")
    # Used once before signing out, so this worker has "still active" cached.
    assert (await client.get(ME, headers=_bearer(tokens["access_token"]))).status_code == 200

    resp = await client.post(LOGOUT, json={"refresh_token": tokens["refresh_token"]})
    assert resp.status_code == 200

    me = await client.get(ME, headers=_bearer(tokens["access_token"]))
    assert me.status_code == 401
    assert me.json()["error"]["code"] == "UNAUTHORIZED"
    refresh = await client.post(REFRESH, json={"refresh_token": tokens["refresh_token"]})
    assert refresh.status_code == 401


async def test_sign_out_ends_only_that_sign_in(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    phone = "+250782230003"
    first = await _sign_in(client, monkeypatch, phone)
    second = await _sign_in(client, monkeypatch, phone)  # the same chef on another phone

    await client.post(LOGOUT, json={"refresh_token": first["refresh_token"]})

    assert (await client.get(ME, headers=_bearer(first["access_token"]))).status_code == 401
    assert (await client.get(ME, headers=_bearer(second["access_token"]))).status_code == 200


async def test_refresh_keeps_the_same_sign_in(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    tokens = await _sign_in(client, monkeypatch, "+250782230004")
    new = (await client.post(REFRESH, json={"refresh_token": tokens["refresh_token"]})).json()

    assert _sid(new["access_token"]) == _sid(tokens["access_token"])
    # The earlier access token belongs to the same sign-in: it works until it expires.
    assert (await client.get(ME, headers=_bearer(tokens["access_token"]))).status_code == 200
    assert (await client.get(ME, headers=_bearer(new["access_token"]))).status_code == 200


async def test_reused_refresh_token_ends_the_access_tokens_too(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The refresh service revokes the family. Known gap: the test client keeps the changes of a
    request that answers 401, while production `get_db` rolls them back, which undoes this
    revocation (to fix with the server rule tests, security hardening S7)."""
    tokens = await _sign_in(client, monkeypatch, "+250782230005")
    t0 = tokens["refresh_token"]
    pair1 = (await client.post(REFRESH, json={"refresh_token": t0})).json()
    pair2 = (await client.post(REFRESH, json={"refresh_token": pair1["refresh_token"]})).json()
    assert (await client.get(ME, headers=_bearer(pair2["access_token"]))).status_code == 200

    # A copied old token used after the phone moved on.
    assert (await client.post(REFRESH, json={"refresh_token": t0})).status_code == 401
    assert (await client.get(ME, headers=_bearer(pair2["access_token"]))).status_code == 401


async def test_token_without_session_id_still_works(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Access tokens issued before S3 carry no session id: accepted until they expire."""
    tokens = await _sign_in(client, monkeypatch, "+250782230006")
    legacy = create_access_token(str(decode_token(tokens["access_token"])["sub"]))
    assert (await client.get(ME, headers=_bearer(legacy))).status_code == 200


async def test_unknown_or_malformed_session_is_refused(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    tokens = await _sign_in(client, monkeypatch, "+250782230007")
    sub = str(decode_token(tokens["access_token"])["sub"])
    for sid in (str(uuid.uuid4()), "not-a-session"):
        token = create_access_token(sub, {"sid": sid})
        assert (await client.get(ME, headers=_bearer(token))).status_code == 401


async def test_another_workers_sign_out_is_seen_within_the_cache_time(
    client: AsyncClient, db: AsyncSession, monkeypatch: pytest.MonkeyPatch
) -> None:
    tokens = await _sign_in(client, monkeypatch, "+250782230008")
    sid = _sid(tokens["access_token"])
    assert await session_active(db, sid)

    # Revoked in the database only, as a sign-out handled by another worker would be.
    await db.execute(
        update(RefreshToken).where(RefreshToken.family_id == uuid.UUID(sid)).values(revoked=True)
    )
    assert await session_active(db, sid)  # this worker's cached answer, for a few seconds

    monkeypatch.setattr(settings, "SESSION_CHECK_CACHE_SECONDS", 0)
    forget_all_sessions()
    assert not await session_active(db, sid)
