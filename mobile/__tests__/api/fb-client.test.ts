import {
  FbError,
  fbAffiliateAccount,
  fbCheckout,
  fbCheckoutStatus,
  fbGetOrder,
  FbPaymentFailed,
  fbErrorKind,
  fbErrorMessageKey,
  fbIdentifierField,
  stripFbInternalFields,
  fbIsUnverified,
  fbListProducts,
  fbLogin,
  fbRegister,
  fbResendOtp,
  fbVerifyOtp,
} from '@/api/fb-client';
import { fbTokenExpired } from '@/features/food-bundles/fb-session';

jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
  deleteItemAsync: jest.fn(),
}));

jest.mock('@/api/config', () => ({
  FB_API_BASE_URL: 'https://fb.test',
  isFoodBundlesConfigured: () => true,
}));

interface FakeResponse {
  ok: boolean;
  status: number;
  json: () => Promise<unknown>;
}

function respond(status: number, body: unknown): FakeResponse {
  return { ok: status >= 200 && status < 300, status, json: () => Promise.resolve(body) };
}

const fetchMock = jest.fn<Promise<FakeResponse>, [string, RequestInit]>();

beforeEach(() => {
  fetchMock.mockReset();
  global.fetch = fetchMock as unknown as typeof fetch;
});

describe('fbErrorKind', () => {
  it.each([
    [401, 'auth'],
    [403, 'forbidden'],
    [404, 'not_found'],
    [400, 'bad_request'],
    [422, 'bad_request'],
    [500, 'server'],
    [503, 'server'],
  ])('maps %i to %s', (status, kind) => {
    expect(fbErrorKind(status)).toBe(kind);
  });
});

describe('fbErrorMessageKey', () => {
  it('uses the error kind', () => {
    expect(fbErrorMessageKey(new FbError('network'))).toBe('foodBundles.errors.network');
  });

  it('falls back to server for unknown errors', () => {
    expect(fbErrorMessageKey(new Error('boom'))).toBe('foodBundles.errors.server');
  });
});

const loginBody = {
  token: 'tok',
  data: { user: { id: 'u1' }, activeRole: 'RESTAURANT', roles: [{ role: 'AFFILIATOR' }] },
};

describe('fbLogin', () => {
  it('sends a phone number as phone and maps the session', async () => {
    fetchMock.mockResolvedValue(respond(200, loginBody));
    const session = await fbLogin(' +250788000000 ', 'pw');
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('https://fb.test/login');
    expect(JSON.parse(String(init.body))).toEqual({ phone: '+250788000000', password: 'pw' });
    expect(session).toEqual({
      token: 'tok',
      accountId: 'u1',
      name: null,
      role: 'RESTAURANT',
      roles: ['AFFILIATOR'],
    });
  });

  it('sends an email as email and a short code as tin', async () => {
    fetchMock.mockResolvedValue(respond(200, loginBody));
    await fbLogin('chef@example.com', 'pw');
    await fbLogin('123456', 'pw');
    expect(JSON.parse(String(fetchMock.mock.calls[0]![1].body))).toHaveProperty('email');
    expect(JSON.parse(String(fetchMock.mock.calls[1]![1].body))).toHaveProperty('tin');
  });

  it('turns a 401 into an auth error and keeps the server text out of the message', async () => {
    fetchMock.mockResolvedValue(respond(401, { message: 'Invalid credentials' }));
    await expect(fbLogin('chef@example.com', 'bad')).rejects.toMatchObject({
      kind: 'auth',
      status: 401,
      serverMessage: 'Invalid credentials',
    });
  });

  it('reports a malformed reply', async () => {
    fetchMock.mockResolvedValue(respond(200, { token: '' }));
    await expect(fbLogin('chef@example.com', 'pw')).rejects.toMatchObject({ kind: 'malformed' });
  });

  it('reports a network failure', async () => {
    fetchMock.mockRejectedValue(new TypeError('Network request failed'));
    await expect(fbLogin('chef@example.com', 'pw')).rejects.toMatchObject({ kind: 'network' });
  });
});

describe('fbListProducts', () => {
  it('sends the bearer token and query, and parses market prices', async () => {
    fetchMock.mockResolvedValue(
      respond(200, {
        data: [
          {
            id: 'p1',
            productName: 'Tomatoes',
            unitPrice: 1200,
            discountedPrice: null,
            unit: 'kg',
            images: [],
            latestMarketPrices: [
              {
                marketPrice: 1500,
                recordedDate: '2026-12-01T00:00:00.000Z',
                market: { name: 'Kimironko' },
              },
            ],
          },
        ],
        pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
      }),
    );
    const res = await fbListProducts('tok', { search: 'tom', page: 1 });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('https://fb.test/mobile/restaurant/products?search=tom&page=1');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer tok');
    expect(res.totalPages).toBe(1);
    expect(res.products[0]?.latestMarketPrices[0]?.marketPrice).toBe(1500);
  });
});

describe('fbAffiliateAccount', () => {
  it('returns the restaurant name and id and the permissions', async () => {
    fetchMock.mockResolvedValue(
      respond(200, {
        data: {
          name: 'Chef Ana',
          restaurant: { id: 'r1', name: 'Chez Lando', email: null },
          permissions: ['orders.place'],
        },
      }),
    );
    const account = await fbAffiliateAccount('tok', 'a 1');
    expect(fetchMock.mock.calls[0]![0]).toBe('https://fb.test/affiliators/a%201');
    expect(account).toEqual({
      name: 'Chef Ana',
      restaurantName: 'Chez Lando',
      restaurantId: 'r1',
      permissions: ['orders.place'],
    });
  });
});

// Register, verify-otp and resend-otp send a real SMS on Food Bundles: these tests only
// ever talk to the mocked fetch above.
describe('new restaurant account', () => {
  const form = {
    name: 'Food Court',
    email: 'kitchen@example.com',
    phone: '+250788000000',
    tin: '123456789',
    password: 'secret-pass',
  };

  it('registers a RESTAURANT and returns no token', async () => {
    fetchMock.mockResolvedValue(
      respond(201, { success: true, data: { id: 'r1', name: 'Food Court', verified: false } }),
    );
    await expect(fbRegister(form)).resolves.toEqual({ accountId: 'r1' });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('https://fb.test/mobile/restaurant/register');
    expect(init.method).toBe('POST');
    expect(JSON.parse(String(init.body))).toEqual({ ...form, role: 'RESTAURANT' });
  });

  it('passes a register refusal on as a bad request with the server text', async () => {
    fetchMock.mockResolvedValue(
      respond(400, { success: false, message: 'A restaurant with this TIN already exists' }),
    );
    await expect(fbRegister(form)).rejects.toMatchObject({
      kind: 'bad_request',
      serverMessage: 'A restaurant with this TIN already exists',
    });
  });

  it('verifies the code and returns the restaurant session', async () => {
    fetchMock.mockResolvedValue(
      respond(200, {
        success: true,
        token: 'tok-new',
        data: { id: 'r1', name: 'Food Court', customerTypeId: null },
      }),
    );
    const session = await fbVerifyOtp('+250788000000', '123456');
    expect(fetchMock.mock.calls[0]![0]).toBe('https://fb.test/mobile/restaurant/verify-otp');
    expect(JSON.parse(String(fetchMock.mock.calls[0]![1].body))).toEqual({
      phone: '+250788000000',
      otp: '123456',
    });
    expect(session).toEqual({
      token: 'tok-new',
      accountId: 'r1',
      name: 'Food Court',
      role: 'RESTAURANT',
      roles: [],
      customerTypeId: null,
    });
  });

  it('reports a wrong code as a bad request', async () => {
    fetchMock.mockResolvedValue(respond(400, { message: 'Invalid or expired OTP' }));
    await expect(fbVerifyOtp('+250788000000', '000000')).rejects.toMatchObject({
      kind: 'bad_request',
    });
  });

  it('asks for a new code', async () => {
    fetchMock.mockResolvedValue(respond(200, { success: true, message: 'sent' }));
    await fbResendOtp('+250788000000');
    expect(fetchMock.mock.calls[0]![0]).toBe('https://fb.test/mobile/restaurant/resend-otp');
  });
});

describe('sign-in details', () => {
  it('sends a 9-digit number as a TIN and a 10-digit number as a phone', () => {
    expect(fbIdentifierField('123456789')).toBe('tin');
    expect(fbIdentifierField('0788000000')).toBe('phone');
    expect(fbIdentifierField('+250788000000')).toBe('phone');
    expect(fbIdentifierField('a@b.rw')).toBe('email');
  });

  it("keeps a restaurant's customer type from the login reply", async () => {
    fetchMock.mockResolvedValue(
      respond(200, {
        token: 'tok',
        data: {
          user: { id: 'r1', name: 'Food Court', customerTypeId: 'ct-1' },
          activeRole: 'RESTAURANT',
        },
      }),
    );
    await expect(fbLogin('a@b.rw', 'pw')).resolves.toMatchObject({ customerTypeId: 'ct-1' });
  });

  it('recognises an account whose phone is not verified yet', () => {
    expect(
      fbIsUnverified(new FbError('auth', { serverMessage: 'Your account is not verified yet.' })),
    ).toBe(true);
    expect(fbIsUnverified(new FbError('auth', { serverMessage: 'Invalid password' }))).toBe(false);
  });
});

describe('fbTokenExpired', () => {
  const token = (payload: object) =>
    `h.${btoa(JSON.stringify(payload)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_')}.s`;
  const now = Date.UTC(2026, 11, 15, 12);

  it('is expired after exp (24 h Food Bundles tokens)', () => {
    expect(fbTokenExpired(token({ id: 'r1', exp: now / 1000 - 10 }), now)).toBe(true);
    expect(fbTokenExpired(token({ id: 'r1', exp: now / 1000 + 3600 }), now)).toBe(false);
  });

  it('does not treat an unreadable token as expired', () => {
    expect(fbTokenExpired('not-a-jwt', now)).toBe(false);
  });
});

describe("Food Bundles' purchase price", () => {
  it('is removed at any depth', () => {
    expect(
      stripFbInternalFields({
        data: [
          { id: 'p', purchasePrice: 700, customerTypePrices: [{ price: 900, purchasePrice: 600 }] },
        ],
      }),
    ).toEqual({ data: [{ id: 'p', customerTypePrices: [{ price: 900 }] }] });
  });

  it('never reaches the app from the products list', async () => {
    fetchMock.mockResolvedValue(
      respond(200, {
        data: [
          {
            id: 'p1',
            productName: 'Rice',
            unitPrice: 1000,
            purchasePrice: 700,
            unit: 'kg',
            customerTypePrices: [
              { price: 900, purchasePrice: 600, customerType: { id: 'c', name: 'Restaurant' } },
            ],
          },
        ],
      }),
    );
    const { products } = await fbListProducts(null);
    expect(JSON.stringify(products)).not.toContain('purchasePrice');
  });
});

describe('checkout, status and order (R5, mocked: never a real order)', () => {
  const body = { cartId: 'c1', paymentMethodId: 'pm-card', paymentMethod: 'CARD' };

  it('returns the order, the payment link and the payment state', async () => {
    fetchMock.mockResolvedValueOnce(
      respond(200, {
        data: {
          success: true,
          status: 'pending',
          redirectUrl: 'https://checkout.flutterwave.com/pay/x',
          order: { id: 'o1', orderNumber: 'FB-12', totalAmount: 21000, status: 'PENDING' },
        },
      }),
    );
    const result = await fbCheckout('tok', body);
    expect(result.order?.orderNumber).toBe('FB-12');
    expect(result.redirectUrl).toBe('https://checkout.flutterwave.com/pay/x');
    expect(result.paymentState).toBe('pending');
    expect(fetchMock.mock.calls[0]![0]).toBe('https://fb.test/mobile/restaurant/checkouts');
  });

  it("treats Mobile Money's empty link as no link", async () => {
    fetchMock.mockResolvedValueOnce(
      respond(200, { data: { success: true, status: 'pending', redirectUrl: '', order: null } }),
    );
    expect((await fbCheckout('tok', body)).redirectUrl).toBeNull();
  });

  it('turns a 200 with success:false into FbPaymentFailed (never an order)', async () => {
    fetchMock.mockResolvedValueOnce(
      respond(200, { data: { success: false, error: 'Invalid phone number format' } }),
    );
    const error = await fbCheckout('tok', body).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(FbPaymentFailed);
    expect((error as FbPaymentFailed).serverMessage).toBe('Invalid phone number format');
  });

  it('reads the status endpoint', async () => {
    fetchMock.mockResolvedValueOnce(
      respond(200, {
        success: true,
        data: {
          orderId: 'o1',
          orderNumber: 'FB-12',
          paymentStatus: 'COMPLETED',
          orderStatus: 'CONFIRMED',
          totalAmount: 21000,
          updatedAt: '2026-12-15T10:00:00Z',
        },
      }),
    );
    const status = await fbCheckoutStatus('tok', 'o1');
    expect(status).toEqual({
      orderId: 'o1',
      orderNumber: 'FB-12',
      paymentStatus: 'COMPLETED',
      orderStatus: 'CONFIRMED',
      totalAmount: 21000,
    });
    expect(fetchMock.mock.calls[0]![0]).toBe(
      'https://fb.test/mobile/restaurant/checkouts/o1/status',
    );
  });

  it('reads an order with its lines and strips the purchase price of nested products', async () => {
    fetchMock.mockResolvedValueOnce(
      respond(200, {
        data: {
          id: 'o1',
          orderNumber: 'FB-12',
          totalAmount: 21000,
          status: 'PREPARING',
          paymentStatus: 'COMPLETED',
          paymentMethod: 'CARD',
          deliveryFee: 3000,
          redirectUrl: '',
          orderItems: [
            { productName: 'Tomatoes', quantity: 5, unit: 'kg', unitPrice: 1200, subtotal: 6000 },
          ],
          cart: { cartItems: [{ product: { productName: 'Tomatoes', purchasePrice: 800 } }] },
        },
      }),
    );
    const order = await fbGetOrder('tok', 'o1');
    expect(order.items).toEqual([{ name: 'Tomatoes', quantity: 5, unit: 'kg', subtotal: 6000 }]);
    expect(order.redirectUrl).toBeNull();
    expect(order.deliveryFee).toBe(3000);
    expect(JSON.stringify(order)).not.toContain('purchasePrice');
  });
});
