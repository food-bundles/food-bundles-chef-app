/**
 * Session store tests.
 *
 * expo-secure-store is mocked so tests run in Node (no native module needed).
 * We test: JWT decode, token expiry logic, signIn/signOut, initSession restore,
 * and the TokenProvider adapter methods.
 */
import { ApiError } from '@/api/errors';
import { useRememberedChef } from '@/features/authentication/remembered-chef';
import { useInactivityStore } from '@/store/inactivity-store';

// jest.mock must appear before imports — Jest hoists it to the top at runtime.
// eslint-disable-next-line import/first
const mockStore: Record<string, string> = {};
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn((key: string) => Promise.resolve(mockStore[key] ?? null)),
  setItemAsync: jest.fn((key: string, value: string) => {
    mockStore[key] = value;
    return Promise.resolve();
  }),
  deleteItemAsync: jest.fn((key: string) => {
    delete mockStore[key];
    return Promise.resolve();
  }),
}));

// eslint-disable-next-line import/first
import * as SecureStore from 'expo-secure-store';
// eslint-disable-next-line import/first
import { useSessionStore, sessionTokenProvider } from '@/store/session-store';

// Sign-out tells the server (device bug B1); never a real request in tests.
jest.mock('@/api/auth-api', () => ({ logout: jest.fn(() => Promise.resolve()) }));
const authApi = jest.requireMock<{ logout: jest.Mock }>('@/api/auth-api');

// ── JWT helpers ──────────────────────────────────────────────────────────────

function makeJwt(payload: object): string {
  const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = btoa(JSON.stringify(payload));
  return `${header}.${body}.fakesig`;
}

const CHEF_ID = '00000000-0000-0000-0000-000000000001';

function validAccessToken(overrides: object = {}): string {
  return makeJwt({
    sub: CHEF_ID,
    exp: Math.floor(Date.now() / 1000) + 3600,
    type: 'access',
    ...overrides,
  });
}

function expiredAccessToken(): string {
  return makeJwt({
    sub: CHEF_ID,
    exp: Math.floor(Date.now() / 1000) - 100,
    type: 'access',
  });
}

function validRefreshToken(overrides: object = {}): string {
  return makeJwt({
    sub: CHEF_ID,
    exp: Math.floor(Date.now() / 1000) + 86400,
    type: 'refresh',
    ...overrides,
  });
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function resetStore() {
  // Clear mock storage
  Object.keys(mockStore).forEach((k) => delete mockStore[k]);
  // Reset store to initial state
  useSessionStore.setState({
    chef: null,
    isAuthenticated: false,
    isRestoring: true,
    sessionSource: null,
  });
  useRememberedChef.setState({ chef: null, hasHydrated: false });
  useInactivityStore.setState({ isLocked: false, lockedFromPath: null });
  jest.clearAllMocks();
}

// ── Tests ────────────────────────────────────────────────────────────────────

describe('useSessionStore.signIn', () => {
  beforeEach(resetStore);

  it('sets isAuthenticated and chef after signIn', async () => {
    await useSessionStore.getState().signIn({
      accessToken: validAccessToken(),
      refreshToken: validRefreshToken(),
      chef: { id: CHEF_ID, phoneNumber: '+250788000001', name: 'Alice', country: null },
    });

    const state = useSessionStore.getState();
    expect(state.isAuthenticated).toBe(true);
    expect(state.chef?.id).toBe(CHEF_ID);
    expect(state.chef?.name).toBe('Alice');
  });

  it('persists tokens to SecureStore', async () => {
    const at = validAccessToken();
    const rt = validRefreshToken();
    await useSessionStore.getState().signIn({
      accessToken: at,
      refreshToken: rt,
      chef: { id: CHEF_ID, phoneNumber: '+250788000001', name: null, country: null },
    });

    expect(SecureStore.setItemAsync).toHaveBeenCalledWith('fb.chef.access_token', at);
    expect(SecureStore.setItemAsync).toHaveBeenCalledWith('fb.chef.refresh_token', rt);
  });
});

describe('useSessionStore.signOut', () => {
  beforeEach(resetStore);

  it('clears isAuthenticated and chef', async () => {
    await useSessionStore.getState().signIn({
      accessToken: validAccessToken(),
      refreshToken: validRefreshToken(),
      chef: { id: CHEF_ID, phoneNumber: '+250788000001', name: null, country: null },
    });

    await useSessionStore.getState().signOut();

    const state = useSessionStore.getState();
    expect(state.isAuthenticated).toBe(false);
    expect(state.chef).toBeNull();
  });

  it('deletes tokens from SecureStore on signOut', async () => {
    mockStore['fb.chef.access_token'] = validAccessToken();
    mockStore['fb.chef.refresh_token'] = validRefreshToken();

    await useSessionStore.getState().signOut();

    expect(SecureStore.deleteItemAsync).toHaveBeenCalledWith('fb.chef.access_token');
    expect(SecureStore.deleteItemAsync).toHaveBeenCalledWith('fb.chef.refresh_token');
  });
});

describe('useSessionStore.initSession', () => {
  beforeEach(resetStore);

  it('restores session when valid tokens exist in SecureStore', async () => {
    mockStore['fb.chef.access_token'] = validAccessToken();
    mockStore['fb.chef.refresh_token'] = validRefreshToken();

    await useSessionStore.getState().initSession();

    const state = useSessionStore.getState();
    expect(state.isAuthenticated).toBe(true);
    expect(state.chef?.id).toBe(CHEF_ID);
    expect(state.isRestoring).toBe(false);
  });

  it('does not restore session when no tokens exist', async () => {
    await useSessionStore.getState().initSession();

    const state = useSessionStore.getState();
    expect(state.isAuthenticated).toBe(false);
    expect(state.isRestoring).toBe(false);
  });

  it('does not restore session when both tokens are expired', async () => {
    mockStore['fb.chef.access_token'] = expiredAccessToken();
    mockStore['fb.chef.refresh_token'] = makeJwt({
      sub: CHEF_ID,
      exp: Math.floor(Date.now() / 1000) - 100,
      type: 'refresh',
    });

    await useSessionStore.getState().initSession();

    const state = useSessionStore.getState();
    expect(state.isAuthenticated).toBe(false);
    expect(state.isRestoring).toBe(false);
  });

  it('still restores session when access token is expired but refresh token is valid', async () => {
    // http-client will transparently refresh on first API call
    mockStore['fb.chef.access_token'] = expiredAccessToken();
    mockStore['fb.chef.refresh_token'] = validRefreshToken();

    await useSessionStore.getState().initSession();

    const state = useSessionStore.getState();
    expect(state.isAuthenticated).toBe(true);
    expect(state.isRestoring).toBe(false);
  });

  it('sets isRestoring to false even if SecureStore throws', async () => {
    (SecureStore.getItemAsync as jest.Mock).mockRejectedValueOnce(new Error('keychain error'));

    await useSessionStore.getState().initSession();

    expect(useSessionStore.getState().isRestoring).toBe(false);
  });
});

describe('useSessionStore.onTokensRefreshed', () => {
  beforeEach(resetStore);

  it('persists new tokens and updates chef id', async () => {
    await useSessionStore.getState().signIn({
      accessToken: expiredAccessToken(),
      refreshToken: validRefreshToken(),
      chef: { id: CHEF_ID, phoneNumber: '+250788000001', name: null, country: null },
    });

    const newAt = validAccessToken();
    const newRt = validRefreshToken();
    await useSessionStore.getState().onTokensRefreshed(newAt, newRt);

    expect(SecureStore.setItemAsync).toHaveBeenCalledWith('fb.chef.access_token', newAt);
    expect(SecureStore.setItemAsync).toHaveBeenCalledWith('fb.chef.refresh_token', newRt);
    expect(useSessionStore.getState().isAuthenticated).toBe(true);
  });
});

describe('sessionTokenProvider', () => {
  beforeEach(resetStore);

  it('getAccessToken reads from SecureStore', async () => {
    const at = validAccessToken();
    mockStore['fb.chef.access_token'] = at;
    expect(await sessionTokenProvider.getAccessToken()).toBe(at);
  });

  it('getRefreshToken reads from SecureStore', async () => {
    const rt = validRefreshToken();
    mockStore['fb.chef.refresh_token'] = rt;
    expect(await sessionTokenProvider.getRefreshToken()).toBe(rt);
  });

  it('onAuthFailure clears the session', async () => {
    await useSessionStore.getState().signIn({
      accessToken: validAccessToken(),
      refreshToken: validRefreshToken(),
      chef: { id: CHEF_ID, phoneNumber: '+250788000001', name: null, country: null },
    });

    await sessionTokenProvider.onAuthFailure();

    expect(useSessionStore.getState().isAuthenticated).toBe(false);
  });
});

describe('updateChef (round 3, R2)', () => {
  it('keeps the photo when only the name is updated for the same chef', () => {
    useSessionStore.setState({
      chef: {
        id: CHEF_ID,
        phoneNumber: '',
        name: 'Ana',
        country: 'RW',
        photoUrl: 'https://x/a.jpg',
      },
    });
    useSessionStore
      .getState()
      .updateChef({ id: CHEF_ID, phoneNumber: '', name: 'Ana B', country: 'RW' });
    expect(useSessionStore.getState().chef).toEqual({
      id: CHEF_ID,
      phoneNumber: '',
      name: 'Ana B',
      country: 'RW',
      photoUrl: 'https://x/a.jpg',
    });
  });

  it('replaces everything for a different chef', () => {
    useSessionStore.setState({
      chef: {
        id: CHEF_ID,
        phoneNumber: '',
        name: 'Ana',
        country: 'RW',
        photoUrl: 'https://x/a.jpg',
      },
    });
    useSessionStore
      .getState()
      .updateChef({ id: 'other', phoneNumber: '', name: 'Bo', country: null });
    expect(useSessionStore.getState().chef?.photoUrl).toBeUndefined();
  });

  it('clears the photo when null is sent', () => {
    useSessionStore.setState({
      chef: {
        id: CHEF_ID,
        phoneNumber: '',
        name: 'Ana',
        country: 'RW',
        photoUrl: 'https://x/a.jpg',
      },
    });
    useSessionStore.getState().updateChef({
      id: CHEF_ID,
      phoneNumber: '',
      name: 'Ana',
      country: 'RW',
      photoUrl: null,
    });
    expect(useSessionStore.getState().chef?.photoUrl).toBeNull();
  });
});

describe('a returning chef on this phone (device bug B1)', () => {
  beforeEach(resetStore);

  const signInAlice = () =>
    useSessionStore.getState().signIn({
      accessToken: validAccessToken(),
      refreshToken: validRefreshToken(),
      chef: { id: CHEF_ID, phoneNumber: '+250788000456', name: 'Alice Uwase', country: 'RW' },
    });

  it('says how the session started', async () => {
    mockStore['fb.chef.access_token'] = validAccessToken();
    mockStore['fb.chef.refresh_token'] = validRefreshToken();
    await useSessionStore.getState().initSession();
    expect(useSessionStore.getState().sessionSource).toBe('restored');

    await signInAlice();
    expect(useSessionStore.getState().sessionSource).toBe('signed-in');

    await useSessionStore.getState().signOut();
    expect(useSessionStore.getState().sessionSource).toBeNull();
  });

  it('sign-out tells the server to revoke this sign-in', async () => {
    await signInAlice();
    const refreshToken = mockStore['fb.chef.refresh_token'];
    await useSessionStore.getState().signOut();
    expect(authApi.logout).toHaveBeenCalledWith({ refresh_token: refreshToken }, expect.anything());
  });

  it('ends the sign-in on the server before clearing the phone (security S3)', async () => {
    await signInAlice();
    let tokenOnPhoneDuringCall: string | undefined;
    authApi.logout.mockImplementationOnce(() => {
      tokenOnPhoneDuringCall = mockStore['fb.chef.refresh_token'];
      return Promise.resolve();
    });
    await useSessionStore.getState().signOut();
    expect(tokenOnPhoneDuringCall).toBeDefined();
    expect(mockStore['fb.chef.refresh_token']).toBeUndefined();
    expect(mockStore['fb.chef.pending-revoke.v1']).toBeUndefined();
  });

  it('offline: clears the phone anyway and keeps the sign-out to send later (security S3)', async () => {
    await signInAlice();
    const refreshToken = mockStore['fb.chef.refresh_token'];
    authApi.logout.mockImplementationOnce(() =>
      Promise.reject(new ApiError('transport', 'Network request failed')),
    );
    await useSessionStore.getState().signOut();
    expect(useSessionStore.getState().isAuthenticated).toBe(false);
    expect(mockStore['fb.chef.refresh_token']).toBeUndefined();
    const pending: unknown = JSON.parse(mockStore['fb.chef.pending-revoke.v1'] ?? '[]');
    expect(pending).toEqual([expect.objectContaining({ token: refreshToken })]);
  });

  it('sign-out removes the PIN', async () => {
    await signInAlice();
    mockStore[`fb.chef.passcode_hash.${CHEF_ID}`] = 'hash';
    mockStore[`fb.chef.passcode_salt.${CHEF_ID}`] = 'salt';
    await useSessionStore.getState().signOut();
    expect(mockStore[`fb.chef.passcode_hash.${CHEF_ID}`]).toBeUndefined();
    expect(mockStore[`fb.chef.passcode_salt.${CHEF_ID}`]).toBeUndefined();
  });

  it('remembers the first name and masked phone, and keeps them after sign-out', async () => {
    await signInAlice();
    expect(useRememberedChef.getState().chef).toEqual({
      chefId: CHEF_ID,
      firstName: 'Alice',
      maskedPhone: '••• ••• 456',
    });
    await useSessionStore.getState().signOut();
    expect(useRememberedChef.getState().chef?.firstName).toBe('Alice');
  });

  it('"Remove this account from this device" forgets them', async () => {
    await signInAlice();
    await useSessionStore.getState().signOut({ forgetDevice: true });
    expect(useRememberedChef.getState().chef).toBeNull();
  });

  it('a session refused by the server ends without calling the server', async () => {
    await signInAlice();
    await sessionTokenProvider.onAuthFailure();
    expect(useSessionStore.getState().isAuthenticated).toBe(false);
    expect(mockStore['fb.chef.refresh_token']).toBeUndefined();
    expect(authApi.logout).not.toHaveBeenCalled();
  });
});

describe('the PIN when the app opens (device bug B1)', () => {
  beforeEach(resetStore);

  const keepSessionOnPhone = () => {
    mockStore['fb.chef.access_token'] = validAccessToken();
    mockStore['fb.chef.refresh_token'] = validRefreshToken();
  };

  it('a session found on the phone opens behind the PIN when one is set', async () => {
    keepSessionOnPhone();
    mockStore[`fb.chef.passcode_hash.${CHEF_ID}`] = 'hash';
    await useSessionStore.getState().initSession();
    expect(useSessionStore.getState().isAuthenticated).toBe(true);
    expect(useInactivityStore.getState().isLocked).toBe(true);
  });

  it('goes straight in when no PIN is set', async () => {
    keepSessionOnPhone();
    await useSessionStore.getState().initSession();
    expect(useSessionStore.getState().isAuthenticated).toBe(true);
    expect(useInactivityStore.getState().isLocked).toBe(false);
  });

  it('a chef who just signed in with an SMS code is not asked for a PIN', async () => {
    mockStore[`fb.chef.passcode_hash.${CHEF_ID}`] = 'hash';
    await useSessionStore.getState().signIn({
      accessToken: validAccessToken(),
      refreshToken: validRefreshToken(),
      chef: { id: CHEF_ID, phoneNumber: '+250788000456', name: 'Alice', country: 'RW' },
    });
    expect(useInactivityStore.getState().isLocked).toBe(false);
  });

  it('signing out from the PIN screen leaves the app unlocked', async () => {
    keepSessionOnPhone();
    mockStore[`fb.chef.passcode_hash.${CHEF_ID}`] = 'hash';
    await useSessionStore.getState().initSession();
    await useSessionStore.getState().signOut();
    expect(useInactivityStore.getState().isLocked).toBe(false);
    expect(mockStore[`fb.chef.passcode_hash.${CHEF_ID}`]).toBeUndefined();
  });
});

describe('a chef server that sends no refresh token (security hardening S9)', () => {
  beforeEach(resetStore);

  it('still signs in, and drops a refresh token left from an earlier sign-in', async () => {
    mockStore['fb.chef.refresh_token'] = validRefreshToken({ sub: 'someone-before' });
    await useSessionStore.getState().signIn({
      accessToken: validAccessToken(),
      refreshToken: null,
      chef: { id: CHEF_ID, phoneNumber: '+250788000001', name: 'Alice', country: null },
    });

    expect(useSessionStore.getState().isAuthenticated).toBe(true);
    expect(mockStore['fb.chef.access_token']).toBeDefined();
    expect(mockStore['fb.chef.refresh_token']).toBeUndefined();
  });

  it('restores that session at launch while the access token is valid', async () => {
    mockStore['fb.chef.access_token'] = validAccessToken();

    await useSessionStore.getState().initSession();

    const state = useSessionStore.getState();
    expect(state.isAuthenticated).toBe(true);
    expect(state.chef?.id).toBe(CHEF_ID);
    expect(state.isRestoring).toBe(false);
  });

  it('asks for a new sign-in once that access token has expired, and clears it', async () => {
    mockStore['fb.chef.access_token'] = expiredAccessToken();

    await useSessionStore.getState().initSession();

    const state = useSessionStore.getState();
    expect(state.isAuthenticated).toBe(false);
    expect(state.isRestoring).toBe(false);
    expect(mockStore['fb.chef.access_token']).toBeUndefined();
  });
});
