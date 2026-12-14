/**
 * Place a requisition as a Food Bundles order with the chef's connected account.
 *
 * Steps (endpoints verified in food-bundles-backend/src, see fb-client.ts):
 * 1. The restaurant has ONE active cart, shared with its affiliates. If it already holds
 *    items, stop: checking out would also order the restaurant's own items.
 * 2. Match each line to a Food Bundles product (search by name, then `planFbOrder`).
 * 3. Add the matched lines to the cart, then check out. Lines that did not match go in
 *    the order note as free text, so nothing the chef asked for is lost.
 * If checkout fails, the lines this function added are taken out of the cart again.
 */
import {
  fbAddToCart,
  fbCheckout,
  fbGetCart,
  fbListProducts,
  fbPaymentMethods,
  fbRemoveCartItem,
  type FbOrder,
} from '@/api/fb-client';
import {
  baseName,
  freeTextNote,
  planFbOrder,
  type FbProductRef,
  type PlanLine,
} from '@/domain/calculations/fb-order-plan';

/** Payment methods the app offers. Card details and vouchers (OTP) are never handled here. */
export type FbPaymentRoute = 'MOBILE_MONEY' | 'CASH';

/** Why a Food Bundles order could not be placed (beyond FbError from the API). */
export class FbOrderError extends Error {
  readonly reason: 'cart_busy' | 'nothing_matched' | 'no_payment_method';

  constructor(reason: FbOrderError['reason']) {
    super(`Food Bundles order: ${reason}`);
    this.name = 'FbOrderError';
    this.reason = reason;
  }
}

export interface FbOrderInput {
  token: string;
  lines: PlanLine[];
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
}

/** Place the order. Throws FbError (API) or FbOrderError (see reasons). */
export async function placeFbOrder(input: FbOrderInput): Promise<FbOrderOutcome> {
  const { token } = input;

  const existing = await fbGetCart(token);
  if (existing && existing.cartItems.length > 0) throw new FbOrderError('cart_busy');

  const methods = await fbPaymentMethods();
  const method = methods.find((m) => m.name.toUpperCase() === input.payment);
  if (!method) throw new FbOrderError('no_payment_method');

  const found = new Map<string, FbProductRef[]>();
  for (const line of input.lines) {
    if (line.custom || !(line.qty > 0)) continue;
    const { products } = await fbListProducts(token, { search: baseName(line.name), limit: 20 });
    found.set(line.key, products);
  }
  const plan = planFbOrder(input.lines, (line) => found.get(line.key) ?? []);
  if (plan.cart.length === 0) throw new FbOrderError('nothing_matched');

  for (const item of plan.cart) await fbAddToCart(token, item.productId, item.quantity);
  const cart = await fbGetCart(token);
  if (!cart) throw new FbOrderError('cart_busy');

  const notes = [
    input.note ?? '',
    freeTextNote(input.freeTextHeader, plan.freeText, input.formatQty),
  ]
    .filter(Boolean)
    .join('\n\n');
  try {
    const result = await fbCheckout(token, {
      cartId: cart.id,
      paymentMethodId: method.id,
      paymentMethod: method.name,
      billingPhone: input.billingPhone,
      notes: notes || undefined,
      deliveryDate: input.deliveryDate,
    });
    return { ...result, freeText: plan.freeText };
  } catch (error) {
    // Leave the shared cart as we found it (empty), then report the checkout error.
    for (const item of cart.cartItems) {
      await fbRemoveCartItem(token, item.id).catch(() => undefined);
    }
    throw error;
  }
}
