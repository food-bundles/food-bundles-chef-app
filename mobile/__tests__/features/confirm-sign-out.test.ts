import { describe, it, expect, beforeEach, jest } from '@jest/globals';
import { Alert, type AlertButton } from 'react-native';
import { confirmSignOut } from '@/features/authentication/confirm-sign-out';

jest.mock('expo-router', () => ({ router: { replace: jest.fn() } }));
jest.mock('@/i18n', () => ({ __esModule: true, default: { t: (key: string) => key } }));
jest.mock('@/store/session-store', () => {
  const signOut = jest.fn(() => Promise.resolve());
  return { useSessionStore: { getState: () => ({ signOut }) } };
});

const { router } = jest.requireMock<{ router: { replace: jest.Mock } }>('expo-router');
const { useSessionStore } = jest.requireMock<{
  useSessionStore: { getState: () => { signOut: jest.Mock } };
}>('@/store/session-store');

/** The buttons of the confirmation, in the order they are shown. */
function openConfirmation(): AlertButton[] {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  confirmSignOut();
  const buttons = alert.mock.calls[0]?.[2] ?? [];
  alert.mockRestore();
  return buttons;
}

async function settle(): Promise<void> {
  for (let i = 0; i < 5; i += 1) await Promise.resolve();
}

describe('confirmSignOut (device bug B1)', () => {
  beforeEach(() => {
    router.replace.mockClear();
    useSessionStore.getState().signOut.mockClear();
  });

  it('offers Cancel, "Remove this account from this device" and Sign out', () => {
    const [cancel, remove, signOut] = openConfirmation();
    expect(cancel?.style).toBe('cancel');
    expect(remove?.text).toBe('auth.removeAccountFromDevice');
    expect(remove?.style).toBe('destructive');
    expect(signOut?.text).toBe('profile.signOutConfirmAction');
  });

  it('Sign out keeps the remembered name and phone, then opens Welcome', async () => {
    const [, , signOut] = openConfirmation();
    signOut?.onPress?.();
    await settle();
    expect(useSessionStore.getState().signOut).toHaveBeenCalledWith({ forgetDevice: false });
    expect(router.replace).toHaveBeenCalledWith('/(auth)/welcome');
  });

  it('"Remove this account from this device" forgets them too', async () => {
    const [, remove] = openConfirmation();
    remove?.onPress?.();
    await settle();
    expect(useSessionStore.getState().signOut).toHaveBeenCalledWith({ forgetDevice: true });
    expect(router.replace).toHaveBeenCalledWith('/(auth)/welcome');
  });

  it('Cancel signs nobody out', () => {
    const [cancel] = openConfirmation();
    cancel?.onPress?.();
    expect(useSessionStore.getState().signOut).not.toHaveBeenCalled();
  });
});
