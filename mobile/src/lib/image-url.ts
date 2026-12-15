/**
 * Turn a stored image URL into one the app can load.
 *
 * Cloudinary returns full https URLs. The backend's local storage (development) returns a path
 * such as "/storage/chefs/x.jpg", served from the API's origin (not under /api/v1).
 *
 * @param url The stored URL or path; null/empty means "no image".
 * @param apiBaseUrl The API base URL, e.g. "https://api.example.com/api/v1".
 * @returns A loadable URL, or null when there is no usable image.
 */
export function resolveImageUrl(url: string | null | undefined, apiBaseUrl: string): string | null {
  const value = (url ?? '').trim();
  if (!value) return null;
  if (/^https?:\/\//i.test(value)) return value;
  if (!value.startsWith('/')) return null;
  const origin = /^(https?:\/\/[^/]+)/i.exec(apiBaseUrl)?.[1];
  return origin ? `${origin}${value}` : null;
}
