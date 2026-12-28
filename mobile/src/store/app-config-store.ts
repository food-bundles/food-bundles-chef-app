/**
 * The chef server's app config (security hardening S2): update prompts and the Food Bundles
 * ordering switch. Read at launch and when the app comes back to the foreground; the last
 * answer is kept on the phone (kv-store) for the next launch. A failed read (offline, an older
 * server without the endpoint, a bad answer) is ignored and keeps the last known config.
 */
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { fetchAppConfig, type AppConfig } from '@/api/app-config-api';
import { setUpgradeRequiredHandler } from '@/api/app-version-gate';
import { persistStorage } from '@/lib/persist-storage';

/** At most one read per minute, however often the app comes back to the foreground. */
export const APP_CONFIG_MIN_INTERVAL_MS = 60_000;

interface AppConfigState {
  /** The last config the server sent (kept between launches); null until one arrived. */
  config: AppConfig | null;
  /** When `config` arrived (ms since epoch). */
  fetchedAt: number | null;
  /** Whether `config` arrived in this run. A config from an earlier run never blocks. */
  fresh: boolean;
  /** The server answered 426: it no longer accepts this version. */
  refusedByServer: boolean;
  /** The recommended version the chef hid the update banner for. */
  bannerDismissedFor: string | null;
  hasHydrated: boolean;
  /** Read the config now (skipped within a minute of the last read unless `force`). */
  refresh(options?: { force?: boolean }): Promise<void>;
  /** Hide the update banner for this recommended version. */
  dismissBanner(version: string | null): void;
  /** Called when the server answers 426 to any request. */
  markRefusedByServer(): void;
}

let inFlight: Promise<void> | null = null;
let lastAttemptAt = 0;

/**
 * Resolves once the config kept on the phone has been read. A fresh answer is saved only after
 * that, so a stored (older) config read late at launch never replaces it.
 */
function whenHydrated(): Promise<void> {
  if (useAppConfigStore.persist.hasHydrated()) return Promise.resolve();
  return new Promise((resolve) => {
    const unsubscribe = useAppConfigStore.persist.onFinishHydration(() => {
      unsubscribe();
      resolve();
    });
  });
}

export const useAppConfigStore = create<AppConfigState>()(
  persist(
    (set) => ({
      config: null,
      fetchedAt: null,
      fresh: false,
      refusedByServer: false,
      bannerDismissedFor: null,
      hasHydrated: false,

      refresh(options) {
        if (inFlight) return inFlight;
        const now = Date.now();
        if (!options?.force && now - lastAttemptAt < APP_CONFIG_MIN_INTERVAL_MS) {
          return Promise.resolve();
        }
        lastAttemptAt = now;
        inFlight = fetchAppConfig()
          .then(async (config) => {
            await whenHydrated();
            set({ config, fetchedAt: Date.now(), fresh: true });
          })
          .catch(() => {
            // Offline, an older server (404) or a bad answer: keep the last config, never block.
          })
          .finally(() => {
            inFlight = null;
          });
        return inFlight;
      },

      dismissBanner(version) {
        set({ bannerDismissedFor: version });
      },

      markRefusedByServer() {
        set({ refusedByServer: true });
      },
    }),
    {
      name: 'fb.chef.app-config.v1',
      storage: createJSONStorage(() => persistStorage),
      partialize: (state) => ({
        config: state.config,
        fetchedAt: state.fetchedAt,
        bannerDismissedFor: state.bannerDismissedFor,
      }),
      onRehydrateStorage: () => () => {
        useAppConfigStore.setState({ hasHydrated: true });
      },
    },
  ),
);

// A 426 to any chef server request shows "Update required" (security hardening S2.4).
setUpgradeRequiredHandler(() => useAppConfigStore.getState().markRefusedByServer());

/**
 * Whether ordering through Food Bundles is on. On unless the chef server turned it off: no config
 * yet, or an older server without GET /app/config, keeps ordering available (owner, 28 Dec).
 */
export function useFbOrderingSwitch(): boolean {
  return useAppConfigStore((s) => s.config?.fbOrderingEnabled !== false);
}
