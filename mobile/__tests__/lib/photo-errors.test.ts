import { ApiError } from '@/api/errors';
import { photoErrorKey } from '@/features/media/photo-errors';

describe('photoErrorKey', () => {
  it('names a refused file type', () => {
    const err = new ApiError('server', 'x', { status: 415, errorCode: 'IMAGE_TYPE_NOT_ALLOWED' });
    expect(photoErrorKey(err)).toBe('media.photoWrongType');
  });

  it('names a file that is too large', () => {
    expect(photoErrorKey(new ApiError('server', 'x', { status: 413 }))).toBe('media.photoTooLarge');
  });

  it('says when storage is down', () => {
    const err = new ApiError('server', 'x', {
      status: 503,
      errorCode: 'IMAGE_STORAGE_UNAVAILABLE',
    });
    expect(photoErrorKey(err)).toBe('media.photoStorageDown');
  });

  it('falls back to the general message', () => {
    expect(photoErrorKey(new ApiError('transport', 'offline'))).toBe('media.photoFailed');
    expect(photoErrorKey(new Error('boom'))).toBe('media.photoFailed');
  });
});
