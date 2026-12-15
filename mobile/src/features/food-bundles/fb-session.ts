/**
 * The chef's Food Bundles connection (the restaurant account they order with).
 *
 * The token lives in expo-secure-store only, under its own key. The password is never
 * stored. A 401 from Food Bundles, or a token past its expiry (Food Bundles tokens last
 * 24 h and cannot be refreshed), clears the connection and sets `expired`, so the screens
 * show "sign in again" with the restaurant's name. Signing out of the app clears it too
 * (see session-store signOut).
 */
import * as SecureStore from 'expo-secure-store';
import { z } from 'zod';
import { create } from 'zustand';
import { FbError } from '@/api/fb-client';
import { scrubFbProductCaches } from './fb-product-cache';

export const FB_SESSION_KEY = 'fb.foodbundles.session';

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

/** Remove the stored connection (used on app sign-out). Never throws. */
export async function clearStoredFbLink(): Promise<void> {
  try {
    await SecureStore.deleteItemAsync(FB_SESSION_KEY);
  } catch {
    // Secure storage unavailable: nothing was stored there.
  }
}

interface FbSessionState {
  link: FbLink | null;
  hasHydrated: boolean;
  /**
   * Set when the connection ended by itself (401 or expired token): the name of the
   * restaurant to sign in to again. Cleared by a new connection or by Disconnect.
   */
  expired: { restaurantName: string } | null;
  /** Clear the connection if its token has expired; returns true in that case. */
  checkExpiry(): Promise<boolean>;
  /** Read the saved connection from secure storage. */
  hydrate(): Promise<void>;
  /** Save a new connection (replaces any previous one). */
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
    if (link && fbTokenExpired(link.token)) {
      set({ link: null, hasHydrated: true, expired: { restaurantName: link.restaurantName } });
      await clearStoredFbLink();
      return;
    }
    set({ link, hasHydrated: true });
  },

  async checkExpiry() {
    const link = get().link;
    if (!link || !fbTokenExpired(link.token)) return false;
    set({ link: null, expired: { restaurantName: link.restaurantName } });
    await clearStoredFbLink();
    return true;
  },

  async save(link) {
    // Kept in memory even if secure storage fails, so the current session still works.
    set({ link, hasHydrated: true, expired: null });
    try {
      await SecureStore.setItemAsync(FB_SESSION_KEY, JSON.stringify(link));
    } catch {
      // Not persisted: the chef signs in again after a restart.
    }
  },

  async clear() {
    set({ link: null, expired: null });
    await clearStoredFbLink();
  },

  async handleError(error) {
    const link = get().link;
    if (error instanceof FbError && error.kind === 'auth' && link) {
      set({ link: null, expired: { restaurantName: link.restaurantName } });
      await clearStoredFbLink();
      return true;
    }
    return false;
  },
}));
