import { Tabs } from 'expo-router';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import {
  Box,
  FileText,
  House,
  ShoppingCart,
  Truck,
  UtensilsCrossed,
  type LucideIcon,
} from 'lucide-react-native';
import { OfflineBanner } from '@/components/feedback/OfflineBanner';
import { useTheme } from '@/providers/ThemeProvider';
import { useKitchenStore } from '@/store/kitchen-store';
import { useFeatureFlags } from '@/features/kitchens/useFeatureFlags';
import { isFeatureVisible } from '@/domain/rules/visible-features';
import { fontSize, fontWeight } from '@/lib/theme';

const ICON_SIZE = 24;

/**
 * Phase 2: Tab visibility controlled by feature flags.
 * Home, Stock, and Requisition always visible. Commands, Menu, Receiving conditional.
 * Defaults to showing Stock + Requisition if features aren't loaded yet (new kitchen).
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

  // Default features for new kitchens (before features are loaded)
  // Per requirements: Commands/Menu/Receive OFF by default
  const effectiveFeatures = features ?? {
    stock: true,
    requisition: true,
    receiving: false,
    commands: false,
    menu: false,
    assistant: true,
    selling_prices: false,
  };

  // Build tabs array based on feature flags (Home always visible)
  const tabs: { name: string; labelKey: string; Icon: LucideIcon }[] = [
    { name: 'index', labelKey: 'tabs.home', Icon: House },
  ];

  if (isFeatureVisible(effectiveFeatures, 'receiving')) {
    tabs.push({ name: 'receive', labelKey: 'tabs.receive', Icon: Truck });
  }

  if (isFeatureVisible(effectiveFeatures, 'commands')) {
    tabs.push({ name: 'commands', labelKey: 'tabs.commands', Icon: FileText });
  }

  if (isFeatureVisible(effectiveFeatures, 'stock')) {
    tabs.push({ name: 'stock', labelKey: 'tabs.stock', Icon: Box });
  }

  if (isFeatureVisible(effectiveFeatures, 'requisition')) {
    tabs.push({ name: 'requisition', labelKey: 'tabs.requisition', Icon: ShoppingCart });
  }

  if (isFeatureVisible(effectiveFeatures, 'menu')) {
    tabs.push({ name: 'menu', labelKey: 'tabs.menu', Icon: UtensilsCrossed });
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
        {!effectiveFeatures.receiving && <Tabs.Screen name="receive" options={{ href: null }} />}
        {!effectiveFeatures.commands && <Tabs.Screen name="commands" options={{ href: null }} />}
        {!effectiveFeatures.menu && <Tabs.Screen name="menu" options={{ href: null }} />}
      </Tabs>
      <OfflineBanner bottom={tabBarHeight + 12} />
    </View>
  );
}
