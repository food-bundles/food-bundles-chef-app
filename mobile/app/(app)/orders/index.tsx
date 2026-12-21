/**
 * My requisitions (device test, session 7): every requisition the chef shared or ordered,
 * newest first: the day it is for, how it was sent (shared as PDF, paid on Food Bundles, sent to
 * the restaurant) and where it stands. A requisition ordered on Food Bundles also shows the
 * Food Bundles order number and status. Tap one for its items, PDF and cancel.
 */
import { useMemo } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { ChevronRight, ClipboardList } from 'lucide-react-native';
import type { OrderDto } from '@/api/orders-api';
import { AppButton } from '@/components/ui/AppButton';
import { AppPressable } from '@/components/ui/AppPressable';
import { AppHeader, AppScreen } from '@/components/ui/AppScreen';
import { EmptyState } from '@/components/feedback/EmptyState';
import { fbOrderStatusKey } from '@/domain/calculations/fb-payment';
import {
  requisitionRouteKey,
  requisitionStatusKey,
  requisitionStatusTone,
  sortNewestFirst,
} from '@/domain/rules/requisition-list';
import { useOrders } from '@/features/orders/useOrders';
import { useFbOrders } from '@/features/food-bundles/useFbOrder';
import { useFbSessionStore } from '@/features/food-bundles/fb-session';
import { formatDate, formatDayShort } from '@/lib/format';
import { fontSize, fontWeight, MIN_TOUCH_SIZE, radius, spacing } from '@/lib/theme';
import { useTheme } from '@/providers/ThemeProvider';

export default function RequisitionsScreen() {
  const { t, i18n } = useTranslation();
  const tk = useTheme();
  const query = useOrders();
  const fbConnected = useFbSessionStore((s) => s.link !== null);
  const fbOrders = useFbOrders();
  const orders = useMemo(() => sortNewestFirst(query.data ?? []), [query.data]);
  const fbById = useMemo(
    () => new Map((fbOrders.data?.pages ?? []).flatMap((p) => p.orders).map((o) => [o.id, o])),
    [fbOrders.data],
  );
  const title = t('reqList.title');

  const renderItem = ({ item }: { item: OrderDto }) => {
    const fb = item.external_order_id ? fbById.get(item.external_order_id) : undefined;
    const forDay = item.delivery_date
      ? t('reqList.forDay', { date: formatDayShort(item.delivery_date, i18n.language) })
      : t('reqList.noDay');
    const status = t(requisitionStatusKey(item.status));
    const tone = requisitionStatusTone(item.status);
    const toneColor = tone === 'good' ? tk.primary : tone === 'muted' ? tk.textMuted : tk.link;
    const fbLine = item.external_order_id
      ? fb
        ? t('reqList.fbOrder', { number: fb.orderNumber, status: t(fbOrderStatusKey(fb.status)) })
        : t('reqList.fbOrderLinked')
      : null;
    const subtitle = `${t('reqList.saved', { date: formatDate(item.created_at, i18n.language) })} · ${t(requisitionRouteKey(item.route))}`;
    return (
      <AppPressable
        onPress={() =>
          router.push({ pathname: '/(app)/orders/[orderId]', params: { orderId: item.id } })
        }
        accessibilityRole="button"
        accessibilityLabel={[forDay, subtitle, status, fbLine].filter(Boolean).join(', ')}
        accessibilityHint={t('reqList.openHint')}
        style={[styles.row, { backgroundColor: tk.surfaceRaised, borderColor: tk.border }]}
      >
        <View style={styles.flex}>
          <Text style={[styles.title, { color: tk.text }]}>{forDay}</Text>
          <Text style={[styles.small, { color: tk.textMuted }]}>{subtitle}</Text>
          {fbLine ? <Text style={[styles.small, { color: tk.text }]}>{fbLine}</Text> : null}
        </View>
        <Text style={[styles.status, { color: toneColor }]}>{status}</Text>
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
            {t('reqList.error')}
          </Text>
          <AppButton label={t('reqList.retry')} onPress={() => void query.refetch()} />
        </View>
      ) : (
        <FlatList
          data={orders}
          keyExtractor={(o) => o.id}
          renderItem={renderItem}
          contentContainerStyle={styles.content}
          refreshControl={
            <RefreshControl
              refreshing={query.isRefetching}
              onRefresh={() => {
                void query.refetch();
                if (fbConnected) void fbOrders.refetch();
              }}
              tintColor={tk.primary}
            />
          }
          ListEmptyComponent={
            <EmptyState
              Icon={ClipboardList}
              title={t('reqList.emptyTitle')}
              description={t('reqList.emptyBody')}
            />
          }
          ListFooterComponent={
            fbConnected ? (
              <AppButton
                label={t('req.myOrders')}
                variant="ghost"
                onPress={() => router.push('/(app)/food-bundles/orders')}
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
  status: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
    maxWidth: 120,
    textAlign: 'right',
  },
  body: { fontSize: fontSize.base },
  small: { fontSize: fontSize.sm },
});
