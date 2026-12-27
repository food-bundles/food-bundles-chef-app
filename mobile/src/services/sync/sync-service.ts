import { mutationQueueRepo } from '@/data/service-container';
import {
  translateMutations,
  flushMutations,
  type MutationResultDto,
  type SyncMutationPayload,
} from '@/api/sync-api';
import { ApiError } from '@/api/errors';
import type { MutationOperation } from '@/data/repositories/mutation-queue-repository';
import { NETWORK_ERROR, queuedOutcome, type QueuedOutcome } from './queued-outcome';

export type FlushResult =
  | { status: 'nothing_to_sync' }
  | { status: 'no_kitchen' }
  | { status: 'success'; applied: number; failed: number; skipped: number }
  | { status: 'error'; error: unknown };

/** Backend limit per sync request. */
const BATCH_SIZE = 100;

/**
 * A change left "syncing" longer than this was being sent by an app that was closed: it goes
 * back in line (device bug B3). The server skips a change it already applied.
 */
export const STALE_SYNCING_MS = 2 * 60_000;

type AppliedListener = (kitchenId: string) => void;
const appliedListeners = new Set<AppliedListener>();

/**
 * Called after a sync made the server apply changes, whoever started it (a screen, the
 * foreground or the 60 s timer), so lists such as today's stock refresh (device bug B3).
 * @returns A function that stops listening.
 */
export function onMutationsApplied(listener: AppliedListener): () => void {
  appliedListeners.add(listener);
  return () => {
    appliedListeners.delete(listener);
  };
}

/** No answer, a timeout, the server down or busy, or the session being renewed: try later. */
function isRetryableSyncError(error: unknown): boolean {
  if (!(error instanceof ApiError)) return true;
  return (
    error.kind === 'transport' ||
    error.kind === 'server' ||
    error.kind === 'rate_limit' ||
    error.kind === 'auth'
  );
}

/** Stored as the change's last error when the server refused it (never shown as is). */
function refusalMarker(error: unknown): string {
  const code = error instanceof ApiError ? (error.errorCode ?? error.kind) : 'unknown';
  return `refused:${code}`;
}

interface BatchOutcome {
  applied: number;
  failed: number;
  /** Set when some changes got no answer (they stay in line for the next flush). */
  networkError: unknown;
}

async function applyResults(results: MutationResultDto[]): Promise<BatchOutcome> {
  let applied = 0;
  let failed = 0;
  for (const result of results) {
    if (result.status === 'applied' || result.status === 'skipped') {
      // Processed (or already processed): remove from the local queue.
      await mutationQueueRepo.delete(result.operation_id);
      if (result.status === 'applied') applied++;
    } else if (result.status === 'conflict') {
      await mutationQueueRepo.markConflict(
        result.operation_id,
        result.error_message ?? result.error_code ?? 'conflict',
      );
      failed++;
    } else {
      await mutationQueueRepo.markFailed(
        result.operation_id,
        result.error_message ?? result.error_code ?? 'unknown',
      );
      failed++;
    }
  }
  return { applied, failed, networkError: null };
}

/**
 * Send one batch. When the server refuses the whole request (a 4xx that is not about the
 * session), each change is sent alone so only the bad one is marked refused; before device bug
 * B3 a refusal was taken for "no connection" and the changes were never sent again.
 */
async function sendBatch(kitchenId: string, batch: SyncMutationPayload[]): Promise<BatchOutcome> {
  try {
    const response = await flushMutations(kitchenId, batch);
    return await applyResults(response.results);
  } catch (error) {
    if (isRetryableSyncError(error)) {
      await Promise.all(
        batch.map((m) => mutationQueueRepo.markFailed(m.operation_id, NETWORK_ERROR)),
      );
      return { applied: 0, failed: 0, networkError: error };
    }
    const [only] = batch;
    if (batch.length === 1 && only) {
      await mutationQueueRepo.markFailed(only.operation_id, refusalMarker(error));
      return { applied: 0, failed: 1, networkError: null };
    }
    const total: BatchOutcome = { applied: 0, failed: 0, networkError: null };
    for (const mutation of batch) {
      const one = await sendBatch(kitchenId, [mutation]);
      total.applied += one.applied;
      total.failed += one.failed;
      if (total.networkError === null) total.networkError = one.networkError;
    }
    return total;
  }
}

/**
 * Flush the kitchen's queued changes to the backend.
 *
 * Changes that never got an answer (no connection, or left "syncing" by a closed app) are put
 * back in line first, so they are sent again (device bug B3).
 *
 * Caller responsibilities:
 * - Verify network reachability before calling.
 * - Call again on 'error' result after a backoff.
 * - Never call concurrently for the same kitchen (a replay is skipped by the server anyway).
 */
export async function flushPendingMutations(kitchenId: string): Promise<FlushResult> {
  if (!kitchenId) return { status: 'no_kitchen' };

  const staleBefore = new Date(Date.now() - STALE_SYNCING_MS).toISOString();
  await mutationQueueRepo.requeueRetryable(kitchenId, staleBefore);

  const pending = await mutationQueueRepo.listPending(kitchenId);
  if (pending.length === 0) return { status: 'nothing_to_sync' };

  // Mark all as syncing before the network call
  await Promise.all(pending.map((m) => mutationQueueRepo.markSyncing(m.id)));

  // Translate to backend format; separate unsupported operations
  const { mapped, unsupported } = translateMutations(pending);

  // Unsupported ops are permanently skipped — remove from queue
  await Promise.all(unsupported.map((u) => mutationQueueRepo.delete(u.id)));

  if (mapped.length === 0) {
    return { status: 'success', applied: 0, failed: 0, skipped: unsupported.length };
  }

  let applied = 0;
  let failed = 0;
  let networkError: unknown = null;
  for (let i = 0; i < mapped.length; i += BATCH_SIZE) {
    const outcome = await sendBatch(kitchenId, mapped.slice(i, i + BATCH_SIZE));
    applied += outcome.applied;
    failed += outcome.failed;
    if (networkError === null) networkError = outcome.networkError;
  }

  if (applied > 0) appliedListeners.forEach((listener) => listener(kitchenId));
  if (networkError !== null) return { status: 'error', error: networkError };
  return { status: 'success', applied, failed, skipped: unsupported.length };
}

/**
 * Queue one change (durable: it survives a restart), try to send it now, and say what happened
 * to it: synced, queued for later (offline) or refused by the server.
 */
export async function enqueueAndFlush(
  kitchenId: string,
  operation: MutationOperation,
  payload: Record<string, unknown>,
): Promise<QueuedOutcome> {
  const queued = await mutationQueueRepo.enqueue({ kitchenId, operation, payload });
  await flushPendingMutations(kitchenId);
  // Any status counts: a change another flush is sending right now ("syncing") is still queued.
  const remaining = await mutationQueueRepo.listForKitchen(kitchenId);
  return queuedOutcome(remaining.find((m) => m.id === queued.id));
}
