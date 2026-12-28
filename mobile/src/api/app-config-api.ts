import { z } from 'zod';
import { ApiError } from './errors';
import { request } from './http-client';

/**
 * GET /app/config on the chef server (security hardening S2): public, no sign-in. Every field
 * is optional here so an older or newer server never breaks the app. Ordering through Food
 * Bundles is on unless the server says `fb_ordering_enabled: false` (owner decision, 28 Dec).
 */
const appConfigSchema = z.object({
  min_app_version: z.string().nullable().optional(),
  recommended_app_version: z.string().nullable().optional(),
  fb_ordering_enabled: z.boolean().optional(),
  android_store_url: z.string().nullable().optional(),
  ios_store_url: z.string().nullable().optional(),
});

/** The chef server's app config, as the app uses it. */
export interface AppConfig {
  minAppVersion: string | null;
  recommendedAppVersion: string | null;
  /** Ordering through Food Bundles (on unless the server turns it off). */
  fbOrderingEnabled: boolean;
  androidStoreUrl: string | null;
  iosStoreUrl: string | null;
}

/** Reads a raw answer; null when it is not an app config. */
export function toAppConfig(raw: unknown): AppConfig | null {
  const parsed = appConfigSchema.safeParse(raw);
  if (!parsed.success) return null;
  const data = parsed.data;
  return {
    minAppVersion: data.min_app_version ?? null,
    recommendedAppVersion: data.recommended_app_version ?? null,
    fbOrderingEnabled: data.fb_ordering_enabled !== false,
    androidStoreUrl: data.android_store_url ?? null,
    iosStoreUrl: data.ios_store_url ?? null,
  };
}

/**
 * Fetch the app config. Throws ApiError when the server cannot be reached, answers an error
 * (an older server without this endpoint answers 404) or sends something else.
 */
export async function fetchAppConfig(): Promise<AppConfig> {
  const raw = await request<unknown>('/app/config', { skipAuth: true });
  const config = toAppConfig(raw);
  if (!config) throw new ApiError('server', 'Malformed app config');
  return config;
}
