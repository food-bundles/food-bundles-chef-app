import { useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { getMe, updateProfile, type ChefProfile } from '@/api/auth-api';
import { ApiError } from '@/api/errors';
import { Avatar } from '@/components/ui/Avatar';
import { AppTextField } from '@/components/ui/AppTextField';
import { FormScreen } from '@/components/ui/FormScreen';
import { validateProfileData } from '@/domain/rules/onboarding';
import { OnboardingProgress } from '@/features/authentication/OnboardingProgress';
import { useSignInGreeting } from '@/features/authentication/sign-in-greeting';
import { continueOnboarding } from '@/features/authentication/start-gate';
import { askForPhoto } from '@/features/media/photo-picker';
import { imageSource, useChefPhoto } from '@/features/media/usePhotos';
import { useTheme } from '@/providers/ThemeProvider';
import { fontSize, fontWeight, spacing } from '@/lib/theme';
import { useSessionStore } from '@/store/session-store';
import { photoErrorKey } from '@/features/media/photo-errors';

interface ProfileInitial {
  name: string;
  email: string;
  tin: string;
}

function initialFrom(profile: ChefProfile | undefined, sessionName: string | null): ProfileInitial {
  return {
    name: profile?.name ?? sessionName ?? '',
    email: profile?.email ?? '',
    tin: profile?.tin ?? '',
  };
}

/**
 * Onboarding step 1: name (required), email and TIN (optional).
 *
 * Fields are prefilled from the server profile, so nothing already saved is asked again.
 * Round 3: the restaurant lookup was removed here. Its endpoint needs a Food Bundles dashboard
 * login with the user_lookup permission (401 for the app), so it could never work; connecting
 * a restaurant lives in Settings > Food Bundles.
 */
export default function OnboardingProfileScreen() {
  const chef = useSessionStore((s) => s.chef);
  const tokens = useTheme();
  const me = useQuery({
    queryKey: ['me', chef?.id ?? ''],
    queryFn: getMe,
    enabled: Boolean(chef?.id),
    retry: 1,
  });

  if (me.isPending && me.fetchStatus !== 'idle') {
    return (
      <View style={[styles.center, { backgroundColor: tokens.surface }]}>
        <ActivityIndicator size="large" color={tokens.primary} />
      </View>
    );
  }
  // Offline or failed: still let the chef type; the save reports the error.
  return <ProfileForm initial={initialFrom(me.data, chef?.name ?? null)} />;
}

function ProfileForm({ initial }: { initial: ProfileInitial }) {
  const { t } = useTranslation();
  const tokens = useTheme();
  const insets = useSafeAreaInsets();
  const chef = useSessionStore((s) => s.chef);
  const updateChef = useSessionStore((s) => s.updateChef);
  const [name, setName] = useState(initial.name);
  const [email, setEmail] = useState(initial.email);
  const [tin, setTin] = useState(initial.tin);
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const chefPhoto = useChefPhoto();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submitting = useRef(false);
  // Right after the sign-in code that created the account (device bug B1).
  const newAccount = useSignInGreeting((s) => s.greeting?.kind === 'new-account');

  const isValid = validateProfileData({ name: name.trim() || null }).valid;

  // The photo is saved as soon as it is picked (round 3, R2); a failure never blocks the step.
  const pickChefPhoto = () =>
    askForPhoto((uri) => {
      setPhotoUri(uri);
      chefPhoto.mutate(uri, { onError: () => setPhotoUri(null) });
    });

  const handleContinue = async () => {
    if (!isValid || submitting.current) return;
    submitting.current = true;
    setError(null);
    setLoading(true);
    try {
      const profile = await updateProfile({
        name: name.trim(),
        email: email.trim() || null,
        tin: tin.trim() || null,
      });
      if (chef) updateChef({ ...chef, name: profile.name });
      if (newAccount) useSignInGreeting.getState().clear();
      // The next missing step: kitchen, language, or Home when both are already saved.
      await continueOnboarding('kitchen');
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.errorCode === 'EMAIL_TAKEN') setError(t('profile.emailTaken'));
        else if (err.kind === 'validation') setError(t('onboarding.invalidProfile'));
        else if (err.kind === 'transport') setError(t('onboarding.noConnection'));
        else setError(t('onboarding.saveError'));
      } else {
        setError(t('auth.somethingWrong'));
      }
    } finally {
      setLoading(false);
      submitting.current = false;
    }
  };

  return (
    <FormScreen
      keyboardBarTopInset={insets.top}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + spacing.md }]}
      actions={[
        {
          kind: 'next',
          label: t('common.continue'),
          onPress: () => void handleContinue(),
          loading,
          disabled: !isValid,
        },
      ]}
    >
      <OnboardingProgress step={1} />

      <View style={styles.heading}>
        <Text style={[styles.eyebrow, { color: tokens.link }]}>{t('onboarding.stepProfile')}</Text>
        <Text style={[styles.title, { color: tokens.text }]} accessibilityRole="header">
          {t(newAccount ? 'onboarding.createProfileTitle' : 'onboarding.profileTitle')}
        </Text>
        <Text style={[styles.sub, { color: tokens.textMuted }]}>
          {t('onboarding.profileSubtitle')}
        </Text>
      </View>

      <View style={styles.avatar}>
        {/* Initial on a coloured circle until the chef picks a photo; never a stock picture. */}
        <Avatar
          uri={photoUri ?? imageSource(chef?.photoUrl)}
          name={name}
          size={96}
          onPress={chefPhoto.isPending ? undefined : pickChefPhoto}
          showCameraBadge
        />
        {chefPhoto.isPending ? (
          <Text style={[styles.note, { color: tokens.textMuted }]}>{t('media.uploading')}</Text>
        ) : chefPhoto.isError ? (
          <Text style={[styles.error, { color: tokens.danger }]} accessibilityRole="alert">
            {t(photoErrorKey(chefPhoto.error))}
          </Text>
        ) : null}
      </View>

      <AppTextField
        label={`${t('onboarding.nameLabel')} *`}
        value={name}
        onChangeText={(v) => {
          setName(v);
          setError(null);
        }}
        placeholder={t('onboarding.namePlaceholder')}
        autoCapitalize="words"
        returnKeyType="next"
        accessibilityLabel={t('onboarding.nameLabel')}
        inputProps={{ autoComplete: 'name', textContentType: 'name' }}
      />
      <AppTextField
        label={t('onboarding.emailLabel')}
        value={email}
        onChangeText={setEmail}
        placeholder={t('onboarding.emailPlaceholder')}
        keyboardType="email-address"
        autoCapitalize="none"
        returnKeyType="next"
        inputProps={{ autoComplete: 'email', textContentType: 'emailAddress' }}
      />
      <Text style={[styles.emailHelp, { color: tokens.textMuted }]}>{t('profile.emailHelp')}</Text>
      <AppTextField
        label={t('onboarding.tinLabel')}
        value={tin}
        onChangeText={setTin}
        placeholder={t('onboarding.tinPlaceholder')}
        keyboardType="number-pad"
        autoCapitalize="none"
        returnKeyType="done"
      />

      <Text style={[styles.note, { color: tokens.textMuted }]}>
        {t('onboarding.connectRestaurantLater')}
      </Text>

      {error ? (
        <Text style={[styles.error, { color: tokens.danger }]} accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  emailHelp: { fontSize: fontSize.sm, marginTop: -spacing.xs },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  content: { paddingHorizontal: spacing.lg, gap: spacing.md, paddingBottom: spacing.lg },
  heading: { gap: spacing.xs, marginTop: spacing.md },
  eyebrow: {
    fontSize: fontSize.xs,
    fontWeight: fontWeight.bold,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
  },
  title: { fontSize: 28, fontWeight: '800', letterSpacing: -0.5 },
  sub: { fontSize: fontSize.base, lineHeight: 22 },
  avatar: { alignItems: 'center', marginVertical: spacing.sm, gap: spacing.xs },
  note: { fontSize: fontSize.sm, lineHeight: 20 },
  error: { fontSize: fontSize.sm },
});
