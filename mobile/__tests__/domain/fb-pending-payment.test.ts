import {
  clearFbPendingPayment,
  readFbPendingPayment,
  saveFbPendingPayment,
} from '@/features/food-bundles/fb-pending-payment';

const mockKv: Record<string, string> = {};
jest.mock('expo-sqlite/kv-store', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn((k: string) => Promise.resolve(mockKv[k] ?? null)),
    setItem: jest.fn((k: string, v: string) => {
      mockKv[k] = v;
      return Promise.resolve();
    }),
    removeItem: jest.fn((k: string) => {
      delete mockKv[k];
      return Promise.resolve();
    }),
  },
}));

const pending = {
  orderId: 'o1',
  accountId: 'acc-1',
  orderNumber: 'FB-12',
  kind: 'momo' as const,
  startedAt: 1_000,
};

beforeEach(async () => {
  await clearFbPendingPayment();
});

it('keeps the payment being waited for across a restart (ids only)', async () => {
  await saveFbPendingPayment(pending);
  expect(await readFbPendingPayment(2_000)).toEqual(pending);
  const stored = Object.values(mockKv).join('');
  expect(stored).not.toMatch(/token|phone|card/i);
});

it('forgets it once cleared, after a day, or when unreadable', async () => {
  await saveFbPendingPayment(pending);
  await clearFbPendingPayment();
  expect(await readFbPendingPayment(2_000)).toBeNull();

  await saveFbPendingPayment(pending);
  expect(await readFbPendingPayment(1_000 + 25 * 60 * 60 * 1000)).toBeNull();
  expect(await readFbPendingPayment(2_000)).toBeNull();

  mockKv['fb.payment.pending'] = '{"orderId":1}';
  expect(await readFbPendingPayment(2_000)).toBeNull();
});

it('stamps the start time when none is given', async () => {
  const before = Date.now();
  await saveFbPendingPayment({
    orderId: 'o2',
    accountId: 'acc-1',
    orderNumber: 'FB-13',
    kind: 'card',
  });
  const saved = await readFbPendingPayment();
  expect(saved?.orderId).toBe('o2');
  expect(saved?.startedAt).toBeGreaterThanOrEqual(before);
});
