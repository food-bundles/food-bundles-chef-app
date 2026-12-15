/**
 * Today's stock (spec screen 10; docs/domain-rules.md). The server computes the table; these
 * pure helpers preview a count and pick the LEFT colour.
 *
 * stockLeft = start + in − used + counted (counted = the count's difference).
 * Amber when left < lowFactor × one service's average use; red below veryLowFactor × it.
 */

export type StockLevel = 'ok' | 'low' | 'very_low';

/** Start + In − Used + Counted. */
export function stockLeft(start: number, received: number, used: number, counted = 0): number {
  return Math.round((start + received - used + counted) * 1000) / 1000;
}

/** The LEFT colour: very low (red), low (amber) or ok. No history → ok. */
export function stockLevel(left: number, avgServiceUse: number | null, lowFactor = 1, veryLowFactor = 0.5): StockLevel {
  if (avgServiceUse === null || !(avgServiceUse > 0)) return 'ok';
  if (left < avgServiceUse * veryLowFactor) return 'very_low';
  if (left < avgServiceUse * lowFactor) return 'low';
  return 'ok';
}

/** The adjustment a count saves: counted − left (negative = less than expected). */
export function countDifference(left: number, counted: number): number {
  return Math.round((counted - left) * 1000) / 1000;
}

/**
 * A quantity typed by the chef ("2", "2.5", "2,5"), or null when blank, negative or not a number.
 * At most 3 decimals are kept, which matches the server's precision for stock.
 */
export function parseStockQuantity(raw: string): number | null {
  const value = raw.trim().replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(value)) return null;
  const n = Number(value);
  return Number.isFinite(n) ? Math.round(n * 1000) / 1000 : null;
}

/** What the chef types to add a stock item that no dish or recipe uses yet (round 3, R3). */
export interface StockItemDraft {
  name: string;
  unit: string;
  quantity: string;
  lowLevel: string;
}

/** A checked stock item: the name and unit, the opening quantity and an optional low level. */
export interface StockItemInput {
  name: string;
  unit: string;
  quantity: number;
  lowLevel: number | null;
}

/**
 * Checks the add-stock-item form. Null when the name or unit is blank, the quantity is not a
 * number of 0 or more, or a low level is typed but is not a number above 0.
 */
export function stockItemInput(draft: StockItemDraft): StockItemInput | null {
  const name = draft.name.trim();
  const unit = draft.unit.trim();
  const quantity = parseStockQuantity(draft.quantity);
  if (!name || !unit || quantity === null) return null;
  if (draft.lowLevel.trim() === '') return { name, unit, quantity, lowLevel: null };
  const lowLevel = parseStockQuantity(draft.lowLevel);
  if (lowLevel === null || lowLevel <= 0) return null;
  return { name, unit, quantity, lowLevel };
}
