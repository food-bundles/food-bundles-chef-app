/**
 * Create my restaurant on Food Bundles (feedback round 3, R4, choice a).
 *
 * Step 1: the form, prefilled from the chef profile and the active kitchen (business name,
 * phone, email, TIN). Food Bundles' register (POST /mobile/restaurant/register) creates the
 * account and SENDS AN OTP BY SMS; it returns no token.
 * Step 2: the 6-digit code (POST /mobile/restaurant/verify-otp), which returns the token; the
 * account is then connected like a sign-in. No admin approval or documents are needed.
 *
 * The password goes to Food Bundles only and is never stored; the form is cleared once sent.
 * `step=otp&phone=` opens step 2 directly (an account registered earlier but not verified).
 */
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useFbOrderingAvailable } from '@/features/food-bundles/fb-availability';
import { FbOrderingUnavailableScreen } from '@/features/food-bundles/FbOrderingUnavailable';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FbError, fbErrorMessageKey, fbRegister, fbResendOtp } from '@/api/fb-client';
import { getMe } from '@/api/auth-api';
import { AppButton } from '@/components/ui/AppButton';
import { AppHeader, AppScreen } from '@/components/ui/AppScreen';
import { AppTextField } from '@/components/ui/AppTextField';
import { FormScreen } from '@/components/ui/FormScreen';
import type { FormAction } from '@/components/ui/FormActionButton';
import {
  FB_OTP_GUARD_START,
  FB_OTP_RESEND_SECONDS,
  FB_PASSWORD_MIN,
  fbOtpAfterWrong,
  fbOtpTriesLeft,
  fbOtpWaitSeconds,
  type FbOtpGuard,
  fbRegisterRefusal,
  normalizeFbPhone,
  validateFbRegister,
  type FbRegisterField,
  type FbRegisterForm,
} from '@/domain/rules/fb-register';
import {
  afterFbConnected,
  openFbSignIn,
  type FbSetupNext,
} from '@/features/food-bundles/FbSetupChoices';
import { useFbVerifyAndConnect } from '@/features/food-bundles/useFbConnect';
import { useKitchenStore } from '@/store/kitchen-store';
import { useSessionStore } from '@/store/session-store';
import { useTheme } from '@/providers/ThemeProvider';
import { fontSize, spacing } from '@/lib/theme';

/** Translated text for a register / verify error (never the server's own text). */
function errorKey(error: unknown): string {
  const refusal = error instanceof FbError ? fbRegisterRefusal(error.serverMessage) : null;
  return refusal ? `fbRegister.refused.${refusal}` : fbErrorMessageKey(error);
}

export default function FbRegisterScreen() {
  const { t } = useTranslation();
  const ordering = useFbOrderingAvailable();
  // Off until the chef server's switch is on (security hardening S2.3).
  if (!ordering) return <FbOrderingUnavailableScreen title={t('fbRegister.title')} />;
  return <FbRegisterContent />;
}

function FbRegisterContent() {
  const { t } = useTranslation();
  const tk = useTheme();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ next?: string; step?: string; phone?: string }>();
  const next: FbSetupNext = params.next === 'order' ? 'order' : undefined;
  const chef = useSessionStore((s) => s.chef);
  const kitchenName = useKitchenStore((s) => s.activeKitchen?.name) ?? '';
  const me = useQuery({
    queryKey: ['me', chef?.id ?? ''],
    queryFn: getMe,
    enabled: Boolean(chef?.id),
    staleTime: 10 * 60_000,
  });

  // Prefilled from the chef and the kitchen; what the chef types wins.
  const [edits, setEdits] = useState<Partial<FbRegisterForm>>({});
  const form: FbRegisterForm = {
    name: me.data?.restaurant_name || kitchenName,
    email: me.data?.email ?? '',
    phone: chef?.phoneNumber ?? '',
    tin: me.data?.tin ?? '',
    password: '',
    confirm: '',
    ...edits,
  };
  const [showErrors, setShowErrors] = useState(false);
  const [step, setStep] = useState<'form' | 'otp'>(params.step === 'otp' ? 'otp' : 'form');
  const [otpPhone, setOtpPhone] = useState(params.phone ?? '');
  const [otp, setOtp] = useState('');
  const [resendIn, setResendIn] = useState(0);
  // Wrong codes in this session (Food Bundles has no limit of its own): 5, then a 60 s wait.
  const [guard, setGuard] = useState<FbOtpGuard>(FB_OTP_GUARD_START);
  const [now, setNow] = useState(() => Date.now());
  const waitLeft = fbOtpWaitSeconds(guard, now);

  useEffect(() => {
    if (guard.lockedUntil === null) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [guard.lockedUntil]);

  useEffect(() => {
    if (resendIn <= 0) return;
    const timer = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendIn]);

  const register = useMutation({
    mutationFn: (f: FbRegisterForm) =>
      fbRegister({
        name: f.name.trim(),
        email: f.email.trim(),
        phone: normalizeFbPhone(f.phone),
        tin: f.tin.trim(),
        password: f.password,
      }),
  });
  const resend = useMutation({ mutationFn: (phone: string) => fbResendOtp(phone) });
  const verify = useFbVerifyAndConnect();

  const errors = validateFbRegister(form);
  const fieldError = (field: FbRegisterField) => {
    const code = showErrors ? errors[field] : undefined;
    return code ? t(`fbRegister.errors.${code}`, { min: FB_PASSWORD_MIN }) : undefined;
  };
  const set = (field: FbRegisterField) => (value: string) =>
    setEdits((e) => ({ ...e, [field]: value }));

  const submitForm = () => {
    if (register.isPending) return;
    if (Object.keys(errors).length > 0) {
      setShowErrors(true);
      return;
    }
    register.mutate(form, {
      onSuccess: () => {
        // The password is not kept once Food Bundles has it.
        setEdits((e) => ({ ...e, password: '', confirm: '' }));
        setOtpPhone(normalizeFbPhone(form.phone));
        setResendIn(FB_OTP_RESEND_SECONDS);
        setStep('otp');
      },
    });
  };

  const submitOtp = () => {
    if (verify.isPending || !/^\d{6}$/.test(otp) || !otpPhone.trim()) return;
    if (fbOtpWaitSeconds(guard, Date.now()) > 0) return;
    verify.mutate(
      { phone: normalizeFbPhone(otpPhone), otp, restaurantName: form.name.trim() },
      {
        onSuccess: (result) => {
          setOtp('');
          setGuard(FB_OTP_GUARD_START);
          if (result.status === 'connected') afterFbConnected(next);
        },
        onError: (error) => {
          if (
            error instanceof FbError &&
            fbRegisterRefusal(error.serverMessage) === 'otp_invalid'
          ) {
            const at = Date.now();
            setGuard((g) => fbOtpAfterWrong(g, at));
            setNow(at);
            setOtp('');
          }
        },
      },
    );
  };

  const title = t('fbRegister.title');

  if (step === 'otp') {
    const actions: FormAction[] = [
      {
        kind: 'next',
        label: verify.isPending ? t('fbRegister.verifying') : t('fbRegister.verify'),
        onPress: submitOtp,
        loading: verify.isPending,
        disabled: verify.isPending || waitLeft > 0 || !/^\d{6}$/.test(otp) || !otpPhone.trim(),
      },
    ];
    return (
      <AppScreen>
        <AppHeader title={title} showBack />
        <FormScreen
          contentContainerStyle={{ padding: spacing.md, gap: spacing.md }}
          keyboardBarTopInset={insets.top}
          actions={actions}
        >
          <Text style={{ color: tk.text, fontSize: fontSize.base }}>
            {t('fbRegister.otpIntro')}
          </Text>
          <AppTextField
            label={t('fbRegister.phone')}
            value={otpPhone}
            onChangeText={setOtpPhone}
            keyboardType="phone-pad"
          />
          <AppTextField
            label={t('fbRegister.code')}
            value={otp}
            onChangeText={(v) => setOtp(v.replace(/\D/g, '').slice(0, 6))}
            keyboardType="number-pad"
            maxLength={6}
            autoFocus
            returnKeyType="done"
            inputProps={{ textContentType: 'oneTimeCode', autoComplete: 'sms-otp' }}
          />
          {waitLeft > 0 ? (
            <Text style={{ color: tk.danger, fontSize: fontSize.sm }} accessibilityRole="alert">
              {t('fbRegister.otpWait', { seconds: waitLeft })}
            </Text>
          ) : guard.wrong > 0 && verify.isError ? (
            <Text style={{ color: tk.danger, fontSize: fontSize.sm }} accessibilityRole="alert">
              {t('fbRegister.otpWrong', { count: fbOtpTriesLeft(guard) })}
            </Text>
          ) : verify.error ? (
            <Text style={{ color: tk.danger, fontSize: fontSize.sm }} accessibilityRole="alert">
              {t(errorKey(verify.error))}
            </Text>
          ) : null}
          {verify.data?.status === 'not_affiliate' ? (
            <Text style={{ color: tk.danger, fontSize: fontSize.sm }} accessibilityRole="alert">
              {t('foodBundles.connect.notAffiliateBody')}
            </Text>
          ) : null}
          {resend.isSuccess && resendIn > 0 ? (
            <Text style={{ color: tk.textMuted, fontSize: fontSize.sm }}>
              {t('fbRegister.resent')}
            </Text>
          ) : null}
          {resend.error ? (
            <Text style={{ color: tk.danger, fontSize: fontSize.sm }} accessibilityRole="alert">
              {t(errorKey(resend.error))}
            </Text>
          ) : null}
          <AppButton
            label={
              resendIn > 0
                ? t('fbRegister.resendIn', { seconds: resendIn })
                : t('fbRegister.resend')
            }
            variant="secondary"
            loading={resend.isPending}
            disabled={resendIn > 0 || resend.isPending || !otpPhone.trim()}
            onPress={() =>
              resend.mutate(normalizeFbPhone(otpPhone), {
                onSuccess: () => setResendIn(FB_OTP_RESEND_SECONDS),
              })
            }
          />
        </FormScreen>
      </AppScreen>
    );
  }

  const refusal =
    register.error instanceof FbError ? fbRegisterRefusal(register.error.serverMessage) : null;
  const actions: FormAction[] = [
    {
      kind: 'create',
      label: register.isPending ? t('fbRegister.creating') : t('fbRegister.create'),
      onPress: submitForm,
      loading: register.isPending,
      disabled: register.isPending,
    },
  ];

  return (
    <AppScreen>
      <AppHeader title={title} showBack />
      <FormScreen
        contentContainerStyle={{ padding: spacing.md, gap: spacing.md }}
        keyboardBarTopInset={insets.top}
        actions={actions}
      >
        <Text style={{ color: tk.textMuted, fontSize: fontSize.sm }}>{t('fbRegister.intro')}</Text>
        <AppTextField
          label={t('fbRegister.name')}
          value={form.name}
          onChangeText={set('name')}
          autoCapitalize="words"
          error={fieldError('name')}
        />
        <AppTextField
          label={t('fbRegister.phone')}
          value={form.phone}
          onChangeText={set('phone')}
          keyboardType="phone-pad"
          error={fieldError('phone')}
        />
        <AppTextField
          label={t('fbRegister.email')}
          value={form.email}
          onChangeText={set('email')}
          keyboardType="email-address"
          autoCapitalize="none"
          error={fieldError('email')}
        />
        <AppTextField
          label={t('fbRegister.tin')}
          value={form.tin}
          onChangeText={(v) => set('tin')(v.replace(/\D/g, '').slice(0, 9))}
          keyboardType="number-pad"
          maxLength={9}
          error={fieldError('tin')}
        />
        <AppTextField
          label={t('fbRegister.password')}
          value={form.password}
          onChangeText={set('password')}
          secureTextEntry
          autoCapitalize="none"
          error={fieldError('password')}
        />
        <AppTextField
          label={t('fbRegister.confirm')}
          value={form.confirm}
          onChangeText={set('confirm')}
          secureTextEntry
          autoCapitalize="none"
          returnKeyType="done"
          error={fieldError('confirm')}
        />
        <Text style={{ color: tk.textMuted, fontSize: fontSize.xs }}>
          {t('fbRegister.smsNote')}
        </Text>
        {register.error ? (
          <View style={{ gap: spacing.sm }}>
            <Text style={{ color: tk.danger, fontSize: fontSize.sm }} accessibilityRole="alert">
              {t(errorKey(register.error))}
            </Text>
            {refusal === 'contact_taken' || refusal === 'tin_taken' ? (
              <AppButton
                label={t('fbRegister.signInInstead')}
                variant="secondary"
                onPress={() => openFbSignIn('account', next)}
              />
            ) : null}
          </View>
        ) : null}
      </FormScreen>
    </AppScreen>
  );
}
