/**
 * What happened to one queued change after a flush (round 3: Add stock item and Adjust go
 * through the durable offline queue, like counts).
 */
import type { QueuedMutation } from '@/data/repositories/mutation-queue-repository';

/** Marker the sync service stores when the server could not be reached. */
export const NETWORK_ERROR = 'network_error';

export type QueuedOutcome = 'synced' | 'queued' | 'failed';

/**
 * - not in the queue any more → the server applied it (or had already applied it)
 * - still waiting, or the last try had no connection → queued, sent later
 * - refused by the server → failed (the screen says so)
 */
export function queuedOutcome(
  entry: Pick<QueuedMutation, 'status' | 'lastError'> | undefined,
): QueuedOutcome {
  if (!entry) return 'synced';
  if (entry.status === 'pending' || entry.status === 'syncing') return 'queued';
  if (entry.status === 'failed' && (entry.lastError ?? NETWORK_ERROR) === NETWORK_ERROR)
    return 'queued';
  return 'failed';
}
