import { toAppConfig } from '@/api/app-config-api';

describe('toAppConfig', () => {
  it('reads a full answer from the chef server', () => {
    expect(
      toAppConfig({
        min_app_version: '1.0.1',
        recommended_app_version: '1.0.2',
        fb_ordering_enabled: true,
        android_store_url: 'https://play.example/app',
        ios_store_url: null,
      }),
    ).toEqual({
      minAppVersion: '1.0.1',
      recommendedAppVersion: '1.0.2',
      fbOrderingEnabled: true,
      androidStoreUrl: 'https://play.example/app',
      iosStoreUrl: null,
    });
  });

  it('treats missing fields as not set and ordering as on (only false turns it off)', () => {
    expect(toAppConfig({})).toEqual({
      minAppVersion: null,
      recommendedAppVersion: null,
      fbOrderingEnabled: true,
      androidStoreUrl: null,
      iosStoreUrl: null,
    });
  });

  it('refuses something that is not an app config', () => {
    expect(toAppConfig(null)).toBeNull();
    expect(toAppConfig('ok')).toBeNull();
    expect(toAppConfig({ fb_ordering_enabled: 'yes' })).toBeNull();
  });
});
