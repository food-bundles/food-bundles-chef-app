/**
 * Time-sensitive tab buttons for home screen.
 * Replaces the static progress steps with clickable tabs that activate based on time.
 */
import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/providers/ThemeProvider';
import { fontSize, fontWeight, radius, spacing } from '@/lib/theme';
import { getActiveTab, type TabName } from '@/domain/rules/time-sensitive-tabs';
import type { HomeState } from '@/domain/rules/home-state';

export interface TimeSensitiveTabsProps {
  openingTime: string;
  closingTime: string;
  currentState: HomeState;
  receiveBadge?: number;
  commandsBadge?: number;
  requisitionBadge?: number;
}

export function TimeSensitiveTabs({
  openingTime,
  closingTime,
  currentState,
  receiveBadge,
  commandsBadge,
  requisitionBadge,
}: TimeSensitiveTabsProps) {
  const { t } = useTranslation();
  const tk = useTheme();

  const now = new Date();
  const activeTab = getActiveTab(openingTime, closingTime, now);

  const tabs: Array<{
    name: TabName;
    label: string;
    badge?: number;
  }> = [
    { name: 'receive', label: t('home.tabReceive'), badge: receiveBadge },
    { name: 'commands', label: t('home.tabCommands'), badge: commandsBadge },
    { name: 'requisition', label: t('home.tabRequisition'), badge: requisitionBadge },
  ];

  return (
    <View style={styles.container}>
      {tabs.map((tab) => {
        const isActive = tab.name === activeTab;
        return (
          <View
            key={tab.name}
            accessibilityRole="text"
            accessibilityLabel={tab.label}
            style={[
              styles.tab,
              {
                backgroundColor: isActive ? tk.primary : tk.surfaceSunken,
                borderColor: isActive ? tk.primary : tk.border,
              },
            ]}
          >
            <Text style={[styles.label, { color: isActive ? tk.onPrimary : tk.text }]}>
              {tab.label}
            </Text>
            {tab.badge !== undefined && tab.badge > 0 ? (
              <View
                style={[styles.badge, { backgroundColor: isActive ? tk.onPrimary : tk.primary }]}
              >
                <Text style={[styles.badgeText, { color: isActive ? tk.primary : tk.onPrimary }]}>
                  {tab.badge}
                </Text>
              </View>
            ) : null}
          </View>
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
  label: {
    fontSize: fontSize.base,
    fontWeight: fontWeight.bold,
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
