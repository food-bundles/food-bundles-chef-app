/**
 * Blocked Feature Screen
 * 
 * Shown when a deep link navigates to a disabled feature.
 * Explains why the feature is hidden and offers to open Settings > Features.
 */

import { StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Lock, Settings } from 'lucide-react-native';
import { AppScreen } from '@/components/ui/AppScreen';
import { AppButton } from '@/components/ui/AppButton';
import { useTheme } from '@/providers/ThemeProvider';
import { fontSize, fontWeight, radius, spacing } from '@/lib/theme';

type FeatureName = 'commands' | 'menu' | 'receiving';

export default function FeatureBlockedScreen() {
  const { t } = useTranslation();
  const tk = useTheme();
  const params = useLocalSearchParams<{ feature?: string }>();
  
  const feature = (params.feature ?? 'commands') as FeatureName;

  const featureTitles: Record<FeatureName, string> = {
    commands: t('tabs.commands'),
    menu: t('tabs.menu'),
    receiving: t('tabs.receive'),
  };

  const featureDescriptions: Record<FeatureName, string> = {
    commands: t('featureBlocked.commandsDesc'),
    menu: t('featureBlocked.menuDesc'),
    receiving: t('featureBlocked.receivingDesc'),
  };

  return (
    <AppScreen
      title={t('featureBlocked.title')}
      showBack
      onBack={() => router.back()}
    >
      <View style={styles.container}>
        <View style={[styles.iconCircle, { backgroundColor: tk.surfaceSunken }]}>
          <Lock size={48} color={tk.textMuted} strokeWidth={1.5} />
        </View>

        <Text style={[styles.heading, { color: tk.text }]}>
          {t('featureBlocked.heading', { feature: featureTitles[feature] })}
        </Text>

        <Text style={[styles.description, { color: tk.textMuted }]}>
          {featureDescriptions[feature]}
        </Text>

        <Text style={[styles.hint, { color: tk.textMuted }]}>
          {t('featureBlocked.hint')}
        </Text>

        <View style={styles.actions}>
          <AppButton
            label={t('featureBlocked.openSettings')}
            onPress={() => router.push('/(app)/settings/features')}
            icon={Settings}
            variant="primary"
          />
          <AppButton
            label={t('common.goBack')}
            onPress={() => router.back()}
            variant="ghost"
          />
        </View>
      </View>
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.lg,
    gap: spacing.lg,
  },
  iconCircle: {
    width: 96,
    height: 96,
    borderRadius: 48,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  heading: {
    fontSize: fontSize['2xl'],
    fontWeight: fontWeight.bold,
    textAlign: 'center',
  },
  description: {
    fontSize: fontSize.base,
    textAlign: 'center',
    lineHeight: fontSize.base * 1.5,
    maxWidth: 400,
  },
  hint: {
    fontSize: fontSize.sm,
    textAlign: 'center',
    marginTop: spacing.sm,
  },
  actions: {
    width: '100%',
    gap: spacing.sm,
    marginTop: spacing.lg,
  },
});
