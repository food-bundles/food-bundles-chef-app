import { router } from 'expo-router';
import { UnlockPanel } from '@/features/security/UnlockPanel';
import { useInactivityStore } from '@/store/inactivity-store';

/**
 * The PIN screen as a route. Since device bug B1 the app shows the PIN over the current screen
 * (InactivityProvider), so the app no longer opens this route; it stays for old links and opens
 * Home once unlocked.
 */
export default function UnlockScreen() {
  const unlock = useInactivityStore((s) => s.unlock);

  return (
    <UnlockPanel
      onUnlocked={() => {
        unlock();
        router.replace('/(app)/(tabs)');
      }}
    />
  );
}
