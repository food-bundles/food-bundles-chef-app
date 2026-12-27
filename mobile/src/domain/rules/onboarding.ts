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
  /**
   * The one-time AI notice (photos and voice go to an AI service) was accepted, on the server
   * or on this phone. Not onboarding data: it is shown once, just before Home.
   */
  aiNoticeAccepted: boolean;
  /**
   * The chef chose "Not now" on the notice (on this phone). The start gate then opens Home; the
   * AI client still shows the notice before any photo or voice is sent. Older callers omit it.
   */
  aiNoticeDismissed?: boolean;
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
export type StartRoute = 'profile' | 'kitchen' | 'language' | 'ai-notice' | 'home';

/** The first step still missing, or Home when nothing is missing (the AI notice aside). */
export function startRouteFor(state: OnboardingState): StartRoute {
  const next = getNextOnboardingStep(state);
  return next === 'complete' ? 'home' : next;
}

/**
 * Why the route is being decided:
 * - `start`: a cold start or a fresh sign-in (the start gate)
 * - `continue`: the chef just saved an onboarding step and moves to the next one
 */
export type StartMode = 'start' | 'continue';

/** The route plus what must be recorded silently on the server. */
export interface StartPlan {
  route: StartRoute;
  /** Save the current app language (none is stored yet). */
  saveLanguage: boolean;
  /** Record onboarding_completed_at (not stored yet). */
  markCompleted: boolean;
}

/**
 * Decide where the app opens.
 *
 * Existing accounts: at a start, a chef with a saved name and at least one active kitchen never
 * sees onboarding, even when no language is stored (older accounts, or a chef who quit on the
 * language step). The current app language and onboarding_completed_at are then saved silently.
 * The language step is shown only inside an onboarding flow (`continue`).
 * When every step is done but the AI notice was never accepted, the notice opens once
 * (`ai-notice`) instead of Home.
 */
export function planStart(facts: OnboardingFacts, mode: StartMode): StartPlan {
  const state = onboardingStateFromFacts(facts);
  const existingAccount = mode === 'start' && state.profileComplete && state.kitchenComplete;
  const stepsDone = existingAccount || startRouteFor(state) === 'home';
  const route: StartRoute = !stepsDone
    ? startRouteFor(state)
    : facts.aiNoticeAccepted || facts.aiNoticeDismissed === true
      ? 'home'
      : 'ai-notice';
  return {
    route,
    saveLanguage: stepsDone && facts.language == null,
    markCompleted: stepsDone && facts.onboardingCompletedAt == null,
  };
}

/** What the phone already knows when the chef answers the language step (no server call). */
export interface LanguageStepFacts {
  /** The name saved on the profile step, as the phone has it. */
  name: string | null;
  /** Kitchens on this phone that are not archived. */
  activeKitchenCount: number;
  /** The AI notice was accepted (on this phone, or on the server and copied to this phone). */
  aiNoticeAccepted: boolean;
  /** The chef chose "Not now" on the AI notice on this phone. */
  aiNoticeDismissed: boolean;
}

/**
 * Where the language step (the last onboarding step) goes, decided on the phone (device bug B2).
 *
 * The profile and kitchen steps were saved before the language screen opened, so the phone
 * already knows the answer: the AI notice once, then Home. Asking the server again only made
 * the chef wait on the language screen. Returns null when the phone does not know enough (no
 * name or no active kitchen on this phone): the caller then asks the server, as before.
 */
export function routeAfterLanguageStep(facts: LanguageStepFacts): 'ai-notice' | 'home' | null {
  const profileComplete = (facts.name ?? '').trim().length > 0;
  if (!profileComplete || facts.activeKitchenCount <= 0) return null;
  return facts.aiNoticeAccepted || facts.aiNoticeDismissed ? 'home' : 'ai-notice';
}

/** The same start rule for a cached state (offline start): name + kitchen opens Home. */
export function startRouteForCached(state: OnboardingState): StartRoute {
  if (state.profileComplete && state.kitchenComplete) return 'home';
  return startRouteFor(state);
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
