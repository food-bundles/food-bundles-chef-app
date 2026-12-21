import { describe, expect, it } from '@jest/globals';
import type { HomeTab } from '../home-tabs';
import {
  getRecommendedTab,
  INITIAL_TAB_SELECTION,
  RESUME_RESET_MS,
  selectTab,
  updateForAppResume,
  updateTabSelection,
  type TabSelectionInput,
} from '../tab-selection';

const ALL: HomeTab[] = ['stock', 'requisition', 'commands', 'receive', 'menu'];
const DEFAULTS: HomeTab[] = ['stock', 'requisition'];
const T0 = 1_800_000_000_000;

/** Kitchen open 10:00–23:00; `hh:mm` is kitchen time. */
function input(hhmm: string, enabledTabs: HomeTab[] = ALL, nowMs = T0): TabSelectionInput {
  const [h, m] = hhmm.split(':').map(Number);
  return {
    minutesNow: (h ?? 0) * 60 + (m ?? 0),
    openingMinutes: 10 * 60,
    closingMinutes: 23 * 60,
    enabledTabs,
    nowMs,
  };
}

describe('getRecommendedTab', () => {
  it('follows the time of day when every feature is on', () => {
    expect(getRecommendedTab(input('06:00'))).toBe('receive');
    expect(getRecommendedTab(input('15:00'))).toBe('commands');
    expect(getRecommendedTab(input('00:00'))).toBe('requisition');
  });

  it('falls back to Stock with the default features', () => {
    expect(getRecommendedTab(input('06:00', DEFAULTS))).toBe('stock');
    expect(getRecommendedTab(input('15:00', DEFAULTS))).toBe('stock');
    expect(getRecommendedTab(input('22:45', DEFAULTS))).toBe('requisition');
  });
});

describe('updateTabSelection', () => {
  it('selects the recommended tab on the first update', () => {
    const s = updateTabSelection(INITIAL_TAB_SELECTION, input('15:00'));
    expect(s).toEqual({ selected: 'commands', recommended: 'commands', lastUpdateTime: T0 });
  });

  it('keeps the chef’s choice while the recommendation does not change', () => {
    const start = updateTabSelection(INITIAL_TAB_SELECTION, input('15:00'));
    const picked = selectTab(start, 'stock', ALL, T0 + 1000);
    const later = updateTabSelection(picked, input('16:00', ALL, T0 + 3_600_000));
    expect(later.selected).toBe('stock');
    expect(later.recommended).toBe('commands');
  });

  it('goes back to "Now" when a time boundary passes', () => {
    const start = updateTabSelection(INITIAL_TAB_SELECTION, input('22:00'));
    const picked = selectTab(start, 'menu', ALL, T0);
    const after = updateTabSelection(picked, input('22:30', ALL, T0 + 1_800_000));
    expect(after).toEqual({
      selected: 'requisition',
      recommended: 'requisition',
      lastUpdateTime: T0 + 1_800_000,
    });
  });

  it('goes back to "Now" when the selected feature is switched off', () => {
    const start = updateTabSelection(INITIAL_TAB_SELECTION, input('15:00'));
    const picked = selectTab(start, 'menu', ALL, T0);
    const off = updateTabSelection(picked, input('15:00', ['stock', 'commands']));
    expect(off.selected).toBe('commands');
  });

  it('moves the recommendation when its feature is switched off', () => {
    const start = updateTabSelection(INITIAL_TAB_SELECTION, input('15:00'));
    const off = updateTabSelection(start, input('15:00', DEFAULTS));
    expect(off).toMatchObject({ selected: 'stock', recommended: 'stock' });
  });

  it('selects nothing when no feature is enabled', () => {
    const s = updateTabSelection(INITIAL_TAB_SELECTION, input('15:00', []));
    expect(s).toMatchObject({ selected: null, recommended: null });
  });
});

describe('selectTab', () => {
  it('ignores a tab that is not enabled', () => {
    const start = updateTabSelection(INITIAL_TAB_SELECTION, input('15:00', DEFAULTS));
    expect(selectTab(start, 'commands', DEFAULTS, T0 + 1)).toBe(start);
  });
});

describe('updateForAppResume', () => {
  const start = () => {
    const s = updateTabSelection(INITIAL_TAB_SELECTION, input('15:00'));
    return selectTab(s, 'stock', ALL, T0);
  };

  it('keeps the choice after a short break', () => {
    const back = updateForAppResume(start(), input('15:20', ALL, T0 + 20 * 60_000), T0);
    expect(back.selected).toBe('stock');
  });

  it('starts again from "Now" after more than 30 minutes away', () => {
    const away = T0 + 60_000;
    const back = updateForAppResume(start(), input('15:40', ALL, away + RESUME_RESET_MS + 1), away);
    expect(back.selected).toBe('commands');
  });

  it('uses the last selection time when the background time is unknown', () => {
    const back = updateForAppResume(start(), input('16:00', ALL, T0 + RESUME_RESET_MS + 1), null);
    expect(back.selected).toBe('commands');
  });
});
