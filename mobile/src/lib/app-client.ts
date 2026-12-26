import Constants from 'expo-constants';
import { Platform } from 'react-native';

/** Platforms the chef server tells apart in its logs and version rules. */
export type AppPlatform = 'android' | 'ios' | 'web' | 'other';

/**
 * This build's version, from the app config `version` (e.g. "1.0.1"). Empty when it cannot be
 * read: the update check then never blocks (security hardening S2).
 */
export function appVersion(): string {
  const version = Constants.expoConfig?.version;
  return typeof version === 'string' ? version : '';
}

/** The platform sent to the chef server with every request (X-App-Platform). */
export function appPlatform(): AppPlatform {
  switch (Platform.OS) {
    case 'android':
    case 'ios':
    case 'web':
      return Platform.OS;
    default:
      return 'other';
  }
}
