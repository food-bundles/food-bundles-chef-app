/**
 * Saving tomorrow's requisition (spec 12: "whatever the route, save the requisition so
 * tomorrow's Receive is pre-filled"). Device test (session 7): a shared requisition was not
 * saved anywhere, so the chef could not see or track it.
 *
 * Pure rules: what is saved for a draft, and whether a share or an order can reuse the
 * requisition already saved for it.
 */

/** How the requisition is bought (backend `route`). */
export type RequisitionRoute = 'pay' | 'restaurant' | 'whatsapp';

/** The requisition saved on the chef backend for the current draft. */
export interface SavedRequisition {
  orderId: string;
  /** `draftSignature` of the lines when it was saved. */
  signature: string;
  route: RequisitionRoute;
}

export interface SaveLine {
  key: string;
  name: string;
  unit: string;
  qty: number;
  pricePerUnit: number | null;
  currency: string | null;
  ingredientId: string | null;
  catalogProductId: string | null;
  note?: string | null;
}

/**
 * A fingerprint of what is ordered (item and quantity, order ignored). Two drafts with the same
 * signature would save the same requisition.
 */
export function draftSignature(lines: readonly Pick<SaveLine, 'key' | 'qty' | 'note'>[]): string {
  return lines
    .filter((l) => l.qty > 0)
    .map((l) => `${l.key}=${Math.round(l.qty * 1000) / 1000}${l.note ? `:${l.note}` : ''}`)
    .sort()
    .join('|');
}

export type SaveAction =
  /** Already saved with the same items and route: nothing to do. */
  | { kind: 'reuse'; orderId: string }
  /** Save a new one; the old one (items or route changed) is cancelled first when set. */
  | { kind: 'create'; replaceOrderId: string | null };

/** What to do when the chef shares or orders the draft. */
export function saveAction(
  saved: SavedRequisition | null,
  signature: string,
  route: RequisitionRoute,
): SaveAction {
  if (saved && saved.signature === signature && saved.route === route) {
    return { kind: 'reuse', orderId: saved.orderId };
  }
  return { kind: 'create', replaceOrderId: saved?.orderId ?? null };
}

/** Backend order lines for the draft (lines with a quantity only). */
export function orderLinesFromDraft(lines: readonly SaveLine[], fallbackCurrency: string) {
  return lines
    .filter((l) => l.qty > 0)
    .map((l) => ({
      catalog_product_id: l.catalogProductId ?? `custom:${l.ingredientId ?? l.key}`,
      product_name: l.note ? `${l.name} (${l.note})` : l.name,
      unit: l.unit,
      quantity_ordered: String(l.qty),
      // No price yet is sent as 0 and shown as "price at confirmation", never as 0.
      unit_price: String(l.pricePerUnit ?? 0),
      unit_price_currency: l.currency ?? fallbackCurrency,
      ingredient_id: l.ingredientId,
    }));
}
