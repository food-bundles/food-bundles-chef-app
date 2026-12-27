import { describe, it, expect, beforeEach } from '@jest/globals';
import { greetingFor, useSignInGreeting } from '@/features/authentication/sign-in-greeting';

describe('greetingFor (the screen after the sign-in code, device bug B1)', () => {
  it('says "Create your profile" when the server says the account is new', () => {
    expect(greetingFor(true, null)).toEqual({ kind: 'new-account' });
    // The server decides, even if a name is somehow known.
    expect(greetingFor(true, 'Aline Uwase')).toEqual({ kind: 'new-account' });
  });

  it('says "Welcome back" with the first name for a returning chef', () => {
    expect(greetingFor(false, 'Aline Uwase')).toEqual({ kind: 'returning', firstName: 'Aline' });
  });

  it('says "Welcome back" without a name when the returning chef has none yet', () => {
    expect(greetingFor(false, null)).toEqual({ kind: 'returning', firstName: null });
    expect(greetingFor(false, '   ')).toEqual({ kind: 'returning', firstName: null });
  });

  it('falls back to the saved name when an older server does not say', () => {
    expect(greetingFor(undefined, 'Eric')).toEqual({ kind: 'returning', firstName: 'Eric' });
    expect(greetingFor(undefined, null)).toEqual({ kind: 'new-account' });
  });
});

describe('useSignInGreeting', () => {
  beforeEach(() => useSignInGreeting.setState({ greeting: null }));

  it('keeps the greeting until it is cleared', () => {
    useSignInGreeting.getState().show({ kind: 'returning', firstName: 'Aline' });
    expect(useSignInGreeting.getState().greeting).toEqual({
      kind: 'returning',
      firstName: 'Aline',
    });
    useSignInGreeting.getState().clear();
    expect(useSignInGreeting.getState().greeting).toBeNull();
  });
});
