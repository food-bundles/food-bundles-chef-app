/**
 * Home pills (round 3, R6): one per enabled feature. Tapping a pill switches the summary shown
 * below it (it does not leave Home). The pill for the time of day carries the "Now" marker.
 */
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { AppPressable } from '@/components/ui/AppPressable';
import { useTheme } from '@/providers/ThemeProvider';
import { fontSize, fontWeight, MIN_TOUCH_SIZE, radius, spacing } from '@/lib/theme';
import type { HomeTab } from '@/domain/rules/home-tabs';

export interface HomeTabPillsProps {
  tabs: readonly HomeTab[];
  selected: HomeTab | null;
  recommended: HomeTab | null;
  onSelect: (tab: HomeTab) => void;
}

/** i18n key of each pill's label (the bottom bar's names). */
export const HOME_TAB_LABEL: Record<HomeTab, string> = {
  stock: 'tabs.stock',
  requisition: 'tabs.requisition',
  commands: 'tabs.commands',
  receive: 'tabs.receive',
  menu: 'tabs.menu',
};

export function HomeTabPills({ tabs, selected, recommended, onSelect }: HomeTabPillsProps) {
  const { t } = useTranslation();
  const tk = useTheme();
  if (tabs.length === 0) return null;
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.row}
      accessibilityRole="tablist"
    >
      {tabs.map((tab) => {
        const isSelected = tab === selected;
        const isNow = tab === recommended;
        const label = t(HOME_TAB_LABEL[tab]);
        return (
          <AppPressable
            key={tab}
            onPress={() => onSelect(tab)}
            accessibilityRole="tab"
            accessibilityState={{ selected: isSelected }}
            accessibilityLabel={isNow ? t('home.tabA11yNow', { label }) : label}
            style={({ pressed }) => [
              styles.pill,
              {
                backgroundColor: isSelected ? tk.primary : tk.surfaceRaised,
                borderColor: isSelected ? tk.primary : tk.border,
              },
              pressed && styles.pressed,
            ]}
          >
            <Text style={[styles.label, { color: isSelected ? tk.onPrimary : tk.text }]}>
              {label}
            </Text>
            {isNow ? (
              <View
                style={[
                  styles.now,
                  { backgroundColor: isSelected ? tk.onPrimary : tk.primaryTint },
                ]}
              >
                <Text
                  style={[styles.nowText, { color: isSelected ? tk.primary : tk.onPrimaryTint }]}
                >
                  {t('home.tabNow')}
                </Text>
              </View>
            ) : null}
          </AppPressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.sm },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    minHeight: MIN_TOUCH_SIZE,
    borderRadius: radius.full,
    borderWidth: 1.5,
  },
  pressed: { opacity: 0.75 },
  label: { fontSize: fontSize.base, fontWeight: fontWeight.bold },
  now: { paddingHorizontal: spacing.xs + 2, paddingVertical: 2, borderRadius: radius.sm },
  nowText: { fontSize: fontSize.xs, fontWeight: fontWeight.bold, textTransform: 'uppercase' },
});
