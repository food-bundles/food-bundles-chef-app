import { useEffect } from 'react';
import { AppState } from 'react-native';
import { useAppConfigStore } from '@/store/app-config-store';
import { UpdateRequiredScreen } from './UpdateRequiredScreen';
import { useUpdatePrompt } from './use-update-prompt';

/**
 * Reads the chef server's app config at launch and each time the app comes back to the
 * foreground (security hardening S2), and shows "Update required" above everything when it
 * applies. A failed read changes nothing.
 */
export function AppUpdateHost() {
  const refresh = useAppConfigStore((s) => s.refresh);
  const prompt = useUpdatePrompt();

  useEffect(() => {
    void refresh({ force: true });
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active') void refresh();
    });
    return () => sub.remove();
  }, [refresh]);

  return prompt === 'required' ? <UpdateRequiredScreen /> : null;
}
