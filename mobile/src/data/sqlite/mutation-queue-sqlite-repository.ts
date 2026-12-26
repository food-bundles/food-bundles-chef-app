import type { SQLiteDatabase } from 'expo-sqlite';
import {
  NETWORK_ERROR,
  type MutationQueueRepository,
  type QueuedMutation,
  type MutationStatus,
  type MutationOperation,
} from '@/data/repositories/mutation-queue-repository';
import { queueOwner } from '@/data/queue-owner';
import { getDatabase } from './database';

interface MutationRow {
  id: string;
  kitchen_id: string;
  operation: string;
  payload: string;
  status: string;
  retry_count: number;
  last_error: string | null;
  created_at: string;
  updated_at: string;
}

function rowToMutation(row: MutationRow): QueuedMutation {
  return {
    id: row.id,
    kitchenId: row.kitchen_id,
    operation: row.operation as MutationOperation,
    payload: JSON.parse(row.payload) as Record<string, unknown>,
    status: row.status as MutationStatus,
    retryCount: row.retry_count,
    lastError: row.last_error ?? undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * The change queue in SQLite. Security hardening S4: each change carries its chef (`chef_id`);
 * reads return only the signed-in chef's changes, and a change can only be added while a chef
 * is signed in. Changes queued before S4 carry no chef until {@link adoptUnowned} gives them
 * to the chef whose kitchen they belong to.
 */
export class MutationQueueSQLiteRepository implements MutationQueueRepository {
  private db: SQLiteDatabase | null = null;

  /** @param owner The signed-in chef whose changes are shown and sent (null: nobody). */
  constructor(private readonly owner: () => string | null = queueOwner) {}

  private async getDb(): Promise<SQLiteDatabase> {
    if (!this.db) this.db = await getDatabase();
    return this.db;
  }

  async enqueue(
    mutation: Omit<QueuedMutation, 'id' | 'status' | 'retryCount' | 'createdAt' | 'updatedAt'>,
  ): Promise<QueuedMutation> {
    const chefId = this.owner();
    if (!chefId) throw new Error('No signed-in chef: the change cannot be queued.');
    const db = await this.getDb();
    const id = `mut-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const now = new Date().toISOString();
    await db.runAsync(
      `INSERT INTO mutation_queue (id, kitchen_id, chef_id, operation, payload, status, retry_count, last_error, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'pending', 0, NULL, ?, ?)`,
      id,
      mutation.kitchenId,
      chefId,
      mutation.operation,
      JSON.stringify(mutation.payload),
      now,
      now,
    );
    return {
      ...mutation,
      id,
      status: 'pending',
      retryCount: 0,
      createdAt: now,
      updatedAt: now,
    };
  }

  async listPending(kitchenId?: string): Promise<QueuedMutation[]> {
    const chefId = this.owner();
    if (!chefId) return [];
    const db = await this.getDb();
    if (kitchenId) {
      const rows = await db.getAllAsync<MutationRow>(
        "SELECT * FROM mutation_queue WHERE status = 'pending' AND chef_id = ? AND kitchen_id = ? ORDER BY created_at ASC",
        chefId,
        kitchenId,
      );
      return rows.map(rowToMutation);
    }
    const rows = await db.getAllAsync<MutationRow>(
      "SELECT * FROM mutation_queue WHERE status = 'pending' AND chef_id = ? ORDER BY created_at ASC",
      chefId,
    );
    return rows.map(rowToMutation);
  }

  async listFailed(kitchenId?: string): Promise<QueuedMutation[]> {
    const chefId = this.owner();
    if (!chefId) return [];
    const db = await this.getDb();
    if (kitchenId) {
      const rows = await db.getAllAsync<MutationRow>(
        "SELECT * FROM mutation_queue WHERE status IN ('failed','conflict') AND chef_id = ? AND kitchen_id = ? ORDER BY created_at ASC",
        chefId,
        kitchenId,
      );
      return rows.map(rowToMutation);
    }
    const rows = await db.getAllAsync<MutationRow>(
      "SELECT * FROM mutation_queue WHERE status IN ('failed','conflict') AND chef_id = ? ORDER BY created_at ASC",
      chefId,
    );
    return rows.map(rowToMutation);
  }

  async listForKitchen(kitchenId: string): Promise<QueuedMutation[]> {
    const chefId = this.owner();
    if (!chefId) return [];
    const db = await this.getDb();
    const rows = await db.getAllAsync<MutationRow>(
      'SELECT * FROM mutation_queue WHERE chef_id = ? AND kitchen_id = ? ORDER BY created_at ASC',
      chefId,
      kitchenId,
    );
    return rows.map(rowToMutation);
  }

  async requeueRetryable(kitchenId: string, staleBefore: string): Promise<number> {
    const chefId = this.owner();
    if (!chefId) return 0;
    const db = await this.getDb();
    const result = await db.runAsync(
      "UPDATE mutation_queue SET status = 'pending', updated_at = ? WHERE chef_id = ? AND kitchen_id = ? AND ((status = 'failed' AND (last_error IS NULL OR last_error = ?)) OR (status = 'syncing' AND updated_at < ?))",
      new Date().toISOString(),
      chefId,
      kitchenId,
      NETWORK_ERROR,
      staleBefore,
    );
    return result.changes;
  }

  async requeue(id: string): Promise<void> {
    const db = await this.getDb();
    await db.runAsync(
      "UPDATE mutation_queue SET status = 'pending', last_error = NULL, updated_at = ? WHERE id = ?",
      new Date().toISOString(),
      id,
    );
  }

  async markSyncing(id: string): Promise<void> {
    const db = await this.getDb();
    await db.runAsync(
      "UPDATE mutation_queue SET status = 'syncing', updated_at = ? WHERE id = ?",
      new Date().toISOString(),
      id,
    );
  }

  async markFailed(id: string, error: string): Promise<void> {
    const db = await this.getDb();
    await db.runAsync(
      "UPDATE mutation_queue SET status = 'failed', last_error = ?, retry_count = retry_count + 1, updated_at = ? WHERE id = ?",
      error,
      new Date().toISOString(),
      id,
    );
  }

  async markConflict(id: string, error: string): Promise<void> {
    const db = await this.getDb();
    await db.runAsync(
      "UPDATE mutation_queue SET status = 'conflict', last_error = ?, updated_at = ? WHERE id = ?",
      error,
      new Date().toISOString(),
      id,
    );
  }

  async delete(id: string): Promise<void> {
    const db = await this.getDb();
    await db.runAsync('DELETE FROM mutation_queue WHERE id = ?', id);
  }

  async countPending(kitchenId: string): Promise<number> {
    const chefId = this.owner();
    if (!chefId) return 0;
    const db = await this.getDb();
    const row = await db.getFirstAsync<{ count: number }>(
      "SELECT COUNT(*) as count FROM mutation_queue WHERE status = 'pending' AND chef_id = ? AND kitchen_id = ?",
      chefId,
      kitchenId,
    );
    return row?.count ?? 0;
  }

  async keepForLater(chefId: string, keptAt: string): Promise<void> {
    const db = await this.getDb();
    await db.runAsync('UPDATE mutation_queue SET kept_at = ? WHERE chef_id = ?', keptAt, chefId);
  }

  async resumeKept(chefId: string): Promise<void> {
    const db = await this.getDb();
    await db.runAsync('UPDATE mutation_queue SET kept_at = NULL WHERE chef_id = ?', chefId);
  }

  async deleteForChef(chefId: string): Promise<number> {
    const db = await this.getDb();
    const result = await db.runAsync('DELETE FROM mutation_queue WHERE chef_id = ?', chefId);
    return result.changes;
  }

  async purgeKeptBefore(cutoff: string): Promise<number> {
    const db = await this.getDb();
    const result = await db.runAsync(
      'DELETE FROM mutation_queue WHERE kept_at IS NOT NULL AND kept_at < ?',
      cutoff,
    );
    return result.changes;
  }

  async countForChef(chefId: string): Promise<number> {
    const db = await this.getDb();
    const row = await db.getFirstAsync<{ count: number }>(
      'SELECT COUNT(*) as count FROM mutation_queue WHERE chef_id = ?',
      chefId,
    );
    return row?.count ?? 0;
  }

  async adoptUnowned(kitchenIds: readonly string[]): Promise<number> {
    const chefId = this.owner();
    if (!chefId || kitchenIds.length === 0) return 0;
    const db = await this.getDb();
    // One placeholder per kitchen: the ids are bound, never written into the SQL.
    const placeholders = kitchenIds.map(() => '?').join(', ');
    const result = await db.runAsync(
      `UPDATE mutation_queue SET chef_id = ?, kept_at = NULL WHERE chef_id IS NULL AND kitchen_id IN (${placeholders})`,
      chefId,
      ...kitchenIds,
    );
    return result.changes;
  }
}
