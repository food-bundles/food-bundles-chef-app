import { useEffect } from 'react';
import { Alert, Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { AppPressable } from '@/components/ui/AppPressable';
import { forgetAccountOnDevice, keptChangesOf } from '@/features/authentication/forget-account';
import { useRememberedChef, type RememberedChef } from '@/features/authentication/remembered-chef';
import { useSessionStore } from '@/store/session-store';
import { authPalette, colors } from '@/lib/theme';

const LOGO_URI =
  'https://res.cloudinary.com/dzxyelclu/image/upload/v1760111270/Food_bundle_logo_cfsnsw.png';

/** "Aline · ••• ••• 456", or the masked phone alone before a name was saved. */
function whoLabel(chef: RememberedChef): string {
  return chef.firstName ? `${chef.firstName} · ${chef.maskedPhone}` : chef.maskedPhone;
}

/**
 * First screen when signed out (device bug B1).
 *
 * A chef remembered on this phone sees "Welcome back, <name>" with Continue (the sign-in screen
 * with the number filled in; or the start gate, which asks for the PIN, when a session is still
 * on the phone), "Use a different number" and "Remove this account from this device". Otherwise:
 * "Get started" and "I already have an account". The header sits outside the scroll view, below
 * the status bar (device bug B4: it was clipped when the page scrolled).
 */
export default function WelcomeScreen() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const remembered = useRememberedChef((s) => s.chef);
  const hydrated = useRememberedChef((s) => s.hasHydrated);
  const load = useRememberedChef((s) => s.load);

  useEffect(() => {
    if (!hydrated) void load();
  }, [hydrated, load]);

  const openPhone = (mode: 'signin' | 'signup', prefill = false) =>
    router.push({
      pathname: '/(auth)/phone-number',
      params: prefill ? { mode, prefill: '1' } : { mode },
    });

  const continueAsRemembered = () => {
    if (useSessionStore.getState().isAuthenticated) router.replace('/');
    else openPhone('signin', true);
  };

  // Changes this chef kept at sign-out are deleted too, and the warning says so (S4).
  const confirmRemove = async (chef: RememberedChef) => {
    const kept = await keptChangesOf(chef.chefId);
    const body = t('auth.removeAccountBody', { who: whoLabel(chef) });
    Alert.alert(
      t('auth.removeAccountTitle'),
      kept > 0 ? `${body}\n\n${t('signOutFlow.removeUnsent', { count: kept })}` : body,
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('auth.removeAccountAction'),
          style: 'destructive',
          onPress: () => void forgetAccountOnDevice(chef.chefId),
        },
      ],
    );
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <View style={styles.logoWrap}>
          <Image
            source={{ uri: LOGO_URI }}
            style={styles.logo}
            resizeMode="cover"
            accessibilityLabel={t('common.appName')}
          />
        </View>
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{t('auth.badge')}</Text>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
        bounces={false}
      >
        {!hydrated ? null : remembered ? (
          <View>
            <Text style={styles.greeting} accessibilityRole="header">
              {remembered.firstName
                ? t('auth.welcomeBackName', { name: remembered.firstName })
                : t('auth.welcomeBack')}
            </Text>
            <Text
              style={styles.phone}
              accessibilityLabel={t('auth.phoneEndingIn', {
                digits: remembered.maskedPhone.replace(/\D/g, ''),
              })}
            >
              {remembered.maskedPhone}
            </Text>
            <Text style={styles.sub}>{t('auth.taglineSub')}</Text>
          </View>
        ) : (
          <View>
            <Text style={styles.headline} accessibilityRole="header">
              {t('auth.headline')}
            </Text>
            <Text style={styles.sub}>{t('auth.taglineSub')}</Text>
            <View style={styles.features}>
              {[
                {
                  key: 'purchasing',
                  icon: '📦',
                  title: t('auth.features.purchasingTitle'),
                  desc: t('auth.features.purchasingDesc'),
                },
                {
                  key: 'receiving',
                  icon: '🚚',
                  title: t('auth.features.receivingTitle'),
                  desc: t('auth.features.receivingDesc'),
                },
                {
                  key: 'insights',
                  icon: '📊',
                  title: t('auth.features.insightsTitle'),
                  desc: t('auth.features.insightsDesc'),
                },
              ].map(({ key, icon, title, desc }) => (
                <View
                  key={key}
                  style={styles.card}
                  accessible
                  accessibilityLabel={`${title}. ${desc}`}
                >
                  <View style={styles.cardIconWrap}>
                    <Text style={styles.cardIcon}>{icon}</Text>
                  </View>
                  <View style={styles.cardBody}>
                    <Text style={styles.cardTitle}>{title}</Text>
                    <Text style={styles.cardDesc}>{desc}</Text>
                  </View>
                </View>
              ))}
            </View>
          </View>
        )}
      </ScrollView>

      {/* Actions: fixed at the bottom, always visible */}
      <View style={[styles.cta, { paddingBottom: Math.max(insets.bottom + 12, 32) }]}>
        {!hydrated ? null : remembered ? (
          <>
            <WelcomeButton label={t('auth.continueButton')} onPress={continueAsRemembered} />
            <WelcomeLink label={t('auth.useDifferentNumber')} onPress={() => openPhone('signin')} />
            <WelcomeLink
              label={t('auth.removeAccountFromDevice')}
              onPress={() => void confirmRemove(remembered)}
              muted
            />
          </>
        ) : (
          <>
            <WelcomeButton
              label={t('auth.getStarted')}
              accessibilityLabel={t('auth.getStartedLabel')}
              onPress={() => openPhone('signup')}
            />
            <WelcomeLink label={t('auth.haveAccount')} onPress={() => openPhone('signin')} />
            <Text style={styles.hint}>{t('auth.hint')}</Text>
          </>
        )}
      </View>
    </View>
  );
}

function WelcomeButton({
  label,
  accessibilityLabel,
  onPress,
}: {
  label: string;
  accessibilityLabel?: string;
  onPress: () => void;
}) {
  return (
    <AppPressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      style={({ pressed }) => ({ opacity: pressed ? 0.82 : 1 })}
    >
      <View style={styles.btn}>
        <Text style={styles.btnText}>{label}</Text>
      </View>
    </AppPressable>
  );
}

function WelcomeLink({
  label,
  onPress,
  muted = false,
}: {
  label: string;
  onPress: () => void;
  muted?: boolean;
}) {
  return (
    <AppPressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.link, { opacity: pressed ? 0.7 : 1 }]}
    >
      <Text style={[styles.linkText, muted && styles.linkTextMuted]}>{label}</Text>
    </AppPressable>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: authPalette.bgAlt,
  },

  // Header (fixed, below the status bar)
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 24,
    paddingTop: 12,
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: authPalette.ctaBar,
  },
  logoWrap: {
    width: 56,
    height: 56,
    borderRadius: 28,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: colors.white,
    backgroundColor: colors.action,
  },
  logo: {
    width: 56,
    height: 56,
  },
  badge: {
    backgroundColor: authPalette.card,
    borderWidth: 1,
    borderColor: authPalette.border,
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  badgeText: {
    color: authPalette.highlight,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.2,
    textTransform: 'uppercase',
  },

  scroll: {
    paddingHorizontal: 24,
    paddingTop: 24,
    paddingBottom: 12,
  },

  // Hero
  headline: {
    color: colors.white,
    fontSize: 46,
    fontWeight: '800',
    lineHeight: 54,
    letterSpacing: -1.2,
    marginBottom: 14,
  },
  greeting: {
    color: colors.white,
    fontSize: 38,
    fontWeight: '800',
    lineHeight: 46,
    letterSpacing: -0.8,
    marginBottom: 12,
  },
  phone: {
    color: authPalette.paleText,
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: 1,
    marginBottom: 20,
  },
  sub: {
    color: authPalette.muted,
    fontSize: 16,
    lineHeight: 24,
    marginBottom: 32,
  },

  // Feature cards
  features: {
    gap: 10,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: authPalette.input,
    borderWidth: 1,
    borderColor: authPalette.inputBorder,
    borderRadius: 16,
    paddingVertical: 14,
    paddingHorizontal: 14,
    gap: 12,
  },
  cardIconWrap: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: authPalette.cardAlt,
    borderWidth: 1,
    borderColor: authPalette.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardIcon: { fontSize: 20 },
  cardBody: { flex: 1 },
  cardTitle: {
    color: authPalette.paleText,
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 3,
  },
  cardDesc: {
    color: authPalette.mutedDim,
    fontSize: 12,
    lineHeight: 17,
  },

  // Actions
  cta: {
    paddingHorizontal: 24,
    paddingTop: 16,
    backgroundColor: authPalette.bgAlt,
    borderTopWidth: 1,
    borderTopColor: authPalette.ctaBar,
    gap: 8,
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
    justifyContent: 'center',
    shadowColor: colors.action,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.6,
    shadowRadius: 16,
    elevation: 12,
  },
  btnText: {
    color: colors.black,
    fontWeight: '800',
    fontSize: 17,
    letterSpacing: 0.3,
  },
  link: {
    minHeight: 44,
    alignSelf: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  linkText: {
    color: colors.action,
    fontSize: 15,
    fontWeight: '700',
    textAlign: 'center',
  },
  linkTextMuted: {
    color: authPalette.muted,
    fontSize: 13,
    fontWeight: '600',
  },
  hint: {
    color: authPalette.divider,
    textAlign: 'center',
    fontSize: 12,
  },
});
