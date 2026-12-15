"""Selling prices are optional (Feedback round 2, Phase 2).

A dish may have no selling price. It can be created, edited, have its price cleared,
be put in a command and survive a currency change without errors.
"""

from __future__ import annotations

from decimal import Decimal

import pytest
from app.core.security import create_access_token
from app.modules.chefs.models import Chef
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

pytestmark = pytest.mark.asyncio

_PHONE = [0]


async def _kitchen(client: AsyncClient, db: AsyncSession) -> tuple[dict, str, str]:
    """A chef's kitchen (open all day) with one menu. Returns headers, base URL, menu id."""
    _PHONE[0] += 1
    chef = Chef(phone_number=f"+2507870{_PHONE[0]:05d}", name="Aline")
    db.add(chef)
    await db.flush()
    h = {"Authorization": f"Bearer {create_access_token(str(chef.id))}"}
    body = {
        "name": "Price Kitchen",
        "currency": "RWF",
        "timezone": "Africa/Kigali",
        "country": "RW",
        "opening_time": "00:00",
        "closing_time": "23:59",
    }
    resp = await client.post("/api/v1/kitchens", json=body, headers=h)
    assert resp.status_code == 201, resp.text
    kid = resp.json()["id"]
    base = f"/api/v1/kitchens/{kid}"
    menu = (await client.post(f"{base}/menus", json={"name": "Menu"}, headers=h)).json()["id"]
    return h, base, menu


async def _dish(client: AsyncClient, h: dict, base: str, menu: str, **extra: str) -> dict:
    resp = await client.post(
        f"{base}/menus/{menu}/items",
        json={"name": "Rice and Beans", "category": "main", **extra},
        headers=h,
    )
    assert resp.status_code == 201, resp.text
    return resp.json()


async def test_create_menu_item_without_price(client: AsyncClient, db: AsyncSession) -> None:
    h, base, menu = await _kitchen(client, db)
    item = await _dish(client, h, base, menu)
    assert item["name"] == "Rice and Beans"
    assert item["selling_price"] is None
    assert item["selling_price_money"] is None


async def test_create_menu_item_with_price_still_works(
    client: AsyncClient, db: AsyncSession
) -> None:
    h, base, menu = await _kitchen(client, db)
    item = await _dish(client, h, base, menu, selling_price="2500")
    assert Decimal(item["selling_price"]) == Decimal("2500")
    assert item["selling_price_currency"] == "RWF"


async def test_patch_null_clears_the_price_and_absent_keeps_it(
    client: AsyncClient, db: AsyncSession
) -> None:
    h, base, menu = await _kitchen(client, db)
    item = await _dish(client, h, base, menu, selling_price="2500")
    url = f"{base}/menus/{menu}/items/{item['id']}"

    kept = await client.patch(url, json={"name": "Rice & Beans"}, headers=h)
    assert kept.status_code == 200, kept.text
    assert Decimal(kept.json()["selling_price"]) == Decimal("2500")

    cleared = await client.patch(url, json={"selling_price": None}, headers=h)
    assert cleared.status_code == 200, cleared.text
    body = cleared.json()
    assert body["selling_price"] is None
    assert body["selling_price_money"] is None
    assert body["name"] == "Rice & Beans"


async def test_kitchen_features_include_selling_prices_off_by_default(
    client: AsyncClient, db: AsyncSession
) -> None:
    h, base, _ = await _kitchen(client, db)
    features = await client.get(f"{base}/features", headers=h)
    assert features.status_code == 200, features.text
    assert features.json()["selling_prices"] is False


async def test_command_with_a_priceless_dish(client: AsyncClient, db: AsyncSession) -> None:
    h, base, menu = await _kitchen(client, db)
    item = await _dish(client, h, base, menu)

    resp = await client.post(
        f"{base}/commands",
        json={"type": "to_go", "lines": [{"menu_item_id": item["id"], "qty": 2}]},
        headers=h,
    )
    assert resp.status_code == 201, resp.text
    (line,) = resp.json()["lines"]
    assert line["unit_price"] is None
    assert line["unit_price_currency"] == "RWF"

    today = await client.get(f"{base}/commands/today", headers=h)
    assert today.status_code == 200, today.text
    dish = next(d for d in today.json()["dishes"] if d["menu_item_id"] == item["id"])
    assert dish["selling_price"] is None
    assert dish["ordered_today"] == 2


async def test_currency_change_skips_priceless_dishes(
    client: AsyncClient, db: AsyncSession
) -> None:
    h, base, menu = await _kitchen(client, db)
    await _dish(client, h, base, menu)
    resp = await client.post(
        f"{base}/currency-change/preview",
        json={"to_currency": "USD", "mode": "relabel"},
        headers=h,
    )
    assert resp.status_code == 200, resp.text
    assert all(p["kind"] != "menu_item" for p in resp.json()["prices"])
