/**
 * Typed client for the Food Bundles backend (base URL from EXPO_FB_BACKEND_API_BASE_URL).
 *
 * Paths and fields were checked in food-bundles-backend/src on 14 Dec 2026:
 * - POST /login                         controllers/userController.ts (any role, JWT {id, role})
 * - POST /switch-role                   controllers/userController.ts (returns a new token)
 * - GET  /affiliators/:id               controllers/affiliator.controller.ts (includes restaurant.name)
 * - /mobile/restaurant/products|carts|checkouts|orders  routes/mobile/restaurant/*.routes.ts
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
  const parsed = options.schema.safeParse(json);
  if (!parsed.success) throw new FbError('malformed', { status: response.status });
  return parsed.data;
}

// ── Sign-in ────────────────────────────────────────────────────────────────────

const loginSchema = z.object({
  token: z.string().min(1),
  data: z.object({
    user: z.object({ id: z.string(), name: z.string().nullish() }).passthrough(),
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
}

/** Sign in with phone, email or TIN and the password (the password is never stored). */
export async function fbLogin(identifier: string, password: string): Promise<FbSession> {
  const id = identifier.trim();
  const field = id.includes('@') ? 'email' : /^\+?[\d\s-]{9,}$/.test(id) ? 'phone' : 'tin';
  const res = await fbRequest('/login', {
    method: 'POST',
    body: { [field]: id, password },
    schema: loginSchema,
  });
  return {
    token: res.token,
    accountId: res.data.user.id,
    name: res.data.user.name ?? null,
    role: res.data.activeRole,
    roles: res.data.roles.map((r) => r.role),
  };
}

/** Open another role of the same person (here AFFILIATOR); returns the new session. */
export async function fbSwitchRole(token: string, role: string): Promise<FbSession> {
  const res = await fbRequest('/switch-role', {
    method: 'POST',
    token,
    body: { role },
    schema: loginSchema,
  });
  return {
    token: res.token,
    accountId: res.data.user.id,
    name: res.data.user.name ?? null,
    role: res.data.activeRole,
    roles: res.data.roles.map((r) => r.role),
  };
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

const productSchema = z
  .object({
    id: z.string(),
    productName: z.string(),
    unitPrice: z.number(),
    discountedPrice: z.number().nullish(),
    unit: z.string(),
    images: z.array(z.string()).optional().default([]),
    quantity: z.number().optional(),
    category: z.object({ id: z.string(), name: z.string() }).passthrough().nullish(),
    latestMarketPrices: z.array(marketPriceSchema).optional().default([]),
  })
  .passthrough();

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
): Promise<{ products: FbProduct[]; totalPages: number }> {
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
  return { products: res.data, totalPages: res.pagination?.totalPages ?? 1 };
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

/** Active payment methods (public list). */
export async function fbPaymentMethods(): Promise<{ id: string; name: string }[]> {
  const res = await fbRequest('/payment-method/active', { schema: paymentMethodsSchema });
  return res.data.map((m) => ({ id: m.id, name: m.name }));
}

// ── Cart ───────────────────────────────────────────────────────────────────────

const cartItemSchema = z
  .object({
    id: z.string(),
    productId: z.string(),
    quantity: z.number(),
    unitPrice: z.number(),
    subtotal: z.number(),
    product: z.object({ productName: z.string(), unit: z.string() }).passthrough(),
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
    })
    .passthrough(),
});

export interface FbCheckoutResult {
  order: FbOrder | null;
  /** Payment page to open, when the payment method needs one. */
  redirectUrl: string | null;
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
    billingPhone?: string;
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
  return { order: res.data.order ?? null, redirectUrl: res.data.redirectUrl ?? null };
}

/** The restaurant's orders, newest first. */
export async function fbListOrders(token: string, page = 1): Promise<FbOrder[]> {
  const res = await fbRequest(`${MOBILE}/orders`, {
    token,
    query: { page },
    schema: z.object({ data: z.array(orderSchema) }),
  });
  return res.data;
}
