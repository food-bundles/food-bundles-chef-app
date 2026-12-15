/**
 * Spot kitchens that look like accidental copies (round 3: "Test / Kigali" was created twice).
 * The app only flags them; the chef decides and archives with the existing Archive action.
 */

export interface KitchenIdentity {
  id: string;
  name: string;
  /** The city (sent to the backend as `location`). */
  cuisineType?: string | null;
}

function key(k: KitchenIdentity): string {
  const norm = (v: string | null | undefined) =>
    (v ?? '').split(/\s+/).filter(Boolean).join(' ').toLowerCase();
  return `${norm(k.name)}|${norm(k.cuisineType)}`;
}

/**
 * Ids of kitchens that repeat an earlier kitchen's name and city (case and spaces ignored).
 * The first one in the list (the oldest, as the server sorts by creation) is the original
 * and is never flagged.
 */
export function duplicateKitchenIds(kitchens: readonly KitchenIdentity[]): Set<string> {
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  for (const kitchen of kitchens) {
    const k = key(kitchen);
    if (seen.has(k)) duplicates.add(kitchen.id);
    else seen.add(k);
  }
  return duplicates;
}
