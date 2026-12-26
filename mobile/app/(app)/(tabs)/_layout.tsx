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
import { PinOfferHost } from '@/features/security/PinOfferHost';
import { useTheme } from '@/providers/ThemeProvider';
import { useKitchenStore } from '@/store/kitchen-store';
import { useFeatureFlags } from '@/features/kitchens/useFeatureFlags';
import { DEFAULT_KITCHEN_FEATURES, isFeatureVisible } from '@/domain/rules/visible-features';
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
  const effectiveFeatures = features ?? DEFAULT_KITCHEN_FEATURES;

  // Every tab is declared once, in a fixed order. A tab whose feature is off gets `href: null`
  // (hidden from the bar, its route still guarded). Round 3: Stock and Requisition were never
  // declared hidden, and expo-router shows any undeclared route file as a tab, so switching
  // them off did nothing.
  const tabs: { name: string; labelKey: string; Icon: LucideIcon; visible: boolean }[] = [
    { name: 'index', labelKey: 'tabs.home', Icon: House, visible: true },
    {
      name: 'receive',
      labelKey: 'tabs.receive',
      Icon: Truck,
      visible: isFeatureVisible(effectiveFeatures, 'receiving'),
    },
    {
      name: 'commands',
      labelKey: 'tabs.commands',
      Icon: FileText,
      visible: isFeatureVisible(effectiveFeatures, 'commands'),
    },
    {
      name: 'stock',
      labelKey: 'tabs.stock',
      Icon: Box,
      visible: isFeatureVisible(effectiveFeatures, 'stock'),
    },
    {
      name: 'requisition',
      labelKey: 'tabs.requisition',
      Icon: ShoppingCart,
      visible: isFeatureVisible(effectiveFeatures, 'requisition'),
    },
    {
      name: 'menu',
      labelKey: 'tabs.menu',
      Icon: UtensilsCrossed,
      visible: isFeatureVisible(effectiveFeatures, 'menu'),
    },
  ];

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
        {tabs.map(({ name, labelKey, Icon, visible }) => (
          <Tabs.Screen
            key={name}
            name={name}
            options={
              visible
                ? {
                    title: t(labelKey),
                    tabBarAccessibilityLabel: t(labelKey),
                    tabBarIcon: ({ color }) => (
                      <Icon size={ICON_SIZE} color={color} strokeWidth={1.75} />
                    ),
                  }
                : { href: null }
            }
          />
        ))}
      </Tabs>
      <OfflineBanner bottom={tabBarHeight + 12} />
      {/* "Set a PIN" once after a sign-in with an SMS code (device bug B1). */}
      <PinOfferHost />
    </View>
  );
}
