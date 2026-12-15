import {
  fbAccountPrice,
  fbForeignPolicyAllowed,
  isOwnCartLine,
  mergeWants,
  planFbCartSync,
  pricedTotals,
  recordAfterSync,
} from '@/domain/calculations/fb-cart';

const typed = (id: string, name: string, price: number) => ({
  price,
  customerType: { id, name },
});

describe('fbAccountPrice', () => {
  const product = {
    unitPrice: 5000,
    bonus: 0,
    customerTypePrices: [typed('ct-rest', 'Restaurant', 4500), typed('ct-school', 'School', 4000)],
  };

  it("uses the account's customer type price", () => {
    expect(fbAccountPrice(product, { customerTypeId: 'ct-school', role: 'RESTAURANT' })).toBe(4000);
  });

  it('uses the type named like the role when the account has no type', () => {
    expect(fbAccountPrice(product, { customerTypeId: null, role: 'RESTAURANT' })).toBe(4500);
  });

  it('falls back to the unit price when no type matches', () => {
    expect(fbAccountPrice(product, { customerTypeId: 'ct-other', role: 'RESTAURANT' })).toBe(5000);
    expect(fbAccountPrice(product, { customerTypeId: null, role: 'HOTEL' })).toBe(5000);
  });

  it('applies the discount percent', () => {
    expect(
      fbAccountPrice({ unitPrice: 3000, bonus: 10 }, { customerTypeId: null, role: 'RESTAURANT' }),
    ).toBe(2700);
  });

  it('is unknown for an affiliate when the product has customer-type prices', () => {
    expect(fbAccountPrice(product, { customerTypeId: undefined, role: 'RESTAURANT' })).toBeNull();
  });

  it('is the unit price for an affiliate when the product has a single price', () => {
    expect(
      fbAccountPrice({ unitPrice: 1200 }, { customerTypeId: undefined, role: 'RESTAURANT' }),
    ).toBe(1200);
  });

  it('never returns 0', () => {
    expect(
      fbAccountPrice({ unitPrice: 0 }, { customerTypeId: null, role: 'RESTAURANT' }),
    ).toBeNull();
  });
});

describe('planFbCartSync', () => {
  const record = [{ productId: 'p-rice', cartItemId: 'ci-1', quantity: 10 }];

  it('adds what is missing on an empty cart', () => {
    const plan = planFbCartSync([{ productId: 'p-rice', quantity: 10 }], [], []);
    expect(plan.add).toEqual([{ productId: 'p-rice', quantity: 10 }]);
    expect(plan.foreign).toEqual([]);
  });

  it('updates its own line when the quantity changed', () => {
    const plan = planFbCartSync(
      [{ productId: 'p-rice', quantity: 15 }],
      [{ id: 'ci-1', productId: 'p-rice', quantity: 10 }],
      record,
    );
    expect(plan.update).toEqual([{ cartItemId: 'ci-1', productId: 'p-rice', quantity: 15 }]);
    expect(plan.add).toEqual([]);
  });

  it('never changes a line someone else added, and reports the conflict', () => {
    const cart = [
      { id: 'ci-9', productId: 'p-oil', quantity: 2 },
      { id: 'ci-8', productId: 'p-rice', quantity: 3 },
    ];
    const plan = planFbCartSync([{ productId: 'p-rice', quantity: 10 }], cart, []);
    expect(plan.add).toEqual([]);
    expect(plan.update).toEqual([]);
    expect(plan.remove).toEqual([]);
    expect(plan.conflicts).toEqual([{ productId: 'p-rice', quantity: 10 }]);
    expect(plan.foreign).toEqual(cart);
  });

  it('treats its own line as foreign once someone changed its quantity', () => {
    const cart = [{ id: 'ci-1', productId: 'p-rice', quantity: 12 }];
    const plan = planFbCartSync([{ productId: 'p-rice', quantity: 10 }], cart, record);
    expect(plan.update).toEqual([]);
    expect(plan.conflicts).toHaveLength(1);
    expect(plan.foreign).toEqual(cart);
  });

  it('removes its own line the requisition no longer has', () => {
    const cart = [{ id: 'ci-1', productId: 'p-rice', quantity: 10 }];
    const plan = planFbCartSync([], cart, record);
    expect(plan.remove).toEqual(cart);
  });

  it('merges two lines for the same product', () => {
    expect(
      mergeWants([
        { productId: 'p', quantity: 1.5 },
        { productId: 'p', quantity: 0.25 },
        { productId: 'q', quantity: 0 },
      ]),
    ).toEqual([{ productId: 'p', quantity: 1.75 }]);
  });

  it('records only its own products after a sync', () => {
    const cart = [
      { id: 'ci-1', productId: 'p-rice', quantity: 10 },
      { id: 'ci-9', productId: 'p-oil', quantity: 2 },
    ];
    expect(recordAfterSync(cart, new Set(['p-rice']))).toEqual(record);
    expect(isOwnCartLine(cart[0]!, record)).toBe(true);
    expect(isOwnCartLine(cart[1]!, record)).toBe(false);
  });
});

describe('pricedTotals', () => {
  it('leaves unpriced lines out of the total and counts them', () => {
    expect(
      pricedTotals(
        [
          { qty: 4, pricePerUnit: 4500, currency: 'RWF' },
          { qty: 2, pricePerUnit: null, currency: 'RWF' },
          { qty: 0, pricePerUnit: 100, currency: 'RWF' },
        ],
        'RWF',
      ),
    ).toEqual({ items: 2, total: 18000, unpriced: 1 });
  });

  it('has no total (not 0) when no line has a price', () => {
    expect(pricedTotals([{ qty: 3, pricePerUnit: 0, currency: 'RWF' }], 'RWF')).toEqual({
      items: 1,
      total: null,
      unpriced: 1,
    });
  });

  it('does not add a price in another currency', () => {
    expect(pricedTotals([{ qty: 1, pricePerUnit: 10, currency: 'USD' }], 'RWF').total).toBeNull();
  });
});

describe('lines the app did not add', () => {
  const cart = [
    { id: 'ci-9', productId: 'p-oil', quantity: 2 },
    { id: 'ci-8', productId: 'p-rice', quantity: 3 },
  ];
  const wants = [{ productId: 'p-rice', quantity: 10 }];

  it('replace: removes them and sets a shared product to the list', () => {
    const plan = planFbCartSync(wants, cart, [], 'replace');
    expect(plan.remove).toEqual([cart[0]]);
    expect(plan.update).toEqual([{ cartItemId: 'ci-8', productId: 'p-rice', quantity: 10 }]);
    expect(plan.foreign).toEqual([]);
  });

  it('keep: leaves them and adds the list on top', () => {
    const plan = planFbCartSync(wants, cart, [], 'keep');
    expect(plan.remove).toEqual([]);
    expect(plan.add).toEqual(wants);
    expect(plan.foreign).toEqual([]);
  });

  it('only an owner account may choose', () => {
    expect(fbForeignPolicyAllowed('restaurant', 'replace')).toBe(true);
    expect(fbForeignPolicyAllowed('restaurant', 'keep')).toBe(true);
    expect(fbForeignPolicyAllowed('affiliate', 'replace')).toBe(false);
    expect(fbForeignPolicyAllowed('affiliate', 'keep')).toBe(false);
    expect(fbForeignPolicyAllowed('affiliate', 'refuse')).toBe(true);
  });
});
