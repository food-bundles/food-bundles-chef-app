/**
 * Zustand store for time-sensitive tab selection state.
 * Separates "recommended by time" from "selected by user".
 */
import { useEffect } from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import { create } from 'zustand';
import { useKitchenStore } from '@/store/kitchen-store';
import {
  initializeTabSelection,
  selectTab as selectTabLogic,
  updateForTimePassing,
  updateForAppResume,
  updateForEnabledTabsChange,
  type TabSelectionState,
} from '@/domain/rules/tab-selection';
import type { TabName } from '@/domain/rules/time-sensitive-tabs';

interface TabSelectionStore extends TabSelectionState {
  /** User tapped a tab */
  selectTab: (tab: TabName) => void;
  /** Time passed - check for boundary crossing */
  updateTime: (openingTime: string, closingTime: string, enabledTabs: TabName[]) => void;
  /** App resumed from background */
  handleAppResume: (openingTime: string, closingTime: string, enabledTabs: TabName[]) => void;
  /** Enabled tabs changed (feature flags) */
  updateEnabledTabs: (openingTime: string, closingTime: string, enabledTabs: TabName[]) => void;
}

export const useTabSelectionStore = create<TabSelectionStore>((set, get) => {
  const initial = initializeTabSelection({
    openingTime: '10:00',
    closingTime: '23:00',
    now: new Date(),
    enabledTabs: ['receive', 'commands', 'requisition'],
  });

  return {
    ...initial,
    selectTab: (tab: TabName) => {
      const now = new Date();
      const current = get();
      const updated = selectTabLogic(current, tab, now);
      set(updated);
    },
    updateTime: (openingTime: string, closingTime: string, enabledTabs: TabName[]) => {
      const now = new Date();
      const current = get();
      const updated = updateForTimePassing(current, {
        openingTime,
        closingTime,
        now,
        enabledTabs,
      });
      set(updated);
    },
    handleAppResume: (openingTime: string, closingTime: string, enabledTabs: TabName[]) => {
      const now = new Date();
      const current = get();
      const updated = updateForAppResume(current, {
        openingTime,
        closingTime,
        now,
        enabledTabs,
      });
      set(updated);
    },
    updateEnabledTabs: (openingTime: string, closingTime: string, enabledTabs: TabName[]) => {
      const now = new Date();
      const current = get();
      const updated = updateForEnabledTabsChange(current, {
        openingTime,
        closingTime,
        now,
        enabledTabs,
      });
      set(updated);
    },
  };
});

/**
 * Hook to sync tab selection with time passing and app lifecycle.
 */
export function useTabSelectionSync(
  openingTime: string,
  closingTime: string,
  enabledTabs: TabName[]
) {
  const updateTime = useTabSelectionStore((s) => s.updateTime);
  const handleAppResume = useTabSelectionStore((s) => s.handleAppResume);

  // Check time boundaries every 30 seconds
  useEffect(() => {
    updateTime(openingTime, closingTime, enabledTabs);
    const interval = setInterval(() => {
      updateTime(openingTime, closingTime, enabledTabs);
    }, 30_000);
    return () => clearInterval(interval);
  }, [openingTime, closingTime, enabledTabs, updateTime]);

  // Handle app state changes (background/foreground)
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState: AppStateStatus) => {
      if (nextState === 'active') {
        handleAppResume(openingTime, closingTime, enabledTabs);
      }
    });
    return () => subscription.remove();
  }, [openingTime, closingTime, enabledTabs, handleAppResume]);

  // Update when enabled tabs change
  const updateEnabledTabs = useTabSelectionStore((s) => s.updateEnabledTabs);
  useEffect(() => {
    updateEnabledTabs(openingTime, closingTime, enabledTabs);
  }, [enabledTabs, openingTime, closingTime, updateEnabledTabs]);
}
