import {
  addressProblem,
  assertReleaseConfig,
  describeReleaseProblems,
  isReleaseBuild,
  releaseAddressProblems,
  shownAddress,
} from '../../config/release-env';

// Made-up live addresses: nothing here is ever called.
const LIVE = {
  apiBaseUrl: 'https://chef.example.rw/api/v1',
  fbApiBaseUrl: 'https://orders.example.rw',
  privacyPolicyUrl: 'https://www.example.rw/privacy',
};

// What version 1.0.0 shipped with (from the safety report).
const SHIPPED_1_0_0 = {
  apiBaseUrl: 'https://server-chef.food.rw/api/v1',
  fbApiBaseUrl: 'https://server-test.food.rw',
  privacyPolicyUrl: 'https://test.food.rw/privacy',
};

const PRODUCTION = { APP_ENV: 'production' };

describe('isReleaseBuild', () => {
  it('is a production build for APP_ENV=production or the EAS production profile', () => {
    expect(isReleaseBuild({ APP_ENV: 'production' })).toBe(true);
    expect(isReleaseBuild({ EAS_BUILD_PROFILE: 'production' })).toBe(true);
  });

  it('is not for development, preview or no setting', () => {
    expect(isReleaseBuild({ APP_ENV: 'development' })).toBe(false);
    expect(isReleaseBuild({ APP_ENV: 'preview', EAS_BUILD_PROFILE: 'preview' })).toBe(false);
    expect(isReleaseBuild({})).toBe(false);
  });
});

describe('addressProblem', () => {
  it('accepts a live https address', () => {
    expect(addressProblem('https://server-chef.food.rw/api/v1')).toBeNull();
    expect(addressProblem(LIVE.fbApiBaseUrl)).toBeNull();
  });

  it('refuses a missing or blank address', () => {
    expect(addressProblem(undefined)).toBe('missing');
    expect(addressProblem('')).toBe('missing');
    expect(addressProblem('   ')).toBe('missing');
  });

  it('refuses plain http', () => {
    expect(addressProblem('http://chef.example.rw')).toBe('not_https');
    expect(addressProblem('chef.example.rw')).toBe('not_https');
  });

  it('refuses test and local addresses, in any case', () => {
    expect(addressProblem('https://server-test.food.rw')).toBe('test_or_local');
    expect(addressProblem('https://test.food.rw/privacy')).toBe('test_or_local');
    expect(addressProblem('HTTPS://SERVER-TEST.FOOD.RW')).toBe('test_or_local');
    expect(addressProblem('https://localhost:8000')).toBe('test_or_local');
    expect(addressProblem('https://127.0.0.1:8000')).toBe('test_or_local');
    expect(addressProblem('https://10.0.2.2:8000')).toBe('test_or_local');
    expect(addressProblem('https://192.168.1.20:8000')).toBe('test_or_local');
  });
});

describe('releaseAddressProblems', () => {
  it('finds nothing wrong with live addresses', () => {
    expect(releaseAddressProblems(LIVE)).toEqual([]);
  });

  it("finds 1.0.0's Food Bundles and privacy test addresses", () => {
    expect(releaseAddressProblems(SHIPPED_1_0_0)).toEqual([
      {
        name: 'fbApiBaseUrl',
        envVar: 'EXPO_FB_BACKEND_API_BASE_URL',
        problem: 'test_or_local',
        shown: 'https://server-test.food.rw',
      },
      {
        name: 'privacyPolicyUrl',
        envVar: 'EXPO_PUBLIC_PRIVACY_POLICY_URL',
        problem: 'test_or_local',
        shown: 'https://test.food.rw',
      },
    ]);
  });

  it('lists every missing address', () => {
    expect(releaseAddressProblems({}).map((p) => [p.envVar, p.problem])).toEqual([
      ['EXPO_PUBLIC_API_BASE_URL', 'missing'],
      ['EXPO_FB_BACKEND_API_BASE_URL', 'missing'],
      ['EXPO_PUBLIC_PRIVACY_POLICY_URL', 'missing'],
    ]);
  });
});

describe('assertReleaseConfig', () => {
  it('stops a production build with a test address', () => {
    expect(() => assertReleaseConfig(PRODUCTION, SHIPPED_1_0_0)).toThrow(
      /EXPO_FB_BACKEND_API_BASE_URL looks like a test or local address/,
    );
  });

  it('stops a production build with a missing address', () => {
    expect(() => assertReleaseConfig(PRODUCTION, { ...LIVE, privacyPolicyUrl: undefined })).toThrow(
      /EXPO_PUBLIC_PRIVACY_POLICY_URL is missing/,
    );
  });

  it('stops the EAS production profile even without APP_ENV', () => {
    expect(() => assertReleaseConfig({ EAS_BUILD_PROFILE: 'production' }, {})).toThrow(
      /Production build stopped/,
    );
  });

  it('lets a production build with live addresses through', () => {
    expect(() => assertReleaseConfig(PRODUCTION, LIVE)).not.toThrow();
  });

  it('never stops development or preview builds', () => {
    expect(() => assertReleaseConfig({ APP_ENV: 'development' }, SHIPPED_1_0_0)).not.toThrow();
    expect(() => assertReleaseConfig({ APP_ENV: 'preview' }, {})).not.toThrow();
  });
});

describe('messages', () => {
  it('show only the scheme and host of an address', () => {
    expect(shownAddress('https://user:secret@test.example.rw/path?key=1')).toBe(
      'https://test.example.rw',
    );
    expect(shownAddress('http://localhost:8000/api')).toBe('http://localhost:8000');
    expect(shownAddress(undefined)).toBe('');
  });

  it('never include a path, query or password', () => {
    const text = describeReleaseProblems(
      releaseAddressProblems({ ...LIVE, apiBaseUrl: 'http://user:secret@chef.example.rw/v1?k=2' }),
    );
    expect(text).toContain('EXPO_PUBLIC_API_BASE_URL is not https (http://chef.example.rw)');
    expect(text).not.toContain('secret');
    expect(text).not.toContain('/v1');
  });
});
