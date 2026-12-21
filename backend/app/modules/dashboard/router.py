"""Home history (round 3, R6): GET /kitchens/{kitchen_id}/home/history."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.modules.authentication.dependencies import get_current_chef
from app.modules.chefs.models import Chef
from app.modules.dashboard.schemas import HomeHistoryResponse
from app.modules.dashboard.service import HomeHistoryService
from app.modules.kitchens.service import KitchenService

router = APIRouter(prefix="/kitchens/{kitchen_id}/home", tags=["home"])


@router.get("/history", response_model=HomeHistoryResponse)
async def home_history(
    kitchen_id: uuid.UUID,
    days: int = Query(default=7, ge=1, le=31),
    current_chef: Chef = Depends(get_current_chef),
    db: AsyncSession = Depends(get_db),
) -> HomeHistoryResponse:
    """Commands, received lines and stock counts per day for the last `days` days (today
    included), the last stock count time, and the kitchen's today. Only the chef's own kitchen."""
    kitchen = await KitchenService(db).get_kitchen(current_chef, kitchen_id)
    return await HomeHistoryService(db).history(kitchen, days)
