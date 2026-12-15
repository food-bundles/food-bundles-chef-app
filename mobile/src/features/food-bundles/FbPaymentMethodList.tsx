/**
 * Payment methods for a Food Bundles order (feedback round 3, R5), as radio cards with a
 * friendly name and icon (never the id or the raw upper-case name). Only methods the app can
 * complete are shown: Mobile Money, Card and the restaurant's wallet. Vouchers (SMS code, loan
 * sessions) and bank transfer are hidden for now. Each card says whether it gives a payment link.
 */
import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { CreditCard, Smartphone, Wallet } from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';
import type { FbPaymentMethod } from '@/api/fb-client';
import { AppPressable } from '@/components/ui/AppPressable';
import { fbPaymentKind, type FbPaymentKind } from '@/domain/calculations/fb-payment';
import { fontSize, fontWeight, radius, spacing } from '@/lib/theme';
import { useTheme } from '@/providers/ThemeProvider';

const ICONS: Partial<Record<FbPaymentKind, LucideIcon>> = {
  momo: Smartphone,
  card: CreditCard,
  wallet: Wallet,
};

export interface FbPaymentMethodListProps {
  methods: FbPaymentMethod[];
  selectedId: string | null;
  onSelect: (method: FbPaymentMethod) => void;
  /** Why a method cannot be picked (e.g. the restaurant did not allow its wallet), or null. */
  blockedReason: (kind: FbPaymentKind) => string | null;
  /** Card text per kind (phone for Mobile Money, restaurant for the wallet). */
  bodyFor: (kind: FbPaymentKind) => string;
}

export function FbPaymentMethodList({
  methods,
  selectedId,
  onSelect,
  blockedReason,
  bodyFor,
}: FbPaymentMethodListProps) {
  const { t } = useTranslation();
  const tk = useTheme();
  return (
    <View style={styles.list} accessibilityRole="radiogroup">
      {methods.map((m) => {
        const kind = fbPaymentKind(m.name);
        const Icon = ICONS[kind] ?? Wallet;
        const blocked = blockedReason(kind);
        const selected = m.id === selectedId;
        const title = t(`fbPay.kind.${kind}`);
        const body = blocked ?? bodyFor(kind);
        return (
          <AppPressable
            key={m.id}
            onPress={() => onSelect(m)}
            disabled={blocked !== null}
            accessibilityRole="radio"
            accessibilityState={{ selected, disabled: blocked !== null }}
            accessibilityLabel={`${title}. ${body}`}
            style={[
              styles.option,
              {
                backgroundColor: selected ? tk.primaryTint : tk.surfaceRaised,
                borderColor: selected ? tk.primary : tk.border,
              },
            ]}
          >
            <View style={[styles.icon, { backgroundColor: tk.primaryTint }]}>
              <Icon size={22} color={blocked ? tk.textMuted : tk.primary} />
            </View>
            <View style={styles.text}>
              <Text style={[styles.title, { color: blocked ? tk.textMuted : tk.text }]}>
                {title}
              </Text>
              <Text style={[styles.body, { color: blocked ? tk.danger : tk.textMuted }]}>
                {body}
              </Text>
            </View>
            <View style={[styles.radio, { borderColor: selected ? tk.primary : tk.textMuted }]}>
              {selected ? <View style={[styles.dot, { backgroundColor: tk.primary }]} /> : null}
            </View>
          </AppPressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.sm },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderRadius: radius.xl,
    borderWidth: 1.5,
    padding: spacing.md,
    minHeight: 64,
  },
  icon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, gap: 2 },
  title: { fontSize: fontSize.lg, fontWeight: fontWeight.bold },
  body: { fontSize: fontSize.sm },
  radio: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: { width: 14, height: 14, borderRadius: 7 },
});
