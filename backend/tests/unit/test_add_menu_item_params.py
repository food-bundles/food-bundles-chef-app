"""The assistant may add a dish without a selling price (prices are optional)."""

from decimal import Decimal

from app.modules.ai.schemas.agent import AddMenuItemParams


def test_add_menu_item_without_a_price_is_valid() -> None:
    params = AddMenuItemParams(name="Isombe", category="main")
    assert params.selling_price is None
    assert params.selling_price_text is None


def test_add_menu_item_with_a_price_still_works() -> None:
    params = AddMenuItemParams(name="Chapati", selling_price=Decimal("500"))
    assert params.selling_price == Decimal("500")
