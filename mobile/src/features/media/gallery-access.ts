/**
 * Gallery access without a storage permission on Android (security hardening S5).
 */
import { Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';

/**
 * Whether the gallery may be opened now.
 *
 * On Android the image picker opens the system photo picker, which hands the app only the photo
 * the chef picks and needs no permission; asking for the media library there would request the
 * storage permissions the app no longer declares (and they would be refused on Android 9 to 12).
 * On iOS the photo library permission is asked as before.
 *
 * @returns true when the gallery can be opened.
 */
export async function canOpenGallery(): Promise<boolean> {
  if (Platform.OS === 'android') return true;
  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  return perm.status === 'granted';
}

/**
 * Ask for the camera or confirm the gallery can be opened.
 *
 * @param fromCamera true for the camera, false for the gallery.
 * @returns true when the chosen source can be opened.
 */
export async function canOpenPhotoSource(fromCamera: boolean): Promise<boolean> {
  if (!fromCamera) return canOpenGallery();
  const perm = await ImagePicker.requestCameraPermissionsAsync();
  return perm.status === 'granted';
}
