import { compareMarketPrice, parseMarketPrice } from '@/domain/calculations/market-compare';
import {
  baseName,
  freeTextNote,
  matchFbProduct,
  normalizeUnit,
  planFbOrder,
  type FbProductRef,
  type PlanLine,
} from '@/domain/calculations/fb-order-plan';

describe('compareMarketPrice', () => {
  it('marks Food Bundles cheaper', () => {
    expect(compareMarketPrice(4500, 5000)).toEqual({ cheaper: 'fb', difference: 500 });
  });

  it('marks the market cheaper', () => {
    expect(compareMarketPrice(1200, 1000.5)).toEqual({ cheaper: 'market', difference: 199.5 });
  });

  it('treats prices equal to the cent as the same', () => {
    expect(compareMarketPrice(1000, 1000.004)).toEqual({ cheaper: 'same', difference: 0 });
  });

  it.each([
    [null, 1000],
    [1000, null],
    [undefined, 1000],
    [0, 1000],
    [1000, -1],
    [Number.NaN, 1000],
  ])('has nothing to compare for %p vs %p', (fb, market) => {
    expect(compareMarketPrice(fb, market)).toBeNull();
  });
});

describe('parseMarketPrice', () => {
  it.each([
    ['1500', 1500],
    ['1,500', 1500],
    ['1 500', 1500],
    ['12,500,000', 12500000],
    ['1500,5', 1500.5],
    ['99.75', 99.75],
  ])('reads %p', (text, value) => {
    expect(parseMarketPrice(text)).toBe(value);
  });

  it('returns null for an empty field', () => {
    expect(parseMarketPrice('  ')).toBeNull();
  });

  it.each(['abc', '0', '-5'])('marks %p invalid', (text) => {
    expect(parseMarketPrice(text)).toBeNaN();
  });
});

const products: FbProductRef[] = [
  { id: 'p-rice', productName: 'Rice', unit: 'kg' },
  { id: 'p-tom', productName: 'Tomatoes', unit: 'Kg' },
  { id: 'p-oil', productName: 'Cooking Oil', unit: 'Litre' },
  { id: 'p-egg1', productName: 'Eggs', unit: 'piece' },
  { id: 'p-egg2', productName: 'eggs', unit: 'pcs' },
];

describe('matchFbProduct', () => {
  it('matches the name without the local name in brackets', () => {
    expect(baseName('Rice (Iresi)')).toBe('rice');
    expect(matchFbProduct({ name: 'Rice (Iresi)', unit: 'kg' }, products)?.id).toBe('p-rice');
  });

  it('ignores case, accents and unit spelling', () => {
    expect(normalizeUnit('Kgs')).toBe('kg');
    expect(matchFbProduct({ name: 'tomatoes', unit: 'KG' }, products)?.id).toBe('p-tom');
    expect(matchFbProduct({ name: 'Cooking oil', unit: 'L' }, products)?.id).toBe('p-oil');
  });

  it('does not match another unit', () => {
    expect(matchFbProduct({ name: 'Rice', unit: 'bag' }, products)).toBeNull();
  });

  it('does not guess between two products', () => {
    expect(matchFbProduct({ name: 'Eggs', unit: 'piece' }, products)).toBeNull();
  });

  it('does not match a partial name', () => {
    expect(matchFbProduct({ name: 'Brown rice', unit: 'kg' }, products)).toBeNull();
  });
});

describe('planFbOrder', () => {
  const lines: PlanLine[] = [
    { key: 'a', name: 'Rice (Iresi)', unit: 'kg', qty: 10 },
    { key: 'b', name: 'Lemongrass', unit: 'bunch', qty: 2, custom: true, note: 'fresh' },
    { key: 'c', name: 'Saffron', unit: 'g', qty: 5 },
    { key: 'd', name: 'Tomatoes', unit: 'kg', qty: 0 },
  ];

  it('orders matched lines, sends the rest as text and skips zero quantities', () => {
    const plan = planFbOrder(lines, () => products);
    expect(plan.cart).toEqual([{ key: 'a', productId: 'p-rice', quantity: 10 }]);
    expect(plan.freeText.map((l) => l.key)).toEqual(['b', 'c']);
  });

  it('never matches a custom line, even with the same name', () => {
    const plan = planFbOrder(
      [{ key: 'x', name: 'Rice', unit: 'kg', qty: 1, custom: true }],
      () => products,
    );
    expect(plan.cart).toEqual([]);
  });

  it('writes the note', () => {
    const plan = planFbOrder(lines, () => products);
    expect(freeTextNote('Also needed:', plan.freeText, String)).toBe(
      'Also needed:\nLemongrass – 2 bunch (fresh)\nSaffron – 5 g',
    );
    expect(freeTextNote('Also needed:', [], String)).toBe('');
  });
});
