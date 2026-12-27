/**
 * Chef photo and kitchen image (round 3, R2).
 *
 * Backend: PUT /auth/me/photo, DELETE /auth/me/photo, PUT /kitchens/{id}/image,
 * DELETE /kitchens/{id}/image (`backend/app/modules/authentication/router.py`,
 * `backend/app/modules/kitchens/router.py`). JPEG/PNG/WebP up to 1 MB; the photo is resized and
 * re-encoded on the phone first (`prepareImageForAi`), which also drops GPS metadata.
 */
import { appClientHeaders } from '@/lib/app-client';
import type { ChefProfile } from './auth-api';
import { API_BASE_URL, REQUEST_TIMEOUT_MS } from './config';
import { responseToApiError, throwToApiError } from './errors';
import { getAccessToken, request } from './http-client';
import type { KitchenDto } from './kitchens-api';

async function putImage<T>(path: string, fileUri: string): Promise<T> {
  const token = await getAccessToken();
  const form = new FormData();
  form.append('file', { uri: fileUri, name: 'photo.jpg', type: 'image/jpeg' });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(`${API_BASE_URL}${path}`, {
      method: 'PUT',
      headers: { ...appClientHeaders(), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: form,
      signal: controller.signal,
    });
    if (!response.ok) throw await responseToApiError(response);
    return (await response.json()) as T;
  } catch (err) {
    throw throwToApiError(err);
  } finally {
    clearTimeout(timer);
  }
}

/** Upload the chef's photo (a prepared JPEG file URI). Returns the updated profile. */
export function uploadChefPhoto(fileUri: string): Promise<ChefProfile> {
  return putImage<ChefProfile>('/auth/me/photo', fileUri);
}

/** Remove the chef's photo; the initial is shown again. */
export function removeChefPhoto(): Promise<ChefProfile> {
  return request<ChefProfile>('/auth/me/photo', { method: 'DELETE' });
}

/** Upload the kitchen's image (a prepared JPEG file URI). Returns the updated kitchen. */
export function uploadKitchenImage(kitchenId: string, fileUri: string): Promise<KitchenDto> {
  return putImage<KitchenDto>(`/kitchens/${kitchenId}/image`, fileUri);
}

/** Remove the kitchen's image; the kitchen icon is shown again. */
export function removeKitchenImage(kitchenId: string): Promise<KitchenDto> {
  return request<KitchenDto>(`/kitchens/${kitchenId}/image`, { method: 'DELETE' });
}
