import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Fingerprint, Lock, LogOut } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { AppPressable } from '@/components/ui/AppPressable';
import {
  getRemainingLockoutTime,
  isLockedOut,
  shouldOfferOtpFallback,
} from '@/domain/rules/passcode';
import { mustSignOutAfterWrongPins, wrongPinsLeft } from '@/domain/rules/pin-lock';
import { canUseBiometrics, unlockWithBiometrics } from '@/services/biometrics';
import {
  clearFailedAttempts,
  getFailedAttempts,
  getLastFailedAt,
  recordFailedAttempt,
  verifyPasscode,
} from '@/store/passcode-store';
import { useSessionStore } from '@/store/session-store';
import { authPalette, colors } from '@/lib/theme';

/** Wrong PINs before the first lockout (the passcode rules); from then on "tries left" shows. */
const WRONG_PINS_BEFORE_LOCKOUT = 5;

interface UnlockPanelProps {
  /** Called once, when the PIN or the fingerprint/face matched. */
  onUnlocked: () => void;
}

/**
 * The PIN screen (device bug B1): at launch when a session was found on the phone and a PIN is
 * set, and after 30 minutes away. The fingerprint or face is asked first when the phone has
 * them; the PIN stays the fallback. Lockouts follow the passcode rules (30 s after 5 wrong PINs,
 * then doubling); the 10th wrong PIN signs out, so the next sign-in needs an SMS code. "Forgot
 * PIN" signs out too. Signing out keeps the remembered name for Welcome.
 */
export function UnlockPanel({ onUnlocked }: UnlockPanelProps) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const chefId = useSessionStore((s) => s.chef?.id ?? null);
  const [passcode, setPasscode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [lockoutRemaining, setLockoutRemaining] = useState(0);
  const [biometricsAvailable, setBiometricsAvailable] = useState(false);
  // The PIN field opens the keyboard only when no fingerprint or face prompt is coming.
  const [biometricsChecked, setBiometricsChecked] = useState(false);
  const unlocked = useRef(false);
  // Latest callback, so the effects below do not restart when the parent re-renders.
  const onUnlockedRef = useRef(onUnlocked);
  useEffect(() => {
    onUnlockedRef.current = onUnlocked;
  }, [onUnlocked]);

  const finish = useCallback(async () => {
    if (unlocked.current || !chefId) return;
    unlocked.current = true;
    await clearFailedAttempts(chefId);
    onUnlockedRef.current();
  }, [chefId]);

  const askBiometrics = useCallback(async () => {
    const ok = await unlockWithBiometrics({
      promptMessage: t('security.biometricPrompt'),
      cancelLabel: t('security.usePin'),
      fallbackLabel: t('security.usePin'),
    });
    if (ok) await finish();
  }, [finish, t]);

  // Wrong PINs and lockouts from earlier tries (they survive a restart).
  useEffect(() => {
    if (!chefId) return undefined;
    let active = true;
    void Promise.all([getFailedAttempts(chefId), getLastFailedAt(chefId)]).then(
      ([attempts, lastFailed]) => {
        if (!active) return;
        setFailedAttempts(attempts);
        const now = Date.now();
        if (isLockedOut(attempts, lastFailed, now)) {
          setLockoutRemaining(getRemainingLockoutTime(attempts, lastFailed, now));
        }
      },
    );
    return () => {
      active = false;
    };
  }, [chefId]);

  // The fingerprint or face is asked once, as soon as the panel opens.
  const prompted = useRef(false);
  useEffect(() => {
    let active = true;
    void canUseBiometrics().then((available) => {
      if (!active) return;
      setBiometricsAvailable(available);
      setBiometricsChecked(true);
      if (available && !prompted.current) {
        prompted.current = true;
        void askBiometrics();
      }
    });
    return () => {
      active = false;
    };
  }, [askBiometrics]);

  // Android back does nothing while locked (it would act on the screen under the PIN).
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (lockoutRemaining <= 0) return undefined;
    const timer = setInterval(() => setLockoutRemaining((prev) => Math.max(0, prev - 1)), 1000);
    return () => clearInterval(timer);
  }, [lockoutRemaining]);

  const signOutToWelcome = async (afterWrongPins: boolean) => {
    await useSessionStore.getState().signOut();
    router.replace('/(auth)/welcome');
    if (afterWrongPins) {
      Alert.alert(t('security.pinSignedOutTitle'), t('security.pinSignedOutBody'));
    }
  };

  const handleUnlock = async () => {
    if (!chefId || !passcode.trim() || loading || unlocked.current) return;
    const lastFailed = await getLastFailedAt(chefId);
    if (isLockedOut(failedAttempts, lastFailed, Date.now())) {
      setError(t('security.stillLockedOut'));
      return;
    }
    setError(null);
    setLoading(true);
    try {
      if (await verifyPasscode(chefId, passcode.trim())) {
        await finish();
        return;
      }
      const attempts = await recordFailedAttempt(chefId);
      setFailedAttempts(attempts);
      setPasscode('');
      if (mustSignOutAfterWrongPins(attempts)) {
        await signOutToWelcome(true);
        return;
      }
      const now = Date.now();
      if (isLockedOut(attempts, now, now)) {
        const remaining = getRemainingLockoutTime(attempts, now, now);
        setLockoutRemaining(remaining);
        setError(t('security.tooManyAttempts', { seconds: remaining }));
      } else {
        const attemptsLeft = WRONG_PINS_BEFORE_LOCKOUT - attempts;
        setError(
          attemptsLeft > 0
            ? t('security.incorrectPasscode', { attempts: attemptsLeft })
            : t('security.incorrectPasscode_other'),
        );
      }
    } catch {
      setError(t('security.unlockError'));
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPin = () =>
    Alert.alert(t('security.forgotPasscodeTitle'), t('security.forgotPasscodeMessage'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('security.signOutButton'),
        style: 'destructive',
        onPress: () => void signOutToWelcome(false),
      },
    ]);

  const isDisabled = !passcode.trim() || loading || lockoutRemaining > 0;

  return (
    <KeyboardAvoidingView
      style={[styles.root, { paddingTop: insets.top + 24, paddingBottom: insets.bottom }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={styles.content}>
        <View style={styles.iconContainer}>
          <Lock size={64} color={colors.action} strokeWidth={1.5} />
        </View>

        <Text style={styles.heading} accessibilityRole="header">
          {t('security.unlockTitle')}
        </Text>
        <Text style={styles.sub}>{t('security.unlockSubtitle')}</Text>

        <TextInput
          key={biometricsChecked ? 'pin-ready' : 'pin-wait'}
          keyboardAppearance="dark"
          value={passcode}
          onChangeText={(v) => {
            setPasscode(v.replace(/\D/g, '').slice(0, 6));
            setError(null);
          }}
          placeholder={t('security.enterPasscode')}
          placeholderTextColor={authPalette.muted}
          keyboardType="number-pad"
          maxLength={6}
          secureTextEntry
          autoFocus={biometricsChecked && !biometricsAvailable}
          textAlign="center"
          editable={!loading && lockoutRemaining === 0}
          accessibilityLabel={t('security.passcodeLabel')}
          style={[
            styles.input,
            passcode ? null : styles.inputEmpty,
            error ? styles.inputError : null,
            lockoutRemaining > 0 ? styles.inputDisabled : null,
          ]}
        />

        {error ? (
          <Text style={styles.errorText} accessibilityRole="alert">
            {error}
          </Text>
        ) : null}
        {failedAttempts >= WRONG_PINS_BEFORE_LOCKOUT ? (
          <Text style={styles.triesLeft}>
            {t('security.wrongPinsLeft', { count: wrongPinsLeft(failedAttempts) })}
          </Text>
        ) : null}

        {lockoutRemaining > 0 ? (
          <View style={styles.lockoutBanner}>
            <Text style={styles.lockoutText}>
              {t('security.lockedOut', { seconds: lockoutRemaining })}
            </Text>
            {loading ? <ActivityIndicator size="small" color={colors.action} /> : null}
          </View>
        ) : null}

        <AppPressable
          onPress={() => void handleUnlock()}
          disabled={isDisabled}
          accessibilityRole="button"
          accessibilityLabel={t('security.unlockButton')}
          accessibilityState={{ disabled: isDisabled }}
          style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1, marginTop: 24 })}
        >
          <View style={[styles.btn, isDisabled && styles.btnDisabled]}>
            <Text style={[styles.btnText, isDisabled && styles.btnTextDisabled]}>
              {loading ? t('security.unlocking') : t('security.unlockButton')}
            </Text>
          </View>
        </AppPressable>

        {biometricsAvailable ? (
          <AppPressable
            onPress={() => void askBiometrics()}
            accessibilityRole="button"
            accessibilityLabel={t('security.useBiometrics')}
            style={styles.linkBtn}
          >
            <Fingerprint size={18} color={colors.action} />
            <Text style={styles.biometricText}>{t('security.useBiometrics')}</Text>
          </AppPressable>
        ) : null}

        <AppPressable
          onPress={handleForgotPin}
          accessibilityRole="button"
          accessibilityLabel={t('security.forgotPasscode')}
          style={styles.linkBtn}
        >
          <LogOut size={16} color={authPalette.muted} />
          <Text style={styles.forgotText}>{t('security.forgotPasscode')}</Text>
        </AppPressable>

        {shouldOfferOtpFallback(failedAttempts) ? (
          <Text style={styles.otpHint}>{t('security.otpFallbackHint')}</Text>
        ) : null}
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: authPalette.bg,
  },
  content: {
    flex: 1,
    paddingHorizontal: 24,
    justifyContent: 'center',
  },
  iconContainer: {
    alignSelf: 'center',
    marginBottom: 32,
    padding: 24,
    backgroundColor: authPalette.card,
    borderRadius: 60,
  },
  heading: {
    color: colors.white,
    fontSize: 28,
    fontWeight: '800',
    textAlign: 'center',
    marginBottom: 10,
    letterSpacing: -0.5,
  },
  sub: {
    color: authPalette.muted,
    fontSize: 15,
    textAlign: 'center',
    marginBottom: 32,
    lineHeight: 22,
  },
  input: {
    backgroundColor: authPalette.input,
    color: colors.white,
    fontSize: 32,
    fontWeight: '700',
    borderRadius: 14,
    paddingHorizontal: 18,
    paddingVertical: 20,
    borderWidth: 1.5,
    borderColor: authPalette.inputBorder,
    letterSpacing: 8,
  },
  // The placeholder takes the input's font: keep it small and normally spaced until digits come.
  inputEmpty: {
    fontSize: 16,
    fontWeight: '500',
    letterSpacing: 0,
  },
  inputError: {
    borderColor: authPalette.error,
  },
  inputDisabled: {
    opacity: 0.5,
  },
  errorText: {
    color: authPalette.error,
    fontSize: 13,
    marginTop: 10,
    textAlign: 'center',
  },
  triesLeft: {
    color: authPalette.muted,
    fontSize: 13,
    marginTop: 6,
    textAlign: 'center',
  },
  lockoutBanner: {
    backgroundColor: authPalette.card,
    borderRadius: 12,
    padding: 16,
    marginTop: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  lockoutText: {
    color: colors.action,
    fontSize: 14,
    fontWeight: '600',
  },
  btn: {
    width: '80%',
    alignSelf: 'center',
    backgroundColor: colors.action,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: colors.white,
    paddingVertical: 18,
    alignItems: 'center',
  },
  btnDisabled: {
    backgroundColor: authPalette.card,
    borderColor: authPalette.border,
  },
  btnText: {
    color: colors.black,
    fontWeight: '800',
    fontSize: 17,
    letterSpacing: 0.3,
  },
  btnTextDisabled: {
    color: authPalette.divider,
  },
  linkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 16,
    minHeight: 44,
    paddingHorizontal: 12,
  },
  biometricText: {
    color: colors.action,
    fontSize: 15,
    fontWeight: '700',
  },
  forgotText: {
    color: authPalette.muted,
    fontSize: 15,
    fontWeight: '600',
  },
  otpHint: {
    color: authPalette.muted,
    fontSize: 13,
    textAlign: 'center',
    marginTop: 16,
    fontStyle: 'italic',
  },
});
