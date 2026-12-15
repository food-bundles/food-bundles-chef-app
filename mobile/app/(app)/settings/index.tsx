import { updateProfile } from '@/api/auth-api';
import { useEffect, useState, type ReactNode } from 'react';
import { Alert, Linking, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { router } from 'expo-router';
import Constants from 'expo-constants';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
  Bot,
  Check,
  ChevronLeft,
  Globe,
  LogOut,
  MapPin,
  MessageSquare,
  Moon,
  RefreshCw,
  Shield,
  Sliders,
  Smartphone,
  Store,
  Sun,
  Trash2,
  Volume2,
} from 'lucide-react-native';
import { Avatar } from '@/components/ui/Avatar';
import { AppPressable } from '@/components/ui/AppPressable';
import { ListRow } from '@/components/ui/ListRow';
import { Snackbar } from '@/components/ui/Snackbar';
import { useSessionStore } from '@/store/session-store';
import { useThemePreference, useTheme } from '@/providers/ThemeProvider';
import type { ThemePreference } from '@/lib/theme-preference';
import { fontSize, fontWeight, radius, spacing } from '@/lib/theme';
import {
  currentLanguage,
  LANGUAGE_NAMES,
  setAppLanguage,
  SUPPORTED_LANGUAGES,
  type SupportedLanguage,
} from '@/i18n/language';
import { getSpokenReplies, privacyPolicyUrl, setSpokenReplies } from '@/features/ai/consent';
import { askForPhoto } from '@/features/media/photo-picker';
import { imageSource, useChefPhoto } from '@/features/media/usePhotos';
import { photoErrorKey } from '@/features/media/photo-errors';

const SUPPORT_EMAIL = 'support@foodbundles.rw';

export default function SettingsScreen() {
  const { t } = useTranslation();
  const tokens = useTheme();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const signOut = useSessionStore((s) => s.signOut);
  const chef = useSessionStore((s) => s.chef);
  const chefPhoto = useChefPhoto();
  const { preference: themePreference, setPreference: setThemePreference } = useThemePreference();

  const [language, setLanguage] = useState<SupportedLanguage>(currentLanguage());
  const [spoken, setSpoken] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [snack, setSnack] = useState<string | null>(null);

  const policyUrl = privacyPolicyUrl();
  const version = Constants.expoConfig?.version ?? '';

  useEffect(() => {
    void getSpokenReplies().then(setSpoken);
  }, []);

  const changeLanguage = async (lang: SupportedLanguage) => {
    setLanguage(lang);
    await setAppLanguage(lang);
    // Saved on the server too, so the choice follows the chef to other devices (round 3).
    updateProfile({ language: lang }).catch(() => {
      // Offline: the device keeps the choice; the next change syncs it.
    });
  };

  const toggleSpoken = async (value: boolean) => {
    setSpoken(value);
    await setSpokenReplies(value);
  };

  // Real refresh: refetch everything the app is showing (no simulated "sync").
  const refreshData = async () => {
    setRefreshing(true);
    try {
      await qc.invalidateQueries();
      await qc.refetchQueries({ type: 'active' });
      setSnack(t('settings.refreshDone'));
    } catch {
      setSnack(t('settings.refreshFailed'));
    } finally {
      setRefreshing(false);
    }
  };

  // AI is always on (round 3); the notice the chef accepted once stays readable here.
  const showAiNotice = () =>
    Alert.alert(t('ai.consent.title'), t('ai.consent.body'), [
      ...(policyUrl
        ? [{ text: t('settings.privacyPolicy'), onPress: () => void Linking.openURL(policyUrl) }]
        : []),
      { text: t('common.close'), style: 'cancel' as const },
    ]);

  const changePhoto = () =>
    askForPhoto(
      (uri) =>
        chefPhoto.mutate(uri, {
          onSuccess: () => setSnack(t('media.photoSaved')),
          onError: (err) => setSnack(t(photoErrorKey(err))),
        }),
      chef?.photoUrl
        ? () => chefPhoto.mutate(null, { onError: (err) => setSnack(t(photoErrorKey(err))) })
        : undefined,
    );

  const confirmSignOut = () =>
    Alert.alert(t('profile.signOutConfirmTitle'), t('profile.signOutConfirmMsg'), [
      { text: t('profile.signOutConfirmCancel'), style: 'cancel' },
      {
        text: t('profile.signOutConfirmAction'),
        style: 'destructive',
        onPress: async () => {
          await signOut();
          router.replace('/(auth)/welcome');
        },
      },
    ]);

  const explainDeleteAccount = () =>
    Alert.alert(
      t('settings.deleteAccount'),
      t('settings.deleteAccountBody', { email: SUPPORT_EMAIL }),
      [
        { text: t('common.close'), style: 'cancel' },
        {
          text: t('settings.contactSupport'),
          onPress: () => void Linking.openURL(`mailto:${SUPPORT_EMAIL}`),
        },
      ],
    );

  const themeOptions: { value: ThemePreference; label: string; Icon: typeof Sun }[] = [
    { value: 'light', label: t('settings.themeLight'), Icon: Sun },
    { value: 'dark', label: t('settings.themeDark'), Icon: Moon },
    { value: 'system', label: t('settings.themeSystem'), Icon: Smartphone },
  ];

  return (
    <View style={[styles.root, { backgroundColor: tokens.surface, paddingTop: insets.top }]}>
      <View
        style={[
          styles.header,
          { borderBottomColor: tokens.border, backgroundColor: tokens.surfaceRaised },
        ]}
      >
        <AppPressable
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel={t('common.back')}
          style={({ pressed }) => [styles.back, pressed && styles.pressed]}
        >
          <ChevronLeft size={24} color={tokens.text} strokeWidth={2} />
        </AppPressable>
        <Text style={[styles.headerTitle, { color: tokens.text }]} accessibilityRole="header">
          {t('settings.title')}
        </Text>
      </View>

      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + spacing.xl }]}
        showsVerticalScrollIndicator={false}
      >
        {/* Profile: photo (or initial), name and phone */}
        <View
          style={[
            styles.card,
            styles.profileCard,
            { backgroundColor: tokens.surfaceRaised, borderColor: tokens.border },
          ]}
        >
          <Avatar
            uri={imageSource(chef?.photoUrl)}
            name={chef?.name}
            size={56}
            onPress={chefPhoto.isPending ? undefined : changePhoto}
            showCameraBadge
          />
          <View style={styles.profileText}>
            <Text style={[styles.profileName, { color: tokens.text }]} numberOfLines={1}>
              {chef?.name || t('profile.title')}
            </Text>
            {chef?.phoneNumber ? (
              <Text style={[styles.footerMuted, { color: tokens.textMuted }]}>
                {chef.phoneNumber}
              </Text>
            ) : null}
            {chefPhoto.isPending ? (
              <Text style={[styles.footerMuted, { color: tokens.textMuted }]}>
                {t('media.uploading')}
              </Text>
            ) : null}
          </View>
        </View>

        {/* Kitchen */}
        <Section title={t('settings.sectionKitchen')}>
          <ListRow
            icon={<Sliders size={18} color={tokens.link} />}
            iconBg={tokens.primaryTint}
            title={t('settings.features.title')}
            onPress={() => router.push('/(app)/settings/features')}
          />
          <ListRow
            icon={<MapPin size={18} color={tokens.link} />}
            iconBg={tokens.primaryTint}
            title={t('settings.regional.title')}
            onPress={() => router.push('/(app)/settings/regional')}
          />
          <ListRow
            icon={<Store size={18} color={tokens.link} />}
            iconBg={tokens.primaryTint}
            title={t('foodBundles.connect.title')}
            onPress={() => router.push('/(app)/settings/food-bundles')}
          />
          <ListRow
            icon={<Globe size={18} color={tokens.link} />}
            iconBg={tokens.primaryTint}
            title={t('settings.manageKitchens')}
            onPress={() => router.push('/(app)/kitchens')}
          />
          <ListRow
            icon={<RefreshCw size={18} color={tokens.link} />}
            iconBg={tokens.primaryTint}
            title={refreshing ? t('settings.refreshing') : t('settings.syncData')}
            onPress={() => void refreshData()}
            disabled={refreshing}
            chevron={false}
            separator={false}
          />
        </Section>

        {/* Appearance */}
        <Section title={t('settings.sectionAppearance')}>
          <View style={styles.segmentWrap}>
            <Text style={[styles.rowTitle, { color: tokens.text }]}>{t('settings.theme')}</Text>
            <View style={styles.segment} accessibilityRole="radiogroup">
              {themeOptions.map(({ value, label, Icon }) => {
                const active = themePreference === value;
                return (
                  <AppPressable
                    key={value}
                    onPress={() => void setThemePreference(value)}
                    accessibilityRole="radio"
                    accessibilityLabel={label}
                    accessibilityState={{ checked: active }}
                    style={({ pressed }) => [
                      styles.segmentItem,
                      {
                        borderColor: active ? tokens.primary : tokens.border,
                        backgroundColor: active ? tokens.primary : 'transparent',
                      },
                      pressed && styles.pressed,
                    ]}
                  >
                    <Icon size={16} color={active ? tokens.onPrimary : tokens.text} />
                    <Text
                      style={[
                        styles.segmentText,
                        { color: active ? tokens.onPrimary : tokens.text },
                      ]}
                    >
                      {label}
                    </Text>
                  </AppPressable>
                );
              })}
            </View>
          </View>
        </Section>

        {/* Language — each name in its own language, never truncated */}
        <Section title={t('settings.language')}>
          <View accessibilityRole="radiogroup">
            {SUPPORTED_LANGUAGES.map((lang, i) => (
              <ListRow
                key={lang}
                title={LANGUAGE_NAMES[lang]}
                onPress={() => void changeLanguage(lang)}
                trailing={language === lang ? <Check size={20} color={tokens.link} /> : undefined}
                chevron={false}
                separator={i < SUPPORTED_LANGUAGES.length - 1}
                accessibilityLabel={`${LANGUAGE_NAMES[lang]}${language === lang ? `, ${t('settings.selected')}` : ''}`}
              />
            ))}
          </View>
        </Section>

        {/* Assistant & AI */}
        <Section title={t('settings.sectionAi')}>
          <ListRow
            icon={<Volume2 size={18} color={tokens.link} />}
            iconBg={tokens.primaryTint}
            title={t('settings.ai.spokenReplies')}
            subtitle={language === 'rw' ? t('settings.ai.spokenRepliesNoRw') : undefined}
            trailing={
              <Switch
                value={spoken}
                onValueChange={(v) => void toggleSpoken(v)}
                trackColor={{ false: tokens.border, true: tokens.primary }}
                thumbColor={tokens.surfaceRaised}
                ios_backgroundColor={tokens.border}
                accessibilityLabel={t('settings.ai.spokenReplies')}
              />
            }
            chevron={false}
          />
          <ListRow
            icon={<Bot size={18} color={tokens.link} />}
            iconBg={tokens.primaryTint}
            title={t('settings.ai.howItWorks')}
            onPress={showAiNotice}
            separator={false}
          />
        </Section>

        {/* Support */}
        <Section title={t('settings.sectionSupport')}>
          <ListRow
            icon={<MessageSquare size={18} color={tokens.link} />}
            iconBg={tokens.primaryTint}
            title={t('settings.contactSupport')}
            subtitle={SUPPORT_EMAIL}
            onPress={() => void Linking.openURL(`mailto:${SUPPORT_EMAIL}`)}
            separator={Boolean(policyUrl)}
          />
          {policyUrl ? (
            <ListRow
              icon={<Shield size={18} color={tokens.link} />}
              iconBg={tokens.primaryTint}
              title={t('settings.privacyPolicy')}
              onPress={() => void Linking.openURL(policyUrl)}
              separator={false}
            />
          ) : null}
        </Section>

        {/* Account */}
        <Section title={t('settings.sectionAccount')}>
          <ListRow
            icon={<LogOut size={18} color={tokens.danger} />}
            iconBg={tokens.dangerTint}
            title={t('settings.signOut')}
            onPress={confirmSignOut}
            destructive
            chevron={false}
          />
          <ListRow
            icon={<Trash2 size={18} color={tokens.danger} />}
            iconBg={tokens.dangerTint}
            title={t('settings.deleteAccount')}
            onPress={explainDeleteAccount}
            destructive
            chevron={false}
            separator={false}
          />
        </Section>

        {/* Footer — long-press the version to open the UI gallery (development builds only) */}
        <View style={styles.footer}>
          <Text style={[styles.footerName, { color: tokens.text }]}>{t('common.appName')}</Text>
          <AppPressable
            onLongPress={__DEV__ ? () => router.push('/(dev)/ui-gallery') : undefined}
            accessibilityRole="text"
            accessibilityHint={__DEV__ ? t('settings.galleryHint') : undefined}
            hitSlop={{ top: 12, bottom: 12, left: 32, right: 32 }}
          >
            <Text style={[styles.footerMuted, { color: tokens.textMuted }]}>
              {t('settings.version', { version })}
            </Text>
          </AppPressable>
          <Text style={[styles.footerMuted, { color: tokens.textMuted }]}>
            {t('profile.footerTagline')}
          </Text>
        </View>
      </ScrollView>

      <Snackbar visible={snack !== null} message={snack ?? ''} onDismiss={() => setSnack(null)} />
    </View>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const tokens = useTheme();
  return (
    <View style={styles.section}>
      <Text style={[styles.sectionTitle, { color: tokens.textMuted }]} accessibilityRole="header">
        {title}
      </Text>
      <View
        style={[styles.card, { backgroundColor: tokens.surfaceRaised, borderColor: tokens.border }]}
      >
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { fontSize: fontSize.lg, fontWeight: fontWeight.bold },
  pressed: { opacity: 0.7 },
  content: { padding: spacing.md, gap: spacing.lg },
  section: { gap: spacing.sm },
  sectionTitle: {
    fontSize: fontSize.xs,
    fontWeight: fontWeight.semibold,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  card: { borderRadius: radius.lg, borderWidth: 1, overflow: 'hidden' },
  profileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
  },
  profileText: { flex: 1, gap: 2 },
  profileName: { fontSize: fontSize.lg, fontWeight: fontWeight.bold },
  segmentWrap: { padding: spacing.md, gap: spacing.sm },
  rowTitle: { fontSize: fontSize.base, fontWeight: fontWeight.medium },
  segment: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  segmentItem: {
    flexGrow: 1,
    flexBasis: 90,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1.5,
  },
  segmentText: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold },
  footer: { alignItems: 'center', gap: 4, paddingTop: spacing.sm },
  footerName: {
    fontSize: fontSize.xs,
    fontWeight: fontWeight.bold,
    textTransform: 'uppercase',
    letterSpacing: 1.5,
  },
  footerMuted: { fontSize: fontSize.xs },
});
