/**
 * "From stock" lines in a new command (device bug B3, optional part): an item sold as it is
 * from today's stock, such as a soda or a bottle of water. The line names the stock item and a
 * whole quantity in that item's unit; accepting the command takes it out of stock, like a dish.
 */
import { parseOtherItemPrice, type PickedDish } from './commands';

/** The server's limit for one line (same as a dish line). */
export const MAX_LINE_QTY = 500;

/** A "From stock" line being prepared in New command. */
export interface StockLineDraft {
  ingredientId: string;
  name: string;
  unit: string;
  qty: number;
  /** As typed; empty = no price. The field shows only with Selling prices on. */
  price: string;
}

/** What the server receives for a "From stock" line. */
export interface StockItemLine {
  ingredient_id: string;
  qty: number;
  unit_price: string | null;
}

/** A stock item the chef can pick: its id, name, unit and what is left today. */
export interface StockPickable {
  ingredientId: string;
  name: string;
  unit: string;
  /** Today's "Left" as the server sends it (a decimal string). */
  left: string;
}

/**
 * The most one line can take: whole units of what is left today, at most {@link MAX_LINE_QTY}.
 * Nothing left (or an unreadable figure) → 0, so the item is shown as out of stock.
 */
export function stockLineMax(left: string): number {
  const value = Number(left);
  if (!Number.isFinite(value) || value < 1) return 0;
  return Math.min(MAX_LINE_QTY, Math.floor(value));
}

/**
 * Pick an item: a new line with 1, or one more on its line when it is already picked. Never
 * above what is left; an item with nothing left is not added.
 */
export function addStockLine(
  lines: readonly StockLineDraft[],
  item: StockPickable,
): StockLineDraft[] {
  const max = stockLineMax(item.left);
  if (max < 1) return [...lines];
  const existing = lines.find((l) => l.ingredientId === item.ingredientId);
  if (existing) {
    return lines.map((l) =>
      l.ingredientId === item.ingredientId ? { ...l, qty: Math.min(max, l.qty + 1) } : l,
    );
  }
  return [
    ...lines,
    { ingredientId: item.ingredientId, name: item.name, unit: item.unit, qty: 1, price: '' },
  ];
}

/** Set a line's quantity: whole units between 1 and `max`. */
export function setStockLineQty(
  lines: readonly StockLineDraft[],
  ingredientId: string,
  qty: number,
  max: number,
): StockLineDraft[] {
  const upper = Math.max(1, Math.min(MAX_LINE_QTY, Math.trunc(max)));
  const next = Math.min(upper, Math.max(1, Math.trunc(qty)));
  return lines.map((l) => (l.ingredientId === ingredientId ? { ...l, qty: next } : l));
}

/**
 * Lines ready to send: whole quantities of at least 1, and a price only when Selling prices
 * are on and the typed amount is valid (the server takes no price otherwise).
 */
export function stockItemLines(
  lines: readonly StockLineDraft[],
  includePrices = true,
): StockItemLine[] {
  return lines
    .map((l) => ({
      ingredient_id: l.ingredientId,
      qty: Math.trunc(l.qty),
      unit_price: includePrices ? parseOtherItemPrice(l.price) : null,
    }))
    .filter((l) => l.qty >= 1);
}

/** "From stock" lines as summary entries for the Save button (price as a number, or null). */
export function stockItemsAsPicked(
  lines: readonly StockLineDraft[],
  includePrices = true,
): PickedDish[] {
  return lines
    .filter((l) => Math.trunc(l.qty) >= 1)
    .map((l) => {
      const price = includePrices ? parseOtherItemPrice(l.price) : null;
      return {
        menuItemId: null,
        name: l.name,
        qty: Math.trunc(l.qty),
        price: price === null ? null : Number(price),
      };
    });
}
