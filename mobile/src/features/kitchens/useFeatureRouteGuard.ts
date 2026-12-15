import { useEffect } from 'react';
import { router, useSegments } from 'expo-router';
import { useKitchenStore } from '@/store/kitchen-store';
import { useFeatureFlags } from '@/features/kitchens/useFeatureFlags';
import { featureForRoute, isFeatureVisible } from '@/domain/rules/visible-features';

/**
 * Single route guard for switchable features. When the current route belongs to a feature
 * that is off for the active kitchen (deep link, notification, stale navigation), replace it
 * with the "turn this on in Settings > Features" screen.
 *
 * It only acts once the server flags are known, so a slow or failed request never blocks a
 * screen the chef is allowed to use.
 */
export function useFeatureRouteGuard(): void {
  const segments = useSegments();
  const kitchenId = useKitchenStore((s) => s.activeKitchen?.id);
  const { data: features } = useFeatureFlags(kitchenId);

  const feature = featureForRoute(segments);
  const blocked = feature !== null && features !== undefined && !isFeatureVisible(features, feature);

  useEffect(() => {
    if (blocked && feature) {
      router.replace({ pathname: '/(app)/feature-blocked', params: { feature } });
    }
  }, [blocked, feature]);
}
