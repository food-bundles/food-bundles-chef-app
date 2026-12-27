import { useTranslation } from 'react-i18next';
import { Snackbar } from '@/components/ui/Snackbar';
import { useSignInGreeting } from './sign-in-greeting';

/**
 * "Welcome back, Aline" at the top of whatever screen a returning chef lands on after the
 * sign-in code (device bug B1). A new account sees "Create your profile" on the profile step
 * instead. Mounted once in the root layout.
 */
export function SignInGreetingHost() {
  const { t } = useTranslation();
  const greeting = useSignInGreeting((s) => s.greeting);
  const clear = useSignInGreeting((s) => s.clear);
  const returning = greeting?.kind === 'returning' ? greeting : null;

  return (
    <Snackbar
      visible={returning !== null}
      position="top"
      message={
        returning?.firstName
          ? t('auth.welcomeBackName', { name: returning.firstName })
          : t('auth.welcomeBack')
      }
      onDismiss={clear}
    />
  );
}
