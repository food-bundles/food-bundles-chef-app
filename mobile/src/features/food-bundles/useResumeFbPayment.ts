/**
 * Resume a Food Bundles payment after the app was killed mid-payment (feedback round 3, R5):
 * once per app start, when the app screens are ready, the order whose payment was being waited
 * for (`fb-pending-payment`) is opened again, so it keeps being checked. Only for the same
 * Food Bundles account that placed it.
 */
import { useEffect } from 'react';
import { router } from 'expo-router';
import { readFbPendingPayment } from './fb-pending-payment';
import { useFbSessionStore } from './fb-session';

let resumedThisStart = false;

/** Call from the signed-in app layout once kitchens are loaded (`ready`). */
export function useResumeFbPayment(ready: boolean): void {
  const hasHydrated = useFbSessionStore((s) => s.hasHydrated);
  const hydrate = useFbSessionStore((s) => s.hydrate);
  const accountId = useFbSessionStore((s) => s.link?.accountId ?? null);

  useEffect(() => {
    if (!hasHydrated) void hydrate();
  }, [hasHydrated, hydrate]);

  useEffect(() => {
    if (!ready || !hasHydrated || resumedThisStart) return;
    resumedThisStart = true;
    if (!accountId) return;
    void readFbPendingPayment().then((pending) => {
      if (!pending || pending.accountId !== accountId) return;
      router.push({
        pathname: '/(app)/food-bundles/order/[id]',
        params: { id: pending.orderId, kind: pending.kind },
      });
    });
  }, [ready, hasHydrated, accountId]);
}
