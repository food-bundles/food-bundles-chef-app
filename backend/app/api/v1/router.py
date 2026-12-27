from __future__ import annotations

from fastapi import APIRouter

from app.modules.ai.ops_router import router as ai_ops_router
from app.modules.ai.router import router as ai_router
from app.modules.app_config.router import router as app_config_router
from app.modules.authentication.router import router as auth_router
from app.modules.catalog.router import router as catalog_router
from app.modules.commands.router import router as commands_router
from app.modules.dashboard.router import router as home_router
from app.modules.exchange_rates.router import router as exchange_rates_router
from app.modules.ingredients.router import router as ingredients_router
from app.modules.inventory.router import router as inventory_router
from app.modules.kitchens.router import router as kitchens_router
from app.modules.menus.router import router as menus_router
from app.modules.orders.router import router as orders_router
from app.modules.purchasing.router import router as purchasing_router
from app.modules.receiving.router import router as receiving_router
from app.modules.recipes.router import router as recipes_router
from app.modules.sales.router import router as sales_router
from app.modules.synchronization.router import router as sync_router

router = APIRouter(prefix="/v1")
router.include_router(app_config_router)
router.include_router(auth_router)
router.include_router(catalog_router)
router.include_router(kitchens_router)
router.include_router(exchange_rates_router)
router.include_router(ingredients_router)
router.include_router(inventory_router)
router.include_router(menus_router)
router.include_router(recipes_router)
router.include_router(sales_router)
router.include_router(purchasing_router)
router.include_router(orders_router)
router.include_router(receiving_router)
router.include_router(sync_router)
router.include_router(commands_router)
router.include_router(home_router)
router.include_router(ai_router)
router.include_router(ai_ops_router)
