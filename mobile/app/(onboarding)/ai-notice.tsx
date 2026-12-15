import { useRef, useState } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Bot, Shield } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { updateProfile } from '@/api/auth-api';
import { FormScreen } from '@/components/ui/FormScreen';
import { ListRow } from '@/components/ui/ListRow';
import { privacyPolicyUrl, recordAiNoticeAccepted } from '@/features/ai/consent';
import { continueOnboarding } from '@/features/authentication/start-gate';
import { useTheme } from '@/providers/ThemeProvider';
import { fontSize, fontWeight, radius, spacing } from '@/lib/theme';

/**
 * The one-time AI notice (round 3, R2; interpretation C3). AI is always on: photos and voice
 * are sent to an AI service. The chef sees this once; it is stored on the phone and on the
 * server (`ai_disclosure_accepted_at`). The privacy policy is also linked from Settings.
 */
export default function AiNoticeScreen() {
  const { t } = useTranslation();
  const tokens = useTheme();
  const insets = useSafeAreaInsets();
  const [loading, setLoading] = useState(false);
  const submitting = useRef(false);
  const policyUrl = privacyPolicyUrl();

  const accept = async () => {
    if (submitting.current) return;
    submitting.current = true;
    setLoading(true);
    try {
      await recordAiNoticeAccepted();
      // Best effort: when offline, the start gate copies the phone's record up later.
      await updateProfile({ ai_disclosure_accepted_at: new Date().toISOString() }).catch(
        () => undefined,
      );
      await continueOnboarding('home');
    } finally {
      setLoading(false);
      submitting.current = false;
    }
  };

  return (
    <FormScreen
      keyboardBarTopInset={insets.top}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + spacing.xl }]}
      actions={[
        { kind: 'save', label: t('ai.consent.accept'), onPress: () => void accept(), loading },
      ]}
    >
      <View style={[styles.icon, { backgroundColor: tokens.primaryTint }]}>
        <Bot size={32} color={tokens.link} />
      </View>
      <View style={styles.heading}>
        <Text style={[styles.eyebrow, { color: tokens.link }]}>{t('ai.notice.eyebrow')}</Text>
        <Text style={[styles.title, { color: tokens.text }]} accessibilityRole="header">
          {t('ai.consent.title')}
        </Text>
        <Text style={[styles.body, { color: tokens.textMuted }]}>{t('ai.consent.body')}</Text>
      </View>
      {policyUrl ? (
        <View
          style={[
            styles.card,
            { backgroundColor: tokens.surfaceRaised, borderColor: tokens.border },
          ]}
        >
          <ListRow
            icon={<Shield size={18} color={tokens.link} />}
            iconBg={tokens.primaryTint}
            title={t('ai.consent.policy')}
            onPress={() => void Linking.openURL(policyUrl)}
            separator={false}
          />
        </View>
      ) : null}
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: spacing.lg, gap: spacing.lg, paddingBottom: spacing.lg },
  icon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heading: { gap: spacing.sm },
  eyebrow: {
    fontSize: fontSize.xs,
    fontWeight: fontWeight.bold,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
  },
  title: { fontSize: 26, fontWeight: '800', letterSpacing: -0.5 },
  body: { fontSize: fontSize.base, lineHeight: 22 },
  card: { borderRadius: radius.lg, borderWidth: 1, overflow: 'hidden' },
});
