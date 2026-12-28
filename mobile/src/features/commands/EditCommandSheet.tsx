/**
 * Correct an open command (UI feedback, 28 Dec): its number, table, type and quantities, or
 * cancel it. Needs a connection: the server checks that the number is free and adjusts stock.
 */
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Minus, Plus } from 'lucide-react-native';
import { updateCommand, type CommandDto } from '@/api/commands-api';
import { ApiError } from '@/api/errors';
import { AppButton } from '@/components/ui/AppButton';
import { AppPressable } from '@/components/ui/AppPressable';
import { PlainTextInput } from '@/components/ui/PlainTextInput';
import { SelectableChip } from '@/components/ui/SelectableChip';
import { formatCommandNo, type CommandType } from '@/domain/rules/commands';
import { fontSize, fontWeight, MIN_TOUCH_SIZE, radius, spacing } from '@/lib/theme';
import { useTheme } from '@/providers/ThemeProvider';

const MAX_QTY = 500;

/** The message for a change the server did not take. */
function errorKey(error: unknown): string {
  if (error instanceof ApiError && error.kind === 'conflict') return 'commands.editConflict';
  if (error instanceof ApiError && error.kind === 'transport') return 'commands.editOffline';
  return 'commands.editFailed';
}

export interface EditCommandSheetProps {
  command: CommandDto;
  kitchenId: string;
  onClose: () => void;
  onSaved: () => void;
  /** Shown for a Cooking command only (a New one is declined instead). */
  onCancelCommand?: () => void;
}

/** Mount it with a `key` per command: the fields start from that command. */
export function EditCommandSheet({
  command,
  kitchenId,
  onClose,
  onSaved,
  onCancelCommand,
}: EditCommandSheetProps) {
  const { t } = useTranslation();
  const tk = useTheme();
  const [number, setNumber] = useState(String(command.number));
  const [type, setType] = useState<CommandType>(command.type);
  const [table, setTable] = useState(command.table_no ?? '');
  const [qty, setQty] = useState<Record<string, number>>(() =>
    Object.fromEntries(command.lines.map((l) => [l.id, l.accepted_qty ?? l.qty])),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const no = Number.parseInt(number, 10);
  const valid = no >= 1 && Object.values(qty).some((n) => n > 0);

  const save = async () => {
    if (!valid || busy) return;
    setBusy(true);
    setError(null);
    // Only what changed is sent, so nothing else on the command moves.
    const lines = Object.fromEntries(
      command.lines
        .filter((l) => qty[l.id] !== (l.accepted_qty ?? l.qty))
        .map((l) => [l.id, qty[l.id] ?? 0]),
    );
    try {
      await updateCommand(kitchenId, command.id, {
        ...(no !== command.number ? { number: no } : {}),
        ...(type !== command.type ? { type } : {}),
        table_no: type === 'dine_in' ? table.trim() || null : null,
        ...(Object.keys(lines).length > 0 ? { lines } : {}),
      });
      onSaved();
    } catch (e) {
      setError(t(errorKey(e)));
    } finally {
      setBusy(false);
    }
  };

  const field = [styles.input, { color: tk.text, borderColor: tk.border }];
  const step = (id: string, by: 1 | -1) =>
    setQty((q) => ({ ...q, [id]: Math.min(MAX_QTY, Math.max(0, (q[id] ?? 0) + by)) }));

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <Pressable
        style={[styles.backdrop, { backgroundColor: tk.overlay }]}
        onPress={onClose}
        accessibilityLabel={t('common.close')}
      />
      <View style={[styles.sheet, { backgroundColor: tk.surfaceRaised }]}>
        <ScrollView
          contentContainerStyle={styles.body}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
        >
          <Text style={[styles.title, { color: tk.text }]} accessibilityRole="header">
            {t('commands.editTitle', { no: formatCommandNo(command.number) })}
          </Text>
          <Text style={[styles.label, { color: tk.textMuted }]}>{t('commands.editNumber')}</Text>
          <PlainTextInput
            value={number}
            onChangeText={(v) => setNumber(v.replace(/\D/g, '').slice(0, 4))}
            keyboardType="number-pad"
            accessibilityLabel={t('commands.editNumber')}
            style={field}
          />
          <View style={styles.row}>
            <SelectableChip
              label={t('commands.dineIn')}
              selected={type === 'dine_in'}
              onPress={() => setType('dine_in')}
            />
            <SelectableChip
              label={t('commands.toGo')}
              selected={type === 'to_go'}
              onPress={() => setType('to_go')}
            />
          </View>
          {type === 'dine_in' ? (
            <>
              <Text style={[styles.label, { color: tk.textMuted }]}>
                {t('commands.editTable')}
              </Text>
              <PlainTextInput
                value={table}
                onChangeText={(v) => setTable(v.slice(0, 10))}
                accessibilityLabel={t('commands.editTable')}
                style={field}
              />
            </>
          ) : null}
          {command.lines.map((l) => (
            <View key={l.id} style={styles.row}>
              <Text style={[styles.dish, { color: tk.text }]}>{l.dish_name}</Text>
              <AppPressable
                onPress={() => step(l.id, -1)}
                accessibilityRole="button"
                accessibilityLabel={t('req.less', { name: l.dish_name })}
                style={[styles.stepBtn, { backgroundColor: tk.surface }]}
              >
                <Minus size={18} color={tk.text} />
              </AppPressable>
              <Text style={[styles.qty, { color: tk.text }]}>{qty[l.id] ?? 0}</Text>
              <AppPressable
                onPress={() => step(l.id, 1)}
                accessibilityRole="button"
                accessibilityLabel={t('req.more', { name: l.dish_name })}
                style={[styles.stepBtn, { backgroundColor: tk.surface }]}
              >
                <Plus size={18} color={tk.text} />
              </AppPressable>
            </View>
          ))}
          <Text style={[styles.label, { color: tk.textMuted }]}>{t('commands.editHint')}</Text>
          {error ? (
            <Text style={[styles.label, { color: tk.danger }]} accessibilityLiveRegion="polite">
              {error}
            </Text>
          ) : null}
          <AppButton
            label={t('commands.editSave')}
            size="lg"
            loading={busy}
            disabled={!valid || busy}
            onPress={() => void save()}
          />
          {onCancelCommand ? (
            <AppButton
              label={t('commands.cancelConfirm')}
              variant="danger"
              size="lg"
              disabled={busy}
              onPress={onCancelCommand}
            />
          ) : null}
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1 },
  sheet: { maxHeight: '85%', borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl },
  body: { padding: spacing.md, paddingBottom: spacing.xl, gap: spacing.sm },
  title: { fontSize: fontSize.xl, fontWeight: fontWeight.bold },
  label: { fontSize: fontSize.sm },
  input: {
    minHeight: MIN_TOUCH_SIZE,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    fontSize: fontSize.base,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  dish: { flex: 1, fontSize: fontSize.base },
  stepBtn: {
    width: MIN_TOUCH_SIZE,
    height: MIN_TOUCH_SIZE,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qty: {
    minWidth: MIN_TOUCH_SIZE,
    textAlign: 'center',
    fontSize: fontSize.lg,
    fontWeight: fontWeight.bold,
  },
});
