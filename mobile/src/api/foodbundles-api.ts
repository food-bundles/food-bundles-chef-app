/**
 * Food Bundles restaurant lookup. The base URL comes from EXPO_FB_BACKEND_API_BASE_URL
 * (`src/api/config.ts`); nothing is called when it is not configured.
 *
 * Note (verified in food-bundles-backend src/routes/userRoute.ts): GET /users/email/:email
 * needs a signed-in user with the `user_lookup` permission, so this unauthenticated lookup
 * is refused (401). See progress.md, Phase 3.
 */
import { FB_API_BASE_URL, isFoodBundlesConfigured } from './config';

export interface RestaurantLookupResult {
  id: string;
  name: string;
  email: string;
  tin: string | null;
  phone: string | null;
  role: string;
}

export interface UserLookupResponse {
  success: boolean;
  data: {
    id: string;
    name?: string;
    email?: string;
    tin?: string;
    phone?: string;
    role?: string;
    userType: 'farmer' | 'restaurant' | 'admin' | 'hotel' | 'aggregator' | 'logistics' | 'trader';
  };
}

/**
 * Look up a user by email on the Food Bundles backend.
 *
 * NOT public (verified round 3): GET /users/email/:email needs a signed-in Food Bundles user
 * with the dashboard `user_lookup` permission (food-bundles-backend src/routes/userRoute.ts).
 * Without that token the test server answers 401 "Unauthorized: No token found", which is
 * reported as LOOKUP_NOT_ALLOWED (it used to be shown as a connection problem).
 * Onboarding no longer calls this.
 *
 * @throws Error with message FB_NOT_CONFIGURED, USER_NOT_FOUND, LOOKUP_NOT_ALLOWED or
 * LOOKUP_FAILED; the HTTP status is on the error's `cause` (the email is never included).
 */
export async function lookupUserByEmail(email: string): Promise<UserLookupResponse> {
  if (!isFoodBundlesConfigured()) throw new Error('FB_NOT_CONFIGURED');
  const response = await fetch(`${FB_API_BASE_URL}/users/email/${encodeURIComponent(email)}`);

  if (!response.ok) {
    // The HTTP status travels on `cause` for debugging; the email is never included.
    const cause = { status: response.status };
    if (response.status === 404) throw new Error('USER_NOT_FOUND', { cause });
    if (response.status === 401 || response.status === 403) {
      throw new Error('LOOKUP_NOT_ALLOWED', { cause });
    }
    throw new Error('LOOKUP_FAILED', { cause });
  }

  return response.json() as Promise<UserLookupResponse>;
}

/**
 * Check if a user lookup result is a restaurant.
 */
export function isRestaurantUser(user: UserLookupResponse['data']): boolean {
  return user.userType === 'restaurant' || user.userType === 'hotel';
}

/**
 * Extract restaurant data from lookup result.
 */
export function toRestaurantData(user: UserLookupResponse['data']): RestaurantLookupResult | null {
  if (!isRestaurantUser(user)) return null;
  return {
    id: user.id,
    name: user.name ?? '',
    email: user.email ?? '',
    tin: user.tin ?? null,
    phone: user.phone ?? null,
    role: user.role ?? user.userType.toUpperCase(),
  };
}
