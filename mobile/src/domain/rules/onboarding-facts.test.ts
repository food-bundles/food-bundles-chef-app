import { describe, it, expect } from '@jest/globals';
import { onboardingStateFromFacts, startRouteFor, type OnboardingFacts } from './onboarding';

const empty: OnboardingFacts = {
  name: null,
  language: null,
  onboardingCompletedAt: null,
  activeKitchenCount: 0,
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
