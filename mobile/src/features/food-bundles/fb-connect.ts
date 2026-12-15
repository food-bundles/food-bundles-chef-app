/**
 * Pure rules for connecting the chef to a restaurant's Food Bundles account.
 *
 * The restaurant owner adds the chef as an affiliate in Food Bundles (POST
 * /affiliators/manage on their side); the chef then signs in with that account here.
 * A chef who holds the restaurant's own account may also sign in with it.
 */

/** Roles that can order for a restaurant through /mobile/restaurant/*. */
const RESTAURANT_ROLES = ['RESTAURANT', 'HOTEL'] as const;
const AFFILIATOR = 'AFFILIATOR';

/** Affiliate permission needed to place orders (config/affiliator-permissions.ts). */
export const FB_PERMISSION_PLACE_ORDERS = 'orders.place';

/** What to do after a successful Food Bundles sign-in. */
export type FbConnectStep =
  /** Signed in as an affiliate: read the restaurant from the affiliate profile. */
  | 'affiliate'
  /** The person has an affiliate role that is not active: switch to it first. */
  | 'switch_to_affiliate'
  /** Signed in with the restaurant's (or hotel's) own account. */
  | 'restaurant'
  /** No role that can order for a restaurant: ask the restaurant to add the chef. */
  | 'not_affiliate';

/**
 * Decide the next step from the active role and the person's other roles.
 * An affiliate role wins over a restaurant role, because that is the account the
 * restaurant made for the chef.
 */
export function fbConnectStep(activeRole: string, roles: readonly string[]): FbConnectStep {
  if (activeRole === AFFILIATOR) return 'affiliate';
  if (roles.includes(AFFILIATOR)) return 'switch_to_affiliate';
  if ((RESTAURANT_ROLES as readonly string[]).includes(activeRole)) return 'restaurant';
  return 'not_affiliate';
}

/** The connection kind stored with the session. */
export type FbLinkKind = 'affiliate' | 'restaurant';

/**
 * Whether this connection may place orders. A restaurant account always may; an
 * affiliate needs the `orders.place` permission from the restaurant.
 */
export function fbCanPlaceOrders(kind: FbLinkKind, permissions: readonly string[]): boolean {
  return kind === 'restaurant' || permissions.includes(FB_PERMISSION_PLACE_ORDERS);
}

/** Where the chef stands with ordering on Food Bundles. */
export type FbSetupState =
  /** EXPO_FB_BACKEND_API_BASE_URL is empty in this build. */
  | 'not_configured'
  /** The last connection ended (401 or expired token): sign in again. */
  | 'expired'
  /** No connection yet: the "Set up ordering" choices. */
  | 'not_connected'
  /** Connected as an affiliate without the orders.place permission. */
  | 'no_order_permission'
  | 'ready';

/**
 * Decide the setup state. The requisition's Order button opens the send screen only when
 * this is 'ready'; otherwise it opens Set up ordering.
 */
export function fbSetupState(
  configured: boolean,
  link: { kind: FbLinkKind; permissions: readonly string[] } | null,
  expired: boolean,
): FbSetupState {
  if (!configured) return 'not_configured';
  if (!link) return expired ? 'expired' : 'not_connected';
  return fbCanPlaceOrders(link.kind, link.permissions) ? 'ready' : 'no_order_permission';
}
