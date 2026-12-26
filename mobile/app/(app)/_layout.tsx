import { Stack, Redirect, router } from 'expo-router';
import { View, ActivityIndicator } from 'react-native';
import { useEffect, useState } from 'react';
import { useSessionStore } from '@/store/session-store';
import { useKitchenStore } from '@/store/kitchen-store';
import { useKitchens } from '@/features/kitchens/useKitchens';
import { useFeatureRouteGuard } from '@/features/kitchens/useFeatureRouteGuard';
import { useResumeFbPayment } from '@/features/food-bundles/useResumeFbPayment';
import { useTheme } from '@/providers/ThemeProvider';
import { LoadingTimeout } from '@/components/feedback/LoadingTimeout';
import { useRefreshAfterSync } from '@/hooks/useRefreshAfterSync';

export default function AppLayout() {
  const isAuthenticated = useSessionStore((s) => s.isAuthenticated);
  const hydrated = useKitchenStore((s) => s._hydrated);
  const activeKitchen = useKitchenStore((s) => s.activeKitchen);
  const tokens = useTheme();
  const [showTimeout, setShowTimeout] = useState(false);

  // Keep kitchens in sync with the store while app screens are mounted.
  const kitchensQuery = useKitchens();

  // Deep links to a feature that is switched off go to the "turn it on in Settings" screen.
  useFeatureRouteGuard();

  // Lists refresh after any sync the server applied, not only after a pull (device bug B3).
  useRefreshAfterSync();

  // Wait for hydration, and for the kitchen list only when this phone has no kitchen yet: the
  // start gate and onboarding already stored it, so Home opens at once and the list refreshes
  // in the background (device bug B2).
  const isLoading = !hydrated || (kitchensQuery.isLoading && !activeKitchen);

  // A Food Bundles payment the app was waiting for when it was killed opens again (R5).
  useResumeFbPayment(isAuthenticated && !isLoading && Boolean(activeKitchen));

  useEffect(() => {
    // After hydration and successful kitchen fetch, if no kitchen exists, redirect to create
    // BUT ONLY if we're not already in onboarding (which has its own kitchen creation flow)
    if (
      hydrated &&
      !kitchensQuery.isLoading &&
      kitchensQuery.isSuccess &&
      kitchensQuery.data &&
      kitchensQuery.data.length === 0 &&
      !activeKitchen // Don't redirect if store already has a kitchen (optimistic update)
    ) {
      // Use setTimeout to avoid redirect during render
      const timer = setTimeout(() => {
        router.replace('/(app)/kitchens/create');
      }, 100);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [
    hydrated,
    kitchensQuery.isLoading,
    kitchensQuery.isSuccess,
    kitchensQuery.data,
    activeKitchen,
  ]);

  // Show timeout UI after 10 seconds of loading
  // (reset in the cleanup, so a new loading phase starts without the timeout screen)
  useEffect(() => {
    if (!isLoading) return undefined;
    const timer = setTimeout(() => {
      setShowTimeout(true);
    }, 10000);
    return () => {
      clearTimeout(timer);
      setShowTimeout(false);
    };
  }, [isLoading]);

  if (!isAuthenticated) {
    return <Redirect href="/(auth)/welcome" />;
  }

  // Show loading while hydrating or fetching kitchens (prevents flash of "no kitchen" state)
  if (isLoading) {
    if (showTimeout) {
      return <LoadingTimeout onRetry={() => void kitchensQuery.refetch()} />;
    }
    return (
      <View
        style={{
          flex: 1,
          justifyContent: 'center',
          alignItems: 'center',
          backgroundColor: tokens.surface,
        }}
      >
        <ActivityIndicator size="large" color={tokens.primary} />
      </View>
    );
  }

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="menu/index" />
      <Stack.Screen name="menu/dish" />
      <Stack.Screen name="commands/new" />
      <Stack.Screen name="commands/saved" options={{ gestureEnabled: false }} />
      <Stack.Screen name="staff" />
      <Stack.Screen name="requisition/send" />
      <Stack.Screen name="food-bundles/setup" />
      <Stack.Screen name="food-bundles/register" />
      <Stack.Screen name="food-bundles/orders" />
      <Stack.Screen name="food-bundles/order/[id]" />
      <Stack.Screen name="profile" />
      <Stack.Screen name="agent" />
      <Stack.Screen name="kitchens/index" />
      <Stack.Screen name="kitchens/create" />
      <Stack.Screen name="kitchens/[kitchenId]" />
      <Stack.Screen name="kitchens/change-currency" />
      <Stack.Screen name="sales/entry" />
      <Stack.Screen name="receiving/index" />
      <Stack.Screen name="receiving/quick" />
      <Stack.Screen name="receiving/map" />
      <Stack.Screen name="receiving/[deliveryId]" />
      <Stack.Screen name="receiving/[deliveryId]/item/[lineItemId]" />
      <Stack.Screen name="settings/index" />
      <Stack.Screen name="menu/create-item" />
      <Stack.Screen name="menu/edit-item" />
      <Stack.Screen name="orders/index" />
      <Stack.Screen name="orders/[orderId]" />
    </Stack>
  );
}
