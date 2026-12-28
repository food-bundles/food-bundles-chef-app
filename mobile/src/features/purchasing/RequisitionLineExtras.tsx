/**
 * Optional extras under a requisition line: a market price to compare with the Food
 * Bundles price (never required), and a note for a custom item.
 */
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { PlainTextInput } from '@/components/ui/PlainTextInput';
import { useTranslation } from 'react-i18next';
import { AppPressable } from '@/components/ui/AppPressable';
import { useTheme } from '@/providers/ThemeProvider';
import { fontSize, fontWeight, MIN_TOUCH_SIZE, radius, spacing } from '@/lib/theme';
import { formatAmount } from '@/lib/money';
import { compareMarketPrice, parseMarketPrice } from '@/domain/calculations/market-compare';
import { useRequisitionDraft, type DraftReqLine } from './requisition-draft';

export function RequisitionLineExtras({ line }: { line: DraftReqLine }) {
  const { t, i18n } = useTranslation();
  const tk = useTheme();
  const setMarketPrice = useRequisitionDraft((s) => s.setMarketPrice);
  const setNote = useRequisitionDraft((s) => s.setNote);
  const [open, setOpen] = useState(line.marketPrice != null);
  const [text, setText] = useState(line.marketPrice != null ? String(line.marketPrice) : '');

  const fbPrice = line.fbPrice ? line.pricePerUnit : null;
  const parsed = parseMarketPrice(text);
  const invalid = parsed !== null && Number.isNaN(parsed);
  const comparison = compareMarketPrice(fbPrice, line.marketPrice);
  const money = (n: number) =>
    line.currency ? formatAmount(n, line.currency, i18n.language) : String(n);

  const onChange = (value: string) => {
    setText(value);
    const price = parseMarketPrice(value);
    setMarketPrice(line.key, price !== null && !Number.isNaN(price) ? price : null);
  };

  return (
    <View style={styles.root}>
      {line.custom ? (
        <PlainTextInput
          value={line.note ?? ''}
          onChangeText={(v) => setNote(line.key, v)}
          placeholder={t('req.notePlaceholder')}
          placeholderTextColor={tk.placeholder}
          keyboardAppearance={tk.scheme}
          maxLength={140}
          accessibilityLabel={t('req.noteLabel', { name: line.name })}
          style={[styles.input, styles.note, { color: tk.text, borderColor: tk.border }]}
        />
      ) : null}

      {fbPrice !== null && !open ? (
        <AppPressable
          onPress={() => setOpen(true)}
          accessibilityRole="button"
          accessibilityLabel={t('req.compareLabel', { name: line.name })}
          style={styles.link}
        >
          <Text style={[styles.linkText, { color: tk.link }]}>{t('req.compare')}</Text>
        </AppPressable>
      ) : null}

      {fbPrice !== null && open ? (
        <View style={styles.compareRow}>
          <Text style={[styles.small, { color: tk.textMuted }]}>{t('req.marketPrice')}</Text>
          <PlainTextInput
            value={text}
            onChangeText={onChange}
            keyboardType="decimal-pad"
            placeholder="0"
            placeholderTextColor={tk.placeholder}
            keyboardAppearance={tk.scheme}
            accessibilityLabel={t('req.marketPriceLabel', { name: line.name, unit: line.unit })}
            style={[
              styles.input,
              styles.price,
              { color: tk.text, borderColor: invalid ? tk.danger : tk.border },
            ]}
          />
          <Text style={[styles.small, { color: tk.textMuted }]}>/{line.unit}</Text>
        </View>
      ) : null}

      {invalid ? (
        <Text style={[styles.small, { color: tk.danger }]}>{t('req.marketPriceInvalid')}</Text>
      ) : null}
      {comparison ? (
        <Text
          style={[
            styles.verdict,
            { color: comparison.cheaper === 'market' ? tk.warningText : tk.onPrimaryTint },
          ]}
        >
          {comparison.cheaper === 'fb'
            ? t('req.fbCheaper', { diff: money(comparison.difference), unit: line.unit })
            : comparison.cheaper === 'market'
              ? t('req.marketCheaper', { diff: money(comparison.difference), unit: line.unit })
              : t('req.samePrice')}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: spacing.xs },
  link: { minHeight: MIN_TOUCH_SIZE, justifyContent: 'center', alignSelf: 'flex-start' },
  linkText: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold },
  compareRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  small: { fontSize: fontSize.sm },
  input: {
    minHeight: MIN_TOUCH_SIZE,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.sm,
    fontSize: fontSize.base,
  },
  price: { width: 110 },
  note: { flex: 1 },
  verdict: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold },
});
