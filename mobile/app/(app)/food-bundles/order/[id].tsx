/**
 * A Food Bundles order (feedback round 3, R5): the result after checkout and the order detail
 * from My orders. Order number, status, total, payment status and tracking steps.
 *
 * - Payment waiting: Mobile Money shows "approve the prompt on your phone"; card offers the
 *   card page (in-app browser). Checked about every 5 s for about 3 minutes, then by hand
 *   ("I paid, check again"); "Close, I'll check later" is the way out.
 * - A payment link (card): Copy, and Share by Email, SMS or WhatsApp with an optional message
 *   (default: a friendly line with the order number, the amount and the link; never the items).
 *   A method without a link says so.
 * - The payment being waited for is stored (`fb-pending-payment`): after the app is killed it
 *   opens here again at launch. Paid -> the requisition draft is cleared; failed -> kept.
 */
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useFbOrderingAvailable } from '@/features/food-bundles/fb-availability';
import { FbOrderingUnavailableScreen } from '@/features/food-bundles/FbOrderingUnavailable';
import * as Clipboard from 'expo-clipboard';
import * as WebBrowser from 'expo-web-browser';
import {
  CheckCircle2,
  Circle,
  Copy,
  CreditCard,
  Mail,
  MessageCircle,
  MessageSquare,
  XCircle,
} from 'lucide-react-native';
import { AppButton } from '@/components/ui/AppButton';
import { AppCard } from '@/components/ui/AppCard';
import { AppHeader, AppScreen } from '@/components/ui/AppScreen';
import { AppTextField } from '@/components/ui/AppTextField';
import { useTheme } from '@/providers/ThemeProvider';
import { fontSize, fontWeight, spacing } from '@/lib/theme';
import { formatMoney } from '@/lib/money';
import { formatDayShort, formatQuantity } from '@/lib/format';
import { fbErrorMessageKey } from '@/api/fb-client';
import {
  FB_ORDER_STEPS,
  fbMailtoUrl,
  fbOrderStepIndex,
  fbPaymentKind,
  fbShareMessage,
  fbSmsUrl,
  fbWhatsAppUrl,
  type FbPaymentKind,
} from '@/domain/calculations/fb-payment';
import { useFbOrder } from '@/features/food-bundles/useFbOrder';
import {
  clearFbPendingPayment,
  readFbPendingPayment,
} from '@/features/food-bundles/fb-pending-payment';
import { FB_CURRENCY } from '@/features/food-bundles/FbProductSheet';
import { useRequisitionDraft } from '@/features/purchasing/requisition-draft';

const KINDS: readonly FbPaymentKind[] = ['momo', 'card', 'wallet', 'voucher', 'bank', 'other'];
const ORDER_STATUSES = [...FB_ORDER_STEPS, 'CANCELLED', 'REFUNDED'] as readonly string[];
const PAYMENT_STATUSES = [
  'PENDING',
  'PROCESSING',
  'COMPLETED',
  'FAILED',
  'CANCELLED',
  'REFUNDED',
  'VOUCHER_CREDIT',
] as readonly string[];

export default function FbOrderScreen() {
  const { t } = useTranslation();
  const ordering = useFbOrderingAvailable();
  // Off until the chef server's switch is on (security hardening S2.3).
  if (!ordering) return <FbOrderingUnavailableScreen title={t('fbOrder.titleUnknown')} />;
  return <FbOrderContent />;
}

function FbOrderContent() {
  const { t, i18n } = useTranslation();
  const tk = useTheme();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const params = useLocalSearchParams<{ id: string; kind?: string; link?: string }>();
  const orderId = params.id ?? '';
  const clearDraft = useRequisitionDraft((s) => s.clear);

  const pendingQuery = useQuery({
    queryKey: ['fb', 'pending-payment'],
    queryFn: () => readFbPendingPayment(),
  });
  const pending = pendingQuery.data?.orderId === orderId ? pendingQuery.data : null;
  const state = useFbOrder(orderId, pending?.startedAt ?? null);
  const { order, phase } = state;

  const [custom, setCustom] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  const paramKind = KINDS.find((k) => k === params.kind);
  const kind: FbPaymentKind | null =
    paramKind ?? (order?.paymentMethod ? fbPaymentKind(order.paymentMethod) : null);
  const payLink = params.link || order?.redirectUrl || null;

  // The payment ended: stop resuming it at launch; when paid, the requisition is done.
  const pendingId = pending?.orderId ?? null;
  useEffect(() => {
    if (!pendingId || (phase !== 'paid' && phase !== 'failed')) return;
    if (phase === 'paid') clearDraft();
    void clearFbPendingPayment().then(() =>
      qc.invalidateQueries({ queryKey: ['fb', 'pending-payment'] }),
    );
    void qc.invalidateQueries({ queryKey: ['fb', 'orders'] });
  }, [pendingId, phase, clearDraft, qc]);

  const money = (n: number) => formatMoney(n, FB_CURRENCY, i18n.language);
  const number = order?.orderNumber ?? pending?.orderNumber ?? '';
  const amount = order ? money(order.totalAmount) : '';
  const methodName = kind ? t(`fbPay.kind.${kind}`, { defaultValue: '' }) : '';

  const statusLabel = (s: string | null) =>
    s && ORDER_STATUSES.includes(s) ? t(`fbOrder.statuses.${s}`) : t('fbOrder.statuses.unknown');
  const paymentLabel = (s: string | null) =>
    s && PAYMENT_STATUSES.includes(s) ? t(`fbOrder.payments.${s}`) : t('fbOrder.payments.unknown');

  const defaultMessage = payLink
    ? t('fbOrder.share.default', { number, amount, link: payLink })
    : '';
  const message = payLink ? fbShareMessage(defaultMessage, custom, payLink) : '';

  const open = async (url: string) => {
    setNotice(null);
    try {
      await Linking.openURL(url);
    } catch {
      setNotice(t('fbOrder.share.openFailed'));
    }
  };
  const copy = async () => {
    await Clipboard.setStringAsync(message);
    setNotice(t('fbOrder.share.copied'));
  };
  const openCardPage = async () => {
    if (!payLink) return;
    // In-app browser; when the chef closes it, check the payment at once.
    await WebBrowser.openBrowserAsync(payLink);
    state.checkAgain();
  };
  const closeForNow = async () => {
    await clearFbPendingPayment();
    await qc.invalidateQueries({ queryKey: ['fb', 'pending-payment'] });
    router.replace('/(app)/food-bundles/orders');
  };

  const title = number ? t('fbOrder.title', { number }) : t('fbOrder.titleUnknown');

  if (state.isLoading && !order) {
    return (
      <AppScreen>
        <AppHeader title={title} showBack />
        <View style={styles.center}>
          <ActivityIndicator color={tk.primary} />
        </View>
      </AppScreen>
    );
  }

  if (!order) {
    return (
      <AppScreen>
        <AppHeader title={title} showBack />
        <View style={styles.content}>
          <Text style={[styles.body, { color: tk.danger }]} accessibilityRole="alert">
            {state.error ? t(fbErrorMessageKey(state.error)) : t('fbOrder.loadError')}
          </Text>
          <AppButton label={t('fbOrder.retry')} onPress={state.checkAgain} />
          <AppButton
            label={t('fbOrder.myOrders')}
            variant="ghost"
            onPress={() => router.replace('/(app)/food-bundles/orders')}
          />
        </View>
      </AppScreen>
    );
  }

  const step = fbOrderStepIndex(state.orderStatus ?? order.status);
  const waiting = phase === 'waiting';

  return (
    <AppScreen>
      <AppHeader title={title} showBack />
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + spacing['2xl'] }]}
      >
        <AppCard highlighted={phase === 'paid'}>
          <View style={styles.row}>
            {phase === 'paid' ? (
              <CheckCircle2 size={28} color={tk.primary} />
            ) : phase === 'failed' ? (
              <XCircle size={28} color={tk.danger} />
            ) : (
              <ActivityIndicator color={tk.primary} />
            )}
            <View style={styles.flex}>
              <Text style={[styles.amount, { color: tk.text }]}>{amount}</Text>
              <Text style={[styles.body, { color: tk.textMuted }]}>
                {t('fbOrder.payment')}: {paymentLabel(state.paymentStatus)}
                {methodName ? ` · ${methodName}` : ''}
              </Text>
              <Text style={[styles.body, { color: tk.textMuted }]}>
                {t('fbOrder.status')}: {statusLabel(state.orderStatus)}
              </Text>
            </View>
          </View>
          {order.deliveryFee && order.deliveryFee > 0 ? (
            <Text style={[styles.small, { color: tk.textMuted }]}>
              {t('fbOrder.deliveryFee')}: {money(order.deliveryFee)}
            </Text>
          ) : null}
        </AppCard>

        {phase === 'paid' ? (
          <Text style={[styles.body, { color: tk.text }]}>{t('fbOrder.paid')}</Text>
        ) : null}
        {phase === 'failed' ? (
          <View style={styles.gap}>
            <Text style={[styles.body, { color: tk.danger }]} accessibilityRole="alert">
              {t('fbOrder.failed')}
            </Text>
            <AppButton
              label={t('fbOrder.orderAgain')}
              variant="secondary"
              onPress={() => router.replace('/(app)/requisition/send')}
            />
          </View>
        ) : null}

        {waiting ? (
          <AppCard>
            <Text style={[styles.cardTitle, { color: tk.text }]} accessibilityRole="header">
              {kind === 'card' ? t('fbOrder.cardWait') : t('fbOrder.momoWait')}
            </Text>
            <Text style={[styles.body, { color: tk.textMuted }]}>
              {kind === 'card' ? t('fbOrder.cardWaitHint') : t('fbOrder.momoWaitHint')}
            </Text>
            {!state.polling ? (
              <Text style={[styles.body, { color: tk.text }]} accessibilityLiveRegion="polite">
                {t('fbOrder.stillWaiting')}
              </Text>
            ) : null}
            <View style={styles.gap}>
              {kind === 'card' && payLink ? (
                <AppButton
                  label={t('fbOrder.openCard')}
                  icon={CreditCard}
                  onPress={() => void openCardPage()}
                />
              ) : null}
              <AppButton
                label={t('fbOrder.checkAgain')}
                variant="secondary"
                loading={state.checking}
                disabled={state.checking}
                onPress={state.checkAgain}
              />
              <AppButton
                label={t('fbOrder.checkLater')}
                variant="ghost"
                onPress={() => void closeForNow()}
              />
            </View>
          </AppCard>
        ) : null}

        {phase !== 'paid' ? (
          payLink ? (
            <AppCard>
              <Text style={[styles.cardTitle, { color: tk.text }]} accessibilityRole="header">
                {t('fbOrder.share.title')}
              </Text>
              <Text style={[styles.body, { color: tk.textMuted }]}>{t('fbOrder.share.body')}</Text>
              <Text style={[styles.body, { color: tk.link }]} selectable>
                {payLink}
              </Text>
              <AppTextField
                label={t('fbOrder.share.message')}
                value={custom}
                onChangeText={setCustom}
                placeholder={defaultMessage}
                multiline
                numberOfLines={3}
                maxLength={500}
              />
              <View style={styles.shareRow}>
                <View style={styles.shareCell}>
                  <AppButton
                    label={t('fbOrder.share.copy')}
                    icon={Copy}
                    variant="secondary"
                    accessibilityHint={t('fbOrder.share.copyHint')}
                    onPress={() => void copy()}
                  />
                </View>
                <View style={styles.shareCell}>
                  <AppButton
                    label={t('fbOrder.share.email')}
                    icon={Mail}
                    variant="secondary"
                    onPress={() =>
                      void open(fbMailtoUrl(t('fbOrder.share.subject', { number }), message))
                    }
                  />
                </View>
              </View>
              <View style={styles.shareRow}>
                <View style={styles.shareCell}>
                  <AppButton
                    label={t('fbOrder.share.sms')}
                    icon={MessageSquare}
                    variant="secondary"
                    onPress={() => void open(fbSmsUrl(message, Platform.OS))}
                  />
                </View>
                <View style={styles.shareCell}>
                  <AppButton
                    label={t('fbOrder.share.whatsapp')}
                    icon={MessageCircle}
                    variant="secondary"
                    onPress={() => void open(fbWhatsAppUrl(message))}
                  />
                </View>
              </View>
              {notice ? (
                <Text
                  style={[styles.small, { color: tk.textMuted }]}
                  accessibilityLiveRegion="polite"
                >
                  {notice}
                </Text>
              ) : null}
            </AppCard>
          ) : kind && kind !== 'card' ? (
            <Text style={[styles.body, { color: tk.textMuted }]}>
              {t('fbOrder.share.noLink', { method: methodName })}
            </Text>
          ) : null
        ) : null}

        <Text style={[styles.section, { color: tk.textMuted }]}>{t('fbOrder.tracking')}</Text>
        <AppCard>
          {step < 0 ? (
            <Text style={[styles.body, { color: tk.text }]}>{statusLabel(state.orderStatus)}</Text>
          ) : (
            FB_ORDER_STEPS.map((s, i) => {
              const done = i <= step;
              return (
                <View
                  key={s}
                  style={styles.step}
                  accessible
                  accessibilityLabel={`${t(`fbOrder.statuses.${s}`)}${i === step ? ' ✓' : ''}`}
                >
                  {done ? (
                    <CheckCircle2 size={20} color={tk.primary} />
                  ) : (
                    <Circle size={20} color={tk.textMuted} />
                  )}
                  <Text
                    style={[
                      styles.body,
                      {
                        color: done ? tk.text : tk.textMuted,
                        fontWeight: i === step ? fontWeight.bold : fontWeight.regular,
                      },
                    ]}
                  >
                    {t(`fbOrder.statuses.${s}`)}
                  </Text>
                </View>
              );
            })
          )}
        </AppCard>

        {order.requestedDelivery || order.billingAddress ? (
          <AppCard>
            {order.requestedDelivery ? (
              <Text style={[styles.body, { color: tk.text }]}>
                {t('fbOrder.deliveryDay')}:{' '}
                {formatDayShort(order.requestedDelivery.slice(0, 10), i18n.language)}
              </Text>
            ) : null}
            {order.billingAddress ? (
              <Text style={[styles.body, { color: tk.text }]}>
                {t('fbOrder.address')}: {order.billingAddress}
              </Text>
            ) : null}
          </AppCard>
        ) : null}

        {order.items.length > 0 ? (
          <>
            <Text style={[styles.section, { color: tk.textMuted }]}>{t('fbOrder.items')}</Text>
            <AppCard>
              {order.items.map((item, i) => (
                <View key={`${item.name}-${i}`} style={styles.itemRow}>
                  <Text style={[styles.body, styles.flex, { color: tk.text }]}>
                    {item.name} · {formatQuantity(item.quantity, i18n.language)} {item.unit}
                  </Text>
                  <Text style={[styles.body, { color: tk.text }]}>{money(item.subtotal)}</Text>
                </View>
              ))}
            </AppCard>
          </>
        ) : null}

        <View style={styles.gap}>
          <AppButton
            label={t('fbOrder.done')}
            size="lg"
            onPress={() => router.replace('/(app)/(tabs)')}
          />
          <AppButton
            label={t('fbOrder.myOrders')}
            variant="ghost"
            onPress={() => router.replace('/(app)/food-bundles/orders')}
          />
        </View>
      </ScrollView>
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.md, gap: spacing.md },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  flex: { flex: 1 },
  gap: { gap: spacing.sm, marginTop: spacing.sm },
  amount: { fontSize: fontSize['2xl'], fontWeight: fontWeight.bold },
  cardTitle: { fontSize: fontSize.lg, fontWeight: fontWeight.bold, marginBottom: spacing.xs },
  body: { fontSize: fontSize.base },
  small: { fontSize: fontSize.sm, marginTop: spacing.xs },
  section: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.bold,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
  },
  shareRow: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm },
  shareCell: { flex: 1 },
  step: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 32 },
  itemRow: { flexDirection: 'row', gap: spacing.sm, paddingVertical: spacing.xs },
});
