/**
 * 12 · Pay or share (Food Bundles UX spec): Pay myself / Send to restaurant / Share on
 * WhatsApp, with the message preview. Whatever the route, the requisition is saved so
 * tomorrow's Receive is pre-filled.
 *
 * Feedback round 2 (Phase 4): when the chef is connected to the restaurant's Food Bundles
 * account (Settings > Food Bundles), "Pay myself" places the order there with Mobile Money
 * and "Send to restaurant" places it on the restaurant's Food Bundles wallet. Without a
 * connection both explain how to connect, and WhatsApp always works, so ordering is never
 * blocked. After an order: Share payment and Inform the restaurant (share sheet).
 *
 * Feedback round 3 (R4): the requisition's Order button opens this screen only when ordering
 * is set up (Set up ordering, `fbSetupState`); "Share on WhatsApp" opens it with
 * `only=whatsapp`, which offers WhatsApp alone. Lines without a price are left out of the
 * total and shown as "price at confirmation" (never 0); the order's total comes from Food
 * Bundles.
 */
import { useEffect, useState } from 'react';
import { Linking, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, ChevronLeft, FileDown, MessageCircle, Share2 } from 'lucide-react-native';
import { AppButton } from '@/components/ui/AppButton';
import { AppPressable } from '@/components/ui/AppPressable';
import { useTheme } from '@/providers/ThemeProvider';
import { fontSize, fontWeight, MIN_TOUCH_SIZE, radius, spacing } from '@/lib/theme';
import { formatAmount, formatMoney } from '@/lib/money';
import { formatDayShort, formatQuantity } from '@/lib/format';
import { buildRequisitionHtml } from '@/lib/pdf-requisition';
import { sharePdf } from '@/lib/share-pdf';
import { useKitchenStore } from '@/store/kitchen-store';
import { useSessionStore } from '@/store/session-store';
import { createOrder } from '@/api/orders-api';
import { FbError, fbErrorMessageKey } from '@/api/fb-client';
import { isFoodBundlesConfigured } from '@/api/config';
import {
  useRequisitionDraft,
  useSuggestedRequisition,
  type DraftReqLine,
} from '@/features/purchasing/requisition-draft';
import { whatsappLinks, whatsappMessage } from '@/domain/calculations/requisition';
import { pricedTotals } from '@/domain/calculations/fb-cart';
import { fbCanPlaceOrders } from '@/features/food-bundles/fb-connect';
import { useFbSessionStore, type FbLink } from '@/features/food-bundles/fb-session';
import { FbCartLinesChoice } from '@/features/food-bundles/FbCartLinesChoice';
import {
  FbOrderError,
  placeFbOrder,
  type FbCartLineInfo,
  type FbOrderOutcome,
  type FbPaymentRoute,
} from '@/features/food-bundles/fb-order';
import { newRequestId } from '@/features/ai/ai-client';

type Route = 'pay' | 'restaurant' | 'whatsapp';

/** Why a Food Bundles route can't be used right now (null = it can). */
type Blocker = 'not_configured' | 'not_connected' | 'no_order_permission' | 'no_wallet_permission';

function routeBlocker(route: Route, link: FbLink | null): Blocker | null {
  if (route === 'whatsapp') return null;
  if (!isFoodBundlesConfigured()) return 'not_configured';
  if (!link) return 'not_connected';
  if (!fbCanPlaceOrders(link.kind, link.permissions)) return 'no_order_permission';
  if (
    route === 'restaurant' &&
    link.kind === 'affiliate' &&
    !link.permissions.includes('wallet.pay')
  ) {
    return 'no_wallet_permission';
  }
  return null;
}

interface Placed {
  route: Route;
  outcome: FbOrderOutcome;
  /** Order number, or the chef-backend reference when Food Bundles returned no order. */
  reference: string;
  amount: string;
}

export default function SendRequisitionScreen() {
  const { t, i18n } = useTranslation();
  const tk = useTheme();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ only?: string }>();
  const whatsappOnly = params.only === 'whatsapp';
  const qc = useQueryClient();
  const kitchen = useKitchenStore((s) => s.activeKitchen);
  const chef = useSessionStore((s) => s.chef);
  const suggestion = useSuggestedRequisition();
  const lines = useRequisitionDraft((s) => s.lines).filter((l) => l.qty > 0);
  const clearDraft = useRequisitionDraft((s) => s.clear);
  const link = useFbSessionStore((s) => s.link);
  const fbHydrated = useFbSessionStore((s) => s.hasHydrated);
  const hydrateFb = useFbSessionStore((s) => s.hydrate);
  const handleFbError = useFbSessionStore((s) => s.handleError);
  const [picked, setPicked] = useState<Route | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [placed, setPlaced] = useState<Placed | null>(null);
  const [otherLines, setOtherLines] = useState<FbCartLineInfo[] | null>(null);
  // One key per visit: a retry after a network error never saves the requisition twice.
  const [idempotencyKey] = useState(() => newRequestId());
  const currency = kitchen?.currency ?? '';
  const totals = pricedTotals(lines, currency);
  // Never "RWF 0": without any price the total is "price at confirmation".
  const totalText =
    totals.total !== null
      ? formatMoney(totals.total, currency, i18n.language)
      : t('req.priceAtConfirmation');
  const unpricedNote =
    totals.unpriced > 0 ? t('req.unpricedNote', { count: totals.unpriced }) : null;
  const forDate = suggestion.data?.for_date ?? '';
  const qty = (n: number) => formatQuantity(n, i18n.language);

  useEffect(() => {
    if (!fbHydrated) void hydrateFb();
  }, [fbHydrated, hydrateFb]);

  // Connected → the main button orders on Food Bundles; otherwise WhatsApp.
  const route: Route = whatsappOnly
    ? 'whatsapp'
    : (picked ?? (routeBlocker('pay', link) === null ? 'pay' : 'whatsapp'));

  const message = whatsappMessage(
    {
      title: t('req.msgTitle', { kitchen: kitchen?.name ?? '' }),
      subtitle: t('req.msgSubtitle', {
        date: forDate ? formatDayShort(forDate, i18n.language) : '',
        chef: chef?.name ?? t('commands.chef'),
      }),
      total: [
        totals.total !== null
          ? t('req.msgTotal', {
              total: formatAmount(totals.total, currency, i18n.language),
              currency,
            })
          : t('req.msgTotalUnknown'),
        unpricedNote,
      ]
        .filter(Boolean)
        .join('\n'),
      footer: t('req.msgFooter'),
    },
    lines,
    qty,
    (n, c) => formatAmount(n, c, i18n.language),
  );

  const saveRequisition = (r: Route) => {
    if (!kitchen) throw new Error('no kitchen');
    return createOrder(
      kitchen.id,
      {
        delivery_date: forDate || null,
        route: r,
        notes: r === 'whatsapp' ? t('req.orderNote') : t('req.orderNoteFb'),
        lines: lines.map((l) => ({
          catalog_product_id: l.catalogProductId ?? `custom:${l.ingredientId ?? l.key}`,
          product_name: l.note ? `${l.name} (${l.note})` : l.name,
          unit: l.unit,
          quantity_ordered: String(l.qty),
          unit_price: String(l.pricePerUnit ?? 0),
          unit_price_currency: l.currency ?? currency,
          ingredient_id: l.ingredientId,
        })),
      },
      { idempotencyKey },
    );
  };

  const fbErrorText = (e: unknown): string => {
    if (e instanceof FbOrderError) {
      return t(`req.fbError.${e.reason}`, { count: e.foreignLines });
    }
    if (e instanceof FbError) return t(fbErrorMessageKey(e));
    return t('req.sendError');
  };

  const sendWhatsApp = async () => {
    await saveRequisition('whatsapp');
    void qc.invalidateQueries({ queryKey: ['orders'] });
    const { app, web } = whatsappLinks(message);
    const canApp = await Linking.canOpenURL(app).catch(() => false);
    await Linking.openURL(canApp ? app : web);
    clearDraft();
    router.replace('/(app)/(tabs)');
  };

  const sendFoodBundles = async (
    r: 'pay' | 'restaurant',
    fb: FbLink,
    foreignPolicy?: 'replace' | 'keep',
  ) => {
    const saved = await saveRequisition(r);
    void qc.invalidateQueries({ queryKey: ['orders'] });
    const payment: FbPaymentRoute = r === 'pay' ? 'MOBILE_MONEY' : 'CASH';
    let outcome: FbOrderOutcome;
    try {
      outcome = await placeFbOrder({
        token: fb.token,
        accountId: fb.accountId,
        accountKind: fb.kind,
        foreignPolicy,
        lines: lines.map((l: DraftReqLine) => ({
          key: l.key,
          name: l.name,
          unit: l.unit,
          qty: l.qty,
          custom: l.custom,
          note: l.note,
          fbProductId: l.fbProductId ?? null,
        })),
        payment,
        billingPhone: r === 'pay' ? chef?.phoneNumber : undefined,
        freeTextHeader: t('req.fbFreeTextHeader'),
        note: t('req.fbOrderNote', { kitchen: kitchen?.name ?? '' }),
        deliveryDate: forDate || undefined,
        formatQty: qty,
      });
    } catch (e) {
      // An owner's cart holds lines this app did not add: the chef chooses (never stuck).
      if (e instanceof FbOrderError && e.reason === 'cart_has_lines') {
        setOtherLines(e.lines);
        return;
      }
      await handleFbError(e);
      setError(fbErrorText(e));
      return;
    }
    setOtherLines(null);
    clearDraft();
    setPlaced({
      route: r,
      outcome,
      reference: outcome.order?.orderNumber ?? saved.id.slice(-8).toUpperCase(),
      // The amount Food Bundles charged: the order total, else the cart it priced.
      amount: outcome.order
        ? formatMoney(outcome.order.totalAmount, currency || 'RWF', i18n.language)
        : outcome.cart && outcome.cart.totalAmount > 0
          ? formatMoney(outcome.cart.totalAmount, currency || 'RWF', i18n.language)
          : totalText,
    });
  };

  const send = async (foreignPolicy?: 'replace' | 'keep') => {
    if (sending || !kitchen || lines.length === 0) return;
    if (routeBlocker(route, link) !== null) return;
    setSending(true);
    setError(null);
    try {
      if (route === 'whatsapp' || !link) await sendWhatsApp();
      else await sendFoodBundles(route, link, foreignPolicy);
    } catch {
      setError(t('req.sendError'));
    } finally {
      setSending(false);
    }
  };

  const downloadPdf = () =>
    sharePdf(
      buildRequisitionHtml({
        orderId: forDate.replace(/-/g, '') || 'draft',
        status: 'requisition',
        createdAt: new Date().toISOString(),
        deliveryDate: forDate || null,
        notes: null,
        kitchenName: kitchen?.name ?? '',
        lines: lines.map((l) => ({
          product_name: l.note ? `${l.name} (${l.note})` : l.name,
          unit: l.unit,
          quantity_ordered: String(l.qty),
          unit_price: String(l.pricePerUnit ?? 0),
          currency: l.currency ?? currency,
        })),
        lang: i18n.language,
      }),
      t('req.pdfTitle', { kitchen: kitchen?.name ?? '' }),
      t,
    );

  if (placed) {
    return (
      <PlacedView
        placed={placed}
        kitchenName={kitchen?.name ?? ''}
        chefName={chef?.name ?? t('commands.chef')}
        phone={chef?.phoneNumber ?? ''}
      />
    );
  }

  const blockerText = (b: Blocker) => t(`req.fbBlocked.${b}`);

  const allOptions: { route: Route; title: string; body: string }[] = [
    { route: 'pay', title: t('req.payMyself'), body: t('req.payMyselfFbBody') },
    { route: 'restaurant', title: t('req.sendRestaurant'), body: t('req.sendRestaurantFbBody') },
    { route: 'whatsapp', title: t('req.shareWhatsApp'), body: t('req.shareWhatsAppBody') },
  ];
  const options = whatsappOnly ? allOptions.filter((o) => o.route === 'whatsapp') : allOptions;
  // The restaurant's name, never an id or a blank.
  const restaurantLabel = link?.restaurantName || t('req.theRestaurant');

  const buttonLabel =
    route === 'whatsapp'
      ? t('req.shareWhatsApp')
      : route === 'pay'
        ? t('req.orderPay', { total: totalText })
        : t('req.orderRestaurant');

  return (
    <View style={[styles.root, { backgroundColor: tk.surface }]}>
      <View
        style={[
          styles.header,
          {
            paddingTop: insets.top + spacing.sm,
            backgroundColor: tk.surfaceRaised,
            borderBottomColor: tk.border,
          },
        ]}
      >
        <AppPressable
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel={t('common.back')}
          style={styles.iconBtn}
        >
          <ChevronLeft size={26} color={tk.text} />
        </AppPressable>
        <View style={styles.flex}>
          <Text style={[styles.title, { color: tk.text }]} accessibilityRole="header">
            {t('req.sendTitle')}
          </Text>
          <Text style={[styles.sub, { color: tk.textMuted }]}>
            {t('req.items', { count: totals.items })} · {totalText}
          </Text>
        </View>
        <AppPressable
          onPress={() => void downloadPdf()}
          disabled={lines.length === 0}
          accessibilityRole="button"
          accessibilityLabel={t('req.pdf')}
          style={styles.iconBtn}
        >
          <FileDown size={24} color={tk.link} />
        </AppPressable>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <Text style={[styles.section, { color: tk.textMuted }]}>{t('req.howToBuy')}</Text>
        {options.map((o) => {
          const blocker = routeBlocker(o.route, link);
          const available = blocker === null;
          const selected = route === o.route;
          return (
            <AppPressable
              key={o.route}
              onPress={() => setPicked(o.route)}
              accessibilityRole="radio"
              accessibilityState={{ selected, disabled: !available }}
              accessibilityLabel={available ? o.title : `${o.title}: ${blockerText(blocker)}`}
              style={[
                styles.option,
                {
                  backgroundColor: selected ? tk.primaryTint : tk.surfaceRaised,
                  borderColor: selected ? tk.primary : tk.border,
                },
              ]}
            >
              <View style={[styles.radio, { borderColor: selected ? tk.primary : tk.textMuted }]}>
                {selected ? <View style={[styles.dot, { backgroundColor: tk.primary }]} /> : null}
              </View>
              <View style={styles.flex}>
                <Text style={[styles.optionTitle, { color: available ? tk.text : tk.textMuted }]}>
                  {o.title}
                </Text>
                <Text style={[styles.sub, { color: tk.textMuted }]}>
                  {available ? o.body : blockerText(blocker)}
                </Text>
                {selected && blocker === 'not_connected' ? (
                  <AppPressable
                    onPress={() => router.push('/(app)/food-bundles/setup')}
                    accessibilityRole="link"
                    accessibilityLabel={t('req.fbConnect')}
                    style={styles.connect}
                  >
                    <Text style={[styles.connectText, { color: tk.link }]}>
                      {t('req.fbConnect')}
                    </Text>
                  </AppPressable>
                ) : null}
              </View>
            </AppPressable>
          );
        })}

        {route === 'whatsapp' ? (
          <>
            <Text style={[styles.section, { color: tk.textMuted }]}>{t('req.preview')}</Text>
            <View
              style={[styles.preview, { backgroundColor: tk.primaryTint, borderColor: tk.border }]}
            >
              <Text style={[styles.previewText, { color: tk.text }]} selectable>
                {message}
              </Text>
            </View>
          </>
        ) : routeBlocker(route, link) === null ? (
          // Only for a usable route: a blocked one already says why on its card.
          <Text style={[styles.sub, { color: tk.textMuted }]}>
            {route === 'pay'
              ? t('req.fbPayHint', { phone: chef?.phoneNumber ?? '' })
              : t('req.fbRestaurantHint', { restaurant: restaurantLabel })}
          </Text>
        ) : null}
        {otherLines && route !== 'whatsapp' ? (
          <FbCartLinesChoice
            lines={otherLines}
            busy={sending}
            onChoose={(policy) => void send(policy)}
          />
        ) : null}
        {unpricedNote ? (
          <Text style={[styles.sub, { color: tk.textMuted }]}>{unpricedNote}</Text>
        ) : null}
        {error ? (
          <Text style={[styles.error, { color: tk.danger }]} accessibilityRole="alert">
            {error}
          </Text>
        ) : null}
      </ScrollView>

      <View
        style={[
          styles.footer,
          {
            backgroundColor: tk.surfaceRaised,
            borderTopColor: tk.border,
            paddingBottom: Math.max(insets.bottom, spacing.md),
          },
        ]}
      >
        <AppButton
          label={buttonLabel}
          icon={route === 'whatsapp' ? MessageCircle : undefined}
          size="lg"
          loading={sending}
          disabled={routeBlocker(route, link) !== null || lines.length === 0}
          onPress={() => void send()}
        />
      </View>
    </View>
  );
}

/** After a Food Bundles order: what happened, payment, and the two share actions. */
function PlacedView({
  placed,
  kitchenName,
  chefName,
  phone,
}: {
  placed: Placed;
  kitchenName: string;
  chefName: string;
  phone: string;
}) {
  const { t, i18n } = useTranslation();
  const tk = useTheme();
  const insets = useSafeAreaInsets();
  const { outcome, reference, amount } = placed;
  const method = placed.route === 'pay' ? t('req.methodMomo') : t('req.methodWallet');
  const freeText = outcome.freeText
    .map((l) => `${l.name} – ${formatQuantity(l.qty, i18n.language)} ${l.unit}`)
    .join('\n');

  const sharePayment = () =>
    void Share.share({
      message: [
        t('req.payShareTitle', { kitchen: kitchenName }),
        t('req.payShareOrder', { reference }),
        t('req.payShareAmount', { amount }),
        t('req.payShareMethod', { method }),
        outcome.redirectUrl ? t('req.payShareLink', { url: outcome.redirectUrl }) : '',
      ]
        .filter(Boolean)
        .join('\n'),
    });

  const informRestaurant = () =>
    void Share.share({
      message: [
        t('req.informMessage', { chef: chefName, kitchen: kitchenName, reference, amount }),
        freeText ? `${t('req.fbFreeTextHeader')}\n${freeText}` : '',
      ]
        .filter(Boolean)
        .join('\n\n'),
    });

  return (
    <View
      style={[styles.root, { backgroundColor: tk.surface, paddingTop: insets.top + spacing.lg }]}
    >
      <ScrollView contentContainerStyle={[styles.content, styles.placed]}>
        <CheckCircle2 size={56} color={tk.primary} />
        <Text style={[styles.title, styles.center, { color: tk.text }]} accessibilityRole="header">
          {t('req.placedTitle', { reference })}
        </Text>
        <Text style={[styles.optionTitle, { color: tk.text }]}>{amount}</Text>
        <Text style={[styles.sub, styles.center, { color: tk.textMuted }]}>
          {placed.route === 'pay' ? t('req.placedMomo', { phone }) : t('req.placedWallet')}
        </Text>
        {freeText ? (
          <View
            style={[
              styles.preview,
              styles.stretch,
              { backgroundColor: tk.surfaceRaised, borderColor: tk.border },
            ]}
          >
            <Text style={[styles.sub, { color: tk.textMuted }]}>{t('req.placedFreeText')}</Text>
            <Text style={[styles.previewText, { color: tk.text }]}>{freeText}</Text>
          </View>
        ) : null}
        {outcome.redirectUrl ? (
          <View style={styles.stretch}>
            <AppButton
              label={t('req.openPayment')}
              variant="secondary"
              onPress={() => void Linking.openURL(outcome.redirectUrl ?? '')}
            />
          </View>
        ) : null}
        <View style={[styles.stretch, styles.actions]}>
          <AppButton
            label={t('req.sharePayment')}
            variant="secondary"
            icon={Share2}
            onPress={sharePayment}
          />
          <AppButton
            label={t('req.informRestaurant')}
            variant="secondary"
            icon={MessageCircle}
            onPress={informRestaurant}
          />
        </View>
      </ScrollView>
      <View
        style={[
          styles.footer,
          {
            backgroundColor: tk.surfaceRaised,
            borderTopColor: tk.border,
            paddingBottom: Math.max(insets.bottom, spacing.md),
          },
        ]}
      >
        <AppButton
          label={t('req.done')}
          size="lg"
          onPress={() => router.replace('/(app)/(tabs)')}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  center: { textAlign: 'center' },
  stretch: { alignSelf: 'stretch' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.sm,
    paddingBottom: spacing.sm + 2,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  iconBtn: {
    width: MIN_TOUCH_SIZE,
    height: MIN_TOUCH_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontSize: fontSize['2xl'], fontWeight: fontWeight.bold },
  sub: { fontSize: fontSize.sm },
  content: { padding: spacing.md, gap: spacing.md, paddingBottom: spacing['2xl'] },
  placed: { alignItems: 'center' },
  actions: { gap: spacing.sm },
  section: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.bold,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
  },
  option: {
    flexDirection: 'row',
    gap: spacing.md,
    alignItems: 'flex-start',
    borderRadius: radius.xl,
    borderWidth: 1.5,
    padding: spacing.md,
  },
  radio: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  dot: { width: 14, height: 14, borderRadius: 7 },
  optionTitle: { fontSize: fontSize.lg, fontWeight: fontWeight.bold },
  connect: { minHeight: MIN_TOUCH_SIZE, justifyContent: 'center', alignSelf: 'flex-start' },
  connectText: { fontSize: fontSize.base, fontWeight: fontWeight.bold },
  preview: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, padding: spacing.md },
  previewText: { fontSize: fontSize.base, lineHeight: 24 },
  error: { fontSize: fontSize.sm, textAlign: 'center' },
  footer: { padding: spacing.md, borderTopWidth: StyleSheet.hairlineWidth },
});
