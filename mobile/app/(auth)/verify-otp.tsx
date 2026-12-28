import { View, Text, KeyboardAvoidingView, ScrollView, StyleSheet } from 'react-native';
import { PlainTextInput } from '@/components/ui/PlainTextInput';
import { AppPressable } from '@/components/ui/AppPressable';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChevronLeft } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { verifyOtp, getMe, requestOtp, updateProfile } from '@/api/auth-api';
import {
  otpSentKey,
  parseOtpChannels,
  resendSecondsLeft,
  type OtpChannel,
} from '@/domain/rules/otp-resend';
import { ApiError } from '@/api/errors';
import { greetingFor, useSignInGreeting } from '@/features/authentication/sign-in-greeting';
import { useSessionStore } from '@/store/session-store';
import { authPalette, colors } from '@/lib/theme';
import * as SecureStore from 'expo-secure-store';

async function tryRegisterPushToken(): Promise<void> {
  // Push token registration disabled until Firebase is configured
}

const SECURE_COUNTRY_KEY = 'fb.chef.pending_country';

/** The current time (outside the component, so renders stay pure). */
function nowMs(): number {
  return Date.now();
}

export default function VerifyOtpScreen() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const {
    phone,
    countryIso,
    channels: channelsParam,
    recent,
    smsFailed: smsFailedParam,
  } = useLocalSearchParams<{
    phone: string;
    countryIso?: string;
    channels?: string;
    recent?: string;
    /** "1": the SMS could not be sent; an account with an email got the code there. */
    smsFailed?: string;
  }>();
  const signIn = useSessionStore((s) => s.signIn);
  const [otp, setOtp] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [channels, setChannels] = useState<OtpChannel[]>(() => parseOtpChannels(channelsParam));
  // The server answers the same for every number when the SMS fails (device bug B1): the code
  // went to the account's email if it has one, so the chef can still enter it here.
  const [smsFailed, setSmsFailed] = useState(() => smsFailedParam === '1');
  // The code was just sent (or less than a minute ago): Resend waits for the cooldown.
  const [sentAt, setSentAt] = useState<number>(() => nowMs());
  const [secondsLeft, setSecondsLeft] = useState(() => resendSecondsLeft(sentAt, sentAt));
  const [resending, setResending] = useState(false);
  const resendingRef = useRef(false);
  const [notice, setNotice] = useState<string | null>(() =>
    recent === '1' ? t('auth.recentCode') : null,
  );

  useEffect(() => {
    const tick = () => setSecondsLeft(resendSecondsLeft(sentAt, nowMs()));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [sentAt]);

  const handleResend = async () => {
    if (resendingRef.current || secondsLeft > 0 || !phone) return;
    resendingRef.current = true;
    setResending(true);
    setError(null);
    setNotice(null);
    try {
      const sent = await requestOtp({ phone_number: phone });
      setChannels(parseOtpChannels(sent.channels));
      setSmsFailed(false);
      setSentAt(nowMs());
      setOtp('');
      setNotice(t('auth.newCodeSent'));
    } catch (err) {
      if (err instanceof ApiError && err.errorCode === 'OTP_RESEND_COOLDOWN') {
        setSentAt(nowMs());
        setError(t('auth.resendWait'));
      } else if (err instanceof ApiError && err.errorCode === 'OTP_DELIVERY_FAILED') {
        // A new code exists (emailed if the account has an email); the usual wait applies.
        setSmsFailed(true);
        setSentAt(nowMs());
        setOtp('');
      } else if (err instanceof ApiError && err.kind === 'transport') {
        setError(t('auth.noConnectionCheck'));
      } else {
        setError(t('auth.sendCodeError'));
      }
    } finally {
      resendingRef.current = false;
      setResending(false);
    }
  };

  const isValid = otp.length === 6;

  const handleVerify = async () => {
    if (!isValid) return;
    setError(null);
    setLoading(true);
    try {
      const tokens = await verifyOtp({ phone_number: phone ?? '', code: otp });
      // A server that sends no refresh token still signs the chef in (security hardening S9).
      const refreshToken = tokens.refresh_token ?? null;
      await signIn({
        accessToken: tokens.access_token,
        refreshToken,
        chef: { id: '', phoneNumber: phone ?? '', name: null, country: null },
      });
      const profile = await getMe();
      await signIn({
        accessToken: tokens.access_token,
        refreshToken,
        chef: {
          id: profile.id,
          phoneNumber: profile.phone_number,
          name: profile.name,
          country: profile.country,
        },
      });
      // "Create your profile" (new account) or "Welcome back, <name>" on the next screen.
      useSignInGreeting.getState().show(greetingFor(tokens.is_new_account, profile.name));
      void tryRegisterPushToken();

      // Save country to profile if provided
      if (countryIso) {
        try {
          await updateProfile({ country: countryIso });
        } catch {
          // If update fails, save to SecureStore for retry on next launch
          await SecureStore.setItemAsync(SECURE_COUNTRY_KEY, countryIso);
        }
      }

      // The start gate decides from the server's profile and kitchens which step (if any)
      // is still missing, so a returning chef is never asked again.
      router.replace('/');
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.errorCode === 'OTP_EXPIRED') {
          setError(t('auth.incorrectCode'));
        } else if (err.errorCode === 'OTP_MAX_ATTEMPTS') {
          setError(t('auth.tooManyFailedAttempts'));
        } else {
          switch (err.kind) {
            case 'auth':
            case 'validation':
              setError(t('auth.invalidCodeCheck'));
              break;
            case 'rate_limit':
              setError(t('auth.tooManyAttemptsWait'));
              break;
            case 'transport':
              setError(t('auth.noConnectionCheck'));
              break;
            default:
              setError(t('auth.verifyError'));
          }
        }
      } else {
        setError(t('auth.somethingWrong'));
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView style={styles.root} behavior="padding" keyboardVerticalOffset={0}>
      {/* Content */}
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.content, { paddingTop: insets.top + 16 }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* Back */}
        <AppPressable
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel={t('common.back')}
          style={styles.backBtn}
        >
          <ChevronLeft size={22} color={authPalette.placeholder} strokeWidth={2} />
        </AppPressable>

        {/* Heading */}
        <Text style={styles.eyebrow}>{t('auth.verify')}</Text>
        <Text style={styles.heading}>{t('auth.enterCode')}</Text>
        <Text style={styles.sub}>
          {t(smsFailed ? 'auth.smsFailedSentTo' : otpSentKey(channels))}{' '}
          <Text style={styles.subPhone}>{phone}</Text>
          {/* The server also sends a copy to the account's saved email (it never says whether
              there is one: that would reveal the account). */}
          {!smsFailed && !channels.includes('email') ? `\n${t('auth.emailCopyNote')}` : null}
        </Text>

        {/* OTP input */}
        <PlainTextInput
          keyboardAppearance="dark"
          value={otp}
          onChangeText={(v) => {
            setOtp(v.replace(/\D/g, '').slice(0, 6));
            setError(null);
          }}
          placeholder="— — — — — —"
          placeholderTextColor={authPalette.muted}
          keyboardType="number-pad"
          maxLength={6}
          autoFocus
          textAlign="center"
          accessibilityLabel={t('auth.otpLabel')}
          style={[styles.input, error ? styles.inputError : isValid ? styles.inputValid : null]}
        />
        {error ? (
          <Text style={styles.errorText} accessibilityRole="alert">
            {error}
          </Text>
        ) : null}
        {notice ? <Text style={styles.noticeText}>{notice}</Text> : null}

        <Text style={styles.help}>{t('auth.noCodeHelp')}</Text>
        <AppPressable
          onPress={() => void handleResend()}
          disabled={secondsLeft > 0 || resending}
          accessibilityRole="button"
          accessibilityLabel={
            secondsLeft > 0 ? t('auth.resendIn', { seconds: secondsLeft }) : t('auth.resendCode')
          }
          accessibilityState={{ disabled: secondsLeft > 0 || resending }}
          style={styles.resendBtn}
        >
          <Text
            style={[styles.resendText, (secondsLeft > 0 || resending) && styles.resendTextDisabled]}
          >
            {resending
              ? t('auth.sendingCode')
              : secondsLeft > 0
                ? t('auth.resendIn', { seconds: secondsLeft })
                : t('auth.resendCode')}
          </Text>
        </AppPressable>
      </ScrollView>

      {/* CTA — sits above keyboard when it rises */}
      <View style={[styles.cta, { paddingBottom: Math.max(insets.bottom + 12, 28) }]}>
        <AppPressable
          onPress={handleVerify}
          disabled={!isValid || loading}
          accessibilityRole="button"
          accessibilityLabel={t('auth.verifyCodeLabel')}
          style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}
        >
          <View style={[styles.btn, (!isValid || loading) && styles.btnDisabled]}>
            <Text style={[styles.btnText, (!isValid || loading) && styles.btnTextDisabled]}>
              {loading ? t('auth.verifying') : t('auth.verifyButton')}
            </Text>
          </View>
        </AppPressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: authPalette.bg,
  },
  scroll: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
    paddingHorizontal: 24,
    paddingBottom: 16,
  },
  backBtn: {
    marginBottom: 32,
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: authPalette.card,
    borderRadius: 21,
    borderWidth: 1,
    borderColor: authPalette.border,
  },
  eyebrow: {
    color: colors.action,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    marginBottom: 8,
  },
  heading: {
    color: colors.white,
    fontSize: 30,
    fontWeight: '800',
    marginBottom: 10,
    letterSpacing: -0.5,
  },
  sub: {
    color: authPalette.muted,
    fontSize: 15,
    marginBottom: 36,
    lineHeight: 22,
  },
  subPhone: {
    color: colors.white,
    fontWeight: '700',
  },
  input: {
    backgroundColor: authPalette.input,
    color: colors.white,
    fontSize: 34,
    fontWeight: '700',
    borderRadius: 14,
    paddingHorizontal: 18,
    paddingVertical: 20,
    borderWidth: 1.5,
    borderColor: authPalette.inputBorder,
    letterSpacing: 10,
  },
  inputValid: {
    borderColor: colors.action,
  },
  inputError: {
    borderColor: authPalette.error,
  },
  errorText: {
    color: authPalette.error,
    fontSize: 13,
    marginTop: 10,
  },
  noticeText: {
    color: colors.action,
    fontSize: 13,
    marginTop: 10,
  },
  help: {
    color: authPalette.muted,
    fontSize: 13,
    lineHeight: 19,
    marginTop: 24,
  },
  resendBtn: {
    minHeight: 44,
    justifyContent: 'center',
    alignSelf: 'flex-start',
  },
  resendText: {
    color: colors.action,
    fontSize: 15,
    fontWeight: '700',
  },
  resendTextDisabled: {
    color: authPalette.muted,
  },

  // CTA
  cta: {
    paddingHorizontal: 24,
    paddingTop: 14,
    backgroundColor: authPalette.bg,
    borderTopWidth: 1,
    borderTopColor: authPalette.ctaBar,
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
    shadowColor: colors.action,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.5,
    shadowRadius: 14,
    elevation: 10,
  },
  btnDisabled: {
    backgroundColor: authPalette.card,
    borderColor: authPalette.border,
    shadowOpacity: 0,
    elevation: 0,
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
});
