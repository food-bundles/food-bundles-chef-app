/**
 * Sign-outs the server has not heard about yet (security hardening S3).
 *
 * Signing out ends the sign-in on the server first (POST /auth/logout), so its access tokens
 * stop working at once. When that call gets no answer (offline, timeout, server error), the
 * phone keeps the old refresh token here, in secure storage only, and sends the sign-out when
 * the app opens or comes back to the foreground. An entry is dropped once the server answered,
 * or after 7 days.
 */
import * as SecureStore from 'expo-secure-store';
import { z } from 'zod';
import { logout } from '@/api/auth-api';
import { ApiError } from '@/api/errors';

const KEY = 'fb.chef.pending-revoke.v1';
/** How long a sign-out the server has not heard about is kept and retried. */
export const PENDING_REVOKE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
/** Secure storage values must stay small: a few tokens at most. */
const MAX_ENTRIES = 5;
/** The sign-out button never waits longer than this for a slow network. */
export const SIGN_OUT_TIMEOUT_MS = 4_000;

/** One sign-out to send: the old refresh token and when it was kept (ms since epoch). */
export interface PendingRevocation {
  token: string;
  savedAt: number;
}

const entriesSchema = z.array(z.object({ token: z.string().min(1), savedAt: z.number() }));

/**
 * The entries still worth sending: younger than 7 days, one per token (the newest), oldest
 * first, at most 5 (the newest ones).
 */
export function keepPendingRevocations(
  entries: readonly PendingRevocation[],
  now: number,
): PendingRevocation[] {
  const byToken = new Map<string, PendingRevocation>();
  for (const entry of entries) {
    if (now - entry.savedAt >= PENDING_REVOKE_MAX_AGE_MS) continue;
    const kept = byToken.get(entry.token);
    if (!kept || kept.savedAt < entry.savedAt) byToken.set(entry.token, entry);
  }
  return [...byToken.values()].sort((a, b) => a.savedAt - b.savedAt).slice(-MAX_ENTRIES);
}

/**
 * Whether a failed sign-out call is tried again later: the server gave no real answer (no
 * connection, timeout, server error, too many requests, or this app version is refused). Any
 * other answer means the token no longer works anyway.
 */
export function shouldRetryRevocation(error: unknown): boolean {
  if (!(error instanceof ApiError)) return true;
  return error.kind === 'transport' || error.kind === 'server' || error.kind === 'rate_limit';
}

async function readAll(): Promise<PendingRevocation[]> {
  try {
    const raw = await SecureStore.getItemAsync(KEY);
    if (!raw) return [];
    const parsed = entriesSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : [];
  } catch {
    return [];
  }
}

async function writeAll(entries: readonly PendingRevocation[]): Promise<void> {
  try {
    if (entries.length === 0) await SecureStore.deleteItemAsync(KEY);
    else await SecureStore.setItemAsync(KEY, JSON.stringify(entries));
  } catch {
    // Secure storage unavailable: the server's copy still expires on its own (30 days).
  }
}

/** Keep a sign-out to send later. */
export async function addPendingRevocation(token: string, now: number = Date.now()): Promise<void> {
  const entries = await readAll();
  await writeAll(keepPendingRevocations([...entries, { token, savedAt: now }], now));
}

/**
 * End a sign-in on the server with its refresh token. Without an answer, the token is kept to
 * be sent later. Never throws, and never waits longer than {@link SIGN_OUT_TIMEOUT_MS}.
 */
export async function endServerSession(refreshToken: string): Promise<void> {
  try {
    await logout({ refresh_token: refreshToken }, AbortSignal.timeout(SIGN_OUT_TIMEOUT_MS));
  } catch (error) {
    if (shouldRetryRevocation(error)) await addPendingRevocation(refreshToken);
  }
}

let sending: Promise<void> | null = null;

/** Send the sign-outs the server has not heard about yet (one run at a time). Never throws. */
export function sendPendingRevocations(now: number = Date.now()): Promise<void> {
  if (!sending) {
    sending = sendAll(now).finally(() => {
      sending = null;
    });
  }
  return sending;
}

async function sendAll(now: number): Promise<void> {
  const entries = keepPendingRevocations(await readAll(), now);
  const done = new Set<string>();
  for (const entry of entries) {
    try {
      await logout({ refresh_token: entry.token }, AbortSignal.timeout(SIGN_OUT_TIMEOUT_MS));
      done.add(entry.token);
    } catch (error) {
      if (!shouldRetryRevocation(error)) done.add(entry.token);
      // No connection: the others would fail the same way. Kept for next time.
      else if (!(error instanceof ApiError) || error.kind === 'transport') break;
    }
  }
  // Read again: a sign-out kept while these were sent stays.
  const latest = await readAll();
  await writeAll(
    keepPendingRevocations(
      latest.filter((entry) => !done.has(entry.token)),
      now,
    ),
  );
}
