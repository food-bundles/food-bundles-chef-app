/**
 * My Food Bundles orders (feedback round 3, R5): the connected account's orders, newest first,
 * with status and payment. Tap one for its detail and tracking (`order/[id]`). Works for owner
 * and affiliate accounts (Food Bundles scopes the list to the restaurant).
 */
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useFbOrderingAvailable } from '@/features/food-bundles/fb-availability';
import { FbOrderingUnavailableScreen } from '@/features/food-bundles/FbOrderingUnavailable';
import { ChevronRight } from 'lucide-react-native';
import type { FbOrder } from '@/api/fb-client';
import { fbErrorMessageKey } from '@/api/fb-client';
import { AppButton } from '@/components/ui/AppButton';
import { AppPressable } from '@/components/ui/AppPressable';
import { AppHeader, AppScreen } from '@/components/ui/AppScreen';
import { fbOrderStatusKey, fbPaymentPhase } from '@/domain/calculations/fb-payment';
import { useFbOrders } from '@/features/food-bundles/useFbOrder';
import { useFbSessionStore } from '@/features/food-bundles/fb-session';
import { FB_CURRENCY } from '@/features/food-bundles/FbProductSheet';
import { formatDate } from '@/lib/format';
import { formatMoney } from '@/lib/money';
import { fontSize, fontWeight, MIN_TOUCH_SIZE, radius, spacing } from '@/lib/theme';
import { useTheme } from '@/providers/ThemeProvider';

const PAYMENT_STATUSES = [
  'PENDING',
  'PROCESSING',
  'COMPLETED',
  'FAILED',
  'CANCELLED',
  'REFUNDED',
  'VOUCHER_CREDIT',
];

export default function FbOrdersScreen() {
  const { t } = useTranslation();
  const ordering = useFbOrderingAvailable();
  // Off until the chef server's switch is on (security hardening S2.3).
  if (!ordering) return <FbOrderingUnavailableScreen title={t('fbOrders.title')} />;
  return <FbOrdersContent />;
}

function FbOrdersContent() {
  const { t, i18n } = useTranslation();
  const tk = useTheme();
  const link = useFbSessionStore((s) => s.link);
  const query = useFbOrders();
  const orders = query.data?.pages.flatMap((p) => p.orders) ?? [];
  const title = t('fbOrders.title');

  if (!link) {
    return (
      <AppScreen>
        <AppHeader title={title} showBack />
        <View style={styles.content}>
          <Text style={[styles.body, { color: tk.textMuted }]}>{t('fbOrders.notConnected')}</Text>
          <AppButton
            label={t('fbOrders.connect')}
            onPress={() => router.replace('/(app)/food-bundles/setup')}
          />
        </View>
      </AppScreen>
    );
  }

  const statusLabel = (s: string) => t(fbOrderStatusKey(s));
  const paymentLabel = (s: string | undefined) =>
    s && PAYMENT_STATUSES.includes(s) ? t(`fbOrder.payments.${s}`) : t('fbOrder.payments.unknown');

  const renderItem = ({ item }: { item: FbOrder }) => {
    const phase = item.paymentStatus ? fbPaymentPhase(item.paymentStatus, item.status) : 'waiting';
    const tone = phase === 'paid' ? tk.primary : phase === 'failed' ? tk.danger : tk.warning;
    const label = t('fbOrder.title', { number: item.orderNumber });
    return (
      <AppPressable
        onPress={() =>
          router.push({ pathname: '/(app)/food-bundles/order/[id]', params: { id: item.id } })
        }
        accessibilityRole="button"
        accessibilityLabel={`${label}, ${statusLabel(item.status)}, ${paymentLabel(item.paymentStatus)}`}
        accessibilityHint={t('fbOrders.open', { number: item.orderNumber })}
        style={[styles.row, { backgroundColor: tk.surfaceRaised, borderColor: tk.border }]}
      >
        <View style={styles.flex}>
          <Text style={[styles.title, { color: tk.text }]}>{label}</Text>
          <Text style={[styles.small, { color: tk.textMuted }]}>
            {item.createdAt ? `${formatDate(item.createdAt, i18n.language)} · ` : ''}
            {statusLabel(item.status)}
          </Text>
          <Text style={[styles.small, { color: tone }]}>{paymentLabel(item.paymentStatus)}</Text>
        </View>
        <Text style={[styles.amount, { color: tk.text }]}>
          {formatMoney(item.totalAmount, FB_CURRENCY, i18n.language)}
        </Text>
        <ChevronRight size={20} color={tk.textMuted} />
      </AppPressable>
    );
  };

  return (
    <AppScreen>
      <AppHeader title={title} showBack />
      {query.isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator color={tk.primary} />
        </View>
      ) : query.isError && orders.length === 0 ? (
        <View style={styles.content}>
          <Text style={[styles.body, { color: tk.danger }]} accessibilityRole="alert">
            {t('fbOrders.error')} {t(fbErrorMessageKey(query.error))}
          </Text>
          <AppButton label={t('fbOrders.retry')} onPress={() => void query.refetch()} />
        </View>
      ) : (
        <FlatList
          data={orders}
          keyExtractor={(o) => o.id}
          renderItem={renderItem}
          contentContainerStyle={styles.content}
          refreshControl={
            <RefreshControl
              refreshing={query.isRefetching && !query.isFetchingNextPage}
              onRefresh={() => void query.refetch()}
              tintColor={tk.primary}
            />
          }
          ListEmptyComponent={
            <Text style={[styles.body, { color: tk.textMuted }]}>{t('fbOrders.empty')}</Text>
          }
          ListFooterComponent={
            query.hasNextPage ? (
              <AppButton
                label={t('fbOrders.more')}
                variant="ghost"
                loading={query.isFetchingNextPage}
                disabled={query.isFetchingNextPage}
                onPress={() => void query.fetchNextPage()}
              />
            ) : undefined
          }
        />
      )}
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.md, gap: spacing.sm },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  flex: { flex: 1, gap: 2 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: MIN_TOUCH_SIZE + 20,
    padding: spacing.md,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  title: { fontSize: fontSize.base, fontWeight: fontWeight.bold },
  amount: { fontSize: fontSize.base, fontWeight: fontWeight.semibold },
  body: { fontSize: fontSize.base },
  small: { fontSize: fontSize.sm },
});
