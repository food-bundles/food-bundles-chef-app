"""Round 3, R6: GET /kitchens/{id}/home/history (Home history and last stock count)."""

from __future__ import annotations

import uuid
from datetime import date, timedelta

import pytest
from app.core.security import create_access_token
from app.modules.chefs.models import Chef
from app.modules.commands.models import Command
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

pytestmark = pytest.mark.asyncio

_PHONE = [0]


async def _chef(db: AsyncSession) -> dict[str, str]:
    _PHONE[0] += 1
    chef = Chef(phone_number=f"+2507871{_PHONE[0]:05d}", name="Eric")
    db.add(chef)
    await db.flush()
    return {"Authorization": f"Bearer {create_access_token(str(chef.id))}"}


async def _kitchen(client: AsyncClient, h: dict[str, str]) -> str:
    body = {
        "name": "Food Court",
        "currency": "RWF",
        "timezone": "Africa/Kigali",
        "country": "RW",
        "opening_time": "00:00",
        "closing_time": "23:59",
    }
    res = await client.post("/api/v1/kitchens", json=body, headers=h)
    assert res.status_code == 201, res.text
    return str(res.json()["id"])


async def test_empty_kitchen_has_no_days(client: AsyncClient, db: AsyncSession) -> None:
    h = await _chef(db)
    kid = await _kitchen(client, h)
    res = await client.get(f"/api/v1/kitchens/{kid}/home/history", headers=h)
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["days"] == []
    assert body["last_count_at"] is None
    assert date.fromisoformat(body["today"])


async def test_today_commands_and_count(client: AsyncClient, db: AsyncSession) -> None:
    h = await _chef(db)
    kid = await _kitchen(client, h)
    base = f"/api/v1/kitchens/{kid}"
    ing = (
        await client.post(f"{base}/ingredients", json={"name": "Rice", "unit": "kg"}, headers=h)
    ).json()["id"]
    await client.post(
        f"{base}/inventory",
        json={"ingredient_id": ing, "quantity": "10", "entry_type": "delivery"},
        headers=h,
    )
    made = await client.post(
        f"{base}/commands",
        json={"type": "to_go", "lines": [{"name": "Rice bowl", "qty": 2}]},
        headers=h,
    )
    assert made.status_code == 201, made.text
    counted = await client.post(
        f"{base}/stock/count",
        json={"ingredient_id": ing, "counted": "9", "reason": "waste"},
        headers=h,
    )
    assert counted.status_code == 201, counted.text

    body = (await client.get(f"{base}/home/history", headers=h)).json()
    assert body["last_count_at"] is not None
    assert len(body["days"]) == 1
    day = body["days"][0]
    assert day["day"] == body["today"]
    assert day["commands_total"] == 1
    assert day["stock_counts"] == 1
    assert day["commands_served"] == 0


async def test_older_days_newest_first_and_window(client: AsyncClient, db: AsyncSession) -> None:
    h = await _chef(db)
    kid = await _kitchen(client, h)
    today = date.fromisoformat(
        (await client.get(f"/api/v1/kitchens/{kid}/home/history", headers=h)).json()["today"]
    )
    for n, (back, status) in enumerate(
        ((1, "served"), (1, "cancelled"), (3, "handed"), (9, "served"))
    ):
        db.add(
            Command(
                kitchen_id=uuid.UUID(kid),
                service_date=today - timedelta(days=back),
                number=n + 1,
                type="dine_in",
                recorded_by_name="Eric",
                recorded_by_role="chef",
                status=status,
            )
        )
    await db.flush()

    body = (await client.get(f"/api/v1/kitchens/{kid}/home/history?days=7", headers=h)).json()
    assert [d["day"] for d in body["days"]] == [
        (today - timedelta(days=1)).isoformat(),
        (today - timedelta(days=3)).isoformat(),
    ]
    yesterday, older = body["days"]
    assert (yesterday["commands_served"], yesterday["commands_cancelled"]) == (1, 1)
    assert older["commands_served"] == 1  # handed counts as served


async def test_other_chefs_kitchen_is_refused(client: AsyncClient, db: AsyncSession) -> None:
    owner = await _chef(db)
    kid = await _kitchen(client, owner)
    stranger = await _chef(db)
    res = await client.get(f"/api/v1/kitchens/{kid}/home/history", headers=stranger)
    assert res.status_code in (403, 404)


async def test_days_is_bounded(client: AsyncClient, db: AsyncSession) -> None:
    h = await _chef(db)
    kid = await _kitchen(client, h)
    assert (
        await client.get(f"/api/v1/kitchens/{kid}/home/history?days=0", headers=h)
    ).status_code == 422
    assert (
        await client.get(f"/api/v1/kitchens/{kid}/home/history?days=32", headers=h)
    ).status_code == 422
