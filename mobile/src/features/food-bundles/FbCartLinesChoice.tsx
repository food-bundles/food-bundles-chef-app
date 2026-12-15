/**
 * The owner's Food Bundles cart already holds lines this app did not add (after a reinstall or
 * from another phone). The cart is the chef's: show those lines and let the chef choose, with a
 * confirmation, "Use my list instead" (clear them) or "Keep these lines too". Never a dead end.
 */
import { Alert, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { AppButton } from '@/components/ui/AppButton';
import { AppCard } from '@/components/ui/AppCard';
import type { FbForeignPolicy } from '@/domain/calculations/fb-cart';
import { formatQuantity } from '@/lib/format';
import { fontSize, fontWeight, spacing } from '@/lib/theme';
import { useTheme } from '@/providers/ThemeProvider';
import type { FbCartLineInfo } from './fb-order';

export interface FbCartLinesChoiceProps {
  lines: readonly FbCartLineInfo[];
  busy: boolean;
  onChoose: (policy: Exclude<FbForeignPolicy, 'refuse'>) => void;
}

export function FbCartLinesChoice({ lines, busy, onChoose }: FbCartLinesChoiceProps) {
  const { t, i18n } = useTranslation();
  const tk = useTheme();

  const confirm = (policy: 'replace' | 'keep') =>
    Alert.alert(
      policy === 'replace' ? t('fbCart.replaceTitle') : t('fbCart.keepTitle'),
      policy === 'replace'
        ? t('fbCart.replaceMessage', { count: lines.length })
        : t('fbCart.keepMessage', { count: lines.length }),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: policy === 'replace' ? t('fbCart.replace') : t('fbCart.keep'),
          style: policy === 'replace' ? 'destructive' : 'default',
          onPress: () => onChoose(policy),
        },
      ],
    );

  return (
    <AppCard>
      <Text style={[styles.title, { color: tk.text }]} accessibilityRole="header">
        {t('fbCart.title', { count: lines.length })}
      </Text>
      <Text style={[styles.body, { color: tk.textMuted }]}>{t('fbCart.body')}</Text>
      <View style={styles.list}>
        {lines.map((l, i) => (
          <Text key={`${l.name}-${i}`} style={[styles.line, { color: tk.text }]}>
            {l.name} · {formatQuantity(l.quantity, i18n.language)} {l.unit}
          </Text>
        ))}
      </View>
      <View style={styles.actions}>
        <AppButton label={t('fbCart.replace')} disabled={busy} onPress={() => confirm('replace')} />
        <AppButton
          label={t('fbCart.keep')}
          variant="secondary"
          disabled={busy}
          onPress={() => confirm('keep')}
        />
      </View>
    </AppCard>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: fontSize.lg, fontWeight: fontWeight.bold },
  body: { fontSize: fontSize.sm, marginTop: spacing.xs },
  list: { marginTop: spacing.sm, gap: 2 },
  line: { fontSize: fontSize.base },
  actions: { marginTop: spacing.md, gap: spacing.sm },
});
