import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import { mutationQueueRepo } from '@/data/service-container';
import { useKitchenStore } from '@/store/kitchen-store';
import { flushPendingMutations } from '@/services/sync/sync-service';
import { queuedOutcome } from '@/services/sync/queued-outcome';
import { API_BASE_URL } from '@/api/config';
import { appClientHeaders } from '@/lib/app-client';

export type SyncPhase = 'idle' | 'pending' | 'syncing' | 'failed' | 'conflict';

export interface SyncStatus {
  phase: SyncPhase;
  pendingCount: number;
  failedCount: number;
  /** Manually trigger a sync flush. */
  sync: () => Promise<void>;
  /** Refresh counts from the DB without flushing. */
  refresh: () => Promise<void>;
}

interface QueueCounts {
  /** Kitchen the counts belong to (counts of another kitchen are never shown). */
  kitchenId: string;
  pending: number;
  failed: number;
}

/** Attempt a fetch to the backend base URL to check connectivity. */
export async function isReachable(): Promise<boolean> {
  try {
    const res = await fetch(`${API_BASE_URL}/health`, {
      method: 'HEAD',
      headers: appClientHeaders(),
      signal: AbortSignal.timeout(4000),
    });
    return res.ok || res.status < 500;
  } catch {
    return false;
  }
}

async function readCounts(kitchenId: string): Promise<QueueCounts> {
  const [pending, failed] = await Promise.all([
    mutationQueueRepo.listPending(kitchenId),
    mutationQueueRepo.listFailed(kitchenId),
  ]);
  // A change that failed only for lack of a connection is still waiting: it is sent again at
  // the next flush (device bug B3), so it counts as pending and keeps the 60 s flush running.
  const waiting = failed.filter((m) => queuedOutcome(m) === 'queued').length;
  return { kitchenId, pending: pending.length + waiting, failed: failed.length - waiting };
}

/**
 * Polls the local mutation queue and auto-flushes to the backend when online.
 *
 * Auto-flush triggers:
 * - App foreground transition (AppState active)
 * - Every 60 seconds while app is active and there are pending mutations
 */
export function useSyncStatus(): SyncStatus {
  const activeKitchen = useKitchenStore((s) => s.activeKitchen);
  const kitchenId = activeKitchen?.id ?? '';

  const [counts, setCounts] = useState<QueueCounts | null>(null);
  const [syncing, setSyncing] = useState(false);
  const isSyncing = useRef(false);

  const refresh = useCallback(async () => {
    if (!kitchenId) return;
    try {
      setCounts(await readCounts(kitchenId));
    } catch {
      // DB not yet initialized — counts stay as they are.
    }
  }, [kitchenId]);

  const sync = useCallback(async () => {
    if (isSyncing.current || !kitchenId) return;
    isSyncing.current = true;
    setSyncing(true);
    try {
      if (await isReachable()) await flushPendingMutations(kitchenId);
    } finally {
      isSyncing.current = false;
      setSyncing(false);
      await refresh();
    }
  }, [kitchenId, refresh]);

  // Load counts on mount and whenever the kitchen changes. Changes already waiting (kept at a
  // sign-out and resumed at this sign-in, or left from an earlier session) are sent at once
  // instead of after a minute (UI feedback, 28 Dec: commands showed zero after signing in).
  useEffect(() => {
    if (!kitchenId) return;
    let active = true;
    readCounts(kitchenId)
      .then((next) => {
        if (!active) return;
        setCounts(next);
        if (next.pending > 0) void sync();
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
    // `sync` changes with the kitchen only, so this still runs once per kitchen.
  }, [kitchenId, sync]);

  // Auto-flush when app comes to foreground
  useEffect(() => {
    const handler = (next: AppStateStatus) => {
      if (next === 'active') void sync();
    };
    const sub = AppState.addEventListener('change', handler);
    return () => sub.remove();
  }, [sync]);

  const current = counts !== null && counts.kitchenId === kitchenId;
  const pendingCount = current ? counts.pending : 0;
  const failedCount = current ? counts.failed : 0;

  // Periodic flush every 60 seconds while pending mutations exist
  useEffect(() => {
    if (pendingCount === 0) return;
    const id = setInterval(() => void sync(), 60_000);
    return () => clearInterval(id);
  }, [pendingCount, sync]);

  const phase: SyncPhase = syncing ? 'syncing' : failedCount > 0 ? 'failed' : pendingCount > 0 ? 'pending' : 'idle';
  return { phase, pendingCount, failedCount, sync, refresh };
}
