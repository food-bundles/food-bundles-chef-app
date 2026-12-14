import * as client from '@/api/fb-client';
import type * as FbClient from '@/api/fb-client';
import { FbOrderError, placeFbOrder, type FbOrderInput } from '@/features/food-bundles/fb-order';

jest.mock('@/api/fb-client', () => ({
  FbError: jest.requireActual<typeof FbClient>('@/api/fb-client').FbError,
  fbGetCart: jest.fn(),
  fbPaymentMethods: jest.fn(),
  fbListProducts: jest.fn(),
  fbAddToCart: jest.fn(),
  fbCheckout: jest.fn(),
  fbRemoveCartItem: jest.fn(),
}));

const api = jest.mocked(client);

const product = (id: string, productName: string, unit: string) => ({
  id,
  productName,
  unit,
  unitPrice: 1000,
  images: [],
  latestMarketPrices: [],
});

const cartItem = (id: string, productId: string) => ({
  id,
  productId,
  quantity: 1,
  unitPrice: 1000,
  subtotal: 1000,
  product: { productName: 'x', unit: 'kg' },
});

const input: FbOrderInput = {
  token: 'tok',
  lines: [
    { key: 'a', name: 'Rice (Iresi)', unit: 'kg', qty: 10 },
    { key: 'b', name: 'Lemongrass', unit: 'bunch', qty: 2, custom: true },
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
    { id: 'pm-momo', name: 'MOBILE_MONEY' },
    { id: 'pm-cash', name: 'CASH' },
  ]);
  api.fbListProducts.mockResolvedValue({
    products: [product('p-rice', 'Rice', 'kg')],
    totalPages: 1,
  });
  api.fbAddToCart.mockResolvedValue(undefined);
  api.fbRemoveCartItem.mockResolvedValue(undefined);
});

it('refuses when the restaurant cart already has items', async () => {
  api.fbGetCart.mockResolvedValue({
    id: 'c1',
    totalAmount: 1000,
    cartItems: [cartItem('i0', 'p0')],
  });
  await expect(placeFbOrder(input)).rejects.toEqual(new FbOrderError('cart_busy'));
  expect(api.fbAddToCart).not.toHaveBeenCalled();
});

it('orders matched lines and puts the rest in the note', async () => {
  api.fbGetCart
    .mockResolvedValueOnce(null)
    .mockResolvedValueOnce({ id: 'c1', totalAmount: 10000, cartItems: [cartItem('i1', 'p-rice')] });
  api.fbCheckout.mockResolvedValue({ order: null, redirectUrl: 'https://pay.test' });

  const out = await placeFbOrder(input);

  expect(api.fbListProducts).toHaveBeenCalledTimes(1);
  expect(api.fbListProducts).toHaveBeenCalledWith('tok', { search: 'rice', limit: 20 });
  expect(api.fbAddToCart).toHaveBeenCalledWith('tok', 'p-rice', 10);
  expect(api.fbCheckout).toHaveBeenCalledWith('tok', {
    cartId: 'c1',
    paymentMethodId: 'pm-momo',
    paymentMethod: 'MOBILE_MONEY',
    billingPhone: '+250788000000',
    notes: 'From the Chef App\n\nAlso needed:\nLemongrass – 2 bunch',
    deliveryDate: '2026-12-15',
  });
  expect(out.redirectUrl).toBe('https://pay.test');
  expect(out.freeText.map((l) => l.key)).toEqual(['b']);
});

it('stops when nothing is in the Food Bundles catalogue', async () => {
  api.fbGetCart.mockResolvedValue(null);
  api.fbListProducts.mockResolvedValue({ products: [], totalPages: 1 });
  await expect(placeFbOrder(input)).rejects.toEqual(new FbOrderError('nothing_matched'));
});

it('stops when the payment method is not offered', async () => {
  api.fbGetCart.mockResolvedValue(null);
  api.fbPaymentMethods.mockResolvedValue([{ id: 'pm-card', name: 'CARD' }]);
  await expect(placeFbOrder(input)).rejects.toEqual(new FbOrderError('no_payment_method'));
});

it('empties the cart again when checkout fails', async () => {
  api.fbGetCart
    .mockResolvedValueOnce(null)
    .mockResolvedValueOnce({ id: 'c1', totalAmount: 10000, cartItems: [cartItem('i1', 'p-rice')] });
  const failure = new client.FbError('bad_request');
  api.fbCheckout.mockRejectedValue(failure);
  await expect(placeFbOrder(input)).rejects.toBe(failure);
  expect(api.fbRemoveCartItem).toHaveBeenCalledWith('tok', 'i1');
});
