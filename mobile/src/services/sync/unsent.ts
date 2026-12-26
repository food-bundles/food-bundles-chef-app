/**
 * Changes on this phone that the server has not received yet, in every kitchen: waiting in the
 * queue, or tried without a connection. A change the server refused is not "unsent" (the
 * screens that show it let the chef retry or discard it).
 */
import type { QueuedMutation } from '@/data/repositories/mutation-queue-repository';
import { mutationQueueRepo } from '@/data/service-container';
import { isReachable } from '@/hooks/useSyncStatus';
import { queuedOutcome } from './queued-outcome';
import { flushPendingMutations } from './sync-service';

/** Every change still waiting to be sent, oldest first per kind. */
export async function listUnsent(): Promise<QueuedMutation[]> {
  const [pending, failed] = await Promise.all([
    mutationQueueRepo.listPending(),
    mutationQueueRepo.listFailed(),
  ]);
  return [...pending, ...failed.filter((m) => queuedOutcome(m) === 'queued')];
}

/**
 * Try to send every kitchen's waiting changes now (one kitchen after the other). Does nothing
 * when the server cannot be reached.
 * @returns How many changes still wait afterwards.
 */
export async function sendAllUnsent(): Promise<number> {
  const unsent = await listUnsent();
  if (unsent.length === 0) return 0;
  if (await isReachable()) {
    for (const kitchenId of new Set(unsent.map((m) => m.kitchenId))) {
      await flushPendingMutations(kitchenId);
    }
  }
  return (await listUnsent()).length;
}
