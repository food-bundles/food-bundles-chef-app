import { Tabs } from 'expo-router';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { Box, FileText, House, ShoppingCart, Truck, type LucideIcon } from 'lucide-react-native';
import { OfflineBanner } from '@/components/feedback/OfflineBanner';
import { useTheme } from '@/providers/ThemeProvider';
import { useKitchenStore } from '@/store/kitchen-store';
import { useFeatureFlags } from '@/features/kitchens/useFeatureFlags';
import { fontSize, fontWeight } from '@/lib/theme';

const ICON_SIZE = 24;

/**
 * Phase 2: Tab visibility controlled by feature flags.
 * Home, Stock, and Requisition always visible. Commands, Menu, Receiving conditional.
 */
export default function TabsLayout() {
  const { t } = useTranslation();
  const tokens = useTheme();
  const insets = useSafeAreaInsets();
  const activeKitchen = useKitchenStore((s) => s.activeKitchen);
  const { data: features } = useFeatureFlags(activeKitchen?.id);

  const androidExtra = 4;
  const barHeight = 64;
  const tabBarHeight = barHeight + insets.bottom + (insets.bottom === 0 ? androidExtra : 0);

  // Build tabs array based on feature flags
  const tabs: { name: string; labelKey: string; Icon: LucideIcon; href?: null }[] = [
    { name: 'index', labelKey: 'tabs.home', Icon: House },
  ];

  if (features?.receiving) {
    tabs.push({ name: 'receive', labelKey: 'tabs.receive', Icon: Truck });
  }

  if (features?.commands) {
    tabs.push({ name: 'commands', labelKey: 'tabs.commands', Icon: FileText });
  }

  if (features?.stock) {
    tabs.push({ name: 'stock', labelKey: 'tabs.stock', Icon: Box });
  }

  if (features?.requisition) {
    tabs.push({ name: 'requisition', labelKey: 'tabs.requisition', Icon: ShoppingCart });
  }

  return (
    <View style={{ flex: 1, backgroundColor: tokens.surfaceRaised }}>
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarHideOnKeyboard: true,
          sceneStyle: { backgroundColor: tokens.surface },
          tabBarStyle: {
            backgroundColor: tokens.surfaceRaised,
            borderTopColor: tokens.border,
            borderTopWidth: 1,
            height: tabBarHeight,
            paddingBottom: insets.bottom + (insets.bottom === 0 ? androidExtra : 2),
            paddingTop: 8,
          },
          tabBarActiveTintColor: tokens.scheme === 'dark' ? tokens.action : tokens.primary,
          tabBarInactiveTintColor: tokens.textMuted,
          tabBarLabelStyle: { fontSize: fontSize.xs + 1, fontWeight: fontWeight.semibold },
        }}
      >
        {tabs.map(({ name, labelKey, Icon }) => (
          <Tabs.Screen
            key={name}
            name={name}
            options={{
              title: t(labelKey),
              tabBarAccessibilityLabel: t(labelKey),
              tabBarIcon: ({ color }) => <Icon size={ICON_SIZE} color={color} strokeWidth={1.75} />,
            }}
          />
        ))}

        {/* Hidden tabs - still accessible via routes but not shown in bar */}
        {!features?.receiving && <Tabs.Screen name="receive" options={{ href: null }} />}
        {!features?.commands && <Tabs.Screen name="commands" options={{ href: null }} />}
      </Tabs>
      <OfflineBanner bottom={tabBarHeight + 12} />
    </View>
  );
}
