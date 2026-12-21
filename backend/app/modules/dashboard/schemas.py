"""Home history (round 3, R6): what happened on the last days, for the Home screen."""

from __future__ import annotations

from datetime import date, datetime

from pydantic import BaseModel


class HomeDay(BaseModel):
    """One kitchen day that has data (days with nothing are left out)."""

    day: date
    commands_total: int = 0
    commands_served: int = 0
    commands_cancelled: int = 0
    commands_declined: int = 0
    lines_received: int = 0
    stock_counts: int = 0


class HomeHistoryResponse(BaseModel):
    """The kitchen's today, its last stock count and its days with data, newest first."""

    today: date
    last_count_at: datetime | None
    days: list[HomeDay]
