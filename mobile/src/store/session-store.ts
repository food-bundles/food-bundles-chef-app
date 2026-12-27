import * as SecureStore from 'expo-secure-store';
import { create } from 'zustand';
import type { TokenProvider } from '@/api/http-client';
import { setQueueOwner } from '@/data/queue-owner';
import { locksAtLaunch } from '@/domain/rules/pin-lock';
import { clearAllChats } from '@/features/agent/chat-history';
import {
  purgeExpiredKeptChanges,
  resumeKeptChanges,
  wipeLocalAccountData,
  type UnsentChoice,
} from '@/features/authentication/local-data';
import { endServerSession } from '@/features/authentication/pending-revocations';
import { useRememberedChef } from '@/features/authentication/remembered-chef';
import { useFbSessionStore } from '@/features/food-bundles/fb-session';
import { useCommandDraftStore } from '@/store/command-draft-store';
import { useInactivityStore } from '@/store/inactivity-store';
import { hasPasscode, removePasscode } from '@/store/passcode-store';

// ── Secure storage keys ──────────────────────────────────────────────────────
// Keys must be stable across app versions — never change them without migration.
const KEY_ACCESS_TOKEN = 'fb.chef.access_token';
const KEY_REFRESH_TOKEN = 'fb.chef.refresh_token';

// ── Minimal JWT payload we read client-side ──────────────────────────────────
// We only decode to get chef_id and expiry. Signature verification happens on
// the server — never trust client-decoded JWT claims for authorization.
interface JwtPayload {
  sub: string; // chef UUID
  exp: number; // Unix seconds
  type: 'access' | 'refresh';
}

function decodeJwtPayload(token: string): JwtPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3 || !parts[1]) return null;
    const padded = parts[1].padEnd(parts[1].length + ((4 - (parts[1].length % 4)) % 4), '=');
    const decoded = atob(padded.replace(/-/g, '+').replace(/_/g, '/'));
    return JSON.parse(decoded) as JwtPayload;
  } catch {
    return null;
  }
}

function isTokenExpired(payload: JwtPayload): boolean {
  // Treat tokens expiring within 60 seconds as expired to prevent edge-case failures.
  return payload.exp * 1000 < Date.now() + 60_000;
}

// ── Chef profile (populated after GET /auth/me) ──────────────────────────────
export interface ChefSession {
  id: string;
  phoneNumber: string;
  name: string | null;
  country: string | null;
  /** Chef photo URL as stored on the server; null/absent = show the initial. */
  photoUrl?: string | null;
}

/**
 * How the current session started: restored from the phone at launch (a PIN, if set, is asked
 * first) or by a sign-in with an SMS code in this run of the app.
 */
export type SessionSource = 'restored' | 'signed-in';

/** Options of signOut. */
export interface SignOutOptions {
  /** "Remove this account from this device": also forget the remembered name and phone. */
  forgetDevice?: boolean;
  /**
   * The changes that could not be sent: kept for this chef (the default; hidden from anyone
   * else, sent at their next sign-in, deleted after 30 days) or deleted (security hardening S4).
   */
  unsent?: UnsentChoice;
}

// ── Store shape ──────────────────────────────────────────────────────────────
interface SessionState {
  chef: ChefSession | null;
  isAuthenticated: boolean;
  /** True while initSession is running (before splash hide). */
  isRestoring: boolean;
  /** Null while signed out. */
  sessionSource: SessionSource | null;

  /**
   * Called at app startup. Reads tokens from SecureStore, checks expiry,
   * and restores the session if the access token is still valid.
   * Must be called before hiding the splash screen.
   */
  initSession(): Promise<void>;

  /**
   * Called after successful OTP verification + /auth/me fetch.
   * Persists tokens to SecureStore and sets the authenticated state. `refreshToken` is null when
   * the server sent none (security hardening S9): the session then ends, once, when the access
   * token expires.
   */
  signIn(params: {
    accessToken: string;
    refreshToken: string | null;
    chef: ChefSession;
  }): Promise<void>;

  /** Update the in-memory chef profile without touching tokens. */
  updateChef(chef: ChefSession): void;

  /**
   * Signs out on this phone: the server ends this sign-in first (waited for a few seconds at
   * most; without an answer the sign-out is kept and sent later), then this account's data is
   * removed from the phone: tokens, PIN, chats, drafts, kitchens, cached data and the Food
   * Bundles connection (security hardening S4). Unsent changes are kept for this chef or
   * deleted (`unsent`). The remembered name and phone stay for Welcome unless `forgetDevice`.
   */
  signOut(options?: SignOutOptions): Promise<void>;

  // ── TokenProvider interface methods (used by http-client) ──────────────────

  getAccessToken(): Promise<string | null>;
  getRefreshToken(): Promise<string | null>;
  onTokensRefreshed(accessToken: string, refreshToken: string): Promise<void>;
  onAuthFailure(): Promise<void>;
}

// ── Store implementation ─────────────────────────────────────────────────────
export const useSessionStore = create<SessionState>()((set, get) => ({
  chef: null,
  isAuthenticated: false,
  isRestoring: true,
  sessionSource: null,

  async initSession() {
    set({ isRestoring: true });
    // Changes kept at a sign-out more than 30 days ago go (security hardening S4).
    void purgeExpiredKeptChanges();
    try {
      const [accessToken, refreshToken] = await Promise.all([
        SecureStore.getItemAsync(KEY_ACCESS_TOKEN),
        SecureStore.getItemAsync(KEY_REFRESH_TOKEN),
      ]);

      if (!accessToken) {
        set({ isRestoring: false });
        return;
      }

      const payload = decodeJwtPayload(accessToken);
      // No refresh token: a server that sent none (security hardening S9); the session lasts
      // as long as the access token.
      const refreshPayload = refreshToken ? decodeJwtPayload(refreshToken) : null;
      if (!payload || isTokenExpired(payload)) {
        // Access token expired — http-client will refresh transparently on first call.
        // We still restore the session with chef id from the token so screens render.
        if (!refreshPayload || isTokenExpired(refreshPayload)) {
          // Both tokens expired (or nothing to refresh with) — require re-login.
          await clearTokens();
          set({ isRestoring: false });
          return;
        }
      }

      // Restore minimal session from token — http-client will call GET /auth/me
      // the first time a protected screen mounts (Phase 2 feature screens).
      const chefId = payload?.sub ?? refreshPayload?.sub;
      if (chefId) {
        // Device bug B1: a session found on the phone opens behind the PIN when one is set
        // (locked before the session is visible; the splash still covers the app here).
        if (locksAtLaunch('restored', await hasPasscode(chefId))) {
          useInactivityStore.getState().lock();
        }
        setQueueOwner(chefId);
        set({
          chef: { id: chefId, phoneNumber: '', name: null, country: null },
          isAuthenticated: true,
          isRestoring: false,
          sessionSource: 'restored',
        });
        return;
      }
    } catch {
      // SecureStore unavailable (e.g. simulator without keychain) — not fatal.
    }
    set({ isRestoring: false });
  },

  async signIn({ accessToken, refreshToken, chef }) {
    await Promise.all([
      SecureStore.setItemAsync(KEY_ACCESS_TOKEN, accessToken),
      // No refresh token from the server (S9): none from an earlier sign-in may stay either.
      refreshToken
        ? SecureStore.setItemAsync(KEY_REFRESH_TOKEN, refreshToken)
        : SecureStore.deleteItemAsync(KEY_REFRESH_TOKEN),
    ]);
    // Security hardening S4: the queue shows and sends this chef's changes only, and the
    // changes they kept at their last sign-out come back.
    setQueueOwner(chef.id);
    await resumeKeptChanges(chef.id);
    set({ chef, isAuthenticated: true, sessionSource: 'signed-in' });
    rememberChef(chef);
  },

  updateChef(chef) {
    // Same chef: keep fields the caller did not send (e.g. the photo when only the name changed).
    set((state) => ({
      chef: state.chef && state.chef.id === chef.id ? { ...state.chef, ...chef } : chef,
    }));
    const merged = get().chef;
    if (merged) rememberChef(merged);
  },

  async signOut(options) {
    const refreshToken = await readSecure(KEY_REFRESH_TOKEN);
    // End the sign-in on the server first (security hardening S3): its access tokens stop
    // working at once. Without an answer the token is kept in secure storage and the sign-out
    // is sent later (endServerSession never throws). The phone is cleared either way.
    if (refreshToken) await endServerSession(refreshToken);
    await endLocalSession(get().chef?.id ?? null, options?.unsent ?? 'keep');
    set({ chef: null, isAuthenticated: false, sessionSource: null });
    if (options?.forgetDevice) await useRememberedChef.getState().forget();
  },

  // ── TokenProvider ────────────────────────────────────────────────────────

  getAccessToken() {
    return readSecure(KEY_ACCESS_TOKEN);
  },

  getRefreshToken() {
    return readSecure(KEY_REFRESH_TOKEN);
  },

  async onTokensRefreshed(accessToken, refreshToken) {
    await Promise.all([
      SecureStore.setItemAsync(KEY_ACCESS_TOKEN, accessToken),
      SecureStore.setItemAsync(KEY_REFRESH_TOKEN, refreshToken),
    ]);
    // Update chef id in case it changed (should not happen, but be safe).
    const payload = decodeJwtPayload(accessToken);
    if (payload?.sub) {
      setQueueOwner(payload.sub);
      set((s) => ({
        chef: s.chef
          ? { ...s.chef, id: payload.sub }
          : { id: payload.sub, phoneNumber: '', name: null, country: null },
        isAuthenticated: true,
      }));
    }
  },

  async onAuthFailure() {
    // The server refused this session: end it on the phone (no logout call, it is already over).
    // Unsent changes are kept for this chef (assumption D3's default).
    await endLocalSession(get().chef?.id ?? null, 'keep');
    set({ chef: null, isAuthenticated: false, sessionSource: null });
  },
}));

/** Remember the chef for Welcome ("Welcome back, Aline") once the phone number is known. */
function rememberChef(chef: ChefSession): void {
  if (!chef.id || !chef.phoneNumber) return;
  void useRememberedChef
    .getState()
    .remember({ id: chef.id, name: chef.name, phoneNumber: chef.phoneNumber })
    .catch(() => undefined);
}

async function readSecure(key: string): Promise<string | null> {
  try {
    return await SecureStore.getItemAsync(key);
  } catch {
    return null;
  }
}

/**
 * Everything a session leaves on the phone, except the remembered name and phone, and this
 * chef's unsent changes when they are kept.
 */
async function endLocalSession(chefId: string | null, unsent: UnsentChoice): Promise<void> {
  await clearTokens();
  // The PIN only opens this sign-in: the next sign-in (with an SMS code) offers it again.
  if (chefId) {
    try {
      await removePasscode(chefId);
    } catch {
      // Secure store unavailable: nothing to remove.
    }
  }
  useInactivityStore.setState({ isLocked: false, lockedFromPath: null });
  // Assistant chats can contain kitchen data — never leave them for the next account.
  await clearAllChats();
  // Clear command drafts on sign-out
  useCommandDraftStore.getState().clearAll();
  // The Food Bundles connection belongs to this chef: never leave it for the next account.
  await useFbSessionStore.getState().clear();
  // Security hardening S4: nothing of this chef is shown or sent for the next person (queue,
  // kitchens, drafts, cached data, saved keys); unsent changes are kept for them or deleted.
  setQueueOwner(null);
  await wipeLocalAccountData({ chefId, unsent });
}

// ── TokenProvider adapter (passed to setTokenProvider at startup) ─────────────
export const sessionTokenProvider: TokenProvider = {
  getAccessToken: () => useSessionStore.getState().getAccessToken(),
  getRefreshToken: () => useSessionStore.getState().getRefreshToken(),
  onTokensRefreshed: (at, rt) => useSessionStore.getState().onTokensRefreshed(at, rt),
  onAuthFailure: () => useSessionStore.getState().onAuthFailure(),
};

async function clearTokens(): Promise<void> {
  try {
    await Promise.all([
      SecureStore.deleteItemAsync(KEY_ACCESS_TOKEN),
      SecureStore.deleteItemAsync(KEY_REFRESH_TOKEN),
    ]);
  } catch {
    // Ignore — tokens may not exist
  }
}
