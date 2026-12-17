/**
 * Home pill selection (round 3, R6). "Recommended by the time of day" stays apart from
 * "selected by the chef"; the rules are the pure functions in `domain/rules/tab-selection`.
 * Not persisted: a fresh start shows the recommended tab.
 */
import { useEffect, useRef } from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import { create } from 'zustand';
import {
  INITIAL_TAB_SELECTION,
  selectTab,
  updateForAppResume,
  updateTabSelection,
  type TabSelectionInput,
  type TabSelectionState,
} from '@/domain/rules/tab-selection';
import type { HomeTab } from '@/domain/rules/home-tabs';

type ClockInput = Omit<TabSelectionInput, 'nowMs'>;

interface TabSelectionStore extends TabSelectionState {
  select: (tab: HomeTab, enabledTabs: readonly HomeTab[]) => void;
  update: (input: ClockInput) => void;
  resume: (input: ClockInput, backgroundAtMs: number | null) => void;
}

export const useTabSelectionStore = create<TabSelectionStore>((set, get) => ({
  ...INITIAL_TAB_SELECTION,
  select: (tab, enabledTabs) => set(selectTab(get(), tab, enabledTabs, Date.now())),
  update: (input) => set(updateTabSelection(get(), { ...input, nowMs: Date.now() })),
  resume: (input, backgroundAtMs) =>
    set(updateForAppResume(get(), { ...input, nowMs: Date.now() }, backgroundAtMs)),
}));

export interface HomeTabsState {
  selected: HomeTab | null;
  recommended: HomeTab | null;
  select: (tab: HomeTab) => void;
}

/**
 * The Home pills' state. Re-checks the recommendation whenever the kitchen clock, the service
 * hours or the enabled tabs change, and when the app comes back to the foreground.
 */
export function useHomeTabs(input: ClockInput): HomeTabsState {
  const { minutesNow, openingMinutes, closingMinutes, enabledTabs } = input;
  const selected = useTabSelectionStore((s) => s.selected);
  const recommended = useTabSelectionStore((s) => s.recommended);
  const selectInStore = useTabSelectionStore((s) => s.select);
  const update = useTabSelectionStore((s) => s.update);
  const resume = useTabSelectionStore((s) => s.resume);
  const enabledKey = enabledTabs.join(',');

  // The latest input, for the AppState listener (registered once).
  const latest = useRef(input);
  useEffect(() => {
    latest.current = input;
  });

  useEffect(() => {
    update({ minutesNow, openingMinutes, closingMinutes, enabledTabs: latest.current.enabledTabs });
  }, [minutesNow, openingMinutes, closingMinutes, enabledKey, update]);

  useEffect(() => {
    let backgroundAt: number | null = null;
    const sub = AppState.addEventListener('change', (next: AppStateStatus) => {
      if (next === 'active') {
        resume(latest.current, backgroundAt);
        backgroundAt = null;
      } else if (backgroundAt === null) {
        backgroundAt = Date.now();
      }
    });
    return () => sub.remove();
  }, [resume]);

  return {
    selected,
    recommended,
    select: (tab) => selectInStore(tab, latest.current.enabledTabs),
  };
}
