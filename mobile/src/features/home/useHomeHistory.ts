import { useQuery } from '@tanstack/react-query';
import { getHomeHistory, type HomeHistoryDto } from '@/api/home-api';
import { useKitchenStore } from '@/store/kitchen-store';
import { useSessionStore } from '@/store/session-store';

/** Query key of Home's history (scoped by chef and kitchen). */
export function homeHistoryKey(chefId: string, kitchenId: string) {
  return ['home', 'history', chefId, kitchenId] as const;
}

/** The last 7 days with data and the last stock count, for the active kitchen (R6). */
export function useHomeHistory() {
  const chefId = useSessionStore((s) => s.chef?.id ?? '');
  const kitchenId = useKitchenStore((s) => s.activeKitchen?.id ?? '');
  return useQuery<HomeHistoryDto>({
    queryKey: homeHistoryKey(chefId, kitchenId),
    queryFn: () => getHomeHistory(kitchenId, 7),
    enabled: Boolean(chefId && kitchenId),
    staleTime: 60_000,
  });
}
