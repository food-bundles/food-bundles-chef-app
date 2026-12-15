import { persistStorage } from '@/lib/persist-storage';
import type { OnboardingState } from '@/domain/rules/onboarding';

/**
 * Offline cache of the LAST onboarding state the server reported, per chef.
 *
 * Round 3: the server decides every onboarding step. This cache is only read when the server
 * cannot be reached at start-up, so an offline start opens the app instead of re-asking.
 * It never forces a step while the server is reachable.
 */
const CACHE_KEY = 'fb.chef.onboarding_cache';

function keyFor(chefId: string): string {
  return `${CACHE_KEY}.${chefId}`;
}

function isOnboardingState(value: unknown): value is OnboardingState {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.profileComplete === 'boolean' &&
    typeof v.kitchenComplete === 'boolean' &&
    typeof v.languageComplete === 'boolean'
  );
}

/** The cached server state for this chef, or null when none was cached (or it is unreadable). */
export async function loadCachedOnboarding(chefId: string): Promise<OnboardingState | null> {
  const json = await persistStorage.getItem(keyFor(chefId));
  if (typeof json !== 'string') return null;
  try {
    const parsed: unknown = JSON.parse(json);
    return isOnboardingState(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/** Remember what the server reported, for the next offline start. */
export async function saveCachedOnboarding(chefId: string, state: OnboardingState): Promise<void> {
  await persistStorage.setItem(keyFor(chefId), JSON.stringify(state));
}
