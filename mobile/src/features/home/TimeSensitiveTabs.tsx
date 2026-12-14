/**
 * Time-sensitive tab buttons for home screen.
 * Replaces the static progress steps with clickable tabs that activate based on time.
 */
import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { router } from 'expo-router';
import { AppPressable } from '@/components/ui/AppPressable';
import { useTheme } from '@/providers/ThemeProvider';
import { fontSize, fontWeight, radius, spacing } from '@/lib/theme';
import { getActiveTab, type TabName } from '@/domain/rules/time-sensitive-tabs';
import { useTabSelectionStore } from './tab-selection-store';
import type { HomeState } from '@/domain/rules/home-state';

export interface TimeSensitiveTabsProps {
  openingTime: string;
  closingTime: string;
  currentState: HomeState;
  receiveBadge?: number;
  commandsBadge?: number;
  requisitionBadge?: number;
  enabledTabs?: TabName[];
}

const TAB_ROUTES: Record<TabName, string> = {
  receive: '/(app)/(tabs)/receive',
  commands: '/(app)/(tabs)/commands',
  requisition: '/(app)/(tabs)/requisition',
};

export function TimeSensitiveTabs({
  openingTime,
  closingTime,
  currentState,
  receiveBadge,
  commandsBadge,
  requisitionBadge,
  enabledTabs = ['receive', 'commands', 'requisition'],
}: TimeSensitiveTabsProps) {
  const { t } = useTranslation();
  const tk = useTheme();

  const now = new Date();
  const recommended = getActiveTab(openingTime, closingTime, now);
  const selected = useTabSelectionStore((s) => s.selected);
  const selectTab = useTabSelectionStore((s) => s.selectTab);

  const tabs: Array<{
    name: TabName;
    label: string;
    badge?: number;
  }> = [
    { name: 'receive' as const, label: t('home.tabReceive'), badge: receiveBadge },
    { name: 'commands' as const, label: t('home.tabCommands'), badge: commandsBadge },
    { name: 'requisition' as const, label: t('home.tabRequisition'), badge: requisitionBadge },
  ].filter((tab) => enabledTabs.includes(tab.name));

  const handleTabPress = (tab: TabName) => {
    selectTab(tab);
    router.push(TAB_ROUTES[tab] as any);
  };

  return (
    <View style={styles.container}>
      {tabs.map((tab) => {
        const isSelected = tab.name === selected;
        const isRecommended = tab.name === recommended;
        const showNowMarker = isRecommended && !isSelected;

        return (
          <AppPressable
            key={tab.name}
            onPress={() => handleTabPress(tab.name)}
            accessibilityRole="button"
            accessibilityLabel={tab.label}
            style={({ pressed }) => [
              styles.tab,
              {
                backgroundColor: isSelected ? tk.primary : tk.surfaceSunken,
                borderColor: isSelected ? tk.primary : tk.border,
              },
              pressed && styles.pressed,
            ]}
          >
            <Text style={[styles.label, { color: isSelected ? tk.onPrimary : tk.text }]}>
              {tab.label}
            </Text>
            {showNowMarker ? (
              <View style={[styles.nowMarker, { backgroundColor: tk.primary }]}>
                <Text style={[styles.nowText, { color: tk.onPrimary }]}>{t('home.tabNow')}</Text>
              </View>
            ) : null}
            {tab.badge !== undefined && tab.badge > 0 ? (
              <View
                style={[styles.badge, { backgroundColor: isSelected ? tk.onPrimary : tk.primary }]}
              >
                <Text style={[styles.badgeText, { color: isSelected ? tk.primary : tk.onPrimary }]}>
                  {tab.badge}
                </Text>
              </View>
            ) : null}
          </AppPressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    gap: spacing.sm,
    flexWrap: 'wrap',
  },
  tab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.full,
    borderWidth: 1.5,
    minHeight: 36,
  },
  pressed: {
    opacity: 0.75,
  },
  label: {
    fontSize: fontSize.base,
    fontWeight: fontWeight.bold,
  },
  nowMarker: {
    paddingHorizontal: spacing.xs,
    paddingVertical: 2,
    borderRadius: radius.sm,
  },
  nowText: {
    fontSize: fontSize.xs,
    fontWeight: fontWeight.bold,
    textTransform: 'uppercase',
  },
  badge: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    fontSize: fontSize.xs,
    fontWeight: fontWeight.bold,
  },
});
