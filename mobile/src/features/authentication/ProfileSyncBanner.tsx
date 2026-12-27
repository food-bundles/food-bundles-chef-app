import { useEffect } from 'react';
import { AppState, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { CloudOff } from 'lucide-react-native';
import { AppButton } from '@/components/ui/AppButton';
import { useTheme } from '@/providers/ThemeProvider';
import { fontSize, radius, spacing } from '@/lib/theme';
import { flushPendingProfile, useProfileSyncStore } from './profile-sync';

/**
 * Small note shown when a profile change (language, onboarding done, AI notice) did not reach
 * the server after a few tries (device bug B2). It never blocks: the change already applies on
 * this phone, the app tries again when it returns to the foreground, and Retry tries now.
 */
export function ProfileSyncBanner() {
  const { t } = useTranslation();
  const tk = useTheme();
  const status = useProfileSyncStore((s) => s.status);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active' && useProfileSyncStore.getState().status === 'failed') {
        void flushPendingProfile();
      }
    });
    return () => sub.remove();
  }, []);

  if (status !== 'failed') return null;
  const message = t('onboarding.profileNotSaved');
  return (
    <View
      style={[styles.banner, { backgroundColor: tk.warningTint, borderColor: tk.border }]}
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
    >
      <View style={styles.row}>
        <CloudOff size={18} color={tk.warningText} strokeWidth={2} />
        <Text style={[styles.text, { color: tk.warningText }]}>{message}</Text>
      </View>
      <AppButton
        label={t('common.retry')}
        variant="secondary"
        onPress={() => void flushPendingProfile()}
        accessibilityHint={t('onboarding.profileRetryHint')}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.lg,
    padding: spacing.md,
    gap: spacing.sm,
  },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  text: { flex: 1, fontSize: fontSize.sm },
});
