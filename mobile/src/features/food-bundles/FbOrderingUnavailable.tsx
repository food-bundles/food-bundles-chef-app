import { StyleSheet, Text, View } from 'react-native';
import { Info } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { AppHeader, AppScreen } from '@/components/ui/AppScreen';
import { fontSize, radius, spacing } from '@/lib/theme';
import { useTheme } from '@/providers/ThemeProvider';

/** "Ordering through Food Bundles is not available yet." (security hardening S2.3) */
export function FbOrderingNotice() {
  const { t } = useTranslation();
  const tk = useTheme();
  return (
    <View style={[styles.notice, { backgroundColor: tk.infoTint }]}>
      <Info size={18} color={tk.onInfoTint} />
      <Text style={[styles.text, { color: tk.onInfoTint }]}>{t('fbOrdering.unavailable')}</Text>
    </View>
  );
}

/** A Food Bundles ordering screen opened while ordering is off: the notice and a way back. */
export function FbOrderingUnavailableScreen({ title }: { title: string }) {
  return (
    <AppScreen>
      <AppHeader title={title} showBack />
      <View style={styles.content}>
        <FbOrderingNotice />
      </View>
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  text: { flex: 1, fontSize: fontSize.sm, lineHeight: 20 },
  content: { padding: spacing.md },
});
