/**
 * Settings > Regional settings: the active kitchen's country and time zone.
 * The currency is read-only here: the backend only changes it through the convert /
 * relabel flow (KitchenUpdateRequest accepts an unchanged currency only), which opens
 * from the "Change currency" row.
 */
import { Text, View } from 'react-native';
import { router } from 'expo-router';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Coins } from 'lucide-react-native';
import { AppHeader, AppScreen } from '@/components/ui/AppScreen';
import { FormScreen } from '@/components/ui/FormScreen';
import { ListRow } from '@/components/ui/ListRow';
import type { FormAction } from '@/components/ui/FormActionButton';
import { RegionFields } from '@/features/kitchens/RegionFields';
import type { KitchenFormValues } from '@/features/kitchens/kitchen-schema';
import { useUpdateKitchen } from '@/features/kitchens/useKitchens';
import { useKitchenStore } from '@/store/kitchen-store';
import { useTheme } from '@/providers/ThemeProvider';
import { fontSize, spacing } from '@/lib/theme';

export default function RegionalSettingsScreen() {
  const { t } = useTranslation();
  const tk = useTheme();
  const insets = useSafeAreaInsets();
  const kitchen = useKitchenStore((s) => s.activeKitchen);
  const updateKitchen = useUpdateKitchen();

  const {
    control,
    handleSubmit,
    setValue,
    setError,
    formState: { errors, isDirty, isSubmitting },
  } = useForm<KitchenFormValues>({
    defaultValues: {
      country: kitchen?.country ?? '',
      currency: kitchen?.currency ?? '',
      timezone: kitchen?.timezone ?? '',
    },
  });

  if (!kitchen) {
    return (
      <AppScreen>
        <AppHeader title={t('settings.regional.title')} showBack />
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: tk.textMuted }}>{t('kitchens.notFound')}</Text>
        </View>
      </AppScreen>
    );
  }

  const onSubmit = async (values: KitchenFormValues) => {
    if (!values.country) {
      setError('country', { message: 'required' });
      return;
    }
    if (!values.timezone) {
      setError('timezone', { message: 'required' });
      return;
    }
    try {
      await updateKitchen.mutateAsync({
        kitchenId: kitchen.id,
        body: { country: values.country, timezone: values.timezone },
      });
      router.back();
    } catch {
      // updateKitchen.isError renders the inline message
    }
  };

  const isPending = isSubmitting || updateKitchen.isPending;
  const actions: FormAction[] = [
    {
      kind: 'update',
      label: isPending ? t('kitchens.saving') : t('kitchens.saveButton'),
      onPress: () => void handleSubmit(onSubmit)(),
      loading: isPending,
      disabled: !isDirty,
    },
  ];

  return (
    <AppScreen>
      <AppHeader title={t('settings.regional.title')} showBack />
      <FormScreen
        contentContainerStyle={{ padding: spacing.md, gap: spacing.md }}
        keyboardBarTopInset={insets.top}
        actions={actions}
        footerNote={
          !isDirty ? (
            <Text style={{ color: tk.textMuted, fontSize: fontSize.xs, textAlign: 'center' }}>
              {t('kitchens.noChanges')}
            </Text>
          ) : null
        }
      >
        <Text style={{ color: tk.textMuted, fontSize: fontSize.sm }}>
          {t('settings.regional.intro', { kitchen: kitchen.name })}
        </Text>
        <RegionFields control={control} errors={errors} setValue={setValue} currencyLocked />
        {!kitchen.isArchived ? (
          <ListRow
            icon={<Coins size={16} color={tk.link} />}
            title={t('currencyChange.entryTitle')}
            subtitle={t('currencyChange.entrySubtitle', { currency: kitchen.currency })}
            onPress={() =>
              router.push({
                pathname: '/(app)/kitchens/change-currency',
                params: { kitchenId: kitchen.id },
              })
            }
            chevron
            accessibilityHint={t('currencyChange.entryHint')}
          />
        ) : null}
        {updateKitchen.isError ? (
          <Text
            style={{ color: tk.danger, fontSize: fontSize.sm, textAlign: 'center' }}
            accessibilityRole="alert"
          >
            {t('kitchens.saveError')}
          </Text>
        ) : null}
      </FormScreen>
    </AppScreen>
  );
}
