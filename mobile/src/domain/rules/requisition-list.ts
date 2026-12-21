/**
 * My requisitions (device test, session 7): every requisition the chef shared or ordered, newest
 * first, with how it was sent and where it stands. Pure helpers for the list rows.
 */

/** Translation key for how the requisition was sent (backend `route`). */
export function requisitionRouteKey(route: string | null | undefined): string {
  switch (route) {
    case 'whatsapp':
      return 'reqList.route.shared';
    case 'pay':
      return 'reqList.route.pay';
    case 'restaurant':
      return 'reqList.route.restaurant';
    default:
      return 'reqList.route.other';
  }
}

const ORDER_STATUSES = [
  'draft',
  'submitted',
  'confirmed',
  'out_for_delivery',
  'delivered',
  'cancelled',
] as const;

/**
 * Translation key for the chef-side status. A saved requisition is "confirmed" on the chef
 * backend: for the chef that means "waiting for delivery".
 */
export function requisitionStatusKey(status: string): string {
  if (status === 'confirmed' || status === 'submitted') return 'reqList.status.waiting';
  return (ORDER_STATUSES as readonly string[]).includes(status)
    ? `reqList.status.${status}`
    : 'reqList.status.unknown';
}

/** Tone of the status pill (also said in words, never by colour alone). */
export function requisitionStatusTone(status: string): 'good' | 'info' | 'muted' {
  if (status === 'delivered') return 'good';
  if (status === 'cancelled' || status === 'draft') return 'muted';
  return 'info';
}

/** Newest first (by creation time; unparsable dates last). */
export function sortNewestFirst<T extends { created_at: string }>(items: readonly T[]): T[] {
  const time = (s: string) => {
    const n = Date.parse(s);
    return Number.isNaN(n) ? -Infinity : n;
  };
  return [...items].sort((a, b) => time(b.created_at) - time(a.created_at));
}
