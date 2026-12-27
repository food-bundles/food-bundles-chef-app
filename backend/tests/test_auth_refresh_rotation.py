"""Refresh tokens: hashed at rest, rotated in families, reuse detected (device bug B1).

A chef should need a new SMS code only on a new device, after about 30 days without opening
the app, or after "Forgot PIN". A lost answer on a weak network must not sign them out, and a
copied old token must stop working for everyone.
"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

import pytest
from app.core.config import settings
from app.core.security import TOKEN_TYPE_REFRESH, create_refresh_token, decode_token
from app.modules.audit.models import AuditEvent
from app.modules.authentication.models import RefreshToken
from app.modules.authentication.repository import hash_token_id
from app.shared.enums import AuditEventType
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

pytestmark = pytest.mark.asyncio

REFRESH = "/api/v1/auth/token/refresh"


async def _sign_in(client: AsyncClient, monkeypatch, phone: str) -> dict:
    monkeypatch.setattr("app.modules.authentication.service.generate_otp", lambda: "246810")
    await client.post("/api/v1/auth/otp/request", json={"phone_number": phone})
    resp = await client.post(
        "/api/v1/auth/otp/verify", json={"phone_number": phone, "code": "246810"}
    )
    assert resp.status_code == 200
    return resp.json()


async def _refresh(client: AsyncClient, token: str) -> tuple[int, dict]:
    resp = await client.post(REFRESH, json={"refresh_token": token})
    return resp.status_code, resp.json()


def _jti(token: str) -> str:
    return str(decode_token(token, expected_type=TOKEN_TYPE_REFRESH)["jti"])


async def _row(db: AsyncSession, token: str) -> RefreshToken:
    result = await db.execute(
        select(RefreshToken)
        .where(RefreshToken.jti == hash_token_id(_jti(token)))
        .execution_options(populate_existing=True)
    )
    return result.scalar_one()


async def test_token_id_is_stored_hashed(client: AsyncClient, db: AsyncSession, monkeypatch):
    tokens = await _sign_in(client, monkeypatch, "+250782220001")
    jti = _jti(tokens["refresh_token"])

    raw = await db.execute(select(RefreshToken).where(RefreshToken.jti == jti))
    assert raw.scalar_one_or_none() is None
    row = await _row(db, tokens["refresh_token"])
    assert row.jti == hash_token_id(jti)
    assert row.jti != jti
    assert row.family_id == row.id  # the first token of a sign-in starts the family


async def test_rotation_chain_keeps_the_chef_signed_in(
    client: AsyncClient, db: AsyncSession, monkeypatch
):
    t0 = (await _sign_in(client, monkeypatch, "+250782220002"))["refresh_token"]
    status, pair1 = await _refresh(client, t0)
    assert status == 200
    status, pair2 = await _refresh(client, pair1["refresh_token"])
    assert status == 200

    me = await client.get(
        "/api/v1/auth/me", headers={"Authorization": f"Bearer {pair2['access_token']}"}
    )
    assert me.status_code == 200

    r0, r1, r2 = (
        await _row(db, t0),
        await _row(db, pair1["refresh_token"]),
        await _row(db, pair2["refresh_token"]),
    )
    assert r0.replaced_by_id == r1.id
    assert r0.rotated_at is not None
    assert r1.replaced_by_id == r2.id
    assert r1.rotated_at is not None
    assert r2.rotated_at is None
    assert not r2.revoked
    assert r0.family_id == r1.family_id == r2.family_id == r0.id


async def test_lost_answer_is_replaced_not_signed_out(
    client: AsyncClient, db: AsyncSession, monkeypatch
):
    """The phone sent T0, the server rotated it, the answer never arrived: T0 still works."""
    t0 = (await _sign_in(client, monkeypatch, "+250782220003"))["refresh_token"]
    status, lost = await _refresh(client, t0)
    assert status == 200

    status, again = await _refresh(client, t0)
    assert status == 200
    assert (await _row(db, lost["refresh_token"])).revoked  # the lost successor is replaced

    status, _ = await _refresh(client, again["refresh_token"])
    assert status == 200  # the chain goes on from the replacement


async def test_replaced_token_coming_back_revokes_the_family(
    client: AsyncClient, db: AsyncSession, monkeypatch
):
    t0 = (await _sign_in(client, monkeypatch, "+250782220004"))["refresh_token"]
    _, lost = await _refresh(client, t0)
    _, replacement = await _refresh(client, t0)

    status, body = await _refresh(client, lost["refresh_token"])
    assert status == 401
    assert body["error"]["code"] == "UNAUTHORIZED"
    status, _ = await _refresh(client, replacement["refresh_token"])
    assert status == 401  # both copies stop working


async def test_old_token_after_successor_was_used_revokes_the_family(
    client: AsyncClient, db: AsyncSession, monkeypatch
):
    """A copied old token used after the phone moved on: every token of the sign-in dies."""
    tokens = await _sign_in(client, monkeypatch, "+250782220005")
    t0 = tokens["refresh_token"]
    _, pair1 = await _refresh(client, t0)
    _, pair2 = await _refresh(client, pair1["refresh_token"])

    status, _ = await _refresh(client, t0)
    assert status == 401
    status, _ = await _refresh(client, pair2["refresh_token"])
    assert status == 401
    for token in (t0, pair1["refresh_token"], pair2["refresh_token"]):
        assert (await _row(db, token)).revoked

    events = await db.execute(
        select(AuditEvent).where(AuditEvent.event_type == AuditEventType.AUTH_TOKEN_REUSED)
    )
    assert events.scalars().first() is not None


async def test_sign_out_revokes_every_token_of_the_sign_in(
    client: AsyncClient, db: AsyncSession, monkeypatch
):
    t0 = (await _sign_in(client, monkeypatch, "+250782220006"))["refresh_token"]
    _, pair1 = await _refresh(client, t0)

    resp = await client.post("/api/v1/auth/logout", json={"refresh_token": pair1["refresh_token"]})
    assert resp.status_code == 200
    assert (await _refresh(client, pair1["refresh_token"]))[0] == 401
    assert (await _refresh(client, t0))[0] == 401
    assert (await _row(db, t0)).revoked


async def test_other_sign_ins_survive_a_sign_out(client: AsyncClient, monkeypatch):
    """Signing out on one phone does not sign the chef out of another phone."""
    phone = "+250782220007"
    monkeypatch.setattr("app.core.config.settings.OTP_RESEND_COOLDOWN_SECONDS", 0)
    first = await _sign_in(client, monkeypatch, phone)
    second = await _sign_in(client, monkeypatch, phone)

    await client.post("/api/v1/auth/logout", json={"refresh_token": first["refresh_token"]})
    assert (await _refresh(client, first["refresh_token"]))[0] == 401
    assert (await _refresh(client, second["refresh_token"]))[0] == 200


async def test_token_stored_before_hashing_still_refreshes(
    client: AsyncClient, db: AsyncSession, monkeypatch
):
    """Rows written before the upgrade hold the raw id: their chefs are not signed out."""
    tokens = await _sign_in(client, monkeypatch, "+250782220008")
    chef_id = (await _row(db, tokens["refresh_token"])).chef_id
    legacy_token = create_refresh_token(str(chef_id))
    legacy = RefreshToken(
        jti=_jti(legacy_token),
        chef_id=chef_id,
        expires_at=datetime.now(UTC) + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS),
    )
    db.add(legacy)
    await db.flush()

    status, pair = await _refresh(client, legacy_token)
    assert status == 200
    successor = await _row(db, pair["refresh_token"])
    assert successor.family_id == legacy.id

    await client.post("/api/v1/auth/logout", json={"refresh_token": pair["refresh_token"]})
    refreshed = await db.execute(
        select(RefreshToken)
        .where(RefreshToken.id == legacy.id)
        .execution_options(populate_existing=True)
    )
    assert refreshed.scalar_one().revoked  # the family includes the pre-upgrade token


async def test_expired_row_is_refused(client: AsyncClient, db: AsyncSession, monkeypatch):
    tokens = await _sign_in(client, monkeypatch, "+250782220009")
    row = await _row(db, tokens["refresh_token"])
    row.expires_at = datetime.now(UTC) - timedelta(minutes=1)
    await db.flush()

    assert (await _refresh(client, tokens["refresh_token"]))[0] == 401
