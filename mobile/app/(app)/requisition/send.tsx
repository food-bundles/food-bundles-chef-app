/**
 * Checkout (feedback round 3, R5): the requisition's Order button opens this screen once
 * ordering is set up (`fbSetupState` ready). It replaces the older "Pay myself / Send to
 * restaurant / Share on WhatsApp" choice and the item-list WhatsApp share; the PDF download stays.
 *
 * 1. Delivery (address required: a restaurant made by register has no location on Food
 *    Bundles; delivery day; notes) and billing (name, phone, email) are prefilled from the chef
 *    and the kitchen. Payment methods come from Food Bundles (names, never ids).
 * 2. "Review order" brings the cart to the requisition (nothing is charged) and opens the
 *    confirmation: items subtotal from Food Bundles, "plus delivery fee calculated by Food
 *    Bundles", who pays, the restaurant and the item count.
 * 3. "Place order and pay" starts the payment (Food Bundles charges at once) and opens the
 *    order screen, which follows the payment. Every step is guarded against a double tap.
 * The requisition is saved to the chef backend first, so tomorrow's Receive is pre-filled.
 */
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useFbOrderingAvailable } from '@/features/food-bundles/fb-availability';
import { FbOrderingUnavailableScreen } from '@/features/food-bundles/FbOrderingUnavailable';
import { CreditCard, FileDown } from 'lucide-react-native';
import { AppButton } from '@/components/ui/AppButton';
import { AppCard } from '@/components/ui/AppCard';
import { AppPressable } from '@/components/ui/AppPressable';
import { AppHeader, AppScreen } from '@/components/ui/AppScreen';
import { AppTextField } from '@/components/ui/AppTextField';
import { FormScreen } from '@/components/ui/FormScreen';
import { SelectableChip } from '@/components/ui/SelectableChip';
import { useTheme } from '@/providers/ThemeProvider';
import { fontSize, fontWeight, MIN_TOUCH_SIZE, spacing } from '@/lib/theme';
import { formatMoney } from '@/lib/money';
import { formatDayShort, formatQuantity, kitchenISODate } from '@/lib/format';
import { buildRequisitionHtml } from '@/lib/pdf-requisition';
import { sharePdf } from '@/lib/share-pdf';
import { useKitchenStore } from '@/store/kitchen-store';
import { useSessionStore } from '@/store/session-store';
import {
  linkRequisitionToFbOrder,
  requisitionPdfLabels,
  useSaveRequisition,
} from '@/features/purchasing/requisition-share';
import {
  FbError,
  fbDeliveryFeeEstimate,
  fbErrorMessageKey,
  FbPaymentFailed,
  fbPaymentMethods,
  type FbPaymentMethod,
} from '@/api/fb-client';
import { isFoodBundlesConfigured } from '@/api/config';
import {
  useRequisitionDraft,
  useSuggestedRequisition,
} from '@/features/purchasing/requisition-draft';
import { pricedTotals } from '@/domain/calculations/fb-cart';
import {
  fbDeliveryDates,
  fbPaymentGivesLink,
  fbPaymentKind,
  fbHiddenMethods,
  fbPaymentPayer,
  fbUsableMethods,
  validateFbCheckout,
  type FbCheckoutField,
  type FbCheckoutForm,
  type FbPaymentKind,
} from '@/domain/calculations/fb-payment';
import { useFbSessionStore } from '@/features/food-bundles/fb-session';
import { FbCartLinesChoice } from '@/features/food-bundles/FbCartLinesChoice';
import { FbConfirmSheet, type FbConfirmRow } from '@/features/food-bundles/FbConfirmSheet';
import { FbPaymentMethodList } from '@/features/food-bundles/FbPaymentMethodList';
import {
  checkoutFbOrder,
  FbOrderError,
  prepareFbOrder,
  type FbCartLineInfo,
  type FbPrepared,
} from '@/features/food-bundles/fb-order';
import {
  readFbPendingPayment,
  saveFbPendingPayment,
} from '@/features/food-bundles/fb-pending-payment';
import { FB_CURRENCY } from '@/features/food-bundles/FbProductSheet';

type Edits = Partial<FbCheckoutForm> & { notes?: string };

export default function CheckoutScreen() {
  const { t } = useTranslation();
  const ordering = useFbOrderingAvailable();
  // Off until the chef server's switch is on (security hardening S2.3).
  if (!ordering) return <FbOrderingUnavailableScreen title={t('fbPay.title')} />;
  return <CheckoutContent />;
}

function CheckoutContent() {
  const { t, i18n } = useTranslation();
  const tk = useTheme();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const kitchen = useKitchenStore((s) => s.activeKitchen);
  const chef = useSessionStore((s) => s.chef);
  const suggestion = useSuggestedRequisition();
  const lines = useRequisitionDraft((s) => s.lines).filter((l) => l.qty > 0);
  const saveRequisition = useSaveRequisition();
  const clearDraft = useRequisitionDraft((s) => s.clear);
  const link = useFbSessionStore((s) => s.link);
  const fbHydrated = useFbSessionStore((s) => s.hasHydrated);
  const hydrateFb = useFbSessionStore((s) => s.hydrate);
  const handleFbError = useFbSessionStore((s) => s.handleError);

  const [edits, setEdits] = useState<Edits>({});
  const [methodId, setMethodId] = useState<string | null>(null);
  const [showErrors, setShowErrors] = useState(false);
  const [prepared, setPrepared] = useState<FbPrepared | null>(null);
  const [busy, setBusy] = useState(false);
  // The ref blocks a second tap before React re-renders the disabled button.
  const busyRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [otherLines, setOtherLines] = useState<FbCartLineInfo[] | null>(null);
  // One key per visit: a retry never saves the requisition twice on the chef backend.

  useEffect(() => {
    if (!fbHydrated) void hydrateFb();
  }, [fbHydrated, hydrateFb]);

  const token = link?.token ?? '';
  const methodsQuery = useQuery({
    queryKey: ['fb', 'payment-methods'],
    enabled: isFoodBundlesConfigured(),
    queryFn: fbPaymentMethods,
    staleTime: 5 * 60 * 1000,
  });
  const feeQuery = useQuery({
    queryKey: ['fb', 'delivery-fee', link?.accountId ?? ''],
    enabled: Boolean(token),
    queryFn: () => fbDeliveryFeeEstimate(token),
    staleTime: 30 * 60 * 1000,
  });
  const pendingQuery = useQuery({
    queryKey: ['fb', 'pending-payment'],
    queryFn: () => readFbPendingPayment(),
  });
  const pending =
    pendingQuery.data && link && pendingQuery.data.accountId === link.accountId
      ? pendingQuery.data
      : null;

  const methods = fbUsableMethods(methodsQuery.data ?? []);
  // Listed by Food Bundles but hidden here: always said, never a silent gap.
  const hidden = fbHiddenMethods(methodsQuery.data ?? []);
  const restaurant = link?.restaurantName || t('req.theRestaurant');
  const walletBlocked = link?.kind === 'affiliate' && !link.permissions.includes('wallet.pay');
  const blockedReason = (kind: FbPaymentKind) =>
    kind === 'wallet' && walletBlocked ? t('fbPay.walletBlocked', { restaurant }) : null;
  const method = methods.find((m) => m.id === methodId && !blockedReason(fbPaymentKind(m.name)));
  const kind = method ? fbPaymentKind(method.name) : null;
  const cardMethod = methods.find((m) => fbPaymentKind(m.name) === 'card') ?? null;

  const today = kitchenISODate(kitchen?.timezone);
  const dates = fbDeliveryDates(today, 7);
  const forDate = suggestion.data?.for_date ?? '';
  const defaultDate = dates.includes(forDate) ? forDate : (dates[1] ?? today);
  const form: FbCheckoutForm = {
    billingName: edits.billingName ?? chef?.name ?? '',
    billingEmail: edits.billingEmail ?? '',
    billingPhone: edits.billingPhone ?? chef?.phoneNumber ?? '',
    billingAddress: edits.billingAddress ?? kitchen?.address ?? '',
    deliveryDate: edits.deliveryDate ?? defaultDate,
  };
  const notes = edits.notes ?? '';
  const problems = validateFbCheckout(form, kind, today);
  const problemText = (field: FbCheckoutField): string | undefined => {
    const p = problems[field];
    if (!showErrors || !p) return undefined;
    if (p === 'required') return t('fbPay.errors.required');
    if (field === 'billingPhone') return t('fbPay.errors.phone');
    if (field === 'billingEmail') return t('fbPay.errors.email');
    return t('fbPay.errors.date');
  };
  const set = (field: keyof Edits) => (value: string) => {
    setEdits((e) => ({ ...e, [field]: value }));
    setPrepared(null);
  };

  const currency = kitchen?.currency ?? '';
  const totals = pricedTotals(lines, currency);
  const money = (n: number) => formatMoney(n, FB_CURRENCY, i18n.language);
  const subtotalText =
    totals.total !== null
      ? formatMoney(totals.total, currency, i18n.language)
      : t('fbPay.subtotalUnknown');
  const feeText = feeQuery.data
    ? t('fbPay.deliveryFeeAbout', { fee: money(feeQuery.data) })
    : t('fbPay.deliveryFee');

  const methodBody = (k: FbPaymentKind) => {
    if (k === 'momo') {
      const phone = form.billingPhone.trim();
      return phone ? t('fbPay.body.momo', { phone }) : t('fbPay.body.momoNoPhone');
    }
    if (k === 'card') return t('fbPay.body.card');
    return t('fbPay.body.wallet', { restaurant });
  };

  const fbErrorText = (e: unknown): string => {
    if (e instanceof FbOrderError) return t(`req.fbError.${e.reason}`, { count: e.foreignLines });
    if (e instanceof FbPaymentFailed) {
      return e.serverMessage
        ? `${t('fbPay.failed')} ${t('fbPay.failedDetail', { message: e.serverMessage })}`
        : t('fbPay.failed');
    }
    if (e instanceof FbError) return t(fbErrorMessageKey(e));
    return t('req.sendError');
  };

  /** Step 2: bring the cart to the requisition (nothing charged) and show the confirmation. */
  const review = async (foreignPolicy?: 'replace' | 'keep') => {
    if (busyRef.current || !link || lines.length === 0) return;
    setShowErrors(true);
    if (Object.keys(problems).length > 0) return;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      const ready = await prepareFbOrder({
        token: link.token,
        accountId: link.accountId,
        accountKind: link.kind,
        foreignPolicy,
        lines: lines.map((l) => ({
          key: l.key,
          name: l.name,
          unit: l.unit,
          qty: l.qty,
          custom: l.custom,
          note: l.note,
          fbProductId: l.fbProductId ?? null,
        })),
        freeTextHeader: t('req.fbFreeTextHeader'),
        note: t('req.fbOrderNote', { kitchen: kitchen?.name ?? '' }),
        formatQty: (n) => formatQuantity(n, i18n.language),
      });
      setOtherLines(null);
      setPrepared(ready);
    } catch (e) {
      // An owner's cart holds lines this app did not add: the chef chooses (never stuck).
      if (e instanceof FbOrderError && e.reason === 'cart_has_lines') setOtherLines(e.lines);
      else {
        await handleFbError(e);
        setError(fbErrorText(e));
      }
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  /** Step 3: place the order. This starts the payment; only from the confirmation sheet. */
  const place = async () => {
    if (busyRef.current || !link || !prepared || !method || !kind || !kitchen) return;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      // Tomorrow's Receive is pre-filled from the saved requisition (before anything is charged).
      // Saved once per content and route (a requisition already shared is replaced, not
      // duplicated); listed in My requisitions.
      const savedId = await saveRequisition(
        fbPaymentPayer(kind) === 'restaurant' ? 'restaurant' : 'pay',
        { deliveryDate: form.deliveryDate, notes: t('req.orderNoteFb') },
      );
      const result = await checkoutFbOrder(link.token, link.accountId, prepared, method, {
        ...form,
        chefNote: notes,
      });
      void qc.invalidateQueries({ queryKey: ['orders'] });
      void qc.invalidateQueries({ queryKey: ['fb', 'orders'] });
      setPrepared(null);
      const order = result.order;
      if (!order) {
        setError(t('fbPay.noOrder'));
        return;
      }
      // My requisitions shows the Food Bundles order number and status of this requisition.
      // A failed link only hides that status there; the order itself is placed.
      await linkRequisitionToFbOrder(kitchen.id, savedId, order.id);
      if (result.paymentState === 'successful') {
        // Paid at once (wallet): the requisition is done.
        clearDraft();
      } else {
        // Waiting (Mobile Money prompt, card page): resumed at the next launch if the app is
        // killed; the requisition is kept until the payment goes through.
        await saveFbPendingPayment({
          orderId: order.id,
          accountId: link.accountId,
          orderNumber: order.orderNumber,
          kind,
        });
        void qc.invalidateQueries({ queryKey: ['fb', 'pending-payment'] });
      }
      router.replace({
        pathname: '/(app)/food-bundles/order/[id]',
        params: { id: order.id, kind, ...(result.redirectUrl ? { link: result.redirectUrl } : {}) },
      });
    } catch (e) {
      await handleFbError(e);
      setPrepared(null);
      // A refused payment placed nothing. Any other error (network, timeout) may have come
      // after Food Bundles took the order: say to check the orders before trying again.
      setError(
        e instanceof FbPaymentFailed
          ? fbErrorText(e)
          : `${fbErrorText(e)} ${t('fbPay.checkOrders')}`,
      );
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const downloadPdf = () =>
    sharePdf(
      buildRequisitionHtml({
        reference: null,
        createdAt: new Date().toISOString(),
        deliveryDate: forDate || null,
        notes: null,
        kitchenName: kitchen?.name ?? '',
        lines: lines.map((l) => ({
          product_name: l.note ? `${l.name} (${l.note})` : l.name,
          unit: l.unit,
          quantity_ordered: String(l.qty),
          unit_price: l.pricePerUnit !== null ? String(l.pricePerUnit) : '',
          currency: l.currency ?? currency,
          image: null,
        })),
        lang: i18n.language,
        labels: requisitionPdfLabels(
          t,
          i18n.language,
          lines.length,
          lines.filter((l) => l.pricePerUnit === null).length,
          '',
        ),
      }),
      t('req.pdfTitle', { kitchen: kitchen?.name ?? '' }),
      t,
    );

  const confirmRows: FbConfirmRow[] = prepared
    ? [
        { label: t('fbPay.confirm.restaurant'), value: restaurant },
        {
          label: t('fbPay.confirm.items'),
          value: t('fbPay.items', { count: prepared.cart.cartItems.length }),
        },
        {
          label: t('fbPay.confirm.subtotal'),
          value:
            prepared.cart.totalAmount > 0
              ? money(prepared.cart.totalAmount)
              : t('fbPay.subtotalUnknown'),
        },
        {
          label: t('fbPay.confirm.fee'),
          value: feeQuery.data
            ? t('fbPay.deliveryFeeAbout', { fee: money(feeQuery.data) })
            : t('fbPay.confirm.feeValue'),
        },
        {
          label: t('fbPay.confirm.payer'),
          value:
            kind && fbPaymentPayer(kind) === 'restaurant'
              ? t('fbPay.confirm.payerRestaurant', { restaurant })
              : t('fbPay.confirm.payerChef', { method: kind ? t(`fbPay.kind.${kind}`) : '' }),
        },
        {
          label: t('fbPay.confirm.delivery'),
          value: `${formatDayShort(form.deliveryDate, i18n.language)} · ${form.billingAddress.trim()}`,
        },
      ]
    : [];
  const confirmNotes = prepared
    ? [
        prepared.freeText.length > 0
          ? t('fbPay.confirm.freeText', { count: prepared.freeText.length })
          : '',
        kind ? methodBody(kind) : '',
        t('fbPay.confirm.charges'),
      ].filter(Boolean)
    : [];

  const title = t('fbPay.title');
  const pdfButton = (
    <AppPressable
      onPress={() => void downloadPdf()}
      disabled={lines.length === 0}
      accessibilityRole="button"
      accessibilityLabel={t('req.pdf')}
      style={styles.iconBtn}
    >
      <FileDown size={24} color={tk.link} />
    </AppPressable>
  );

  if (!link) {
    // Reached without a connection (e.g. the session ended here): set up ordering first.
    return (
      <AppScreen>
        <AppHeader title={title} showBack right={pdfButton} />
        <View style={styles.content}>
          <Text style={[styles.sub, { color: tk.textMuted }]}>{t('fbOrders.notConnected')}</Text>
          <AppButton
            label={t('fbOrders.connect')}
            onPress={() =>
              router.replace({ pathname: '/(app)/food-bundles/setup', params: { next: 'order' } })
            }
          />
        </View>
      </AppScreen>
    );
  }

  return (
    <AppScreen>
      <AppHeader title={title} showBack right={pdfButton} />
      <FormScreen
        contentContainerStyle={styles.content}
        keyboardBarTopInset={insets.top}
        actions={[
          {
            kind: 'next',
            label: busy && !prepared ? t('fbPay.preparing') : t('fbPay.review'),
            onPress: () => void review(),
            loading: busy && !prepared,
            disabled: busy || lines.length === 0 || methods.length === 0,
          },
        ]}
      >
        {pending ? (
          <AppCard highlighted>
            <Text style={[styles.cardTitle, { color: tk.text }]}>
              {t('fbOrder.title', { number: pending.orderNumber })}
            </Text>
            <Text style={[styles.sub, { color: tk.textMuted }]}>
              {t('fbOrder.payments.PROCESSING')}
            </Text>
            <AppButton
              label={t('fbOrder.checkAgain')}
              variant="secondary"
              onPress={() =>
                router.push({
                  pathname: '/(app)/food-bundles/order/[id]',
                  params: { id: pending.orderId, kind: pending.kind },
                })
              }
            />
          </AppCard>
        ) : null}

        <Text style={[styles.section, { color: tk.textMuted }]}>{t('fbPay.summary')}</Text>
        <AppCard>
          <View style={styles.summaryRow}>
            <Text style={[styles.sub, { color: tk.textMuted }]}>
              {t('fbPay.items', { count: totals.items })}
            </Text>
            <Text style={[styles.amount, { color: tk.text }]}>{subtotalText}</Text>
          </View>
          <Text style={[styles.sub, { color: tk.textMuted }]}>{feeText}</Text>
          {totals.unpriced > 0 ? (
            <Text style={[styles.sub, { color: tk.textMuted }]}>
              {t('req.unpricedNote', { count: totals.unpriced })}
            </Text>
          ) : null}
        </AppCard>

        <Text style={[styles.section, { color: tk.textMuted }]}>{t('fbPay.delivery')}</Text>
        <AppTextField
          label={t('fbPay.address')}
          value={form.billingAddress}
          onChangeText={set('billingAddress')}
          placeholder={t('fbPay.addressHint')}
          autoCapitalize="sentences"
          error={problemText('billingAddress')}
        />
        <Text style={[styles.label, { color: tk.text }]}>{t('fbPay.date')}</Text>
        <View style={styles.chips} accessibilityRole="radiogroup">
          {dates.map((d, i) => (
            <SelectableChip
              key={d}
              label={
                i === 0
                  ? t('fbPay.today')
                  : i === 1
                    ? t('fbPay.tomorrow')
                    : formatDayShort(d, i18n.language)
              }
              selected={form.deliveryDate === d}
              onPress={() => set('deliveryDate')(d)}
            />
          ))}
        </View>
        {problemText('deliveryDate') ? (
          <Text style={[styles.sub, { color: tk.danger }]}>{problemText('deliveryDate')}</Text>
        ) : null}
        <AppTextField
          label={t('fbPay.notes')}
          value={notes}
          onChangeText={set('notes')}
          placeholder={t('fbPay.notesPlaceholder')}
          multiline
          numberOfLines={3}
          maxLength={500}
        />

        <Text style={[styles.section, { color: tk.textMuted }]}>{t('fbPay.billing')}</Text>
        <AppTextField
          label={t('fbPay.name')}
          value={form.billingName}
          onChangeText={set('billingName')}
          autoCapitalize="words"
          error={problemText('billingName')}
        />
        <AppTextField
          label={t('fbPay.phone')}
          value={form.billingPhone}
          onChangeText={set('billingPhone')}
          keyboardType="phone-pad"
          error={problemText('billingPhone')}
        />
        <AppTextField
          label={t('fbPay.email')}
          value={form.billingEmail}
          onChangeText={set('billingEmail')}
          keyboardType="email-address"
          autoCapitalize="none"
          error={problemText('billingEmail')}
        />

        <Text style={[styles.section, { color: tk.textMuted }]}>{t('fbPay.payment')}</Text>
        {methodsQuery.isError ? (
          <View style={styles.gap}>
            <Text style={[styles.sub, { color: tk.danger }]}>{t('fbPay.methodsError')}</Text>
            <AppButton
              label={t('fbPay.retry')}
              variant="secondary"
              onPress={() => void methodsQuery.refetch()}
            />
          </View>
        ) : !methodsQuery.isSuccess ? (
          <Text style={[styles.sub, { color: tk.textMuted }]}>{t('fbPay.methodsLoading')}</Text>
        ) : methods.length === 0 ? (
          <Text style={[styles.sub, { color: tk.text }]} accessibilityRole="alert">
            {t('fbPay.noMethods')} {t('fbPay.noMethodsNext')}
          </Text>
        ) : (
          <FbPaymentMethodList
            methods={methods}
            selectedId={method?.id ?? null}
            onSelect={(m: FbPaymentMethod) => {
              setMethodId(m.id);
              setPrepared(null);
            }}
            blockedReason={blockedReason}
            bodyFor={methodBody}
          />
        )}
        {hidden.refused.length > 0 ? (
          <Text style={[styles.sub, { color: tk.textMuted }]}>
            {t('fbPay.hiddenRefused', { names: hidden.refused.join(', ') })}
          </Text>
        ) : null}
        {hidden.notInApp.length > 0 ? (
          <Text style={[styles.sub, { color: tk.textMuted }]}>
            {t('fbPay.hiddenNotInApp', {
              names: hidden.notInApp.map((k) => t(`fbPay.kind.${k}`)).join(', '),
            })}
          </Text>
        ) : null}
        {problemText('payment') ? (
          <Text style={[styles.sub, { color: tk.danger }]}>{t('fbPay.errors.payment')}</Text>
        ) : null}
        {kind && !fbPaymentGivesLink(kind) && cardMethod ? (
          <View style={styles.gap}>
            <Text style={[styles.sub, { color: tk.textMuted }]}>{t('fbPay.noLink')}</Text>
            <AppButton
              label={t('fbPay.switchToCard')}
              variant="ghost"
              icon={CreditCard}
              onPress={() => {
                setMethodId(cardMethod.id);
                setPrepared(null);
              }}
            />
          </View>
        ) : null}

        {otherLines ? (
          <FbCartLinesChoice
            lines={otherLines}
            busy={busy}
            onChoose={(policy) => void review(policy)}
          />
        ) : null}
        {error ? (
          <Text style={[styles.error, { color: tk.danger }]} accessibilityRole="alert">
            {error}
          </Text>
        ) : null}
      </FormScreen>

      <FbConfirmSheet
        visible={prepared !== null}
        rows={confirmRows}
        notes={confirmNotes}
        busy={busy}
        onConfirm={() => void place()}
        onCancel={() => setPrepared(null)}
      />
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.md, gap: spacing.md, paddingBottom: spacing['2xl'] },
  iconBtn: {
    width: MIN_TOUCH_SIZE,
    height: MIN_TOUCH_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  section: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.bold,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
  },
  label: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold },
  cardTitle: { fontSize: fontSize.lg, fontWeight: fontWeight.bold },
  sub: { fontSize: fontSize.sm },
  amount: { fontSize: fontSize.xl, fontWeight: fontWeight.bold },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.xs,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  gap: { gap: spacing.sm },
  error: { fontSize: fontSize.sm, textAlign: 'center' },
});
