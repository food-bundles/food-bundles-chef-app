import { useState, useEffect, useRef } from 'react';
import { Text, StyleSheet } from 'react-native';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FormScreen } from '@/components/ui/FormScreen';
import { useCreateKitchen } from '@/features/kitchens/useKitchens';
import {
  kitchenSchema,
  restoreKitchenDraft,
  type KitchenFormValues,
} from '@/features/kitchens/kitchen-schema';
import { DEFAULT_CLOSING_TIME, DEFAULT_OPENING_TIME } from '@/store/kitchen-store';
import { KitchenFormFields } from '@/features/kitchens/KitchenFormFields';
import { useTheme } from '@/providers/ThemeProvider';
import { deviceRegionDefaults } from '@/lib/regions';
import { continueOnboarding } from '@/features/authentication/start-gate';
import { askForPhoto } from '@/features/media/photo-picker';
import { useKitchenImage } from '@/features/media/usePhotos';
import { useSessionStore } from '@/store/session-store';
import { useKitchenDraftStore } from '@/features/kitchens/kitchen-draft-store';
import { OnboardingProgress } from '@/features/authentication/OnboardingProgress';

export default function OnboardingKitchenScreen() {
  const { t } = useTranslation();
  const tk = useTheme();
  const insets = useSafeAreaInsets();
  const chef = useSessionStore((s) => s.chef);
  const createKitchen = useCreateKitchen();
  const draft = useKitchenDraftStore((s) => s.draft);
  const saveDraft = useKitchenDraftStore((s) => s.saveDraft);
  const clearDraft = useKitchenDraftStore((s) => s.clearDraft);
  const [photoUri, setPhotoUri] = useState<string | null>(draft?.photoUri ?? null);
  const kitchenImage = useKitchenImage();

  // Auto-detect region from device or phone number
  const chefPhone = chef?.phoneNumber;
  const chefCountry = chef?.country; // Saved country from backend profile
  const deviceRegion = deviceRegionDefaults(chefCountry, chefPhone);

  const {
    control,
    handleSubmit,
    setValue,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<KitchenFormValues>({
    resolver: zodResolver(kitchenSchema),
    // A restored draft never blanks the defaults (round 3: "Opens at" came back empty).
    defaultValues: restoreKitchenDraft(draft, {
      name: '',
      address: '',
      cuisineType: '',
      seatingCapacity: '',
      country: deviceRegion.country ?? 'RW',
      currency: deviceRegion.currency ?? 'RWF',
      timezone: deviceRegion.timezone ?? 'Africa/Kigali',
      openingTime: DEFAULT_OPENING_TIME,
      closingTime: DEFAULT_CLOSING_TIME,
    }),
  });
  // Client lock: a second tap while the first create is in flight does nothing.
  const submitting = useRef(false);

  // Auto-save draft as form values change
  useEffect(() => {
    const subscription = watch((value) => {
      saveDraft({
        name: value.name ?? '',
        address: value.address ?? '',
        cuisineType: value.cuisineType ?? '',
        seatingCapacity: value.seatingCapacity ?? '',
        country: value.country ?? 'RW',
        currency: value.currency ?? 'RWF',
        timezone: value.timezone ?? 'Africa/Kigali',
        openingTime: value.openingTime ?? DEFAULT_OPENING_TIME,
        closingTime: value.closingTime ?? DEFAULT_CLOSING_TIME,
        photoUri,
      });
    });
    return () => subscription.unsubscribe();
  }, [watch, saveDraft, photoUri]);

  const showPhotoPicker = () =>
    askForPhoto((uri) => {
      setPhotoUri(uri);
      saveDraft({ photoUri: uri });
    });

  const onSubmit = async (values: KitchenFormValues) => {
    if (submitting.current) return;
    submitting.current = true;
    try {
      const created = await createKitchen.mutateAsync({
        name: values.name,
        address: values.address || null,
        location: values.cuisineType || null,
        country: values.country,
        currency: values.currency,
        timezone: values.timezone,
        opening_time: values.openingTime,
        closing_time: values.closingTime,
      });

      if (photoUri) {
        // Best effort (round 3, R2): the kitchen is saved; the image can be set again later
        // from the kitchen's page, so a failed upload does not hold up onboarding.
        await kitchenImage
          .mutateAsync({ kitchenId: created.id, localUri: photoUri })
          .catch(() => undefined);
      }

      // Clear draft after successful creation
      clearDraft();

      // The next missing step (language, or Home when it is already saved).
      await continueOnboarding('language');
    } catch {
      // createKitchen.isError renders the inline message below the fields
    } finally {
      submitting.current = false;
    }
  };

  const isPending = isSubmitting || createKitchen.isPending || kitchenImage.isPending;

  return (
    <FormScreen
      contentContainerStyle={{ padding: 0, gap: 0, paddingBottom: 24 }}
      keyboardBarTopInset={insets.top}
      actions={[
        {
          kind: 'create',
          label: t('common.continue'),
          onPress: () => void handleSubmit(onSubmit)(),
          loading: isPending,
        },
      ]}
    >
      <KitchenFormFields
        control={control}
        errors={errors}
        eyebrow={t('onboarding.stepKitchen')}
        title={t('onboarding.kitchenTitle')}
        subtitle={t('onboarding.kitchenSubtitle')}
        photoUri={photoUri}
        onPickPhoto={showPhotoPicker}
        photoLabel={t('kitchens.photoLabel')}
        setValue={setValue}
        hideRegionFields
        details="hidden"
        heroAccessory={<OnboardingProgress step={2} tone="onBrand" />}
      >
        {createKitchen.isError ? (
          <Text style={[styles.error, { color: tk.danger }]} accessibilityRole="alert">
            {t('onboarding.saveError')}
          </Text>
        ) : null}
      </KitchenFormFields>
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  error: { fontSize: 13, textAlign: 'center' },
});
