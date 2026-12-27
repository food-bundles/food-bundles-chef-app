/**
 * Changes queued by app versions before security hardening S4 carry no chef. Once the server
 * has listed the signed-in chef's kitchens, the old changes of those kitchens become that
 * chef's, so they are shown and sent again. Another chef's old changes stay hidden.
 */
import { mutationQueueRepo } from '@/data/service-container';

/**
 * Give the old changes of these kitchens (just listed by the server for the signed-in chef) to
 * that chef. Never throws.
 */
export async function adoptOldChanges(kitchenIds: readonly string[]): Promise<void> {
  try {
    await mutationQueueRepo.adoptUnowned(kitchenIds);
  } catch {
    // Storage unavailable: the old changes stay hidden and the next kitchen list tries again.
  }
}
