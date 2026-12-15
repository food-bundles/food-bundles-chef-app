import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/providers/ThemeProvider';
import { colors } from '@/lib/theme';

export interface OnboardingProgressProps {
  /** 1-based step that is current. */
  step: number;
  total?: number;
  /** "onBrand" for use on the green hero (white bars). */
  tone?: 'default' | 'onBrand';
}

/** The thin step bar at the top of each onboarding screen, in the app theme (light or dark). */
export function OnboardingProgress({ step, total = 3, tone = 'default' }: OnboardingProgressProps) {
  const { t } = useTranslation();
  const tokens = useTheme();
  const active = tone === 'onBrand' ? colors.white : tokens.primary;
  const inactive = tone === 'onBrand' ? 'rgba(255,255,255,0.35)' : tokens.border;
  return (
    <View
      style={styles.row}
      accessibilityRole="progressbar"
      accessibilityLabel={t('onboarding.progressLabel', { step, total })}
      accessibilityValue={{ min: 1, max: total, now: step }}
    >
      {Array.from({ length: total }, (_, i) => (
        <View key={i} style={[styles.dot, { backgroundColor: i < step ? active : inactive }]} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 8 },
  dot: { width: 32, height: 4, borderRadius: 2 },
});
