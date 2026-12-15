/**
 * The Food Bundles payment the chef is waiting for (feedback round 3, R5). Saved when an order
 * is placed with a payment that is not finished yet (Mobile Money prompt, card page), so that
 * if the app is killed mid-payment the next launch opens the order again and keeps checking.
 * Ids and the shown amount only: no token, no phone number, no card data.
 */
import { z } from 'zod';
import { persistStorage } from '@/lib/persist-storage';

const KEY = 'fb.payment.pending';

const pendingSchema = z.object({
  orderId: z.string().min(1),
  /** The Food Bundles account that placed it (another account must not resume it). */
  accountId: z.string().min(1),
  orderNumber: z.string(),
  kind: z.enum(['momo', 'card', 'wallet', 'voucher', 'bank', 'other']),
  startedAt: z.number(),
});

export type FbPendingPayment = z.infer<typeof pendingSchema>;

/** The pending payment, or null (none, unreadable, or older than a day). */
export async function readFbPendingPayment(
  nowMs: number = Date.now(),
): Promise<FbPendingPayment | null> {
  try {
    const raw = await persistStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = pendingSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) return null;
    // A day later the order list says it all: stop reopening it at launch.
    if (nowMs - parsed.data.startedAt > 24 * 60 * 60 * 1000) {
      await clearFbPendingPayment();
      return null;
    }
    return parsed.data;
  } catch {
    return null;
  }
}

/** Remember the payment being waited for (`startedAt` defaults to now). Never throws. */
export async function saveFbPendingPayment(
  pending: Omit<FbPendingPayment, 'startedAt'> & { startedAt?: number },
): Promise<void> {
  try {
    const value = { ...pending, startedAt: pending.startedAt ?? Date.now() };
    await persistStorage.setItem(KEY, JSON.stringify(pendingSchema.parse(value)));
  } catch {
    // Not saved: after a restart the order is still in Orders.
  }
}

/** Forget it (paid, failed, or the chef closed it). Never throws. */
export async function clearFbPendingPayment(): Promise<void> {
  try {
    await persistStorage.removeItem(KEY);
  } catch {
    // Nothing to clear.
  }
}
