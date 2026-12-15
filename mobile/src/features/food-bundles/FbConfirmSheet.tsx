/**
 * The confirmation before a Food Bundles order is placed (feedback round 3, R5; money
 * safety): what is ordered, the items subtotal, that the delivery fee is added by Food
 * Bundles, who pays and the restaurant. The confirm button is disabled while the order is
 * being placed, so it cannot be sent twice.
 */
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppButton } from '@/components/ui/AppButton';
import { fontSize, fontWeight, radius, spacing } from '@/lib/theme';
import { useTheme } from '@/providers/ThemeProvider';

export interface FbConfirmRow {
  label: string;
  value: string;
}

export interface FbConfirmSheetProps {
  visible: boolean;
  rows: FbConfirmRow[];
  /** Extra lines under the rows (free-text items, the charge warning). */
  notes: string[];
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function FbConfirmSheet({
  visible,
  rows,
  notes,
  busy,
  onConfirm,
  onCancel,
}: FbConfirmSheetProps) {
  const { t } = useTranslation();
  const tk = useTheme();
  const insets = useSafeAreaInsets();
  // While the order is being placed the sheet cannot be closed (the request is running).
  const cancel = () => {
    if (!busy) onCancel();
  };
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={cancel}>
      <Pressable
        style={[styles.backdrop, { backgroundColor: tk.overlay }]}
        onPress={cancel}
        accessibilityLabel={t('common.dismissDialog')}
      >
        <Pressable
          style={[
            styles.sheet,
            {
              backgroundColor: tk.surfaceRaised,
              paddingBottom: Math.max(insets.bottom, spacing.md),
            },
          ]}
          onPress={() => undefined}
          accessibilityRole="alert"
          accessibilityViewIsModal
        >
          <Text style={[styles.title, { color: tk.text }]} accessibilityRole="header">
            {t('fbPay.confirm.title')}
          </Text>
          <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent}>
            {rows.map((row) => (
              <View
                key={row.label}
                style={[styles.row, { borderBottomColor: tk.border }]}
                accessible
                accessibilityLabel={`${row.label}: ${row.value}`}
              >
                <Text style={[styles.label, { color: tk.textMuted }]}>{row.label}</Text>
                <Text style={[styles.value, { color: tk.text }]}>{row.value}</Text>
              </View>
            ))}
            {notes.map((note) => (
              <Text key={note} style={[styles.note, { color: tk.textMuted }]}>
                {note}
              </Text>
            ))}
          </ScrollView>
          {busy ? (
            <View style={styles.busy} accessibilityLiveRegion="polite">
              <ActivityIndicator color={tk.primary} />
              <Text style={[styles.note, { color: tk.text }]}>{t('fbPay.placing')}</Text>
            </View>
          ) : null}
          <View style={styles.actions}>
            <AppButton
              label={t('fbPay.confirm.place')}
              size="lg"
              loading={busy}
              disabled={busy}
              onPress={onConfirm}
            />
            <AppButton
              label={t('fbPay.confirm.cancel')}
              variant="ghost"
              disabled={busy}
              onPress={cancel}
            />
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.lg,
    maxHeight: '90%',
  },
  title: { fontSize: fontSize.xl, fontWeight: fontWeight.bold, marginBottom: spacing.sm },
  body: { flexGrow: 0 },
  bodyContent: { gap: spacing.xs, paddingBottom: spacing.sm },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.md,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  label: { fontSize: fontSize.sm, flexShrink: 0, maxWidth: '45%' },
  value: { fontSize: fontSize.base, fontWeight: fontWeight.semibold, flex: 1, textAlign: 'right' },
  note: { fontSize: fontSize.sm, marginTop: spacing.xs },
  busy: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.sm },
  actions: { gap: spacing.sm, marginTop: spacing.md },
});
