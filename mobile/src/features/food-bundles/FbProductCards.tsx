/**
 * Food Bundles products as picture cards (UI feedback, 28 Dec): suggestions on the requisition
 * and the Products tab. A tap on "Add" puts the product in tomorrow's requisition (one more unit
 * when it is already there).
 */
import { useMemo } from 'react';
import { ActivityIndicator, FlatList, Image, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Check, Minus, Plus } from 'lucide-react-native';
import type { FbProduct } from '@/api/fb-client';
import { AppPressable } from '@/components/ui/AppPressable';
import { ProductIcon } from '@/components/ui/ProductIcon';
import { formatAmount } from '@/lib/money';
import { fontSize, fontWeight, MIN_TOUCH_SIZE, radius, spacing } from '@/lib/theme';
import { useTheme } from '@/providers/ThemeProvider';
import {
  addFbProductToDraft,
  fbProductLine,
  useRequisitionDraft,
} from '@/features/purchasing/requisition-draft';
import { FB_CURRENCY } from './FbProductSheet';
import { useFbProductPrice, useFbProducts } from './useFbProducts';

/** The draft line for a product, with this account's price. */
function lineFor(product: FbProduct, price: number | null) {
  return fbProductLine({
    productId: product.id,
    name: product.productName,
    unit: product.unit,
    pricePerUnit: price,
    imageUrl: product.images[0] ?? null,
    currency: FB_CURRENCY,
  });
}

/** Quantity of each Food Bundles product in the requisition draft, by product id. */
export function useDraftProductQty(): Map<string, number> {
  const lines = useRequisitionDraft((s) => s.lines);
  return useMemo(() => {
    const out = new Map<string, number>();
    for (const l of lines) if (l.fbProductId && l.qty > 0) out.set(l.fbProductId, l.qty);
    return out;
  }, [lines]);
}

interface CardProps {
  product: FbProduct;
  price: number | null;
  qty: number;
  /** "grid" fills its column; "strip" has a fixed width for a horizontal list. */
  layout: 'grid' | 'strip';
}

/** One product: photo, name, price and Add (or − qty + once it is in the requisition). */
export function FbProductCard({ product, price, qty, layout }: CardProps) {
  const { t, i18n } = useTranslation();
  const tk = useTheme();
  const image = product.images[0] ?? null;
  const priceText =
    price !== null
      ? `${formatAmount(price, FB_CURRENCY, i18n.language)} ${FB_CURRENCY}/${product.unit}`
      : t('req.priceAtConfirmation');
  const line = lineFor(product, price);
  const add = () => addFbProductToDraft(line);
  const less = () => {
    const state = useRequisitionDraft.getState();
    if (qty <= 1) state.remove(line.key);
    else state.setQty(line.key, qty - 1);
  };

  return (
    <View
      style={[
        styles.card,
        layout === 'strip' ? styles.stripCard : styles.gridCard,
        { backgroundColor: tk.surfaceRaised, borderColor: qty > 0 ? tk.primary : tk.border },
      ]}
    >
      <View style={[styles.photo, { backgroundColor: tk.surface }]}>
        {image ? (
          <Image
            source={{ uri: image }}
            style={styles.photoImage}
            resizeMode="cover"
            accessibilityIgnoresInvertColors
          />
        ) : (
          <ProductIcon
            category={product.category?.name ?? null}
            productName={product.productName}
            size="lg"
          />
        )}
      </View>
      <Text style={[styles.name, { color: tk.text }]} numberOfLines={2}>
        {product.productName}
      </Text>
      <Text style={[styles.price, { color: tk.textMuted }]} numberOfLines={1}>
        {priceText}
      </Text>
      {qty > 0 ? (
        <View style={styles.stepper}>
          <AppPressable
            onPress={less}
            accessibilityRole="button"
            accessibilityLabel={t('fbProducts.less', { name: product.productName })}
            style={[styles.stepBtn, { backgroundColor: tk.surface }]}
          >
            <Minus size={18} color={tk.text} />
          </AppPressable>
          <Text
            style={[styles.qty, { color: tk.text }]}
            accessibilityLabel={t('fbProducts.qtyLabel', {
              name: product.productName,
              qty,
              unit: product.unit,
            })}
          >
            {qty} {product.unit}
          </Text>
          <AppPressable
            onPress={add}
            accessibilityRole="button"
            accessibilityLabel={t('fbProducts.more', { name: product.productName })}
            style={[styles.stepBtn, { backgroundColor: tk.surface }]}
          >
            <Plus size={18} color={tk.text} />
          </AppPressable>
        </View>
      ) : (
        <AppPressable
          onPress={add}
          accessibilityRole="button"
          accessibilityLabel={t('fbProducts.addNamed', {
            name: product.productName,
            price: priceText,
          })}
          style={({ pressed }) => [
            styles.addBtn,
            { backgroundColor: tk.primary },
            pressed && styles.pressed,
          ]}
        >
          <Plus size={16} color={tk.onPrimary} />
          <Text style={[styles.addText, { color: tk.onPrimary }]}>{t('dish.add')}</Text>
        </AppPressable>
      )}
    </View>
  );
}

/**
 * "Food Bundles products" suggestions on the requisition: a horizontal row of picture cards.
 * Hidden when there is nothing to show (offline without saved products, or an error).
 */
export function FbProductStrip({ onSeeAll }: { onSeeAll?: () => void }) {
  const { t } = useTranslation();
  const tk = useTheme();
  const products = useFbProducts('', null, true);
  const priceOf = useFbProductPrice();
  const qtyById = useDraftProductQty();
  const items = (products.data?.pages[0]?.products ?? []).slice(0, 12);

  if (products.isPending) {
    return <ActivityIndicator style={styles.spinner} color={tk.primary} />;
  }
  if (items.length === 0) return null;

  return (
    <View style={styles.strip}>
      <View style={styles.stripHeader}>
        <Text style={[styles.stripTitle, { color: tk.textMuted }]} accessibilityRole="header">
          {t('fbProducts.suggestTitle')}
        </Text>
        {onSeeAll ? (
          <AppPressable
            onPress={onSeeAll}
            accessibilityRole="button"
            accessibilityLabel={t('fbProducts.seeAll')}
            style={styles.seeAll}
          >
            <Text style={[styles.seeAllText, { color: tk.link }]}>{t('fbProducts.seeAll')}</Text>
          </AppPressable>
        ) : null}
      </View>
      <FlatList
        horizontal
        data={items}
        keyExtractor={(p) => p.id}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.stripList}
        renderItem={({ item }) => (
          <FbProductCard
            product={item}
            price={priceOf(item)}
            qty={qtyById.get(item.id) ?? 0}
            layout="strip"
          />
        )}
      />
    </View>
  );
}

/** A check mark and "In the requisition" count, for headers. */
export function DraftCountBadge({ count }: { count: number }) {
  const { t } = useTranslation();
  const tk = useTheme();
  if (count === 0) return null;
  return (
    <View style={[styles.badge, { backgroundColor: tk.primaryTint }]}>
      <Check size={14} color={tk.onPrimaryTint} />
      <Text style={[styles.badgeText, { color: tk.onPrimaryTint }]}>
        {t('fbProducts.inRequisition', { count })}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1.5, borderRadius: radius.lg, padding: spacing.sm, gap: spacing.xs },
  gridCard: { flex: 1 },
  stripCard: { width: 150 },
  photo: {
    height: 96,
    borderRadius: radius.md,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoImage: { width: '100%', height: '100%' },
  name: { fontSize: fontSize.base, fontWeight: fontWeight.semibold, minHeight: 40 },
  price: { fontSize: fontSize.sm },
  addBtn: {
    minHeight: MIN_TOUCH_SIZE,
    borderRadius: radius.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    marginTop: spacing.xs,
  },
  addText: { fontSize: fontSize.base, fontWeight: fontWeight.bold },
  pressed: { opacity: 0.85 },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.xs,
  },
  stepBtn: {
    width: MIN_TOUCH_SIZE,
    height: MIN_TOUCH_SIZE,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qty: { fontSize: fontSize.base, fontWeight: fontWeight.bold },
  spinner: { marginVertical: spacing.md },
  strip: { gap: spacing.sm },
  stripHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  stripTitle: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.bold,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
  },
  seeAll: { minHeight: MIN_TOUCH_SIZE, justifyContent: 'center', paddingHorizontal: spacing.sm },
  seeAllText: { fontSize: fontSize.base, fontWeight: fontWeight.semibold },
  stripList: { gap: spacing.sm },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: radius.full,
    alignSelf: 'flex-start',
  },
  badgeText: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold },
});
