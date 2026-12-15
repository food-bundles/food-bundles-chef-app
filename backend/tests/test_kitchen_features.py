"""Settings > Features: every optional feature can be switched on and stays on (round 3, R2).

Root cause of "only Commands can be enabled": the service changed the stored JSON dict in place
and assigned the same object back, so SQLAlchemy saw no change. Only the first toggle on a kitchen
(when the stored value was an empty, falsy dict and a new dict was made) was ever saved.
"""

from __future__ import annotations

import pytest
from app.core.security import create_access_token
from app.modules.chefs.models import Chef
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

pytestmark = pytest.mark.asyncio

_PHONE = [0]


async def _kitchen(client: AsyncClient, db: AsyncSession) -> tuple[dict, str]:
    _PHONE[0] += 1
    chef = Chef(phone_number=f"+2507881{_PHONE[0]:05d}", name="Aline")
    db.add(chef)
    await db.flush()
    h = {"Authorization": f"Bearer {create_access_token(str(chef.id))}"}
    body = {
        "name": "Feature Kitchen",
        "currency": "RWF",
        "timezone": "Africa/Kigali",
        "country": "RW",
    }
    resp = await client.post("/api/v1/kitchens", json=body, headers=h)
    assert resp.status_code == 201, resp.text
    return h, f"/api/v1/kitchens/{resp.json()['id']}/features"


async def _toggle(client: AsyncClient, db: AsyncSession, h: dict, url: str, **flags: bool) -> None:
    resp = await client.put(url, json=flags, headers=h)
    assert resp.status_code == 200, resp.text
    await db.commit()
    # Forget the in-memory kitchen so the next read comes from the database.
    db.expire_all()


async def test_each_optional_feature_can_be_enabled_one_after_another(
    client: AsyncClient, db: AsyncSession
) -> None:
    h, url = await _kitchen(client, db)
    for name in ("commands", "menu", "receiving", "selling_prices"):
        await _toggle(client, db, h, url, **{name: True})

    saved = (await client.get(url, headers=h)).json()
    assert saved["commands"] is True
    assert saved["menu"] is True
    assert saved["receiving"] is True
    assert saved["selling_prices"] is True
    assert saved["stock"] is True
    assert saved["requisition"] is True


async def test_a_feature_can_be_switched_off_again(client: AsyncClient, db: AsyncSession) -> None:
    h, url = await _kitchen(client, db)
    await _toggle(client, db, h, url, menu=True)
    await _toggle(client, db, h, url, receiving=True)
    await _toggle(client, db, h, url, menu=False)

    saved = (await client.get(url, headers=h)).json()
    assert saved["menu"] is False
    assert saved["receiving"] is True


async def test_another_chef_cannot_change_the_features(
    client: AsyncClient, db: AsyncSession
) -> None:
    _, url = await _kitchen(client, db)
    other_h, _ = await _kitchen(client, db)
    resp = await client.put(url, json={"menu": True}, headers=other_h)
    assert resp.status_code in (403, 404), resp.text
