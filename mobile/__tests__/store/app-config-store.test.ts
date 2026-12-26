import type { AppConfig } from '@/api/app-config-api';
import { reportServerStatus } from '@/api/app-version-gate';
import { persistStorage } from '@/lib/persist-storage';
import { useAppConfigStore } from '@/store/app-config-store';

const mockFetch = jest.fn<Promise<AppConfig>, []>();
jest.mock('@/api/app-config-api', () => ({
  fetchAppConfig: () => mockFetch(),
}));

const CONFIG: AppConfig = {
  minAppVersion: '1.0.1',
  recommendedAppVersion: '1.0.2',
  fbOrderingEnabled: false,
  androidStoreUrl: null,
  iosStoreUrl: null,
};

beforeEach(() => {
  mockFetch.mockReset();
  useAppConfigStore.setState({
    config: null,
    fetchedAt: null,
    fresh: false,
    refusedByServer: false,
    bannerDismissedFor: null,
  });
});

describe('useAppConfigStore.refresh', () => {
  it('keeps the answer and marks it as read in this run', async () => {
    mockFetch.mockResolvedValueOnce(CONFIG);
    await useAppConfigStore.getState().refresh({ force: true });
    expect(useAppConfigStore.getState().config).toEqual(CONFIG);
    expect(useAppConfigStore.getState().fresh).toBe(true);
  });

  it('keeps the last config when the read fails (offline, older server)', async () => {
    useAppConfigStore.setState({ config: CONFIG });
    mockFetch.mockRejectedValueOnce(new Error('offline'));
    await useAppConfigStore.getState().refresh({ force: true });
    expect(useAppConfigStore.getState().config).toEqual(CONFIG);
    expect(useAppConfigStore.getState().fresh).toBe(false);
  });

  it('reads at most once a minute unless forced', async () => {
    mockFetch.mockResolvedValue(CONFIG);
    await useAppConfigStore.getState().refresh({ force: true });
    await useAppConfigStore.getState().refresh();
    expect(mockFetch).toHaveBeenCalledTimes(1);
    await useAppConfigStore.getState().refresh({ force: true });
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it('keeps a fresh answer when the stored config is read after it (launch)', async () => {
    const stored = { ...CONFIG, minAppVersion: '9.9.9' };
    await persistStorage.setItem(
      'fb.chef.app-config.v1',
      JSON.stringify({
        state: { config: stored, fetchedAt: 1, bannerDismissedFor: null },
        version: 0,
      }),
    );
    mockFetch.mockResolvedValueOnce(CONFIG);
    const reading = useAppConfigStore.persist.rehydrate();
    await useAppConfigStore.getState().refresh({ force: true });
    await reading;
    expect(useAppConfigStore.getState().config).toEqual(CONFIG);
    expect(useAppConfigStore.getState().fresh).toBe(true);
  });

  it('shares one read between callers', async () => {
    mockFetch.mockResolvedValue(CONFIG);
    await Promise.all([
      useAppConfigStore.getState().refresh({ force: true }),
      useAppConfigStore.getState().refresh({ force: true }),
    ]);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });
});

describe('banner and server refusal', () => {
  it('remembers the version the banner was hidden for', () => {
    useAppConfigStore.getState().dismissBanner('1.0.2');
    expect(useAppConfigStore.getState().bannerDismissedFor).toBe('1.0.2');
  });

  it('records a 426 from the server', () => {
    useAppConfigStore.getState().markRefusedByServer();
    expect(useAppConfigStore.getState().refusedByServer).toBe(true);
  });

  it('a 426 answer to any request marks this version as refused', () => {
    reportServerStatus(500);
    expect(useAppConfigStore.getState().refusedByServer).toBe(false);
    reportServerStatus(426);
    expect(useAppConfigStore.getState().refusedByServer).toBe(true);
  });
});
