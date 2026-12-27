import { useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Check } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { ApiError } from '@/api/errors';
import { AppPressable } from '@/components/ui/AppPressable';
import { FormScreen } from '@/components/ui/FormScreen';
import { OnboardingProgress } from '@/features/authentication/OnboardingProgress';
import { finishLanguageStep } from '@/features/authentication/start-gate';
import {
  currentLanguage,
  LANGUAGE_NAMES,
  setAppLanguage,
  SUPPORTED_LANGUAGES,
  type SupportedLanguage,
} from '@/i18n/language';
import { useTheme } from '@/providers/ThemeProvider';
import { fontSize, fontWeight, radius, spacing } from '@/lib/theme';

/**
 * Onboarding step 3: the app language. It is saved on the server (chef.language, in the
 * background), so it is asked once and applied on every device the chef signs in on.
 */
export default function OnboardingLanguageScreen() {
  const { t } = useTranslation();
  const tokens = useTheme();
  const insets = useSafeAreaInsets();
  const [selected, setSelected] = useState<SupportedLanguage>(currentLanguage());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submitting = useRef(false);

  const choose = (lang: SupportedLanguage) => {
    setSelected(lang);
    // Preview the screen in the chosen language straight away.
    void setAppLanguage(lang);
  };

  // Device bug B2: the language applies at once and the next screen opens without waiting for
  // the server; the save runs in the background (a failure shows a banner on Home, never here).
  const handleFinish = async () => {
    if (submitting.current) return;
    submitting.current = true;
    setError(null);
    setLoading(true);
    try {
      await finishLanguageStep(selected);
      // The screen is being replaced: keep the guard on so a second tap does nothing.
    } catch (err) {
      if (err instanceof ApiError && err.kind === 'transport') {
        setError(t('onboarding.noConnection'));
      } else if (err instanceof ApiError) {
        setError(t('onboarding.saveError'));
      } else {
        setError(t('auth.somethingWrong'));
      }
      submitting.current = false;
      setLoading(false);
    }
  };

  return (
    <FormScreen
      keyboardBarTopInset={insets.top}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + spacing.md }]}
      actions={[
        {
          kind: 'save',
          label: t('onboarding.finish'),
          onPress: () => void handleFinish(),
          loading,
        },
      ]}
    >
      <OnboardingProgress step={3} />

      <View style={styles.heading}>
        <Text style={[styles.eyebrow, { color: tokens.link }]}>{t('onboarding.stepLanguage')}</Text>
        <Text style={[styles.title, { color: tokens.text }]} accessibilityRole="header">
          {t('onboarding.languageTitle')}
        </Text>
        <Text style={[styles.sub, { color: tokens.textMuted }]}>
          {t('onboarding.languageSubtitle')}
        </Text>
      </View>

      <View style={styles.list} accessibilityRole="radiogroup">
        {SUPPORTED_LANGUAGES.map((lang) => {
          const isSelected = selected === lang;
          return (
            <AppPressable
              key={lang}
              onPress={() => choose(lang)}
              accessibilityRole="radio"
              accessibilityState={{ checked: isSelected }}
              accessibilityLabel={LANGUAGE_NAMES[lang]}
              style={[
                styles.card,
                {
                  backgroundColor: isSelected ? tokens.primaryTint : tokens.surfaceRaised,
                  borderColor: isSelected ? tokens.primary : tokens.border,
                },
              ]}
            >
              <Text
                style={[
                  styles.name,
                  { color: tokens.text },
                  isSelected && { fontWeight: fontWeight.bold },
                ]}
              >
                {LANGUAGE_NAMES[lang]}
              </Text>
              {isSelected ? <Check size={22} color={tokens.primary} strokeWidth={3} /> : null}
            </AppPressable>
          );
        })}
      </View>

      {error ? (
        <Text style={[styles.error, { color: tokens.danger }]} accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: spacing.lg, gap: spacing.md, paddingBottom: spacing.lg },
  heading: { gap: spacing.xs, marginTop: spacing.md },
  eyebrow: {
    fontSize: fontSize.xs,
    fontWeight: fontWeight.bold,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
  },
  title: { fontSize: 28, fontWeight: '800', letterSpacing: -0.5 },
  sub: { fontSize: fontSize.base, lineHeight: 22 },
  list: { gap: spacing.sm },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 56,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1.5,
  },
  name: { fontSize: fontSize.lg },
  error: { fontSize: fontSize.sm },
});
