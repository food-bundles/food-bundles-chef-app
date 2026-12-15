/**
 * "Set up ordering" (feedback round 3, R4): the three ways to connect a Food Bundles account,
 * shown from Requisition > Order and from Settings > Food Bundles.
 * (a) Create my restaurant on Food Bundles (register, verify the phone, signed in).
 * (b) Sign in with an existing Food Bundles account (phone, email or TIN + password).
 * (c) Use an account a restaurant made for me (affiliate sign-in).
 * When the last connection ended (401 or expired token), "sign in again" comes first.
 */
import { StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { ChevronRight, KeyRound, Store, UserPlus, Users } from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';
import { AppButton } from '@/components/ui/AppButton';
import { AppCard } from '@/components/ui/AppCard';
import { AppPressable } from '@/components/ui/AppPressable';
import { fontSize, fontWeight, MIN_TOUCH_SIZE, radius, spacing } from '@/lib/theme';
import { useTheme } from '@/providers/ThemeProvider';
import { useFbSessionStore } from './fb-session';

/** Where to go after connecting ('order' = the requisition's send screen). */
export type FbSetupNext = 'order' | undefined;

/** 'again' = the short re-sign-in after a session ended (identifier filled in). */
export type FbSignInMode = 'account' | 'affiliate' | 'again';

/** Open the sign-in form for a mode, carrying where to go next. */
export function openFbSignIn(mode: FbSignInMode, next: FbSetupNext): void {
  router.push({
    pathname: '/(app)/settings/food-bundles',
    params: next ? { mode, next } : { mode },
  });
}

/** Where to go once connected. */
export function afterFbConnected(next: FbSetupNext): void {
  if (next === 'order') router.replace('/(app)/requisition/send');
  else router.back();
}

interface Choice {
  key: string;
  Icon: LucideIcon;
  title: string;
  body: string;
  onPress: () => void;
}

export function FbSetupChoices({ next }: { next: FbSetupNext }) {
  const { t } = useTranslation();
  const tk = useTheme();
  const expired = useFbSessionStore((s) => s.expired);

  const choices: Choice[] = [
    {
      key: 'create',
      Icon: UserPlus,
      title: t('fbSetup.createTitle'),
      body: t('fbSetup.createBody'),
      onPress: () =>
        router.push({
          pathname: '/(app)/food-bundles/register',
          params: next ? { next } : {},
        }),
    },
    {
      key: 'account',
      Icon: KeyRound,
      title: t('fbSetup.signInTitle'),
      body: t('fbSetup.signInBody'),
      onPress: () => openFbSignIn('account', next),
    },
    {
      key: 'affiliate',
      Icon: Users,
      title: t('fbSetup.affiliateTitle'),
      body: t('fbSetup.affiliateBody'),
      onPress: () => openFbSignIn('affiliate', next),
    },
  ];

  return (
    <View style={styles.root}>
      {expired ? (
        <AppCard highlighted>
          <View style={styles.row}>
            <Store size={20} color={tk.primary} />
            <Text style={[styles.cardTitle, { color: tk.text }]} accessibilityRole="header">
              {t('fbSetup.expiredTitle')}
            </Text>
          </View>
          <Text style={[styles.body, { color: tk.textMuted }]}>
            {expired.restaurantName
              ? t('fbSetup.expiredBody', { restaurant: expired.restaurantName })
              : t('fbSetup.expiredBodyUnnamed')}
          </Text>
          <View style={styles.action}>
            <AppButton
              label={t('fbSetup.signInAgain')}
              onPress={() => openFbSignIn('again', next)}
            />
          </View>
        </AppCard>
      ) : null}
      <Text style={[styles.intro, { color: tk.textMuted }]}>{t('fbSetup.intro')}</Text>
      {choices.map(({ key, Icon, title, body, onPress }) => (
        <AppPressable
          key={key}
          onPress={onPress}
          accessibilityRole="button"
          accessibilityLabel={title}
          accessibilityHint={body}
          style={({ pressed }) => [
            styles.choice,
            { backgroundColor: tk.surfaceRaised, borderColor: tk.border },
            pressed && styles.pressed,
          ]}
        >
          <View style={[styles.icon, { backgroundColor: tk.primaryTint }]}>
            <Icon size={22} color={tk.primary} />
          </View>
          <View style={styles.text}>
            <Text style={[styles.cardTitle, { color: tk.text }]}>{title}</Text>
            <Text style={[styles.body, { color: tk.textMuted }]}>{body}</Text>
          </View>
          <ChevronRight size={20} color={tk.textMuted} />
        </AppPressable>
      ))}
      <Text style={[styles.note, { color: tk.textMuted }]}>{t('fbSetup.passwordNote')}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  intro: { fontSize: fontSize.base },
  choice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: MIN_TOUCH_SIZE + 24,
    padding: spacing.md,
    borderRadius: radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
  },
  pressed: { opacity: 0.75 },
  icon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { flex: 1, gap: 2 },
  cardTitle: { fontSize: fontSize.lg, fontWeight: fontWeight.bold, flexShrink: 1 },
  body: { fontSize: fontSize.sm },
  action: { marginTop: spacing.sm },
  note: { fontSize: fontSize.xs },
});
