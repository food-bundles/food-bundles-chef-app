import { useEffect, useCallback, useState, type ReactNode } from 'react';
import { View, StyleSheet, AppState, type AppStateStatus } from 'react-native';
import { router, usePathname } from 'expo-router';
import { useSessionStore } from '@/store/session-store';
import { useInactivityStore } from '@/store/inactivity-store';
import { hasPasscode } from '@/store/passcode-store';
import { PasscodeSuggestionModal } from '@/components/security/PasscodeSuggestionModal';
import { UnlockPanel } from '@/features/security/UnlockPanel';

interface InactivityProviderProps {
  children: ReactNode;
}

/**
 * Keeps the app behind the PIN when one is set: after 30 minutes in the background, and at
 * launch when a session was found on the phone (the session store locks it, device bug B1).
 * The PIN screen covers the current screen, which stays as it was and shows again once
 * unlocked (before, the app moved to an unlock route and back).
 */
export function InactivityProvider({ children }: InactivityProviderProps) {
  const chef = useSessionStore((s) => s.chef);
  const isAuthenticated = useSessionStore((s) => s.isAuthenticated);
  const isLocked = useInactivityStore((s) => s.isLocked);
  const shouldShowSuggestion = useInactivityStore((s) => s.shouldShowSuggestion);
  const recordActivity = useInactivityStore((s) => s.recordActivity);
  const checkLockStatus = useInactivityStore((s) => s.checkLockStatus);
  const loadLastActivity = useInactivityStore((s) => s.loadLastActivity);
  const markSuggestionShown = useInactivityStore((s) => s.markSuggestionShown);
  const unlock = useInactivityStore((s) => s.unlock);
  const pathname = usePathname();
  const [showingSuggestion, setShowingSuggestion] = useState(false);

  // Load last activity on mount
  useEffect(() => {
    void loadLastActivity();
  }, [loadLastActivity]);

  // Check lock status when app comes to foreground
  useEffect(() => {
    const subscription = AppState.addEventListener(
      'change',
      async (nextAppState: AppStateStatus) => {
        if (!chef?.id || !isAuthenticated) return;

        if (nextAppState === 'active') {
          // App came to foreground - check if lock is due
          const hasSetPasscode = await hasPasscode(chef.id);
          checkLockStatus(hasSetPasscode, pathname);
        } else if (nextAppState === 'background') {
          // App went to background - record activity time
          recordActivity();
        }
      },
    );

    return () => subscription.remove();
  }, [chef?.id, isAuthenticated, pathname, checkLockStatus, recordActivity]);

  const handleUnlocked = useCallback(() => {
    unlock();
    // Show passcode suggestion after unlock if needed
    if (shouldShowSuggestion) setShowingSuggestion(true);
  }, [unlock, shouldShowSuggestion]);

  // Record activity on touch (non-blocking)
  const handleTouchStart = useCallback(() => {
    if (isAuthenticated && !isLocked) {
      recordActivity();
    }
  }, [isAuthenticated, isLocked, recordActivity]);

  const handleSetUpPasscode = useCallback(() => {
    setShowingSuggestion(false);
    markSuggestionShown();
    router.push('/(app)/profile');
  }, [markSuggestionShown]);

  const handleDismissSuggestion = useCallback(() => {
    setShowingSuggestion(false);
    markSuggestionShown();
  }, [markSuggestionShown]);

  return (
    <View style={styles.root} onTouchStart={handleTouchStart}>
      {children}
      {isLocked && isAuthenticated ? (
        <View style={StyleSheet.absoluteFill}>
          <UnlockPanel onUnlocked={handleUnlocked} />
        </View>
      ) : null}
      <PasscodeSuggestionModal
        visible={showingSuggestion}
        onSetUp={handleSetUpPasscode}
        onDismiss={handleDismissSuggestion}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
});
