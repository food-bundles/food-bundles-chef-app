import Constants from 'expo-constants';
import { Linking, Platform } from 'react-native';
import type { AppConfig } from '@/api/app-config-api';
import { updatePrompt, type UpdatePrompt } from '@/domain/rules/app-update';
import { appVersion } from '@/lib/app-client';
import { useAppConfigStore } from '@/store/app-config-store';

/** The update prompt for this build, from the server's last app config (security hardening S2). */
export function useUpdatePrompt(): UpdatePrompt {
  const config = useAppConfigStore((s) => s.config);
  const fresh = useAppConfigStore((s) => s.fresh);
  const refused = useAppConfigStore((s) => s.refusedByServer);
  return updatePrompt(appVersion(), config, fresh, refused);
}

/**
 * Where "Update" goes: the store link from the server for this platform. On Android without a
 * link, the Play Store page of this app's package; on iPhone without one, nothing (the App
 * Store link needs the app's numeric id).
 */
export function storeUrlFor(config: AppConfig | null): string | null {
  if (Platform.OS === 'ios') return config?.iosStoreUrl ?? null;
  if (config?.androidStoreUrl) return config.androidStoreUrl;
  const pkg = Constants.expoConfig?.android?.package;
  return pkg ? `https://play.google.com/store/apps/details?id=${pkg}` : null;
}

/** Open the store page. Never throws (no store app: nothing happens). */
export async function openStore(url: string): Promise<void> {
  try {
    await Linking.openURL(url);
  } catch {
    // No browser or store app can open it: the screen still says to update from the store.
  }
}
