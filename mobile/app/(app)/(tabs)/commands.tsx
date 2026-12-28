/**
 * 05 · Commands list (Food Bundles UX spec): "+ New command", filter pills with counts, the
 * counter line, NEW · WAITING FOR YOU cards with their stock check (Accept / Decline), and the
 * COOKING section with Served (Dine-in) or Handed (To go). Undo for 5 s after each action.
 */
import { useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { FileText, Plus } from 'lucide-react-native';
import { AppPressable } from '@/components/ui/AppPressable';
import { SelectableChip } from '@/components/ui/SelectableChip';
import { Snackbar } from '@/components/ui/Snackbar';
import { EmptyState } from '@/components/feedback/EmptyState';
import { useTheme } from '@/providers/ThemeProvider';
import { fontSize, fontWeight, MIN_TOUCH_SIZE, radius, spacing } from '@/lib/theme';
import { useKitchenStore } from '@/store/kitchen-store';
import {
  queueCommandAction,
  undoCommandAction,
  useCommandsClient,
  useCommandsToday,
  type PendingAction,
} from '@/features/commands/useCommands';
import { allocatePortions, filterCounts } from '@/features/commands/command-list';
import {
  CommandSummaryCard,
  CookingRow,
  NewCommandCard,
} from '@/features/commands/CommandCard';
import { ConfirmationDialog } from '@/components/ui/ConfirmationDialog';
import { EditCommandSheet } from '@/features/commands/EditCommandSheet';
import { DeclineSheet } from '@/features/commands/DeclineSheet';
import {
  doneStatus,
  formatCommandNo,
  type CommandType,
  type CommandStatus,
} from '@/domain/rules/commands';
import type { CommandDto } from '@/api/commands-api';
import { UNDO_SECONDS } from '@/features/receiving/receive-queue';
import { formatMoney } from '@/lib/money';
import { calculateCommandsRevenue, commandTotal } from '@/domain/calculations/command-revenue';
import { useShowPrices } from '@/features/kitchens/useShowPrices';
import { ReportSummaryCard } from '@/features/reports/ReportSummaryCard';
import { calculateRevenue } from '@/domain/rules/command-reports';

type Filter = 'all' | CommandType;
type StatusFilter = 'all' | CommandStatus;

/** Statuses a `filterStatus` route param may select. */
const VALID_STATUSES: readonly CommandStatus[] = [
  'new',
  'cooking',
  'served',
  'handed',
  'declined',
  'cancelled',
];

/** Whether a command's status is selected by the status filter ("Served" includes Handed). */
function statusMatches(status: CommandStatus, selected: CommandStatus): boolean {
  if (selected === 'served') return status === 'served' || status === 'handed';
  return status === selected;
}

export default function CommandsScreen() {
  const { t, i18n } = useTranslation();
  const tk = useTheme();
  const insets = useSafeAreaInsets();
  const qc = useCommandsClient();
  const kitchenId = useKitchenStore((s) => s.activeKitchen?.id ?? '');
  const today = useCommandsToday();
  const params = useLocalSearchParams<{ filterStatus?: string }>();

  const [filter, setFilter] = useState<Filter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [declining, setDeclining] = useState<CommandDto | null>(null);
  const [editing, setEditing] = useState<CommandDto | null>(null);
  const [cancelling, setCancelling] = useState<CommandDto | null>(null);
  const [pending, setPending] = useState<{ action: PendingAction; message: string } | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  // Apply the status filter from the route params once per new value (state adjusted
  // during render, so there is no extra effect pass).
  const [appliedParam, setAppliedParam] = useState<string | undefined>(undefined);
  if (params.filterStatus !== appliedParam) {
    setAppliedParam(params.filterStatus);
    const status = VALID_STATUSES.find((s) => s === params.filterStatus);
    if (status) setStatusFilter(status);
  }

  const commands = useMemo(() => today.data?.commands ?? [], [today.data]);
  const showPrices = useShowPrices();
  const pills = filterCounts(commands);

  // Apply both type and status filters
  // "Served" also selects Handed (To go): both count as served (UI feedback, 28 Dec).
  const shown = commands.filter((c) => {
    const typeMatch = filter === 'all' || c.type === filter;
    const statusMatch = statusFilter === 'all' || statusMatches(c.status, statusFilter);
    return typeMatch && statusMatch;
  });

  const newOnes = shown.filter((c) => c.status === 'new').sort((a, b) => a.number - b.number);
  const cooking = shown.filter((c) => c.status === 'cooking').sort((a, b) => a.number - b.number);
  // Served, handed, cancelled and declined commands stay visible (newest first) instead of
  // vanishing from the list (UI feedback, 28 Dec: the list went back to zero).
  const finished = shown
    .filter((c) => c.status !== 'new' && c.status !== 'cooking')
    .sort((a, b) => b.number - a.number);
  const counts = today.data?.counts;

  // Calculate report summary for served/handed commands
  const reportSummary = useMemo(() => {
    if (!commands || commands.length === 0) return null;
    const doneCommands = commands.filter((c) => c.status === 'served' || c.status === 'handed');
    if (doneCommands.length === 0) return null;
    const revenue = calculateRevenue(doneCommands);
    return { count: doneCommands.length, revenue };
  }, [commands]);

  // Calculate summary for status filter
  const statusSummary = useMemo(() => {
    if (statusFilter === 'all') return null;

    const filtered = commands.filter((c) => statusMatches(c.status, statusFilter));
    // Null when a dish has no selling price: no total rather than a wrong one.
    return { count: filtered.length, revenue: calculateCommandsRevenue(filtered) };
  }, [commands, statusFilter]);

  const act = async (
    command: CommandDto,
    run: () => Promise<PendingAction>,
    message: string,
    extra?: string,
  ) => {
    if (pending) clearTimeout(pending.action.timer);
    const action = await run();
    const fullMessage = t(message, { no: formatCommandNo(command.number) }) + (extra ?? '');
    setPending({ action, message: fullMessage });
  };

  const accept = (command: CommandDto, portions?: number) =>
    void act(
      command,
      () =>
        queueCommandAction(
          kitchenId,
          command.id,
          {
            action: 'accept',
            ...(portions !== undefined ? { portions: allocatePortions(command, portions) } : {}),
          },
          'cooking',
          qc,
        ),
      'commands.acceptedSnack',
    );
  const decline = (command: CommandDto, addToRequisition: boolean) =>
    void act(
      command,
      () =>
        queueCommandAction(
          kitchenId,
          command.id,
          { action: 'decline', add_to_requisition: addToRequisition },
          'declined',
          qc,
        ),
      'commands.declinedSnack',
    );
  const cancel = (command: CommandDto) =>
    void act(
      command,
      () => queueCommandAction(kitchenId, command.id, { action: 'cancel' }, 'cancelled', qc),
      'commands.cancelledSnack',
    );
  const done = (command: CommandDto) => {
    const revenue = commandTotal(command, { accepted: true });
    const baseMessage = command.type === 'to_go' ? 'commands.handedSnack' : 'commands.servedSnack';
    // Accepted portions only ("Accept 2 of 3"); no amount when a dish has no price.
    const revenueText =
      showPrices && revenue
        ? ` · ${formatMoney(revenue.amount, revenue.currency, i18n.language)} ${t('commands.sold')}`
        : '';

    void act(
      command,
      () =>
        queueCommandAction(
          kitchenId,
          command.id,
          { action: 'serve' },
          doneStatus(command.type),
          qc,
        ),
      baseMessage,
      revenueText,
    );
  };

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await today.refetch();
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <View style={[styles.root, { backgroundColor: tk.surface, paddingTop: insets.top }]}>
      <View
        style={[styles.header, { backgroundColor: tk.surfaceRaised, borderBottomColor: tk.border }]}
      >
        <View style={styles.titleRow}>
          <Text style={[styles.title, { color: tk.text }]} accessibilityRole="header">
            {t('commands.title')}
          </Text>
          <AppPressable
            onPress={() => router.push('/(app)/commands/new')}
            accessibilityRole="button"
            accessibilityLabel={t('commands.newCommand')}
            style={({ pressed }) => [
              styles.newBtn,
              { backgroundColor: tk.primary },
              pressed && styles.pressed,
            ]}
          >
            <Plus size={18} color={tk.onPrimary} strokeWidth={2.5} />
            <Text style={[styles.newText, { color: tk.onPrimary }]}>
              {t('commands.newCommand')}
            </Text>
          </AppPressable>
        </View>
        <View style={styles.pills}>
          <SelectableChip
            label={t('commands.filterAll', { count: pills.all })}
            selected={filter === 'all'}
            onPress={() => setFilter('all')}
          />
          <SelectableChip
            label={t('commands.filterDineIn', { count: pills.dine_in })}
            selected={filter === 'dine_in'}
            onPress={() => setFilter('dine_in')}
          />
          <SelectableChip
            label={t('commands.filterToGo', { count: pills.to_go })}
            selected={filter === 'to_go'}
            onPress={() => setFilter('to_go')}
          />
        </View>
        {counts ? (
          <Text style={[styles.counters, { color: tk.textMuted }]}>
            <Text style={[styles.countNum, { color: tk.link }]}>{counts.new}</Text>{' '}
            {t('commands.countNew')}
            {'   '}
            <Text style={[styles.countNum, { color: tk.text }]}>{counts.cooking}</Text>{' '}
            {t('commands.countCooking')}
            {'   '}
            <Text style={[styles.countNum, { color: tk.text }]}>{counts.served}</Text>{' '}
            {t('commands.countServed')}
            {'   '}
            <Text style={[styles.countNum, { color: tk.danger }]}>{counts.cancelled}</Text>{' '}
            {t('commands.countCancelled')}
          </Text>
        ) : null}
        {statusSummary ? (
          <View
            style={[
              styles.statusSummary,
              { backgroundColor: tk.primaryTint, borderColor: tk.border },
            ]}
          >
            <Text style={[styles.summaryText, { color: tk.text }]}>
              <Text style={[styles.summaryBold, { color: tk.text }]}>{statusSummary.count}</Text>{' '}
              {t(`commands.status.${statusFilter}`, { count: statusSummary.count })}
              {showPrices && statusSummary.revenue ? (
                <>
                  {' · '}
                  <Text style={[styles.summaryBold, { color: tk.text }]}>
                    {formatMoney(
                      statusSummary.revenue.amount,
                      statusSummary.revenue.currency,
                      i18n.language,
                    )}
                  </Text>
                </>
              ) : null}
            </Text>
            <AppPressable
              onPress={() => setStatusFilter('all')}
              accessibilityRole="button"
              accessibilityLabel={t('commands.clearFilter')}
              style={[styles.clearFilter, { backgroundColor: tk.surface }]}
            >
              <Text style={[styles.clearText, { color: tk.link }]}>
                {t('commands.clearFilter')}
              </Text>
            </AppPressable>
          </View>
        ) : null}
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void onRefresh()}
            tintColor={tk.primary}
            colors={[tk.primary]}
          />
        }
      >
        {today.isError && !today.data ? (
          <Text style={[styles.error, { color: tk.danger }]}>{t('commands.loadError')}</Text>
        ) : null}

        {reportSummary && filter === 'all' && statusFilter === 'all' && (
          <ReportSummaryCard
            title={t('reports.todaysSummary')}
            items={[
              { label: t('reports.commandsCompleted'), value: reportSummary.count.toString() },
              ...(showPrices ? reportSummary.revenue : []).map((r) => ({
                label: t('reports.totalRevenue'),
                value: formatMoney(r.amount, r.currency, i18n.language),
              })),
            ]}
            onViewReport={() =>
              router.push({
                pathname: '/(app)/(tabs)/commands',
                params: { filterStatus: 'served' },
              })
            }
          />
        )}

        {newOnes.length === 0 && cooking.length === 0 && finished.length === 0 && today.data ? (
          <EmptyState
            Icon={FileText}
            title={t('commands.emptyTitle')}
            description={t('commands.emptyBody')}
          />
        ) : null}

        {newOnes.length > 0 ? (
          <>
            <Text style={[styles.section, { color: tk.textMuted }]}>
              {t('commands.newSection')}
            </Text>
            {newOnes.map((c) => (
              <NewCommandCard
                key={c.id}
                command={c}
                onAccept={() => accept(c)}
                onDecline={() => setDeclining(c)}
                onEdit={() => setEditing(c)}
              />
            ))}
          </>
        ) : null}

        {cooking.length > 0 ? (
          <>
            <Text style={[styles.section, { color: tk.textMuted }]}>
              {t('commands.cookingSection')}
            </Text>
            <View
              style={[
                styles.cookCard,
                { backgroundColor: tk.surfaceRaised, borderColor: tk.border },
              ]}
            >
              {cooking.map((c) => (
                <CookingRow
                  key={c.id}
                  command={c}
                  onDone={() => done(c)}
                  onEdit={() => setEditing(c)}
                />
              ))}
            </View>
          </>
        ) : null}

        {finished.length > 0 ? (
          <>
            <Text style={[styles.section, { color: tk.textMuted }]}>
              {t('commands.doneSection')}
            </Text>
            {finished.map((c) => (
              <CommandSummaryCard
                key={c.id}
                command={c}
                statusLabel={t(`commands.status.${c.status}`, { count: 1 })}
              />
            ))}
          </>
        ) : null}
      </ScrollView>

      {editing ? (
        <EditCommandSheet
          key={editing.id}
          command={editing}
          kitchenId={kitchenId}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            void qc.invalidateQueries({ queryKey: ['commands'] });
            void qc.invalidateQueries({ queryKey: ['inventory'] });
          }}
          onCancelCommand={
            editing.status === 'cooking'
              ? () => {
                  setCancelling(editing);
                  setEditing(null);
                }
              : undefined
          }
        />
      ) : null}

      <ConfirmationDialog
        visible={cancelling !== null}
        title={t('commands.cancelTitle', {
          no: cancelling ? formatCommandNo(cancelling.number) : '',
        })}
        message={t('commands.cancelBody')}
        confirmLabel={t('commands.cancelConfirm')}
        cancelLabel={t('commands.cancelKeep')}
        destructive
        onCancel={() => setCancelling(null)}
        onConfirm={() => {
          if (cancelling) cancel(cancelling);
          setCancelling(null);
        }}
      />

      <DeclineSheet
        command={declining}
        onClose={() => setDeclining(null)}
        onDecline={(add) => {
          if (declining) decline(declining, add);
          setDeclining(null);
        }}
        onAcceptPart={(portions) => {
          if (declining) accept(declining, portions);
          setDeclining(null);
        }}
      />

      <Snackbar
        visible={Boolean(pending)}
        message={pending?.message ?? ''}
        actionLabel={t('common.undo')}
        onAction={() => {
          if (pending) void undoCommandAction(pending.action);
          setPending(null);
        }}
        onDismiss={() => setPending(null)}
        duration={UNDO_SECONDS * 1000}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  pressed: { opacity: 0.8 },
  header: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm + 4,
    gap: spacing.sm + 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  title: { fontSize: fontSize['3xl'], fontWeight: fontWeight.bold },
  newBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: MIN_TOUCH_SIZE + 4,
    paddingHorizontal: spacing.md,
    borderRadius: radius.full,
  },
  newText: { fontSize: fontSize.base, fontWeight: fontWeight.bold },
  pills: { flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' },
  counters: { fontSize: fontSize.base },
  countNum: { fontWeight: fontWeight.bold },
  statusSummary: {
    marginTop: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.lg,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  summaryText: { fontSize: fontSize.base, flex: 1 },
  summaryBold: { fontWeight: fontWeight.bold },
  clearFilter: {
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radius.md,
  },
  clearText: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold },
  content: { padding: spacing.md, gap: spacing.md, paddingBottom: spacing['2xl'] },
  section: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.bold,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
  },
  cookCard: {
    borderRadius: radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: spacing.md,
  },
  error: { fontSize: fontSize.sm, textAlign: 'center' },
});
