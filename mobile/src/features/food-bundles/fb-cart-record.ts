/**
 * The Food Bundles cart lines this app added, per Food Bundles account (feedback round 3,
 * R4). Food Bundles does not say who added a cart line, and a restaurant's cart is shared
 * with its affiliates, so this record is how the app knows which lines are its own (see
 * `planFbCartSync`). Product and cart-line ids with quantities only: no token, no price.
 */
import { z } from 'zod';
import { persistStorage } from '@/lib/persist-storage';
import type { FbCartRecordEntry } from '@/domain/calculations/fb-cart';

const recordSchema = z.array(
  z.object({ productId: z.string(), cartItemId: z.string(), quantity: z.number() }),
);

const keyFor = (accountId: string) => `fb.cart.record.${accountId}`;

/** The lines this app added to the account's cart (empty when unknown). */
export async function readFbCartRecord(accountId: string): Promise<FbCartRecordEntry[]> {
  try {
    const raw = await persistStorage.getItem(keyFor(accountId));
    if (!raw) return [];
    const parsed = recordSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : [];
  } catch {
    return [];
  }
}

/** Replace the record (after the cart was brought up to date, or after an order). */
export async function writeFbCartRecord(
  accountId: string,
  record: readonly FbCartRecordEntry[],
): Promise<void> {
  try {
    if (record.length === 0) await persistStorage.removeItem(keyFor(accountId));
    else await persistStorage.setItem(keyFor(accountId), JSON.stringify(record));
  } catch {
    // Not saved: the next sync treats these lines as foreign and leaves them alone.
  }
}
