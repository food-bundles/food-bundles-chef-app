/**
 * Commands (Food Bundles UX spec, screens 05–08; docs/domain-rules.md). Pure rules; the
 * server stays authoritative (it re-checks transitions and stock).
 */

export type CommandType = 'dine_in' | 'to_go';
export type CommandStatus = 'new' | 'cooking' | 'served' | 'handed' | 'declined' | 'cancelled';
export type StaffRole = 'chef' | 'waiter' | 'cashier';

const ALLOWED: Partial<Record<CommandStatus, CommandStatus[]>> = {
  new: ['cooking', 'declined'],
  cooking: ['served', 'handed', 'cancelled'],
};

/** New → Cooking → Served (Dine-in) / Handed (To go); New → Declined; Cooking → Cancelled. */
export function canTransition(current: CommandStatus, target: CommandStatus, type: CommandType): boolean {
  if (!(ALLOWED[current] ?? []).includes(target)) return false;
  if (target === 'served' && type !== 'dine_in') return false;
  if (target === 'handed' && type !== 'to_go') return false;
  return true;
}

/** The status when the food leaves the kitchen. */
export function doneStatus(type: CommandType): CommandStatus {
  return type === 'to_go' ? 'handed' : 'served';
}

/** Chef-recorded → Cooking; recorded by a role in `newRoles` (waiter, cashier) → New. */
export function initialStatus(role: StaffRole, newRoles: readonly StaffRole[] = ['waiter', 'cashier']): CommandStatus {
  return newRoles.includes(role) ? 'new' : 'cooking';
}

/** "#050": three digits, running count since opening. */
export function formatCommandNo(n: number): string {
  return `#${String(Math.max(0, Math.trunc(n))).padStart(3, '0')}`;
}

/** English ordinal (1st, 2nd, 3rd, 11th, 50th). */
export function ordinalEn(n: number): string {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}

export interface PickedDish {
  /** Null for an "Other item" line (round 3). */
  menuItemId: string | null;
  name: string;
  qty: number;
  /** Null when the dish has no selling price (prices are optional). */
  price: number | null;
}

/**
 * Save button summary parts: "3 × Chicken Legs" (or "4 dishes") and the total.
 * The total is null when any picked dish has no price, so it is never a wrong sum.
 */
export function commandSummary(picked: readonly PickedDish[]): {
  label: string;
  portions: number;
  total: number | null;
} {
  const lines = picked.filter((p) => p.qty > 0);
  const portions = lines.reduce((s, p) => s + p.qty, 0);
  const total = lines.some((p) => p.price === null)
    ? null
    : lines.reduce((s, p) => s + p.qty * (p.price ?? 0), 0);
  const label = lines.length === 1 && lines[0] ? `${lines[0].qty} × ${lines[0].name}` : '';
  return { label, portions, total };
}

/**
 * The + button stops at "can make" (null = no recipe, no limit). Out of stock → 0, disabled.
 */
export function clampQty(next: number, canMake: number | null): number {
  const n = Math.max(0, Math.trunc(next));
  return canMake === null ? n : Math.min(n, Math.max(0, canMake));
}

/**
 * "Can make" for one dish while others in the same command use shared ingredients is checked by
 * the server on save; on the tiles we show the server's per-dish figure.
 */
export function isOutOfStock(canMake: number | null): boolean {
  return canMake !== null && canMake <= 0;
}

/** The day total after saving: "15 ordered (was 12)" and "can make 3 more". */
export function dayTotalsAfter(orderedBefore: number, added: number, canMakeBefore: number | null): {
  ordered: number;
  was: number;
  canMakeMore: number | null;
} {
  return {
    ordered: orderedBefore + added,
    was: orderedBefore,
    canMakeMore: canMakeBefore === null ? null : Math.max(0, canMakeBefore - added),
  };
}

/** An "Other item" line typed by the chef (round 3, R3): no menu needed. */
export interface OtherItemDraft {
  /** Local key for the list (never sent). */
  key: string;
  name: string;
  qty: number;
  /** As typed; empty = no price. */
  price: string;
}

/** What the server receives for an "Other item" line. */
export interface OtherItemLine {
  name: string;
  qty: number;
  unit_price: string | null;
}

/**
 * A typed price as a decimal string ("1500", "2.5" or "2,50" → "2.50"), or null when it is
 * empty or not a valid amount (at most 2 decimals, never negative).
 */
export function parseOtherItemPrice(raw: string): string | null {
  const value = raw.trim().replace(/\s/g, '');
  const match = /^(\d{1,12})(?:[.,](\d{1,2}))?$/.exec(value);
  const whole = match?.[1];
  if (whole === undefined) return null;
  const decimals = match?.[2];
  return decimals === undefined ? whole : `${whole}.${decimals.padEnd(2, '0')}`;
}

/**
 * "Other item" lines ready to send: blank names are dropped, names are trimmed, quantities are
 * whole numbers of at least 1, and a price is kept only when it is a valid amount.
 */
export function otherItemLines(
  items: readonly OtherItemDraft[],
  includePrices = true,
): OtherItemLine[] {
  return items
    .map((i) => ({ name: i.name.trim(), qty: Math.trunc(i.qty), price: i.price }))
    .filter((i) => i.name.length > 0 && i.qty >= 1)
    .map((i) => ({
      name: i.name,
      qty: i.qty,
      // Selling prices off: the price field is hidden, so a price typed earlier is never sent.
      unit_price: includePrices ? parseOtherItemPrice(i.price) : null,
    }));
}

/** "Other item" lines as summary entries (price as a number, or null). */
export function otherItemsAsPicked(lines: readonly OtherItemLine[]): PickedDish[] {
  return lines.map((l) => ({
    menuItemId: null,
    name: l.name,
    qty: l.qty,
    price: l.unit_price === null ? null : Number(l.unit_price),
  }));
}
