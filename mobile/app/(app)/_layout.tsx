import { Stack, Redirect, router } from 'expo-router';
import { View, ActivityIndicator } from 'react-native';
import { useEffect } from 'react';
import { useSessionStore } from '@/store/session-store';
import { useKitchenStore } from '@/store/kitchen-store';
import { useKitchens } from '@/features/kitchens/useKitchens';
import { useTheme } from '@/providers/ThemeProvider';

export default function AppLayout() {
  const isAuthenticated = useSessionStore((s) => s.isAuthenticated);
  const hydrated = useKitchenStore((s) => s._hydrated);
  const activeKitchen = useKitchenStore((s) => s.activeKitchen);
  const tokens = useTheme();

  // Keep kitchens in sync with the store while app screens are mounted.
  const kitchensQuery = useKitchens();

  // Wait for both hydration and kitchen query to complete before deciding navigation
  const isLoading = !hydrated || kitchensQuery.isLoading;

  useEffect(() => {
    // After hydration and successful kitchen fetch, if no kitchen exists, redirect to create
    if (
      hydrated &&
      !kitchensQuery.isLoading &&
      kitchensQuery.isSuccess &&
      kitchensQuery.data &&
      kitchensQuery.data.length === 0
    ) {
      router.replace('/(app)/kitchens/create');
    }
  }, [hydrated, kitchensQuery.isLoading, kitchensQuery.isSuccess, kitchensQuery.data]);

  if (!isAuthenticated) {
    return <Redirect href="/(auth)/welcome" />;
  }

  // Show loading while hydrating or fetching kitchens (prevents flash of "no kitchen" state)
  if (isLoading) {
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
      <Stack.Screen name="orders/[orderId]" />
    </Stack>
  );
}
