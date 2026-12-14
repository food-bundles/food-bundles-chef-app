import { DEFAULT_KITCHEN_FEATURES, shouldShowPrices } from '@/domain/rules/visible-features';
import { useFeatureFlags } from '@/features/kitchens/useFeatureFlags';
import { useKitchenStore } from '@/store/kitchen-store';

/**
 * Whether the active kitchen shows selling prices (Settings > Features > Selling prices).
 * Off by default and while the flags load: no screen shows a price the chef didn't ask for.
 */
export function useShowPrices(): boolean {
  const kitchenId = useKitchenStore((s) => s.activeKitchen?.id);
  return shouldShowPrices(useFeatureFlags(kitchenId).data ?? DEFAULT_KITCHEN_FEATURES);
}
