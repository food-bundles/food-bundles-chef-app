/**
 * Settings > Food Bundles: connect the restaurant account the chef orders with.
 *
 * The restaurant adds the chef as an affiliate in Food Bundles; the chef signs in
 * here with that account. The token is kept in secure storage only, the password is
 * never stored, and "Disconnect" forgets the connection.
 *
 * Feedback round 3 (R4): without a connection this screen shows Set up ordering (create a
 * restaurant, sign in with a Food Bundles account, or the account a restaurant made). The
 * sign-in form opens with `mode=account|affiliate`; `next=order` goes on to the send screen
 * once connected. An account whose phone is not verified yet is sent to the code step.
 * `mode=again` (session ended, S5.4) is the short re-sign-in: the identifier is filled in from
 * the ended connection (never the password), and the draft and cart are kept.
 */
import { useEffect, useState } from 'react';
import { ScrollView, Share, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Share2, Store } from 'lucide-react-native';
import { FbError, fbErrorMessageKey, fbIdentifierField, fbIsUnverified } from '@/api/fb-client';
import { isFoodBundlesConfigured } from '@/api/config';
import { updateProfile } from '@/api/auth-api';
import { AppButton } from '@/components/ui/AppButton';
import { AppCard } from '@/components/ui/AppCard';
import { AppHeader, AppScreen } from '@/components/ui/AppScreen';
import { AppTextField } from '@/components/ui/AppTextField';
import { FormScreen } from '@/components/ui/FormScreen';
import type { FormAction } from '@/components/ui/FormActionButton';
import { fbCanPlaceOrders } from '@/features/food-bundles/fb-connect';
import { useFbOrderingAvailable } from '@/features/food-bundles/fb-availability';
import {
  FbOrderingNotice,
  FbOrderingUnavailableScreen,
} from '@/features/food-bundles/FbOrderingUnavailable';
import { useFbSessionStore } from '@/features/food-bundles/fb-session';
import { useFbConnect } from '@/features/food-bundles/useFbConnect';
import {
  afterFbConnected,
  FbSetupChoices,
  type FbSetupNext,
} from '@/features/food-bundles/FbSetupChoices';
import { useKitchenStore } from '@/store/kitchen-store';
import { useSessionStore } from '@/store/session-store';
import { useTheme } from '@/providers/ThemeProvider';
import { fontSize, fontWeight, spacing } from '@/lib/theme';

export default function FoodBundlesConnectScreen() {
  const { t } = useTranslation();
  const tk = useTheme();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ mode?: string; next?: string }>();
  const mode =
    params.mode === 'account' || params.mode === 'affiliate' || params.mode === 'again'
      ? params.mode
      : null;
  const next: FbSetupNext = params.next === 'order' ? 'order' : undefined;
  const link = useFbSessionStore((s) => s.link);
  const hasHydrated = useFbSessionStore((s) => s.hasHydrated);
  const hydrate = useFbSessionStore((s) => s.hydrate);
  const expired = useFbSessionStore((s) => s.expired);
  const clear = useFbSessionStore((s) => s.clear);
  const chef = useSessionStore((s) => s.chef);
  const kitchenName = useKitchenStore((s) => s.activeKitchen?.name) ?? '';
  const connect = useFbConnect();
  // While ordering is off (security hardening S2.3) nothing is set up and no Food Bundles
  // password is typed; an existing connection can still be disconnected.
  const ordering = useFbOrderingAvailable();

  // Typed text wins; until the chef types, "sign in again" shows the remembered identifier.
  const [typedIdentifier, setIdentifier] = useState<string | null>(null);
  const identifier = typedIdentifier ?? (mode === 'again' ? (expired?.identifier ?? '') : '');
  const [password, setPassword] = useState('');
  const [notAffiliate, setNotAffiliate] = useState(false);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    if (!hasHydrated) void hydrate();
  }, [hasHydrated, hydrate]);

  const title = t('foodBundles.connect.title');

  if (!isFoodBundlesConfigured()) {
    return (
      <AppScreen>
        <AppHeader title={title} showBack />
        <View style={{ padding: spacing.md }}>
          <Text style={{ color: tk.textMuted, fontSize: fontSize.base }}>
            {t('foodBundles.errors.not_configured')}
          </Text>
        </View>
      </AppScreen>
    );
  }

  // Forget the connection here, and the restaurant link on the chef's profile.
  const disconnect = async () => {
    await clear();
    try {
      await updateProfile({ restaurant_id: null, restaurant_name: null });
    } catch {
      // Offline: the connection is gone; the profile link is replaced on the next connect.
    }
  };

  const askRestaurant = () =>
    void Share.share({
      message: t('foodBundles.connect.askMessage', {
        name: chef?.name ?? '',
        phone: chef?.phoneNumber ?? '',
        kitchen: kitchenName,
      }),
    });

  const submit = () => {
    const id = identifier.trim();
    if (!id || !password) {
      setMissing(true);
      return;
    }
    setMissing(false);
    setNotAffiliate(false);
    connect.mutate(
      { identifier: id, password },
      {
        onSuccess: (result) => {
          setPassword('');
          if (result.status === 'not_affiliate') setNotAffiliate(true);
          else if (next || mode === 'again') afterFbConnected(next);
          else router.replace('/(app)/settings/food-bundles');
        },
        onError: () => setPassword(''),
      },
    );
  };

  if (!ordering && (!link || mode)) return <FbOrderingUnavailableScreen title={title} />;

  if (!link && !mode) {
    return (
      <AppScreen>
        <AppHeader title={title} showBack />
        <ScrollView contentContainerStyle={{ padding: spacing.md, gap: spacing.md }}>
          <FbSetupChoices next={next} />
        </ScrollView>
      </AppScreen>
    );
  }

  if (link && !mode) {
    const canOrder = fbCanPlaceOrders(link.kind, link.permissions);
    const actions: FormAction[] = [
      {
        kind: 'remove',
        label: t('foodBundles.connect.disconnect'),
        onPress: () => void disconnect(),
        confirm: {
          title: t('foodBundles.connect.disconnectTitle'),
          message: t('foodBundles.connect.disconnectMessage', { restaurant: link.restaurantName }),
          confirmLabel: t('foodBundles.connect.disconnect'),
          cancelLabel: t('common.cancel'),
        },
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
          <AppCard highlighted>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
              <Store size={20} color={tk.primary} />
              <Text
                style={{
                  color: tk.text,
                  fontSize: fontSize.lg,
                  fontWeight: fontWeight.bold,
                  flex: 1,
                }}
              >
                {link.restaurantName || t('foodBundles.connect.restaurantUnnamed')}
              </Text>
            </View>
            <Text style={{ color: tk.textMuted, fontSize: fontSize.sm, marginTop: spacing.xs }}>
              {link.kind === 'affiliate'
                ? t('foodBundles.connect.connectedAffiliate')
                : t('foodBundles.connect.connectedRestaurant')}
            </Text>
          </AppCard>
          {ordering ? (
            <>
              <Text style={{ color: canOrder ? tk.textMuted : tk.danger, fontSize: fontSize.sm }}>
                {canOrder
                  ? t('foodBundles.connect.canOrder')
                  : t('foodBundles.connect.cannotOrder')}
              </Text>
              <AppButton
                label={t('req.myOrders')}
                variant="secondary"
                onPress={() => router.push('/(app)/food-bundles/orders')}
              />
            </>
          ) : (
            <FbOrderingNotice />
          )}
        </FormScreen>
      </AppScreen>
    );
  }

  const error = connect.error;
  const unverified = fbIsUnverified(error);
  const errorText = unverified
    ? t('fbSetup.unverified')
    : error instanceof FbError && error.kind === 'auth'
      ? t('foodBundles.connect.wrongCredentials')
      : error
        ? t(fbErrorMessageKey(error))
        : null;
  const verifyPhone = () => {
    const id = identifier.trim();
    router.push({
      pathname: '/(app)/food-bundles/register',
      params: {
        step: 'otp',
        ...(fbIdentifierField(id) === 'phone' ? { phone: id } : {}),
        ...(next ? { next } : {}),
      },
    });
  };

  const actions: FormAction[] = [
    {
      kind: 'next',
      label: connect.isPending
        ? t('foodBundles.connect.signingIn')
        : t('foodBundles.connect.signIn'),
      onPress: submit,
      loading: connect.isPending,
      disabled: connect.isPending,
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
        {mode === 'again' ? (
          <AppCard highlighted>
            <Text
              style={{ color: tk.text, fontSize: fontSize.base, fontWeight: fontWeight.semibold }}
              accessibilityRole="header"
            >
              {t('fbSetup.expiredTitle')}
            </Text>
            <Text style={{ color: tk.textMuted, fontSize: fontSize.sm, marginTop: spacing.xs }}>
              {expired?.restaurantName
                ? t('fbSetup.againIntro', { restaurant: expired.restaurantName })
                : t('fbSetup.againIntroUnnamed')}
            </Text>
            <Text style={{ color: tk.textMuted, fontSize: fontSize.sm, marginTop: spacing.xs }}>
              {t('fbSetup.againKept')}
            </Text>
          </AppCard>
        ) : (
          <Text style={{ color: tk.textMuted, fontSize: fontSize.sm }}>
            {mode === 'account' ? t('fbSetup.signInIntro') : t('foodBundles.connect.intro')}
          </Text>
        )}
        <AppTextField
          label={t('foodBundles.connect.identifierLabel')}
          value={identifier}
          onChangeText={setIdentifier}
          placeholder={t('foodBundles.connect.identifierPlaceholder')}
          autoCapitalize="none"
          keyboardType="email-address"
          returnKeyType="next"
          error={missing && !identifier.trim() ? t('foodBundles.connect.required') : undefined}
        />
        <AppTextField
          label={t('foodBundles.connect.passwordLabel')}
          value={password}
          onChangeText={setPassword}
          autoCapitalize="none"
          secureTextEntry
          returnKeyType="done"
          error={missing && !password ? t('foodBundles.connect.required') : undefined}
        />
        <Text style={{ color: tk.textMuted, fontSize: fontSize.xs }}>
          {t('foodBundles.connect.passwordNote')}
        </Text>
        {errorText ? (
          <Text style={{ color: tk.danger, fontSize: fontSize.sm }} accessibilityRole="alert">
            {errorText}
          </Text>
        ) : null}
        {unverified ? (
          <AppButton label={t('fbSetup.enterCode')} variant="secondary" onPress={verifyPhone} />
        ) : null}
        {notAffiliate ? (
          <AppCard>
            <Text
              style={{ color: tk.text, fontSize: fontSize.base, fontWeight: fontWeight.semibold }}
            >
              {t('foodBundles.connect.notAffiliateTitle')}
            </Text>
            <Text style={{ color: tk.textMuted, fontSize: fontSize.sm, marginTop: spacing.xs }}>
              {t('foodBundles.connect.notAffiliateBody')}
            </Text>
          </AppCard>
        ) : null}
        {mode === 'again' ? (
          <AppButton
            label={t('fbSetup.otherAccount')}
            variant="ghost"
            onPress={() =>
              router.replace({
                pathname: '/(app)/settings/food-bundles',
                params: next ? { next } : {},
              })
            }
          />
        ) : (
          <View style={{ gap: spacing.xs }}>
            <Text style={{ color: tk.textMuted, fontSize: fontSize.sm }}>
              {t('foodBundles.connect.noAccount')}
            </Text>
            <AppButton
              label={t('foodBundles.connect.askRestaurant')}
              onPress={askRestaurant}
              variant="secondary"
              icon={Share2}
              accessibilityHint={t('foodBundles.connect.askRestaurantHint')}
            />
          </View>
        )}
      </FormScreen>
    </AppScreen>
  );
}
