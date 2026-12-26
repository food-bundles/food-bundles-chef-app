/**
 * What the screen after the sign-in code says (device bug B1): "Create your profile" for a new
 * account, "Welcome back, Aline" for a returning chef. The server tells which (is_new_account)
 * only after a correct code, so the sign-in screens never reveal whether a number has an account.
 * Kept in memory for this run of the app only.
 */
import { create } from 'zustand';
import { firstNameOf } from './remembered-chef';

/** The greeting after a verified sign-in. */
export type SignInGreeting =
  { kind: 'new-account' } | { kind: 'returning'; firstName: string | null };

/**
 * The greeting for a verified sign-in.
 *
 * @param isNewAccount the server's `is_new_account`; older servers omit it, and then a profile
 *   without a name counts as new (it still has to be created).
 * @param name the name saved on the profile, if any.
 */
export function greetingFor(
  isNewAccount: boolean | undefined,
  name: string | null | undefined,
): SignInGreeting {
  const firstName = firstNameOf(name);
  const newAccount = isNewAccount ?? firstName === null;
  return newAccount ? { kind: 'new-account' } : { kind: 'returning', firstName };
}

interface SignInGreetingState {
  greeting: SignInGreeting | null;
  show: (greeting: SignInGreeting) => void;
  clear: () => void;
}

/** The greeting waiting to be shown (null when none). */
export const useSignInGreeting = create<SignInGreetingState>()((set) => ({
  greeting: null,
  show: (greeting) => set({ greeting }),
  clear: () => set({ greeting: null }),
}));
