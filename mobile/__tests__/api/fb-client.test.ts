import {
  FbError,
  fbAffiliateAccount,
  fbErrorKind,
  fbErrorMessageKey,
  fbListProducts,
  fbLogin,
} from '@/api/fb-client';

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
