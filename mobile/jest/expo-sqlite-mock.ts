/**
 * Stand-in for `expo-sqlite` in Jest (the native module is not available there), backed by
 * Node's built-in SQLite, so the app's SQL runs on a real SQLite engine in tests (security
 * hardening S4). Each database name opens one in-memory database per test file;
 * `resetSqliteMock()` drops them all. Only the calls this app makes are provided.
 */
import { DatabaseSync } from 'node:sqlite';

/** The values the app binds to its statements. */
type Param = string | number | null;

/** The part of expo-sqlite's SQLiteDatabase this app uses. */
export class SQLiteDatabase {
  private readonly db = new DatabaseSync(':memory:');

  async execAsync(source: string): Promise<void> {
    this.db.exec(source);
  }

  async runAsync(
    source: string,
    ...params: Param[]
  ): Promise<{ changes: number; lastInsertRowId: number }> {
    const result = this.db.prepare(source).run(...params);
    return { changes: Number(result.changes), lastInsertRowId: Number(result.lastInsertRowid) };
  }

  async getFirstAsync(source: string, ...params: Param[]) {
    return this.db.prepare(source).get(...params) ?? null;
  }

  async getAllAsync(source: string, ...params: Param[]) {
    return this.db.prepare(source).all(...params);
  }

  async withTransactionAsync(task: () => Promise<void>): Promise<void> {
    this.db.exec('BEGIN');
    try {
      await task();
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  async closeAsync(): Promise<void> {
    this.db.close();
  }
}

const opened = new Map<string, SQLiteDatabase>();

/** Open (or reuse) the in-memory database of this name. */
export async function openDatabaseAsync(name: string): Promise<SQLiteDatabase> {
  const existing = opened.get(name);
  if (existing) return existing;
  const db = new SQLiteDatabase();
  opened.set(name, db);
  return db;
}

/** Drop every database: the next open starts empty. */
export function resetSqliteMock(): void {
  opened.clear();
}
