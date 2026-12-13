import { useEffect, useState } from 'react';
import { View, Text, ActivityIndicator, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import { AppButton } from '@/components/ui/AppButton';
import { useTheme } from '@/providers/ThemeProvider';

interface LoadingTimeoutProps {
  /** Show timeout UI after this many seconds (default 10) */
  timeoutSeconds?: number;
  /** Callback when retry button is pressed */
  onRetry: () => void;
  /** Optional message to show during loading */
  loadingMessage?: string;
  /** Optional message to show after timeout */
  timeoutMessage?: string;
}

/**
 * Shows a loading spinner that transitions to a retry button after a timeout.
 * Prevents infinite spinning when queries fail or hang.
 */
export function LoadingTimeout({
  timeoutSeconds = 10,
  onRetry,
  loadingMessage,
  timeoutMessage,
}: LoadingTimeoutProps) {
  const { t } = useTranslation();
  const tokens = useTheme();
  const [timedOut, setTimedOut] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setTimedOut(true);
    }, timeoutSeconds * 1000);

    return () => clearTimeout(timer);
  }, [timeoutSeconds]);

  if (timedOut) {
    return (
      <View style={[styles.container, { backgroundColor: tokens.surface }]}>
        <Text style={[styles.message, { color: tokens.textMuted }]}>
          {timeoutMessage ?? t('common.takingTooLong')}
        </Text>
        <AppButton
          label={t('common.retry')}
          onPress={onRetry}
          variant="primary"
          style={styles.button}
        />
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: tokens.surface }]}>
      <ActivityIndicator size="large" color={tokens.primary} />
      {loadingMessage ? (
        <Text style={[styles.loadingText, { color: tokens.textMuted }]}>{loadingMessage}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  message: {
    fontSize: 16,
    textAlign: 'center',
    marginBottom: 24,
    lineHeight: 24,
  },
  loadingText: {
    fontSize: 14,
    marginTop: 16,
  },
  button: {
    minWidth: 160,
  },
});
