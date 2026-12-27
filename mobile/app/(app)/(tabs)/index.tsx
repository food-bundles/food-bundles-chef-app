import { FEATURES } from '@/constants/features';
import { useMemo, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { useKitchenStore } from '@/store/kitchen-store';
import { useSessionStore } from '@/store/session-store';
import { imageSource } from '@/features/media/usePhotos';
import { useFeatureFlags } from '@/features/kitchens/useFeatureFlags';
import { DEFAULT_KITCHEN_FEATURES } from '@/domain/rules/visible-features';
import { enabledHomeTabs, type HomeTab } from '@/domain/rules/home-tabs';
import { useHome, type HomeData } from '@/features/home/useHome';
import { useHomeHistory } from '@/features/home/useHomeHistory';
import { useHomeTabs } from '@/features/home/tab-selection-store';
import { HomeTabPills } from '@/features/home/HomeTabPills';
import { BeforeServiceCard, Card, HomeHeader, ServiceCard } from '@/features/home/HomeViews';
import {
  HistoryCard,
  MenuSummaryCard,
  openCountStock,
  QuickActions,
  ReceiveSummaryCard,
  RequisitionSummaryCard,
  RetryCard,
  StockSummaryCard,
} from '@/features/home/HomeSummaries';
import { CommandSummaryCard } from '@/features/commands/CommandCard';
import { ProfileSyncBanner } from '@/features/authentication/ProfileSyncBanner';
import { UpdateBanner } from '@/features/app-update/UpdateBanner';
import { CardSkeleton } from '@/components/feedback/LoadingSkeleton';
import { AppButton } from '@/components/ui/AppButton';
import { FAB_TOP, FloatingAIButton } from '@/components/ui/FloatingAIButton';
import { formatDayShort } from '@/lib/format';
import { scrollEndPadding } from '@/lib/scroll-layout';
import { useTheme } from '@/providers/ThemeProvider';
import { fontSize, spacing } from '@/lib/theme';

/**
 * Space after the last card (device bug B4): once scrolled to the end, the last card sits 48 pt
 * above the AI button's top edge, so the button never hides it.
 */
const END_PADDING = scrollEndPadding(
  [{ visible: FEATURES.assistant, top: FAB_TOP }],
  spacing['2xl'],
);

/**
 * Home (round 3, R6): the header, one pill per enabled feature (the one for the time of day
 * marked "Now"), the selected feature's summary with "View details", quick actions and the
 * history. Every block has a skeleton, a retry on error and never a blank.
 */
export default function HomeScreen() {
  const { t, i18n } = useTranslation();
  const tk = useTheme();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const kitchen = useKitchenStore((s) => s.activeKitchen);
  const chef = useSessionStore((s) => s.chef);
  const home = useHome();
  const history = useHomeHistory();
  const [refreshing, setRefreshing] = useState(false);

  const { data: features } = useFeatureFlags(kitchen?.id);
  const effective = features ?? DEFAULT_KITCHEN_FEATURES;
  const enabledTabs = useMemo(() => enabledHomeTabs(effective), [effective]);
  const tabs = useHomeTabs({
    minutesNow: home.minutesNow,
    openingMinutes: home.openingMinutes,
    closingMinutes: home.closingMinutes,
    enabledTabs,
  });

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await Promise.all([
        home.refresh(),
        history.refetch(),
        qc.invalidateQueries({ queryKey: ['inventory'] }),
        qc.invalidateQueries({ queryKey: ['menu'] }),
        qc.invalidateQueries({ queryKey: ['fb', 'orders'] }),
      ]);
    } finally {
      setRefreshing(false);
    }
  };

  // AppLayout sends a chef without a kitchen to create one.
  if (!kitchen) {
    return (
      <View
        style={[
          styles.root,
          styles.center,
          { backgroundColor: tk.surface, paddingTop: insets.top },
        ]}
      >
        <ActivityIndicator size="large" color={tk.primary} />
      </View>
    );
  }

  const timeNote =
    home.state === 'end_of_day'
      ? t('home.closed')
      : home.beforeOpening
        ? t('home.opensAt', { time: home.openingTime })
        : t('home.openUntil', { time: home.closingTime });
  const dateLine = [formatDayShort(home.today, i18n.language), home.clock, timeNote].join(' · ');

  return (
    <View style={[styles.root, { backgroundColor: tk.surface, paddingTop: insets.top }]}>
      <HomeHeader
        kitchenName={kitchen.name}
        chefName={chef?.name ?? null}
        chefPhotoUri={imageSource(chef?.photoUrl)}
        onSettings={() => router.push('/(app)/settings')}
      />
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: END_PADDING }]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void onRefresh()}
            tintColor={tk.primary}
            colors={[tk.primary]}
          />
        }
      >
        <UpdateBanner />
        <ProfileSyncBanner />
        <HomeTabPills
          tabs={enabledTabs}
          selected={tabs.selected}
          recommended={tabs.recommended}
          onSelect={tabs.select}
          edgeInset={spacing.md}
        />
        <Text style={[styles.dateLine, { color: tk.textMuted }]}>{dateLine}</Text>
        <TabContent tab={tabs.selected} home={home} lastCountAt={history.data?.last_count_at} />
        <QuickActions
          stock={effective.stock}
          requisition={effective.requisition}
          commands={effective.commands}
        />
        <HistoryCard
          history={history.data}
          loading={history.isLoading}
          error={history.isError}
          onRetry={() => void history.refetch()}
          onStart={effective.stock ? openCountStock : null}
        />
      </ScrollView>
      {FEATURES.assistant ? <FloatingAIButton /> : null}
    </View>
  );
}

/** The selected pill's summary. */
function TabContent({
  tab,
  home,
  lastCountAt,
}: {
  tab: HomeTab | null;
  home: HomeData;
  lastCountAt: string | null | undefined;
}): ReactNode {
  const { t } = useTranslation();
  switch (tab) {
    case 'stock':
      return <StockSummaryCard lastCountAt={lastCountAt} />;
    case 'requisition':
      return <RequisitionSummaryCard />;
    case 'commands':
      if (home.commandsLoading) return <CardSkeleton />;
      if (home.commandsError)
        return <RetryCard message={t('home.loadFailed')} onRetry={() => void home.refresh()} />;
      return (
        <ServiceCard
          counts={home.commandCounts}
          newest={
            home.newestCommand ? <CommandSummaryCard command={home.newestCommand} /> : undefined
          }
          onOpenCommands={() => router.push('/(app)/(tabs)/commands')}
          onOpenStatus={(status) =>
            router.push({ pathname: '/(app)/(tabs)/commands', params: { filterStatus: status } })
          }
        />
      );
    case 'receive':
      if (home.loading) return <CardSkeleton />;
      if (home.error)
        return <RetryCard message={t('home.loadError')} onRetry={() => void home.refresh()} />;
      return home.delivery ? (
        <BeforeServiceCard
          delivery={home.delivery}
          onReceive={() => router.push('/(app)/(tabs)/receive')}
          onSkip={home.skipDelivery}
        />
      ) : (
        <ReceiveSummaryCard />
      );
    case 'menu':
      return <MenuSummaryCard />;
    default:
      return <NoFeaturesCard />;
  }
}

/** No feature switched on: say how to turn one on (never a blank Home). */
function NoFeaturesCard() {
  const { t } = useTranslation();
  const tk = useTheme();
  return (
    <Card>
      <Text style={[styles.body, { color: tk.text }]}>{t('home.noFeatures')}</Text>
      <AppButton
        label={t('home.openFeatures')}
        onPress={() => router.push('/(app)/settings/features')}
        variant="secondary"
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  center: { justifyContent: 'center', alignItems: 'center' },
  content: { padding: spacing.md, gap: spacing.md },
  dateLine: { fontSize: fontSize.base },
  body: { fontSize: fontSize.base },
});
