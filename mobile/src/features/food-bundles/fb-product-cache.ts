/**
 * The last Food Bundles products and categories seen, kept on the phone so "Add item" still
 * lists products offline (feedback round 3, R4). Only the fields the app shows are kept
 * (`FbProduct` has no purchase price). Prices are recomputed for the account when shown.
 */
import { z } from 'zod';
import { persistStorage } from '@/lib/persist-storage';
import { FB_INTERNAL_FIELDS, type FbProduct } from '@/api/fb-client';

const MAX_PRODUCTS = 300;

const cacheSchema = z.object({
  savedAt: z.string(),
  products: z.array(
    z.object({
      id: z.string(),
      productName: z.string(),
      unitPrice: z.number(),
      discountedPrice: z.number().nullish(),
      bonus: z.number().nullish(),
      unit: z.string(),
      images: z.array(z.string()),
      quantity: z.number().optional(),
      category: z.object({ id: z.string(), name: z.string() }).nullish(),
      customerTypePrices: z.array(
        z.object({
          price: z.number(),
          customerType: z.object({ id: z.string(), name: z.string() }),
        }),
      ),
      latestMarketPrices: z.array(
        z.object({
          marketPrice: z.number(),
          recordedDate: z.string(),
          market: z.object({ name: z.string() }).passthrough().nullish(),
        }),
      ),
    }),
  ),
  categories: z.array(z.object({ id: z.string(), name: z.string() })),
});

export type FbProductCache = z.infer<typeof cacheSchema>;

const keyFor = (accountKey: string) => `fb.products.cache.${accountKey}`;

/** Whether stored text holds a Food Bundles internal field (e.g. its purchase price). */
export function hasInternalField(raw: string): boolean {
  return FB_INTERNAL_FIELDS.some((field) => raw.includes(`"${field}"`));
}

/** Rewrite the saved products of these accounts without internal fields. Never throws. */
export async function scrubFbProductCaches(accountKeys: readonly string[]): Promise<void> {
  for (const key of accountKeys) await readFbProductCache(key);
}

/** The saved products and categories for this account ('guest' when not connected). */
export async function readFbProductCache(accountKey: string): Promise<FbProductCache | null> {
  try {
    const raw = await persistStorage.getItem(keyFor(accountKey));
    if (!raw) return null;
    const parsed = cacheSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) {
      // Unreadable: drop it rather than keep anything Food Bundles marked internal.
      if (hasInternalField(raw)) await persistStorage.removeItem(keyFor(accountKey));
      return null;
    }
    // A cache written before round 3 session 5 may hold Food Bundles' purchase price:
    // rewrite it without (the schema keeps only the fields the app shows).
    if (hasInternalField(raw)) {
      await persistStorage.setItem(keyFor(accountKey), JSON.stringify(parsed.data));
    }
    return parsed.data;
  } catch {
    return null;
  }
}

/** Merge newly seen products (newest first, by id) and keep the cache bounded. */
export function mergeFbProducts(
  saved: readonly FbProduct[],
  fresh: readonly FbProduct[],
  max: number = MAX_PRODUCTS,
): FbProduct[] {
  const freshIds = new Set(fresh.map((p) => p.id));
  return [...fresh, ...saved.filter((p) => !freshIds.has(p.id))].slice(0, max);
}

/** Add products (and optionally replace the categories) in the cache. Never throws. */
export async function saveFbProductCache(
  accountKey: string,
  update: { products?: readonly FbProduct[]; categories?: readonly { id: string; name: string }[] },
): Promise<void> {
  try {
    const current = await readFbProductCache(accountKey);
    const next: FbProductCache = {
      savedAt: new Date().toISOString(),
      products: mergeFbProducts(current?.products ?? [], update.products ?? []),
      categories: update.categories
        ? update.categories.map((c) => ({ id: c.id, name: c.name }))
        : (current?.categories ?? []),
    };
    // Parsing keeps only the shown fields: nothing else is ever written.
    await persistStorage.setItem(keyFor(accountKey), JSON.stringify(cacheSchema.parse(next)));
  } catch {
    // Not cached: the list works online only.
  }
}

/** Search and filter saved products the way Food Bundles does (name contains, category). */
export function filterFbProducts(
  products: readonly FbProduct[],
  search: string,
  categoryId: string | null,
): FbProduct[] {
  const q = search.trim().toLowerCase();
  return products.filter(
    (p) =>
      (!q || p.productName.toLowerCase().includes(q)) &&
      (!categoryId || p.category?.id === categoryId),
  );
}
