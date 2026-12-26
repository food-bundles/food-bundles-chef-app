/**
 * Stock items added on this phone that the server has not confirmed yet (device bug B3).
 *
 * "Add stock item" goes through the offline queue. Before, the Stock list showed only what the
 * server returned, so an item still in the queue (no connection, or refused by the server) was
 * invisible and the chef thought it was lost. These rows show at the top of the list, marked
 * "Waiting to sync" or "Not saved", until the server's list has the item.
 */
import type { StockDayRowDto } from '@/api/stock-api';
import type { QueuedMutation } from '@/data/repositories/mutation-queue-repository';
import { queuedOutcome } from '@/services/sync/queued-outcome';

/** `waiting`: kept on the phone, sent when online. `refused`: the server did not accept it. */
export type PendingStockState = 'waiting' | 'refused';

/** A Stock row from the server (`pending` null) or from this phone's queue. */
export interface StockRowView extends StockDayRowDto {
  pending: PendingStockState | null;
  /** The queue entry of a phone-only row (Try again / Remove); null for a server row. */
  queueId: string | null;
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value : null;
}

/**
 * One row per queued "Add stock item" that is still waiting or was refused. Like the server,
 * the opening quantity shows as counted: Start 0, Left = the quantity.
 */
export function pendingStockRows(queued: readonly QueuedMutation[]): StockRowView[] {
  const rows: StockRowView[] = [];
  for (const entry of queued) {
    if (entry.operation !== 'stock.create_item') continue;
    const id = text(entry.payload.ingredient_id);
    const name = text(entry.payload.name);
    const unit = text(entry.payload.unit);
    if (!id || !name || !unit) continue;
    const quantity = text(entry.payload.quantity) ?? '0';
    rows.push({
      ingredient_id: id,
      name,
      unit,
      start: '0',
      received: '0',
      used: '0',
      counted: quantity,
      left: quantity,
      // The level is the server's rule; a phone-only row is not flagged until it is synced.
      level: 'ok',
      avg_service_use: null,
      low_stock_level: text(entry.payload.low_stock_level),
      pending: queuedOutcome(entry) === 'failed' ? 'refused' : 'waiting',
      queueId: entry.id,
    });
  }
  return rows;
}

/**
 * The Stock list: this phone's unconfirmed items first, then the server's rows. A phone row
 * whose item the server already lists is left out (it was applied; its queue entry goes at
 * the next sync), so an item never shows twice.
 */
export function mergePendingStockRows(
  serverRows: readonly StockDayRowDto[],
  queued: readonly QueuedMutation[],
): StockRowView[] {
  const known = new Set(serverRows.map((row) => row.ingredient_id));
  const phoneRows = pendingStockRows(queued).filter((row) => !known.has(row.ingredient_id));
  return [...phoneRows, ...serverRows.map((row) => ({ ...row, pending: null, queueId: null }))];
}
