/**
 * Food Bundles vs market price, per unit (feedback round 2, Phase 4). The chef may type a
 * market price; it is never required. Prices are compared in the same currency and unit.
 */

export type CheaperSource = 'fb' | 'market' | 'same';

export interface MarketComparison {
  cheaper: CheaperSource;
  /** Absolute price difference per unit, rounded to 2 decimals (0 when the same). */
  difference: number;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Which source is cheaper per unit. Null when either price is missing, not a number or
 * not positive (nothing to compare). Prices equal to the cent count as the same, and the
 * screen then keeps Food Bundles as the default.
 */
export function compareMarketPrice(
  fbPricePerUnit: number | null | undefined,
  marketPricePerUnit: number | null | undefined,
): MarketComparison | null {
  if (fbPricePerUnit == null || marketPricePerUnit == null) return null;
  if (!Number.isFinite(fbPricePerUnit) || !Number.isFinite(marketPricePerUnit)) return null;
  if (fbPricePerUnit <= 0 || marketPricePerUnit <= 0) return null;
  const difference = round2(Math.abs(fbPricePerUnit - marketPricePerUnit));
  if (difference === 0) return { cheaper: 'same', difference: 0 };
  return { cheaper: fbPricePerUnit < marketPricePerUnit ? 'fb' : 'market', difference };
}

/**
 * Parse a typed price ("1,500", "1500.5", "1 500"). Empty → null (no price); anything
 * that is not a positive number → NaN so the field can show it is invalid.
 */
export function parseMarketPrice(text: string): number | null {
  const cleaned = text
    .replace(/[\s ]/g, '')
    .replace(/,(?=\d{3}(\D|$))/g, '')
    .replace(',', '.');
  if (cleaned === '') return null;
  const n = Number(cleaned);
  return Number.isFinite(n) && n > 0 ? n : Number.NaN;
}
