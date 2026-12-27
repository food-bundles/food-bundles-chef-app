/**
 * Device bug B1: the app asked for a new SMS code almost every morning.
 *
 * The start gate sends two calls at once; after an hour both get 401. Each refreshed on its own
 * with the same refresh token, the server rotated it on the first and refused the second, and
 * the app signed out. A network error during a refresh signed out as well.
 */
import { ApiError } from '@/api/errors';
import { request, setTokenProvider, type TokenProvider } from '@/api/http-client';

// jest.mock calls are hoisted above these imports by babel-jest.
jest.mock('@/api/config', () => ({ API_BASE_URL: 'https://api.test', REQUEST_TIMEOUT_MS: 1000 }));

interface Tokens {
  access: string | null;
  refresh: string | null;
}

interface FakeServer {
  /** The access token the server accepts. */
  valid: string;
  /** Answer of POST /auth/token/refresh. */
  refresh: () => Response | Promise<Response>;
  /** Answer of the call once it carries the valid token. */
  ok: (path: string) => Response;
  refreshCalls: number;
}

function json(status: number, body: unknown): Response {
  return new Response(status === 204 ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

let tokens: Tokens;
let server: FakeServer;
let authFailures: number;
/** Runs inside a call, before the server answers it (to simulate another call's refresh). */
let duringCall: ((path: string) => void) | null;

const provider: TokenProvider = {
  getAccessToken: async () => tokens.access,
  getRefreshToken: async () => tokens.refresh,
  onTokensRefreshed: async (access, refresh) => {
    tokens = { access, refresh };
  },
  onAuthFailure: async () => {
    authFailures += 1;
    tokens = { access: null, refresh: null };
  },
};

beforeEach(() => {
  tokens = { access: 'old-access', refresh: 'refresh-1' };
  authFailures = 0;
  duringCall = null;
  server = {
    valid: 'new-access',
    refresh: async () => {
      await wait(10);
      return json(200, { access_token: 'new-access', refresh_token: 'refresh-2' });
    },
    ok: (path) => json(200, { path }),
    refreshCalls: 0,
  };
  setTokenProvider(provider);
  global.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const path = String(input).replace('https://api.test', '');
    if (path === '/auth/token/refresh') {
      server.refreshCalls += 1;
      return server.refresh();
    }
    const auth = new Headers(init?.headers).get('Authorization');
    duringCall?.(path);
    return auth === `Bearer ${server.valid}` ? server.ok(path) : json(401, {});
  };
});

describe('one refresh at a time', () => {
  it('two calls answered 401 at once share one refresh and both succeed', async () => {
    const [me, kitchens] = await Promise.all([
      request<{ path: string }>('/auth/me'),
      request<{ path: string }>('/kitchens'),
    ]);
    expect(me.path).toBe('/auth/me');
    expect(kitchens.path).toBe('/kitchens');
    expect(server.refreshCalls).toBe(1);
    expect(tokens).toEqual({ access: 'new-access', refresh: 'refresh-2' });
    expect(authFailures).toBe(0);
  });

  it('uses a token another call refreshed meanwhile, without refreshing again', async () => {
    duringCall = () => {
      tokens = { access: 'new-access', refresh: 'refresh-2' };
      duringCall = null;
    };
    await expect(request('/auth/me')).resolves.toEqual({ path: '/auth/me' });
    expect(server.refreshCalls).toBe(0);
  });

  it('returns nothing for 204 after the refresh', async () => {
    server.ok = () => json(204, null);
    await expect(request('/kitchens/k1', { method: 'DELETE' })).resolves.toBeUndefined();
  });
});

describe('signing out only when the server refuses the session', () => {
  it('a refused refresh signs out once, even with two calls waiting', async () => {
    server.refresh = () => json(401, { error: { code: 'UNAUTHORIZED', message: 'revoked' } });
    const results = await Promise.allSettled([request('/auth/me'), request('/kitchens')]);
    for (const result of results) {
      expect(result).toMatchObject({
        status: 'rejected',
        reason: expect.objectContaining({ kind: 'auth' }),
      });
      if (result.status === 'rejected') expect(result.reason).toBeInstanceOf(ApiError);
    }
    expect(server.refreshCalls).toBe(1);
    expect(authFailures).toBe(1);
  });

  it('no connection during the refresh keeps the chef signed in', async () => {
    server.refresh = () => {
      throw new TypeError('Network request failed');
    };
    await expect(request('/auth/me')).rejects.toMatchObject({ kind: 'transport' });
    expect(authFailures).toBe(0);
    expect(tokens.refresh).toBe('refresh-1');
  });

  it('a server error during the refresh keeps the chef signed in', async () => {
    server.refresh = () => json(503, { error: { code: 'INTERNAL_ERROR', message: 'down' } });
    await expect(request('/auth/me')).rejects.toMatchObject({ kind: 'server' });
    expect(authFailures).toBe(0);
  });

  it("the retried call's own error does not sign out", async () => {
    server.ok = () => json(409, { error: { code: 'CONFLICT', message: 'changed' } });
    await expect(request('/kitchens', { method: 'POST', body: {} })).rejects.toMatchObject({
      kind: 'conflict',
    });
    expect(authFailures).toBe(0);
  });

  it('a freshly refreshed token that is refused too signs out', async () => {
    server.valid = 'never-accepted';
    await expect(request('/auth/me')).rejects.toMatchObject({ kind: 'auth' });
    expect(authFailures).toBe(1);
  });

  it('no refresh token on the phone signs out', async () => {
    tokens = { access: 'old-access', refresh: null };
    await expect(request('/auth/me')).rejects.toMatchObject({ kind: 'auth' });
    expect(server.refreshCalls).toBe(0);
    expect(authFailures).toBe(1);
  });
});

describe('a chef server that sends no new refresh token (security hardening S9)', () => {
  it('keeps the current refresh token and goes on with the new access token', async () => {
    server.refresh = async () => json(200, { access_token: 'new-access', token_type: 'bearer' });
    await expect(request('/auth/me')).resolves.toEqual({ path: '/auth/me' });
    expect(tokens).toEqual({ access: 'new-access', refresh: 'refresh-1' });
    expect(authFailures).toBe(0);
  });

  it('with no refresh token at all, two calls answered 401 sign out once', async () => {
    tokens = { access: 'old-access', refresh: null };
    const results = await Promise.allSettled([request('/auth/me'), request('/kitchens')]);
    expect(results.map((r) => r.status)).toEqual(['rejected', 'rejected']);
    expect(server.refreshCalls).toBe(0);
    expect(authFailures).toBe(1);
  });
});
