import { useQuery } from '@tanstack/react-query';
import { mutationQueueRepo } from '@/data/service-container';
import type { QueuedMutation } from '@/data/repositories/mutation-queue-repository';

/**
 * Query key of this phone's queued changes for a kitchen. It starts with "inventory", so the
 * Stock screen's refresh after an add, a count or a sync refreshes it too.
 */
export function pendingStockQueueKey(kitchenId: string) {
  return ['inventory', 'pending-queue', kitchenId] as const;
}

/** The kitchen's changes still on this phone (device bug B3: shown on the Stock list). */
export function usePendingStockQueue(kitchenId: string) {
  return useQuery<QueuedMutation[]>({
    queryKey: pendingStockQueueKey(kitchenId),
    queryFn: () => mutationQueueRepo.listForKitchen(kitchenId),
    enabled: Boolean(kitchenId),
  });
}
