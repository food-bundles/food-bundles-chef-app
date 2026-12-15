import { useRef, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import * as ImagePicker from 'expo-image-picker';
import { getMe, updateProfile, type ChefProfile } from '@/api/auth-api';
import { ApiError } from '@/api/errors';
import { Avatar } from '@/components/ui/Avatar';
import { AppTextField } from '@/components/ui/AppTextField';
import { FormScreen } from '@/components/ui/FormScreen';
import { validateProfileData } from '@/domain/rules/onboarding';
import { OnboardingProgress } from '@/features/authentication/OnboardingProgress';
import { continueOnboarding } from '@/features/authentication/start-gate';
import { useTheme } from '@/providers/ThemeProvider';
import { fontSize, fontWeight, spacing } from '@/lib/theme';
import { useSessionStore } from '@/store/session-store';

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
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submitting = useRef(false);

  const isValid = validateProfileData({ name: name.trim() || null }).valid;

  const pickPhoto = async (fromCamera: boolean) => {
    const perm = fromCamera
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (perm.status !== 'granted') {
      Alert.alert(t('kitchens.photoPermissionTitle'), t('kitchens.photoPermissionBody'));
      return;
    }
    const options: ImagePicker.ImagePickerOptions = {
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.8,
    };
    const result = fromCamera
      ? await ImagePicker.launchCameraAsync(options)
      : await ImagePicker.launchImageLibraryAsync(options);
    const asset = result.canceled ? undefined : result.assets[0];
    if (asset) setPhotoUri(asset.uri);
  };

  const showPhotoPicker = () =>
    Alert.alert(t('kitchens.photoTitle'), t('kitchens.photoSource'), [
      { text: t('common.camera'), onPress: () => void pickPhoto(true) },
      { text: t('common.gallery'), onPress: () => void pickPhoto(false) },
      { text: t('common.cancel'), style: 'cancel' },
    ]);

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
      // The next missing step: kitchen, language, or Home when both are already saved.
      await continueOnboarding('kitchen');
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.kind === 'validation') setError(t('onboarding.invalidProfile'));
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
          {t('onboarding.profileTitle')}
        </Text>
        <Text style={[styles.sub, { color: tokens.textMuted }]}>
          {t('onboarding.profileSubtitle')}
        </Text>
      </View>

      <View style={styles.avatar}>
        {/* Initial on a coloured circle until the chef picks a photo; never a stock picture. */}
        <Avatar uri={photoUri} name={name} size={96} onPress={showPhotoPicker} showCameraBadge />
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
  avatar: { alignItems: 'center', marginVertical: spacing.sm },
  note: { fontSize: fontSize.sm, lineHeight: 20 },
  error: { fontSize: fontSize.sm },
});
