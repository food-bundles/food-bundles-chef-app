/**
 * The sign-out confirmation shared by Profile and Settings (device bug B1).
 */
import { Alert } from 'react-native';
import { router } from 'expo-router';
import i18n from '@/i18n';
import { useSessionStore } from '@/store/session-store';

/**
 * Ask before signing out. Both choices end the session and remove the PIN, so the next sign-in
 * needs an SMS code:
 * - "Sign out" keeps the chef's first name and masked phone, so Welcome says "Welcome back";
 * - "Remove this account from this device" forgets them too.
 */
export function confirmSignOut(): void {
  const t = i18n.t.bind(i18n);
  const run = async (forgetDevice: boolean) => {
    await useSessionStore.getState().signOut({ forgetDevice });
    router.replace('/(auth)/welcome');
  };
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
