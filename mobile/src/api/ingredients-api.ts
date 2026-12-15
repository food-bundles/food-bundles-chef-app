import { request, type WriteOptions } from './http-client';

// ── DTOs ─────────────────────────────────────────────────────────────────────

export interface IngredientCreateBody {
  name: string;
  unit: string;
  yield_fraction?: string;        // decimal string e.g. "0.85"
  qty_per_portion?: string;
  cost_per_unit?: string | null;
  /** ISO 4217; defaults to the kitchen currency. */
  cost_per_unit_currency?: string | null;
  selling_unit_size?: string;
  days_open_per_week?: number;
  safety_buffer_fraction?: string | null;
  notes?: string | null;
  /** Food Bundles catalogue product: the cost follows its price. */
  catalog_product_id?: string | null;
  /** The chef's own low level for a stock item (round 3); null = from average use. */
  low_stock_level?: string | null;
}

export interface IngredientUpdateBody {
  name?: string | null;
  unit?: string | null;
  yield_fraction?: string | null;
  qty_per_portion?: string | null;
  cost_per_unit?: string | null;
  cost_per_unit_currency?: string | null;
  selling_unit_size?: string | null;
  days_open_per_week?: number | null;
  safety_buffer_fraction?: string | null;
  notes?: string | null;
  /** Send null to clear the chef's own low level. */
  low_stock_level?: string | null;
}

export interface IngredientDto {
  id: string;
  kitchen_id: string;
  name: string;
  unit: string;
  yield_fraction: string;
  qty_per_portion: string;
  cost_per_unit: string | null;
  cost_per_unit_currency: string | null;
  selling_unit_size: string;
  days_open_per_week: number;
  safety_buffer_fraction: string | null;
  is_active: boolean;
  notes: string | null;
  /** Linked Food Bundles catalogue product (null = custom ingredient). Older servers omit it. */
  catalog_product_id?: string | null;
  /** The chef's own low level (round 3). Older servers omit it. */
  low_stock_level?: string | null;
  created_at: string;
  updated_at: string;
}

// ── API calls ─────────────────────────────────────────────────────────────────

export function listIngredients(kitchenId: string): Promise<IngredientDto[]> {
  return request<IngredientDto[]>(`/kitchens/${kitchenId}/ingredients`);
}

export function getIngredient(kitchenId: string, ingredientId: string): Promise<IngredientDto> {
  return request<IngredientDto>(`/kitchens/${kitchenId}/ingredients/${ingredientId}`);
}

export function createIngredient(
  kitchenId: string,
  body: IngredientCreateBody,
  opts: WriteOptions = {}
): Promise<IngredientDto> {
  return request<IngredientDto>(`/kitchens/${kitchenId}/ingredients`, {
    method: 'POST',
    body,
    idempotencyKey: opts.idempotencyKey,
  });
}

export function updateIngredient(
  kitchenId: string,
  ingredientId: string,
  body: IngredientUpdateBody
): Promise<IngredientDto> {
  return request<IngredientDto>(`/kitchens/${kitchenId}/ingredients/${ingredientId}`, {
    method: 'PATCH',
    body,
  });
}

export function deleteIngredient(kitchenId: string, ingredientId: string): Promise<void> {
  return request<void>(`/kitchens/${kitchenId}/ingredients/${ingredientId}`, {
    method: 'DELETE',
  });
}
