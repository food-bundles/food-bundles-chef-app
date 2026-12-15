/**
 * The message to show when a chef photo or kitchen image could not be saved. The server refuses
 * anything but JPEG, PNG or WebP (415 IMAGE_TYPE_NOT_ALLOWED) and files over its limit
 * (413 IMAGE_TOO_LARGE); storage can be down (503 IMAGE_STORAGE_UNAVAILABLE).
 */
import { ApiError } from '@/api/errors';

export type PhotoErrorKey =
  'media.photoWrongType' | 'media.photoTooLarge' | 'media.photoStorageDown' | 'media.photoFailed';

/** The i18n key for a failed photo upload (falls back to the general "check your connection"). */
export function photoErrorKey(error: unknown): PhotoErrorKey {
  if (!(error instanceof ApiError)) return 'media.photoFailed';
  if (error.errorCode === 'IMAGE_TYPE_NOT_ALLOWED' || error.status === 415) {
    return 'media.photoWrongType';
  }
  if (error.errorCode === 'IMAGE_TOO_LARGE' || error.status === 413) return 'media.photoTooLarge';
  if (error.errorCode === 'IMAGE_STORAGE_UNAVAILABLE') return 'media.photoStorageDown';
  return 'media.photoFailed';
}
