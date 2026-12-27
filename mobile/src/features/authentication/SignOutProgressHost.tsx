import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { fontSize, fontWeight, radius, spacing } from '@/lib/theme';
import { useTheme } from '@/providers/ThemeProvider';
import { useSignOutProgress } from './sign-out-progress';

/**
 * Covers every screen while a sign-out runs (security hardening S4): "Sending your changes…",
 * then "Signing out…". Touches are blocked so nothing is changed mid-way. A plain view, not a
 * native modal, so the questions asked on the way (Alert) can open above it on iOS too.
 */
export function SignOutProgressHost() {
  const { t } = useTranslation();
  const tokens = useTheme();
  const step = useSignOutProgress((s) => s.step);
  if (step === 'idle') return null;
  const label = step === 'sending' ? t('signOutFlow.sending') : t('signOutFlow.signingOut');
  return (
    <View
      style={[StyleSheet.absoluteFill, styles.backdrop, { backgroundColor: tokens.overlay }]}
      accessibilityViewIsModal
    >
      <View
        style={[styles.card, { backgroundColor: tokens.surfaceRaised }]}
        accessibilityRole="progressbar"
        accessibilityLabel={label}
        accessibilityLiveRegion="polite"
      >
        <ActivityIndicator color={tokens.primary} />
        <Text style={[styles.label, { color: tokens.text }]}>{label}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.lg,
  },
  label: {
    fontSize: fontSize.base,
    fontWeight: fontWeight.semibold,
  },
});
