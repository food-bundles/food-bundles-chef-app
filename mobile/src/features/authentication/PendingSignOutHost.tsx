import { useEffect } from 'react';
import { AppState } from 'react-native';
import { sendPendingRevocations } from './pending-revocations';

/**
 * Sends the sign-outs the server has not heard about yet (an offline sign-out), when the app
 * opens and each time it comes back to the foreground (security hardening S3). Shows nothing.
 */
export function PendingSignOutHost(): null {
  useEffect(() => {
    void sendPendingRevocations();
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active') void sendPendingRevocations();
    });
    return () => subscription.remove();
  }, []);
  return null;
}
