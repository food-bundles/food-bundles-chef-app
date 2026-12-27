/**
 * This account's data on the phone when the chef signs out (security hardening S4, assumption
 * D3). After a sign-out the next person on the phone sees and sends nothing of this chef.
 *
 * - Unsent changes (SQLite `mutation_queue`): kept for their chef ("Keep them for me", the
 *   default: hidden from anyone else, sent at that chef's next sign-in, deleted 30 days after
 *   the sign-out) or deleted ("Delete them", "Remove this account from this device").
 * - kv-store: every key is removed except the remembered name and phone (Welcome back; removed
 *   by "Remove this account" through `useRememberedChef.forget`), the server's app config and,
 *   when the changes are kept, a profile change waiting to be sent.
 * - Secure storage: the sign-up country, the PIN reminder counters and the AI notice choices.
 *   Tokens, the PIN and the Food Bundles connection are removed by the session store. Kept:
 *   language and theme (phone settings) and sign-outs the server has not heard about yet (S3).
 * - In memory: kitchens, drafts and the server data cache, through `account-reset.ts`.
 * - The tables of older app versions (kitchens, stock, sales, orders, deliveries) are emptied.
 */
import * as SecureStore from 'expo-secure-store';
import Storage from 'expo-sqlite/kv-store';
import { mutationQueueRepo } from '@/data/service-container';
import { getDatabase } from '@/data/sqlite/database';
import { resetAccountState } from '@/lib/account-reset';

/** What happens to the changes that could not be sent: kept for their chef, or deleted. */
export type UnsentChoice = 'keep' | 'delete';

/** Kept changes are deleted this long after their chef signed out. */
export const KEPT_CHANGES_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

const REMEMBERED_CHEF_KEY = 'fb.chef.remembered.v1';
const APP_CONFIG_KEY = 'fb.chef.app-config.v1';
const PENDING_PROFILE_KEY = 'fb.chef.pending-profile.v1';

/** Secure storage values of the chef that the session store does not remove itself. */
const CHEF_SECURE_KEYS = [
  'fb.chef.pending_country',
  'fb.chef.last_active_at',
  'fb.chef.lock_count',
  'fb.chef.passcode_suggestion_shown',
  'fb.chef.ai_consent_v1',
  'fb.chef.ai_notice_dismissed_v1',
  'fb.chef.ai_spoken_replies',
] as const;

/** Tables of older app versions; nothing reads or writes them any more. */
const OLD_TABLES = [
  'kitchens',
  'ingredients',
  'menu_items',
  'sales_records',
  'stock_items',
  'stock_movements',
  'orders',
  'order_line_items',
  'deliveries',
  'delivery_line_items',
] as const;

/** The kv-store keys a sign-out keeps; every other key is removed. */
export function keptStorageKeys(unsent: UnsentChoice): ReadonlySet<string> {
  const kept = new Set<string>([REMEMBERED_CHEF_KEY, APP_CONFIG_KEY]);
  if (unsent === 'keep') kept.add(PENDING_PROFILE_KEY);
  return kept;
}

/** Run one step of the wipe; a failure never stops the others (storage never crashes the app). */
async function step(task: () => Promise<unknown>): Promise<void> {
  try {
    await task();
  } catch {
    // Storage unavailable: nothing more can be removed by this step; the next one still runs.
  }
}

/** Options of {@link wipeLocalAccountData}. */
export interface WipeOptions {
  /** The chef signing out, when known. */
  chefId: string | null;
  unsent: UnsentChoice;
  /** Injected in tests. */
  now?: number;
}

/** Remove this account's data from the phone (see the file comment for what stays). */
export async function wipeLocalAccountData({
  chefId,
  unsent,
  now = Date.now(),
}: WipeOptions): Promise<void> {
  if (chefId) {
    await step(() =>
      unsent === 'keep'
        ? mutationQueueRepo.keepForLater(chefId, new Date(now).toISOString())
        : mutationQueueRepo.deleteForChef(chefId),
    );
  }
  await step(async () => {
    const db = await getDatabase();
    for (const table of OLD_TABLES) await db.execAsync(`DELETE FROM ${table}`);
  });
  await step(resetAccountState);
  await step(async () => {
    const kept = keptStorageKeys(unsent);
    const keys = await Storage.getAllKeys();
    await Storage.multiRemove(keys.filter((key) => !kept.has(key)));
  });
  for (const key of CHEF_SECURE_KEYS) await step(() => SecureStore.deleteItemAsync(key));
}

/** Delete the changes kept more than 30 days ago (their chef never signed in again). */
export async function purgeExpiredKeptChanges(now: number = Date.now()): Promise<void> {
  await step(() =>
    mutationQueueRepo.purgeKeptBefore(new Date(now - KEPT_CHANGES_MAX_AGE_MS).toISOString()),
  );
}

/** The chef signed in: their kept changes are shown and sent again; expired ones go. */
export async function resumeKeptChanges(chefId: string, now: number = Date.now()): Promise<void> {
  await step(() => mutationQueueRepo.resumeKept(chefId));
  await purgeExpiredKeptChanges(now);
}
