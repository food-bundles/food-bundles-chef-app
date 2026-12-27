import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { onMutationsApplied } from '@/services/sync/sync-service';

/**
 * Refresh today's stock and commands whenever a sync makes the server apply queued changes,
 * whoever started the sync (a screen, the app coming back to the foreground, or the 60 s
 * timer). Before device bug B3, an item sent by a background sync stayed off the Stock list
 * until the chef pulled to refresh.
 */
export function useRefreshAfterSync(): void {
  const queryClient = useQueryClient();
  useEffect(
    () =>
      onMutationsApplied(() => {
        void queryClient.invalidateQueries({ queryKey: ['inventory'] });
        void queryClient.invalidateQueries({ queryKey: ['commands'] });
      }),
    [queryClient],
  );
}
