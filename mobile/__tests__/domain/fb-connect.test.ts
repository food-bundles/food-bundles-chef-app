import { FbError } from '@/api/fb-client';
import { fbCanPlaceOrders, fbConnectStep } from '@/features/food-bundles/fb-connect';
import {
  FB_RELOGIN_KEY,
  FB_SESSION_KEY,
  fbLinkOnServer,
  fbReloginHint,
  useFbSessionStore,
  type FbLink,
} from '@/features/food-bundles/fb-session';

// This build's Food Bundles server (made up; nothing is called).
const SERVER = 'https://fb.test';
jest.mock('@/api/config', () => ({
  FB_API_BASE_URL: 'https://fb.test',
  isFoodBundlesConfigured: () => true,
}));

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

describe('fbConnectStep', () => {
  it('uses an active affiliate account', () => {
    expect(fbConnectStep('AFFILIATOR', [])).toBe('affiliate');
  });

  it('switches to the affiliate role when the person has one', () => {
    expect(fbConnectStep('RESTAURANT', ['RESTAURANT', 'AFFILIATOR'])).toBe('switch_to_affiliate');
    expect(fbConnectStep('FARMER', ['AFFILIATOR'])).toBe('switch_to_affiliate');
  });

  it("accepts the restaurant's or hotel's own account", () => {
    expect(fbConnectStep('RESTAURANT', ['RESTAURANT'])).toBe('restaurant');
    expect(fbConnectStep('HOTEL', [])).toBe('restaurant');
  });

  it('asks to be added when no role can order', () => {
    expect(fbConnectStep('FARMER', ['FARMER'])).toBe('not_affiliate');
    expect(fbConnectStep('ADMIN', [])).toBe('not_affiliate');
  });
});

describe('fbCanPlaceOrders', () => {
  it('needs orders.place for an affiliate', () => {
    expect(fbCanPlaceOrders('affiliate', ['orders.view'])).toBe(false);
    expect(fbCanPlaceOrders('affiliate', ['orders.view', 'orders.place'])).toBe(true);
  });

  it('always allows a restaurant account', () => {
    expect(fbCanPlaceOrders('restaurant', [])).toBe(true);
  });
});

const link: FbLink = {
  token: 'tok',
  accountId: 'a1',
  kind: 'affiliate',
  restaurantName: 'Chez Lando',
  permissions: ['orders.place'],
};

describe('useFbSessionStore', () => {
  beforeEach(async () => {
    await useFbSessionStore.getState().clear();
    useFbSessionStore.setState({ hasHydrated: false });
  });

  it('saves to secure storage with its server and restores on hydrate', async () => {
    await useFbSessionStore.getState().save(link);
    expect(JSON.parse(mockStore[FB_SESSION_KEY]!)).toEqual({ ...link, baseUrl: SERVER });
    useFbSessionStore.setState({ link: null, hasHydrated: false });
    await useFbSessionStore.getState().hydrate();
    expect(useFbSessionStore.getState().link).toEqual({ ...link, baseUrl: SERVER });
    expect(useFbSessionStore.getState().hasHydrated).toBe(true);
  });

  it('ignores a corrupt stored value', async () => {
    mockStore[FB_SESSION_KEY] = '{"token":1}';
    await useFbSessionStore.getState().hydrate();
    expect(useFbSessionStore.getState().link).toBeNull();
  });

  it('clears the connection on a 401 only', async () => {
    await useFbSessionStore.getState().save(link);
    expect(await useFbSessionStore.getState().handleError(new FbError('server'))).toBe(false);
    expect(useFbSessionStore.getState().link).toEqual({ ...link, baseUrl: SERVER });
    expect(await useFbSessionStore.getState().handleError(new FbError('auth'))).toBe(true);
    expect(useFbSessionStore.getState().link).toBeNull();
    expect(mockStore[FB_SESSION_KEY]).toBeUndefined();
  });
});

describe('session ended (sign in again)', () => {
  const withId: FbLink = { ...link, identifier: '0788123456' };

  beforeEach(async () => {
    await useFbSessionStore.getState().clear();
    useFbSessionStore.setState({ hasHydrated: false });
  });

  it('keeps the restaurant and identifier, never the token or a password', () => {
    const hint = fbReloginHint(withId);
    expect(hint).toEqual({ restaurantName: withId.restaurantName, identifier: '0788123456' });
    expect(JSON.stringify(hint)).not.toContain(withId.token);
  });

  it('remembers the identifier across a restart after a 401', async () => {
    await useFbSessionStore.getState().save(withId);
    await useFbSessionStore.getState().handleError(new FbError('auth'));
    expect(mockStore[FB_SESSION_KEY]).toBeUndefined();
    expect(mockStore[FB_RELOGIN_KEY]).not.toContain(withId.token);
    useFbSessionStore.setState({ link: null, expired: null, hasHydrated: false });
    await useFbSessionStore.getState().hydrate();
    expect(useFbSessionStore.getState().link).toBeNull();
    expect(useFbSessionStore.getState().expired).toEqual({
      restaurantName: withId.restaurantName,
      identifier: '0788123456',
    });
  });

  it('forgets the hint on a new connection and on disconnect', async () => {
    await useFbSessionStore.getState().save(withId);
    await useFbSessionStore.getState().handleError(new FbError('auth'));
    await useFbSessionStore.getState().save(withId);
    expect(mockStore[FB_RELOGIN_KEY]).toBeUndefined();
    expect(useFbSessionStore.getState().expired).toBeNull();
    await useFbSessionStore.getState().handleError(new FbError('auth'));
    await useFbSessionStore.getState().clear();
    expect(mockStore[FB_RELOGIN_KEY]).toBeUndefined();
  });
});

describe('one server only (S1.4)', () => {
  const withId: FbLink = { ...link, identifier: '0788123456' };
  const hint = { restaurantName: withId.restaurantName, identifier: '0788123456' };

  beforeEach(async () => {
    await useFbSessionStore.getState().clear();
    useFbSessionStore.setState({ hasHydrated: false });
  });

  it('matches only the same server', () => {
    expect(fbLinkOnServer(SERVER, SERVER)).toBe(true);
    expect(fbLinkOnServer('https://FB.test/', SERVER)).toBe(true);
    expect(fbLinkOnServer('https://server-test.food.rw', SERVER)).toBe(false);
    expect(fbLinkOnServer(undefined, SERVER)).toBe(false);
    expect(fbLinkOnServer(SERVER, '')).toBe(false);
  });

  it('drops a connection made on another server and asks to sign in again', async () => {
    mockStore[FB_SESSION_KEY] = JSON.stringify({
      ...withId,
      baseUrl: 'https://server-test.food.rw',
    });
    await useFbSessionStore.getState().hydrate();
    expect(useFbSessionStore.getState().link).toBeNull();
    expect(useFbSessionStore.getState().expired).toEqual(hint);
    expect(mockStore[FB_SESSION_KEY]).toBeUndefined();
    expect(mockStore[FB_RELOGIN_KEY]).not.toContain(withId.token);
  });

  it('drops a connection saved by 1.0.0, which has no server recorded', async () => {
    mockStore[FB_SESSION_KEY] = JSON.stringify(withId);
    await useFbSessionStore.getState().hydrate();
    expect(useFbSessionStore.getState().link).toBeNull();
    expect(useFbSessionStore.getState().expired).toEqual(hint);
    expect(mockStore[FB_SESSION_KEY]).toBeUndefined();
  });

  it('keeps a connection made on this server', async () => {
    mockStore[FB_SESSION_KEY] = JSON.stringify({ ...withId, baseUrl: `${SERVER}/` });
    await useFbSessionStore.getState().hydrate();
    expect(useFbSessionStore.getState().link?.token).toBe(withId.token);
    expect(useFbSessionStore.getState().expired).toBeNull();
  });

  it('records this server on save, whatever the caller passes', async () => {
    await useFbSessionStore.getState().save({ ...withId, baseUrl: 'https://other.example' });
    expect(useFbSessionStore.getState().link?.baseUrl).toBe(SERVER);
    expect(JSON.parse(mockStore[FB_SESSION_KEY]!).baseUrl).toBe(SERVER);
  });
});
