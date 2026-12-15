import { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ApiError } from '@/api/errors';
import { ErrorState } from '@/components/feedback/ErrorState';
import { useTheme } from '@/providers/ThemeProvider';
import { fontSize, spacing } from '@/lib/theme';
import { resolveStartRoute, START_ROUTE_PATHS } from './start-gate';

/** i18n key for a start-up failure: offline is said plainly, other causes are not hidden as "offline". */
function errorKey(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.kind === 'transport') return 'startGate.offline';
    if (err.kind === 'server') return 'startGate.serverDown';
  }
  return 'startGate.failed';
}

/**
 * Shown while the app asks the server what this chef has already set up, then opens the right
 * screen. Offers Retry when the server cannot be reached and nothing is cached.
 */
export function StartGate() {
  const { t } = useTranslation();
  const tokens = useTheme();
  const decision = useQuery({
    queryKey: ['start-gate'],
    queryFn: () => resolveStartRoute('start'),
    retry: false,
    gcTime: 0,
    staleTime: 0,
  });
  const route = decision.data?.route;

  useEffect(() => {
    if (route) router.replace(START_ROUTE_PATHS[route]);
  }, [route]);

  if (decision.isError) {
    return (
      <View style={[styles.root, { backgroundColor: tokens.surface }]}>
        <ErrorState
          message={t(errorKey(decision.error))}
          onRetry={() => void decision.refetch()}
          retryLabel={t('common.retry')}
        />
      </View>
    );
  }

  return (
    <View
      style={[styles.root, { backgroundColor: tokens.surface }]}
      accessibilityLabel={t('startGate.loading')}
    >
      <ActivityIndicator size="large" color={tokens.primary} />
      <Text style={[styles.text, { color: tokens.textMuted }]}>{t('startGate.loading')}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.lg },
  text: { marginTop: spacing.md, fontSize: fontSize.base, textAlign: 'center' },
});
