/**
 * Requisition "Add item" (feedback round 3, R4): Food Bundles products from the API with
 * search, category filter, image, unit and the price for this account (or "price at
 * confirmation"), 20 per page, and the saved list offline. "Add a custom item" stays as the
 * secondary choice (the chef's own catalogue, stock items, or a typed item).
 */
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { Plus, X } from 'lucide-react-native';
import type { FbProduct } from '@/api/fb-client';
import { fbErrorMessageKey } from '@/api/fb-client';
import { AppButton } from '@/components/ui/AppButton';
import { AppPressable } from '@/components/ui/AppPressable';
import { ProductIcon } from '@/components/ui/ProductIcon';
import { SearchInput } from '@/components/ui/SearchInput';
import { SelectableChip } from '@/components/ui/SelectableChip';
import { formatAmount } from '@/lib/money';
import { fontSize, fontWeight, MIN_TOUCH_SIZE, radius, spacing } from '@/lib/theme';
import { useTheme } from '@/providers/ThemeProvider';
import { useFbCategories, useFbProductPrice, useFbProducts } from './useFbProducts';

/** Food Bundles prices are in Rwandan francs. */
export const FB_CURRENCY = 'RWF';

/** What the requisition gets when the chef picks a product. */
export interface FbPickedProduct {
  productId: string;
  name: string;
  unit: string;
  /** Price per unit for this account, or null ("price at confirmation"). */
  pricePerUnit: number | null;
  /** First product photo, or null. */
  imageUrl: string | null;
}

export interface FbProductSheetProps {
  visible: boolean;
  /** Products already on the requisition (shown as added). */
  takenProductIds: readonly string[];
  onAdd: (product: FbPickedProduct) => void;
  /** Open the custom item choice (the sheet closes first). */
  onCustom: (query: string) => void;
  onClose: () => void;
}

const SEARCH_DELAY_MS = 300;

export function FbProductSheet({
  visible,
  takenProductIds,
  onAdd,
  onCustom,
  onClose,
}: FbProductSheetProps) {
  const { t, i18n } = useTranslation();
  const tk = useTheme();
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const priceOf = useFbProductPrice();
  const products = useFbProducts(search, categoryId, visible);
  const categories = useFbCategories(visible);
  const taken = useMemo(() => new Set(takenProductIds), [takenProductIds]);

  useEffect(() => {
    const timer = setTimeout(() => setSearch(query), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [query]);

  const pages = products.data?.pages ?? [];
  const items = pages.flatMap((p) => p.products);
  const offline = pages[0]?.offline ?? false;

  const close = () => {
    setQuery('');
    setSearch('');
    setCategoryId(null);
    onClose();
  };

  const custom = () => {
    const typed = query.trim();
    close();
    onCustom(typed);
  };

  const renderItem = ({ item }: { item: FbProduct }) => {
    const price = priceOf(item);
    const added = taken.has(item.id);
    const priceText =
      price !== null
        ? `${formatAmount(price, FB_CURRENCY, i18n.language)} ${FB_CURRENCY}/${item.unit}`
        : t('req.priceAtConfirmation');
    return (
      <AppPressable
        onPress={() => {
          if (added) return;
          onAdd({
            productId: item.id,
            name: item.productName,
            unit: item.unit,
            pricePerUnit: price,
            imageUrl: item.images[0] ?? null,
          });
          close();
        }}
        disabled={added}
        accessibilityRole="button"
        accessibilityState={{ disabled: added }}
        accessibilityLabel={
          added
            ? t('dish.alreadyAdded', { name: item.productName })
            : t('fbProducts.addNamed', { name: item.productName, price: priceText })
        }
        style={({ pressed }) => [
          styles.row,
          { borderBottomColor: tk.border },
          pressed && styles.pressed,
          added && styles.taken,
        ]}
      >
        <ProductIcon
          imageUrl={item.images[0] ?? null}
          category={item.category?.name ?? null}
          productName={item.productName}
          size="md"
        />
        <View style={styles.rowText}>
          <Text style={[styles.rowName, { color: tk.text }]} numberOfLines={2}>
            {item.productName}
          </Text>
          <Text style={[styles.rowSub, { color: tk.textMuted }]} numberOfLines={1}>
            {priceText}
          </Text>
        </View>
        <Text style={[styles.rowAction, { color: added ? tk.textMuted : tk.link }]}>
          {added ? t('dish.added') : t('dish.add')}
        </Text>
      </AppPressable>
    );
  };

  const empty = products.isPending ? (
    <ActivityIndicator style={styles.spinner} color={tk.primary} />
  ) : products.isError ? (
    <View style={styles.message}>
      <Text style={[styles.messageText, { color: tk.danger }]} accessibilityRole="alert">
        {t(fbErrorMessageKey(products.error))}
      </Text>
      <AppButton
        label={t('common.retry')}
        variant="secondary"
        onPress={() => void products.refetch()}
      />
    </View>
  ) : (
    <Text style={[styles.messageText, styles.message, { color: tk.textMuted }]}>
      {offline ? t('fbProducts.noneSaved') : t('fbProducts.none')}
    </Text>
  );

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={close}
    >
      <View style={[styles.root, { backgroundColor: tk.surface }]}>
        <View
          style={[
            styles.header,
            { backgroundColor: tk.surfaceRaised, borderBottomColor: tk.border },
          ]}
        >
          <Text style={[styles.title, { color: tk.text }]} accessibilityRole="header">
            {t('req.addItem')}
          </Text>
          <AppPressable
            onPress={close}
            accessibilityRole="button"
            accessibilityLabel={t('common.close')}
            style={styles.close}
          >
            <X size={22} color={tk.text} />
          </AppPressable>
        </View>
        <View style={styles.search}>
          <SearchInput value={query} onChangeText={setQuery} placeholder={t('fbProducts.search')} />
        </View>
        {(categories.data ?? []).length > 0 ? (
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
                onPress={() => setCategoryId(categoryId === c.id ? null : c.id)}
              />
            ))}
          </ScrollView>
        ) : null}
        {offline ? (
          <Text
            style={[styles.offline, { color: tk.textMuted, backgroundColor: tk.surfaceSunken }]}
          >
            {t('fbProducts.offline')}
          </Text>
        ) : null}
        <FlatList
          data={items}
          keyExtractor={(p) => p.id}
          renderItem={renderItem}
          keyboardShouldPersistTaps="handled"
          onEndReachedThreshold={0.5}
          onEndReached={() => {
            if (products.hasNextPage && !products.isFetchingNextPage) {
              void products.fetchNextPage();
            }
          }}
          ListEmptyComponent={empty}
          ListFooterComponent={
            <View style={styles.footer}>
              {products.isFetchingNextPage ? <ActivityIndicator color={tk.primary} /> : null}
              <AppPressable
                onPress={custom}
                accessibilityRole="button"
                accessibilityLabel={
                  query.trim()
                    ? t('fbProducts.customNamed', { name: query.trim() })
                    : t('fbProducts.custom')
                }
                style={({ pressed }) => [
                  styles.footerRow,
                  { borderColor: tk.border },
                  pressed && styles.pressed,
                ]}
              >
                <Plus size={18} color={tk.textMuted} />
                <Text style={[styles.footerText, { color: tk.textMuted }]}>
                  {query.trim()
                    ? t('fbProducts.customNamed', { name: query.trim() })
                    : t('fbProducts.custom')}
                </Text>
              </AppPressable>
            </View>
          }
        />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  title: { fontSize: fontSize.xl, fontWeight: fontWeight.bold },
  close: {
    width: MIN_TOUCH_SIZE,
    height: MIN_TOUCH_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  search: { padding: spacing.md, paddingBottom: spacing.sm },
  chips: { gap: spacing.sm, paddingHorizontal: spacing.md, paddingBottom: spacing.sm },
  offline: { fontSize: fontSize.sm, paddingHorizontal: spacing.md, paddingVertical: spacing.xs },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 68,
    paddingHorizontal: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowText: { flex: 1, minWidth: 0 },
  rowName: { fontSize: fontSize.base, fontWeight: fontWeight.semibold },
  rowSub: { fontSize: fontSize.sm },
  rowAction: { fontSize: fontSize.base, fontWeight: fontWeight.bold },
  pressed: { opacity: 0.7 },
  taken: { opacity: 0.5 },
  spinner: { padding: spacing.lg },
  message: { padding: spacing.md, gap: spacing.sm },
  messageText: { fontSize: fontSize.base },
  footer: { padding: spacing.md, gap: spacing.sm },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: MIN_TOUCH_SIZE + 8,
    paddingHorizontal: spacing.md,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: radius.lg,
  },
  footerText: { fontSize: fontSize.base, fontWeight: fontWeight.semibold },
});
