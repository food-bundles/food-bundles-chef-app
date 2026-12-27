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

/**
 * The queue of changes waiting to be sent. Security hardening S4: every read and every new
 * change belongs to the signed-in chef (`queue-owner.ts`); nothing is shown, sent or added while
 * nobody is signed in.
 */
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
  /**
   * Security hardening S4: the chef signed out and kept their unsent changes ("Keep them for
   * me"). They stay hidden until that chef signs in again, and are deleted 30 days after
   * `keptAt` (ISO time) by {@link purgeKeptBefore}.
   */
  keepForLater(chefId: string, keptAt: string): Promise<void>;
  /** The chef signed in again: their kept changes are shown and sent again. */
  resumeKept(chefId: string): Promise<void>;
  /** "Delete them" or "Remove this account from this device": every change of this chef goes. */
  deleteForChef(chefId: string): Promise<number>;
  /** Delete the changes kept before `cutoff` (ISO time); their chef never came back. */
  purgeKeptBefore(cutoff: string): Promise<number>;
  /** How many changes of this chef are on the phone (kept ones included). */
  countForChef(chefId: string): Promise<number>;
  /**
   * Changes queued by app versions before S4 carry no chef: those of these kitchens become the
   * signed-in chef's. Pass only the kitchens the server has just listed for the signed-in chef,
   * so another chef's old changes are never shown or sent.
   * @returns How many changes were taken over.
   */
  adoptUnowned(kitchenIds: readonly string[]): Promise<number>;
}
