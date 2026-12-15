import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';

const CONSENT_KEY = 'fb.chef.ai_consent_v1';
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

/**
 * Remember on this phone that the AI notice was accepted.
 *
 * Round 3 (R2): AI is always on. There is no per-use consent prompt and no switch any more;
 * the notice is shown once (onboarding / start gate) and the privacy policy stays in Settings.
 */
export async function recordAiNoticeAccepted(): Promise<void> {
  try {
    await SecureStore.setItemAsync(CONSENT_KEY, 'yes');
  } catch {
    // Not stored locally; the server copy still prevents asking again.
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
