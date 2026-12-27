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
export function appPlatform(os: string = Platform.OS): AppPlatform {
  switch (os) {
    case 'android':
    case 'ios':
    case 'web':
      return os;
    default:
      return 'other';
  }
}

/**
 * Headers sent with every chef server request (security hardening S2.4): the app version, when
 * it can be read, and the platform. The server logs the version mix and may answer 426 to
 * versions it no longer accepts.
 */
export function appClientHeaders(
  version: string = appVersion(),
  platform: AppPlatform = appPlatform(),
): Record<string, string> {
  return {
    ...(version ? { 'X-App-Version': version } : {}),
    'X-App-Platform': platform,
  };
}
