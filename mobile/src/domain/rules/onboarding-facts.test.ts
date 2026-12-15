import { describe, it, expect } from '@jest/globals';
import {
  onboardingStateFromFacts,
  planStart,
  startRouteFor,
  startRouteForCached,
  type OnboardingFacts,
} from './onboarding';

const empty: OnboardingFacts = {
  name: null,
  language: null,
  onboardingCompletedAt: null,
  activeKitchenCount: 0,
  aiNoticeAccepted: true,
};

function route(facts: Partial<OnboardingFacts>) {
  return startRouteFor(onboardingStateFromFacts({ ...empty, ...facts }));
}

describe('onboarding decided from server facts (round 3)', () => {
  it('a new chef starts at the profile step', () => {
    expect(route({})).toBe('profile');
  });

  it('a blank name does not count as a saved name', () => {
    expect(route({ name: '   ' })).toBe('profile');
  });

  it('name saved, no kitchen: goes to the kitchen step, not back to the profile', () => {
    expect(route({ name: 'Ana' })).toBe('kitchen');
  });

  it('name and a kitchen saved, no language: asks only the language', () => {
    expect(route({ name: 'Ana', activeKitchenCount: 2 })).toBe('language');
  });

  it('everything saved: opens Home (refresh, reinstall, new device)', () => {
    expect(route({ name: 'Ana', activeKitchenCount: 1, language: 'rw' })).toBe('home');
  });

  it('an older account that finished onboarding without a stored language opens Home', () => {
    expect(
      route({ name: 'Ana', activeKitchenCount: 1, onboardingCompletedAt: '2026-12-01T08:00:00Z' }),
    ).toBe('home');
  });

  it('a finished chef whose kitchens were all archived is asked for a kitchen only', () => {
    expect(route({ name: 'Ana', language: 'en', onboardingCompletedAt: '2026-12-01' })).toBe(
      'kitchen',
    );
  });

  it('a kitchen made before the name (old flow) still asks the name first', () => {
    expect(route({ activeKitchenCount: 1, language: 'fr' })).toBe('profile');
  });
});

describe('existing accounts never see onboarding at a start (round 3 follow-up)', () => {
  it('name and a kitchen, nothing else stored: Home, and the language and completion are saved', () => {
    expect(planStart({ ...empty, name: 'Ana', activeKitchenCount: 1 }, 'start')).toEqual({
      route: 'home',
      saveLanguage: true,
      markCompleted: true,
    });
  });

  it('language stored but completion missing: Home, only completion is saved', () => {
    expect(
      planStart({ ...empty, name: 'Ana', activeKitchenCount: 1, language: 'fr' }, 'start'),
    ).toEqual({ route: 'home', saveLanguage: false, markCompleted: true });
  });

  it('everything stored: Home, nothing to save', () => {
    expect(
      planStart(
        {
          name: 'Ana',
          activeKitchenCount: 1,
          language: 'rw',
          onboardingCompletedAt: '2026-12-01',
          aiNoticeAccepted: true,
        },
        'start',
      ),
    ).toEqual({ route: 'home', saveLanguage: false, markCompleted: false });
  });

  it('inside the onboarding flow the language step is still shown after the kitchen step', () => {
    expect(planStart({ ...empty, name: 'Ana', activeKitchenCount: 1 }, 'continue')).toEqual({
      route: 'language',
      saveLanguage: false,
      markCompleted: false,
    });
  });

  it('missing name or kitchen still opens that step and saves nothing', () => {
    expect(planStart({ ...empty, activeKitchenCount: 1 }, 'start').route).toBe('profile');
    expect(planStart({ ...empty, name: 'Ana' }, 'start')).toEqual({
      route: 'kitchen',
      saveLanguage: false,
      markCompleted: false,
    });
  });

  it('an offline start with a cached name and kitchen opens Home', () => {
    expect(
      startRouteForCached({
        profileComplete: true,
        kitchenComplete: true,
        languageComplete: false,
      }),
    ).toBe('home');
    expect(
      startRouteForCached({
        profileComplete: true,
        kitchenComplete: false,
        languageComplete: true,
      }),
    ).toBe('kitchen');
  });
});

describe('the one-time AI notice (round 3, R2)', () => {
  const done = { ...empty, name: 'Ana', activeKitchenCount: 1, language: 'en' };

  it('opens once before Home when it was never accepted', () => {
    expect(planStart({ ...done, aiNoticeAccepted: false }, 'start').route).toBe('ai-notice');
  });

  it('opens after the language step of a new chef', () => {
    expect(planStart({ ...done, aiNoticeAccepted: false }, 'continue').route).toBe('ai-notice');
  });

  it('is skipped once accepted', () => {
    expect(planStart({ ...done, aiNoticeAccepted: true }, 'start').route).toBe('home');
    // "Not now": Home opens; the AI client still asks before sending a photo or a voice clip.
    expect(
      planStart({ ...done, aiNoticeAccepted: false, aiNoticeDismissed: true }, 'start').route,
    ).toBe('home');
  });

  it('never comes before a missing onboarding step', () => {
    expect(planStart({ ...empty, aiNoticeAccepted: false }, 'start').route).toBe('profile');
  });

  it('an existing account still gets its language and completion saved while the notice shows', () => {
    expect(
      planStart({ ...empty, name: 'Ana', activeKitchenCount: 1, aiNoticeAccepted: false }, 'start'),
    ).toEqual({ route: 'ai-notice', saveLanguage: true, markCompleted: true });
  });
});
