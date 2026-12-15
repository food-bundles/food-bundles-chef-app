/**
 * Shows the AI notice when a chef taps an AI feature before accepting it (round 3). Mounted once
 * in the signed-in layout; it registers itself with the AI client (`setAiNoticeAsker`), so the
 * check lives in the client and every photo / voice call goes through it. Continue accepts
 * (`acceptAiNotice`) and the feature goes on; "Not now" sends nothing and the screen offers the
 * manual way.
 */
import { useEffect, useRef, useState } from 'react';
import { Modal, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { AppButton } from '@/components/ui/AppButton';
import { setAiNoticeAsker } from '@/features/ai/ai-client';
import { acceptAiNotice } from '@/features/ai/consent';
import { AiNoticeContent } from '@/features/ai/AiNoticeContent';
import { useTheme } from '@/providers/ThemeProvider';
import { radius, spacing } from '@/lib/theme';

/** The notice sheet; renders nothing until an AI call asks for it. */
export function AiNoticeHost() {
  const { t } = useTranslation();
  const tokens = useTheme();
  const insets = useSafeAreaInsets();
  const [visible, setVisible] = useState(false);
  const [saving, setSaving] = useState(false);
  const resolver = useRef<((accepted: boolean) => void) | null>(null);

  useEffect(() => {
    setAiNoticeAsker(
      () =>
        new Promise<boolean>((resolve) => {
          resolver.current?.(false); // only one open request at a time
          resolver.current = resolve;
          setVisible(true);
        }),
    );
    return () => {
      setAiNoticeAsker(null);
      resolver.current?.(false);
      resolver.current = null;
    };
  }, []);

  const finish = (accepted: boolean) => {
    setVisible(false);
    resolver.current?.(accepted);
    resolver.current = null;
  };

  const onContinue = async () => {
    if (saving) return;
    setSaving(true);
    try {
      await acceptAiNotice();
      finish(true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={() => finish(false)}>
      <View style={[styles.backdrop, { backgroundColor: tokens.overlay }]}>
        <View
          style={[
            styles.sheet,
            { backgroundColor: tokens.surface, paddingBottom: insets.bottom + spacing.md },
          ]}
        >
          <ScrollView contentContainerStyle={styles.content}>
            <AiNoticeContent />
          </ScrollView>
          <View style={styles.actions}>
            <AppButton
              label={t('ai.consent.accept')}
              size="lg"
              loading={saving}
              disabled={saving}
              onPress={() => void onContinue()}
            />
            <AppButton
              label={t('ai.consent.decline')}
              variant="ghost"
              disabled={saving}
              onPress={() => finish(false)}
              accessibilityHint={t('ai.notice.declineHint')}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  sheet: { borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, maxHeight: '90%' },
  content: { padding: spacing.lg },
  actions: { paddingHorizontal: spacing.lg, gap: spacing.sm },
});
