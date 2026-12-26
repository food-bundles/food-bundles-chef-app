import { useCallback, useEffect, useState } from 'react';
import { Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CloudDownload } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { AppButton } from '@/components/ui/AppButton';
import { fontSize, fontWeight, radius, spacing } from '@/lib/theme';
import { useTheme } from '@/providers/ThemeProvider';
import { listUnsent, sendAllUnsent } from '@/services/sync/unsent';
import { useAppConfigStore } from '@/store/app-config-store';
import { useSessionStore } from '@/store/session-store';
import { openStore, storeUrlFor } from './use-update-prompt';

type SendState = 'idle' | 'sending' | 'sent' | 'failed';

/**
 * Full screen "Update required" (security hardening S2): shown above everything when the chef
 * server's minimum version is above this build, or when the server refuses this version (426).
 * Offers the store, and "Send my unsent changes first" while changes wait on the phone and the
 * server still accepts this version, so updating never loses work.
 */
export function UpdateRequiredScreen() {
  const { t } = useTranslation();
  const tokens = useTheme();
  const insets = useSafeAreaInsets();
  const config = useAppConfigStore((s) => s.config);
  const refusedByServer = useAppConfigStore((s) => s.refusedByServer);
  const refresh = useAppConfigStore((s) => s.refresh);
  const signedIn = useSessionStore((s) => s.isAuthenticated);
  const [unsent, setUnsent] = useState(0);
  const [sendState, setSendState] = useState<SendState>('idle');
  const [checking, setChecking] = useState(false);
  const storeUrl = storeUrlFor(config);

  useEffect(() => {
    let active = true;
    listUnsent()
      .then((list) => {
        if (active) setUnsent(list.length);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const send = useCallback(async () => {
    setSendState('sending');
    try {
      const left = await sendAllUnsent();
      setUnsent(left);
      setSendState(left === 0 ? 'sent' : 'failed');
    } catch {
      setSendState('failed');
    }
  }, []);

  const checkAgain = useCallback(async () => {
    setChecking(true);
    await refresh({ force: true });
    setChecking(false);
  }, [refresh]);

  const canSend = signedIn && !refusedByServer && unsent > 0;

  return (
    <Modal visible animationType="fade" statusBarTranslucent onRequestClose={() => undefined}>
      <ScrollView
        style={{ backgroundColor: tokens.bg }}
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + spacing.xl, paddingBottom: insets.bottom + spacing.lg },
        ]}
      >
        <View style={[styles.icon, { backgroundColor: tokens.primaryTint }]}>
          <CloudDownload size={36} color={tokens.onPrimaryTint} />
        </View>
        <Text accessibilityRole="header" style={[styles.title, { color: tokens.text }]}>
          {t('appUpdate.requiredTitle')}
        </Text>
        <Text style={[styles.body, { color: tokens.textMuted }]}>
          {t('appUpdate.requiredBody')}
        </Text>

        {canSend ? (
          <View style={styles.block}>
            <Text style={[styles.body, { color: tokens.text }]}>
              {t('appUpdate.unsentWaiting', { count: unsent })}
            </Text>
            <AppButton
              label={t('appUpdate.sendFirst')}
              variant="secondary"
              loading={sendState === 'sending'}
              onPress={() => void send()}
            />
          </View>
        ) : null}
        {sendState === 'sent' ? (
          <Text accessibilityLiveRegion="polite" style={[styles.body, { color: tokens.text }]}>
            {t('appUpdate.sentAll')}
          </Text>
        ) : null}
        {sendState === 'failed' ? (
          <Text accessibilityLiveRegion="polite" style={[styles.body, { color: tokens.danger }]}>
            {t('appUpdate.sendFailed')}
          </Text>
        ) : null}

        <View style={styles.block}>
          {storeUrl ? (
            <AppButton
              label={t('appUpdate.storeButton')}
              onPress={() => void openStore(storeUrl)}
            />
          ) : (
            <Text style={[styles.body, { color: tokens.text }]}>{t('appUpdate.noStoreLink')}</Text>
          )}
          <AppButton
            label={t('appUpdate.checkAgain')}
            variant="ghost"
            loading={checking}
            onPress={() => void checkAgain()}
          />
        </View>
      </ScrollView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  content: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
    gap: spacing.md,
  },
  icon: {
    width: 72,
    height: 72,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
  },
  title: {
    fontSize: fontSize['2xl'],
    fontWeight: fontWeight.bold,
    textAlign: 'center',
  },
  body: {
    fontSize: fontSize.base,
    lineHeight: 22,
    textAlign: 'center',
  },
  block: { gap: spacing.sm, marginTop: spacing.sm },
});
