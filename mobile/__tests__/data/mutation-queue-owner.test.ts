/**
 * Security hardening S4: the change queue belongs to the signed-in chef. The real SQL runs on
 * Node's SQLite (jest/expo-sqlite-mock.ts), so the migration and every query are exercised.
 */
import { describe, it, expect, beforeEach, jest } from '@jest/globals';
import { openDatabaseAsync } from 'expo-sqlite';
import { resetDatabaseForTesting } from '@/data/sqlite/database';
import { MutationQueueSQLiteRepository } from '@/data/sqlite/mutation-queue-sqlite-repository';
import type * as SqliteMock from '../../jest/expo-sqlite-mock';

const { resetSqliteMock } = jest.requireActual<typeof SqliteMock>('expo-sqlite');

const CHEF_A = 'chef-a';
const CHEF_B = 'chef-b';
const KITCHEN_A = 'kitchen-a';
const KITCHEN_B = 'kitchen-b';
const DAY_MS = 24 * 60 * 60 * 1000;

let owner: string | null = null;

/** A repository on a fresh database; `owner` plays the signed-in chef. */
function newRepo(): MutationQueueSQLiteRepository {
  return new MutationQueueSQLiteRepository(() => owner);
}

function stockItem(kitchenId: string, name: string) {
  return { kitchenId, operation: 'stock.create_item' as const, payload: { name } };
}

beforeEach(() => {
  resetSqliteMock();
  resetDatabaseForTesting();
  owner = null;
});

describe('mutation queue ownership (S4)', () => {
  it('shows and counts only the signed-in chef’s changes', async () => {
    const repo = newRepo();
    owner = CHEF_A;
    await repo.enqueue(stockItem(KITCHEN_A, 'Rice'));
    await repo.enqueue({ kitchenId: KITCHEN_A, operation: 'command.create', payload: { no: 1 } });
    owner = CHEF_B;
    await repo.enqueue(stockItem(KITCHEN_B, 'Beans'));

    expect((await repo.listPending()).map((m) => m.payload)).toEqual([{ name: 'Beans' }]);
    expect(await repo.listForKitchen(KITCHEN_A)).toEqual([]);
    expect(await repo.listPending(KITCHEN_A)).toEqual([]);
    expect(await repo.countPending(KITCHEN_A)).toBe(0);
    expect(await repo.requeueRetryable(KITCHEN_A, new Date().toISOString())).toBe(0);

    owner = CHEF_A;
    expect(await repo.countPending(KITCHEN_A)).toBe(2);
    expect((await repo.listPending()).map((m) => m.operation)).toEqual([
      'stock.create_item',
      'command.create',
    ]);
  });

  it('shows nothing and queues nothing while nobody is signed in', async () => {
    const repo = newRepo();
    owner = CHEF_A;
    await repo.enqueue(stockItem(KITCHEN_A, 'Rice'));
    owner = null;

    expect(await repo.listPending()).toEqual([]);
    expect(await repo.listFailed()).toEqual([]);
    expect(await repo.countPending(KITCHEN_A)).toBe(0);
    await expect(repo.enqueue(stockItem(KITCHEN_A, 'Oil'))).rejects.toThrow('No signed-in chef');
    expect(await repo.countForChef(CHEF_A)).toBe(1);
  });

  it('keeps a chef’s changes for 30 days after they sign out, and resumes them at sign-in', async () => {
    const repo = newRepo();
    const signedOutAt = Date.parse('2026-12-01T10:00:00.000Z');
    owner = CHEF_A;
    await repo.enqueue(stockItem(KITCHEN_A, 'Rice'));
    await repo.keepForLater(CHEF_A, new Date(signedOutAt).toISOString());

    // 29 days later the changes are still there.
    const cutoff29 = new Date(signedOutAt + 29 * DAY_MS - 30 * DAY_MS).toISOString();
    expect(await repo.purgeKeptBefore(cutoff29)).toBe(0);

    // The chef signs in again: the changes are theirs again and no longer expire.
    await repo.resumeKept(CHEF_A);
    expect(await repo.purgeKeptBefore(new Date(signedOutAt + 90 * DAY_MS).toISOString())).toBe(0);
    expect(await repo.listPending(KITCHEN_A)).toHaveLength(1);
  });

  it('deletes kept changes whose chef did not come back within 30 days', async () => {
    const repo = newRepo();
    const signedOutAt = Date.parse('2026-12-01T10:00:00.000Z');
    owner = CHEF_A;
    await repo.enqueue(stockItem(KITCHEN_A, 'Rice'));
    await repo.keepForLater(CHEF_A, new Date(signedOutAt).toISOString());
    owner = CHEF_B;
    await repo.enqueue(stockItem(KITCHEN_B, 'Beans'));

    const cutoff = new Date(signedOutAt + 31 * DAY_MS - 30 * DAY_MS).toISOString();
    expect(await repo.purgeKeptBefore(cutoff)).toBe(1);
    expect(await repo.countForChef(CHEF_A)).toBe(0);
    expect(await repo.countForChef(CHEF_B)).toBe(1);
  });

  it('"Delete them" removes every change of that chef only', async () => {
    const repo = newRepo();
    owner = CHEF_A;
    await repo.enqueue(stockItem(KITCHEN_A, 'Rice'));
    await repo.enqueue(stockItem(KITCHEN_A, 'Oil'));
    owner = CHEF_B;
    await repo.enqueue(stockItem(KITCHEN_B, 'Beans'));

    expect(await repo.deleteForChef(CHEF_A)).toBe(2);
    expect(await repo.countForChef(CHEF_A)).toBe(0);
    expect(await repo.countForChef(CHEF_B)).toBe(1);
  });

  it('gives changes queued before S4 only to the chef whose kitchen list holds their kitchen', async () => {
    // A phone on schema version 2: the queue has no chef column yet.
    const old = await openDatabaseAsync('food-bundles-chef.db');
    await old.execAsync(`
      CREATE TABLE schema_version (version INTEGER NOT NULL);
      INSERT INTO schema_version (version) VALUES (2);
      CREATE TABLE mutation_queue (
        id TEXT PRIMARY KEY NOT NULL,
        kitchen_id TEXT NOT NULL,
        operation TEXT NOT NULL,
        payload TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending',
        retry_count INTEGER NOT NULL DEFAULT 0,
        last_error TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      INSERT INTO mutation_queue (id, kitchen_id, operation, payload, created_at, updated_at)
        VALUES ('old-1', '${KITCHEN_A}', 'stock.count', '{}', '2026-11-30T08:00:00.000Z', '2026-11-30T08:00:00.000Z');
      INSERT INTO mutation_queue (id, kitchen_id, operation, payload, created_at, updated_at)
        VALUES ('old-2', 'kitchen-of-someone-else', 'stock.count', '{}', '2026-11-30T08:00:00.000Z', '2026-11-30T08:00:00.000Z');
    `);
    const repo = newRepo();
    owner = CHEF_A;

    // Hidden until the server lists the chef's kitchens.
    expect(await repo.listPending()).toEqual([]);
    expect(await repo.listForKitchen(KITCHEN_A)).toEqual([]);

    expect(await repo.adoptUnowned([KITCHEN_A])).toBe(1);
    expect((await repo.listPending()).map((m) => m.id)).toEqual(['old-1']);

    // Another chef cannot take them over any more.
    owner = CHEF_B;
    expect(await repo.adoptUnowned([KITCHEN_A])).toBe(0);
    expect(await repo.listPending()).toEqual([]);

    // The change nobody took over goes 30 days after the update; the adopted one stays.
    expect(await repo.purgeKeptBefore(new Date(Date.now() + DAY_MS).toISOString())).toBe(1);
    expect(await repo.countForChef(CHEF_A)).toBe(1);
  });

  it('takes nothing over while nobody is signed in or for an empty kitchen list', async () => {
    const repo = newRepo();
    expect(await repo.adoptUnowned([KITCHEN_A])).toBe(0);
    owner = CHEF_A;
    expect(await repo.adoptUnowned([])).toBe(0);
  });
});
