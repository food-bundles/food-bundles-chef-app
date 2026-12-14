/**
 * Tab selection logic - separates "recommended by time" from "selected by user".
 *
 * Behavior:
 * - Selected starts as the time-recommended tab
 * - Tapping a tab selects it and shows that tab's content
 * - Time-recommended tab shows a "Now" marker even when not selected
 * - Selection resets to time-recommended when:
 *   - A time boundary is crossed while app is open
 *   - App returns from background after >30 minutes
 * - Only enabled tabs appear; disabled tabs are skipped
 */

import { getActiveTab, type TabName } from './time-sensitive-tabs';

export interface TabSelectionState {
  /** Currently selected tab (what user sees) */
  selected: TabName;
  /** Time-recommended tab (gets "Now" marker) */
  recommended: TabName;
  /** Timestamp when selection was last updated */
  lastUpdateTime: number;
}

export interface GetRecommendedTabInput {
  openingTime: string;
  closingTime: string;
  now: Date;
  enabledTabs: TabName[];
}

/**
 * Get the time-recommended tab, falling back to nearest enabled tab if recommended is disabled.
 */
export function getRecommendedTab(input: GetRecommendedTabInput): TabName {
  const { openingTime, closingTime, now, enabledTabs } = input;

  if (enabledTabs.length === 0) {
    // Fallback: if no tabs enabled, return 'commands' (should never happen in practice)
    return 'commands';
  }

  // Get time-based recommendation
  const recommended = getActiveTab(openingTime, closingTime, now);

  // If recommended tab is enabled, use it
  if (enabledTabs.includes(recommended)) {
    return recommended;
  }

  // Otherwise, find nearest enabled tab in priority order
  const priorityOrder: TabName[] = ['receive', 'commands', 'requisition'];
  const recommendedIndex = priorityOrder.indexOf(recommended);

  // Search forward then backward from recommended position
  for (let offset = 1; offset < priorityOrder.length; offset++) {
    // Try forward
    const forwardIndex = (recommendedIndex + offset) % priorityOrder.length;
    const forwardTab = priorityOrder[forwardIndex];
    if (forwardTab && enabledTabs.includes(forwardTab)) {
      return forwardTab;
    }

    // Try backward
    const backwardIndex = (recommendedIndex - offset + priorityOrder.length) % priorityOrder.length;
    const backwardTab = priorityOrder[backwardIndex];
    if (backwardTab && enabledTabs.includes(backwardTab)) {
      return backwardTab;
    }
  }

  // Last resort: return first enabled tab (or 'commands' if none enabled - should not happen)
  return enabledTabs[0] ?? 'commands';
}

/**
 * Initialize tab selection state.
 */
export function initializeTabSelection(input: GetRecommendedTabInput): TabSelectionState {
  const recommended = getRecommendedTab(input);

  return {
    selected: recommended,
    recommended,
    lastUpdateTime: input.now.getTime(),
  };
}

/**
 * Handle user tapping a tab.
 */
export function selectTab(
  currentState: TabSelectionState,
  tabName: TabName,
  now: Date,
): TabSelectionState {
  return {
    ...currentState,
    selected: tabName,
    lastUpdateTime: now.getTime(),
  };
}

/**
 * Update state based on time passing (called periodically or on time boundary).
 * Resets selection to recommended tab if a time boundary was crossed.
 */
export function updateForTimePassing(
  currentState: TabSelectionState,
  input: GetRecommendedTabInput,
): TabSelectionState {
  const newRecommended = getRecommendedTab(input);

  // If recommended tab changed, reset selection to new recommended
  if (newRecommended !== currentState.recommended) {
    return {
      selected: newRecommended,
      recommended: newRecommended,
      lastUpdateTime: input.now.getTime(),
    };
  }

  // No change in recommendation, keep current selection
  return {
    ...currentState,
    recommended: newRecommended,
  };
}

/**
 * Handle app returning from background.
 * Resets selection to recommended if more than 30 minutes passed.
 */
export function updateForAppResume(
  currentState: TabSelectionState,
  input: GetRecommendedTabInput,
): TabSelectionState {
  const thirtyMinutesMs = 30 * 60 * 1000;
  const timeSinceLastUpdate = input.now.getTime() - currentState.lastUpdateTime;

  // If more than 30 minutes passed, reset to recommended
  if (timeSinceLastUpdate > thirtyMinutesMs) {
    const newRecommended = getRecommendedTab(input);
    return {
      selected: newRecommended,
      recommended: newRecommended,
      lastUpdateTime: input.now.getTime(),
    };
  }

  // Less than 30 minutes: just update recommended but keep selection
  const newRecommended = getRecommendedTab(input);
  return {
    ...currentState,
    recommended: newRecommended,
    lastUpdateTime: input.now.getTime(),
  };
}

/**
 * Update when enabled tabs change (feature flags toggled).
 * If selected tab is now disabled, reset to recommended.
 */
export function updateForEnabledTabsChange(
  currentState: TabSelectionState,
  input: GetRecommendedTabInput,
): TabSelectionState {
  const { enabledTabs } = input;

  // If currently selected tab is still enabled, keep it
  if (enabledTabs.includes(currentState.selected)) {
    const newRecommended = getRecommendedTab(input);
    return {
      ...currentState,
      recommended: newRecommended,
    };
  }

  // Selected tab is now disabled, reset to recommended
  const newRecommended = getRecommendedTab(input);
  return {
    selected: newRecommended,
    recommended: newRecommended,
    lastUpdateTime: input.now.getTime(),
  };
}
