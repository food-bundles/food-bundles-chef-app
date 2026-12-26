"""Device bug B3: a stock item added through the offline queue shows in today's stock.

The phone sends "Add stock item" as a `create_stock_item` sync operation. Once the server
applies it, the item must be in GET /stock/today at once (Start 0, the opening quantity counted,
Left = the quantity), and on later days too, even when nothing moved that day.
"""

from __future__ import annotations

import uuid
from datetime import timedelta
from decimal import Decimal

import pytest
from app.core.security import create_access_token
from app.modules.chefs.models import Chef
from app.modules.inventory.stock_day import StockDayService
from app.modules.kitchens.models import Kitchen
from app.shared.kitchen_time import kitchen_today
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

pytestmark = pytest.mark.asyncio

_PHONE = [0]


async def _kitchen(client: AsyncClient, db: AsyncSession) -> tuple[dict[str, str], str]:
    _PHONE[0] += 1
    chef = Chef(phone_number=f"+2507884{_PHONE[0]:05d}", name="Aline")
    db.add(chef)
    await db.flush()
    headers = {"Authorization": f"Bearer {create_access_token(str(chef.id))}"}
    body = {
        "name": "Stock Kitchen",
        "currency": "RWF",
        "timezone": "Africa/Kigali",
        "country": "RW",
        "opening_time": "00:00",
        "closing_time": "23:59",
    }
    resp = await client.post("/api/v1/kitchens", json=body, headers=headers)
    assert resp.status_code == 201, resp.text
    return headers, resp.json()["id"]


async def test_queued_stock_item_shows_today_and_on_a_day_without_movement(
    client: AsyncClient, db: AsyncSession
) -> None:
    headers, kitchen_id = await _kitchen(client, db)
    item_id = str(uuid.uuid4())  # chosen on the phone, so the add works offline
    batch = {
        "kitchen_id": kitchen_id,
        "mutations": [
            {
                "operation_id": str(uuid.uuid4()),
                "operation_type": "create_stock_item",
                "resource_id": item_id,
                "payload": {
                    "ingredient_id": item_id,
                    "name": "Beans",
                    "unit": "kg",
                    "quantity": "10",
                    "low_stock_level": None,
                },
                "queued_at": "2026-12-26T07:40:00Z",
            }
        ],
    }
    result = await client.post("/api/v1/sync", json=batch, headers=headers)
    assert result.status_code == 200, result.text
    assert result.json()["results"][0]["status"] == "applied", result.text

    rows = (await client.get(f"/api/v1/kitchens/{kitchen_id}/stock/today", headers=headers)).json()[
        "rows"
    ]
    row = next(r for r in rows if r["ingredient_id"] == item_id)
    assert row["name"] == "Beans"
    assert Decimal(row["start"]) == Decimal("0")
    assert Decimal(row["counted"]) == Decimal("10")
    assert Decimal(row["left"]) == Decimal("10")

    # The next day nothing moved: the item is still listed, Start = Left = 10.
    kitchen = await db.get(Kitchen, uuid.UUID(kitchen_id))
    assert kitchen is not None
    tomorrow = kitchen_today(kitchen) + timedelta(days=1)
    later = await StockDayService(db).today(kitchen, tomorrow)
    later_row = next(r for r in later.rows if str(r.ingredient_id) == item_id)
    assert later_row.start == Decimal("10")
    assert later_row.left == Decimal("10")
    assert later_row.received == Decimal("0")
    assert later_row.used == Decimal("0")
