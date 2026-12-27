/**
 * Gallery access (security hardening S5): Android opens the system photo picker without asking
 * for a storage permission; iOS still asks for the photo library; the camera is always asked.
 */
import { Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { canOpenGallery, canOpenPhotoSource } from '@/features/media/gallery-access';

jest.mock('expo-image-picker', () => {
  const actual = jest.requireActual<typeof ImagePicker>('expo-image-picker');
  return {
    PermissionStatus: actual.PermissionStatus,
    requestMediaLibraryPermissionsAsync: jest.fn(),
    requestCameraPermissionsAsync: jest.fn(),
  };
});

const libraryPermission = jest.mocked(ImagePicker.requestMediaLibraryPermissionsAsync);
const cameraPermission = jest.mocked(ImagePicker.requestCameraPermissionsAsync);

function answer(status: ImagePicker.PermissionStatus): ImagePicker.MediaLibraryPermissionResponse {
  return {
    status,
    granted: status === ImagePicker.PermissionStatus.GRANTED,
    canAskAgain: true,
    expires: 'never',
  };
}

describe('gallery access', () => {
  beforeEach(() => {
    libraryPermission.mockReset();
    cameraPermission.mockReset();
  });

  it('opens the gallery on Android without asking for a permission', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    await expect(canOpenGallery()).resolves.toBe(true);
    expect(libraryPermission).not.toHaveBeenCalled();
  });

  it('asks for the photo library on iOS and follows the answer', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    libraryPermission.mockResolvedValueOnce(answer(ImagePicker.PermissionStatus.DENIED));
    await expect(canOpenGallery()).resolves.toBe(false);
    libraryPermission.mockResolvedValueOnce(answer(ImagePicker.PermissionStatus.GRANTED));
    await expect(canOpenGallery()).resolves.toBe(true);
  });

  it('always asks for the camera, also on Android', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    cameraPermission.mockResolvedValueOnce(answer(ImagePicker.PermissionStatus.DENIED));
    await expect(canOpenPhotoSource(true)).resolves.toBe(false);
    expect(cameraPermission).toHaveBeenCalledTimes(1);
    expect(libraryPermission).not.toHaveBeenCalled();
  });
});
