/**
 * Device bug B3: a queued change that never got a server answer is sent again at the next
 * flush, a request the server refuses is split so only the bad change is marked refused, and
 * screens hear when the server applied changes.
 */
import type { QueuedMutation } from '@/data/repositories/mutation-queue-repository';
import type { MutationResultDto, SyncMutationPayload } from '@/api/sync-api';
import { flushMutations } from '@/api/sync-api';
import { ApiError } from '@/api/errors';
import { queuedOutcome } from '@/services/sync/queued-outcome';
import {
  enqueueAndFlush,
  flushPendingMutations,
  onMutationsApplied,
} from '@/services/sync/sync-service';

const mockStore = new Map<string, QueuedMutation>();

jest.mock('@/data/service-container', () => {
  const patch = (id: string, change: Partial<QueuedMutation>): Promise<void> => {
    const current = mockStore.get(id);
    if (current) mockStore.set(id, { ...current, ...change });
    return Promise.resolve();
  };
  const all = (kitchenId?: string) =>
    [...mockStore.values()].filter((m) => !kitchenId || m.kitchenId === kitchenId);
  return {
    mutationQueueRepo: {
      enqueue: jest.fn((m: Pick<QueuedMutation, 'kitchenId' | 'operation' | 'payload'>) => {
        const id = `queued-${mockStore.size + 1}`;
        const full: QueuedMutation = {
          ...m,
          id,
          status: 'pending',
          retryCount: 0,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
        mockStore.set(id, full);
        return Promise.resolve(full);
      }),
      listPending: jest.fn((kitchenId?: string) =>
        Promise.resolve(all(kitchenId).filter((m) => m.status === 'pending')),
      ),
      listForKitchen: jest.fn((kitchenId: string) => Promise.resolve(all(kitchenId))),
      requeueRetryable: jest.fn((kitchenId: string, staleBefore: string) => {
        let count = 0;
        for (const m of all(kitchenId)) {
          const noAnswer =
            m.status === 'failed' && (m.lastError === undefined || m.lastError === 'network_error');
          const staleSend = m.status === 'syncing' && m.updatedAt < staleBefore;
          if (noAnswer || staleSend) {
            mockStore.set(m.id, { ...m, status: 'pending' });
            count++;
          }
        }
        return Promise.resolve(count);
      }),
      markSyncing: jest.fn((id: string) => patch(id, { status: 'syncing' })),
      markFailed: jest.fn((id: string, error: string) =>
        patch(id, { status: 'failed', lastError: error }),
      ),
      markConflict: jest.fn((id: string, error: string) =>
        patch(id, { status: 'conflict', lastError: error }),
      ),
      delete: jest.fn((id: string) => {
        mockStore.delete(id);
        return Promise.resolve();
      }),
    },
  };
});

jest.mock('@/api/sync-api', () => ({
  translateMutations: jest.fn((mutations: QueuedMutation[]) => ({
    mapped: mutations.map((m) => ({
      operation_id: m.id,
      operation_type: 'count_stock',
      resource_id: '',
      payload: m.payload,
      queued_at: m.createdAt,
      client_status: m.status,
    })),
    unsupported: [],
  })),
  flushMutations: jest.fn(),
}));

const flush = jest.mocked(flushMutations);

const OLD = '2020-01-01T00:00:00.000Z';

function queued(id: string, change: Partial<QueuedMutation> = {}): QueuedMutation {
  const entry: QueuedMutation = {
    id,
    kitchenId: 'kitchen-1',
    operation: 'stock.count',
    payload: { resourceId: '', ingredient_id: `ingredient-${id}`, counted: '2', reason: 'error' },
    status: 'pending',
    retryCount: 0,
    createdAt: OLD,
    updatedAt: OLD,
    ...change,
  };
  mockStore.set(id, entry);
  return entry;
}

function applied(batch: SyncMutationPayload[]): MutationResultDto[] {
  return batch.map((m): MutationResultDto => ({
    operation_id: m.operation_id,
    status: 'applied',
    error_code: null,
    error_message: null,
    server_id: null,
  }));
}

function sentIds(): string[][] {
  return flush.mock.calls.map(([, batch]) => batch.map((m) => m.operation_id));
}

beforeEach(() => {
  mockStore.clear();
  jest.clearAllMocks();
});

describe('flushPendingMutations retries', () => {
  it('sends again a change whose last send got no answer', async () => {
    queued('a', { status: 'failed', lastError: 'network_error' });
    flush.mockImplementation((kitchenId, batch) =>
      Promise.resolve({ kitchen_id: kitchenId, processed: batch.length, results: applied(batch) }),
    );

    const result = await flushPendingMutations('kitchen-1');

    expect(sentIds()).toEqual([['a']]);
    expect(result).toEqual({ status: 'success', applied: 1, failed: 0, skipped: 0 });
    expect(mockStore.has('a')).toBe(false);
  });

  it('sends again a change left "syncing" by a closed app, not one being sent now', async () => {
    queued('stale', { status: 'syncing', updatedAt: OLD });
    queued('fresh', { status: 'syncing', updatedAt: new Date().toISOString() });
    flush.mockImplementation((kitchenId, batch) =>
      Promise.resolve({ kitchen_id: kitchenId, processed: batch.length, results: applied(batch) }),
    );

    await flushPendingMutations('kitchen-1');

    expect(sentIds()).toEqual([['stale']]);
    expect(mockStore.get('fresh')?.status).toBe('syncing');
  });

  it('keeps changes in line when the server cannot be reached', async () => {
    queued('a');
    queued('b');
    flush.mockRejectedValue(new ApiError('transport', 'offline'));

    const result = await flushPendingMutations('kitchen-1');

    expect(result.status).toBe('error');
    expect(queuedOutcome(mockStore.get('a'))).toBe('queued');
    expect(queuedOutcome(mockStore.get('b'))).toBe('queued');
  });

  it('only puts back changes of the kitchen being synced', async () => {
    queued('mine', { status: 'failed', lastError: 'network_error' });
    queued('other', { status: 'failed', lastError: 'network_error', kitchenId: 'kitchen-2' });
    flush.mockImplementation((kitchenId, batch) =>
      Promise.resolve({ kitchen_id: kitchenId, processed: batch.length, results: applied(batch) }),
    );

    await flushPendingMutations('kitchen-1');

    expect(sentIds()).toEqual([['mine']]);
    expect(mockStore.get('other')?.status).toBe('failed');
  });
});

describe('a request the server refuses', () => {
  beforeEach(() => {
    queued('good');
    queued('bad');
    flush.mockImplementation((kitchenId, batch) => {
      if (batch.length > 1 || batch[0]?.operation_id === 'bad') {
        return Promise.reject(
          new ApiError('validation', 'bad request', { status: 422, errorCode: 'invalid_payload' }),
        );
      }
      return Promise.resolve({
        kitchen_id: kitchenId,
        processed: batch.length,
        results: applied(batch),
      });
    });
  });

  it('is split so the good change is saved and only the bad one is refused', async () => {
    const result = await flushPendingMutations('kitchen-1');

    expect(sentIds()).toEqual([['good', 'bad'], ['good'], ['bad']]);
    expect(result).toEqual({ status: 'success', applied: 1, failed: 1, skipped: 0 });
    expect(mockStore.has('good')).toBe(false);
    expect(mockStore.get('bad')?.lastError).toBe('refused:invalid_payload');
    expect(queuedOutcome(mockStore.get('bad'))).toBe('failed');
  });

  it('is not sent again by the next flush', async () => {
    await flushPendingMutations('kitchen-1');
    flush.mockClear();

    const again = await flushPendingMutations('kitchen-1');

    expect(again.status).toBe('nothing_to_sync');
    expect(flush).not.toHaveBeenCalled();
  });
});

describe('onMutationsApplied', () => {
  it('is told when the server applied changes, until it stops listening', async () => {
    const listener = jest.fn();
    const stop = onMutationsApplied(listener);
    flush.mockImplementation((kitchenId, batch) =>
      Promise.resolve({ kitchen_id: kitchenId, processed: batch.length, results: applied(batch) }),
    );

    queued('a');
    await flushPendingMutations('kitchen-1');
    expect(listener).toHaveBeenCalledWith('kitchen-1');

    stop();
    queued('b');
    await flushPendingMutations('kitchen-1');
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('is not told when nothing was applied', async () => {
    const listener = jest.fn();
    const stop = onMutationsApplied(listener);
    queued('a');
    flush.mockRejectedValue(new ApiError('transport', 'offline'));

    await flushPendingMutations('kitchen-1');

    expect(listener).not.toHaveBeenCalled();
    stop();
  });
});

describe('enqueueAndFlush', () => {
  const item = { resourceId: 'item-1', ingredient_id: 'item-1', name: 'Rice', unit: 'kg' };

  it('says synced when the server applied the change', async () => {
    flush.mockImplementation((kitchenId, batch) =>
      Promise.resolve({ kitchen_id: kitchenId, processed: batch.length, results: applied(batch) }),
    );
    await expect(enqueueAndFlush('kitchen-1', 'stock.create_item', item)).resolves.toBe('synced');
  });

  it('says queued when offline, and the change stays on the phone', async () => {
    flush.mockRejectedValue(new ApiError('transport', 'offline'));
    await expect(enqueueAndFlush('kitchen-1', 'stock.create_item', item)).resolves.toBe('queued');
    expect(mockStore.size).toBe(1);
  });

  it('says failed when the server refused it', async () => {
    flush.mockRejectedValue(new ApiError('conflict', 'id used', { status: 409 }));
    await expect(enqueueAndFlush('kitchen-1', 'stock.create_item', item)).resolves.toBe('failed');
  });
});
