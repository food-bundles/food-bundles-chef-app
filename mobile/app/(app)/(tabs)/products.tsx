/**
 * Products tab (UI feedback, 28 Dec): the Food Bundles products with photos, for quick
 * ordering. "Add" puts a product in tomorrow's requisition; the footer opens the requisition.
 * Shown in the middle of the bottom bar while ordering through Food Bundles is available.
 */
import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { ShoppingCart } from 'lucide-react-native';
import { fbErrorMessageKey } from '@/api/fb-client';
import { AppButton } from '@/components/ui/AppButton';
import { AppPressable } from '@/components/ui/AppPressable';
import { SearchInput } from '@/components/ui/SearchInput';
import { SelectableChip } from '@/components/ui/SelectableChip';
import { FbProductCard, useDraftProductQty } from '@/features/food-bundles/FbProductCards';
import { useFbOrderingAvailable } from '@/features/food-bundles/fb-availability';
import {
  useFbCategories,
  useFbProductPrice,
  useFbProducts,
} from '@/features/food-bundles/useFbProducts';
import { useRequisitionDraft } from '@/features/purchasing/requisition-draft';
import { fontSize, fontWeight, MIN_TOUCH_SIZE, radius, spacing } from '@/lib/theme';
import { useTheme } from '@/providers/ThemeProvider';

const SEARCH_DELAY_MS = 300;

export default function ProductsScreen() {
  const { t } = useTranslation();
  const tk = useTheme();
  const insets = useSafeAreaInsets();
  const available = useFbOrderingAvailable();
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const products = useFbProducts(search, categoryId, available);
  const categories = useFbCategories(available);
  const priceOf = useFbProductPrice();
  const qtyById = useDraftProductQty();
  const draftItems = useRequisitionDraft((s) => s.lines.filter((l) => l.qty > 0).length);

  useEffect(() => {
    const timer = setTimeout(() => setSearch(query), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [query]);

  const pages = products.data?.pages ?? [];
  const items = pages.flatMap((p) => p.products);
  const offline = pages[0]?.offline ?? false;

  const empty = !available ? (
    <Text style={[styles.message, { color: tk.textMuted }]}>{t('fbOrdering.unavailable')}</Text>
  ) : products.isPending ? (
    <ActivityIndicator style={styles.spinner} color={tk.primary} />
  ) : products.isError ? (
    <View style={styles.errorBox}>
      <Text style={[styles.message, { color: tk.danger }]} accessibilityRole="alert">
        {t(fbErrorMessageKey(products.error))}
      </Text>
      <AppButton
        label={t('common.retry')}
        variant="secondary"
        onPress={() => void products.refetch()}
      />
    </View>
  ) : (
    <Text style={[styles.message, { color: tk.textMuted }]}>
      {offline ? t('fbProducts.noneSaved') : t('fbProducts.noneHere')}
    </Text>
  );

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
        <Text style={[styles.title, { color: tk.text }]} accessibilityRole="header">
          {t('fbProducts.suggestTitle')}
        </Text>
        <Text style={[styles.subtitle, { color: tk.textMuted }]}>{t('fbProducts.subtitle')}</Text>
        {available ? (
          <SearchInput value={query} onChangeText={setQuery} placeholder={t('fbProducts.search')} />
        ) : null}
        {available && (categories.data ?? []).length > 0 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chips}
          >
            <SelectableChip
              label={t('fbProducts.allCategories')}
              selected={categoryId === null}
              onPress={() => setCategoryId(null)}
            />
            {(categories.data ?? []).map((c) => (
              <SelectableChip
                key={c.id}
                label={c.name}
                selected={categoryId === c.id}
                onPress={() => setCategoryId(c.id)}
              />
            ))}
          </ScrollView>
        ) : null}
        {available && offline ? (
          <Text style={[styles.subtitle, { color: tk.textMuted }]}>{t('fbProducts.offline')}</Text>
        ) : null}
      </View>

      <FlatList
        data={available ? items : []}
        keyExtractor={(p) => p.id}
        numColumns={2}
        columnWrapperStyle={styles.column}
        contentContainerStyle={styles.list}
        renderItem={({ item }) => (
          <FbProductCard
            product={item}
            price={priceOf(item)}
            qty={qtyById.get(item.id) ?? 0}
            layout="grid"
          />
        )}
        onEndReachedThreshold={0.4}
        onEndReached={() => {
          if (products.hasNextPage && !products.isFetchingNextPage) {
            void products.fetchNextPage();
          }
        }}
        ListEmptyComponent={empty}
        ListFooterComponent={
          products.isFetchingNextPage ? <ActivityIndicator color={tk.primary} /> : undefined
        }
      />

      {draftItems > 0 ? (
        <View
          style={[styles.footer, { backgroundColor: tk.surfaceRaised, borderTopColor: tk.border }]}
        >
          <AppPressable
            onPress={() => router.navigate('/(app)/(tabs)/requisition')}
            accessibilityRole="button"
            accessibilityLabel={t('fbProducts.viewRequisition')}
            style={({ pressed }) => [
              styles.footerBtn,
              { backgroundColor: tk.primary },
              pressed && styles.pressed,
            ]}
          >
            <ShoppingCart size={20} color={tk.onPrimary} />
            <Text style={[styles.footerText, { color: tk.onPrimary }]}>
              {t('fbProducts.inRequisition', { count: draftItems })} ·{' '}
              {t('fbProducts.viewRequisition')}
            </Text>
          </AppPressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.sm,
    gap: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  title: { fontSize: fontSize['2xl'], fontWeight: fontWeight.bold },
  subtitle: { fontSize: fontSize.sm },
  chips: { gap: spacing.sm },
  list: { padding: spacing.md, gap: spacing.sm, flexGrow: 1 },
  column: { gap: spacing.sm },
  spinner: { marginTop: spacing.xl },
  errorBox: { gap: spacing.md, marginTop: spacing.lg },
  message: { fontSize: fontSize.base, textAlign: 'center', marginTop: spacing.lg },
  footer: { padding: spacing.md, borderTopWidth: StyleSheet.hairlineWidth },
  footerBtn: {
    minHeight: MIN_TOUCH_SIZE + 4,
    borderRadius: radius.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  footerText: { fontSize: fontSize.base, fontWeight: fontWeight.bold },
  pressed: { opacity: 0.85 },
});
