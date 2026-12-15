"""Round 3 (R3): each section works when the others are empty.

- Commands: an "Other item" line (name, quantity, optional price) needs no menu and takes
  nothing out of stock; dish lines still deduct their recipe.
- Stock: an item can be added, set, adjusted, counted and read back with no dish, recipe or
  command; an optional low-stock level flags it.
"""

from __future__ import annotations

import uuid
from decimal import Decimal

import pytest
from app.core.security import create_access_token
from app.modules.chefs.models import Chef
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

pytestmark = pytest.mark.asyncio

_PHONE = [0]


async def _empty_kitchen(client: AsyncClient, db: AsyncSession) -> tuple[dict, str]:
    """A kitchen with no menu, no recipe, no ingredient and no command."""
    _PHONE[0] += 1
    chef = Chef(phone_number=f"+2507883{_PHONE[0]:05d}", name="Eric")
    db.add(chef)
    await db.flush()
    h = {"Authorization": f"Bearer {create_access_token(str(chef.id))}"}
    body = {
        "name": "Plain Kitchen",
        "currency": "RWF",
        "timezone": "Africa/Kigali",
        "country": "RW",
        "opening_time": "00:00",
        "closing_time": "23:59",
    }
    resp = await client.post("/api/v1/kitchens", json=body, headers=h)
    assert resp.status_code == 201, resp.text
    return h, f"/api/v1/kitchens/{resp.json()['id']}"


async def test_command_with_other_items_and_no_menu(client: AsyncClient, db: AsyncSession) -> None:
    h, base = await _empty_kitchen(client, db)
    resp = await client.post(
        f"{base}/commands",
        json={
            "type": "to_go",
            "lines": [
                {"name": "  Fresh juice ", "qty": 2, "unit_price": "1500"},
                {"name": "Chapati", "qty": 3},
            ],
        },
        headers=h,
    )
    assert resp.status_code == 201, resp.text
    cmd = resp.json()
    assert cmd["status"] == "cooking"
    lines = {line["dish_name"]: line for line in cmd["lines"]}
    assert lines["Fresh juice"]["menu_item_id"] is None
    assert Decimal(lines["Fresh juice"]["unit_price"]) == Decimal("1500")
    assert lines["Chapati"]["unit_price"] is None

    today = (await client.get(f"{base}/commands/today", headers=h)).json()
    assert [c["number"] for c in today["commands"]] == [1]
    assert today["dishes"] == []

    served = await client.post(f"{base}/commands/{cmd['id']}/serve", headers=h)
    assert served.status_code == 200, served.text
    assert served.json()["status"] == "handed"


async def test_a_line_needs_a_dish_or_a_name(client: AsyncClient, db: AsyncSession) -> None:
    h, base = await _empty_kitchen(client, db)
    blank = await client.post(
        f"{base}/commands", json={"type": "to_go", "lines": [{"name": "  ", "qty": 1}]}, headers=h
    )
    assert blank.status_code == 422
    both = await client.post(
        f"{base}/commands",
        json={
            "type": "to_go",
            "lines": [{"menu_item_id": str(uuid.uuid4()), "name": "Juice", "qty": 1}],
        },
        headers=h,
    )
    assert both.status_code == 422


async def test_mixed_command_deducts_only_the_dish_recipe(
    client: AsyncClient, db: AsyncSession
) -> None:
    h, base = await _empty_kitchen(client, db)
    ing = (
        await client.post(f"{base}/ingredients", json={"name": "Chicken", "unit": "kg"}, headers=h)
    ).json()["id"]
    await client.post(
        f"{base}/inventory",
        json={"ingredient_id": ing, "quantity": "1", "entry_type": "opening"},
        headers=h,
    )
    menu = (await client.post(f"{base}/menus", json={"name": "Menu"}, headers=h)).json()["id"]
    dish = (
        await client.post(
            f"{base}/menus/{menu}/items",
            json={"name": "Chicken Legs", "category": "main"},
            headers=h,
        )
    ).json()["id"]
    await client.post(
        f"{base}/menu-items/{dish}/recipe",
        json={"ingredient_id": ing, "qty_per_portion": "0.3", "unit": "kg"},
        headers=h,
    )
    resp = await client.post(
        f"{base}/commands",
        json={
            "type": "dine_in",
            "table_no": "2",
            "lines": [{"menu_item_id": dish, "qty": 1}, {"name": "Soda", "qty": 4}],
        },
        headers=h,
    )
    assert resp.status_code == 201, resp.text
    stock = (await client.get(f"{base}/stock/today", headers=h)).json()["rows"]
    chicken = next(r for r in stock if r["ingredient_id"] == ing)
    assert Decimal(chicken["left"]) == Decimal("0.7")

    today = (await client.get(f"{base}/commands/today", headers=h)).json()
    legs = next(d for d in today["dishes"] if d["menu_item_id"] == dish)
    assert legs["ordered_today"] == 1

    used_by = (await client.get(f"{base}/stock/{ing}/used-by", headers=h)).json()
    assert [u["dish_name"] for u in used_by] == ["Chicken Legs"]

    cancel = await client.post(f"{base}/commands/{resp.json()['id']}/cancel", headers=h)
    assert cancel.status_code == 200, cancel.text


async def test_other_item_command_through_offline_sync(
    client: AsyncClient, db: AsyncSession
) -> None:
    h, base = await _empty_kitchen(client, db)
    kitchen_id = base.rsplit("/", 1)[-1]
    cid = str(uuid.uuid4())
    payload = {
        "kitchen_id": kitchen_id,
        "mutations": [
            {
                "operation_id": str(uuid.uuid4()),
                "operation_type": "create_command",
                "resource_id": cid,
                "payload": {
                    "id": cid,
                    "type": "to_go",
                    "lines": [{"name": "Tea", "qty": 1, "unit_price": "500"}],
                },
                "queued_at": "2026-12-15T07:40:00Z",
            }
        ],
    }
    result = (await client.post("/api/v1/sync", json=payload, headers=h)).json()
    assert result["results"][0]["status"] == "applied", result
    cmd = (await client.get(f"{base}/commands/{cid}", headers=h)).json()
    assert cmd["lines"][0]["dish_name"] == "Tea"


async def test_stock_item_without_dishes_add_adjust_count_history(
    client: AsyncClient, db: AsyncSession
) -> None:
    h, base = await _empty_kitchen(client, db)
    created = await client.post(
        f"{base}/ingredients",
        json={"name": "Rice", "unit": "kg", "low_stock_level": "5"},
        headers=h,
    )
    assert created.status_code == 201, created.text
    rice = created.json()
    assert Decimal(rice["low_stock_level"]) == Decimal("5")

    async def record(quantity: str, change: str, entry_type: str) -> None:
        resp = await client.post(
            f"{base}/inventory",
            json={
                "ingredient_id": rice["id"],
                "quantity": quantity,
                "change": change,
                "entry_type": entry_type,
            },
            headers=h,
        )
        assert resp.status_code == 201, resp.text

    await record("10", "set", "opening")
    await record("3", "remove", "adjustment")
    await record("1", "add", "adjustment")

    rows = (await client.get(f"{base}/stock/today", headers=h)).json()["rows"]
    row = next(r for r in rows if r["ingredient_id"] == rice["id"])
    assert Decimal(row["left"]) == Decimal("8")
    assert row["level"] == "ok"

    counted = await client.post(
        f"{base}/stock/count",
        json={"ingredient_id": rice["id"], "counted": "2", "reason": "waste"},
        headers=h,
    )
    assert counted.status_code == 201, counted.text
    row = next(r for r in counted.json()["rows"] if r["ingredient_id"] == rice["id"])
    assert (Decimal(row["left"]), row["level"]) == (Decimal("2"), "very_low")

    history = (await client.get(f"{base}/inventory/{rice['id']}/history", headers=h)).json()
    assert len(history) == 4

    cleared = await client.patch(
        f"{base}/ingredients/{rice['id']}", json={"low_stock_level": None}, headers=h
    )
    assert cleared.status_code == 200, cleared.text
    assert cleared.json()["low_stock_level"] is None


def _mutation(op: str, resource_id: str, payload: dict, operation_id: str | None = None) -> dict:
    return {
        "operation_id": operation_id or str(uuid.uuid4()),
        "operation_type": op,
        "resource_id": resource_id,
        "payload": payload,
        "queued_at": "2026-12-15T07:40:00Z",
    }


async def test_stock_item_added_and_adjusted_offline_syncs_once(
    client: AsyncClient, db: AsyncSession
) -> None:
    """Round 3 follow-up: Add item and Adjust go through the durable offline queue."""
    h, base = await _empty_kitchen(client, db)
    kitchen_id = base.rsplit("/", 1)[-1]
    item_id = str(uuid.uuid4())  # chosen on the phone
    add_op = str(uuid.uuid4())
    batch = {
        "kitchen_id": kitchen_id,
        "mutations": [
            _mutation(
                "create_stock_item",
                item_id,
                {
                    "ingredient_id": item_id,
                    "name": "Beans",
                    "unit": "kg",
                    "quantity": "10",
                    "low_stock_level": "4",
                },
                add_op,
            ),
            _mutation(
                "record_inventory",
                item_id,
                {
                    "ingredient_id": item_id,
                    "quantity": "7",
                    "change": "remove",
                    "entry_type": "adjustment",
                },
            ),
            _mutation(
                "record_inventory",
                item_id,
                {"ingredient_id": item_id, "quantity": "2", "change": "add"},
            ),
        ],
    }
    result = (await client.post("/api/v1/sync", json=batch, headers=h)).json()
    assert [r["status"] for r in result["results"]] == ["applied"] * 3, result
    assert result["results"][0]["server_id"] == item_id

    # The phone retries after a lost response: nothing is applied twice.
    again = (await client.post("/api/v1/sync", json=batch, headers=h)).json()
    assert [r["status"] for r in again["results"]] == ["skipped"] * 3, again

    rows = (await client.get(f"{base}/stock/today", headers=h)).json()["rows"]
    row = next(r for r in rows if r["ingredient_id"] == item_id)
    assert Decimal(row["left"]) == Decimal("5")  # 10 - 7 + 2
    assert row["level"] == "ok"  # own level 4: 5 is not below it
    history = (await client.get(f"{base}/inventory/{item_id}/history", headers=h)).json()
    assert len(history) == 3


async def test_offline_stock_item_id_from_another_kitchen_is_refused(
    client: AsyncClient, db: AsyncSession
) -> None:
    h1, base1 = await _empty_kitchen(client, db)
    h2, base2 = await _empty_kitchen(client, db)
    item_id = str(uuid.uuid4())
    payload = {"ingredient_id": item_id, "name": "Salt", "unit": "kg", "quantity": "1"}
    first = await client.post(
        "/api/v1/sync",
        json={
            "kitchen_id": base1.rsplit("/", 1)[-1],
            "mutations": [_mutation("create_stock_item", item_id, payload)],
        },
        headers=h1,
    )
    assert first.json()["results"][0]["status"] == "applied"
    second = await client.post(
        "/api/v1/sync",
        json={
            "kitchen_id": base2.rsplit("/", 1)[-1],
            "mutations": [_mutation("create_stock_item", item_id, payload)],
        },
        headers=h2,
    )
    assert second.json()["results"][0]["status"] == "failed"
    rows = (await client.get(f"{base2}/stock/today", headers=h2)).json()["rows"]
    assert all(r["ingredient_id"] != item_id for r in rows)
