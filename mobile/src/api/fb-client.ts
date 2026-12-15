/**
 * Typed client for the Food Bundles backend (base URL from EXPO_FB_BACKEND_API_BASE_URL).
 *
 * Paths and fields were checked in food-bundles-backend/src on 14 Dec 2026:
 * - POST /login                         controllers/userController.ts (any role, JWT {id, role}, 24 h)
 * - POST /mobile/restaurant/register|verify-otp|resend-otp  controllers/mobile/restaurant/auth.controller.ts
 *   (register and resend SEND A REAL SMS: never call them from tests; verify-otp returns a JWT {id})
 * - POST /switch-role                   controllers/userController.ts (returns a new token)
 * - GET  /affiliators/:id               controllers/affiliator.controller.ts (includes restaurant.name)
 * - /mobile/restaurant/products|carts|checkouts|orders  routes/mobile/restaurant/*.routes.ts
 *   (checked again in round 3, session 4; shapes in .claude/docs/feedback-round-3/progress.md)
 *   (RESTAURANT, HOTEL and AFFILIATOR; affiliator permissions in config/affiliator-permissions.ts)
 * - GET  /payment-method/active         routes/payment-method.routes.ts (public)
 *
 * The token is passed in by the caller; it is stored in expo-secure-store only
 * (`src/features/food-bundles/fb-session.ts`). Never log it.
 */
import { z } from 'zod';
import { FB_API_BASE_URL, isFoodBundlesConfigured } from './config';

const TIMEOUT_MS = 30_000;
const MOBILE = '/mobile/restaurant';

export type FbErrorKind =
  | 'not_configured' // EXPO_FB_BACKEND_API_BASE_URL is empty
  | 'auth' // 401: wrong password, or the session expired (sign in again)
  | 'forbidden' // 403: the restaurant did not allow this (affiliator permissions)
  | 'not_found'
  | 'bad_request' // 400: the server refused the request as sent
  | 'network' // no connection or timeout
  | 'server' // 5xx
  | 'malformed'; // the response did not have the expected shape

/** A Food Bundles call that failed. `serverMessage` is the backend's text (untrusted). */
export class FbError extends Error {
  readonly kind: FbErrorKind;
  readonly status?: number;
  readonly serverMessage?: string;

  constructor(kind: FbErrorKind, options: { status?: number; serverMessage?: string } = {}) {
    super(`Food Bundles: ${kind}`);
    this.name = 'FbError';
    this.kind = kind;
    this.status = options.status;
    this.serverMessage = options.serverMessage;
  }
}

/** The error kind for an HTTP status (pure, unit-tested). */
export function fbErrorKind(status: number): FbErrorKind {
  if (status === 401) return 'auth';
  if (status === 403) return 'forbidden';
  if (status === 404) return 'not_found';
  if (status >= 400 && status < 500) return 'bad_request';
  return 'server';
}

/** i18n key for an error, so screens never show raw server text or codes. */
export function fbErrorMessageKey(error: unknown): string {
  const kind = error instanceof FbError ? error.kind : 'server';
  return `foodBundles.errors.${kind}`;
}

const messageSchema = z.object({ message: z.string() }).partial();

interface RequestOptions<T> {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  token?: string | null;
  body?: unknown;
  query?: Record<string, string | number | undefined>;
  schema: z.ZodType<T, z.ZodTypeDef, unknown>;
}

async function fbRequest<T>(path: string, options: RequestOptions<T>): Promise<T> {
  if (!isFoodBundlesConfigured()) throw new FbError('not_configured');
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(options.query ?? {})) {
    if (value !== undefined && value !== '') params.set(key, String(value));
  }
  const qs = params.toString();
  const url = `${FB_API_BASE_URL}${path}${qs ? `?${qs}` : ''}`;
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  if (options.token) headers.Authorization = `Bearer ${options.token}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let response: Response;
  try {
    response = await fetch(url, {
      method: options.method ?? 'GET',
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: controller.signal,
    });
  } catch {
    throw new FbError('network');
  } finally {
    clearTimeout(timer);
  }

  let json: unknown = null;
  try {
    json = await response.json();
  } catch {
    json = null;
  }
  if (!response.ok) {
    const parsed = messageSchema.safeParse(json);
    throw new FbError(fbErrorKind(response.status), {
      status: response.status,
      serverMessage: parsed.success ? parsed.data.message : undefined,
    });
  }
  // Food Bundles' own figures never pass this point (not shown, cached or sent on).
  const parsed = options.schema.safeParse(stripFbInternalFields(json));
  if (!parsed.success) throw new FbError('malformed', { status: response.status });
  return parsed.data;
}

/**
 * Keys Food Bundles sends that are its internal business data, never for a customer:
 * its own purchase price (cost) on products and customer-type prices.
 */
export const FB_INTERNAL_FIELDS: readonly string[] = ['purchasePrice'];

/**
 * Remove Food Bundles' internal fields at any depth (pure; returns a new value). Applied to
 * every Food Bundles response before it is parsed, so no screen, cache or request can see them.
 */
export function stripFbInternalFields(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stripFbInternalFields);
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, inner] of Object.entries(value)) {
      if (!FB_INTERNAL_FIELDS.includes(key)) out[key] = stripFbInternalFields(inner);
    }
    return out;
  }
  return value;
}

// ── Sign-in ────────────────────────────────────────────────────────────────────

const loginSchema = z.object({
  token: z.string().min(1),
  data: z.object({
    user: z
      .object({
        id: z.string(),
        name: z.string().nullish(),
        customerTypeId: z.string().nullish(),
      })
      .passthrough(),
    activeRole: z.string(),
    roles: z
      .array(z.object({ role: z.string() }).passthrough())
      .optional()
      .default([]),
  }),
});

export interface FbSession {
  token: string;
  /** The account id behind the token (the affiliator profile id for an affiliator). */
  accountId: string;
  /** Name on the account (for a restaurant account, the restaurant's name). */
  name: string | null;
  role: string;
  /** Other roles of the same person (e.g. AFFILIATOR when another opened at login). */
  roles: string[];
  /**
   * The account's customer type (decides its prices). Known for a restaurant account
   * (null = none, the role's type applies); undefined when Food Bundles did not say.
   */
  customerTypeId?: string | null;
}

/** Map a /login or /switch-role reply to a session. */
function toSession(res: z.infer<typeof loginSchema>): FbSession {
  const user = res.data.user;
  return {
    token: res.token,
    accountId: user.id,
    name: user.name ?? null,
    role: res.data.activeRole,
    roles: res.data.roles.map((r) => r.role),
    // null: a restaurant with no customer type; undefined: not sent (affiliate profile).
    customerTypeId: user.customerTypeId,
  };
}

/**
 * Which login field an identifier goes in: an email, a 9-digit TIN, otherwise a phone.
 * (A Rwandan TIN is exactly 9 digits; phone numbers are 10 digits or start with +.)
 */
export function fbIdentifierField(identifier: string): 'email' | 'phone' | 'tin' {
  const id = identifier.trim();
  if (id.includes('@')) return 'email';
  if (/^\d{9}$/.test(id)) return 'tin';
  return /^\+?[\d\s-]{9,}$/.test(id) ? 'phone' : 'tin';
}

/** Sign in with phone, email or TIN and the password (the password is never stored). */
export async function fbLogin(identifier: string, password: string): Promise<FbSession> {
  const id = identifier.trim();
  const res = await fbRequest('/login', {
    method: 'POST',
    body: { [fbIdentifierField(id)]: id, password },
    schema: loginSchema,
  });
  return toSession(res);
}

/**
 * Whether a sign-in error means the account exists but its phone is not verified yet
 * (Food Bundles answers 401 "Your account is not verified yet."). The text is the only
 * signal Food Bundles gives; it is matched, never shown.
 */
export function fbIsUnverified(error: unknown): boolean {
  return (
    error instanceof FbError &&
    error.kind === 'auth' &&
    /not verified/i.test(error.serverMessage ?? '')
  );
}

/** Open another role of the same person (here AFFILIATOR); returns the new session. */
export async function fbSwitchRole(token: string, role: string): Promise<FbSession> {
  const res = await fbRequest('/switch-role', {
    method: 'POST',
    token,
    body: { role },
    schema: loginSchema,
  });
  return toSession(res);
}

// ── New restaurant account (register, then verify the phone) ───────────────────

const restaurantSchema = z
  .object({
    id: z.string(),
    name: z.string().nullish(),
    customerTypeId: z.string().nullish(),
  })
  .passthrough();

export interface FbRegisterInput {
  /** Restaurant (business) name. */
  name: string;
  email: string;
  /** Phone that receives the OTP. Send verify-otp with exactly the same text. */
  phone: string;
  /** 9-digit TIN. */
  tin: string;
  /** Sent to Food Bundles only, never stored by the app. */
  password: string;
}

/**
 * Create a restaurant account. Food Bundles then SENDS AN OTP BY SMS (and email) to the
 * phone; the account can sign in only after `fbVerifyOtp`. No token is returned here.
 */
export async function fbRegister(input: FbRegisterInput): Promise<{ accountId: string }> {
  const res = await fbRequest(`${MOBILE}/register`, {
    method: 'POST',
    body: { ...input, role: 'RESTAURANT' },
    schema: z.object({ data: restaurantSchema }),
  });
  return { accountId: res.data.id };
}

/** Verify the phone with the 6-digit code; returns the restaurant session. */
export async function fbVerifyOtp(phone: string, otp: string): Promise<FbSession> {
  const res = await fbRequest(`${MOBILE}/verify-otp`, {
    method: 'POST',
    body: { phone, otp },
    schema: z.object({ token: z.string().min(1), data: restaurantSchema }),
  });
  return {
    token: res.token,
    accountId: res.data.id,
    name: res.data.name ?? null,
    role: 'RESTAURANT',
    roles: [],
    customerTypeId: res.data.customerTypeId ?? null,
  };
}

/** Send a new code to the phone (SENDS A REAL SMS). */
export async function fbResendOtp(phone: string): Promise<void> {
  await fbRequest(`${MOBILE}/resend-otp`, {
    method: 'POST',
    body: { phone },
    schema: z.unknown(),
  });
}

const affiliatorSchema = z.object({
  data: z.object({
    name: z.string(),
    restaurant: z.object({ id: z.string(), name: z.string() }).passthrough(),
    permissions: z.array(z.string()).optional().default([]),
    status: z.string().optional(),
  }),
});

export interface FbAffiliateAccount {
  /** The affiliate's own name. */
  name: string;
  /** Name of the restaurant the chef orders for (never its id). */
  restaurantName: string;
  /** Food Bundles restaurant id: stored on the chef profile, never shown. */
  restaurantId: string;
  permissions: string[];
}

/** The signed-in affiliator's restaurant and permissions. */
export async function fbAffiliateAccount(
  token: string,
  accountId: string,
): Promise<FbAffiliateAccount> {
  const res = await fbRequest(`/affiliators/${encodeURIComponent(accountId)}`, {
    token,
    schema: affiliatorSchema,
  });
  return {
    name: res.data.name,
    restaurantName: res.data.restaurant.name,
    restaurantId: res.data.restaurant.id,
    permissions: res.data.permissions,
  };
}

// ── Catalog ────────────────────────────────────────────────────────────────────

const marketPriceSchema = z.object({
  marketPrice: z.number(),
  recordedDate: z.string(),
  market: z.object({ name: z.string() }).passthrough().nullish(),
});

const customerTypePriceSchema = z.object({
  price: z.number(),
  customerType: z.object({ id: z.string(), name: z.string() }),
});

// Only the fields the app uses are kept (Food Bundles also sends its purchase price,
// which is never cached or shown).
const productSchema = z.object({
  id: z.string(),
  productName: z.string(),
  unitPrice: z.number(),
  discountedPrice: z.number().nullish(),
  /** Discount in percent. */
  bonus: z.number().nullish(),
  unit: z.string(),
  images: z.array(z.string()).optional().default([]),
  quantity: z.number().optional(),
  category: z.object({ id: z.string(), name: z.string() }).nullish(),
  customerTypePrices: z.array(customerTypePriceSchema).optional().default([]),
  latestMarketPrices: z.array(marketPriceSchema).optional().default([]),
});

export type FbProduct = z.infer<typeof productSchema>;

const productsSchema = z.object({
  data: z.array(productSchema),
  pagination: z
    .object({ page: z.number(), limit: z.number(), total: z.number(), totalPages: z.number() })
    .optional(),
});

/** Products in stock, optionally filtered by search text or category. */
export async function fbListProducts(
  token: string | null,
  params: { search?: string; categoryId?: string; page?: number; limit?: number } = {},
): Promise<{ products: FbProduct[]; totalPages: number; page: number }> {
  const res = await fbRequest(`${MOBILE}/products`, {
    token,
    query: {
      search: params.search,
      categoryId: params.categoryId,
      page: params.page,
      limit: params.limit,
    },
    schema: productsSchema,
  });
  return {
    products: res.data,
    totalPages: res.pagination?.totalPages ?? 1,
    page: res.pagination?.page ?? params.page ?? 1,
  };
}

const categoriesSchema = z.object({
  data: z.array(z.object({ id: z.string(), name: z.string() }).passthrough()),
});

/** Product categories the account may see. */
export async function fbListCategories(token: string): Promise<{ id: string; name: string }[]> {
  const res = await fbRequest(`${MOBILE}/products/categories`, { token, schema: categoriesSchema });
  return res.data.map((c) => ({ id: c.id, name: c.name }));
}

const paymentMethodsSchema = z.object({
  data: z.array(
    z.object({ id: z.string(), name: z.string(), description: z.string().nullish() }).passthrough(),
  ),
});

/** A payment method as Food Bundles lists it. `id` is for the API only, never shown. */
export interface FbPaymentMethod {
  id: string;
  name: string;
  description: string | null;
}

/** Active payment methods (public list). */
export async function fbPaymentMethods(): Promise<FbPaymentMethod[]> {
  const res = await fbRequest('/payment-method/active', { schema: paymentMethodsSchema });
  return res.data.map((m) => ({ id: m.id, name: m.name, description: m.description ?? null }));
}

// ── Cart ───────────────────────────────────────────────────────────────────────

const cartItemSchema = z
  .object({
    id: z.string(),
    productId: z.string(),
    quantity: z.number(),
    unitPrice: z.number(),
    subtotal: z.number(),
    product: z
      .object({
        productName: z.string(),
        unit: z.string(),
        images: z.array(z.string()).optional().default([]),
      })
      .passthrough(),
  })
  .passthrough();

const cartSchema = z
  .object({ id: z.string(), totalAmount: z.number(), cartItems: z.array(cartItemSchema) })
  .passthrough();

export type FbCart = z.infer<typeof cartSchema>;

/** The account's active cart, or null when it is empty. */
export async function fbGetCart(token: string): Promise<FbCart | null> {
  const res = await fbRequest(`${MOBILE}/carts`, {
    token,
    schema: z.object({ data: cartSchema.nullable() }),
  });
  return res.data;
}

/** Add a product (or more of it) to the cart. */
export async function fbAddToCart(
  token: string,
  productId: string,
  quantity: number,
): Promise<void> {
  await fbRequest(`${MOBILE}/carts`, {
    method: 'POST',
    token,
    body: { productId, quantity },
    schema: z.unknown(),
  });
}

/** Set a cart line's quantity. */
export async function fbUpdateCartItem(
  token: string,
  cartItemId: string,
  quantity: number,
): Promise<void> {
  await fbRequest(`${MOBILE}/carts/items/${encodeURIComponent(cartItemId)}`, {
    method: 'PUT',
    token,
    body: { quantity },
    schema: z.unknown(),
  });
}

/** Remove a cart line. */
export async function fbRemoveCartItem(token: string, cartItemId: string): Promise<void> {
  await fbRequest(`${MOBILE}/carts/items/${encodeURIComponent(cartItemId)}`, {
    method: 'DELETE',
    token,
    schema: z.unknown(),
  });
}

// ── Checkout and orders ──────────────────────────────────────────────────────

const orderSchema = z
  .object({
    id: z.string(),
    orderNumber: z.string(),
    totalAmount: z.number(),
    status: z.string(),
    paymentStatus: z.string().optional(),
    paymentMethod: z.string().nullish(),
    createdAt: z.string().optional(),
  })
  .passthrough();

export type FbOrder = z.infer<typeof orderSchema>;

const checkoutSchema = z.object({
  data: z
    .object({
      success: z.boolean().optional(),
      order: orderSchema.nullish(),
      redirectUrl: z.string().nullish(),
      /** Payment state at once: "successful" (wallet), "pending" (MoMo, card), "failed". */
      status: z.string().nullish(),
      error: z.string().nullish(),
    })
    .passthrough(),
});

export interface FbCheckoutResult {
  order: FbOrder | null;
  /** Payment page to open, when the payment method needs one ('' from Food Bundles = none). */
  redirectUrl: string | null;
  /** "successful", "pending" or "failed" as Food Bundles answered at checkout (null = not said). */
  paymentState: string | null;
}

/**
 * Food Bundles answers 200 even when the payment could not start (`success: false`); the
 * order is then cancelled on their side. The app shows this as an error, never as an order.
 */
export class FbPaymentFailed extends Error {
  /** Food Bundles' own message (shown only as a detail, after the translated sentence). */
  readonly serverMessage: string | null;
  constructor(serverMessage: string | null) {
    super('Food Bundles payment could not start');
    this.name = 'FbPaymentFailed';
    this.serverMessage = serverMessage;
  }
}

/**
 * Place the order for the cart. Only payment methods that need no card details are
 * offered by the app (card numbers never pass through it).
 */
export async function fbCheckout(
  token: string,
  body: {
    cartId: string;
    paymentMethodId: string;
    /**
     * The method's name as well (e.g. CASH): Food Bundles checks affiliate permissions
     * such as wallet.pay from this field, not from the id.
     */
    paymentMethod: string;
    billingName?: string;
    billingEmail?: string;
    billingPhone?: string;
    /** Required in practice: a registered restaurant has no location on Food Bundles. */
    billingAddress?: string;
    notes?: string;
    deliveryDate?: string;
  },
): Promise<FbCheckoutResult> {
  const res = await fbRequest(`${MOBILE}/checkouts`, {
    method: 'POST',
    token,
    body,
    schema: checkoutSchema,
  });
  if (res.data.success === false) throw new FbPaymentFailed(res.data.error ?? null);
  return {
    order: res.data.order ?? null,
    redirectUrl: res.data.redirectUrl ? res.data.redirectUrl : null,
    paymentState: res.data.status ?? null,
  };
}

const statusSchema = z.object({
  data: z
    .object({
      orderId: z.string(),
      orderNumber: z.string(),
      paymentStatus: z.string(),
      orderStatus: z.string(),
      totalAmount: z.number(),
    })
    .passthrough(),
});

/** Payment and order status of one order (`GET /checkouts/:orderId/status`). */
export interface FbOrderStatus {
  orderId: string;
  orderNumber: string;
  paymentStatus: string;
  orderStatus: string;
  totalAmount: number;
}

/**
 * The status of an order placed by this account. Food Bundles allows it for the restaurant
 * account only (an affiliate gets 403): use `fbGetOrder` for an affiliate.
 */
export async function fbCheckoutStatus(token: string, orderId: string): Promise<FbOrderStatus> {
  const res = await fbRequest(`${MOBILE}/checkouts/${encodeURIComponent(orderId)}/status`, {
    token,
    schema: statusSchema,
  });
  const d = res.data;
  return {
    orderId: d.orderId,
    orderNumber: d.orderNumber,
    paymentStatus: d.paymentStatus,
    orderStatus: d.orderStatus,
    totalAmount: d.totalAmount,
  };
}

const orderItemSchema = z
  .object({
    productName: z.string(),
    quantity: z.number(),
    unit: z.string(),
    unitPrice: z.number(),
    subtotal: z.number(),
  })
  .passthrough();

const orderDetailSchema = orderSchema.extend({
  paymentStatus: z.string(),
  deliveryFee: z.number().nullish(),
  redirectUrl: z.string().nullish(),
  requestedDelivery: z.string().nullish(),
  billingAddress: z.string().nullish(),
  notes: z.string().nullish(),
  orderItems: z.array(orderItemSchema).optional().default([]),
});

/** One order with its lines (only the fields the app shows; ids for the API only). */
export interface FbOrderDetail {
  id: string;
  orderNumber: string;
  status: string;
  paymentStatus: string;
  paymentMethod: string | null;
  totalAmount: number;
  deliveryFee: number | null;
  /** Payment page link Food Bundles stored for the order (card), or null. */
  redirectUrl: string | null;
  requestedDelivery: string | null;
  billingAddress: string | null;
  notes: string | null;
  createdAt: string | null;
  items: { name: string; quantity: number; unit: string; subtotal: number }[];
}

/** One order of this restaurant (`GET /orders/:orderId`), for owners and affiliates. */
export async function fbGetOrder(token: string, orderId: string): Promise<FbOrderDetail> {
  const res = await fbRequest(`${MOBILE}/orders/${encodeURIComponent(orderId)}`, {
    token,
    schema: z.object({ data: orderDetailSchema }),
  });
  const o = res.data;
  return {
    id: o.id,
    orderNumber: o.orderNumber,
    status: o.status,
    paymentStatus: o.paymentStatus,
    paymentMethod: o.paymentMethod ?? null,
    totalAmount: o.totalAmount,
    deliveryFee: o.deliveryFee ?? null,
    redirectUrl: o.redirectUrl ? o.redirectUrl : null,
    requestedDelivery: o.requestedDelivery ?? null,
    billingAddress: o.billingAddress ?? null,
    notes: o.notes ?? null,
    createdAt: o.createdAt ?? null,
    items: o.orderItems.map((i) => ({
      name: i.productName,
      quantity: i.quantity,
      unit: i.unit,
      subtotal: i.subtotal,
    })),
  };
}

/** The restaurant's orders, newest first. */
export async function fbListOrders(token: string, page = 1): Promise<FbOrder[]> {
  return (await fbListOrdersPage(token, page)).orders;
}

/** One page of the restaurant's orders, newest first, and whether more pages exist. */
export async function fbListOrdersPage(
  token: string,
  page = 1,
  limit = 20,
): Promise<{ orders: FbOrder[]; hasMore: boolean }> {
  const res = await fbRequest(`${MOBILE}/orders`, {
    token,
    query: { page, limit },
    schema: z.object({
      data: z.array(orderSchema),
      pagination: z.object({ page: z.number(), totalPages: z.number() }).partial().optional(),
    }),
  });
  const totalPages = res.pagination?.totalPages ?? page;
  return { orders: res.data, hasMore: page < totalPages };
}

/**
 * Food Bundles' configured delivery fee (`GET /mobile/restaurant/config/delivery-fee`, env
 * `DELIVERY_FEE_RWF`). Checkout does NOT use it (it applies the admin's delivery rules for
 * the day and plan), so the app shows it only as an estimate. Null when zero or missing.
 */
export async function fbDeliveryFeeEstimate(token: string): Promise<number | null> {
  const res = await fbRequest(`${MOBILE}/config/delivery-fee`, {
    token,
    schema: z.object({ data: z.object({ fee: z.number() }) }),
  });
  return res.data.fee > 0 ? res.data.fee : null;
}
