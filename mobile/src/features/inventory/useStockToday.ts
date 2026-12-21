import { useQuery } from '@tanstack/react-query';
import { getStockToday, type StockDayDto } from '@/api/stock-api';
import { useKitchenStore } from '@/store/kitchen-store';
import { useSessionStore } from '@/store/session-store';

/** Query key of today's stock table; shared by the Stock screen and Home. */
export function stockTodayKey(chefId: string, kitchenId: string) {
  return ['inventory', 'stock-day', chefId, kitchenId] as const;
}

/** Today's Start · In · Used · Left for the active kitchen (spec screen 10). */
export function useStockToday() {
  const chefId = useSessionStore((s) => s.chef?.id ?? '');
  const kitchenId = useKitchenStore((s) => s.activeKitchen?.id ?? '');
  return useQuery<StockDayDto>({
    queryKey: stockTodayKey(chefId, kitchenId),
    queryFn: () => getStockToday(kitchenId),
    enabled: Boolean(chefId && kitchenId),
    staleTime: 15_000,
  });
}
