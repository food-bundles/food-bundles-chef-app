/**
 * The sign-out confirmation shared by Profile and Settings (device bug B1; security hardening
 * D3 and S4).
 */
import { Alert } from 'react-native';
import { router } from 'expo-router';
import i18n from '@/i18n';
import { listUnsent, sendAllUnsent } from '@/services/sync/unsent';
import { useSessionStore } from '@/store/session-store';
import type { UnsentChoice } from './local-data';
import { hasPendingProfileFor, sendPendingProfileNow } from './profile-sync';
import { useSignOutProgress } from './sign-out-progress';

/** The last try to send waits at most this long; what is still on its way is counted as kept. */
export const SEND_BEFORE_SIGN_OUT_MS = 10_000;

/** "Sending your changes…" shows only when sending takes longer than this (no flash). */
const SHOW_SENDING_AFTER_MS = 300;

let running = false;

/** Wait for `task` to settle, but at most `ms`; after that it goes on in the background. */
function waitAtMost(task: Promise<unknown>, ms: number): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(), ms);
    const done = () => {
      clearTimeout(timer);
      resolve();
    };
    // A failed send is not an error here: what is still on the phone is counted next.
    task.then(done, done);
  });
}

/**
 * One last try to send what waits (the profile and the queued changes of every kitchen).
 * @returns How many changes of this chef are still on the phone afterwards.
 */
async function sendWhatIsLeft(chefId: string | null): Promise<number> {
  await waitAtMost(
    Promise.all([sendPendingProfileNow(), sendAllUnsent()]),
    SEND_BEFORE_SIGN_OUT_MS,
  );
  try {
    const changes = (await listUnsent()).length;
    const profile = chefId !== null && (await hasPendingProfileFor(chefId)) ? 1 : 0;
    return changes + profile;
  } catch {
    // Storage unavailable: nothing can be counted; the default (keep them) still applies.
    return 0;
  }
}

/** Asks what to do with changes that could not be sent; null when the chef cancels. */
function askAboutUnsent(count: number): Promise<UnsentChoice | null> {
  const t = i18n.t.bind(i18n);
  return new Promise((resolve) => {
    Alert.alert(
      t('signOutFlow.unsentTitle'),
      t('signOutFlow.unsentBody', { count }),
      [
        { text: t('profile.signOutConfirmCancel'), style: 'cancel', onPress: () => resolve(null) },
        {
          text: t('signOutFlow.delete', { count }),
          style: 'destructive',
          onPress: () => resolve('delete'),
        },
        // The default choice (D3): nothing is lost.
        {
          text: t('signOutFlow.keep', { count }),
          isPreferred: true,
          onPress: () => resolve('keep'),
        },
      ],
      { cancelable: true, onDismiss: () => resolve(null) },
    );
  });
}

/** The strong warning before "Remove this account from this device"; true to go on. */
function confirmRemoveAccount(unsent: number): Promise<boolean> {
  const t = i18n.t.bind(i18n);
  const body =
    unsent > 0
      ? `${t('signOutFlow.removeBody')}\n\n${t('signOutFlow.removeUnsent', { count: unsent })}`
      : t('signOutFlow.removeBody');
  return new Promise((resolve) => {
    Alert.alert(
      t('auth.removeAccountTitle'),
      body,
      [
        { text: t('profile.signOutConfirmCancel'), style: 'cancel', onPress: () => resolve(false) },
        {
          text: t('signOutFlow.removeConfirm'),
          style: 'destructive',
          onPress: () => resolve(true),
        },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
}

async function run(removeAccount: boolean): Promise<void> {
  if (running) return;
  running = true;
  const progress = useSignOutProgress.getState();
  const showSending = setTimeout(() => progress.setStep('sending'), SHOW_SENDING_AFTER_MS);
  try {
    const left = await sendWhatIsLeft(useSessionStore.getState().chef?.id ?? null);
    clearTimeout(showSending);
    progress.setStep('idle');
    let unsent: UnsentChoice = 'keep';
    if (removeAccount) {
      if (!(await confirmRemoveAccount(left))) return;
      unsent = 'delete';
    } else if (left > 0) {
      const choice = await askAboutUnsent(left);
      if (choice === null) return;
      unsent = choice;
    }
    progress.setStep('signing-out');
    await useSessionStore.getState().signOut({ forgetDevice: removeAccount, unsent });
    router.replace('/(auth)/welcome');
  } finally {
    clearTimeout(showSending);
    progress.setStep('idle');
    running = false;
  }
}

/**
 * Ask before signing out. Both choices end the session on the server and remove the PIN, so the
 * next sign-in needs an SMS code. First the app tries once more to send what is waiting.
 * - "Sign out": changes that still could not be sent are kept for this chef ("Keep them for
 *   me", the default: hidden from anyone else, sent at their next sign-in, deleted after 30
 *   days) or deleted ("Delete them"). The first name and masked phone stay, so Welcome says
 *   "Welcome back".
 * - "Remove this account from this device": after a strong warning, everything of the account
 *   on this phone is deleted, unsent changes included.
 */
export function confirmSignOut(): void {
  const t = i18n.t.bind(i18n);
  Alert.alert(t('profile.signOutConfirmTitle'), t('profile.signOutChoiceMsg'), [
    { text: t('profile.signOutConfirmCancel'), style: 'cancel' },
    {
      text: t('auth.removeAccountFromDevice'),
      style: 'destructive',
      onPress: () => void run(true),
    },
    {
      text: t('profile.signOutConfirmAction'),
      style: 'destructive',
      onPress: () => void run(false),
    },
  ]);
}
