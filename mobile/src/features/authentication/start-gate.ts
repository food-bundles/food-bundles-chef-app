/**
 * Decide where the app opens after sign-in or a restart (round 3, requirement 4).
 *
 * The SERVER is the source of truth: the chef profile and kitchens are fetched first and each
 * onboarding step is decided from that data. The local cache is only used when the server
 * cannot be reached, so an offline start does not re-ask what was already answered.
 */
import { router } from 'expo-router';
import { getMe, type ChefProfile } from '@/api/auth-api';
import { listKitchens } from '@/api/kitchens-api';
import { ApiError } from '@/api/errors';
import {
  onboardingStateFromFacts,
  planStart,
  routeAfterLanguageStep,
  startRouteForCached,
  type StartMode,
  type StartRoute,
} from '@/domain/rules/onboarding';
import {
  hasAiConsent,
  hasAiNoticeDismissed,
  rememberAcceptanceFromServer,
} from '@/features/ai/consent';
import { isSupportedLanguage, type SupportedLanguage } from '@/i18n/device-language';
import { adoptOldChanges } from '@/services/sync/adopt-old-changes';
import { currentLanguage, setAppLanguage } from '@/i18n/language';
import { useKitchenStore } from '@/store/kitchen-store';
import { loadCachedOnboarding, saveCachedOnboarding } from '@/store/onboarding-store';
import { useSessionStore } from '@/store/session-store';
import { flushPendingProfile, saveProfileInBackground } from './profile-sync';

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
    void adoptOldChanges(kitchens.map((k) => k.id));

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
      // Not awaited: the route is already decided from the saved data. The change waits on the
      // phone until the server accepts it (profile-sync).
      const now = new Date().toISOString();
      saveProfileInBackground({
        ...(plan.saveLanguage ? { language: currentLanguage() } : {}),
        ...(plan.markCompleted ? { onboarding_completed_at: now } : {}),
        ...(syncNotice ? { ai_disclosure_accepted_at: now } : {}),
      });
    } else {
      // A change kept on the phone by an earlier run (for example offline onboarding) goes now.
      void flushPendingProfile();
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

/**
 * The chef answered the language step (the last onboarding step): apply the language and open
 * the next screen at once (device bug B2).
 *
 * Before, the screen waited for the save (PATCH /auth/me) and then for a fresh profile and
 * kitchen list (GET /auth/me + GET /kitchens) before moving on: two or three round trips, each
 * allowed up to 65 s. Now the next screen is decided from what the phone already knows and the
 * server copy is saved in the background (profile-sync); a failed save shows a banner on Home
 * and is retried, and never sends the chef back. Only when the phone does not know the name or
 * a kitchen (not expected here) is the server asked, as before.
 *
 * @returns The route that was opened.
 */
export async function finishLanguageStep(language: SupportedLanguage): Promise<StartRoute> {
  await setAppLanguage(language);
  saveProfileInBackground({ language, onboarding_completed_at: new Date().toISOString() });
  const chef = useSessionStore.getState().chef;
  const kitchens = useKitchenStore.getState().kitchens;
  const [aiNoticeAccepted, aiNoticeDismissed] = await Promise.all([
    hasAiConsent(),
    hasAiNoticeDismissed(),
  ]);
  const route = routeAfterLanguageStep({
    name: chef?.name ?? null,
    activeKitchenCount: kitchens.filter((k) => !k.isArchived).length,
    aiNoticeAccepted,
    aiNoticeDismissed,
  });
  if (route === null) return continueOnboarding('home');
  if (chef?.id) {
    // An offline start opens Home from this cache, so the language step is never asked again.
    await saveCachedOnboarding(chef.id, {
      profileComplete: true,
      kitchenComplete: true,
      languageComplete: true,
    });
  }
  router.replace(START_ROUTE_PATHS[route]);
  return route;
}
