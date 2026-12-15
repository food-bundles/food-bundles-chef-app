/**
 * Food Bundles products for "Add item" (feedback round 3, R4): search, category, paging
 * (20 per page), and the saved list when the phone is offline. Products are public on Food
 * Bundles; with a connection the account only sees its customer type's categories.
 */
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { FbError, fbListCategories, fbListProducts, type FbProduct } from '@/api/fb-client';
import { fbAccountPrice, type FbPriceAccount } from '@/domain/calculations/fb-cart';
import { useFbSessionStore } from './fb-session';
import { filterFbProducts, readFbProductCache, saveFbProductCache } from './fb-product-cache';

const PAGE_SIZE = 20;

export interface FbProductPage {
  products: FbProduct[];
  page: number;
  totalPages: number;
  /** True when Food Bundles could not be reached and these are the saved products. */
  offline: boolean;
}

/** The account used for prices: unknown customer type when not connected or an affiliate. */
export function useFbPriceAccount(): FbPriceAccount {
  const link = useFbSessionStore((s) => s.link);
  return {
    customerTypeId: link ? link.customerTypeId : undefined,
    role: link?.role ?? 'RESTAURANT',
  };
}

/** The price per unit for this account, or null ("price at confirmation"). */
export function useFbProductPrice(): (product: FbProduct) => number | null {
  const account = useFbPriceAccount();
  return (product) => fbAccountPrice(product, account);
}

export function useFbProducts(search: string, categoryId: string | null, enabled: boolean) {
  const link = useFbSessionStore((s) => s.link);
  const handleError = useFbSessionStore((s) => s.handleError);
  const accountKey = link?.accountId ?? 'guest';
  const token = link?.token ?? null;
  const q = search.trim();

  return useInfiniteQuery({
    queryKey: ['fb-products', accountKey, q, categoryId],
    enabled,
    initialPageParam: 1,
    staleTime: 5 * 60_000,
    queryFn: async ({ pageParam }): Promise<FbProductPage> => {
      try {
        const res = await fbListProducts(token, {
          search: q || undefined,
          categoryId: categoryId ?? undefined,
          page: pageParam,
          limit: PAGE_SIZE,
        });
        void saveFbProductCache(accountKey, { products: res.products });
        return { ...res, offline: false };
      } catch (error) {
        if (error instanceof FbError && error.kind === 'network' && pageParam === 1) {
          const cached = await readFbProductCache(accountKey);
          return {
            products: filterFbProducts(cached?.products ?? [], q, categoryId),
            page: 1,
            totalPages: 1,
            offline: true,
          };
        }
        await handleError(error);
        throw error;
      }
    },
    getNextPageParam: (last) => (last.page < last.totalPages ? last.page + 1 : undefined),
  });
}

/** Categories this account can see (needs a connection; the saved list offline). */
export function useFbCategories(enabled: boolean) {
  const link = useFbSessionStore((s) => s.link);
  const handleError = useFbSessionStore((s) => s.handleError);
  const accountKey = link?.accountId ?? 'guest';
  return useQuery({
    queryKey: ['fb-categories', accountKey],
    enabled: enabled && Boolean(link),
    staleTime: 30 * 60_000,
    queryFn: async () => {
      if (!link) return [];
      try {
        const categories = await fbListCategories(link.token);
        void saveFbProductCache(accountKey, { categories });
        return categories;
      } catch (error) {
        if (error instanceof FbError && error.kind === 'network') {
          return (await readFbProductCache(accountKey))?.categories ?? [];
        }
        await handleError(error);
        throw error;
      }
    },
  });
}
