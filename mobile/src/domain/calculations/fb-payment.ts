/**
 * Food Bundles checkout and payment rules (feedback round 3, R5). Pure functions, unit-tested.
 *
 * Verified in food-bundles-backend (read-only, 0b98d1c):
 * - Checkout (`POST /mobile/restaurant/checkouts`) picks the payment by the method's NAME in
 *   upper case (`services/checkout.services.ts` processPaymentService): MOBILE_MONEY, CARD,
 *   CASH (the restaurant's Food Bundles wallet), VOUCHER, BANK_TRANSFER. Any other name fails
 *   with "Unsupported payment method".
 * - Only CARD always returns a payment link (Flutterwave hosted checkout `redirectUrl`).
 *   MOBILE_MONEY sends a prompt to the phone (MTN MoMo or PayPack, no link); only when both
 *   fail does it fall back to a Flutterwave link. CASH (wallet) is paid at once, no link.
 * - `GET /checkouts/:orderId/status` returns paymentStatus (PENDING, PROCESSING, COMPLETED,
 *   FAILED, CANCELLED, REFUNDED, VOUCHER_CREDIT) and orderStatus (PENDING, CONFIRMED,
 *   PREPARING, READY, IN_TRANSIT, DELIVERED, CANCELLED, REFUNDED).
 */

/** How a Food Bundles payment method works, from its name. */
export type FbPaymentKind = 'momo' | 'card' | 'wallet' | 'voucher' | 'bank' | 'other';

/** The values Food Bundles' checkout handles (`processPaymentService` switch). */
export const FB_CHECKOUT_METHODS = [
  'MOBILE_MONEY',
  'CARD',
  'CASH',
  'VOUCHER',
  'BANK_TRANSFER',
] as const;
export type FbCheckoutMethod = (typeof FB_CHECKOUT_METHODS)[number];

/**
 * The value Food Bundles' checkout derives from a payment method, or null when checkout would
 * refuse it ("Unsupported payment method"). Same rule as the server: the method's stored NAME
 * upper-cased, nothing else (no trimming, spaces kept). So "MTN Mobile Money" (the FB seed's
 * name) is refused whatever the app sends: checkout reads the name from the id, not the body.
 */
export function fbCheckoutMethod(name: string): FbCheckoutMethod | null {
  const key = name.toUpperCase();
  return FB_CHECKOUT_METHODS.find((m) => m === key) ?? null;
}

/** The kind of a payment method, from the value checkout derives from its name. */
export function fbPaymentKind(name: string): FbPaymentKind {
  switch (fbCheckoutMethod(name)) {
    case 'MOBILE_MONEY':
      return 'momo';
    case 'CARD':
      return 'card';
    case 'CASH':
      return 'wallet';
    case 'VOUCHER':
      return 'voucher';
    case 'BANK_TRANSFER':
      return 'bank';
    default:
      return 'other';
  }
}

/**
 * Methods the app can pay with. Vouchers need a code and an SMS check, and bank transfer
 * returns account details to show: both are not in the app yet (shown, but not selectable).
 * Card details never pass through the app (card = Food Bundles' hosted payment page).
 */
export function fbPaymentSupported(kind: FbPaymentKind): boolean {
  return kind === 'momo' || kind === 'card' || kind === 'wallet';
}

/** Whether the method gives a payment link that can be shared (card always; others no). */
export function fbPaymentGivesLink(kind: FbPaymentKind): boolean {
  return kind === 'card';
}

/** Who pays, for the confirmation sheet: the chef (MoMo, card) or the restaurant (wallet). */
export function fbPaymentPayer(kind: FbPaymentKind): 'chef' | 'restaurant' {
  return kind === 'wallet' ? 'restaurant' : 'chef';
}

/** Where a payment stands, from Food Bundles' payment and order statuses. */
export type FbPaymentPhase = 'paid' | 'waiting' | 'failed';

/** The payment phase. Unknown values count as waiting (the chef can check again). */
export function fbPaymentPhase(paymentStatus: string, orderStatus?: string): FbPaymentPhase {
  const pay = paymentStatus.toUpperCase();
  const order = (orderStatus ?? '').toUpperCase();
  if (pay === 'COMPLETED' || pay === 'VOUCHER_CREDIT') return 'paid';
  if (pay === 'FAILED' || pay === 'CANCELLED' || pay === 'REFUNDED') return 'failed';
  if (order === 'CANCELLED' || order === 'REFUNDED') return 'failed';
  return 'waiting';
}

/** Poll the status about every 5 s, for up to about 3 minutes. */
export const FB_POLL_INTERVAL_MS = 5_000;
export const FB_POLL_MAX_MS = 180_000;

/** Whether automatic polling should go on (the chef can always check again by hand). */
export function fbShouldPoll(phase: FbPaymentPhase, startedAtMs: number, nowMs: number): boolean {
  return phase === 'waiting' && nowMs - startedAtMs < FB_POLL_MAX_MS;
}

/** Order statuses in delivery order, for the tracking steps (cancelled/refunded are apart). */
export const FB_ORDER_STEPS = [
  'PENDING',
  'CONFIRMED',
  'PREPARING',
  'READY',
  'IN_TRANSIT',
  'DELIVERED',
] as const;

/** Index of the order's step in FB_ORDER_STEPS, or -1 (cancelled, refunded or unknown). */
export function fbOrderStepIndex(orderStatus: string): number {
  return (FB_ORDER_STEPS as readonly string[]).indexOf(orderStatus.toUpperCase());
}

/**
 * The message to share a payment link. The chef's own text is used when given; the link is
 * always in it (added at the end when missing). Never an item list.
 */
export function fbShareMessage(defaultText: string, custom: string, link: string): string {
  const text = custom.trim() || defaultText;
  return text.includes(link) ? text : `${text}\n${link}`;
}

/** mailto: link with a subject and body. */
export function fbMailtoUrl(subject: string, body: string): string {
  return `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

/** sms: link with a body (iOS reads `&body=`, Android `?body=`). */
export function fbSmsUrl(body: string, platform: 'ios' | 'android' | string): string {
  const sep = platform === 'ios' ? '&' : '?';
  return `sms:${sep}body=${encodeURIComponent(body)}`;
}

/** WhatsApp link (wa.me opens the app, or the web page when it is not installed). */
export function fbWhatsAppUrl(body: string): string {
  return `https://wa.me/?text=${encodeURIComponent(body)}`;
}

export interface FbCheckoutForm {
  billingName: string;
  billingEmail: string;
  billingPhone: string;
  billingAddress: string;
  /** ISO date (YYYY-MM-DD). */
  deliveryDate: string;
}

export type FbCheckoutField = keyof FbCheckoutForm | 'payment';
export type FbCheckoutProblem = 'required' | 'invalid';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** Rwanda mobile numbers Food Bundles accepts for Mobile Money (07x, with or without +250). */
const RW_MOBILE = /^(?:\+?250|0)?7[2389]\d{7}$/;

/**
 * Problems with the checkout form. A registered restaurant has no location on Food Bundles,
 * so the delivery address is required. Mobile Money needs a Rwanda mobile number; the email
 * is optional (Food Bundles falls back to the restaurant's) but must be valid when given.
 */
export function validateFbCheckout(
  form: FbCheckoutForm,
  kind: FbPaymentKind | null,
  todayIso: string,
): Partial<Record<FbCheckoutField, FbCheckoutProblem>> {
  const problems: Partial<Record<FbCheckoutField, FbCheckoutProblem>> = {};
  if (!form.billingName.trim()) problems.billingName = 'required';
  if (!form.billingAddress.trim()) problems.billingAddress = 'required';
  const phone = form.billingPhone.replace(/[\s-]/g, '');
  if (!phone) problems.billingPhone = 'required';
  else if (kind === 'momo' && !RW_MOBILE.test(phone)) problems.billingPhone = 'invalid';
  const email = form.billingEmail.trim();
  if (email && !EMAIL.test(email)) problems.billingEmail = 'invalid';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(form.deliveryDate)) problems.deliveryDate = 'required';
  else if (form.deliveryDate < todayIso) problems.deliveryDate = 'invalid';
  if (!kind) problems.payment = 'required';
  else if (!fbPaymentSupported(kind)) problems.payment = 'invalid';
  return problems;
}

/** The next `count` dates from `todayIso` (inclusive), as ISO dates, for the delivery day. */
export function fbDeliveryDates(todayIso: string, count = 7): string[] {
  const [y, m, d] = todayIso.split('-').map(Number);
  if (!y || !m || !d) return [];
  const out: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const day = new Date(Date.UTC(y, m - 1, d + i));
    out.push(day.toISOString().slice(0, 10));
  }
  return out;
}

/**
 * The methods the app can complete (Mobile Money, Card, wallet), in that order. Vouchers (SMS
 * code, loan sessions), bank transfer and unknown names are left out for now.
 */
export function fbUsableMethods<T extends { name: string }>(methods: readonly T[]): T[] {
  const order: FbPaymentKind[] = ['momo', 'card', 'wallet'];
  return methods
    .filter((m) => fbPaymentSupported(fbPaymentKind(m.name)))
    .sort((a, b) => order.indexOf(fbPaymentKind(a.name)) - order.indexOf(fbPaymentKind(b.name)));
}

/**
 * Methods Food Bundles lists that the app hides, for a plain message: `refused` = checkout would
 * refuse them (their names, as Food Bundles shows them); `notInApp` = checkout takes them but the
 * app cannot complete them yet (voucher, bank transfer).
 */
export function fbHiddenMethods<T extends { name: string }>(
  methods: readonly T[],
): { refused: string[]; notInApp: FbPaymentKind[] } {
  const refused: string[] = [];
  const notInApp: FbPaymentKind[] = [];
  for (const m of methods) {
    const kind = fbPaymentKind(m.name);
    if (kind === 'other') refused.push(m.name);
    else if (!fbPaymentSupported(kind) && !notInApp.includes(kind)) notInApp.push(kind);
  }
  return { refused, notInApp };
}

/** Order statuses Food Bundles uses (`OrderStatus` in its schema). */
export const FB_ORDER_STATUSES: readonly string[] = [
  'PENDING',
  'CONFIRMED',
  'PREPARING',
  'READY',
  'IN_TRANSIT',
  'DELIVERED',
  'CANCELLED',
  'REFUNDED',
];

/** i18n key of a Food Bundles order status; an unknown status gets the generic label. */
export function fbOrderStatusKey(status: string): string {
  return FB_ORDER_STATUSES.includes(status)
    ? `fbOrder.statuses.${status}`
    : 'fbOrder.statuses.unknown';
}
