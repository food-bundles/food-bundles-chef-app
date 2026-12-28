/**
 * 11 · Suggested requisition (Food Bundles UX spec): tomorrow's purchase list, proposed from
 * today's stock and sales; the chef only adjusts. Each line: name, line total, the reason
 * ("Left 1.9 · need 5.9 · 4,500/kg") and a − / + stepper in Food Bundles pack sizes. Add item;
 * a line stepped below one pack is removed. Footer: N items · total · Continue.
 *
 * Feedback round 3 (R4): "Add item" lists Food Bundles products (price for this account, or
 * "price at confirmation"); a custom item is the secondary choice. Lines without a price are
 * left out of the total with a note, never shown as 0. Order opens the send screen only once
 * ordering is set up (otherwise Set up ordering). R5: the R4 "Share on WhatsApp" button is replaced
 * by "My Food Bundles orders" (the item-list WhatsApp share was removed; the PDF stays on checkout).
 * Device test (session 7): "Share as PDF" (photos, quantities, prices) saves the requisition and
 * opens the share sheet (WhatsApp…); "My requisitions" lists what was shared or ordered.
 */
import { useEffect, useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { FileText, Minus, Plus, RotateCcw, ShoppingCart, Trash2 } from 'lucide-react-native';
import { AppButton } from '@/components/ui/AppButton';
import { AppPressable } from '@/components/ui/AppPressable';
import { ConfirmationDialog } from '@/components/ui/ConfirmationDialog';
import { Snackbar } from '@/components/ui/Snackbar';
import { EmptyState } from '@/components/feedback/EmptyState';
import { useTheme } from '@/providers/ThemeProvider';
import { fontSize, fontWeight, MIN_TOUCH_SIZE, radius, spacing } from '@/lib/theme';
import { formatAmount, formatMoney } from '@/lib/money';
import { formatDayShort, formatQuantity } from '@/lib/format';
import { useKitchenStore } from '@/store/kitchen-store';
import { useIngredients } from '@/features/ingredients/useIngredients';
import { useCatalog } from '@/features/purchasing/useCatalog';
import { AddIngredientSheet } from '@/features/menu/AddIngredientSheet';
import { RequisitionLineExtras } from '@/features/purchasing/RequisitionLineExtras';
import {
  addFbProductToDraft,
  draftFromSuggestion,
  fbProductLine,
  useRequisitionDraft,
  useSuggestedRequisition,
  type DraftReqLine,
} from '@/features/purchasing/requisition-draft';
import { lineTotal, stepQty } from '@/domain/calculations/requisition';
import { pricedTotals } from '@/domain/calculations/fb-cart';
import { isFoodBundlesConfigured } from '@/api/config';
import { fbSetupState } from '@/features/food-bundles/fb-connect';
import { useFbSessionStore } from '@/features/food-bundles/fb-session';
import { FB_CURRENCY, FbProductSheet } from '@/features/food-bundles/FbProductSheet';
import { openFbSignIn } from '@/features/food-bundles/FbSetupChoices';
import { useFbOrderingAvailable } from '@/features/food-bundles/fb-availability';
import { FbOrderingNotice } from '@/features/food-bundles/FbOrderingUnavailable';
import { FbProductStrip } from '@/features/food-bundles/FbProductCards';
import { ReportSummaryCard } from '@/features/reports/ReportSummaryCard';
import { useShareRequisitionPdf } from '@/features/purchasing/requisition-share';

export default function RequisitionScreen() {
  const { t, i18n } = useTranslation();
  const tk = useTheme();
  const insets = useSafeAreaInsets();
  const kitchen = useKitchenStore((s) => s.activeKitchen);
  const currency = kitchen?.currency ?? '';
  const suggestion = useSuggestedRequisition();
  const ingredients = useIngredients();
  const catalog = useCatalog();
  const { lines, init, setQty, add, remove } = useRequisitionDraft();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [fbSheetOpen, setFbSheetOpen] = useState(false);
  const fbConfigured = isFoodBundlesConfigured();
  // Ordering, checkout, My orders and Food Bundles products only when the server's switch is
  // on (security hardening S2.3); the list, the PDF and sharing always work.
  const fbOrdering = useFbOrderingAvailable();
  const fbExpired = useFbSessionStore((s) => s.expired);
  const fbConnected = useFbSessionStore((s) => s.link !== null);
  const fbHydrated = useFbSessionStore((s) => s.hasHydrated);
  const hydrateFb = useFbSessionStore((s) => s.hydrate);
  const checkFbExpiry = useFbSessionStore((s) => s.checkExpiry);

  useEffect(() => {
    if (!fbHydrated) void hydrateFb();
  }, [fbHydrated, hydrateFb]);
  const [refreshing, setRefreshing] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const pdf = useShareRequisitionPdf();

  const draftKey = suggestion.data && kitchen ? `${kitchen.id}:${suggestion.data.for_date}` : '';
  useEffect(() => {
    if (suggestion.data && draftKey) init(draftKey, draftFromSuggestion(suggestion.data));
  }, [suggestion.data, draftKey, init]);

  const kept = useMemo(() => lines.filter((l) => l.qty > 0), [lines]);
  const totals = pricedTotals(kept, currency);
  // Never "RWF 0": with no priced line the total is "price at confirmation".
  const totalText =
    totals.total !== null
      ? formatMoney(totals.total, currency, i18n.language)
      : t('req.priceAtConfirmation');
  const q = (n: number) => formatQuantity(n, i18n.language);

  // Calculate requisition summary
  const reqSummary = kept.length === 0 ? null : { items: kept.length, total: totalText };

  const step = (line: DraftReqLine, dir: 1 | -1) => {
    const next = stepQty(line.qty, line.packSize, dir);
    if (next === 0) remove(line.key);
    else setQty(line.key, next);
  };

  const reason = (l: DraftReqLine) => {
    const parts = [];
    if (l.left !== null) parts.push(t('req.left', { qty: q(l.left) }));
    if (l.need !== null) parts.push(t('req.need', { qty: q(l.need) }));
    if (l.pricePerUnit !== null && l.currency)
      parts.push(`${formatAmount(l.pricePerUnit, l.currency, i18n.language)}/${l.unit}`);
    return parts.join(' · ');
  };

  return (
    <View style={[styles.root, { backgroundColor: tk.surface, paddingTop: insets.top }]}>
      <View
        style={[styles.header, { backgroundColor: tk.surfaceRaised, borderBottomColor: tk.border }]}
      >
        <Text style={[styles.title, { color: tk.text }]} accessibilityRole="header">
          {t('req.title')}
        </Text>
        <Text style={[styles.sub, { color: tk.textMuted }]}>
          {suggestion.data
            ? t('req.subtitle', { date: formatDayShort(suggestion.data.for_date, i18n.language) })
            : ' '}
        </Text>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              // Pull to refresh only reloads the suggestion: the chef's edits are kept (the
              // draft is replaced only on a new day or kitchen, or with "Start again").
              setRefreshing(true);
              void suggestion.refetch().finally(() => setRefreshing(false));
            }}
            tintColor={tk.primary}
            colors={[tk.primary]}
          />
        }
      >
        {suggestion.isError && !suggestion.data ? (
          <Text style={[styles.error, { color: tk.danger }]}>{t('req.loadError')}</Text>
        ) : null}

        {reqSummary && (
          <ReportSummaryCard
            title={t('reports.requisitionSummary')}
            items={[
              { label: t('reports.itemsToOrder'), value: reqSummary.items.toString() },
              {
                label: t('reports.estimatedTotal'),
                value: reqSummary.total,
              },
            ]}
          />
        )}

        <View style={styles.sectionRow}>
          <Text style={[styles.section, { color: tk.textMuted }]}>{t('req.suggested')}</Text>
          <Text style={[styles.sub, { color: tk.textMuted }]}>{t('req.fbPrices')}</Text>
        </View>
        {suggestion.data && kept.length === 0 ? (
          <EmptyState
            Icon={ShoppingCart}
            title={t('req.emptyTitle')}
            description={t('req.emptyBody')}
          />
        ) : null}
        {kept.length > 0 ? (
          <View
            style={[styles.card, { backgroundColor: tk.surfaceRaised, borderColor: tk.border }]}
          >
            {kept.map((l, i) => {
              const total = lineTotal(l);
              return (
                <View
                  key={l.key}
                  style={[
                    styles.line,
                    i > 0 && {
                      borderTopWidth: StyleSheet.hairlineWidth,
                      borderTopColor: tk.border,
                    },
                  ]}
                >
                  <View style={styles.lineTop}>
                    <Text style={[styles.name, { color: tk.text }]}>{l.name}</Text>
                    {total !== null && total > 0 && l.currency ? (
                      <Text style={[styles.total, { color: tk.text }]}>
                        {formatAmount(total, l.currency, i18n.language)}
                      </Text>
                    ) : (
                      <Text style={[styles.sub, { color: tk.textMuted }]}>
                        {t('req.priceAtConfirmation')}
                      </Text>
                    )}
                    {/* Remove the line in one tap (UI feedback, 28 Dec: manage items). */}
                    <AppPressable
                      onPress={() => remove(l.key)}
                      accessibilityRole="button"
                      accessibilityLabel={t('req.removeNamed', { name: l.name })}
                      style={styles.removeBtn}
                    >
                      <Trash2 size={18} color={tk.danger} />
                    </AppPressable>
                  </View>
                  <View style={styles.lineBottom}>
                    <Text style={[styles.reason, { color: tk.textMuted }]} numberOfLines={2}>
                      {reason(l)}
                    </Text>
                    <AppPressable
                      onPress={() => step(l, -1)}
                      accessibilityRole="button"
                      accessibilityLabel={t('req.less', { name: l.name })}
                      style={[styles.stepBtn, { backgroundColor: tk.surfaceSunken }]}
                    >
                      <Minus size={18} color={tk.text} />
                    </AppPressable>
                    <Text
                      style={[styles.qty, { color: tk.text }]}
                      accessibilityLabel={t('req.qtyLabel', {
                        qty: q(l.qty),
                        unit: l.unit,
                        name: l.name,
                      })}
                    >
                      {q(l.qty)} {l.unit}
                    </Text>
                    <AppPressable
                      onPress={() => step(l, 1)}
                      accessibilityRole="button"
                      accessibilityLabel={t('req.more', { name: l.name })}
                      style={[styles.stepBtn, { backgroundColor: tk.surfaceSunken }]}
                    >
                      <Plus size={18} color={tk.text} />
                    </AppPressable>
                  </View>
                  <RequisitionLineExtras line={l} />
                </View>
              );
            })}
          </View>
        ) : null}
        <AppPressable
          onPress={() => (fbOrdering ? setFbSheetOpen(true) : setSheetOpen(true))}
          accessibilityRole="button"
          accessibilityLabel={t('req.addItem')}
          style={({ pressed }) => [
            styles.addBtn,
            { borderColor: tk.border },
            pressed && styles.pressed,
          ]}
        >
          <Plus size={20} color={tk.link} />
          <Text style={[styles.addText, { color: tk.link }]}>{t('req.addItem')}</Text>
        </AppPressable>
        {/* Food Bundles products with photos as suggestions (UI feedback, 28 Dec). */}
        {fbOrdering ? (
          <FbProductStrip onSeeAll={() => router.navigate('/(app)/(tabs)/products')} />
        ) : null}
        {suggestion.data ? (
          <AppPressable
            onPress={() => setResetOpen(true)}
            accessibilityRole="button"
            accessibilityLabel={t('req.startAgain')}
            accessibilityHint={t('req.startAgainHint')}
            style={({ pressed }) => [styles.resetBtn, pressed && styles.pressed]}
          >
            <RotateCcw size={18} color={tk.textMuted} />
            <Text style={[styles.sub, { color: tk.textMuted }]}>{t('req.startAgain')}</Text>
          </AppPressable>
        ) : null}
      </ScrollView>

      <View
        style={[styles.footer, { backgroundColor: tk.surfaceRaised, borderTopColor: tk.border }]}
      >
        <View style={styles.footerRow}>
          <Text style={[styles.sub, { color: tk.textMuted }]}>
            {t('req.items', { count: totals.items })}
          </Text>
          <Text
            style={[
              totals.total !== null ? styles.grand : styles.sub,
              { color: totals.total !== null ? tk.text : tk.textMuted },
            ]}
          >
            {totalText}
          </Text>
        </View>
        {totals.unpriced > 0 ? (
          <Text style={[styles.sub, { color: tk.textMuted }]}>
            {t('req.unpricedNote', { count: totals.unpriced })}
          </Text>
        ) : null}
        {fbOrdering ? null : <FbOrderingNotice />}
        {fbOrdering ? (
          <AppButton
            label={t('req.orderButton')}
            size="lg"
            disabled={totals.items === 0}
            onPress={() => {
              void checkFbExpiry().then((expiredNow) => {
                const state = fbSetupState(
                  fbConfigured,
                  expiredNow ? null : useFbSessionStore.getState().link,
                  expiredNow || Boolean(fbExpired),
                );
                // The send screen only once ordering is set up (round 3, R4).
                if (state === 'ready') router.push('/(app)/requisition/send');
                // Session ended: straight to the short "sign in again" (S5.4).
                else if (state === 'expired') openFbSignIn('again', 'order');
                else
                  router.push({ pathname: '/(app)/food-bundles/setup', params: { next: 'order' } });
              });
            }}
          />
        ) : null}
        <AppButton
          label={pdf.busy ? t('reqPdf.preparing') : t('reqPdf.share')}
          variant="secondary"
          icon={FileText}
          disabled={totals.items === 0 || pdf.busy}
          accessibilityHint={t('reqPdf.shareHint')}
          onPress={() => {
            void pdf.share().then((outcome) => {
              if (outcome === 'saved') setNotice(t('reqPdf.saved'));
              else if (outcome === 'not_saved') setNotice(t('reqPdf.notSaved'));
            });
          }}
        />
        <View style={styles.links}>
          <AppButton
            label={t('reqList.open')}
            variant="ghost"
            onPress={() => router.push('/(app)/orders')}
          />
          {fbConnected && fbOrdering ? (
            <AppButton
              label={t('req.myOrders')}
              variant="ghost"
              onPress={() => router.push('/(app)/food-bundles/orders')}
            />
          ) : null}
        </View>
      </View>

      <Snackbar
        visible={notice !== null}
        message={notice ?? ''}
        onDismiss={() => setNotice(null)}
      />

      <ConfirmationDialog
        visible={resetOpen}
        title={t('req.startAgainTitle')}
        message={t('req.startAgainBody')}
        confirmLabel={t('req.startAgain')}
        destructive
        onCancel={() => setResetOpen(false)}
        onConfirm={() => {
          setResetOpen(false);
          void suggestion.refetch().then((r) => {
            if (r.data && kitchen) {
              useRequisitionDraft.getState().clear();
              init(`${kitchen.id}:${r.data.for_date}`, draftFromSuggestion(r.data));
            }
          });
        }}
      />

      <FbProductSheet
        visible={fbOrdering && fbSheetOpen}
        takenProductIds={kept.map((l) => l.fbProductId).filter((v): v is string => Boolean(v))}
        onAdd={(p) => addFbProductToDraft(fbProductLine({ ...p, currency: FB_CURRENCY }))}
        onCustom={() => setSheetOpen(true)}
        onClose={() => setFbSheetOpen(false)}
      />

      <AddIngredientSheet
        visible={sheetOpen}
        title={fbOrdering ? t('fbProducts.custom') : t('req.addItem')}
        customWord="item"
        catalog={catalog.data ?? []}
        ingredients={ingredients.data ?? []}
        takenIngredientIds={kept.map((l) => l.ingredientId).filter((v): v is string => Boolean(v))}
        takenCatalogIds={kept.map((l) => l.catalogProductId).filter((v): v is string => Boolean(v))}
        currency={currency}
        onAdd={(d) => {
          const pack =
            Number(
              ingredients.data?.find((i) => i.id === d.ingredientId)?.selling_unit_size ?? 1,
            ) || 1;
          add({
            key: d.key,
            ingredientId: d.ingredientId,
            catalogProductId: d.catalogProductId,
            name: d.name,
            unit: d.unit,
            qty: pack,
            pricePerUnit: d.pricePerUnit,
            currency: d.priceCurrency,
            packSize: pack,
            left: null,
            need: null,
            fbPrice: d.fbPrice,
            custom: !d.ingredientId && !d.catalogProductId,
          });
        }}
        onClose={() => setSheetOpen(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  removeBtn: {
    width: MIN_TOUCH_SIZE,
    height: MIN_TOUCH_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: -spacing.sm,
  },
  root: { flex: 1 },
  pressed: { opacity: 0.75 },
  header: { padding: spacing.md, gap: 2, borderBottomWidth: StyleSheet.hairlineWidth },
  title: { fontSize: fontSize['3xl'], fontWeight: fontWeight.bold },
  sub: { fontSize: fontSize.sm },
  content: { padding: spacing.md, gap: spacing.md, paddingBottom: spacing['2xl'] },
  sectionRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  section: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.bold,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
  },
  card: {
    borderRadius: radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: spacing.md,
  },
  line: { paddingVertical: spacing.md, gap: spacing.sm },
  lineTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  name: { fontSize: fontSize.lg, fontWeight: fontWeight.bold },
  total: { fontSize: fontSize.lg, fontWeight: fontWeight.bold },
  lineBottom: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  reason: { flex: 1, fontSize: fontSize.sm },
  stepBtn: {
    width: MIN_TOUCH_SIZE + 4,
    height: MIN_TOUCH_SIZE + 4,
    borderRadius: radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qty: { minWidth: 56, textAlign: 'center', fontSize: fontSize.lg, fontWeight: fontWeight.bold },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    minHeight: MIN_TOUCH_SIZE + 8,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderRadius: radius.xl,
  },
  resetBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    minHeight: MIN_TOUCH_SIZE,
  },
  addText: { fontSize: fontSize.lg, fontWeight: fontWeight.bold },
  footer: { padding: spacing.md, gap: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth },
  links: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center' },
  footerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  grand: { fontSize: fontSize['2xl'], fontWeight: fontWeight.bold },
  error: { fontSize: fontSize.sm, textAlign: 'center' },
});
