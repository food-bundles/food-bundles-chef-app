import { Redirect } from 'expo-router';
import { useSessionStore } from '@/store/session-store';
import { StartGate } from '@/features/authentication/StartGate';

/**
 * App entry. A signed-in chef goes through the start gate, which asks the server what is
 * already set up (profile, kitchens, language) before opening onboarding or Home.
 */
export default function Index() {
  const isAuthenticated = useSessionStore((s) => s.isAuthenticated);
  const isRestoring = useSessionStore((s) => s.isRestoring);

  if (isRestoring) return null;
  if (!isAuthenticated) return <Redirect href="/(auth)/welcome" />;
  return <StartGate />;
}
