from __future__ import annotations

import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

Role = Literal["chef", "waiter", "cashier"]
CommandType = Literal["dine_in", "to_go"]
CommandStatus = Literal["new", "cooking", "served", "handed", "declined", "cancelled"]


class StaffCreateRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    role: Role


class StaffUpdateRequest(BaseModel):
    name: str | None = Field(None, min_length=1, max_length=100)
    role: Role | None = None
    is_active: bool | None = None


class StaffResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    kitchen_id: uuid.UUID
    name: str
    role: Role
    is_active: bool


class CommandLineRequest(BaseModel):
    """A dish from the menu (menu_item_id), an item from stock (ingredient_id), or an "Other
    item" typed by the chef (name).

    Round 3 (R3): a command can be recorded with no menu. A name-only line may carry its own
    price (optional); a dish line always takes the menu's price. Device bug B3: a stock line
    takes its name from the stock item, counts whole units of it and may carry its own price
    (optional); accepting the command takes those units out of stock.
    """

    menu_item_id: uuid.UUID | None = None
    ingredient_id: uuid.UUID | None = None
    name: str | None = Field(None, max_length=200)
    unit_price: Decimal | None = Field(None, ge=0, max_digits=14, decimal_places=2)
    qty: int = Field(..., ge=1, le=500)

    @model_validator(mode="after")
    def _dish_stock_or_name(self) -> CommandLineRequest:
        name = (self.name or "").strip()
        if self.menu_item_id is not None and self.ingredient_id is not None:
            raise ValueError("A line is a dish or a stock item, not both.")
        if self.menu_item_id is None and self.ingredient_id is None and not name:
            raise ValueError("A line needs a dish from the menu, a stock item or an item name.")
        if self.menu_item_id is not None and (name or self.unit_price is not None):
            raise ValueError("A dish line takes its name and price from the menu.")
        if self.ingredient_id is not None and name:
            raise ValueError("A stock line takes its name from the stock item.")
        self.name = name or None
        return self


class CommandCreateRequest(BaseModel):
    # Client-generated id (offline): sending the same command twice returns the first one.
    id: uuid.UUID | None = None
    type: CommandType
    table_no: str | None = Field(None, max_length=10)
    # A kitchen staff member, or none = the chef (the logged-in account).
    staff_id: uuid.UUID | None = None
    lines: list[CommandLineRequest] = Field(..., min_length=1, max_length=50)


class CommandUpdateRequest(BaseModel):
    """Correct an open command. Omitted fields stay as they are."""

    type: CommandType | None = None
    # Sent as null: no table.
    table_no: str | None = Field(None, max_length=10)
    number: int | None = Field(None, ge=1, le=9999)
    # Quantity per line id; 0 removes the line. Lines left out stay as they are.
    lines: dict[uuid.UUID, int] | None = None

    @field_validator("lines")
    @classmethod
    def _quantities(cls, value: dict[uuid.UUID, int] | None) -> dict[uuid.UUID, int] | None:
        if value is not None and any(qty < 0 or qty > 500 for qty in value.values()):
            raise ValueError("A quantity must be between 0 and 500.")
        return value


class AcceptRequest(BaseModel):
    # "Accept X of Y": portions to accept per line id; omitted = the whole command.
    portions: dict[uuid.UUID, int] | None = None


class DeclineRequest(BaseModel):
    add_to_requisition: bool = True


class CommandLineResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    menu_item_id: uuid.UUID | None
    # Set for a "From stock" line (device bug B3); null for dish and "Other item" lines.
    ingredient_id: uuid.UUID | None = None
    dish_name: str
    qty: int
    accepted_qty: int | None
    unit_price: Decimal | None
    unit_price_currency: str


class MissingResponse(BaseModel):
    ingredient_id: uuid.UUID
    name: str
    unit: str
    need: Decimal
    have: Decimal
    short: Decimal


class StockCheckResponse(BaseModel):
    enough: bool
    missing: list[MissingResponse]
    max_portions: int
    total_portions: int
    # The restaurant's message if declined: "Declined - not enough Chicken (short 0.3 kg)."
    decline_message: str | None = None


class CommandResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    kitchen_id: uuid.UUID
    service_date: date
    number: int
    type: CommandType
    table_no: str | None
    source: str
    recorded_by_name: str
    recorded_by_role: Role
    status: CommandStatus
    decline_message: str | None
    created_at: datetime
    lines: list[CommandLineResponse]
    # Only for New commands: can the stock cover it?
    stock_check: StockCheckResponse | None = None


class DishToday(BaseModel):
    menu_item_id: uuid.UUID
    name: str
    category: str | None
    selling_price: Decimal | None
    currency: str | None
    is_active: bool
    # Portions in today's commands, cancelled and declined excluded (ORDERED_TODAY_EXCLUDES).
    ordered_today: int
    # Portions the stock can still make; null when the dish has no recipe.
    can_make: int | None


class CommandCounts(BaseModel):
    new: int = 0
    cooking: int = 0
    served: int = 0
    cancelled: int = 0
    declined: int = 0


class CommandsTodayResponse(BaseModel):
    service_date: date
    opening_time: str
    next_number: int
    counts: CommandCounts
    commands: list[CommandResponse]
    dishes: list[DishToday]
