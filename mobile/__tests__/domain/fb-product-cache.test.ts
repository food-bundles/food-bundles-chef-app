import type { FbProduct } from '@/api/fb-client';
import {
  filterFbProducts,
  hasInternalField,
  mergeFbProducts,
  readFbProductCache,
  saveFbProductCache,
} from '@/features/food-bundles/fb-product-cache';

jest.mock('expo-sqlite/kv-store', () => ({
  __esModule: true,
  default: { getItem: jest.fn(), setItem: jest.fn(), removeItem: jest.fn() },
}));

const product = (id: string, productName: string, categoryId?: string): FbProduct => ({
  id,
  productName,
  unitPrice: 1000,
  unit: 'kg',
  images: [],
  customerTypePrices: [],
  latestMarketPrices: [],
  category: categoryId ? { id: categoryId, name: categoryId } : null,
});

describe('offline product cache', () => {
  it('keeps the newest copy of each product, newest first, bounded', () => {
    const saved = [product('a', 'Old rice'), product('b', 'Beans')];
    const merged = mergeFbProducts(saved, [product('a', 'Rice'), product('c', 'Oil')], 3);
    expect(merged.map((p) => `${p.id}:${p.productName}`)).toEqual(['a:Rice', 'c:Oil', 'b:Beans']);
    expect(mergeFbProducts(saved, [product('c', 'Oil')], 2)).toHaveLength(2);
  });

  it('searches by name and filters by category like Food Bundles', () => {
    const list = [
      product('a', 'Rice', 'grains'),
      product('b', 'Red beans', 'grains'),
      product('c', 'Rice flour', 'flour'),
    ];
    expect(filterFbProducts(list, ' rice ', null).map((p) => p.id)).toEqual(['a', 'c']);
    expect(filterFbProducts(list, '', 'grains').map((p) => p.id)).toEqual(['a', 'b']);
    expect(filterFbProducts(list, 'rice', 'flour').map((p) => p.id)).toEqual(['c']);
  });
});

describe('Food Bundles purchase price', () => {
  const kv = jest.requireMock<{
    default: { getItem: jest.Mock; setItem: jest.Mock; removeItem: jest.Mock };
  }>('expo-sqlite/kv-store').default;

  beforeEach(() => {
    kv.getItem.mockReset();
    kv.setItem.mockReset();
    kv.removeItem.mockReset();
  });

  it('rewrites a cache that still holds a purchase price', async () => {
    const old = {
      savedAt: '2026-12-15T10:00:00Z',
      products: [{ ...product('a', 'Rice'), purchasePrice: 700 }],
      categories: [],
    };
    kv.getItem.mockResolvedValue(JSON.stringify(old));
    const cache = await readFbProductCache('acc-1');
    expect(cache?.products[0]).not.toHaveProperty('purchasePrice');
    const written = String(kv.setItem.mock.calls[0]![1]);
    expect(written).not.toContain('purchasePrice');
    expect(hasInternalField(written)).toBe(false);
  });

  it('never writes a purchase price when saving products', async () => {
    kv.getItem.mockResolvedValue(null);
    const leaked = { ...product('a', 'Rice'), purchasePrice: 700 } as FbProduct;
    await saveFbProductCache('acc-1', { products: [leaked] });
    expect(String(kv.setItem.mock.calls[0]![1])).not.toContain('purchasePrice');
  });
});
