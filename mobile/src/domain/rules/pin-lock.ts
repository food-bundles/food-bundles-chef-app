/**
 * PIN rules for a returning chef (device bug B1).
 *
 * The PIN (and biometrics) only protect this phone: every server call is still authorised by
 * the session tokens, so the PIN never replaces the server sign-in.
 */

/** Wrong PINs in a row after which the app signs out, so the next sign-in needs an SMS code. */
export const MAX_WRONG_PINS = 10;

/** How a session started: restored at launch, or a sign-in with an SMS code in this run. */
export type SessionStart = 'restored' | 'signed-in';

/** True once MAX_WRONG_PINS wrong PINs were typed in a row. */
export function mustSignOutAfterWrongPins(failedAttempts: number): boolean {
  return Number.isFinite(failedAttempts) && failedAttempts >= MAX_WRONG_PINS;
}

/** Wrong PINs still allowed before that sign-out (between 0 and MAX_WRONG_PINS). */
export function wrongPinsLeft(failedAttempts: number): number {
  if (!Number.isFinite(failedAttempts) || failedAttempts <= 0) return MAX_WRONG_PINS;
  return Math.max(0, MAX_WRONG_PINS - Math.floor(failedAttempts));
}

/** A session found on the phone at launch opens with the PIN screen when a PIN is set. */
export function locksAtLaunch(start: SessionStart | null, hasPin: boolean): boolean {
  return start === 'restored' && hasPin;
}

/**
 * Offer "Set a PIN" after a sign-in with an SMS code: at the end of onboarding, or the first time
 * an existing chef signs in on this phone. Not when a PIN is set, nor after the chef chose Skip
 * on this phone.
 */
export function shouldOfferPin(input: {
  start: SessionStart | null;
  hasPin: boolean;
  skipped: boolean;
}): boolean {
  return input.start === 'signed-in' && !input.hasPin && !input.skipped;
}
