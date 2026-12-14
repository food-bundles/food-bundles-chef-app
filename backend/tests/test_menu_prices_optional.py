"""
Test Phase 2: Menu prices are optional.
"""

import uuid
from decimal import Decimal

import pytest
from app.modules.chefs.models import Chef
from app.modules.kitchens.models import Kitchen
from app.modules.menus.models import Menu, MenuItem
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession


@pytest.mark.asyncio
async def test_create_menu_item_without_price(db: AsyncSession, client: AsyncClient):
    """Menu items can be created without a selling_price."""
    # Arrange: create chef and kitchen
    chef = Chef(
        id=uuid.uuid4(),
        phone="+250788123456",
        country="RW",
    )
    db.add(chef)

    kitchen = Kitchen(
        id=uuid.uuid4(),
        chef_id=chef.id,
        name="Test Kitchen",
        currency="RWF",
        timezone="Africa/Kigali",
        country="RW",
    )
    db.add(kitchen)

    menu = Menu(
        id=uuid.uuid4(),
        kitchen_id=kitchen.id,
        name="Lunch Menu",
    )
    db.add(menu)
    await db.commit()

    # Act: create menu item without price
    response = await client.post(
        f"/api/v1/menus/{menu.id}/items",
        json={
            "name": "Rice and Beans",
            "description": "Local staple",
            "category": "main",
            # selling_price omitted
        },
        headers={"X-Chef-ID": str(chef.id), "X-Kitchen-ID": str(kitchen.id)},
    )

    # Assert
    assert response.status_code == 201
    data = response.json()
    assert data["name"] == "Rice and Beans"
    assert data["selling_price"] is None
    assert data["selling_price_money"] is None


@pytest.mark.asyncio
async def test_create_menu_item_with_price(db: AsyncSession, client: AsyncClient):
    """Menu items can still be created with a selling_price (backward compatible)."""
    # Arrange
    chef = Chef(
        id=uuid.uuid4(),
        phone="+250788123457",
        country="RW",
    )
    db.add(chef)

    kitchen = Kitchen(
        id=uuid.uuid4(),
        chef_id=chef.id,
        name="Test Kitchen 2",
        currency="RWF",
        timezone="Africa/Kigali",
        country="RW",
    )
    db.add(kitchen)

    menu = Menu(
        id=uuid.uuid4(),
        kitchen_id=kitchen.id,
        name="Dinner Menu",
    )
    db.add(menu)
    await db.commit()

    # Act
    response = await client.post(
        f"/api/v1/menus/{menu.id}/items",
        json={
            "name": "Grilled Fish",
            "selling_price": "5000",
            "category": "main",
        },
        headers={"X-Chef-ID": str(chef.id), "X-Kitchen-ID": str(kitchen.id)},
    )

    # Assert
    assert response.status_code == 201
    data = response.json()
    assert data["name"] == "Grilled Fish"
    assert Decimal(data["selling_price"]) == Decimal("5000")


@pytest.mark.asyncio
async def test_update_menu_item_clear_price(db: AsyncSession, client: AsyncClient):
    """Menu item price can be set to null via update."""
    # Arrange
    chef = Chef(
        id=uuid.uuid4(),
        phone="+250788123458",
        country="RW",
    )
    db.add(chef)

    kitchen = Kitchen(
        id=uuid.uuid4(),
        chef_id=chef.id,
        name="Test Kitchen 3",
        currency="RWF",
        timezone="Africa/Kigali",
        country="RW",
    )
    db.add(kitchen)

    menu = Menu(
        id=uuid.uuid4(),
        kitchen_id=kitchen.id,
        name="Breakfast Menu",
    )
    db.add(menu)

    menu_item = MenuItem(
        id=uuid.uuid4(),
        menu_id=menu.id,
        kitchen_id=kitchen.id,
        name="Omelette",
        selling_price=Decimal("1500"),
    )
    db.add(menu_item)
    await db.commit()

    # Act: clear the price
    response = await client.patch(
        f"/api/v1/menus/{menu.id}/items/{menu_item.id}",
        json={"selling_price": None},
        headers={"X-Chef-ID": str(chef.id), "X-Kitchen-ID": str(kitchen.id)},
    )

    # Assert
    assert response.status_code == 200
    data = response.json()
    assert data["selling_price"] is None


@pytest.mark.asyncio
async def test_kitchen_features_includes_selling_prices(db: AsyncSession, client: AsyncClient):
    """KitchenFeaturesResponse includes selling_prices flag (default False)."""
    # Arrange
    chef = Chef(
        id=uuid.uuid4(),
        phone="+250788123459",
        country="RW",
    )
    db.add(chef)

    kitchen = Kitchen(
        id=uuid.uuid4(),
        chef_id=chef.id,
        name="Feature Test Kitchen",
        currency="RWF",
        timezone="Africa/Kigali",
        country="RW",
    )
    db.add(kitchen)
    await db.commit()

    # Act
    response = await client.get(
        f"/api/v1/kitchens/{kitchen.id}/features",
        headers={"X-Chef-ID": str(chef.id), "X-Kitchen-ID": str(kitchen.id)},
    )

    # Assert
    assert response.status_code == 200
    data = response.json()
    assert "selling_prices" in data
    assert data["selling_prices"] is False  # default
