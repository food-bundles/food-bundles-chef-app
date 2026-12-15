import { useState } from 'react';
import { Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Coins } from 'lucide-react-native';
import { FormScreen } from '@/components/ui/FormScreen';
import { ListRow } from '@/components/ui/ListRow';
import { AppScreen, AppHeader } from '@/components/ui/AppScreen';
import { useKitchenStore } from '@/store/kitchen-store';
import { useUpdateKitchen, useArchiveKitchen } from '@/features/kitchens/useKitchens';
import { kitchenSchema, type KitchenFormValues } from '@/features/kitchens/kitchen-schema';
import { DEFAULT_CLOSING_TIME, DEFAULT_OPENING_TIME } from '@/store/kitchen-store';
import { KitchenFormFields } from '@/features/kitchens/KitchenFormFields';
import { askForPhoto } from '@/features/media/photo-picker';
import { imageSource, useKitchenImage } from '@/features/media/usePhotos';
import { useTheme } from '@/providers/ThemeProvider';
import { fontSize, radius, spacing } from '@/lib/theme';
import type { FormAction } from '@/components/ui/FormActionButton';
import { photoErrorKey } from '@/features/media/photo-errors';

export default function KitchenDetailScreen() {
  const { t } = useTranslation();
  const tk = useTheme();
  const insets = useSafeAreaInsets();
  const { kitchenId } = useLocalSearchParams<{ kitchenId: string }>();
  const kitchen = useKitchenStore((s) => s.kitchens.find((k) => k.id === kitchenId));
  const updateKitchen = useUpdateKitchen();
  const archiveKitchen = useArchiveKitchen();
  // A just-picked photo shows while it uploads; otherwise the saved image (round 3, R2).
  const [pickedUri, setPickedUri] = useState<string | null>(null);
  const kitchenImage = useKitchenImage();

  const { control, handleSubmit, setValue, formState: { errors, isSubmitting, isDirty } } = useForm<KitchenFormValues>({
    resolver: zodResolver(kitchenSchema),
    defaultValues: {
      name: kitchen?.name ?? '',
      address: kitchen?.address ?? '',
      cuisineType: kitchen?.cuisineType ?? '',
      seatingCapacity: kitchen?.seatingCapacity?.toString() ?? '',
      country: kitchen?.country ?? '',
      currency: kitchen?.currency ?? '',
      timezone: kitchen?.timezone ?? '',
      openingTime: kitchen?.openingTime ?? DEFAULT_OPENING_TIME,
      closingTime: kitchen?.closingTime ?? DEFAULT_CLOSING_TIME,
    },
  });

  if (!kitchen) {
    return (
      <AppScreen>
        <AppHeader title={t('kitchens.title')} showBack />
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: tk.surface }}>
          <Text style={{ color: tk.textMuted }}>{t('kitchens.notFound')}</Text>
        </View>
      </AppScreen>
    );
  }

  const photoUri = pickedUri ?? imageSource(kitchen.imageUrl);

  const showPhotoPicker = () => {
    if (kitchenImage.isPending) return;
    askForPhoto(
      (uri) => {
        setPickedUri(uri);
        kitchenImage.mutate(
          { kitchenId: kitchen.id, localUri: uri },
          { onSettled: () => setPickedUri(null) },
        );
      },
      kitchen.imageUrl
        ? () => kitchenImage.mutate({ kitchenId: kitchen.id, localUri: null })
        : undefined,
    );
  };

  const onSubmit = async (values: KitchenFormValues) => {
    try {
      await updateKitchen.mutateAsync({
        kitchenId: kitchen.id,
        body: {
          name: values.name,
          address: values.address || null,
          location: values.cuisineType || null,
          country: values.country,
          timezone: values.timezone,
          opening_time: values.openingTime,
          closing_time: values.closingTime,
        },
      });
      router.back();
    } catch {
      // updateKitchen.isError renders the inline message
    }
  };

  const handleArchive = async () => {
    try {
      await archiveKitchen.mutateAsync(kitchen.id);
      router.replace('/(app)/kitchens');
    } catch {
      // archiveKitchen.isError renders the inline message
    }
  };

  const isPending = isSubmitting || updateKitchen.isPending;
  const actions: FormAction[] = [
    {
      kind: 'update',
      label: isPending ? t('kitchens.saving') : t('kitchens.saveButton'),
      onPress: () => void handleSubmit(onSubmit)(),
      loading: isPending,
      disabled: !isDirty || archiveKitchen.isPending,
    },
  ];
  if (!kitchen.isArchived) {
    actions.push({
      kind: 'remove',
      label: t('kitchens.archiveKitchen'),
      onPress: () => void handleArchive(),
      loading: archiveKitchen.isPending,
      disabled: isPending,
      confirm: {
        title: t('kitchens.archiveDialogTitle'),
        message: t('kitchens.archiveDialogMessage'),
        confirmLabel: t('kitchens.archiveConfirm'),
        cancelLabel: t('common.cancel'),
      },
    });
  }

  return (
    <FormScreen
      contentContainerStyle={{ padding: 0, gap: 0, paddingBottom: 24 }}
      keyboardBarTopInset={insets.top}
      actions={actions}
      footerNote={
        !isDirty ? (
          <Text style={{ color: tk.textMuted, fontSize: fontSize.xs, textAlign: 'center' }}>{t('kitchens.noChanges')}</Text>
        ) : null
      }
    >
      <KitchenFormFields
        control={control}
        errors={errors}
        eyebrow={t('kitchens.detailsEyebrow')}
        title={kitchen.name}
        subtitle={[kitchen.cuisineType, kitchen.address].filter(Boolean).join(' · ') || undefined}
        photoUri={photoUri}
        onPickPhoto={showPhotoPicker}
        photoLabel={t('kitchens.changePhotoLabel')}
        setValue={setValue}
        currencyLocked
      >
        {!kitchen.isArchived ? (
          <ListRow
            icon={<Coins size={16} color={tk.link} />}
            title={t('currencyChange.entryTitle')}
            subtitle={t('currencyChange.entrySubtitle', { currency: kitchen.currency })}
            onPress={() => router.push({ pathname: '/(app)/kitchens/change-currency', params: { kitchenId: kitchen.id } })}
            chevron
            accessibilityHint={t('currencyChange.entryHint')}
          />
        ) : null}
        {kitchen.isArchived ? (
          <View style={{ paddingVertical: spacing.sm, borderRadius: radius.lg, backgroundColor: tk.surfaceSunken, alignItems: 'center' }}>
            <Text style={{ color: tk.textMuted, fontSize: fontSize.sm }}>{t('kitchens.isArchived')}</Text>
          </View>
        ) : null}
        {kitchenImage.isPending ? (
          <Text style={{ color: tk.textMuted, fontSize: fontSize.sm, textAlign: 'center' }}>
            {t('media.uploading')}
          </Text>
        ) : kitchenImage.isError ? (
          <Text style={{ color: tk.danger, fontSize: fontSize.sm, textAlign: 'center' }} accessibilityRole="alert">
            {t(photoErrorKey(kitchenImage.error))}
          </Text>
        ) : null}
        {updateKitchen.isError || archiveKitchen.isError ? (
          <Text style={{ color: tk.danger, fontSize: fontSize.sm, textAlign: 'center' }} accessibilityRole="alert">
            {archiveKitchen.isError ? t('kitchens.archiveError') : t('kitchens.saveError')}
          </Text>
        ) : null}
      </KitchenFormFields>
    </FormScreen>
  );
}
