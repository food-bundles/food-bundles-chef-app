/**
 * Fingerprint or face unlock (device bug B1), through expo-local-authentication.
 *
 * Biometrics only open the app on this phone, like the PIN they stand in for; the PIN stays the
 * fallback. Every call is wrapped: a missing native module, no hardware or any error means "not
 * available", never a crash.
 */
import * as LocalAuthentication from 'expo-local-authentication';

/** True when the phone has a fingerprint or face sensor with at least one enrolled. */
export async function canUseBiometrics(): Promise<boolean> {
  try {
    const [hardware, enrolled] = await Promise.all([
      LocalAuthentication.hasHardwareAsync(),
      LocalAuthentication.isEnrolledAsync(),
    ]);
    return hardware && enrolled;
  } catch {
    return false;
  }
}

/** Labels of the system prompt (translated by the caller). */
export interface BiometricPromptLabels {
  promptMessage: string;
  cancelLabel: string;
  /** iOS: the button shown after failed attempts; it returns to the PIN. */
  fallbackLabel: string;
}

/**
 * Ask for the fingerprint or face. True only on success; a cancel, a failure, a lockout or an
 * error give false (the PIN is then asked). The phone's own passcode is never offered instead,
 * so only the app's PIN can stand in for biometrics.
 */
export async function unlockWithBiometrics(labels: BiometricPromptLabels): Promise<boolean> {
  try {
    const result = await LocalAuthentication.authenticateAsync({
      promptMessage: labels.promptMessage,
      cancelLabel: labels.cancelLabel,
      fallbackLabel: labels.fallbackLabel,
      disableDeviceFallback: true,
    });
    return result.success;
  } catch {
    return false;
  }
}
