/**
 * Onboarding flow logic and state management.
 */

export type OnboardingStep = 'profile' | 'kitchen' | 'language' | 'complete';

export interface OnboardingState {
  profileComplete: boolean;
  kitchenComplete: boolean;
  languageComplete: boolean;
}

/**
 * Determine the next onboarding step based on current state.
 */
export function getNextOnboardingStep(state: OnboardingState): OnboardingStep {
  if (!state.profileComplete) return 'profile';
  if (!state.kitchenComplete) return 'kitchen';
  if (!state.languageComplete) return 'language';
  return 'complete';
}

/** What the server says about the signed-in chef: the only facts that decide onboarding. */
export interface OnboardingFacts {
  name: string | null;
  /** The language the chef chose; null when never chosen. */
  language: string | null;
  /** Set once onboarding finished; older accounts may have it without a language. */
  onboardingCompletedAt: string | null;
  /** Kitchens that are not archived. */
  activeKitchenCount: number;
}

/**
 * Derive each step's state from server data (round 3: the server is the source of truth).
 *
 * - a name is saved → the profile step is done
 * - at least one active kitchen → the kitchen step is done
 * - a language is saved, or onboarding was completed before languages were stored → done
 */
export function onboardingStateFromFacts(facts: OnboardingFacts): OnboardingState {
  return {
    profileComplete: (facts.name ?? '').trim().length > 0,
    kitchenComplete: facts.activeKitchenCount > 0,
    languageComplete: facts.language != null || facts.onboardingCompletedAt != null,
  };
}

/** Where the app opens after sign-in or a restart. */
export type StartRoute = 'profile' | 'kitchen' | 'language' | 'home';

/** The first step still missing, or Home when nothing is missing. */
export function startRouteFor(state: OnboardingState): StartRoute {
  const next = getNextOnboardingStep(state);
  return next === 'complete' ? 'home' : next;
}

/**
 * Check if onboarding is complete.
 */
export function isOnboardingComplete(state: OnboardingState): boolean {
  return state.profileComplete && state.kitchenComplete && state.languageComplete;
}

/**
 * Validate profile data for onboarding.
 */
export function validateProfileData(data: {
  name: string | null;
}): { valid: boolean; errors: string[] } {
  const errors: string[] = [];

  if (!data.name || data.name.trim().length === 0) {
    errors.push('name_required');
  }

  if (data.name && data.name.trim().length < 2) {
    errors.push('name_too_short');
  }

  if (data.name && data.name.trim().length > 200) {
    errors.push('name_too_long');
  }

  return { valid: errors.length === 0, errors };
}
