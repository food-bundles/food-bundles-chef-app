import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';
import { saveProfileInBackground } from '@/features/authentication/profile-sync';

const CONSENT_KEY = 'fb.chef.ai_consent_v1';
const DISMISSED_KEY = 'fb.chef.ai_notice_dismissed_v1';
const SPOKEN_REPLIES_KEY = 'fb.chef.ai_spoken_replies';

/** Privacy policy URL from build config (EXPO_PUBLIC_PRIVACY_POLICY_URL); empty when not configured. */
export function privacyPolicyUrl(): string {
  const extra = Constants.expoConfig?.extra as Record<string, unknown> | undefined;
  const url = extra?.privacyPolicyUrl;
  return typeof url === 'string' ? url : '';
}

/**
 * True when the one-time AI notice was accepted on this phone (the key also covers chefs who
 * accepted the earlier per-use notice). The server keeps the same fact
 * (`ai_disclosure_accepted_at`), so a new phone does not ask again.
 */
export async function hasAiConsent(): Promise<boolean> {
  try {
    return (await SecureStore.getItemAsync(CONSENT_KEY)) === 'yes';
  } catch {
    return false;
  }
}

async function storeAccepted(): Promise<void> {
  try {
    await SecureStore.setItemAsync(CONSENT_KEY, 'yes');
  } catch {
    // Not stored locally; the server copy still prevents asking again at the next start.
  }
}

/**
 * The chef tapped Continue on the AI notice. This is the ONLY way to accept it (round 3): the
 * onboarding notice and the notice shown when an AI feature is tapped both call this. Stored on
 * the phone and (best effort) on the server (`ai_disclosure_accepted_at`).
 */
export async function acceptAiNotice(): Promise<void> {
  await storeAccepted();
  // Sent in the background and kept on the phone until the server has it (device bug B2): the
  // chef never waits for the network here.
  saveProfileInBackground({ ai_disclosure_accepted_at: new Date().toISOString() });
}

/**
 * The server says this chef accepted the notice (with Continue, on another phone or before a
 * reinstall). The start gate keeps the same fact on this phone so the AI client does not ask
 * again. This records an earlier acceptance; it never accepts on the chef's behalf.
 */
export async function rememberAcceptanceFromServer(): Promise<void> {
  await storeAccepted();
}

/** The chef chose "Not now": the start gate stops showing the notice; AI features still ask. */
export async function recordAiNoticeDismissed(): Promise<void> {
  try {
    await SecureStore.setItemAsync(DISMISSED_KEY, 'yes');
  } catch {
    // Not stored: the notice is shown again at the next start, which is harmless.
  }
}

/** True when the chef dismissed the notice with "Not now" on this phone. */
export async function hasAiNoticeDismissed(): Promise<boolean> {
  try {
    return (await SecureStore.getItemAsync(DISMISSED_KEY)) === 'yes';
  } catch {
    return false;
  }
}

export async function getSpokenReplies(): Promise<boolean> {
  try {
    return (await SecureStore.getItemAsync(SPOKEN_REPLIES_KEY)) === 'on';
  } catch {
    return false;
  }
}

export async function setSpokenReplies(on: boolean): Promise<void> {
  try {
    await SecureStore.setItemAsync(SPOKEN_REPLIES_KEY, on ? 'on' : 'off');
  } catch {
    // Preference not saved; the toggle simply resets next launch.
  }
}
