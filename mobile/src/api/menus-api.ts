import type { MoneyDto, RateDto } from './money-dto';
import { request, type WriteOptions } from './http-client';

// ── DTOs ─────────────────────────────────────────────────────────────────────

export interface MenuCreateBody {
  name: string;
  description?: string | null;
}

export interface MenuUpdateBody {
  name?: string | null;
  description?: string | null;
  is_active?: boolean | null;
}

export interface MenuDto {
  id: string;
  kitchen_id: string;
  name: string;
  description: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

/** Menu section; mirrors backend `MenuItemCategory`. */
export type MenuItemCategory = 'main' | 'side' | 'drink' | 'dessert';
export const MENU_ITEM_CATEGORIES: readonly MenuItemCategory[] = [
  'main',
  'side',
  'drink',
  'dessert',
];

export interface MenuItemCreateBody {
  name: string;
  description?: string | null;
  selling_price?: string | null; // decimal string (optional when selling_prices feature is OFF)
  /** ISO 4217; defaults to the kitchen currency. */
  selling_price_currency?: string;
  category?: MenuItemCategory | null;
}

export interface MenuItemUpdateBody {
  name?: string | null;
  description?: string | null;
  selling_price?: string | null;
  /** ISO 4217; defaults to the kitchen currency. */
  selling_price_currency?: string | null;
  is_active?: boolean | null;
  category?: MenuItemCategory | null;
}

export interface MenuItemDto {
  id: string;
  menu_id: string;
  kitchen_id: string;
  name: string;
  description: string | null;
  /** Null for items created before categories existed. */
  category?: MenuItemCategory | null;
  /** Deprecated (one release): use selling_price_money. Optional when selling_prices feature is OFF. */
  selling_price: string | null;
  selling_price_currency: string | null;
  selling_price_money: MoneyDto | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface RecipeLineCreateBody {
  ingredient_id: string;
  qty_per_portion: string;
  yield_fraction_override?: string | null;
  unit: string;
  notes?: string | null;
}

export interface RecipeLineUpdateBody {
  qty_per_portion?: string | null;
  yield_fraction_override?: string | null;
  unit?: string | null;
  notes?: string | null;
}

export interface RecipeLineDto {
  id: string;
  menu_item_id: string;
  kitchen_id: string;
  ingredient_id: string;
  qty_per_portion: string;
  yield_fraction_override: string | null;
  unit: string;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

/** Mirrors backend `RecipeLineCostDetail`. Decimals arrive as strings. */
export interface RecipeCostLine {
  ingredient_id: string;
  ingredient_name: string;
  qty_per_portion: string;
  yield_fraction: string;
  /** As entered, in `cost_per_unit_currency` (may differ from the kitchen's). */
  cost_per_unit: string | null;
  cost_per_unit_currency?: string | null;
  /** In the kitchen's currency, converted at `rate` when the currencies differ. */
  cost_per_unit_converted?: string | null;
  rate?: RateDto | null;
  /** The cost is in another currency and no recent rate exists: no number is guessed. */
  rate_unavailable?: boolean;
  /** Null when the ingredient has no cost, no rate, or its unit cannot be converted. */
  line_cost: string | null;
}

/** Mirrors backend `RecipeCostResponse`. `total_cost` only sums lines that have a cost. */
export interface RecipeCostDto {
  menu_item_id: string;
  total_cost: string;
  /** The kitchen's currency. */
  currency?: string | null;
  /** False when a cost in another currency had no rate (the total is partial). */
  complete?: boolean;
  lines: RecipeCostLine[];
}

// ── API calls ─────────────────────────────────────────────────────────────────

// Menus
export function listMenus(kitchenId: string): Promise<MenuDto[]> {
  return request<MenuDto[]>(`/kitchens/${kitchenId}/menus`);
}

export function createMenu(kitchenId: string, body: MenuCreateBody): Promise<MenuDto> {
  return request<MenuDto>(`/kitchens/${kitchenId}/menus`, { method: 'POST', body });
}

export function updateMenu(
  kitchenId: string,
  menuId: string,
  body: MenuUpdateBody,
): Promise<MenuDto> {
  return request<MenuDto>(`/kitchens/${kitchenId}/menus/${menuId}`, { method: 'PATCH', body });
}

// Menu items
export function listMenuItems(kitchenId: string, menuId: string): Promise<MenuItemDto[]> {
  return request<MenuItemDto[]>(`/kitchens/${kitchenId}/menus/${menuId}/items`);
}

export function createMenuItem(
  kitchenId: string,
  menuId: string,
  body: MenuItemCreateBody,
  opts: WriteOptions = {},
): Promise<MenuItemDto> {
  return request<MenuItemDto>(`/kitchens/${kitchenId}/menus/${menuId}/items`, {
    method: 'POST',
    body,
    idempotencyKey: opts.idempotencyKey,
  });
}

export function updateMenuItem(
  kitchenId: string,
  menuId: string,
  itemId: string,
  body: MenuItemUpdateBody,
): Promise<MenuItemDto> {
  return request<MenuItemDto>(`/kitchens/${kitchenId}/menus/${menuId}/items/${itemId}`, {
    method: 'PATCH',
    body,
  });
}

// Recipe lines
export function listRecipeLines(kitchenId: string, menuItemId: string): Promise<RecipeLineDto[]> {
  return request<RecipeLineDto[]>(`/kitchens/${kitchenId}/menu-items/${menuItemId}/recipe`);
}

export function addRecipeLine(
  kitchenId: string,
  menuItemId: string,
  body: RecipeLineCreateBody,
  opts: WriteOptions = {},
): Promise<RecipeLineDto> {
  return request<RecipeLineDto>(`/kitchens/${kitchenId}/menu-items/${menuItemId}/recipe`, {
    method: 'POST',
    body,
    idempotencyKey: opts.idempotencyKey,
  });
}

export function updateRecipeLine(
  kitchenId: string,
  menuItemId: string,
  lineId: string,
  body: RecipeLineUpdateBody,
): Promise<RecipeLineDto> {
  return request<RecipeLineDto>(
    `/kitchens/${kitchenId}/menu-items/${menuItemId}/recipe/${lineId}`,
    { method: 'PATCH', body },
  );
}

export function deleteRecipeLine(
  kitchenId: string,
  menuItemId: string,
  lineId: string,
): Promise<void> {
  return request<void>(`/kitchens/${kitchenId}/menu-items/${menuItemId}/recipe/${lineId}`, {
    method: 'DELETE',
  });
}

export function deleteMenuItem(kitchenId: string, menuId: string, itemId: string): Promise<void> {
  return request<void>(`/kitchens/${kitchenId}/menus/${menuId}/items/${itemId}`, {
    method: 'DELETE',
  });
}

export function getRecipeCost(kitchenId: string, menuItemId: string): Promise<RecipeCostDto> {
  return request<RecipeCostDto>(`/kitchens/${kitchenId}/menu-items/${menuItemId}/recipe/cost`);
}
