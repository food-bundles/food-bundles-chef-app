import { importPlan, rowError, rowFlags, rowPrice, type ReviewRow } from '@/features/menu/scan-review';

const row = (patch: Partial<ReviewRow> = {}): ReviewRow => ({
  key: 'k1',
  name: 'Chips',
  price: '',
  category: null,
  description: null,
  selected: true,
  nameConfidence: 0.9,
  priceConfidence: 0.9,
  sourceText: null,
  duplicateOf: null,
  requestId: 'r1',
  ...patch,
});

const dup = (price: string | null) => ({ id: 'd1', menuId: 'm1', name: 'Chips', price });

describe('scan review: selling price is optional', () => {
  it('imports a row without a price', () => {
    const r = row({ price: '' });
    expect(rowError(r)).toBeNull();
    expect(importPlan([r]).creates).toEqual([r]);
  });

  it('still requires a name', () => {
    expect(rowError(row({ name: 'x' }))).toBe('menu.scan.nameRequired');
  });

  it('never plans an update for a duplicate with no readable price', () => {
    const r = row({ price: '', duplicateOf: dup('1500') });
    expect(importPlan([r]).updates).toEqual([]);
  });

  it('updates a duplicate whose scanned price differs', () => {
    const r = row({ price: '2000', duplicateOf: dup('1500') });
    expect(importPlan([r]).updates).toEqual([r]);
  });

  it('gives a price to an item that had none', () => {
    const r = row({ price: '2000', duplicateOf: dup(null) });
    expect(importPlan([r]).updates).toEqual([r]);
  });
});

describe('scan review with selling prices switched off', () => {
  it('raises no price flags and a plain duplicate flag', () => {
    const r = row({ price: '', priceConfidence: 0, duplicateOf: dup('1500') });
    expect(rowFlags(r, [], 'RWF', false)).toEqual(['duplicate']);
  });

  it('still flags a name read with low confidence', () => {
    expect(rowFlags(row({ nameConfidence: 0.2 }), [], 'RWF', false)).toEqual(['check_name']);
  });

  it('ignores the scanned price', () => {
    expect(rowPrice(row({ price: '2000' }), false)).toBeNull();
    expect(rowPrice(row({ price: '2000' }), true)).toBe(2000);
  });

  it('creates new items and never updates duplicates', () => {
    const fresh = row({ key: 'a', price: '2000' });
    const existing = row({ key: 'b', price: '2000', duplicateOf: dup('1500') });
    expect(importPlan([fresh, existing], false)).toEqual({ creates: [fresh], updates: [] });
  });
});
