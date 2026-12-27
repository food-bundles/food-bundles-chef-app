import { StyleSheet, Text, View } from 'react-native';
import { X } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { AppPressable } from '@/components/ui/AppPressable';
import { showUpdateBanner } from '@/domain/rules/app-update';
import { fontSize, fontWeight, HIT_SLOP, MIN_TOUCH_SIZE, radius, spacing } from '@/lib/theme';
import { useTheme } from '@/providers/ThemeProvider';
import { useAppConfigStore } from '@/store/app-config-store';
import { openStore, storeUrlFor, useUpdatePrompt } from './use-update-prompt';

/**
 * "A new version is available" on Home (security hardening S2): below the server's recommended
 * version. The chef can hide it; it shows again for a newer recommended version.
 */
export function UpdateBanner() {
  const { t } = useTranslation();
  const tokens = useTheme();
  const prompt = useUpdatePrompt();
  const config = useAppConfigStore((s) => s.config);
  const dismissedFor = useAppConfigStore((s) => s.bannerDismissedFor);
  const dismiss = useAppConfigStore((s) => s.dismissBanner);

  if (!showUpdateBanner(prompt, config, dismissedFor)) return null;
  const storeUrl = storeUrlFor(config);
  const target = config?.recommendedAppVersion ?? config?.minAppVersion ?? null;

  return (
    <View style={[styles.banner, { backgroundColor: tokens.infoTint }]}>
      <Text style={[styles.text, { color: tokens.onInfoTint }]}>{t('appUpdate.bannerText')}</Text>
      {storeUrl ? (
        <AppPressable
          onPress={() => void openStore(storeUrl)}
          accessibilityRole="button"
          accessibilityLabel={t('appUpdate.bannerAction')}
          hitSlop={HIT_SLOP}
          style={styles.action}
        >
          <Text style={[styles.actionText, { color: tokens.onInfoTint }]}>
            {t('appUpdate.bannerAction')}
          </Text>
        </AppPressable>
      ) : null}
      <AppPressable
        onPress={() => dismiss(target)}
        accessibilityRole="button"
        accessibilityLabel={t('appUpdate.bannerDismiss')}
        hitSlop={HIT_SLOP}
        style={styles.close}
      >
        <X size={18} color={tokens.onInfoTint} />
      </AppPressable>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderRadius: radius.md,
    paddingLeft: spacing.md,
    marginBottom: spacing.md,
  },
  text: {
    flex: 1,
    fontSize: fontSize.sm,
    fontWeight: fontWeight.medium,
    paddingVertical: spacing.sm,
  },
  action: { minHeight: MIN_TOUCH_SIZE, justifyContent: 'center', paddingHorizontal: spacing.xs },
  actionText: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.bold,
    textDecorationLine: 'underline',
  },
  close: {
    width: MIN_TOUCH_SIZE,
    height: MIN_TOUCH_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
