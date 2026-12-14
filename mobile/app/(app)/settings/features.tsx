import { ActivityIndicator, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { router, Stack } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useKitchenStore } from '@/store/kitchen-store';
import { useFeatureFlags, useUpdateFeatureFlags } from '@/features/kitchens/useFeatureFlags';
import { useTheme } from '@/providers/ThemeProvider';
import { fontSize, fontWeight, spacing } from '@/lib/theme';

interface FeatureRowProps {
  label: string;
  description: string;
  value: boolean;
  onValueChange: (value: boolean) => void;
  disabled?: boolean;
}

function FeatureRow({ label, description, value, onValueChange, disabled }: FeatureRowProps) {
  const tokens = useTheme();

  return (
    <View
      style={[
        styles.row,
        {
          backgroundColor: tokens.surfaceRaised,
          borderBottomColor: tokens.border,
          opacity: disabled ? 0.5 : 1,
        },
      ]}
    >
      <View style={styles.textContainer}>
        <Text style={[styles.label, { color: tokens.text }]}>{label}</Text>
        <Text style={[styles.description, { color: tokens.textMuted }]}>{description}</Text>
      </View>
      <Switch
        value={value}
        onValueChange={onValueChange}
        disabled={disabled}
        accessibilityLabel={label}
        accessibilityHint={description}
        trackColor={{ false: tokens.border, true: tokens.primary }}
        thumbColor={tokens.surfaceRaised}
      />
    </View>
  );
}

export default function FeaturesScreen() {
  const { t } = useTranslation();
  const tokens = useTheme();
  const insets = useSafeAreaInsets();
  const activeKitchen = useKitchenStore((s) => s.activeKitchen);
  const { data: features, isLoading } = useFeatureFlags(activeKitchen?.id);
  const updateFeatures = useUpdateFeatureFlags(activeKitchen?.id ?? '');

  if (!activeKitchen) {
    router.back();
    return null;
  }

  const handleToggle = (feature: keyof NonNullable<typeof features>, value: boolean) => {
    updateFeatures.mutate({ [feature]: value });
  };

  return (
    <View style={[styles.root, { backgroundColor: tokens.surface }]}>
      <Stack.Screen
        options={{
          title: t('settings.features.title', 'Features'),
          headerShown: true,
          headerStyle: { backgroundColor: tokens.surfaceRaised },
          headerTintColor: tokens.text,
        }}
      />

      {isLoading ? (
        <View style={styles.loading}>
          <ActivityIndicator size="large" color={tokens.primary} />
        </View>
      ) : (
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={[
            styles.content,
            { paddingTop: spacing.md, paddingBottom: insets.bottom + spacing.xl },
          ]}
        >
          <View style={[styles.section, { backgroundColor: tokens.surfaceRaised }]}>
            <Text style={[styles.sectionTitle, { color: tokens.textMuted }]}>
              {t('settings.features.coreFeatures', 'Core Features')}
            </Text>

            <FeatureRow
              label={t('settings.features.stock', 'Stock')}
              description={t('settings.features.stockDesc', 'View and manage inventory levels')}
              value={features?.stock ?? true}
              onValueChange={(value) => handleToggle('stock', value)}
            />

            <FeatureRow
              label={t('settings.features.requisition', 'Requisition')}
              description={t(
                'settings.features.requisitionDesc',
                'Create and send purchase requisitions',
              )}
              value={features?.requisition ?? true}
              onValueChange={(value) => handleToggle('requisition', value)}
            />
          </View>

          <View
            style={[
              styles.section,
              { backgroundColor: tokens.surfaceRaised, marginTop: spacing.lg },
            ]}
          >
            <Text style={[styles.sectionTitle, { color: tokens.textMuted }]}>
              {t('settings.features.optionalFeatures', 'Optional Features')}
            </Text>

            <FeatureRow
              label={t('settings.features.commands', 'Commands')}
              description={t('settings.features.commandsDesc', 'Record and track customer orders')}
              value={features?.commands ?? false}
              onValueChange={(value) => handleToggle('commands', value)}
            />

            <FeatureRow
              label={t('settings.features.menu', 'Menu')}
              description={t('settings.features.menuDesc', 'Manage menu items and recipes')}
              value={features?.menu ?? false}
              onValueChange={(value) => handleToggle('menu', value)}
            />

            <FeatureRow
              label={t('settings.features.receiving', 'Receiving')}
              description={t(
                'settings.features.receivingDesc',
                'Log deliveries and inspect quality',
              )}
              value={features?.receiving ?? false}
              onValueChange={(value) => handleToggle('receiving', value)}
            />

            <FeatureRow
              label={t('settings.features.sellingPrices')}
              description={t('settings.features.sellingPricesDesc')}
              value={features?.selling_prices ?? false}
              onValueChange={(value) => handleToggle('selling_prices', value)}
            />
          </View>

          <View
            style={[
              styles.section,
              { backgroundColor: tokens.surfaceRaised, marginTop: spacing.lg },
            ]}
          >
            <Text style={[styles.sectionTitle, { color: tokens.textMuted }]}>
              {t('settings.features.aiFeatures', 'AI Features')}
            </Text>

            <FeatureRow
              label={t('settings.features.assistant', 'AI Assistant')}
              description={t(
                'settings.features.assistantDesc',
                'Get AI-powered kitchen assistance',
              )}
              value={features?.assistant ?? true}
              onValueChange={(value) => handleToggle('assistant', value)}
            />
          </View>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  loading: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  scroll: {
    flex: 1,
  },
  content: {
    paddingHorizontal: spacing.md,
  },
  section: {
    borderRadius: 12,
    overflow: 'hidden',
  },
  sectionTitle: {
    fontSize: fontSize.xs,
    fontWeight: fontWeight.semibold,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
    borderBottomWidth: 1,
  },
  textContainer: {
    flex: 1,
    marginRight: spacing.md,
  },
  label: {
    fontSize: fontSize.base,
    fontWeight: fontWeight.semibold,
    marginBottom: spacing.xs,
  },
  description: {
    fontSize: fontSize.sm,
    lineHeight: fontSize.sm * 1.4,
  },
});
