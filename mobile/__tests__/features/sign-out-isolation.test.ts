/**
 * Security hardening S4, test 3: chef A signs in, adds stock and a command (offline, so they
 * wait in the queue), leaves drafts and cached data, then signs out. Chef B signs in on the same
 * phone: nothing of A is visible or sent. A's unsent changes come back when A signs in again,
 * unless A deleted them. Real session store, wipe and SQL queue; only the network is mocked.
 */
import { describe, it, expect, beforeEach, jest } from '@jest/globals';
import Storage from 'expo-sqlite/kv-store';
import type { KitchenDto } from '@/api/kitchens-api';
import type { SyncMutationPayload, SyncResponseDto } from '@/api/sync-api';
import { mutationQueueRepo } from '@/data/service-container';
import { getDatabase } from '@/data/sqlite/database';
import { useKitchenDraftStore } from '@/features/kitchens/kitchen-draft-store';
import { useRequisitionDraft } from '@/features/purchasing/requisition-draft';
import { queryClient } from '@/lib/query-client';
import { flushPendingMutations } from '@/services/sync/sync-service';
import { listUnsent, sendAllUnsent } from '@/services/sync/unsent';
import { useCommandDraftStore } from '@/store/command-draft-store';
import { useKitchenStore } from '@/store/kitchen-store';
import { useSessionStore } from '@/store/session-store';

// Secure storage in memory; the map lives in the factory, so it exists before any import uses it.
jest.mock('expo-secure-store', () => {
  const values = new Map<string, string>();
  return {
    values,
    getItemAsync: jest.fn((key: string) => Promise.resolve(values.get(key) ?? null)),
    setItemAsync: jest.fn((key: string, value: string) => {
      values.set(key, value);
      return Promise.resolve();
    }),
    deleteItemAsync: jest.fn((key: string) => {
      values.delete(key);
      return Promise.resolve();
    }),
  };
});
// Never a real request: the server's logout and sync are mocked.
jest.mock('@/api/auth-api', () => ({ logout: jest.fn(() => Promise.resolve()) }));
jest.mock('@/api/sync-api', () => ({
  ...jest.requireActual<Record<string, unknown>>('@/api/sync-api'),
  flushMutations: jest.fn(),
}));
jest.mock('@/hooks/useSyncStatus', () => ({ isReachable: jest.fn(() => Promise.resolve(true)) }));

const mockSecure = jest.requireMock<{ values: Map<string, string> }>('expo-secure-store').values;
const syncApi = jest.requireMock<{
  flushMutations: jest.Mock<
    (kitchenId: string, mutations: SyncMutationPayload[]) => Promise<SyncResponseDto>
  >;
}>('@/api/sync-api');

const CHEF_A = '00000000-0000-0000-0000-00000000000a';
const CHEF_B = '00000000-0000-0000-0000-00000000000b';
const KITCHEN_A = '10000000-0000-0000-0000-00000000000a';
const KITCHEN_B = '10000000-0000-0000-0000-00000000000b';

function jwt(payload: object): string {
  return `${btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))}.${btoa(JSON.stringify(payload))}.sig`;
}

async function signIn(chefId: string, name: string, phoneNumber: string): Promise<void> {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  await useSessionStore.getState().signIn({
    accessToken: jwt({ sub: chefId, exp, type: 'access' }),
    refreshToken: jwt({ sub: chefId, exp: exp + 86_400, type: 'refresh' }),
    chef: { id: chefId, phoneNumber, name, country: 'RW' },
  });
}

function kitchen(id: string, chefId: string, name: string): KitchenDto {
  return {
    id,
    chef_id: chefId,
    name,
    location: null,
    address: null,
    phone: null,
    currency: 'RWF',
    timezone: 'Africa/Kigali',
    country: 'RW',
    latitude: null,
    longitude: null,
    catalog_available: true,
    price_step: null,
    status: 'active',
    created_at: '2026-12-01T08:00:00.000Z',
    updated_at: '2026-12-01T08:00:00.000Z',
    archived_at: null,
  };
}

/** Chef A's work on the phone: two unsent changes, drafts, kitchens and cached data. */
async function chefAWorks(): Promise<void> {
  await mutationQueueRepo.enqueue({
    kitchenId: KITCHEN_A,
    operation: 'stock.create_item',
    payload: { id: 'stock-1', name: 'Rice', unit: 'kg', opening_qty: 5 },
  });
  await mutationQueueRepo.enqueue({
    kitchenId: KITCHEN_A,
    operation: 'command.create',
    payload: { id: 'command-1', lines: [{ stock_item_id: 'stock-1', qty: 1 }] },
  });
  useKitchenStore.getState().setKitchens([kitchen(KITCHEN_A, CHEF_A, 'Chez Aline')]);
  useKitchenDraftStore.getState().saveDraft({ name: 'Aline’s second kitchen' });
  useRequisitionDraft.getState().init(`${KITCHEN_A}:2026-12-26`, []);
  useCommandDraftStore.getState().saveDraft({
    kitchenId: KITCHEN_A,
    serviceDate: '2026-12-26',
    qty: { 'dish-1': 2 },
    type: 'dine_in',
    table: '4',
    recorder: { staffId: null, name: 'Aline', role: 'chef' },
    createdAt: 0,
  });
  queryClient.setQueryData(['kitchens', CHEF_A], [kitchen(KITCHEN_A, CHEF_A, 'Chez Aline')]);
  await Storage.setItem(`fb.chef.chat.v1:${CHEF_A}:${KITCHEN_A}`, '[{"text":"Rice left?"}]');
  await Storage.setItem(`fb.chef.day.${KITCHEN_A}.2026-12-26`, '{"ended":true}');
  await Storage.setItem(`fb.chef.onboarding_cache.${CHEF_A}`, '{"name":"Aline"}');
  await Storage.setItem('fb.products.cache.account-a', '[{"name":"Rice 25kg"}]');
  await Storage.setItem('fb.cart.record.account-a', `{"kitchen":"${KITCHEN_A}"}`);
  await Storage.setItem('fb.payment.pending', `{"chef":"${CHEF_A}"}`);
  mockSecure.set('fb.chef.ai_consent_v1', '1');
  mockSecure.set('fb.chef.pending_country', 'RW');
}

/** kv-store entries that still mention chef A or A's kitchen (Welcome's name excepted). */
async function savedTracesOfA(): Promise<string[]> {
  const traces: string[] = [];
  for (const key of await Storage.getAllKeys()) {
    if (key === 'fb.chef.remembered.v1') continue;
    const value = (await Storage.getItem(key)) ?? '';
    const text = `${key} ${value}`;
    if (text.includes(CHEF_A) || text.includes(KITCHEN_A) || text.includes('Aline')) {
      traces.push(key);
    }
  }
  return traces;
}

beforeEach(async () => {
  await useSessionStore.getState().signOut({ unsent: 'delete' });
  const db = await getDatabase();
  await db.execAsync('DELETE FROM mutation_queue');
  await Storage.clear();
  mockSecure.clear();
  syncApi.flushMutations.mockReset();
});

describe('signing out then another chef signing in (S4)', () => {
  it('shows and sends nothing of chef A to chef B, and gives A their changes back', async () => {
    await signIn(CHEF_A, 'Aline Uwase', '+250788000111');
    await chefAWorks();
    expect(await listUnsent()).toHaveLength(2);

    await useSessionStore.getState().signOut({ unsent: 'keep' });

    // Nothing of A is left in memory or saved, except Welcome's first name and masked phone.
    expect(useKitchenStore.getState().kitchens).toEqual([]);
    expect(useKitchenStore.getState().activeKitchen).toBeNull();
    expect(useKitchenDraftStore.getState().draft).toBeNull();
    expect(useRequisitionDraft.getState().key).toBe('');
    expect(useCommandDraftStore.getState().draft).toBeNull();
    expect(queryClient.getQueryCache().getAll()).toEqual([]);
    expect(await savedTracesOfA()).toEqual([]);
    expect(mockSecure.has('fb.chef.access_token')).toBe(false);
    expect(mockSecure.has('fb.chef.refresh_token')).toBe(false);
    expect(mockSecure.has('fb.chef.ai_consent_v1')).toBe(false);
    expect(mockSecure.has('fb.chef.pending_country')).toBe(false);

    // Chef B signs in: A's unsent changes are neither shown nor sent.
    await signIn(CHEF_B, 'Bosco Habimana', '+250788000222');
    expect(await listUnsent()).toEqual([]);
    expect(await mutationQueueRepo.listForKitchen(KITCHEN_A)).toEqual([]);
    expect(await mutationQueueRepo.countPending(KITCHEN_A)).toBe(0);
    expect(await flushPendingMutations(KITCHEN_A)).toEqual({ status: 'nothing_to_sync' });
    expect(await mutationQueueRepo.adoptUnowned([KITCHEN_A])).toBe(0);

    // B's own change is sent, and only B's.
    await mutationQueueRepo.enqueue({
      kitchenId: KITCHEN_B,
      operation: 'stock.count',
      payload: { stock_item_id: 'stock-b', counted_qty: 3 },
    });
    syncApi.flushMutations.mockImplementation((kitchenId, mutations) =>
      Promise.resolve({
        kitchen_id: kitchenId,
        processed: mutations.length,
        results: mutations.map((m) => ({
          operation_id: m.operation_id,
          status: 'applied' as const,
          error_code: null,
          error_message: null,
          server_id: null,
        })),
      }),
    );
    expect(await sendAllUnsent()).toBe(0);
    expect(syncApi.flushMutations).toHaveBeenCalledTimes(1);
    const [sentKitchen, sent] = syncApi.flushMutations.mock.calls[0] ?? [];
    expect(sentKitchen).toBe(KITCHEN_B);
    expect(JSON.stringify(sent)).not.toContain(KITCHEN_A);
    expect(JSON.stringify(sent)).not.toContain('stock-1');

    // B signs out, A signs in again: A's two changes are back, ready to be sent.
    await useSessionStore.getState().signOut();
    await signIn(CHEF_A, 'Aline Uwase', '+250788000111');
    expect((await listUnsent()).map((m) => m.operation).sort()).toEqual([
      'command.create',
      'stock.create_item',
    ]);
  });

  it('"Delete them" removes chef A’s unsent changes for good', async () => {
    await signIn(CHEF_A, 'Aline Uwase', '+250788000111');
    await chefAWorks();

    await useSessionStore.getState().signOut({ unsent: 'delete' });
    expect(await mutationQueueRepo.countForChef(CHEF_A)).toBe(0);
    expect(await savedTracesOfA()).toEqual([]);

    await signIn(CHEF_A, 'Aline Uwase', '+250788000111');
    expect(await listUnsent()).toEqual([]);
  });

  it('"Remove this account from this device" also forgets the name and phone', async () => {
    await signIn(CHEF_A, 'Aline Uwase', '+250788000111');
    await chefAWorks();

    await useSessionStore.getState().signOut({ forgetDevice: true, unsent: 'delete' });
    expect(await mutationQueueRepo.countForChef(CHEF_A)).toBe(0);
    expect(await Storage.getItem('fb.chef.remembered.v1')).toBeNull();
    expect(mockSecure.has('fb.chef.remembered_phone')).toBe(false);
  });
});
