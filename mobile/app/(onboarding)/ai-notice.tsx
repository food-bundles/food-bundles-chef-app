import { useRef, useState } from 'react';
import { StyleSheet } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { AppButton } from '@/components/ui/AppButton';
import { FormScreen } from '@/components/ui/FormScreen';
import { acceptAiNotice, recordAiNoticeDismissed } from '@/features/ai/consent';
import { AiNoticeContent } from '@/features/ai/AiNoticeContent';
import { START_ROUTE_PATHS } from '@/features/authentication/start-gate';
import { spacing } from '@/lib/theme';

/**
 * The one-time AI notice (round 3, R2; interpretation C3). Photos and voice are sent to an AI
 * service. Continue is the only way to accept (`acceptAiNotice`: phone and server). "Not now"
 * opens Home without accepting: everything works by hand, nothing is sent to AI, and the notice
 * opens again when the chef taps an AI feature (the AI client checks before sending).
 */
export default function AiNoticeScreen() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const [busy, setBusy] = useState<'accept' | 'dismiss' | null>(null);
  const submitting = useRef(false);

  // The notice opens only when every onboarding step is done, so Home is next. Both choices are
  // kept on the phone first; the server copy is sent in the background (device bug B2), so the
  // chef never waits here for the network.
  const finish = async (choice: 'accept' | 'dismiss') => {
    if (submitting.current) return;
    submitting.current = true;
    setBusy(choice);
    if (choice === 'accept') await acceptAiNotice();
    else await recordAiNoticeDismissed();
    // The screen is being replaced: the guard stays on so a second tap does nothing.
    router.replace(START_ROUTE_PATHS.home);
  };

  return (
    <FormScreen
      keyboardBarTopInset={insets.top}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + spacing.xl }]}
      actions={[
        {
          kind: 'save',
          label: t('ai.consent.accept'),
          onPress: () => void finish('accept'),
          loading: busy === 'accept',
        },
      ]}
      footerNote={
        <AppButton
          label={t('ai.consent.decline')}
          variant="ghost"
          disabled={busy !== null}
          onPress={() => void finish('dismiss')}
          accessibilityHint={t('ai.notice.declineHint')}
        />
      }
    >
      <AiNoticeContent />
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: spacing.lg, paddingBottom: spacing.lg },
});
