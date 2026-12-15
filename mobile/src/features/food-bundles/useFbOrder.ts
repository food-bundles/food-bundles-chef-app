/**
 * One Food Bundles order and its payment (feedback round 3, R5).
 *
 * The order (lines, link, address) is read from `GET /orders/:id`, which works for owner and
 * affiliate accounts. While the payment is waiting it is checked about every 5 s for up to
 * about 3 minutes: an owner account polls the light status endpoint; an affiliate polls the
 * order itself, because Food Bundles' status endpoint refuses affiliates (403, listed as FB work).
 * After that the chef checks again by hand ("I paid, check again").
 */
import { useCallback, useEffect, useState } from 'react';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import {
  fbCheckoutStatus,
  fbGetOrder,
  fbListOrdersPage,
  type FbOrderDetail,
} from '@/api/fb-client';
import {
  FB_POLL_INTERVAL_MS,
  FB_POLL_MAX_MS,
  fbPaymentPhase,
  fbShouldPoll,
  type FbPaymentPhase,
} from '@/domain/calculations/fb-payment';
import { useFbSessionStore } from './fb-session';

export interface FbOrderState {
  order: FbOrderDetail | undefined;
  /** Latest payment and order status (from polling, else from the order). */
  paymentStatus: string | null;
  orderStatus: string | null;
  phase: FbPaymentPhase | null;
  isLoading: boolean;
  error: unknown;
  /** True while automatic checks run (stops after about 3 minutes). */
  polling: boolean;
  /** "I paid, check again": check now and restart the automatic checks. */
  checkAgain: () => void;
  checking: boolean;
}

/**
 * Load an order and follow its payment. `startedAt` is when the payment started (from the
 * stored pending payment after a restart), so the 3-minute window is not restarted by a reopen.
 */
export function useFbOrder(orderId: string, startedAt: number | null): FbOrderState {
  const link = useFbSessionStore((s) => s.link);
  const handleError = useFbSessionStore((s) => s.handleError);
  const token = link?.token ?? '';
  const isOwner = link?.kind === 'restaurant';
  // The 3-minute window starts when the payment started (stored, so a reopen after a restart
  // does not restart it), when the screen opened, or when the chef taps "check again".
  const [mountedAt] = useState(() => Date.now());
  const [manualStart, setManualStart] = useState<number | null>(null);
  const windowStart = manualStart ?? startedAt ?? mountedAt;
  const [windowEnded, setWindowEnded] = useState(false);
  useEffect(() => {
    const timer = setTimeout(
      () => setWindowEnded(true),
      Math.max(0, windowStart + FB_POLL_MAX_MS - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [windowStart]);

  const orderQuery = useQuery({
    queryKey: ['fb', 'order', link?.accountId ?? '', orderId],
    enabled: Boolean(token && orderId),
    queryFn: async () => {
      try {
        return await fbGetOrder(token, orderId);
      } catch (e) {
        await handleError(e);
        throw e;
      }
    },
    // An affiliate follows the payment through the order itself.
    refetchInterval: (query) => {
      if (isOwner || !query.state.data) return false;
      const phase = fbPaymentPhase(query.state.data.paymentStatus, query.state.data.status);
      return fbShouldPoll(phase, windowStart, Date.now()) ? FB_POLL_INTERVAL_MS : false;
    },
  });

  const order = orderQuery.data;
  const orderPhase = order ? fbPaymentPhase(order.paymentStatus, order.status) : null;

  const statusQuery = useQuery({
    queryKey: ['fb', 'order-status', link?.accountId ?? '', orderId],
    // Owner only, and only while the order says the payment is waiting.
    enabled: Boolean(token && orderId && isOwner && orderPhase === 'waiting'),
    queryFn: async () => {
      try {
        return await fbCheckoutStatus(token, orderId);
      } catch (e) {
        await handleError(e);
        throw e;
      }
    },
    refetchInterval: (query) => {
      const s = query.state.data;
      const phase = s ? fbPaymentPhase(s.paymentStatus, s.orderStatus) : 'waiting';
      return fbShouldPoll(phase, windowStart, Date.now()) ? FB_POLL_INTERVAL_MS : false;
    },
  });

  const status = statusQuery.data;
  const paymentStatus = status?.paymentStatus ?? order?.paymentStatus ?? null;
  const orderStatus = status?.orderStatus ?? order?.status ?? null;
  const phase = paymentStatus ? fbPaymentPhase(paymentStatus, orderStatus ?? undefined) : null;
  const polling = phase === 'waiting' && !windowEnded;

  const { refetch: refetchOrder } = orderQuery;
  const { refetch: refetchStatus } = statusQuery;
  const checkAgain = useCallback(() => {
    setManualStart(Date.now());
    setWindowEnded(false);
    void refetchOrder();
    if (isOwner) void refetchStatus();
  }, [isOwner, refetchOrder, refetchStatus]);

  return {
    order,
    paymentStatus,
    orderStatus,
    phase,
    isLoading: orderQuery.isLoading,
    error: orderQuery.error,
    polling,
    checkAgain,
    checking: orderQuery.isFetching || statusQuery.isFetching,
  };
}

/** The connected account's Food Bundles orders, newest first, 20 per page. */
export function useFbOrders() {
  const link = useFbSessionStore((s) => s.link);
  const handleError = useFbSessionStore((s) => s.handleError);
  const token = link?.token ?? '';
  return useInfiniteQuery({
    queryKey: ['fb', 'orders', link?.accountId ?? ''],
    enabled: Boolean(token),
    initialPageParam: 1,
    queryFn: async ({ pageParam }) => {
      try {
        return await fbListOrdersPage(token, pageParam);
      } catch (e) {
        await handleError(e);
        throw e;
      }
    },
    getNextPageParam: (last, pages) => (last.hasMore ? pages.length + 1 : undefined),
  });
}
