/**
 * One photo picker for the chef photo and the kitchen image (round 3, R2).
 */
import { Alert } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import i18n from '@/i18n';

/** Open the camera or the gallery; returns the picked file URI, or null (cancelled/denied). */
export async function pickPhoto(fromCamera: boolean): Promise<string | null> {
  const t = i18n.t.bind(i18n);
  const perm = fromCamera
    ? await ImagePicker.requestCameraPermissionsAsync()
    : await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (perm.status !== 'granted') {
    Alert.alert(t('kitchens.photoPermissionTitle'), t('kitchens.photoPermissionBody'));
    return null;
  }
  const options: ImagePicker.ImagePickerOptions = {
    allowsEditing: true,
    aspect: [1, 1],
    quality: 0.8,
  };
  const result = fromCamera
    ? await ImagePicker.launchCameraAsync(options)
    : await ImagePicker.launchImageLibraryAsync(options);
  return result.canceled ? null : (result.assets[0]?.uri ?? null);
}

/**
 * Ask Camera / Gallery (and Remove when a photo is set), then report the choice.
 *
 * @param onPicked Called with the picked file URI.
 * @param onRemove When given, a "Remove photo" choice is offered.
 */
export function askForPhoto(onPicked: (uri: string) => void, onRemove?: () => void): void {
  const t = i18n.t.bind(i18n);
  const choose = (fromCamera: boolean) => {
    void pickPhoto(fromCamera).then((uri) => {
      if (uri) onPicked(uri);
    });
  };
  Alert.alert(t('kitchens.photoTitle'), t('kitchens.photoSource'), [
    { text: t('common.camera'), onPress: () => choose(true) },
    { text: t('common.gallery'), onPress: () => choose(false) },
    ...(onRemove
      ? [{ text: t('media.removePhoto'), style: 'destructive' as const, onPress: onRemove }]
      : []),
    { text: t('common.cancel'), style: 'cancel' as const },
  ]);
}
