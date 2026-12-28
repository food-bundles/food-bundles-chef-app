"""Correcting an open command (UI feedback, 28 Dec): number, table, quantities and stock."""

from __future__ import annotations

from decimal import Decimal

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from tests.test_commands import _kitchen, _stock

pytestmark = pytest.mark.asyncio


async def _command(client: AsyncClient, h: dict, base: str, dish: str, qty: int = 1) -> dict:
    resp = await client.post(
        f"{base}/commands",
        json={"type": "dine_in", "table_no": "4", "lines": [{"menu_item_id": dish, "qty": qty}]},
        headers=h,
    )
    assert resp.status_code == 201, resp.text
    return resp.json()


async def test_quantity_change_moves_stock_by_the_difference(
    client: AsyncClient, db: AsyncSession
) -> None:
    h, base, dish, ing = await _kitchen(client, db)
    cmd = await _command(client, h, base, dish)
    line = cmd["lines"][0]["id"]
    url = f"{base}/commands/{cmd['id']}"

    up = await client.patch(url, json={"lines": {line: 2}}, headers=h)
    assert up.status_code == 200, up.text
    assert (up.json()["lines"][0]["qty"], up.json()["lines"][0]["accepted_qty"]) == (2, 2)
    assert await _stock(client, h, base, ing) == Decimal("0")

    await client.patch(url, json={"lines": {line: 1}}, headers=h)
    assert await _stock(client, h, base, ing) == Decimal("0.3")

    await client.post(f"{url}/cancel", headers=h)
    assert await _stock(client, h, base, ing) == Decimal("0.6")


async def test_number_can_change_but_never_to_one_used_today(
    client: AsyncClient, db: AsyncSession
) -> None:
    h, base, dish, _ = await _kitchen(client, db)
    first = await _command(client, h, base, dish)
    second = await _command(client, h, base, dish)
    url = f"{base}/commands/{second['id']}"

    clash = await client.patch(url, json={"number": first["number"]}, headers=h)
    assert clash.status_code == 409
    moved = await client.patch(url, json={"number": 7, "type": "to_go"}, headers=h)
    assert (moved.json()["number"], moved.json()["table_no"]) == (7, None)
    today = (await client.get(f"{base}/commands/today", headers=h)).json()
    assert today["next_number"] == 8


async def test_refuses_an_empty_command_and_a_finished_one(
    client: AsyncClient, db: AsyncSession
) -> None:
    h, base, dish, _ = await _kitchen(client, db)
    cmd = await _command(client, h, base, dish)
    line = cmd["lines"][0]["id"]
    url = f"{base}/commands/{cmd['id']}"
    assert (await client.patch(url, json={"lines": {line: 0}}, headers=h)).status_code == 422
    await client.post(f"{url}/serve", headers=h)
    assert (await client.patch(url, json={"table_no": "9"}, headers=h)).status_code == 409


async def test_another_chef_cannot_change_the_command(
    client: AsyncClient, db: AsyncSession
) -> None:
    h, base, dish, _ = await _kitchen(client, db)
    cmd = await _command(client, h, base, dish)
    other, *_ = await _kitchen(client, db)
    resp = await client.patch(f"{base}/commands/{cmd['id']}", json={"number": 5}, headers=other)
    assert resp.status_code in (403, 404)
