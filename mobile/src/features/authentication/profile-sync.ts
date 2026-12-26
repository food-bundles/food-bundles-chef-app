/**
 * Profile changes saved in the background (device bug B2).
 *
 * Onboarding answers (language, "onboarding done", the AI notice) apply on the phone at once and
 * the chef moves on; the server copy is sent here. The change waits on the phone (kv-store, so
 * it survives a restart) until the server accepts it: a few quick retries now, then again at
 * the next start, when the app returns to the foreground, or when the chef taps Retry on the
 * banner. Nothing here ever navigates or blocks a screen.
 */
import { create } from 'zustand';
import { updateProfile, type ProfileUpdateBody } from '@/api/auth-api';
import { ApiError } from '@/api/errors';
import { persistStorage } from '@/lib/persist-storage';
import { useSessionStore } from '@/store/session-store';

const PENDING_KEY = 'fb.chef.pending-profile.v1';

/** Waits between the attempts of one round; later rounds start at the next trigger. */
export const PROFILE_SAVE_RETRY_DELAYS_MS: readonly number[] = [2_000, 5_000, 15_000];

/** A profile change that the server has not accepted yet. */
export interface PendingProfile {
  chefId: string;
  patch: ProfileUpdateBody;
}

/**
 * Add a change to what is already waiting. A newer value for the same field wins; a change
 * for another chef replaces the old one (it can never be sent with this chef's session).
 */
export function mergePendingProfile(
  current: PendingProfile | null,
  chefId: string,
  patch: ProfileUpdateBody,
): PendingProfile {
  if (!current || current.chefId !== chefId) return { chefId, patch: { ...patch } };
  return { chefId, patch: { ...current.patch, ...patch } };
}

/** Errors worth another try: no connection, a timeout, the server down or busy. */
export function isRetryableSaveError(err: unknown): boolean {
  return (
    err instanceof ApiError &&
    (err.kind === 'transport' || err.kind === 'server' || err.kind === 'rate_limit')
  );
}

/** Options for {@link retryWithDelays}. */
export interface RetryOptions {
  /** One entry per retry: wait this long before trying again. */
  delaysMs: readonly number[];
  isRetryable: (err: unknown) => boolean;
  /** Injected in tests. */
  sleep?: (ms: number) => Promise<void>;
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Run `task`, trying again after each delay while the error is retryable.
 *
 * @returns The first successful result.
 * @throws The last error when every attempt failed, or at once for an error that is not retryable.
 */
export async function retryWithDelays<T>(
  task: () => Promise<T>,
  options: RetryOptions,
): Promise<T> {
  const sleep = options.sleep ?? defaultSleep;
  let lastError: unknown = null;
  for (let attempt = 0; attempt <= options.delaysMs.length; attempt += 1) {
    try {
      return await task();
    } catch (err) {
      lastError = err;
      if (attempt === options.delaysMs.length || !options.isRetryable(err)) break;
      await sleep(options.delaysMs[attempt] ?? 0);
    }
  }
  throw lastError;
}

/** `failed`: the last round did not reach the server; the banner offers Retry. */
export type ProfileSaveStatus = 'idle' | 'saving' | 'failed';

interface ProfileSyncState {
  status: ProfileSaveStatus;
  setStatus: (status: ProfileSaveStatus) => void;
}

/** Save status for the banner (not persisted: the pending change itself is). */
export const useProfileSyncStore = create<ProfileSyncState>()((set) => ({
  status: 'idle',
  setStatus: (status) => set({ status }),
}));

function isPendingProfile(value: unknown): value is PendingProfile {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.chefId === 'string' && typeof record.patch === 'object' && record.patch !== null
  );
}

async function readPending(): Promise<PendingProfile | null> {
  const raw = await persistStorage.getItem(PENDING_KEY);
  if (typeof raw !== 'string') return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return isPendingProfile(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

async function writePending(pending: PendingProfile): Promise<void> {
  await persistStorage.setItem(PENDING_KEY, JSON.stringify(pending));
}

async function clearPending(): Promise<void> {
  await persistStorage.removeItem(PENDING_KEY);
}

/** Dependencies of one flush round (injected in tests). */
export interface FlushDeps {
  send: (patch: ProfileUpdateBody) => Promise<unknown>;
  currentChefId: () => string | null;
  read: () => Promise<PendingProfile | null>;
  clear: () => Promise<void>;
  setStatus: (status: ProfileSaveStatus) => void;
  retry: Omit<RetryOptions, 'isRetryable'>;
}

/**
 * Send what is waiting, once (with the quick retries).
 *
 * @returns true when newer changes arrived while sending (the caller runs another round).
 */
export async function flushPendingOnce(deps: FlushDeps): Promise<boolean> {
  const pending = await deps.read();
  const chefId = deps.currentChefId();
  if (!pending) {
    deps.setStatus('idle');
    return false;
  }
  if (!chefId || pending.chefId !== chefId || Object.keys(pending.patch).length === 0) {
    // Another chef's change (signed out since) is never sent with this session; the start
    // gate saves what is missing for that chef at their next start.
    if (chefId) await deps.clear();
    deps.setStatus('idle');
    return false;
  }
  deps.setStatus('saving');
  try {
    await retryWithDelays(() => deps.send(pending.patch), {
      ...deps.retry,
      isRetryable: isRetryableSaveError,
    });
  } catch (err) {
    // Signed out (the refresh failed): there is nothing to show; the change stays for later.
    deps.setStatus(err instanceof ApiError && err.kind === 'auth' ? 'idle' : 'failed');
    return false;
  }
  const latest = await deps.read();
  if (latest && JSON.stringify(latest) !== JSON.stringify(pending)) return true;
  await deps.clear();
  deps.setStatus('idle');
  return false;
}

const liveDeps: FlushDeps = {
  send: (patch) => updateProfile(patch),
  currentChefId: () => useSessionStore.getState().chef?.id ?? null,
  read: readPending,
  clear: clearPending,
  setStatus: (status) => useProfileSyncStore.getState().setStatus(status),
  retry: { delaysMs: PROFILE_SAVE_RETRY_DELAYS_MS },
};

let inFlight: Promise<void> | null = null;
let runAgain = false;

/**
 * Send the waiting profile change to the server, if any. Safe to call often: one round runs
 * at a time and a call made during a round starts one more round after it.
 */
export function flushPendingProfile(): Promise<void> {
  if (inFlight) {
    runAgain = true;
    return inFlight;
  }
  inFlight = (async () => {
    try {
      do {
        runAgain = false;
        if (await flushPendingOnce(liveDeps)) runAgain = true;
      } while (runAgain);
    } finally {
      inFlight = null;
    }
  })();
  return inFlight;
}

/** Whether a profile change of this chef is still waiting to be sent (security hardening S4). */
export async function hasPendingProfileFor(chefId: string): Promise<boolean> {
  const pending = await readPending();
  return pending !== null && pending.chefId === chefId && Object.keys(pending.patch).length > 0;
}

/** Forget this chef's waiting profile change ("Remove this account from this device", S4). */
export async function discardPendingProfileFor(chefId: string): Promise<void> {
  const pending = await readPending();
  if (pending?.chefId === chefId) await clearPending();
}

/**
 * One quick try to send the waiting profile change, without the retries (before signing out;
 * security hardening S4). What could not be sent stays waiting. Never throws.
 */
export async function sendPendingProfileNow(): Promise<void> {
  await flushPendingOnce({ ...liveDeps, retry: { delaysMs: [] } });
}

/**
 * Keep a profile change on the phone and send it in the background. Never throws and never
 * waits for the network: the caller moves on at once.
 */
export function saveProfileInBackground(patch: ProfileUpdateBody): void {
  const chefId = useSessionStore.getState().chef?.id;
  if (!chefId) return;
  // persistStorage catches its own errors, so this chain cannot reject.
  void (async () => {
    await writePending(mergePendingProfile(await readPending(), chefId, patch));
    await flushPendingProfile();
  })();
}
