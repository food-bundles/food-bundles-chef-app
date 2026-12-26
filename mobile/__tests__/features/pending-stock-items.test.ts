import { describe, it, expect } from '@jest/globals';
import type { StockDayRowDto } from '@/api/stock-api';
import type { QueuedMutation } from '@/data/repositories/mutation-queue-repository';
import { mergePendingStockRows, pendingStockRows } from '@/features/inventory/pending-stock-items';

function queued(
  id: string,
  payload: Record<string, unknown>,
  overrides: Partial<QueuedMutation> = {},
): QueuedMutation {
  return {
    id,
    kitchenId: 'kitchen-1',
    operation: 'stock.create_item',
    payload: { resourceId: payload.ingredient_id, ...payload },
    status: 'pending',
    retryCount: 0,
    createdAt: '2026-12-26T08:00:00.000Z',
    updatedAt: '2026-12-26T08:00:00.000Z',
    ...overrides,
  };
}

const beans = queued('q-1', {
  ingredient_id: 'ing-beans',
  name: 'Beans',
  unit: 'kg',
  quantity: '10',
  low_stock_level: '4',
});

const serverRice: StockDayRowDto = {
  ingredient_id: 'ing-rice',
  name: 'Rice',
  unit: 'kg',
  start: '5',
  received: '0',
  used: '1',
  counted: '0',
  left: '4',
  level: 'ok',
  avg_service_use: null,
};

describe('pendingStockRows (device bug B3)', () => {
  it('shows a queued item with its opening quantity as Left, marked waiting', () => {
    const [row] = pendingStockRows([beans]);
    expect(row).toMatchObject({
      ingredient_id: 'ing-beans',
      name: 'Beans',
      unit: 'kg',
      start: '0',
      left: '10',
      counted: '10',
      low_stock_level: '4',
      pending: 'waiting',
      queueId: 'q-1',
    });
  });

  it('keeps an item that failed without a connection as waiting (it is sent again)', () => {
    const offline = { ...beans, status: 'failed' as const, lastError: 'network_error' };
    expect(pendingStockRows([offline])[0]?.pending).toBe('waiting');
  });

  it('marks an item the server refused as refused', () => {
    const refused = { ...beans, status: 'failed' as const, lastError: 'refused:validation' };
    expect(pendingStockRows([refused])[0]?.pending).toBe('refused');
  });

  it('ignores other queued changes and incomplete entries', () => {
    const count = queued(
      'q-2',
      { ingredient_id: 'ing-rice', counted: '3' },
      { operation: 'stock.count' },
    );
    const noName = queued('q-3', { ingredient_id: 'ing-x', unit: 'kg', quantity: '1' });
    expect(pendingStockRows([count, noName])).toEqual([]);
  });
});

describe('mergePendingStockRows', () => {
  it('lists the phone-only item first, then the server rows', () => {
    const rows = mergePendingStockRows([serverRice], [beans]);
    expect(rows.map((r) => [r.name, r.pending])).toEqual([
      ['Beans', 'waiting'],
      ['Rice', null],
    ]);
  });

  it('never shows an item twice once the server lists it', () => {
    const serverBeans: StockDayRowDto = {
      ...serverRice,
      ingredient_id: 'ing-beans',
      name: 'Beans',
    };
    const rows = mergePendingStockRows([serverBeans, serverRice], [beans]);
    expect(rows).toHaveLength(2);
    expect(rows.every((r) => r.pending === null)).toBe(true);
  });

  it('shows only server rows when nothing is queued', () => {
    expect(mergePendingStockRows([serverRice], [])).toEqual([
      { ...serverRice, pending: null, queueId: null },
    ]);
  });
});
