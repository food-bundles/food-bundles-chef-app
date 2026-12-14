/**
 * Settings > Food Bundles: connect the restaurant account the chef orders with.
 *
 * The restaurant adds the chef as an affiliate in Food Bundles; the chef signs in
 * here with that account. The token is kept in secure storage only, the password is
 * never stored, and "Disconnect" forgets the connection.
 */
import { useEffect, useState } from 'react';
import { Share, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Share2, Store } from 'lucide-react-native';
import { FbError, fbErrorMessageKey } from '@/api/fb-client';
import { isFoodBundlesConfigured } from '@/api/config';
import { updateProfile } from '@/api/auth-api';
import { AppButton } from '@/components/ui/AppButton';
import { AppCard } from '@/components/ui/AppCard';
import { AppHeader, AppScreen } from '@/components/ui/AppScreen';
import { AppTextField } from '@/components/ui/AppTextField';
import { FormScreen } from '@/components/ui/FormScreen';
import type { FormAction } from '@/components/ui/FormActionButton';
import { fbCanPlaceOrders } from '@/features/food-bundles/fb-connect';
import { useFbSessionStore } from '@/features/food-bundles/fb-session';
import { useFbConnect } from '@/features/food-bundles/useFbConnect';
import { useKitchenStore } from '@/store/kitchen-store';
import { useSessionStore } from '@/store/session-store';
import { useTheme } from '@/providers/ThemeProvider';
import { fontSize, fontWeight, spacing } from '@/lib/theme';

export default function FoodBundlesConnectScreen() {
  const { t } = useTranslation();
  const tk = useTheme();
  const insets = useSafeAreaInsets();
  const link = useFbSessionStore((s) => s.link);
  const hasHydrated = useFbSessionStore((s) => s.hasHydrated);
  const hydrate = useFbSessionStore((s) => s.hydrate);
  const clear = useFbSessionStore((s) => s.clear);
  const chef = useSessionStore((s) => s.chef);
  const kitchenName = useKitchenStore((s) => s.activeKitchen?.name) ?? '';
  const connect = useFbConnect();

  const [identifier, setIdentifier] = useState('');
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
        },
      },
    );
  };

  if (link) {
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
          <Text style={{ color: canOrder ? tk.textMuted : tk.danger, fontSize: fontSize.sm }}>
            {canOrder ? t('foodBundles.connect.canOrder') : t('foodBundles.connect.cannotOrder')}
          </Text>
        </FormScreen>
      </AppScreen>
    );
  }

  const error = connect.error;
  const errorText =
    error instanceof FbError && error.kind === 'auth'
      ? t('foodBundles.connect.wrongCredentials')
      : error
        ? t(fbErrorMessageKey(error))
        : null;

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
        <Text style={{ color: tk.textMuted, fontSize: fontSize.sm }}>
          {t('foodBundles.connect.intro')}
        </Text>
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
      </FormScreen>
    </AppScreen>
  );
}
