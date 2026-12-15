/**
 * Food Bundles prices and cart rules (feedback round 3, R4). Pure functions.
 *
 * Price for the account (food-bundles-backend cart.service.ts:116-130): the restaurant's
 * customer-type price wins; a restaurant without a customer type pays the price of the type
 * named like its role (RESTAURANT / HOTEL); otherwise the product's unit price; then the
 * product's discount (`bonus`, percent). The cart line price from Food Bundles is the one
 * that counts; the product price is a preview.
 *
 * Shared cart: a restaurant has ONE active cart, shared with its affiliates, and a cart line
 * does not say who added it. The app keeps a record of the lines IT put in the cart; every
 * other line, or one whose quantity changed since, is foreign and is never changed.
 */

export interface FbPricedProduct {
  unitPrice: number;
  bonus?: number | null;
  customerTypePrices?: readonly { price: number; customerType: { id: string; name: string } }[];
}

export interface FbPriceAccount {
  /** string: the account's type; null: none (the role's type applies); undefined: unknown. */
  customerTypeId: string | null | undefined;
  /** RESTAURANT or HOTEL for a restaurant account. */
  role: string;
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const round3 = (n: number) => Math.round(n * 1000) / 1000;

/**
 * The price per unit this account pays, or null when it cannot be known before the cart
 * (an affiliate whose restaurant's customer type is not visible, on a product that has
 * customer-type prices). Null is shown as "price at confirmation", never as 0.
 */
export function fbAccountPrice(product: FbPricedProduct, account: FbPriceAccount): number | null {
  const typed = product.customerTypePrices ?? [];
  let base = product.unitPrice;
  if (account.customerTypeId === undefined) {
    if (typed.length > 0) return null;
  } else {
    const wanted = account.customerTypeId;
    const match =
      wanted === null
        ? typed.find((p) => p.customerType.name.toUpperCase() === account.role.toUpperCase())
        : typed.find((p) => p.customerType.id === wanted);
    if (match) base = match.price;
  }
  if (!(base > 0)) return null;
  const discount = Number(product.bonus ?? 0);
  return round2(discount > 0 ? base * (1 - discount / 100) : base);
}

/** A cart line as Food Bundles returns it (only what the rules need). */
export interface FbCartLineView {
  id: string;
  productId: string;
  quantity: number;
}

/** A line the app put in the cart. */
export interface FbCartRecordEntry {
  productId: string;
  cartItemId: string;
  quantity: number;
}

/** What the requisition wants in the cart. */
export interface FbCartWant {
  productId: string;
  quantity: number;
}

export interface FbCartSyncPlan {
  add: FbCartWant[];
  update: { cartItemId: string; productId: string; quantity: number }[];
  /** Cart lines the app added earlier that the requisition no longer has. */
  remove: FbCartLineView[];
  /** Wanted products already in the cart as someone else's line: left untouched. */
  conflicts: FbCartWant[];
  /** Lines the app did not add (or that changed since): never changed. */
  foreign: FbCartLineView[];
}

const sameQty = (a: number, b: number) => Math.abs(a - b) < 1e-6;

/** Whether this cart line is still exactly the one the app put there. */
export function isOwnCartLine(line: FbCartLineView, record: readonly FbCartRecordEntry[]): boolean {
  return record.some(
    (r) =>
      r.cartItemId === line.id &&
      r.productId === line.productId &&
      sameQty(r.quantity, line.quantity),
  );
}

/** Merge wants for the same product (two requisition lines can match one product). */
export function mergeWants(wants: readonly FbCartWant[]): FbCartWant[] {
  const byProduct = new Map<string, number>();
  for (const w of wants) {
    if (!(w.quantity > 0)) continue;
    byProduct.set(w.productId, round3((byProduct.get(w.productId) ?? 0) + w.quantity));
  }
  return [...byProduct].map(([productId, quantity]) => ({ productId, quantity }));
}

/**
 * What to do with cart lines the app did not add.
 * - 'refuse': touch nothing (an AFFILIATE: the cart is the restaurant's, shared).
 * - 'replace': the chef's list wins: remove those lines, set shared products to the list's quantity
 *   (an OWNER account chose "Use my list instead").
 * - 'keep': leave those lines and order them too; a product in both gets the list's quantity added
 *   (an OWNER account chose "Keep these lines too").
 */
export type FbForeignPolicy = 'refuse' | 'replace' | 'keep';

/** Who the cart belongs to: an owner account may decide about other lines, an affiliate may not. */
export function fbForeignPolicyAllowed(
  kind: 'restaurant' | 'affiliate',
  policy: FbForeignPolicy,
): boolean {
  return kind === 'restaurant' || policy === 'refuse';
}

/**
 * Decide how to bring the cart to the requisition. With 'refuse' (default) other lines are never
 * touched; the caller refuses to order while `foreign` is not empty.
 */
export function planFbCartSync(
  wants: readonly FbCartWant[],
  cart: readonly FbCartLineView[],
  record: readonly FbCartRecordEntry[],
  policy: FbForeignPolicy = 'refuse',
): FbCartSyncPlan {
  const plan: FbCartSyncPlan = { add: [], update: [], remove: [], conflicts: [], foreign: [] };
  const merged = mergeWants(wants);
  const wanted = new Set(merged.map((w) => w.productId));
  for (const line of cart) {
    const own = isOwnCartLine(line, record);
    if (!own) {
      if (policy === 'replace' && !wanted.has(line.productId)) plan.remove.push(line);
      else if (policy === 'refuse') plan.foreign.push(line);
    } else if (!wanted.has(line.productId)) plan.remove.push(line);
  }
  for (const want of merged) {
    const line = cart.find((l) => l.productId === want.productId);
    if (!line) plan.add.push(want);
    else if (!isOwnCartLine(line, record)) {
      if (policy === 'replace') {
        if (!sameQty(line.quantity, want.quantity)) {
          plan.update.push({
            cartItemId: line.id,
            productId: want.productId,
            quantity: want.quantity,
          });
        }
      } else if (policy === 'keep') {
        // POST adds to the existing line's quantity (Food Bundles cart.service.ts).
        plan.add.push(want);
      } else plan.conflicts.push(want);
    } else if (!sameQty(line.quantity, want.quantity)) {
      plan.update.push({ cartItemId: line.id, productId: want.productId, quantity: want.quantity });
    }
  }
  return plan;
}

/** The record after a sync: the app's lines as they are now in the cart. */
export function recordAfterSync(
  cart: readonly FbCartLineView[],
  ownProductIds: ReadonlySet<string>,
): FbCartRecordEntry[] {
  return cart
    .filter((l) => ownProductIds.has(l.productId))
    .map((l) => ({ productId: l.productId, cartItemId: l.id, quantity: l.quantity }));
}

/** A requisition line for the totals. */
export interface PricedLine {
  qty: number;
  /** Price per unit, or null when it is only known at confirmation. */
  pricePerUnit: number | null;
  currency: string | null;
}

export interface RequisitionTotals {
  items: number;
  /** Sum of the priced lines in the currency, or null when no line has a price. */
  total: number | null;
  /** Lines left out of the total ("price at confirmation"). */
  unpriced: number;
}

/**
 * Items, total and the count of unpriced lines. A line without a price (or in another
 * currency) is left out of the total and counted, so the screen never shows "RWF 0".
 */
export function pricedTotals(lines: readonly PricedLine[], currency: string): RequisitionTotals {
  const kept = lines.filter((l) => l.qty > 0);
  let total = 0;
  let priced = 0;
  for (const l of kept) {
    if (l.pricePerUnit !== null && l.pricePerUnit > 0 && l.currency === currency) {
      total += l.qty * l.pricePerUnit;
      priced += 1;
    }
  }
  return {
    items: kept.length,
    total: priced > 0 ? round2(total) : null,
    unpriced: kept.length - priced,
  };
}
