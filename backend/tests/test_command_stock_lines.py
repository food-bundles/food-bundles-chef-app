"""Device bug B3 (optional part): a command line can take an item straight from stock.

A "From stock" line names a stock item (ingredient_id) and a whole quantity in that item's unit
(a soda, a bottle of water). It follows the same stock rules as a dish: accepting takes the
quantity out of stock (COMMAND_DEDUCT_ON), declining takes nothing, cancelling after accept puts
it back. Dish lines and "Other item" lines are unchanged.
"""

from __future__ import annotations

import uuid
from decimal import Decimal

import pytest
from app.core.config import settings
from app.modules.ingredients.models import Ingredient
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from tests.test_commands import _kitchen, _stock

pytestmark = pytest.mark.asyncio


async def _soda(client: AsyncClient, h: dict, base: str, quantity: str = "10") -> str:
    """A stock item sold as it is: Soda, counted in bottles."""
    soda = (
        await client.post(f"{base}/ingredients", json={"name": "Soda", "unit": "bottle"}, headers=h)
    ).json()["id"]
    resp = await client.post(
        f"{base}/inventory",
        json={"ingredient_id": soda, "quantity": quantity, "entry_type": "opening"},
        headers=h,
    )
    assert resp.status_code in (200, 201), resp.text
    return soda


async def test_stock_line_takes_its_quantity_out_of_stock(
    client: AsyncClient, db: AsyncSession
) -> None:
    h, base, _, _ = await _kitchen(client, db)
    soda = await _soda(client, h, base)

    resp = await client.post(
        f"{base}/commands",
        json={"type": "to_go", "lines": [{"ingredient_id": soda, "qty": 3}]},
        headers=h,
    )

    assert resp.status_code == 201, resp.text
    cmd = resp.json()
    assert cmd["status"] == "cooking"
    (line,) = cmd["lines"]
    assert (line["ingredient_id"], line["menu_item_id"], line["dish_name"]) == (soda, None, "Soda")
    assert (line["qty"], line["unit_price"]) == (3, None)
    assert await _stock(client, h, base, soda) == Decimal("7")


async def test_stock_line_price_is_optional(client: AsyncClient, db: AsyncSession) -> None:
    h, base, _, _ = await _kitchen(client, db)
    soda = await _soda(client, h, base)

    cmd = (
        await client.post(
            f"{base}/commands",
            json={
                "type": "to_go",
                "lines": [{"ingredient_id": soda, "qty": 2, "unit_price": "1000"}],
            },
            headers=h,
        )
    ).json()

    (line,) = cmd["lines"]
    assert Decimal(line["unit_price"]) == Decimal("1000")
    assert line["unit_price_currency"] == "RWF"


async def test_cancel_puts_a_stock_line_back(client: AsyncClient, db: AsyncSession) -> None:
    h, base, _, _ = await _kitchen(client, db)
    soda = await _soda(client, h, base)
    cmd = (
        await client.post(
            f"{base}/commands",
            json={"type": "dine_in", "table_no": "3", "lines": [{"ingredient_id": soda, "qty": 4}]},
            headers=h,
        )
    ).json()
    assert await _stock(client, h, base, soda) == Decimal("6")

    cancelled = await client.post(f"{base}/commands/{cmd['id']}/cancel", headers=h)

    assert cancelled.json()["status"] == "cancelled"
    assert await _stock(client, h, base, soda) == Decimal("10")


async def test_waiter_stock_line_waits_with_its_stock_check(
    client: AsyncClient, db: AsyncSession
) -> None:
    h, base, _, _ = await _kitchen(client, db)
    soda = await _soda(client, h, base)
    staff = (
        await client.post(f"{base}/staff", json={"name": "Jean", "role": "waiter"}, headers=h)
    ).json()
    cmd = (
        await client.post(
            f"{base}/commands",
            json={
                "type": "to_go",
                "staff_id": staff["id"],
                "lines": [{"ingredient_id": soda, "qty": 12}],
            },
            headers=h,
        )
    ).json()
    assert cmd["status"] == "new"
    assert await _stock(client, h, base, soda) == Decimal("10"), "New takes nothing yet"

    check = (await client.get(f"{base}/commands/{cmd['id']}", headers=h)).json()["stock_check"]

    assert check["enough"] is False
    (missing,) = check["missing"]
    assert (missing["name"], missing["unit"]) == ("Soda", "bottle")
    assert (Decimal(missing["need"]), Decimal(missing["have"]), Decimal(missing["short"])) == (
        Decimal("12"),
        Decimal("10"),
        Decimal("2"),
    )
    assert (check["max_portions"], check["total_portions"]) == (10, 12)
    assert check["decline_message"] == "Declined – not enough Soda (short 2 bottle)."  # noqa: RUF001

    # Declining takes nothing out of stock.
    await client.post(
        f"{base}/commands/{cmd['id']}/decline", json={"add_to_requisition": False}, headers=h
    )
    assert await _stock(client, h, base, soda) == Decimal("10")


async def test_accept_part_of_a_stock_line(client: AsyncClient, db: AsyncSession) -> None:
    h, base, _, _ = await _kitchen(client, db)
    soda = await _soda(client, h, base)
    staff = (
        await client.post(f"{base}/staff", json={"name": "Alice", "role": "cashier"}, headers=h)
    ).json()
    cmd = (
        await client.post(
            f"{base}/commands",
            json={
                "type": "to_go",
                "staff_id": staff["id"],
                "lines": [{"ingredient_id": soda, "qty": 5}],
            },
            headers=h,
        )
    ).json()
    line_id = cmd["lines"][0]["id"]

    accepted = await client.post(
        f"{base}/commands/{cmd['id']}/accept", json={"portions": {line_id: 2}}, headers=h
    )

    assert accepted.json()["status"] == "cooking"
    assert await _stock(client, h, base, soda) == Decimal("8")


async def test_dish_stock_and_other_lines_in_one_command(
    client: AsyncClient, db: AsyncSession
) -> None:
    h, base, dish, chicken = await _kitchen(client, db)
    soda = await _soda(client, h, base)

    resp = await client.post(
        f"{base}/commands",
        json={
            "type": "dine_in",
            "table_no": "7",
            "lines": [
                {"menu_item_id": dish, "qty": 1},
                {"ingredient_id": soda, "qty": 2},
                {"name": "Water", "qty": 1, "unit_price": "500"},
            ],
        },
        headers=h,
    )

    assert resp.status_code == 201, resp.text
    lines = resp.json()["lines"]
    assert [(ln["dish_name"], ln["qty"]) for ln in lines] == [
        ("Chicken Legs", 1),
        ("Soda", 2),
        ("Water", 1),
    ]
    assert [ln["ingredient_id"] for ln in lines] == [None, soda, None]
    assert await _stock(client, h, base, chicken) == Decimal("0.3")
    assert await _stock(client, h, base, soda) == Decimal("8")


async def test_deduct_on_served_takes_the_stock_line_when_served(
    client: AsyncClient, db: AsyncSession, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(settings, "COMMAND_DEDUCT_ON", "served")
    h, base, _, _ = await _kitchen(client, db)
    soda = await _soda(client, h, base)
    cmd = (
        await client.post(
            f"{base}/commands",
            json={"type": "to_go", "lines": [{"ingredient_id": soda, "qty": 3}]},
            headers=h,
        )
    ).json()
    assert await _stock(client, h, base, soda) == Decimal("10"), "nothing taken while cooking"

    await client.post(f"{base}/commands/{cmd['id']}/serve", headers=h)

    assert await _stock(client, h, base, soda) == Decimal("7")


async def test_stock_item_of_another_kitchen_is_refused(
    client: AsyncClient, db: AsyncSession
) -> None:
    h, base, _, _ = await _kitchen(client, db)
    other_h, other_base, _, _ = await _kitchen(client, db)
    their_soda = await _soda(client, other_h, other_base)

    resp = await client.post(
        f"{base}/commands",
        json={"type": "to_go", "lines": [{"ingredient_id": their_soda, "qty": 1}]},
        headers=h,
    )

    assert resp.status_code == 404
    assert await _stock(client, other_h, other_base, their_soda) == Decimal("10")


async def test_switched_off_stock_item_is_refused(client: AsyncClient, db: AsyncSession) -> None:
    h, base, _, _ = await _kitchen(client, db)
    soda = await _soda(client, h, base)
    item = await db.get(Ingredient, uuid.UUID(soda))
    assert item is not None
    item.is_active = False
    await db.flush()

    resp = await client.post(
        f"{base}/commands",
        json={"type": "to_go", "lines": [{"ingredient_id": soda, "qty": 1}]},
        headers=h,
    )

    assert resp.status_code == 409


@pytest.mark.parametrize(
    "extra",
    [{"menu_item_id": str(uuid.uuid4())}, {"name": "Soda"}],
)
async def test_a_stock_line_takes_its_name_from_stock_and_has_no_dish(
    client: AsyncClient, db: AsyncSession, extra: dict
) -> None:
    h, base, _, _ = await _kitchen(client, db)
    soda = await _soda(client, h, base)

    resp = await client.post(
        f"{base}/commands",
        json={"type": "to_go", "lines": [{"ingredient_id": soda, "qty": 1, **extra}]},
        headers=h,
    )

    assert resp.status_code == 422


async def test_sync_records_a_command_with_a_stock_line(
    client: AsyncClient, db: AsyncSession
) -> None:
    h, base, _, _ = await _kitchen(client, db)
    soda = await _soda(client, h, base)
    kitchen_id = base.rsplit("/", 1)[-1]
    command_id = str(uuid.uuid4())
    payload = {
        "kitchen_id": kitchen_id,
        "mutations": [
            {
                "operation_id": str(uuid.uuid4()),
                "operation_type": "create_command",
                "resource_id": command_id,
                "payload": {
                    "id": command_id,
                    "type": "to_go",
                    "lines": [{"ingredient_id": soda, "qty": 2}],
                },
                "queued_at": "2026-12-26T10:00:00Z",
            }
        ],
    }

    result = (await client.post("/api/v1/sync", json=payload, headers=h)).json()

    assert result["results"][0]["status"] == "applied", result
    assert await _stock(client, h, base, soda) == Decimal("8")
