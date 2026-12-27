/**
 * Security hardening S2.4: every chef server request says which app version and platform sent
 * it, and a 426 answer (this version is no longer accepted) opens "Update required" without
 * signing the chef out.
 */
import { reportServerStatus, setUpgradeRequiredHandler } from '@/api/app-version-gate';
import { ApiError } from '@/api/errors';
import { request, setTokenProvider, type TokenProvider } from '@/api/http-client';
import { appClientHeaders, appPlatform } from '@/lib/app-client';

// jest.mock calls are hoisted above these imports by babel-jest.
jest.mock('@/api/config', () => ({ API_BASE_URL: 'https://api.test', REQUEST_TIMEOUT_MS: 1000 }));
jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { version: '1.0.1' } },
}));

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

let tokens: { access: string | null; refresh: string | null };
let authFailures: number;
let upgradeCalls: number;
/** Headers of every request the fake server received, by path. */
let seen: { path: string; headers: Headers }[];
let answer: (path: string, headers: Headers) => Response;

const provider: TokenProvider = {
  getAccessToken: async () => tokens.access,
  getRefreshToken: async () => tokens.refresh,
  onTokensRefreshed: async (access, refresh) => {
    tokens = { access, refresh };
  },
  onAuthFailure: async () => {
    authFailures += 1;
  },
};

beforeEach(() => {
  tokens = { access: 'access-1', refresh: 'refresh-1' };
  authFailures = 0;
  upgradeCalls = 0;
  seen = [];
  answer = (path) => json(200, { path });
  setTokenProvider(provider);
  setUpgradeRequiredHandler(() => {
    upgradeCalls += 1;
  });
  global.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const path = String(input).replace('https://api.test', '');
    const headers = new Headers(init?.headers);
    seen.push({ path, headers });
    return answer(path, headers);
  };
});

afterAll(() => setUpgradeRequiredHandler(null));

describe('app headers', () => {
  it('builds the version and platform headers, without a version it cannot read', () => {
    expect(appClientHeaders('1.0.1', 'android')).toEqual({
      'X-App-Version': '1.0.1',
      'X-App-Platform': 'android',
    });
    expect(appClientHeaders('', 'ios')).toEqual({ 'X-App-Platform': 'ios' });
  });

  it('names only known platforms', () => {
    expect(appPlatform('android')).toBe('android');
    expect(appPlatform('ios')).toBe('ios');
    expect(appPlatform('windows')).toBe('other');
  });

  it('sends them with every request, next to the sign-in token', async () => {
    await request('/kitchens');
    const headers = seen[0]?.headers;
    expect(headers?.get('X-App-Version')).toBe('1.0.1');
    expect(headers?.get('X-App-Platform')).toBe(appPlatform());
    expect(headers?.get('Authorization')).toBe('Bearer access-1');
  });

  it('sends them with the token refresh too', async () => {
    answer = (path, headers) => {
      if (path === '/auth/token/refresh') {
        return json(200, { access_token: 'access-2', refresh_token: 'refresh-2' });
      }
      return headers.get('Authorization') === 'Bearer access-2' ? json(200, {}) : json(401, {});
    };
    await request('/kitchens');
    const refresh = seen.find((s) => s.path === '/auth/token/refresh');
    expect(refresh?.headers.get('X-App-Version')).toBe('1.0.1');
    expect(refresh?.headers.get('X-App-Platform')).toBe(appPlatform());
  });
});

describe('426 Upgrade Required', () => {
  it('opens "Update required" and keeps the chef signed in', async () => {
    answer = () => json(426, { error: { code: 'UPGRADE_REQUIRED', message: 'Update the app.' } });
    const error = await request('/kitchens').catch((e: unknown) => e);
    if (!(error instanceof ApiError)) throw new Error('expected an ApiError');
    expect(error.status).toBe(426);
    expect(error.errorCode).toBe('UPGRADE_REQUIRED');
    expect(upgradeCalls).toBe(1);
    expect(authFailures).toBe(0);
  });

  it('a 426 to the token refresh does not sign the chef out either', async () => {
    answer = (path) =>
      path === '/auth/token/refresh'
        ? json(426, { error: { code: 'UPGRADE_REQUIRED', message: 'Update the app.' } })
        : json(401, {});
    await expect(request('/kitchens')).rejects.toBeInstanceOf(ApiError);
    expect(upgradeCalls).toBe(1);
    expect(authFailures).toBe(0);
    expect(tokens.refresh).toBe('refresh-1');
  });

  it('other answers do nothing', () => {
    for (const status of [200, 400, 401, 404, 429, 500, 503]) reportServerStatus(status);
    expect(upgradeCalls).toBe(0);
  });
});
