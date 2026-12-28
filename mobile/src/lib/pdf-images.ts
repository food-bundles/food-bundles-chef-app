/**
 * Product photos for the shared requisition PDF.
 *
 * Photos are downloaded and embedded as data URIs so the PDF shows them even when it is opened
 * offline or the print engine does not wait for remote images. A photo that is slow, too big or
 * fails is left out (the PDF shows the product's initial instead): sharing never fails because
 * of a photo.
 */

/** Longest wait for one photo. */
export const PDF_IMAGE_TIMEOUT_MS = 6000;
/** Biggest photo embedded (bytes); bigger ones are left out to keep the PDF small. */
export const PDF_IMAGE_MAX_BYTES = 300_000;
/**
 * Most photo bytes embedded in one PDF (UI feedback, 28 Dec): a requisition with many large
 * Food Bundles photos made the print engine fail. Photos past the budget show the initial.
 */
export const PDF_IMAGES_TOTAL_BYTES = 2_000_000;
/** Photos downloaded at the same time. */
const CONCURRENCY = 4;

/** True for an https URL we may download a product photo from. */
export function isDownloadableImageUrl(url: string | null | undefined): url is string {
  return typeof url === 'string' && /^https:\/\/[^\s"'<>]+$/.test(url);
}

function blobToDataUri(blob: Blob): Promise<string | null> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : null);
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(blob);
  });
}

async function fetchAsDataUri(url: string): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PDF_IMAGE_TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    const type = res.headers.get('content-type') ?? '';
    if (!type.startsWith('image/')) return null;
    const blob = await res.blob();
    if (blob.size === 0 || blob.size > PDF_IMAGE_MAX_BYTES) return null;
    const uri = await blobToDataUri(blob);
    return uri && uri.startsWith('data:image/') ? uri : null;
  } catch {
    // Offline, timeout or a broken photo: the PDF uses the product's initial instead.
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Data URIs for the given photo URLs, in the same order (null where a photo could not be
 * embedded). The same URL is downloaded once.
 */
export async function embedPdfImages(
  urls: readonly (string | null | undefined)[],
): Promise<(string | null)[]> {
  const unique = [...new Set(urls.filter(isDownloadableImageUrl))];
  const found = new Map<string, string | null>();
  let budget = PDF_IMAGES_TOTAL_BYTES;
  for (let i = 0; i < unique.length && budget > 0; i += CONCURRENCY) {
    const batch = unique.slice(i, i + CONCURRENCY);
    const results = await Promise.all(batch.map(fetchAsDataUri));
    batch.forEach((url, j) => {
      const uri = results[j] ?? null;
      if (uri !== null && uri.length <= budget) {
        budget -= uri.length;
        found.set(url, uri);
      } else {
        found.set(url, null);
      }
    });
  }
  return urls.map((u) => (isDownloadableImageUrl(u) ? (found.get(u) ?? null) : null));
}
