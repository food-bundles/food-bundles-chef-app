export type MutationStatus = 'pending' | 'syncing' | 'failed' | 'conflict';

export type MutationOperation =
  | 'kitchen.create'
  | 'kitchen.update'
  | 'kitchen.archive'
  | 'stock.update_quantity'
  | 'stock.update_daily_use'
  | 'sales.create'
  | 'order.submit'
  | 'order.cancel'
  | 'delivery.start'
  | 'delivery.complete'
  | 'delivery.update_line_item'
  // Phase 9: commands and counts work offline during service.
  | 'command.create'
  | 'command.action'
  | 'stock.count'
  // Round 3: a stock item added offline (the phone chooses its id) with its opening quantity.
  | 'stock.create_item';

export interface QueuedMutation {
  id: string;
  kitchenId: string;
  operation: MutationOperation;
  payload: Record<string, unknown>;
  status: MutationStatus;
  retryCount: number;
  lastError?: string;
  createdAt: string;
  updatedAt: string;
}

/** `lastError` of a change whose send got no answer from the server (no connection, timeout, 5xx). */
export const NETWORK_ERROR = 'network_error';

export interface MutationQueueRepository {
  enqueue(mutation: Omit<QueuedMutation, 'id' | 'status' | 'retryCount' | 'createdAt' | 'updatedAt'>): Promise<QueuedMutation>;
  listPending(kitchenId?: string): Promise<QueuedMutation[]>;
  listFailed(kitchenId?: string): Promise<QueuedMutation[]>;
  /** Every change still in the queue for one kitchen, whatever its status (oldest first). */
  listForKitchen(kitchenId: string): Promise<QueuedMutation[]>;
  /**
   * Put changes that never got a server answer back in line (device bug B3): `failed` with
   * {@link NETWORK_ERROR}, and `syncing` ones last touched before `staleBefore` (an app closed
   * mid-send). The server skips replays, so sending them again is safe.
   * @returns How many changes were put back.
   */
  requeueRetryable(kitchenId: string, staleBefore: string): Promise<number>;
  /** Put one change back in line (the chef tapped "Try again" on a refused item). */
  requeue(id: string): Promise<void>;
  markSyncing(id: string): Promise<void>;
  markFailed(id: string, error: string): Promise<void>;
  markConflict(id: string, error: string): Promise<void>;
  delete(id: string): Promise<void>;
  countPending(kitchenId: string): Promise<number>;
}
