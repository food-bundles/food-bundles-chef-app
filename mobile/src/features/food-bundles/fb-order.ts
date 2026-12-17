/**
 * Place a requisition as a Food Bundles order with the chef's connected account.
 *
 * Steps (endpoints verified in food-bundles-backend/src, see fb-client.ts):
 * 1. Each line picked from the Food Bundles products carries its product id. Older lines
 *    (chef catalogue) are matched by name (`planFbOrder`). Custom items and lines that do not
 *    match go in the order note as free text, so nothing the chef asked for is lost.
 * 2. The requisition IS the cart (round 3, R4): the restaurant's ONE active cart is shared
 *    with its affiliates and a line does not say who added it. The app brings the cart to
 *    the requisition (add / set quantity / remove) only for the lines it added itself
 *    (`fb-cart-record`). If the cart has anyone else's line, nothing is changed and nothing
 *    is ordered: checkout orders the whole cart, and those items are not the chef's.
 * 3. Check out. Totals come from Food Bundles (the cart and the order). If checkout fails the
 *    app's lines stay in the cart and on the record, so a retry does not add them twice.
 *
 * R5: the checkout screen runs step 1-2 first (`prepareFbOrder`, nothing is charged), shows
 * the confirmation with Food Bundles' own cart subtotal, then `checkoutFbOrder` (charges).
 */
import {
  fbAddToCart,
  fbCheckout,
  fbGetCart,
  fbListProducts,
  fbPaymentMethods,
  fbRemoveCartItem,
  fbUpdateCartItem,
  type FbCart,
  type FbCheckoutResult,
  type FbOrder,
  type FbPaymentMethod,
} from '@/api/fb-client';
import {
  baseName,
  freeTextNote,
  planFbOrder,
  type FbProductRef,
  type PlanLine,
} from '@/domain/calculations/fb-order-plan';
import {
  fbForeignPolicyAllowed,
  planFbCartSync,
  recordAfterSync,
  type FbCartWant,
  type FbForeignPolicy,
} from '@/domain/calculations/fb-cart';
import { fbCheckoutMethod } from '@/domain/calculations/fb-payment';
import { readFbCartRecord, writeFbCartRecord } from './fb-cart-record';

/** A cart line as shown to the chef. */
export interface FbCartLineInfo {
  name: string;
  quantity: number;
  unit: string;
}

/** Payment methods the app offers. Card details and vouchers (OTP) are never handled here. */
export type FbPaymentRoute = 'MOBILE_MONEY' | 'CASH';

/** Why a Food Bundles order could not be placed (beyond FbError from the API). */
export class FbOrderError extends Error {
  /**
   * cart_busy: an AFFILIATE's shared cart has someone else's lines (nothing changed).
   * cart_has_lines: an OWNER's cart has lines this app did not add (after a reinstall or from
   * another phone): show them and let the chef choose 'replace' or 'keep'.
   */
  readonly reason: 'cart_busy' | 'cart_has_lines' | 'nothing_matched' | 'no_payment_method';
  /** For cart_busy / cart_has_lines: how many lines the app did not add. */
  readonly foreignLines: number;
  /** For cart_has_lines: those lines, to show (name, quantity, unit). */
  readonly lines: FbCartLineInfo[];

  constructor(reason: FbOrderError['reason'], lines: FbCartLineInfo[] = []) {
    super(`Food Bundles order: ${reason}`);
    this.name = 'FbOrderError';
    this.reason = reason;
    this.foreignLines = lines.length;
    this.lines = lines;
  }
}

/** A requisition line; `fbProductId` is set when it was picked from Food Bundles products. */
export interface FbOrderLine extends PlanLine {
  fbProductId?: string | null;
}

export interface FbOrderInput {
  token: string;
  /** The Food Bundles account (keys the record of the app's own cart lines). */
  accountId: string;
  /** Owner account ('restaurant') or affiliate: only an owner may clear or keep other lines. */
  accountKind: 'restaurant' | 'affiliate';
  /** The owner's choice about lines the app did not add (asked after `cart_has_lines`). */
  foreignPolicy?: FbForeignPolicy;
  lines: FbOrderLine[];
  payment: FbPaymentRoute;
  /** Phone that receives the Mobile Money prompt (required for MOBILE_MONEY). */
  billingPhone?: string;
  /** Header of the free-text part of the note, already translated. */
  freeTextHeader: string;
  /** Other note text (e.g. "Requisition from the Chef App"), already translated. */
  note?: string;
  /** ISO date the chef wants the delivery. */
  deliveryDate?: string;
  formatQty: (n: number) => string;
}

export interface FbOrderOutcome {
  order: FbOrder | null;
  redirectUrl: string | null;
  /** Lines sent as free text (not in the Food Bundles catalogue). */
  freeText: PlanLine[];
  /** The cart as Food Bundles priced it just before checkout. */
  cart: FbCart | null;
}

/** Split the lines into cart wants and free text (name search for lines without a product id). */
async function wantsFor(
  token: string,
  lines: readonly FbOrderLine[],
): Promise<{ wants: FbCartWant[]; freeText: PlanLine[] }> {
  const wants: FbCartWant[] = [];
  const toMatch: PlanLine[] = [];
  for (const line of lines) {
    if (!(line.qty > 0)) continue;
    if (line.fbProductId && !line.custom) {
      wants.push({ productId: line.fbProductId, quantity: line.qty });
    } else {
      toMatch.push(line);
    }
  }
  const found = new Map<string, FbProductRef[]>();
  for (const line of toMatch) {
    if (line.custom) continue;
    const { products } = await fbListProducts(token, { search: baseName(line.name), limit: 20 });
    found.set(line.key, products);
  }
  const plan = planFbOrder(toMatch, (line) => found.get(line.key) ?? []);
  for (const item of plan.cart) wants.push({ productId: item.productId, quantity: item.quantity });
  return { wants, freeText: plan.freeText };
}

/**
 * Bring the cart to `wants`. With the default 'refuse', lines the app did not add are never
 * touched and the call throws (nothing changed): `cart_busy` for an affiliate, `cart_has_lines`
 * for an owner (who may then call again with 'replace' or 'keep'). An affiliate can only refuse.
 */
export async function syncFbCart(
  token: string,
  accountId: string,
  wants: readonly FbCartWant[],
  options: { kind: 'restaurant' | 'affiliate'; policy?: FbForeignPolicy } = { kind: 'affiliate' },
): Promise<FbCart | null> {
  const policy =
    options.policy && fbForeignPolicyAllowed(options.kind, options.policy)
      ? options.policy
      : 'refuse';
  const before = await fbGetCart(token);
  const record = await readFbCartRecord(accountId);
  const plan = planFbCartSync(wants, before?.cartItems ?? [], record, policy);
  if (plan.foreign.length > 0) {
    const lines = (before?.cartItems ?? [])
      .filter((item) => plan.foreign.some((f) => f.id === item.id))
      .map((item) => ({
        name: item.product.productName,
        quantity: item.quantity,
        unit: item.product.unit,
      }));
    throw new FbOrderError(options.kind === 'restaurant' ? 'cart_has_lines' : 'cart_busy', lines);
  }

  for (const line of plan.remove) await fbRemoveCartItem(token, line.id);
  for (const line of plan.update) await fbUpdateCartItem(token, line.cartItemId, line.quantity);
  for (const want of plan.add) await fbAddToCart(token, want.productId, want.quantity);

  const after = await fbGetCart(token);
  const own = new Set(wants.map((w) => w.productId));
  await writeFbCartRecord(accountId, recordAfterSync(after?.cartItems ?? [], own));
  return after;
}

/** What `prepareFbOrder` needs (the account, the lines and the note texts). */
export type FbPrepareInput = Pick<
  FbOrderInput,
  | 'token'
  | 'accountId'
  | 'accountKind'
  | 'foreignPolicy'
  | 'lines'
  | 'freeTextHeader'
  | 'note'
  | 'formatQty'
>;

/** A cart brought to the requisition, ready for checkout (nothing charged yet). */
export interface FbPrepared {
  /** The cart as Food Bundles priced it (its subtotal and line count go in the confirmation). */
  cart: FbCart;
  /** Lines not in the Food Bundles catalogue, sent in the order note as text. */
  freeText: PlanLine[];
  /** The order note (app note + free-text lines). */
  notes: string;
}

/**
 * Bring the cart to the requisition, without ordering or charging anything. Throws FbError
 * (API) or FbOrderError (cart_busy, cart_has_lines, nothing_matched).
 */
export async function prepareFbOrder(input: FbPrepareInput): Promise<FbPrepared> {
  const { wants, freeText } = await wantsFor(input.token, input.lines);
  if (wants.length === 0) throw new FbOrderError('nothing_matched');
  const cart = await syncFbCart(input.token, input.accountId, wants, {
    kind: input.accountKind,
    policy: input.foreignPolicy,
  });
  if (!cart || cart.cartItems.length === 0) throw new FbOrderError('nothing_matched');
  const notes = [input.note ?? '', freeTextNote(input.freeTextHeader, freeText, input.formatQty)]
    .filter(Boolean)
    .join('\n\n');
  return { cart, freeText, notes };
}

/** Billing and delivery details sent with the checkout. */
export interface FbBilling {
  billingName: string;
  billingEmail?: string;
  /** The Mobile Money number (the prompt goes to it). */
  billingPhone: string;
  /** Where to deliver: a restaurant made by register has no location on Food Bundles. */
  billingAddress: string;
  /** ISO date of the delivery. */
  deliveryDate: string;
  /** The chef's own note, put before the app's note. */
  chefNote?: string;
}

/**
 * Place the order for a prepared cart: THIS STARTS THE PAYMENT (Food Bundles charges at once).
 * Call only after the chef confirmed. Throws FbError or FbPaymentFailed (payment could not start).
 */
export async function checkoutFbOrder(
  token: string,
  accountId: string,
  prepared: FbPrepared,
  method: FbPaymentMethod,
  billing: FbBilling,
): Promise<FbCheckoutResult> {
  const notes = [billing.chefNote?.trim() ?? '', prepared.notes].filter(Boolean).join('\n\n');
  const result = await fbCheckout(token, {
    cartId: prepared.cart.id,
    paymentMethodId: method.id,
    // The enum checkout derives from the method (FB's affiliate wallet.pay check reads it).
    paymentMethod: fbCheckoutMethod(method.name) ?? method.name,
    billingName: billing.billingName.trim(),
    billingEmail: billing.billingEmail?.trim() || undefined,
    billingPhone: billing.billingPhone.replace(/[\s-]/g, ''),
    billingAddress: billing.billingAddress.trim(),
    notes: notes || undefined,
    deliveryDate: billing.deliveryDate,
  });
  // The cart became the order: nothing of the app's is left in a cart.
  await writeFbCartRecord(accountId, []);
  return result;
}

/** Place the order in one go (prepare + checkout). Throws FbError or FbOrderError. */
export async function placeFbOrder(input: FbOrderInput): Promise<FbOrderOutcome> {
  const { token, accountId } = input;

  const methods = await fbPaymentMethods();
  const method = methods.find((m) => m.name.toUpperCase() === input.payment);
  if (!method) throw new FbOrderError('no_payment_method');

  const prepared = await prepareFbOrder(input);
  const result = await fbCheckout(token, {
    cartId: prepared.cart.id,
    paymentMethodId: method.id,
    paymentMethod: fbCheckoutMethod(method.name) ?? method.name,
    billingPhone: input.billingPhone,
    notes: prepared.notes || undefined,
    deliveryDate: input.deliveryDate,
  });
  await writeFbCartRecord(accountId, []);
  return { ...result, freeText: prepared.freeText, cart: prepared.cart };
}
