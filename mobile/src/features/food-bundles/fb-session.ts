/**
 * The chef's Food Bundles connection (the restaurant account they order with).
 *
 * The token lives in expo-secure-store only, under its own key. The password is never
 * stored. A 401 from Food Bundles clears the connection so the chef signs in again,
 * and signing out of the app clears it too (see session-store signOut).
 */
import * as SecureStore from 'expo-secure-store';
import { z } from 'zod';
import { create } from 'zustand';
import { FbError } from '@/api/fb-client';

export const FB_SESSION_KEY = 'fb.foodbundles.session';

const linkSchema = z.object({
  token: z.string().min(1),
  accountId: z.string().min(1),
  kind: z.enum(['affiliate', 'restaurant']),
  restaurantName: z.string(),
  permissions: z.array(z.string()),
});

/** A saved Food Bundles connection. `accountId` is for API calls only, never shown. */
export type FbLink = z.infer<typeof linkSchema>;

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
    set({ link, hasHydrated: true });
  },

  async save(link) {
    // Kept in memory even if secure storage fails, so the current session still works.
    set({ link, hasHydrated: true });
    try {
      await SecureStore.setItemAsync(FB_SESSION_KEY, JSON.stringify(link));
    } catch {
      // Not persisted: the chef signs in again after a restart.
    }
  },

  async clear() {
    set({ link: null });
    await clearStoredFbLink();
  },

  async handleError(error) {
    if (error instanceof FbError && error.kind === 'auth' && get().link) {
      await get().clear();
      return true;
    }
    return false;
  },
}));
