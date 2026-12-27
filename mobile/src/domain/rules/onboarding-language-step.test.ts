import { describe, it, expect } from '@jest/globals';
import { routeAfterLanguageStep, type LanguageStepFacts } from './onboarding';

const ready: LanguageStepFacts = {
  name: 'Aline',
  activeKitchenCount: 1,
  aiNoticeAccepted: false,
  aiNoticeDismissed: false,
};

describe('routeAfterLanguageStep (device bug B2: decided on the phone)', () => {
  it('opens the AI notice once when it was never answered', () => {
    expect(routeAfterLanguageStep(ready)).toBe('ai-notice');
  });

  it('opens Home when the notice was accepted', () => {
    expect(routeAfterLanguageStep({ ...ready, aiNoticeAccepted: true })).toBe('home');
  });

  it('opens Home when the chef chose "Not now" on the notice', () => {
    expect(routeAfterLanguageStep({ ...ready, aiNoticeDismissed: true })).toBe('home');
  });

  it('asks the server (null) when the phone has no name', () => {
    expect(routeAfterLanguageStep({ ...ready, name: null })).toBeNull();
    expect(routeAfterLanguageStep({ ...ready, name: '   ' })).toBeNull();
  });

  it('asks the server (null) when the phone has no active kitchen', () => {
    expect(routeAfterLanguageStep({ ...ready, activeKitchenCount: 0 })).toBeNull();
  });
});
