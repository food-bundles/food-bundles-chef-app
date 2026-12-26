/**
 * Home summaries (round 3, R6): one card per pill, each with a "View details" button to its
 * screen, the quick actions and the history. Each card loads only its own data (it is mounted
 * only when its pill is selected), shows a skeleton while loading and a retry on error, and
 * never shows a blank or "RWF 0".
 */
import { useEffect, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { router } from 'expo-router';
import { ClipboardList, Package, Plus } from 'lucide-react-native';
import { AppButton } from '@/components/ui/AppButton';
import { AppPressable } from '@/components/ui/AppPressable';
import { CardSkeleton } from '@/components/feedback/LoadingSkeleton';
import { useTheme } from '@/providers/ThemeProvider';
import { fontSize, fontWeight, MIN_TOUCH_SIZE, radius, spacing } from '@/lib/theme';
import { formatDayShort, formatQuantity, formatTime, kitchenISODate } from '@/lib/format';
import { formatMoney } from '@/lib/money';
import { useKitchenStore } from '@/store/kitchen-store';
import { useStockToday } from '@/features/inventory/useStockToday';
import { useMenuItems } from '@/features/menu/useMenuItems';
import { useOrders } from '@/features/orders/useOrders';
import {
  draftFromSuggestion,
  useRequisitionDraft,
  useSuggestedRequisition,
} from '@/features/purchasing/requisition-draft';
import { useFbSessionStore } from '@/features/food-bundles/fb-session';
import { useFbOrderingAvailable } from '@/features/food-bundles/fb-availability';
import { useFbOrders } from '@/features/food-bundles/useFbOrder';
import { pricedTotals } from '@/domain/calculations/fb-cart';
import { fbOrderStatusKey } from '@/domain/calculations/fb-payment';
import {
  historyView,
  lastDelivered,
  stockSummary,
  type HistoryTotals,
} from '@/domain/calculations/home-summary';
import { requisitionStatusKey, sortNewestFirst } from '@/domain/rules/requisition-list';
import type { HomeHistoryDto } from '@/api/home-api';
import { Card, Counter, Eyebrow } from './HomeViews';

// ── Shared pieces ────────────────────────────────────────────────────────────

function ViewDetails({ label, onPress }: { label: string; onPress: () => void }) {
  const { t } = useTranslation();
  return (
    <AppButton
      label={t('home.viewDetails')}
      accessibilityLabel={t('home.viewDetailsOf', { label })}
      onPress={onPress}
      variant="secondary"
    />
  );
}

/** Inline error with a retry button (never a blank card). */
export function RetryCard({ message, onRetry }: { message: string; onRetry: () => void }) {
  const { t } = useTranslation();
  const tk = useTheme();
  return (
    <Card>
      <Text style={[styles.body, { color: tk.danger }]} accessibilityRole="alert">
        {message}
      </Text>
      <AppButton label={t('common.retry')} onPress={onRetry} variant="secondary" />
    </Card>
  );
}

function Line({ children, muted }: { children: string; muted?: boolean }) {
  const tk = useTheme();
  return <Text style={[styles.body, { color: muted ? tk.textMuted : tk.text }]}>{children}</Text>;
}

/** "Today 14:05" or "Tue 15 Dec · 14:05" for a past moment, in the kitchen's day. */
function useWhen(): (iso: string) => string {
  const { t, i18n } = useTranslation();
  const tz = useKitchenStore((s) => s.activeKitchen?.timezone ?? null);
  return (iso: string) => {
    const at = new Date(iso);
    if (Number.isNaN(at.getTime())) return '';
    const day = kitchenISODate(tz, at);
    const time = formatTime(at);
    return day === kitchenISODate(tz)
      ? t('home.todayAt', { time })
      : `${formatDayShort(day, i18n.language)} · ${time}`;
  };
}

// ── Stock ────────────────────────────────────────────────────────────────────

export function StockSummaryCard({ lastCountAt }: { lastCountAt: string | null | undefined }) {
  const { t, i18n } = useTranslation();
  const tk = useTheme();
  const stock = useStockToday();
  const when = useWhen();
  const summary = useMemo(() => stockSummary(stock.data?.rows ?? []), [stock.data]);
  const open = () => router.push('/(app)/(tabs)/stock');

  if (stock.isLoading) return <CardSkeleton />;
  if (stock.isError && !stock.data)
    return <RetryCard message={t('home.loadFailed')} onRetry={() => void stock.refetch()} />;

  if (summary.tracked === 0) {
    return (
      <Card>
        <Eyebrow>{t('tabs.stock')}</Eyebrow>
        <Text style={[styles.title, { color: tk.text }]}>{t('home.stock.emptyTitle')}</Text>
        <Line muted>{t('home.stock.emptyBody')}</Line>
        <AppButton label={t('home.stock.add')} onPress={open} icon={Plus} />
      </Card>
    );
  }

  return (
    <Card>
      <Eyebrow>{t('tabs.stock')}</Eyebrow>
      <View style={styles.row}>
        <Counter value={summary.tracked} label={t('home.stock.tracked')} tone="plain" />
        <Counter
          value={summary.low}
          label={t('home.stock.low')}
          tone={summary.low > 0 ? 'danger' : 'plain'}
        />
      </View>
      <Line muted>
        {lastCountAt
          ? t('home.stock.lastCount', { when: when(lastCountAt) })
          : t('home.stock.neverCounted')}
      </Line>
      {summary.topLow.length > 0 ? (
        <View style={[styles.list, { backgroundColor: tk.surfaceSunken }]}>
          {summary.topLow.map((item, i) => {
            const veryLow = item.level === 'very_low';
            return (
              <View
                key={item.id}
                style={[
                  styles.listRow,
                  i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: tk.border },
                ]}
              >
                <Text style={[styles.listName, { color: tk.text }]} numberOfLines={1}>
                  {item.name}
                </Text>
                <Text style={[styles.listQty, { color: tk.text }]}>
                  {formatQuantity(item.left, i18n.language)} {item.unit}
                </Text>
                <View
                  style={[
                    styles.tag,
                    { backgroundColor: veryLow ? tk.dangerTint : tk.warningTint },
                  ]}
                >
                  <Text style={[styles.tagText, { color: veryLow ? tk.danger : tk.warningText }]}>
                    {veryLow ? t('home.stock.veryLow') : t('home.stock.lowTag')}
                  </Text>
                </View>
              </View>
            );
          })}
        </View>
      ) : (
        <Line muted>{t('home.stock.allGood')}</Line>
      )}
      <ViewDetails label={t('tabs.stock')} onPress={open} />
    </Card>
  );
}

// ── Requisition ──────────────────────────────────────────────────────────────

function FbLastOrder() {
  const { t } = useTranslation();
  const tk = useTheme();
  const orders = useFbOrders();
  const last = orders.data?.pages[0]?.orders[0] ?? null;
  let text: string | null = null;
  if (orders.isLoading) text = t('home.req.fbLoading');
  else if (orders.isError) text = t('home.req.fbError');
  else if (last)
    text = t('home.req.fbLast', {
      number: last.orderNumber,
      status: t(fbOrderStatusKey(last.status)),
    });
  else text = t('home.req.fbNone');
  return (
    <View style={[styles.fbBox, { borderColor: tk.border }]}>
      <Line muted={!last}>{text}</Line>
      <AppPressable
        onPress={() => router.push('/(app)/food-bundles/orders')}
        accessibilityRole="link"
        accessibilityLabel={t('home.req.myOrders')}
        style={styles.link}
      >
        <Text style={[styles.linkText, { color: tk.link }]}>{t('home.req.myOrders')}</Text>
      </AppPressable>
    </View>
  );
}

/** The last saved requisition and its status, with a link to My requisitions. */
function LastRequisition() {
  const { t, i18n } = useTranslation();
  const tk = useTheme();
  const orders = useOrders();
  const last = useMemo(() => sortNewestFirst(orders.data ?? [])[0] ?? null, [orders.data]);
  return (
    <View style={[styles.fbBox, { borderColor: tk.border }]}>
      {last ? (
        <Line>
          {t('home.req.lastSaved', {
            day: last.delivery_date
              ? t('reqList.forDay', { date: formatDayShort(last.delivery_date, i18n.language) })
              : t('reqList.noDay'),
            status: t(requisitionStatusKey(last.status)),
          })}
        </Line>
      ) : null}
      <AppPressable
        onPress={() => router.push('/(app)/orders')}
        accessibilityRole="link"
        accessibilityLabel={t('reqList.open')}
        style={styles.link}
      >
        <Text style={[styles.linkText, { color: tk.link }]}>{t('reqList.open')}</Text>
      </AppPressable>
    </View>
  );
}

export function RequisitionSummaryCard() {
  const { t, i18n } = useTranslation();
  const tk = useTheme();
  const kitchen = useKitchenStore((s) => s.activeKitchen);
  const currency = kitchen?.currency ?? '';
  const suggestion = useSuggestedRequisition();
  const draft = useRequisitionDraft();
  const fbConnected = useFbSessionStore((s) => s.link !== null);
  const fbHydrated = useFbSessionStore((s) => s.hasHydrated);
  const hydrateFb = useFbSessionStore((s) => s.hydrate);
  // Food Bundles orders only while ordering is on (security hardening S2.3).
  const fbOrdering = useFbOrderingAvailable();
  useEffect(() => {
    if (!fbHydrated) void hydrateFb();
  }, [fbHydrated, hydrateFb]);

  // The chef's edited draft when it is for the same kitchen and day, else the suggestion.
  const lines = useMemo(() => {
    const data = suggestion.data;
    if (!data || !kitchen) return [];
    const key = `${kitchen.id}:${data.for_date}`;
    return draft.key === key ? draft.lines : draftFromSuggestion(data);
  }, [suggestion.data, kitchen, draft.key, draft.lines]);
  const kept = lines.filter((l) => l.qty > 0);
  const totals = pricedTotals(kept, currency);
  const open = () => router.push('/(app)/(tabs)/requisition');

  if (suggestion.isLoading) return <CardSkeleton />;
  if (suggestion.isError && !suggestion.data)
    return <RetryCard message={t('home.loadFailed')} onRetry={() => void suggestion.refetch()} />;

  return (
    <Card>
      <Eyebrow>{t('tabs.requisition')}</Eyebrow>
      {kept.length === 0 ? (
        <Text style={[styles.title, { color: tk.text }]}>{t('home.nothingSuggested')}</Text>
      ) : (
        <View>
          <Text style={[styles.big, { color: tk.text }]}>
            {totals.total !== null
              ? formatMoney(totals.total, currency, i18n.language)
              : t('home.req.priceAtConfirmation')}
          </Text>
          <Line muted>{t('home.req.items', { count: kept.length })}</Line>
          {totals.total !== null ? <Line muted>{t('home.req.estimated')}</Line> : null}
          {totals.total !== null && totals.unpriced > 0 ? (
            <Line muted>{t('home.req.unpriced', { count: totals.unpriced })}</Line>
          ) : null}
        </View>
      )}
      <LastRequisition />
      {fbConnected && fbOrdering ? <FbLastOrder /> : null}
      <ViewDetails label={t('tabs.requisition')} onPress={open} />
    </Card>
  );
}

// ── Receive ──────────────────────────────────────────────────────────────────

/** The last received delivery (shown when no delivery is due today). */
export function ReceiveSummaryCard() {
  const { t, i18n } = useTranslation();
  const tk = useTheme();
  const orders = useOrders();
  const last = useMemo(() => lastDelivered(orders.data ?? []), [orders.data]);
  const tz = useKitchenStore((s) => s.activeKitchen?.timezone ?? null);
  const open = () => router.push('/(app)/(tabs)/receive');

  if (orders.isLoading) return <CardSkeleton />;
  if (orders.isError && !orders.data)
    return <RetryCard message={t('home.loadFailed')} onRetry={() => void orders.refetch()} />;

  let text: string;
  if (!last) text = t('home.receive.none');
  else {
    const day = formatDayShort(
      last.delivery_date ?? kitchenISODate(tz, new Date(last.updated_at)),
      i18n.language,
    );
    text = last.external_order_id
      ? t('home.receive.lastWithNo', { day, no: last.external_order_id })
      : t('home.receive.last', { day });
  }
  return (
    <Card>
      <Eyebrow>{t('tabs.receive')}</Eyebrow>
      <Text style={[styles.title, { color: tk.text }]}>{t('home.noDeliveryTitle')}</Text>
      <Line muted>{text}</Line>
      <ViewDetails label={t('tabs.receive')} onPress={open} />
    </Card>
  );
}

// ── Menu ─────────────────────────────────────────────────────────────────────

export function MenuSummaryCard() {
  const { t } = useTranslation();
  const tk = useTheme();
  const items = useMenuItems();
  const open = () => router.push('/(app)/menu');

  if (items.isLoading) return <CardSkeleton />;
  if (items.isError && !items.data)
    return <RetryCard message={t('home.loadFailed')} onRetry={() => void items.refetch()} />;

  const dishes = items.data ?? [];
  const active = dishes.filter((d) => d.is_active).length;
  return (
    <Card>
      <Eyebrow>{t('tabs.menu')}</Eyebrow>
      {dishes.length === 0 ? (
        <>
          <Text style={[styles.title, { color: tk.text }]}>{t('home.menu.emptyTitle')}</Text>
          <AppButton label={t('home.menu.add')} onPress={open} icon={Plus} />
        </>
      ) : (
        <>
          <View style={styles.row}>
            <Counter value={dishes.length} label={t('home.menu.dishes')} tone="plain" />
            <Counter value={active} label={t('home.menu.active')} tone="plain" />
          </View>
          <ViewDetails label={t('tabs.menu')} onPress={open} />
        </>
      )}
    </Card>
  );
}

// ── Quick actions ────────────────────────────────────────────────────────────

let countRequests = 0;
/** A new value for each "Count stock" tap, so the Stock screen opens its item picker again. */
function nextCountRequest(): string {
  countRequests += 1;
  return String(countRequests);
}

/** Opens Stock with its "which item?" count picker. */
export function openCountStock(): void {
  router.push({ pathname: '/(app)/(tabs)/stock', params: { count: nextCountRequest() } });
}

export interface QuickActionsProps {
  stock: boolean;
  requisition: boolean;
  commands: boolean;
}

/** Count stock, New requisition, New command: only for enabled features. */
export function QuickActions({ stock, requisition, commands }: QuickActionsProps) {
  const { t } = useTranslation();
  const tk = useTheme();
  const actions = [
    stock && {
      key: 'count',
      label: t('home.quick.count'),
      icon: Package,
      onPress: openCountStock,
    },
    requisition && {
      key: 'req',
      label: t('home.quick.requisition'),
      icon: ClipboardList,
      onPress: () => router.push('/(app)/(tabs)/requisition'),
    },
    commands && {
      key: 'cmd',
      label: t('home.quick.command'),
      icon: Plus,
      onPress: () => router.push('/(app)/commands/new'),
    },
  ].filter((a) => a !== false);
  if (actions.length === 0) return null;
  return (
    <View style={styles.quick} accessibilityLabel={t('home.quick.title')}>
      {actions.map(({ key, label, icon: Icon, onPress }) => (
        <AppPressable
          key={key}
          onPress={onPress}
          accessibilityRole="button"
          accessibilityLabel={label}
          style={({ pressed }) => [
            styles.quickTile,
            { backgroundColor: tk.surfaceRaised, borderColor: tk.border },
            pressed && styles.pressed,
          ]}
        >
          <View style={[styles.quickIcon, { backgroundColor: tk.primaryTint }]}>
            <Icon size={20} color={tk.onPrimaryTint} />
          </View>
          <Text style={[styles.quickLabel, { color: tk.text }]} numberOfLines={2}>
            {label}
          </Text>
        </AppPressable>
      ))}
    </View>
  );
}

// ── History ──────────────────────────────────────────────────────────────────

function historyLines(t: TFunction, s: HistoryTotals): string[] {
  const out: string[] = [];
  if (s.commandsTotal > 0) {
    const parts = [t('home.history.commands', { count: s.commandsTotal })];
    if (s.served > 0) parts.push(t('home.history.served', { count: s.served }));
    if (s.cancelled > 0) parts.push(t('home.history.cancelled', { count: s.cancelled }));
    if (s.declined > 0) parts.push(t('home.history.declined', { count: s.declined }));
    out.push(parts.join(' · '));
  }
  if (s.linesReceived > 0) out.push(t('home.history.received', { count: s.linesReceived }));
  if (s.stockCounts > 0) out.push(t('home.history.counts', { count: s.stockCounts }));
  return out;
}

export interface HistoryCardProps {
  history: HomeHistoryDto | undefined;
  loading: boolean;
  error: boolean;
  onRetry: () => void;
  /** Shown when the last 7 days are empty (a next step, never an empty card). */
  onStart: (() => void) | null;
}

/** Today, else Yesterday, else Last 7 days; a next step when nothing happened. */
export function HistoryCard({ history, loading, error, onRetry, onStart }: HistoryCardProps) {
  const { t, i18n } = useTranslation();
  const tk = useTheme();
  if (loading) return <CardSkeleton />;
  if (error && !history) return <RetryCard message={t('home.history.error')} onRetry={onRetry} />;
  if (!history) return null;
  const view = historyView(history.days, history.today);
  if (view.kind === 'none') {
    return (
      <Card>
        <Eyebrow>{t('home.history.title')}</Eyebrow>
        <Line muted>{t('home.history.none')}</Line>
        {onStart ? (
          <AppButton label={t('home.quick.count')} onPress={onStart} variant="secondary" />
        ) : null}
      </Card>
    );
  }
  const label =
    view.kind === 'today'
      ? t('home.history.today')
      : view.kind === 'yesterday'
        ? t('home.history.yesterday')
        : t('home.history.last7');
  const sub = view.kind === 'last7' ? null : formatDayShort(view.day, i18n.language);
  return (
    <Card>
      <Eyebrow
        right={sub ? <Text style={[styles.small, { color: tk.textMuted }]}>{sub}</Text> : undefined}
      >
        {label}
      </Eyebrow>
      {historyLines(t, view.totals).map((line) => (
        <Line key={line}>{line}</Line>
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.75 },
  body: { fontSize: fontSize.base },
  small: { fontSize: fontSize.sm },
  title: { fontSize: fontSize.xl, fontWeight: fontWeight.bold },
  big: { fontSize: fontSize['3xl'], fontWeight: fontWeight.bold },
  row: { flexDirection: 'row', gap: spacing.sm + 4 },
  list: { borderRadius: radius.lg, paddingHorizontal: spacing.md },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: MIN_TOUCH_SIZE,
  },
  listName: { flex: 1, fontSize: fontSize.base },
  listQty: { fontSize: fontSize.base, fontWeight: fontWeight.bold },
  tag: { paddingHorizontal: spacing.sm, paddingVertical: 2, borderRadius: radius.full },
  tagText: { fontSize: fontSize.sm, fontWeight: fontWeight.bold },
  fbBox: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: spacing.sm, gap: 2 },
  link: { minHeight: MIN_TOUCH_SIZE, justifyContent: 'center', alignSelf: 'flex-start' },
  linkText: { fontSize: fontSize.base, fontWeight: fontWeight.semibold },
  quick: { flexDirection: 'row', gap: spacing.sm },
  quickTile: {
    flex: 1,
    minHeight: 88,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: spacing.sm + 4,
    gap: spacing.xs + 2,
  },
  quickIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickLabel: { fontSize: fontSize.sm, fontWeight: fontWeight.bold },
});
