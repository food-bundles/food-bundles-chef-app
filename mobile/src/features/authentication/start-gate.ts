/**
 * Decide where the app opens after sign-in or a restart (round 3, requirement 4).
 *
 * The SERVER is the source of truth: the chef profile and kitchens are fetched first and each
 * onboarding step is decided from that data. The local cache is only used when the server
 * cannot be reached, so an offline start does not re-ask what was already answered.
 */
import { router } from 'expo-router';
import { getMe, updateProfile, type ChefProfile } from '@/api/auth-api';
import { listKitchens } from '@/api/kitchens-api';
import { ApiError } from '@/api/errors';
import {
  onboardingStateFromFacts,
  planStart,
  startRouteForCached,
  type StartMode,
  type StartRoute,
} from '@/domain/rules/onboarding';
import {
  hasAiConsent,
  hasAiNoticeDismissed,
  rememberAcceptanceFromServer,
} from '@/features/ai/consent';
import { isSupportedLanguage } from '@/i18n/device-language';
import { currentLanguage, setAppLanguage } from '@/i18n/language';
import { useKitchenStore } from '@/store/kitchen-store';
import { loadCachedOnboarding, saveCachedOnboarding } from '@/store/onboarding-store';
import { useSessionStore } from '@/store/session-store';

/** Give up waiting for the server after this long (then use the cache or offer Retry). */
export const START_GATE_TIMEOUT_MS = 12_000;

export interface StartDecision {
  route: StartRoute;
  /** "cache" when the server could not be reached and the last known state was used. */
  source: 'server' | 'cache';
}

/** Expo Router path for each start route. */
export const START_ROUTE_PATHS = {
  profile: '/(onboarding)/profile',
  kitchen: '/(onboarding)/kitchen',
  language: '/(onboarding)/language',
  'ai-notice': '/(onboarding)/ai-notice',
  home: '/(app)/(tabs)',
} as const;

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new ApiError('transport', 'Timed out loading the profile')),
      ms,
    );
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err: unknown) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

/** Only an unreachable server falls back to the cache; other errors must surface. */
function isUnreachable(err: unknown): boolean {
  return err instanceof ApiError && (err.kind === 'transport' || err.kind === 'server');
}

async function applyProfile(profile: ChefProfile): Promise<void> {
  const { chef, updateChef } = useSessionStore.getState();
  updateChef({
    id: profile.id,
    phoneNumber: profile.phone_number || chef?.phoneNumber || '',
    name: profile.name,
    country: profile.country,
    photoUrl: profile.photo_url ?? null,
  });
  // The language saved on the server applies on every device the chef signs in on.
  if (isSupportedLanguage(profile.language) && profile.language !== currentLanguage()) {
    await setAppLanguage(profile.language);
  }
}

/**
 * Fetch the profile and kitchens, then decide the start route.
 *
 * Side effects: refreshes the chef in the session store, stores the kitchens (which makes the
 * first active kitchen active when none is), applies the saved language, caches the state, and
 * when the chef lands on Home silently records what is missing on the server (the current app
 * language and onboarding_completed_at), so an existing account never sees onboarding again.
 *
 * @param mode `start` for a cold start or sign-in, `continue` after an onboarding step.
 * @throws ApiError when the server cannot be reached and nothing is cached, or on auth errors.
 */
export async function resolveStartRoute(mode: StartMode = 'start'): Promise<StartDecision> {
  const chefId = useSessionStore.getState().chef?.id ?? null;
  try {
    const [profile, kitchens] = await withTimeout(
      Promise.all([getMe(), listKitchens()]),
      START_GATE_TIMEOUT_MS,
    );
    await applyProfile(profile);
    useKitchenStore.getState().setKitchens(kitchens);

    const noticeOnServer = Boolean(profile.ai_disclosure_accepted_at);
    const noticeOnPhone = await hasAiConsent();
    // Accepted with Continue on another phone or before a reinstall: keep it on this phone too,
    // so the AI client does not show the notice again.
    if (noticeOnServer && !noticeOnPhone) await rememberAcceptanceFromServer();
    const facts = {
      name: profile.name,
      language: profile.language,
      onboardingCompletedAt: profile.onboarding_completed_at,
      activeKitchenCount: kitchens.filter((k) => !k.archived_at).length,
      aiNoticeAccepted: noticeOnServer || noticeOnPhone,
      aiNoticeDismissed: await hasAiNoticeDismissed(),
    };
    const plan = planStart(facts, mode);
    const state = onboardingStateFromFacts(facts);
    const stepsDone = plan.route === 'home' || plan.route === 'ai-notice';
    await saveCachedOnboarding(
      profile.id,
      stepsDone ? { ...state, languageComplete: true } : state,
    );

    // Accepted on this phone before the server kept it (earlier app versions): copy it up.
    const syncNotice = noticeOnPhone && !noticeOnServer;
    if (plan.saveLanguage || plan.markCompleted || syncNotice) {
      const now = new Date().toISOString();
      updateProfile({
        ...(plan.saveLanguage ? { language: currentLanguage() } : {}),
        ...(plan.markCompleted ? { onboarding_completed_at: now } : {}),
        ...(syncNotice ? { ai_disclosure_accepted_at: now } : {}),
      }).catch(() => {
        // Not fatal: the route is already decided from the saved data; the next start retries.
      });
    }
    return { route: plan.route, source: 'server' };
  } catch (err) {
    if (chefId && isUnreachable(err)) {
      const cached = await loadCachedOnboarding(chefId);
      if (cached) return { route: startRouteForCached(cached), source: 'cache' };
    }
    throw err;
  }
}

/**
 * After an onboarding step is saved, open the next step that is still missing (or Home).
 *
 * @param fallback The route to open when the server cannot be reached right after the save.
 * @returns The route that was opened.
 */
export async function continueOnboarding(fallback: StartRoute): Promise<StartRoute> {
  let route: StartRoute = fallback;
  try {
    route = (await resolveStartRoute('continue')).route;
  } catch {
    // The step was saved; the next start re-checks the server.
  }
  router.replace(START_ROUTE_PATHS[route]);
  return route;
}
