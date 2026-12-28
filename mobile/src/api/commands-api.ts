import { request } from './http-client';
import type { CommandStatus, CommandType, StaffRole } from '@/domain/rules/commands';

// ── DTOs (mirror backend app/modules/commands/schemas.py) ───────────────────

export interface StaffDto {
  id: string;
  kitchen_id: string;
  name: string;
  role: StaffRole;
  is_active: boolean;
}

export interface CommandLineDto {
  id: string;
  /** Null for an "Other item" line recorded without a menu (round 3) and for a stock line. */
  menu_item_id: string | null;
  /** The stock item of a "From stock" line (device bug B3); older servers omit it. */
  ingredient_id?: string | null;
  dish_name: string;
  qty: number;
  accepted_qty: number | null;
  /** The dish's selling price when the command was taken; null when it had none. */
  unit_price: string | null;
  unit_price_currency: string;
}

export interface MissingDto {
  ingredient_id: string;
  name: string;
  unit: string;
  need: string;
  have: string;
  short: string;
}

export interface StockCheckDto {
  enough: boolean;
  missing: MissingDto[];
  max_portions: number;
  total_portions: number;
  decline_message: string | null;
}

export interface CommandDto {
  id: string;
  kitchen_id: string;
  service_date: string;
  number: number;
  type: CommandType;
  table_no: string | null;
  source: string;
  recorded_by_name: string;
  recorded_by_role: StaffRole;
  status: CommandStatus;
  decline_message: string | null;
  created_at: string;
  lines: CommandLineDto[];
  stock_check: StockCheckDto | null;
}

export interface DishTodayDto {
  menu_item_id: string;
  name: string;
  category: string | null;
  /** Null when the dish has no selling price (prices are optional). */
  selling_price: string | null;
  currency: string | null;
  is_active: boolean;
  ordered_today: number;
  can_make: number | null;
}

export interface CommandCountsDto {
  new: number;
  cooking: number;
  served: number;
  cancelled: number;
  declined: number;
}

export interface CommandsTodayDto {
  service_date: string;
  opening_time: string;
  next_number: number;
  counts: CommandCountsDto;
  commands: CommandDto[];
  dishes: DishTodayDto[];
}

export interface CommandCreateBody {
  /** Client-generated id: the same command sent twice (offline retry) is one command. */
  id: string;
  type: CommandType;
  table_no?: string | null;
  /** A staff member; omitted = the chef. */
  staff_id?: string | null;
  /**
   * A dish from the menu, an item from stock (whole units, optional price; device bug B3), or an
   * "Other item" (name, quantity, optional price; round 3).
   */
  lines: (
    | { menu_item_id: string; qty: number }
    | { ingredient_id: string; qty: number; unit_price: string | null }
    | { name: string; qty: number; unit_price: string | null }
  )[];
}

/** Corrections to an open command; omitted fields stay as they are. */
export interface CommandUpdateBody {
  number?: number;
  type?: CommandType;
  table_no?: string | null;
  /** Quantity per line id; 0 removes the line. */
  lines?: Record<string, number>;
}

export type CommandAction =
  | { action: 'accept'; portions?: Record<string, number> }
  | { action: 'decline'; add_to_requisition: boolean }
  | { action: 'serve' }
  | { action: 'cancel' };

// ── API calls ────────────────────────────────────────────────────────────────

export function getCommandsToday(kitchenId: string): Promise<CommandsTodayDto> {
  return request<CommandsTodayDto>(`/kitchens/${kitchenId}/commands/today`);
}

/** Correct a New or Cooking command. 409: the number is used today, or it is finished. */
export function updateCommand(
  kitchenId: string,
  commandId: string,
  body: CommandUpdateBody,
): Promise<CommandDto> {
  return request<CommandDto>(`/kitchens/${kitchenId}/commands/${commandId}`, {
    method: 'PATCH',
    body,
  });
}

export function listStaff(kitchenId: string): Promise<StaffDto[]> {
  return request<StaffDto[]>(`/kitchens/${kitchenId}/staff`);
}

export function createStaff(kitchenId: string, body: { name: string; role: StaffRole }): Promise<StaffDto> {
  return request<StaffDto>(`/kitchens/${kitchenId}/staff`, { method: 'POST', body });
}

export function updateStaff(
  kitchenId: string,
  staffId: string,
  body: { name?: string; role?: StaffRole; is_active?: boolean },
): Promise<StaffDto> {
  return request<StaffDto>(`/kitchens/${kitchenId}/staff/${staffId}`, { method: 'PATCH', body });
}
