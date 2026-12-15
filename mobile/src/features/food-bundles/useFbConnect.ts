import { useMutation } from '@tanstack/react-query';
import {
  fbAffiliateAccount,
  fbLogin,
  fbSwitchRole,
  fbVerifyOtp,
  type FbSession,
} from '@/api/fb-client';
import { updateProfile } from '@/api/auth-api';
import { fbConnectStep } from './fb-connect';
import { useFbSessionStore, type FbLink } from './fb-session';

export type FbConnectResult =
  /** `restaurantId` is the Food Bundles restaurant id, saved on the chef profile only. */
  | { status: 'connected'; link: FbLink; restaurantId: string }
  /** Signed in, but the account cannot order for a restaurant. Nothing is saved. */
  | { status: 'not_affiliate' };

/** Turn a Food Bundles session into a connection (switching to the affiliate role if needed). */
export async function linkFor(session: FbSession): Promise<FbConnectResult> {
  const step = fbConnectStep(session.role, session.roles);
  if (step === 'not_affiliate') return { status: 'not_affiliate' };
  if (step === 'switch_to_affiliate') {
    return linkFor(await fbSwitchRole(session.token, 'AFFILIATOR'));
  }
  if (step === 'restaurant') {
    // For a restaurant account the signed-in id is the restaurant's id.
    return {
      status: 'connected',
      restaurantId: session.accountId,
      link: {
        token: session.token,
        accountId: session.accountId,
        kind: 'restaurant',
        restaurantName: session.name ?? '',
        permissions: [],
        role: session.role,
        // A restaurant account's own profile says its customer type (null = none).
        customerTypeId: session.customerTypeId ?? null,
      },
    };
  }
  const account = await fbAffiliateAccount(session.token, session.accountId);
  return {
    status: 'connected',
    restaurantId: account.restaurantId,
    link: {
      token: session.token,
      accountId: session.accountId,
      kind: 'affiliate',
      restaurantName: account.restaurantName,
      permissions: account.permissions,
      // The restaurant's customer type is not visible to an affiliate: left unknown.
    },
  };
}

/** Remember the identifier the chef signed in with (to prefill "sign in again"). */
export function withIdentifier(result: FbConnectResult, identifier: string): FbConnectResult {
  if (result.status !== 'connected') return result;
  return { ...result, link: { ...result.link, identifier } };
}

/**
 * Save a connection: the token in secure storage, the restaurant (name and id) on the
 * chef's profile. The profile update is best effort (offline keeps the connection).
 */
async function keep(result: FbConnectResult, save: (link: FbLink) => Promise<void>) {
  if (result.status !== 'connected') return result;
  await save(result.link);
  if (result.link.restaurantName) {
    try {
      await updateProfile({
        restaurant_id: result.restaurantId,
        restaurant_name: result.link.restaurantName,
      });
    } catch {
      // The connection itself is saved; the profile label is refreshed on the next connect.
    }
  }
  return result;
}

/**
 * Sign in to Food Bundles and connect the restaurant account. The password is only
 * sent to Food Bundles and never kept. On success the token is saved in secure
 * storage and the restaurant (name and id) is recorded on the chef's profile.
 */
export function useFbConnect() {
  const save = useFbSessionStore((s) => s.save);
  return useMutation({
    mutationFn: async (input: { identifier: string; password: string }) =>
      keep(
        withIdentifier(
          await linkFor(await fbLogin(input.identifier, input.password)),
          input.identifier,
        ),
        save,
      ),
  });
}

/**
 * Verify a new restaurant's phone with the code Food Bundles sent, then connect it
 * like a sign-in (the verify reply carries the token).
 */
export function useFbVerifyAndConnect() {
  const save = useFbSessionStore((s) => s.save);
  return useMutation({
    mutationFn: async (input: { phone: string; otp: string; restaurantName: string }) => {
      const session = await fbVerifyOtp(input.phone, input.otp);
      const result = await linkFor({ ...session, name: session.name ?? input.restaurantName });
      return keep(withIdentifier(result, input.phone), save);
    },
  });
}
