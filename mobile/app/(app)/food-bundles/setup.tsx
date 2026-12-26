/**
 * Set up ordering (feedback round 3, R4), opened by the requisition's Order button while
 * ordering is not set up. Once a connection that can order exists, it goes on to the send
 * screen (next=order) or back.
 */
import { useEffect } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useFbOrderingAvailable } from '@/features/food-bundles/fb-availability';
import { FbOrderingUnavailableScreen } from '@/features/food-bundles/FbOrderingUnavailable';
import { isFoodBundlesConfigured } from '@/api/config';
import { AppButton } from '@/components/ui/AppButton';
import { AppCard } from '@/components/ui/AppCard';
import { AppHeader, AppScreen } from '@/components/ui/AppScreen';
import { fbSetupState } from '@/features/food-bundles/fb-connect';
import { useFbSessionStore } from '@/features/food-bundles/fb-session';
import {
  afterFbConnected,
  FbSetupChoices,
  openFbSignIn,
  type FbSetupNext,
} from '@/features/food-bundles/FbSetupChoices';
import { useTheme } from '@/providers/ThemeProvider';
import { fontSize, fontWeight, spacing } from '@/lib/theme';

export default function FbSetupScreen() {
  const { t } = useTranslation();
  const ordering = useFbOrderingAvailable();
  // Off until the chef server's switch is on (security hardening S2.3).
  if (!ordering) return <FbOrderingUnavailableScreen title={t('fbSetup.title')} />;
  return <FbSetupContent />;
}

function FbSetupContent() {
  const { t } = useTranslation();
  const tk = useTheme();
  const params = useLocalSearchParams<{ next?: string }>();
  const next: FbSetupNext = params.next === 'order' ? 'order' : undefined;
  const link = useFbSessionStore((s) => s.link);
  const expired = useFbSessionStore((s) => s.expired);
  const hasHydrated = useFbSessionStore((s) => s.hasHydrated);
  const hydrate = useFbSessionStore((s) => s.hydrate);
  const state = fbSetupState(isFoodBundlesConfigured(), link, Boolean(expired));

  useEffect(() => {
    if (!hasHydrated) void hydrate();
  }, [hasHydrated, hydrate]);

  useEffect(() => {
    if (state === 'ready' && next === 'order') afterFbConnected(next);
  }, [state, next]);

  return (
    <AppScreen>
      <AppHeader title={t('fbSetup.title')} showBack />
      <ScrollView contentContainerStyle={{ padding: spacing.md, gap: spacing.md }}>
        {state === 'not_configured' ? (
          <Text style={{ color: tk.textMuted, fontSize: fontSize.base }}>
            {t('foodBundles.errors.not_configured')}
          </Text>
        ) : state === 'no_order_permission' && link ? (
          <AppCard>
            <Text
              style={{ color: tk.text, fontSize: fontSize.lg, fontWeight: fontWeight.bold }}
              accessibilityRole="header"
            >
              {link.restaurantName || t('foodBundles.connect.restaurantUnnamed')}
            </Text>
            <Text style={{ color: tk.danger, fontSize: fontSize.sm, marginTop: spacing.xs }}>
              {t('foodBundles.connect.cannotOrder')}
            </Text>
            <View style={{ marginTop: spacing.md, gap: spacing.sm }}>
              <AppButton
                label={t('fbSetup.manageConnection')}
                variant="secondary"
                onPress={() => router.push('/(app)/settings/food-bundles')}
              />
              <AppButton
                label={t('fbSetup.useOtherAccount')}
                variant="ghost"
                onPress={() => openFbSignIn('account', next)}
              />
            </View>
          </AppCard>
        ) : (
          <FbSetupChoices next={next} />
        )}
      </ScrollView>
    </AppScreen>
  );
}
