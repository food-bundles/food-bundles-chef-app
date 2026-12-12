import { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Check,
  Box,
  ShoppingCart,
  Truck,
  FileText,
  UtensilsCrossed,
  Sparkles,
} from 'lucide-react-native';
import { FormScreen } from '@/components/ui/FormScreen';
import { useKitchenStore } from '@/store/kitchen-store';
import { useUpdateFeatureFlags } from '@/features/kitchens/useFeatureFlags';
import { colors, authPalette, spacing, fontSize, fontWeight } from '@/lib/theme';
import type { FeatureFlags } from '@/features/kitchens/types';

interface FeatureOption {
  key: keyof FeatureFlags;
  icon: typeof Box;
  titleKey: string;
  descKey: string;
}

const FEATURES: FeatureOption[] = [
  {
    key: 'stock',
    icon: Box,
    titleKey: 'onboarding.featuresStock',
    descKey: 'onboarding.featuresStockDesc',
  },
  {
    key: 'requisition',
    icon: ShoppingCart,
    titleKey: 'onboarding.featuresRequisition',
    descKey: 'onboarding.featuresRequisitionDesc',
  },
  {
    key: 'receiving',
    icon: Truck,
    titleKey: 'onboarding.featuresReceiving',
    descKey: 'onboarding.featuresReceivingDesc',
  },
  {
    key: 'commands',
    icon: FileText,
    titleKey: 'onboarding.featuresCommands',
    descKey: 'onboarding.featuresCommandsDesc',
  },
  {
    key: 'menu',
    icon: UtensilsCrossed,
    titleKey: 'onboarding.featuresMenu',
    descKey: 'onboarding.featuresMenuDesc',
  },
  {
    key: 'assistant',
    icon: Sparkles,
    titleKey: 'onboarding.featuresAssistant',
    descKey: 'onboarding.featuresAssistantDesc',
  },
];

export default function OnboardingFeaturesScreen() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const activeKitchen = useKitchenStore((s) => s.activeKitchen);
  const updateFeatures = useUpdateFeatureFlags(activeKitchen?.id);

  // Default: stock and requisition enabled (backend defaults)
  const [selected, setSelected] = useState<FeatureFlags>({
    stock: true,
    requisition: true,
    commands: false,
    menu: false,
    receiving: false,
    assistant: false,
  });

  const toggleFeature = (key: keyof FeatureFlags) => {
    setSelected((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleContinue = async () => {
    if (!activeKitchen?.id) {
      router.push('/(onboarding)/language');
      return;
    }

    try {
      await updateFeatures.mutateAsync(selected);
      router.push('/(onboarding)/language');
    } catch {
      // Error shown inline by mutation
    }
  };

  const isPending = updateFeatures.isPending;

  return (
    <FormScreen
      contentContainerStyle={{ padding: 0, gap: 0, paddingBottom: 24 }}
      keyboardBarTopInset={insets.top}
      actions={[
        {
          kind: 'create',
          label: t('common.continue'),
          onPress: () => void handleContinue(),
          loading: isPending,
        },
      ]}
    >
      {/* Progress indicator */}
      <View style={styles.progress}>
        <View style={[styles.progressDot, styles.progressDotActive]} />
        <View style={[styles.progressDot, styles.progressDotActive]} />
        <View style={[styles.progressDot, styles.progressDotActive]} />
        <View style={styles.progressDot} />
      </View>

      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.eyebrow}>{t('onboarding.stepFeatures')}</Text>
        <Text style={styles.heading}>{t('onboarding.featuresTitle')}</Text>
        <Text style={styles.sub}>{t('onboarding.featuresSubtitle')}</Text>
      </View>

      {/* Feature options */}
      <View style={styles.features}>
        {FEATURES.map(({ key, icon: Icon, titleKey, descKey }) => (
          <TouchableOpacity
            key={key}
            style={[styles.featureCard, selected[key] && styles.featureCardSelected]}
            onPress={() => toggleFeature(key)}
            activeOpacity={0.7}
          >
            <View style={styles.featureContent}>
              <View style={[styles.iconCircle, selected[key] && styles.iconCircleSelected]}>
                <Icon
                  size={24}
                  color={selected[key] ? colors.white : authPalette.bodyText}
                  strokeWidth={1.75}
                />
              </View>
              <View style={styles.featureText}>
                <Text style={[styles.featureTitle, selected[key] && styles.featureTitleSelected]}>
                  {t(titleKey)}
                </Text>
                <Text style={styles.featureDesc}>{t(descKey)}</Text>
              </View>
            </View>
            {selected[key] && (
              <View style={styles.checkmark}>
                <Check size={20} color={colors.action} strokeWidth={2.5} />
              </View>
            )}
          </TouchableOpacity>
        ))}
      </View>

      {updateFeatures.isError && <Text style={styles.error}>{t('onboarding.saveError')}</Text>}
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  progress: {
    flexDirection: 'row',
    gap: 8,
    marginHorizontal: 24,
    marginBottom: 32,
    marginTop: 16,
  },
  progressDot: {
    width: 32,
    height: 4,
    backgroundColor: authPalette.card,
    borderRadius: 2,
  },
  progressDotActive: {
    backgroundColor: colors.action,
  },
  header: {
    paddingHorizontal: 24,
    marginBottom: 24,
  },
  eyebrow: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.medium,
    color: colors.action,
    marginBottom: 8,
  },
  heading: {
    fontSize: fontSize.xl + 4,
    fontWeight: fontWeight.bold,
    color: authPalette.heading,
    marginBottom: 8,
  },
  sub: {
    fontSize: fontSize.base,
    color: authPalette.bodyText,
    lineHeight: fontSize.base * 1.5,
  },
  features: {
    paddingHorizontal: 24,
    gap: 12,
  },
  featureCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: authPalette.card,
    borderRadius: 12,
    padding: 16,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  featureCardSelected: {
    backgroundColor: colors.actionFaded,
    borderColor: colors.action,
  },
  featureContent: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  iconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: authPalette.iconBg,
    justifyContent: 'center',
    alignItems: 'center',
  },
  iconCircleSelected: {
    backgroundColor: colors.action,
  },
  featureText: {
    flex: 1,
  },
  featureTitle: {
    fontSize: fontSize.base,
    fontWeight: fontWeight.semibold,
    color: authPalette.heading,
    marginBottom: 4,
  },
  featureTitleSelected: {
    color: authPalette.heading,
  },
  featureDesc: {
    fontSize: fontSize.sm,
    color: authPalette.bodyText,
    lineHeight: fontSize.sm * 1.4,
  },
  checkmark: {
    marginLeft: 12,
  },
  error: {
    color: colors.error,
    fontSize: fontSize.sm,
    textAlign: 'center',
    marginTop: 16,
    paddingHorizontal: 24,
  },
});
