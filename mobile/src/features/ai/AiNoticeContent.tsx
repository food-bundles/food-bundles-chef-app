/**
 * The AI notice text (round 3, interpretation C3): photos and voice are sent to an AI service.
 * Shared by the onboarding notice and the sheet shown when an AI feature is tapped before the
 * notice was accepted. The buttons belong to the screen that shows it.
 */
import { Linking, StyleSheet, Text, View } from 'react-native';
import { Bot, Shield } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { ListRow } from '@/components/ui/ListRow';
import { privacyPolicyUrl } from '@/features/ai/consent';
import { useTheme } from '@/providers/ThemeProvider';
import { fontSize, fontWeight, radius, spacing } from '@/lib/theme';

/** Icon, title, explanation and (when configured) the privacy policy link. */
export function AiNoticeContent() {
  const { t } = useTranslation();
  const tokens = useTheme();
  const policyUrl = privacyPolicyUrl();
  return (
    <View style={styles.root}>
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
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: spacing.lg },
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
  title: { fontSize: fontSize['2xl'], fontWeight: fontWeight.bold, letterSpacing: -0.5 },
  body: { fontSize: fontSize.base, lineHeight: 22 },
  card: { borderRadius: radius.lg, borderWidth: 1, overflow: 'hidden' },
});
