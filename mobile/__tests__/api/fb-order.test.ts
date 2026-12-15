import * as client from '@/api/fb-client';
import type * as FbClient from '@/api/fb-client';
import * as record from '@/features/food-bundles/fb-cart-record';
import {
  checkoutFbOrder,
  FbOrderError,
  placeFbOrder,
  prepareFbOrder,
  type FbOrderInput,
} from '@/features/food-bundles/fb-order';

jest.mock('@/api/fb-client', () => ({
  FbError: jest.requireActual<typeof FbClient>('@/api/fb-client').FbError,
  fbGetCart: jest.fn(),
  fbPaymentMethods: jest.fn(),
  fbListProducts: jest.fn(),
  fbAddToCart: jest.fn(),
  fbUpdateCartItem: jest.fn(),
  fbCheckout: jest.fn(),
  fbRemoveCartItem: jest.fn(),
}));

jest.mock('@/features/food-bundles/fb-cart-record', () => ({
  readFbCartRecord: jest.fn(),
  writeFbCartRecord: jest.fn(),
}));

const api = jest.mocked(client);
const rec = jest.mocked(record);

const product = (id: string, productName: string, unit: string) => ({
  id,
  productName,
  unit,
  unitPrice: 1000,
  images: [],
  customerTypePrices: [],
  latestMarketPrices: [],
});

const cartItem = (id: string, productId: string, quantity = 1) => ({
  id,
  productId,
  quantity,
  unitPrice: 1000,
  subtotal: 1000 * quantity,
  product: { productName: 'x', unit: 'kg', images: [] },
});

const cart = (items: ReturnType<typeof cartItem>[]) => ({
  id: 'cart-1',
  totalAmount: items.reduce((s, i) => s + i.subtotal, 0),
  cartItems: items,
});

const input: FbOrderInput = {
  token: 'tok',
  accountId: 'acc-1',
  accountKind: 'affiliate',
  lines: [
    { key: 'a', name: 'Rice (Iresi)', unit: 'kg', qty: 10 },
    { key: 'b', name: 'Lemongrass', unit: 'bunch', qty: 2, custom: true },
    { key: 'c', name: 'Tomatoes', unit: 'kg', qty: 4, fbProductId: 'p-tom' },
  ],
  payment: 'MOBILE_MONEY',
  billingPhone: '+250788000000',
  freeTextHeader: 'Also needed:',
  note: 'From the Chef App',
  deliveryDate: '2026-12-15',
  formatQty: String,
};

beforeEach(() => {
  jest.resetAllMocks();
  api.fbPaymentMethods.mockResolvedValue([
    { id: 'pm-momo', name: 'MOBILE_MONEY', description: null },
    { id: 'pm-cash', name: 'CASH', description: null },
  ]);
  api.fbListProducts.mockResolvedValue({
    products: [product('p-rice', 'Rice', 'kg')],
    totalPages: 1,
    page: 1,
  });
  api.fbAddToCart.mockResolvedValue(undefined);
  api.fbUpdateCartItem.mockResolvedValue(undefined);
  api.fbRemoveCartItem.mockResolvedValue(undefined);
  rec.readFbCartRecord.mockResolvedValue([]);
  rec.writeFbCartRecord.mockResolvedValue(undefined);
});

it('never changes or orders a cart that has someone else’s items', async () => {
  api.fbGetCart.mockResolvedValue(cart([cartItem('ci-9', 'p-oil', 2)]));
  const error = await placeFbOrder(input).catch((e: unknown) => e);
  expect(error).toBeInstanceOf(FbOrderError);
  expect(error).toMatchObject({ reason: 'cart_busy', foreignLines: 1 });
  expect(api.fbAddToCart).not.toHaveBeenCalled();
  expect(api.fbUpdateCartItem).not.toHaveBeenCalled();
  expect(api.fbRemoveCartItem).not.toHaveBeenCalled();
  expect(api.fbCheckout).not.toHaveBeenCalled();
});

it('adds picked products by id, matches the rest by name and notes the custom items', async () => {
  const filled = cart([cartItem('ci-1', 'p-rice', 10), cartItem('ci-2', 'p-tom', 4)]);
  api.fbGetCart.mockResolvedValueOnce(null).mockResolvedValueOnce(filled);
  api.fbCheckout.mockResolvedValue({ order: null, redirectUrl: null, paymentState: null });

  const outcome = await placeFbOrder(input);

  expect(api.fbListProducts).toHaveBeenCalledTimes(1); // only the line without a product id
  expect(api.fbAddToCart.mock.calls).toEqual([
    ['tok', 'p-tom', 4],
    ['tok', 'p-rice', 10],
  ]);
  const body = api.fbCheckout.mock.calls[0]![1];
  expect(body).toMatchObject({ cartId: 'cart-1', paymentMethodId: 'pm-momo' });
  expect(body.notes).toContain('Lemongrass – 2 bunch');
  expect(outcome.freeText.map((l) => l.key)).toEqual(['b']);
  expect(outcome.cart?.totalAmount).toBe(14000);
  expect(rec.writeFbCartRecord).toHaveBeenNthCalledWith(1, 'acc-1', [
    { productId: 'p-rice', cartItemId: 'ci-1', quantity: 10 },
    { productId: 'p-tom', cartItemId: 'ci-2', quantity: 4 },
  ]);
  expect(rec.writeFbCartRecord).toHaveBeenLastCalledWith('acc-1', []);
});

it('updates its own lines on a retry instead of adding them again', async () => {
  rec.readFbCartRecord.mockResolvedValue([
    { productId: 'p-rice', cartItemId: 'ci-1', quantity: 5 },
    { productId: 'p-tom', cartItemId: 'ci-2', quantity: 4 },
  ]);
  api.fbGetCart
    .mockResolvedValueOnce(cart([cartItem('ci-1', 'p-rice', 5), cartItem('ci-2', 'p-tom', 4)]))
    .mockResolvedValueOnce(cart([cartItem('ci-1', 'p-rice', 10), cartItem('ci-2', 'p-tom', 4)]));
  api.fbCheckout.mockResolvedValue({ order: null, redirectUrl: null, paymentState: null });

  await placeFbOrder(input);

  expect(api.fbAddToCart).not.toHaveBeenCalled();
  expect(api.fbUpdateCartItem).toHaveBeenCalledWith('tok', 'ci-1', 10);
});

it('stops when nothing is in the Food Bundles catalogue', async () => {
  api.fbListProducts.mockResolvedValue({ products: [], totalPages: 1, page: 1 });
  const error = await placeFbOrder({ ...input, lines: [input.lines[0]!, input.lines[1]!] }).catch(
    (e: unknown) => e,
  );
  expect(error).toMatchObject({ reason: 'nothing_matched' });
  expect(api.fbGetCart).not.toHaveBeenCalled();
});

it('stops when the payment method is not offered', async () => {
  api.fbPaymentMethods.mockResolvedValue([{ id: 'pm-cash', name: 'CASH', description: null }]);
  const error = await placeFbOrder(input).catch((e: unknown) => e);
  expect(error).toMatchObject({ reason: 'no_payment_method' });
});

it('keeps its own lines in the cart and on the record when checkout fails', async () => {
  const filled = cart([cartItem('ci-1', 'p-rice', 10), cartItem('ci-2', 'p-tom', 4)]);
  api.fbGetCart.mockResolvedValueOnce(null).mockResolvedValueOnce(filled);
  api.fbCheckout.mockRejectedValue(new client.FbError('server', { status: 500 }));

  await expect(placeFbOrder(input)).rejects.toMatchObject({ kind: 'server' });
  expect(api.fbRemoveCartItem).not.toHaveBeenCalled();
  expect(rec.writeFbCartRecord).toHaveBeenCalledTimes(1);
  expect(rec.writeFbCartRecord.mock.calls[0]![1]).toHaveLength(2);
});

describe('owner account (the cart is the chef’s)', () => {
  const owner: FbOrderInput = { ...input, accountKind: 'restaurant' };
  const stray = cart([cartItem('ci-9', 'p-oil', 2), cartItem('ci-8', 'p-rice', 3)]);

  it('shows the lines it did not add and changes nothing until the chef chooses', async () => {
    api.fbGetCart.mockResolvedValue(stray);
    const error = await placeFbOrder(owner).catch((e: unknown) => e);
    expect(error).toMatchObject({ reason: 'cart_has_lines', foreignLines: 2 });
    expect((error as FbOrderError).lines).toEqual([
      { name: 'x', quantity: 2, unit: 'kg' },
      { name: 'x', quantity: 3, unit: 'kg' },
    ]);
    expect(api.fbAddToCart).not.toHaveBeenCalled();
    expect(api.fbRemoveCartItem).not.toHaveBeenCalled();
    expect(api.fbCheckout).not.toHaveBeenCalled();
  });

  it('"Use my list instead" clears the other lines and sets shared products to the list', async () => {
    api.fbGetCart
      .mockResolvedValueOnce(stray)
      .mockResolvedValueOnce(cart([cartItem('ci-8', 'p-rice', 10), cartItem('ci-2', 'p-tom', 4)]));
    api.fbCheckout.mockResolvedValue({ order: null, redirectUrl: null, paymentState: null });
    await placeFbOrder({ ...owner, foreignPolicy: 'replace' });
    expect(api.fbRemoveCartItem).toHaveBeenCalledWith('tok', 'ci-9');
    expect(api.fbUpdateCartItem).toHaveBeenCalledWith('tok', 'ci-8', 10);
    expect(api.fbAddToCart.mock.calls).toEqual([['tok', 'p-tom', 4]]);
    expect(api.fbCheckout).toHaveBeenCalled();
  });

  it('"Keep these lines too" leaves them and adds the list', async () => {
    api.fbGetCart
      .mockResolvedValueOnce(stray)
      .mockResolvedValueOnce(
        cart([
          cartItem('ci-9', 'p-oil', 2),
          cartItem('ci-8', 'p-rice', 13),
          cartItem('ci-2', 'p-tom', 4),
        ]),
      );
    api.fbCheckout.mockResolvedValue({ order: null, redirectUrl: null, paymentState: null });
    await placeFbOrder({ ...owner, foreignPolicy: 'keep' });
    expect(api.fbRemoveCartItem).not.toHaveBeenCalled();
    expect(api.fbUpdateCartItem).not.toHaveBeenCalled();
    expect(api.fbAddToCart.mock.calls).toEqual([
      ['tok', 'p-tom', 4],
      ['tok', 'p-rice', 10],
    ]);
  });

  it('an affiliate can never clear or keep the restaurant’s lines', async () => {
    api.fbGetCart.mockResolvedValue(stray);
    for (const policy of ['replace', 'keep'] as const) {
      const error = await placeFbOrder({ ...input, foreignPolicy: policy }).catch(
        (e: unknown) => e,
      );
      expect(error).toMatchObject({ reason: 'cart_busy' });
    }
    expect(api.fbRemoveCartItem).not.toHaveBeenCalled();
    expect(api.fbAddToCart).not.toHaveBeenCalled();
  });
});

describe('R5: prepare (nothing charged), then checkout after the confirmation', () => {
  it('prepare brings the cart to the list and never checks out', async () => {
    const filled = cart([cartItem('ci-1', 'p-rice', 10), cartItem('ci-2', 'p-tom', 4)]);
    api.fbGetCart.mockResolvedValueOnce(null).mockResolvedValueOnce(filled);
    const prepared = await prepareFbOrder(input);
    expect(prepared.cart.totalAmount).toBe(14000);
    expect(prepared.freeText.map((l) => l.name)).toEqual(['Lemongrass']);
    expect(prepared.notes).toContain('From the Chef App');
    expect(api.fbCheckout).not.toHaveBeenCalled();
  });

  it('checkout sends the billing, address, date and notes, then clears the record', async () => {
    const filled = cart([cartItem('ci-1', 'p-rice', 10)]);
    api.fbCheckout.mockResolvedValue({
      order: null,
      redirectUrl: 'https://pay',
      paymentState: 'pending',
    });
    const result = await checkoutFbOrder(
      'tok',
      'acc-1',
      { cart: filled, freeText: [], notes: 'From the Chef App' },
      { id: 'pm-card', name: 'CARD', description: null },
      {
        billingName: ' Chef Aline ',
        billingEmail: '',
        billingPhone: '078 812-3456',
        billingAddress: 'KG 11 Ave, Kigali',
        deliveryDate: '2026-12-16',
        chefNote: 'Call on arrival',
      },
    );
    expect(result.redirectUrl).toBe('https://pay');
    expect(api.fbCheckout).toHaveBeenCalledWith('tok', {
      cartId: 'cart-1',
      paymentMethodId: 'pm-card',
      paymentMethod: 'CARD',
      billingName: 'Chef Aline',
      billingEmail: undefined,
      billingPhone: '0788123456',
      billingAddress: 'KG 11 Ave, Kigali',
      notes: 'Call on arrival\n\nFrom the Chef App',
      deliveryDate: '2026-12-16',
    });
    expect(rec.writeFbCartRecord).toHaveBeenCalledWith('acc-1', []);
  });

  it('keeps the record when checkout fails, so a retry does not add the lines twice', async () => {
    api.fbCheckout.mockRejectedValue(new client.FbError('server'));
    await expect(
      checkoutFbOrder(
        'tok',
        'acc-1',
        { cart: cart([cartItem('ci-1', 'p-rice', 10)]), freeText: [], notes: '' },
        { id: 'pm-momo', name: 'MOBILE_MONEY', description: null },
        {
          billingName: 'A',
          billingPhone: '0788123456',
          billingAddress: 'Kigali',
          deliveryDate: '2026-12-16',
        },
      ),
    ).rejects.toBeInstanceOf(client.FbError);
    expect(rec.writeFbCartRecord).not.toHaveBeenCalled();
  });
});
