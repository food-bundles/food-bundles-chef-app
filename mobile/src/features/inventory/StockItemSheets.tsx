/**
 * Stock works without dishes or recipes (round 3, R3): add a stock item by hand, adjust it
 * (+ / −) and see its history. Counting uses the existing Count sheet on the Stock screen.
 * Add and Adjust go through the durable offline queue like counts: offline they are kept on the
 * phone and sent later (the phone chooses the new item's id; the server skips replays).
 */
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { PlainTextInput } from '@/components/ui/PlainTextInput';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { AppButton } from '@/components/ui/AppButton';
import { SelectableChip } from '@/components/ui/SelectableChip';
import { useTheme } from '@/providers/ThemeProvider';
import { fontSize, fontWeight, MIN_TOUCH_SIZE, radius, spacing } from '@/lib/theme';
import { formatDate, formatQuantity, formatTime } from '@/lib/format';
import { getInventoryHistory, type InventoryEntryDto } from '@/api/inventory-api';
import { newRequestId } from '@/features/ai/ai-client';
import { enqueueAndFlush } from '@/services/sync/sync-service';
import type { QueuedOutcome } from '@/services/sync/queued-outcome';
import { parseStockQuantity, stockItemInput } from '@/domain/calculations/stock-day';

const UNITS = ['kg', 'g', 'L', 'ml', 'pcs'] as const;
const ENTRY_TYPES = ['opening', 'adjustment', 'closing', 'delivery', 'waste'] as const;

function entryTypeKey(type: string): string {
  return (ENTRY_TYPES as readonly string[]).includes(type) ? type : 'adjustment';
}

/** A bottom sheet to add a stock item: name, unit, opening quantity and an optional low level. */
export function AddStockItemSheet({
  visible,
  kitchenId,
  onClose,
  onAdded,
}: {
  visible: boolean;
  kitchenId: string;
  onClose: () => void;
  /** `synced`: on the server now; `queued`: kept on the phone, sent when back online. */
  onAdded: (name: string, outcome: Exclude<QueuedOutcome, 'failed'>) => void;
}) {
  const { t } = useTranslation();
  const tk = useTheme();
  const [name, setName] = useState('');
  const [unit, setUnit] = useState<string>('kg');
  const [quantity, setQuantity] = useState('');
  const [lowLevel, setLowLevel] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const input = stockItemInput({ name, unit, quantity, lowLevel });

  const reset = () => {
    setName('');
    setUnit('kg');
    setQuantity('');
    setLowLevel('');
    setFailed(false);
  };

  const save = async () => {
    if (!input || busy) return;
    setBusy(true);
    setFailed(false);
    try {
      const itemId = newRequestId(); // the new item's id, chosen here so it works offline
      const outcome = await enqueueAndFlush(kitchenId, 'stock.create_item', {
        resourceId: itemId,
        ingredient_id: itemId,
        name: input.name,
        unit: input.unit,
        quantity: String(input.quantity),
        low_stock_level: input.lowLevel === null ? null : String(input.lowLevel),
      });
      if (outcome === 'failed') {
        setFailed(true);
        return;
      }
      reset();
      onAdded(input.name, outcome);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  const field = [styles.input, { color: tk.text, borderColor: tk.border }];
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable
        style={[styles.backdrop, { backgroundColor: tk.overlay }]}
        onPress={onClose}
        accessibilityLabel={t('common.close')}
      />
      <View style={[styles.sheet, { backgroundColor: tk.surfaceRaised }]}>
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          <Text style={[styles.title, { color: tk.text }]} accessibilityRole="header">
            {t('stockDay.addItemTitle')}
          </Text>
          <Text style={[styles.label, { color: tk.textMuted }]}>{t('stockDay.itemName')}</Text>
          <PlainTextInput
            value={name}
            onChangeText={(v) => setName(v.slice(0, 120))}
            placeholder={t('stockDay.itemNamePlaceholder')}
            placeholderTextColor={tk.placeholder}
            accessibilityLabel={t('stockDay.itemName')}
            style={field}
          />
          <Text style={[styles.label, { color: tk.textMuted }]}>{t('stockDay.itemUnit')}</Text>
          <View style={styles.chips}>
            {UNITS.map((u) => (
              <SelectableChip key={u} label={u} selected={unit === u} onPress={() => setUnit(u)} />
            ))}
          </View>
          <Text style={[styles.label, { color: tk.textMuted }]}>
            {t('stockDay.itemQuantity', { unit })}
          </Text>
          <PlainTextInput
            value={quantity}
            onChangeText={(v) => setQuantity(v.replace(/[^0-9.,]/g, ''))}
            keyboardType="decimal-pad"
            placeholder="0"
            placeholderTextColor={tk.placeholder}
            accessibilityLabel={t('stockDay.itemQuantity', { unit })}
            style={field}
          />
          <Text style={[styles.label, { color: tk.textMuted }]}>
            {t('stockDay.itemLowLevel', { unit })}
          </Text>
          <PlainTextInput
            value={lowLevel}
            onChangeText={(v) => setLowLevel(v.replace(/[^0-9.,]/g, ''))}
            keyboardType="decimal-pad"
            placeholder={t('stockDay.itemLowLevelPlaceholder')}
            placeholderTextColor={tk.placeholder}
            accessibilityLabel={t('stockDay.itemLowLevel', { unit })}
            style={field}
          />
          <Text style={[styles.hint, { color: tk.textMuted }]}>
            {t('stockDay.itemLowLevelHint')}
          </Text>
          {failed ? (
            <Text style={[styles.hint, { color: tk.danger }]} accessibilityLiveRegion="polite">
              {t('stockDay.addRefused')}
            </Text>
          ) : null}
          <AppButton
            label={t('stockDay.addItemSave')}
            size="lg"
            loading={busy}
            disabled={!input || busy}
            onPress={() => void save()}
          />
        </ScrollView>
      </View>
    </Modal>
  );
}

/** Inside an item's sheet: add or remove an amount, and the item's recent history. */
export function AdjustStockSection({
  kitchenId,
  ingredientId,
  unit,
  onAdjusted,
}: {
  kitchenId: string;
  ingredientId: string;
  unit: string;
  onAdjusted: (outcome: Exclude<QueuedOutcome, 'failed'>) => void;
}) {
  const { t, i18n } = useTranslation();
  const tk = useTheme();
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const history = useQuery({
    queryKey: ['inventory', 'history', kitchenId, ingredientId],
    queryFn: () => getInventoryHistory(kitchenId, ingredientId),
    enabled: Boolean(kitchenId && ingredientId),
  });
  const value = parseStockQuantity(amount);
  const valid = value !== null && value > 0;

  const adjust = async (change: 'add' | 'remove') => {
    if (!valid || busy) return;
    setBusy(true);
    setFailed(false);
    try {
      const outcome = await enqueueAndFlush(kitchenId, 'stock.update_quantity', {
        resourceId: ingredientId,
        ingredient_id: ingredientId,
        quantity: String(value),
        change,
        entry_type: 'adjustment',
      });
      if (outcome === 'failed') {
        setFailed(true);
        return;
      }
      setAmount('');
      await history.refetch();
      onAdjusted(outcome);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  const entries: InventoryEntryDto[] = (history.data ?? []).slice(0, 5);
  return (
    <View style={styles.adjust}>
      <Text style={[styles.label, { color: tk.textMuted }]}>
        {t('stockDay.adjustTitle', { unit })}
      </Text>
      <PlainTextInput
        value={amount}
        onChangeText={(v) => setAmount(v.replace(/[^0-9.,]/g, ''))}
        keyboardType="decimal-pad"
        placeholder="0"
        placeholderTextColor={tk.placeholder}
        accessibilityLabel={t('stockDay.adjustTitle', { unit })}
        style={[styles.input, { color: tk.text, borderColor: tk.border }]}
      />
      <View style={styles.adjustRow}>
        <View style={styles.flex}>
          <AppButton
            label={t('stockDay.adjustRemove')}
            variant="secondary"
            disabled={!valid || busy}
            onPress={() => void adjust('remove')}
          />
        </View>
        <View style={styles.flex}>
          <AppButton
            label={t('stockDay.adjustAdd')}
            variant="secondary"
            disabled={!valid || busy}
            onPress={() => void adjust('add')}
          />
        </View>
      </View>
      {failed ? (
        <Text style={[styles.hint, { color: tk.danger }]} accessibilityLiveRegion="polite">
          {t('stockDay.adjustRefused')}
        </Text>
      ) : null}
      <Text style={[styles.label, { color: tk.textMuted }]}>{t('stockDay.historyTitle')}</Text>
      {history.isError ? (
        <Text style={[styles.hint, { color: tk.danger }]}>{t('stockDay.loadError')}</Text>
      ) : null}
      {history.data && entries.length === 0 ? (
        <Text style={[styles.hint, { color: tk.textMuted }]}>{t('stockDay.historyNone')}</Text>
      ) : null}
      {entries.map((e) => (
        <View key={e.id} style={[styles.historyRow, { borderBottomColor: tk.border }]}>
          <Text style={[styles.hint, { color: tk.text }]}>
            {t(`stockDay.entryType.${entryTypeKey(e.entry_type)}`)}
          </Text>
          <Text style={[styles.hint, { color: tk.textMuted }]}>
            {t('stockDay.historyRow', {
              qty: formatQuantity(e.quantity, i18n.language),
              unit,
              date: formatDate(e.recorded_at, i18n.language),
              time: formatTime(e.recorded_at),
            })}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  backdrop: { flex: 1 },
  sheet: {
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    maxHeight: '85%',
  },
  body: { padding: spacing.md, paddingBottom: spacing.xl, gap: spacing.sm },
  title: { fontSize: fontSize.xl, fontWeight: fontWeight.bold, marginBottom: spacing.sm },
  label: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, marginTop: spacing.xs },
  hint: { fontSize: fontSize.sm },
  input: {
    minHeight: MIN_TOUCH_SIZE + 4,
    borderWidth: 1.5,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    fontSize: fontSize.base,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  adjust: { gap: spacing.sm },
  adjustRow: { flexDirection: 'row', gap: spacing.sm },
  historyRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingVertical: spacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
});
