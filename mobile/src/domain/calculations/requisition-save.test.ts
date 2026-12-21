import { draftSignature, orderLinesFromDraft, saveAction, type SaveLine } from './requisition-save';

const line = (over: Partial<SaveLine> = {}): SaveLine => ({
  key: 'ing-1',
  name: 'Chicken',
  unit: 'kg',
  qty: 5,
  pricePerUnit: 4500,
  currency: 'RWF',
  ingredientId: 'ing-1',
  catalogProductId: 'cat-1',
  ...over,
});

describe('draftSignature', () => {
  it('ignores line order and lines without a quantity', () => {
    const a = draftSignature([line(), line({ key: 'ing-2', qty: 2 }), line({ key: 'x', qty: 0 })]);
    const b = draftSignature([line({ key: 'ing-2', qty: 2 }), line()]);
    expect(a).toBe(b);
  });

  it('changes when a quantity or a note changes', () => {
    const base = draftSignature([line()]);
    expect(draftSignature([line({ qty: 6 })])).not.toBe(base);
    expect(draftSignature([line({ note: 'ripe' })])).not.toBe(base);
  });

  it('is empty for an empty draft', () => {
    expect(draftSignature([])).toBe('');
  });
});

describe('saveAction', () => {
  const saved = { orderId: 'o1', signature: 'a=1', route: 'whatsapp' as const };

  it('creates when nothing is saved yet', () => {
    expect(saveAction(null, 'a=1', 'whatsapp')).toEqual({ kind: 'create', replaceOrderId: null });
  });

  it('reuses the saved requisition when items and route are the same', () => {
    expect(saveAction(saved, 'a=1', 'whatsapp')).toEqual({ kind: 'reuse', orderId: 'o1' });
  });

  it('replaces it when the items changed', () => {
    expect(saveAction(saved, 'a=2', 'whatsapp')).toEqual({ kind: 'create', replaceOrderId: 'o1' });
  });

  it('replaces it when the route changed (shared, then ordered from Food Bundles)', () => {
    expect(saveAction(saved, 'a=1', 'pay')).toEqual({ kind: 'create', replaceOrderId: 'o1' });
  });
});

describe('orderLinesFromDraft', () => {
  it('maps catalogue, custom and unpriced lines', () => {
    const out = orderLinesFromDraft(
      [
        line(),
        line({
          key: 'c1',
          catalogProductId: null,
          ingredientId: null,
          pricePerUnit: null,
          currency: null,
          note: 'big',
        }),
        line({ key: 'z', qty: 0 }),
      ],
      'RWF',
    );
    expect(out).toHaveLength(2);
    expect(out[0]).toMatchObject({
      catalog_product_id: 'cat-1',
      unit_price: '4500',
      quantity_ordered: '5',
    });
    expect(out[1]).toMatchObject({
      catalog_product_id: 'custom:c1',
      product_name: 'Chicken (big)',
      unit_price: '0',
      unit_price_currency: 'RWF',
    });
  });
});
