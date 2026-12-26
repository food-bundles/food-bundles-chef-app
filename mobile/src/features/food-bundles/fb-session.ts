/**
 * The chef's Food Bundles connection (the restaurant account they order with).
 *
 * The token lives in expo-secure-store only, under its own key. The password is never
 * stored. A 401 from Food Bundles, or a token past its expiry (Food Bundles tokens last
 * 24 h and cannot be refreshed), clears the connection and sets `expired`, so the screens
 * show "sign in again" with the restaurant's name. Signing out of the app clears it too
 * (see session-store signOut).
 *
 * Session ended (round 3, S5.4): when the connection ends by itself, a small sign-in hint
 * (restaurant name and the identifier the chef signed in with, never the password or the
 * token) is kept in secure storage, so after a restart the app still offers the short
 * "sign in again" screen with the identifier filled in. The requisition draft and the
 * cart record (per account) are separate stores and are not touched.
 *
 * One server only (security hardening S1.4): a connection records the Food Bundles address it
 * was made on. On start, a connection from another address, or one saved before the address
 * was recorded (1.0.0, which used the test server), is dropped and the chef is asked to sign
 * in again, so an old token is never sent to a different server.
 */
import * as SecureStore from 'expo-secure-store';
import { z } from 'zod';
import { create } from 'zustand';
import { FB_API_BASE_URL } from '@/api/config';
import { FbError } from '@/api/fb-client';
import { scrubFbProductCaches } from './fb-product-cache';

export const FB_SESSION_KEY = 'fb.foodbundles.session';
/** Secure-store key of the sign-in hint kept after a session ends by itself. */
export const FB_RELOGIN_KEY = 'fb.foodbundles.relogin';

const linkSchema = z.object({
  token: z.string().min(1),
  accountId: z.string().min(1),
  kind: z.enum(['affiliate', 'restaurant']),
  restaurantName: z.string(),
  permissions: z.array(z.string()),
  /** Account customer type: null = none, absent = unknown (affiliate). Older links omit it. */
  customerTypeId: z.string().nullable().optional(),
  /** RESTAURANT or HOTEL (the restaurant's role for pricing). Older links omit it. */
  role: z.string().optional(),
  /** The phone, email or TIN the chef signed in with (to prefill "sign in again"). */
  identifier: z.string().optional(),
  /** The Food Bundles address this connection was made on. Links saved by 1.0.0 omit it. */
  baseUrl: z.string().optional(),
});

/** A saved Food Bundles connection. `accountId` is for API calls only, never shown. */
export type FbLink = z.infer<typeof linkSchema>;

/**
 * Whether a Food Bundles token is past its expiry (with a 60 s margin), read from the JWT
 * `exp` claim. Only used to ask the chef to sign in again early; Food Bundles still
 * checks the token. A token that cannot be read is not treated as expired.
 */
export function fbTokenExpired(token: string, nowMs: number = Date.now()): boolean {
  try {
    const part = token.split('.')[1];
    if (!part) return false;
    const padded = part.padEnd(part.length + ((4 - (part.length % 4)) % 4), '=');
    const payload: unknown = JSON.parse(atob(padded.replace(/-/g, '+').replace(/_/g, '/')));
    const exp = z.object({ exp: z.number() }).safeParse(payload);
    return exp.success ? exp.data.exp * 1000 < nowMs + 60_000 : false;
  } catch {
    return false;
  }
}

/** Lower-case address without trailing slashes, for comparing Food Bundles servers. */
function serverKey(url: string): string {
  return url.trim().replace(/\/+$/, '').toLowerCase();
}

/**
 * Whether a saved connection was made on the Food Bundles server this build talks to.
 * A connection with no recorded server (saved by 1.0.0), or a build with no server
 * configured, counts as a different server: the connection must not be used.
 */
export function fbLinkOnServer(linkBaseUrl: string | undefined, currentBaseUrl: string): boolean {
  const current = serverKey(currentBaseUrl);
  return current !== '' && linkBaseUrl !== undefined && serverKey(linkBaseUrl) === current;
}

const hintSchema = z.object({
  restaurantName: z.string(),
  identifier: z.string().optional(),
});

/** What "sign in again" needs: the restaurant's name and the identifier (never a password). */
export type FbExpired = z.infer<typeof hintSchema>;

/** The sign-in hint for an ended connection. Never includes the token or a password. */
export function fbReloginHint(link: FbLink): FbExpired {
  return link.identifier
    ? { restaurantName: link.restaurantName, identifier: link.identifier }
    : { restaurantName: link.restaurantName };
}

/** Remove the stored connection and sign-in hint (used on app sign-out). Never throws. */
export async function clearStoredFbLink(): Promise<void> {
  await removeSecure(FB_SESSION_KEY);
  await removeSecure(FB_RELOGIN_KEY);
}

async function removeSecure(key: string): Promise<void> {
  try {
    await SecureStore.deleteItemAsync(key);
  } catch {
    // Secure storage unavailable: nothing was stored there.
  }
}

async function readHint(): Promise<FbExpired | null> {
  try {
    const raw = await SecureStore.getItemAsync(FB_RELOGIN_KEY);
    if (!raw) return null;
    const parsed = hintSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** End the stored connection but keep the sign-in hint. Never throws. */
async function endStoredLink(hint: FbExpired): Promise<void> {
  await removeSecure(FB_SESSION_KEY);
  try {
    await SecureStore.setItemAsync(FB_RELOGIN_KEY, JSON.stringify(hint));
  } catch {
    // Not kept: after a restart the chef picks "Sign in" and types the identifier.
  }
}

interface FbSessionState {
  link: FbLink | null;
  hasHydrated: boolean;
  /**
   * Set when the connection ended by itself (401 or expired token): the name of the
   * restaurant to sign in to again. Cleared by a new connection or by Disconnect.
   */
  expired: FbExpired | null;
  /** Clear the connection if its token has expired; returns true in that case. */
  checkExpiry(): Promise<boolean>;
  /** Read the saved connection from secure storage. */
  hydrate(): Promise<void>;
  /** Save a new connection made on this build's server (replaces any previous one). */
  save(link: FbLink): Promise<void>;
  /** Forget the connection (sign out of Food Bundles). */
  clear(): Promise<void>;
  /**
   * Call with any error from a Food Bundles call. On a 401 the connection is cleared
   * so the chef is asked to sign in again; returns true in that case.
   */
  handleError(error: unknown): Promise<boolean>;
}

export const useFbSessionStore = create<FbSessionState>((set, get) => ({
  link: null,
  hasHydrated: false,
  expired: null,

  async hydrate() {
    let link: FbLink | null = null;
    try {
      const raw = await SecureStore.getItemAsync(FB_SESSION_KEY);
      if (raw) {
        const parsed = linkSchema.safeParse(JSON.parse(raw));
        link = parsed.success ? parsed.data : null;
      }
    } catch {
      link = null;
    }
    // Clear Food Bundles' purchase price from any product cache written by an older version.
    void scrubFbProductCaches(['guest', ...(link ? [link.accountId] : [])]);
    // Made on another server (or by 1.0.0) or expired: drop it, keep only the sign-in hint.
    if (link && (!fbLinkOnServer(link.baseUrl, FB_API_BASE_URL) || fbTokenExpired(link.token))) {
      const hint = fbReloginHint(link);
      set({ link: null, hasHydrated: true, expired: hint });
      await endStoredLink(hint);
      return;
    }
    set({ link, hasHydrated: true, expired: link ? null : await readHint() });
  },

  async checkExpiry() {
    const link = get().link;
    if (!link || !fbTokenExpired(link.token)) return false;
    const hint = fbReloginHint(link);
    set({ link: null, expired: hint });
    await endStoredLink(hint);
    return true;
  },

  async save(newLink) {
    // Every connection is made on this build's server: record it (S1.4).
    const link: FbLink = { ...newLink, baseUrl: FB_API_BASE_URL };
    // Kept in memory even if secure storage fails, so the current session still works.
    set({ link, hasHydrated: true, expired: null });
    try {
      await SecureStore.setItemAsync(FB_SESSION_KEY, JSON.stringify(link));
    } catch {
      // Not persisted: the chef signs in again after a restart.
    }
    await removeSecure(FB_RELOGIN_KEY);
  },

  async clear() {
    set({ link: null, expired: null });
    await clearStoredFbLink();
  },

  async handleError(error) {
    const link = get().link;
    if (error instanceof FbError && error.kind === 'auth' && link) {
      const hint = fbReloginHint(link);
      set({ link: null, expired: hint });
      await endStoredLink(hint);
      return true;
    }
    return false;
  },
}));
