/**
 * Home tab selection: "recommended by the time of day" (the "Now" marker) is kept apart from
 * "selected by the chef" (the content shown below the pills).
 *
 * - Selection starts at the recommended tab.
 * - Tapping a pill selects it.
 * - Selection goes back to the recommended tab when the recommendation changes (a time
 *   boundary passed), when the app comes back after more than 30 minutes, or when the selected
 *   feature is switched off.
 */
import { dayWindow, recommendedHomeTab, type DayWindowInput, type HomeTab } from './home-tabs';

export interface TabSelectionState {
  /** The pill whose content is shown, or null when no feature is enabled. */
  selected: HomeTab | null;
  /** The pill for the time of day ("Now" marker). */
  recommended: HomeTab | null;
  /** When the selection last changed (ms). */
  lastUpdateTime: number;
}

export interface TabSelectionInput extends DayWindowInput {
  enabledTabs: readonly HomeTab[];
  /** Now, in ms (Date.now()). */
  nowMs: number;
}

export const RESUME_RESET_MS = 30 * 60 * 1000;

/** Nothing chosen yet: the first update selects the recommended tab. */
export const INITIAL_TAB_SELECTION: TabSelectionState = {
  selected: null,
  recommended: null,
  lastUpdateTime: 0,
};

/** The recommended tab for this time and these enabled tabs. */
export function getRecommendedTab(input: Omit<TabSelectionInput, 'nowMs'>): HomeTab | null {
  return recommendedHomeTab(dayWindow(input), input.enabledTabs);
}

function reset(input: TabSelectionInput): TabSelectionState {
  const recommended = getRecommendedTab(input);
  return { selected: recommended, recommended, lastUpdateTime: input.nowMs };
}

/** The chef tapped a pill (ignored when that tab is not enabled). */
export function selectTab(
  state: TabSelectionState,
  tab: HomeTab,
  enabledTabs: readonly HomeTab[],
  nowMs: number,
): TabSelectionState {
  if (!enabledTabs.includes(tab)) return state;
  return { ...state, selected: tab, lastUpdateTime: nowMs };
}

/**
 * Time passed or the enabled tabs changed. The selection follows the recommendation when it
 * changes, and falls back to it when the selected tab is no longer enabled.
 */
export function updateTabSelection(
  state: TabSelectionState,
  input: TabSelectionInput,
): TabSelectionState {
  const recommended = getRecommendedTab(input);
  if (recommended !== state.recommended) return reset(input);
  if (state.selected === null || !input.enabledTabs.includes(state.selected)) return reset(input);
  return state;
}

/**
 * The app came back to the foreground. Away more than 30 minutes (since `backgroundAtMs`, or
 * since the last selection when unknown): start again from "Now".
 */
export function updateForAppResume(
  state: TabSelectionState,
  input: TabSelectionInput,
  backgroundAtMs: number | null,
): TabSelectionState {
  const since = backgroundAtMs ?? state.lastUpdateTime;
  if (input.nowMs - since > RESUME_RESET_MS) return reset(input);
  return updateTabSelection(state, input);
}
