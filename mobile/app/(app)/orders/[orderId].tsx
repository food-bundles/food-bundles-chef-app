/**
 * One saved requisition (device test, session 7; opened from My requisitions): the day it is
 * for, how it was sent, its status, the items with photos and prices ("price at confirmation"
 * when there is none, never 0), the Food Bundles order it became, Share as PDF, and Cancel (with
 * a confirmation) while it is not on its way.
 */
import { useMemo, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { FileText, Package } from 'lucide-react-native';
import { AppButton } from '@/components/ui/AppButton';
import { AppHeader, AppScreen } from '@/components/ui/AppScreen';
import { ConfirmationDialog } from '@/components/ui/ConfirmationDialog';
import { ProductIcon } from '@/components/ui/ProductIcon';
import { EmptyState } from '@/components/feedback/EmptyState';
import { useOrderDetail, useCancelOrder, useSubmitOrder } from '@/features/orders/useOrders';
import { cancelErrorKey, orderCancelState } from '@/features/orders/order-cancel';
import { useCatalog } from '@/features/purchasing/useCatalog';
import { requisitionPdfLabels } from '@/features/purchasing/requisition-share';
import {
  requisitionRouteKey,
  requisitionStatusKey,
  requisitionStatusTone,
} from '@/domain/rules/requisition-list';
import { useKitchenStore } from '@/store/kitchen-store';
import { buildRequisitionHtml } from '@/lib/pdf-requisition';
import { embedPdfImages } from '@/lib/pdf-images';
import { sharePdf } from '@/lib/share-pdf';
import { formatDate, formatDayShort, formatQuantity } from '@/lib/format';
import { formatMoney, formatMoneyList, sumByCurrency } from '@/lib/money';
import { fontSize, fontWeight, radius, spacing } from '@/lib/theme';
import { useTheme } from '@/providers/ThemeProvider';

export default function RequisitionDetailScreen() {
  const { t, i18n } = useTranslation();
  const tk = useTheme();
  const { orderId } = useLocalSearchParams<{ orderId: string }>();
  const { data: order, isLoading, error, refetch } = useOrderDetail(orderId ?? '');
  const cancelMutation = useCancelOrder();
  const submitMutation = useSubmitOrder();
  const { data: catalog = [] } = useCatalog();
  const kitchen = useKitchenStore((s) => s.activeKitchen);
  const [sharing, setSharing] = useState(false);
  const sharingRef = useRef(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  /** i18n key of the last failed cancel (shown under the button). */
  const [cancelError, setCancelError] = useState<string | null>(null);

  const images = useMemo(
    () =>
      new Map(
        catalog
          .filter((p): p is typeof p & { image_url: string } => Boolean(p.image_url))
          .map((p) => [p.id, p.image_url]),
      ),
    [catalog],
  );

  const currencyOf = (l: { unit_price_currency: string | null }) =>
    l.unit_price_currency ?? kitchen?.currency ?? '';
  const priceOf = (l: { unit_price: string }) => {
    const p = parseFloat(l.unit_price);
    return Number.isFinite(p) && p > 0 ? p : null;
  };

  const lines = order?.lines ?? [];
  const totals = sumByCurrency(
    lines.flatMap((l) => {
      const p = priceOf(l);
      return p === null
        ? []
        : [{ amount: parseFloat(l.quantity_ordered) * p, currency: currencyOf(l) }];
    }),
  ).filter((m) => m.amount > 0);
  const unpriced = lines.filter((l) => priceOf(l) === null).length;

  const cancelState = order ? orderCancelState(order.status) : 'not_cancellable';
  const forDay = order?.delivery_date
    ? t('reqList.forDay', { date: formatDayShort(order.delivery_date, i18n.language) })
    : t('reqList.noDay');

  const handleSharePdf = async () => {
    if (!order || sharingRef.current) return;
    sharingRef.current = true;
    setSharing(true);
    try {
      const photos = await embedPdfImages(
        order.lines.map((l) => images.get(l.catalog_product_id) ?? null),
      );
      const build = (withImages: boolean) =>
        buildRequisitionHtml({
          reference: null,
          createdAt: order.created_at,
          deliveryDate: order.delivery_date,
          notes: null,
          kitchenName: kitchen?.name ?? '',
          lang: i18n.language,
          lines: order.lines.map((l, i) => ({
            product_name: l.product_name,
            unit: l.unit,
            quantity_ordered: l.quantity_ordered,
            unit_price: l.unit_price,
            currency: currencyOf(l),
            image: withImages ? (photos[i] ?? null) : null,
          })),
          labels: requisitionPdfLabels(
            t,
            i18n.language,
            order.lines.length,
            unpriced,
            t(requisitionStatusKey(order.status)),
          ),
        });
      await sharePdf(build(true), forDay, t, build(false));
    } finally {
      sharingRef.current = false;
      setSharing(false);
    }
  };

  const tone = order ? requisitionStatusTone(order.status) : 'muted';
  const toneColor = tone === 'good' ? tk.primary : tone === 'muted' ? tk.textMuted : tk.link;

  return (
    <AppScreen>
      <AppHeader title={t('reqList.detailTitle')} showBack />
      {isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator color={tk.primary} />
        </View>
      ) : error || !order ? (
        <View style={styles.content}>
          <EmptyState
            Icon={Package}
            title={t('orders.loadError')}
            actionLabel={t('reqList.retry')}
            onAction={() => void refetch()}
          />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          <View
            style={[styles.card, { backgroundColor: tk.surfaceRaised, borderColor: tk.border }]}
          >
            <Text style={[styles.title, { color: tk.text }]} accessibilityRole="header">
              {forDay}
            </Text>
            <Text style={[styles.small, { color: tk.textMuted }]}>
              {t('reqList.saved', { date: formatDate(order.created_at, i18n.language) })} ·{' '}
              {t(requisitionRouteKey(order.route))}
            </Text>
            <Text style={[styles.status, { color: toneColor }]}>
              {t(requisitionStatusKey(order.status))}
            </Text>
            <View style={styles.totalRow}>
              <Text style={[styles.small, { color: tk.textMuted }]}>{t('reqPdf.totalValue')}</Text>
              <Text style={[styles.total, { color: tk.text }]}>
                {totals.length > 0
                  ? formatMoneyList(totals, i18n.language)
                  : t('req.priceAtConfirmation')}
              </Text>
            </View>
            {totals.length > 0 && unpriced > 0 ? (
              <Text style={[styles.small, { color: tk.textMuted }]}>
                {t('reqPdf.unpricedNote', { count: unpriced })}
              </Text>
            ) : null}
          </View>

          {order.external_order_id ? (
            <AppButton
              label={t('reqList.openFbOrder')}
              variant="secondary"
              onPress={() =>
                router.push({
                  pathname: '/(app)/food-bundles/order/[id]',
                  params: { id: order.external_order_id ?? '' },
                })
              }
            />
          ) : null}

          <AppButton
            label={sharing ? t('reqPdf.preparing') : t('reqPdf.share')}
            variant="secondary"
            icon={FileText}
            disabled={sharing}
            accessibilityHint={t('reqPdf.shareHint')}
            onPress={() => void handleSharePdf()}
          />

          <Text style={[styles.section, { color: tk.textMuted }]}>
            {t('orders.items', { count: order.lines.length })}
          </Text>
          <View
            style={[styles.card, { backgroundColor: tk.surfaceRaised, borderColor: tk.border }]}
          >
            {order.lines.length === 0 ? (
              <Text style={[styles.small, { color: tk.textMuted }]}>{t('orders.noLineItems')}</Text>
            ) : (
              order.lines.map((line, i) => {
                const price = priceOf(line);
                const qty = parseFloat(line.quantity_ordered);
                const cur = currencyOf(line);
                return (
                  <View
                    key={line.id}
                    style={[
                      styles.line,
                      i > 0 && {
                        borderTopWidth: StyleSheet.hairlineWidth,
                        borderTopColor: tk.border,
                      },
                    ]}
                  >
                    <ProductIcon
                      imageUrl={images.get(line.catalog_product_id) ?? null}
                      productName={line.product_name}
                      size="md"
                    />
                    <View style={styles.flex}>
                      <Text style={[styles.name, { color: tk.text }]}>{line.product_name}</Text>
                      <Text style={[styles.small, { color: tk.textMuted }]}>
                        {formatQuantity(qty, i18n.language)} {line.unit}
                        {price !== null
                          ? ` × ${formatMoney(price, cur, i18n.language)}`
                          : ` · ${t('req.priceAtConfirmation')}`}
                      </Text>
                    </View>
                    {price !== null ? (
                      <Text style={[styles.name, { color: tk.text }]}>
                        {formatMoney(qty * price, cur, i18n.language)}
                      </Text>
                    ) : null}
                  </View>
                );
              })
            )}
          </View>

          {order.status === 'draft' ? (
            <AppButton
              label={submitMutation.isPending ? t('orders.submitting') : t('orders.submitOrder')}
              disabled={submitMutation.isPending}
              onPress={() => {
                void submitMutation.mutateAsync(order.id).then(() => router.back());
              }}
            />
          ) : null}

          {cancelState === 'on_its_way' ? (
            <Text style={[styles.small, styles.centerText, { color: tk.textMuted }]}>
              {t('orders.onItsWay')}
            </Text>
          ) : null}
          {cancelState === 'cancellable' ? (
            <AppButton
              label={cancelMutation.isPending ? t('orders.cancelling') : t('orders.cancelOrder')}
              variant="danger"
              disabled={cancelMutation.isPending}
              onPress={() => {
                setCancelError(null);
                setConfirmCancel(true);
              }}
            />
          ) : null}
          {cancelError ? (
            <Text
              style={[styles.small, styles.centerText, { color: tk.danger }]}
              accessibilityRole="alert"
            >
              {t(cancelError)}
            </Text>
          ) : null}
        </ScrollView>
      )}

      <ConfirmationDialog
        visible={confirmCancel}
        title={t('reqList.cancelTitle')}
        message={order?.external_order_id ? t('reqList.cancelBodyFb') : t('reqList.cancelBody')}
        confirmLabel={t('orders.cancelOrder')}
        destructive
        onCancel={() => setConfirmCancel(false)}
        onConfirm={() => {
          setConfirmCancel(false);
          if (!order) return;
          cancelMutation.mutateAsync(order.id).then(
            () => void refetch(),
            (err: unknown) => setCancelError(cancelErrorKey(err)),
          );
        }}
      />
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.md, gap: spacing.md, paddingBottom: spacing['2xl'] },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  centerText: { textAlign: 'center' },
  card: {
    borderRadius: radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
    padding: spacing.md,
    gap: spacing.xs,
  },
  title: { fontSize: fontSize.xl, fontWeight: fontWeight.bold },
  status: { fontSize: fontSize.base, fontWeight: fontWeight.semibold },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: spacing.sm,
  },
  total: { fontSize: fontSize.lg, fontWeight: fontWeight.bold },
  section: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.bold,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
  },
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
  },
  flex: { flex: 1, gap: 2 },
  name: { fontSize: fontSize.base, fontWeight: fontWeight.semibold },
  small: { fontSize: fontSize.sm },
});
