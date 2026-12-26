import { describe, it, expect, beforeEach, afterEach, jest } from '@jest/globals';
import { Alert, type AlertButton } from 'react-native';
import { confirmSignOut } from '@/features/authentication/confirm-sign-out';
import { useSignOutProgress } from '@/features/authentication/sign-out-progress';

jest.mock('expo-router', () => ({ router: { replace: jest.fn() } }));
jest.mock('@/i18n', () => ({ __esModule: true, default: { t: (key: string) => key } }));
jest.mock('@/store/session-store', () => {
  const signOut = jest.fn(() => Promise.resolve());
  return { useSessionStore: { getState: () => ({ signOut, chef: { id: 'chef-1' } }) } };
});
jest.mock('@/services/sync/unsent', () => ({
  listUnsent: jest.fn(() => Promise.resolve([])),
  sendAllUnsent: jest.fn(() => Promise.resolve(0)),
}));
jest.mock('@/features/authentication/profile-sync', () => ({
  hasPendingProfileFor: jest.fn(() => Promise.resolve(false)),
  sendPendingProfileNow: jest.fn(() => Promise.resolve()),
}));

const { router } = jest.requireMock<{ router: { replace: jest.Mock } }>('expo-router');
const { useSessionStore } = jest.requireMock<{
  useSessionStore: { getState: () => { signOut: jest.Mock } };
}>('@/store/session-store');
const unsent = jest.requireMock<{
  listUnsent: jest.Mock<() => Promise<unknown[]>>;
  sendAllUnsent: jest.Mock<() => Promise<number>>;
}>('@/services/sync/unsent');
const profileSync = jest.requireMock<{
  hasPendingProfileFor: jest.Mock<(chefId: string) => Promise<boolean>>;
  sendPendingProfileNow: jest.Mock<() => Promise<void>>;
}>('@/features/authentication/profile-sync');

let alert: jest.SpiedFunction<typeof Alert.alert>;

/** The buttons of the n-th alert shown (0: the first confirmation). */
function buttonsOf(n: number): AlertButton[] {
  return alert.mock.calls[n]?.[2] ?? [];
}

function press(n: number, text: string): void {
  const button = buttonsOf(n).find((b) => b.text === text);
  if (!button) throw new Error(`No button "${text}" in alert ${n}`);
  button.onPress?.();
}

/** Let the sign-out flow run until it waits for the chef or ends. */
async function settle(): Promise<void> {
  for (let i = 0; i < 3; i += 1) await new Promise((resolve) => setTimeout(resolve, 0));
}

describe('confirmSignOut (device bug B1, security hardening S4)', () => {
  beforeEach(() => {
    alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    router.replace.mockClear();
    useSessionStore.getState().signOut.mockClear();
    unsent.listUnsent.mockReset().mockResolvedValue([]);
    unsent.sendAllUnsent.mockClear();
    profileSync.hasPendingProfileFor.mockReset().mockResolvedValue(false);
    profileSync.sendPendingProfileNow.mockClear();
  });

  afterEach(() => {
    alert.mockRestore();
  });

  it('offers Cancel, "Remove this account from this device" and Sign out', () => {
    confirmSignOut();
    const [cancel, remove, signOut] = buttonsOf(0);
    expect(cancel?.style).toBe('cancel');
    expect(remove?.text).toBe('auth.removeAccountFromDevice');
    expect(remove?.style).toBe('destructive');
    expect(signOut?.text).toBe('profile.signOutConfirmAction');
  });

  it('Sign out tries once more to send, then signs out and opens Welcome', async () => {
    confirmSignOut();
    press(0, 'profile.signOutConfirmAction');
    await settle();
    expect(profileSync.sendPendingProfileNow).toHaveBeenCalled();
    expect(unsent.sendAllUnsent).toHaveBeenCalled();
    // Nothing was left: no question.
    expect(alert).toHaveBeenCalledTimes(1);
    expect(useSessionStore.getState().signOut).toHaveBeenCalledWith({
      forgetDevice: false,
      unsent: 'keep',
    });
    expect(router.replace).toHaveBeenCalledWith('/(auth)/welcome');
    expect(useSignOutProgress.getState().step).toBe('idle');
  });

  it('asks about changes that could not be sent; "Keep them for me" is the default', async () => {
    unsent.listUnsent.mockResolvedValue([{}, {}]);
    confirmSignOut();
    press(0, 'profile.signOutConfirmAction');
    await settle();
    expect(alert.mock.calls[1]?.[0]).toBe('signOutFlow.unsentTitle');
    const [cancel, remove, keep] = buttonsOf(1);
    expect(cancel?.style).toBe('cancel');
    expect(remove?.text).toBe('signOutFlow.delete');
    expect(remove?.style).toBe('destructive');
    expect(keep?.text).toBe('signOutFlow.keep');
    expect(keep?.isPreferred).toBe(true);
    expect(useSessionStore.getState().signOut).not.toHaveBeenCalled();

    press(1, 'signOutFlow.keep');
    await settle();
    expect(useSessionStore.getState().signOut).toHaveBeenCalledWith({
      forgetDevice: false,
      unsent: 'keep',
    });
    expect(router.replace).toHaveBeenCalledWith('/(auth)/welcome');
  });

  it('"Delete them" deletes the unsent changes', async () => {
    unsent.listUnsent.mockResolvedValue([{}]);
    confirmSignOut();
    press(0, 'profile.signOutConfirmAction');
    await settle();
    press(1, 'signOutFlow.delete');
    await settle();
    expect(useSessionStore.getState().signOut).toHaveBeenCalledWith({
      forgetDevice: false,
      unsent: 'delete',
    });
  });

  it('a profile change still waiting counts as unsent', async () => {
    profileSync.hasPendingProfileFor.mockResolvedValue(true);
    confirmSignOut();
    press(0, 'profile.signOutConfirmAction');
    await settle();
    expect(profileSync.hasPendingProfileFor).toHaveBeenCalledWith('chef-1');
    expect(alert.mock.calls[1]?.[0]).toBe('signOutFlow.unsentTitle');
    press(1, 'profile.signOutConfirmCancel');
    await settle();
  });

  it('Cancel at the question signs nobody out', async () => {
    unsent.listUnsent.mockResolvedValue([{}]);
    confirmSignOut();
    press(0, 'profile.signOutConfirmAction');
    await settle();
    press(1, 'profile.signOutConfirmCancel');
    await settle();
    expect(useSessionStore.getState().signOut).not.toHaveBeenCalled();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('"Remove this account from this device" warns first, unsent changes included', async () => {
    unsent.listUnsent.mockResolvedValue([{}]);
    confirmSignOut();
    press(0, 'auth.removeAccountFromDevice');
    await settle();
    expect(alert.mock.calls[1]?.[0]).toBe('auth.removeAccountTitle');
    expect(alert.mock.calls[1]?.[1]).toBe('signOutFlow.removeBody\n\nsignOutFlow.removeUnsent');
    expect(useSessionStore.getState().signOut).not.toHaveBeenCalled();

    press(1, 'signOutFlow.removeConfirm');
    await settle();
    expect(useSessionStore.getState().signOut).toHaveBeenCalledWith({
      forgetDevice: true,
      unsent: 'delete',
    });
    expect(router.replace).toHaveBeenCalledWith('/(auth)/welcome');
  });

  it('Cancel at the warning keeps everything', async () => {
    confirmSignOut();
    press(0, 'auth.removeAccountFromDevice');
    await settle();
    expect(alert.mock.calls[1]?.[1]).toBe('signOutFlow.removeBody');
    press(1, 'profile.signOutConfirmCancel');
    await settle();
    expect(useSessionStore.getState().signOut).not.toHaveBeenCalled();
  });

  it('Cancel signs nobody out', () => {
    confirmSignOut();
    press(0, 'profile.signOutConfirmCancel');
    expect(useSessionStore.getState().signOut).not.toHaveBeenCalled();
  });
});
