import {
  getRecommendedTab,
  initializeTabSelection,
  selectTab,
  updateForTimePassing,
  updateForAppResume,
  updateForEnabledTabsChange,
  type TabSelectionState,
} from '../tab-selection';
import type { TabName } from '../time-sensitive-tabs';

const OPENING_TIME = '10:00';
const CLOSING_TIME = '23:00';

function makeInput(hour: number, minute: number, enabledTabs: TabName[] = ['receive', 'commands', 'requisition']) {
  const now = new Date(2026, 11, 13, hour, minute);
  return {
    openingTime: OPENING_TIME,
    closingTime: CLOSING_TIME,
    now,
    enabledTabs,
  };
}

describe('getRecommendedTab', () => {
  it('recommends receive at 06:00 (before 1h before opening)', () => {
    const result = getRecommendedTab(makeInput(6, 0));
    expect(result).toBe('receive');
  });

  it('recommends commands at 10:00 (service time)', () => {
    const result = getRecommendedTab(makeInput(10, 0));
    expect(result).toBe('commands');
  });

  it('recommends commands at 15:00 (mid-service)', () => {
    const result = getRecommendedTab(makeInput(15, 0));
    expect(result).toBe('commands');
  });

  it('recommends requisition at 22:40 (after 30min before close)', () => {
    const result = getRecommendedTab(makeInput(22, 40));
    expect(result).toBe('requisition');
  });

  it('recommends requisition at midnight', () => {
    const result = getRecommendedTab(makeInput(0, 0));
    expect(result).toBe('requisition');
  });

  it('recommends requisition at 02:00 (overnight)', () => {
    const result = getRecommendedTab(makeInput(2, 0));
    expect(result).toBe('requisition');
  });

  it('falls back to nearest enabled tab when recommended is disabled', () => {
    // Commands time but commands is disabled
    const result = getRecommendedTab(makeInput(15, 0, ['receive', 'requisition']));
    // Should fall back to nearest: requisition is next in priority
    expect(result).toBe('requisition');
  });

  it('falls back to receive when only receive is enabled', () => {
    const result = getRecommendedTab(makeInput(15, 0, ['receive']));
    expect(result).toBe('receive');
  });

  it('falls back to first enabled when all others disabled', () => {
    const result = getRecommendedTab(makeInput(6, 0, ['commands']));
    expect(result).toBe('commands');
  });

  it('handles empty enabled tabs gracefully', () => {
    const result = getRecommendedTab(makeInput(15, 0, []));
    expect(result).toBe('commands'); // Fallback
  });
});

describe('initializeTabSelection', () => {
  it('sets selected to recommended at receive time', () => {
    const state = initializeTabSelection(makeInput(6, 0));
    expect(state.selected).toBe('receive');
    expect(state.recommended).toBe('receive');
  });

  it('sets selected to recommended at commands time', () => {
    const state = initializeTabSelection(makeInput(15, 0));
    expect(state.selected).toBe('commands');
    expect(state.recommended).toBe('commands');
  });

  it('sets selected to recommended at requisition time', () => {
    const state = initializeTabSelection(makeInput(23, 0));
    expect(state.selected).toBe('requisition');
    expect(state.recommended).toBe('requisition');
  });

  it('records timestamp', () => {
    const input = makeInput(15, 0);
    const state = initializeTabSelection(input);
    expect(state.lastUpdateTime).toBe(input.now.getTime());
  });
});

describe('selectTab', () => {
  it('updates selected tab', () => {
    const initial = initializeTabSelection(makeInput(15, 0)); // Commands time
    const now = new Date(2026, 11, 13, 15, 5);
    const updated = selectTab(initial, 'requisition', now);
    
    expect(updated.selected).toBe('requisition');
    expect(updated.recommended).toBe('commands'); // Unchanged
  });

  it('updates timestamp', () => {
    const initial = initializeTabSelection(makeInput(15, 0));
    const now = new Date(2026, 11, 13, 15, 10);
    const updated = selectTab(initial, 'receive', now);
    
    expect(updated.lastUpdateTime).toBe(now.getTime());
  });

  it('allows selecting any tab regardless of time', () => {
    const initial = initializeTabSelection(makeInput(6, 0)); // Receive time
    const now = new Date(2026, 11, 13, 6, 5);
    
    const selectCommands = selectTab(initial, 'commands', now);
    expect(selectCommands.selected).toBe('commands');
    
    const selectRequisition = selectTab(initial, 'requisition', now);
    expect(selectRequisition.selected).toBe('requisition');
  });
});

describe('updateForTimePassing', () => {
  it('keeps selection when time boundary not crossed', () => {
    const initial = initializeTabSelection(makeInput(15, 0)); // Commands time
    const userSelected = selectTab(initial, 'requisition', new Date(2026, 11, 13, 15, 5));
    
    const updated = updateForTimePassing(userSelected, makeInput(15, 10)); // Still commands time
    
    expect(updated.selected).toBe('requisition'); // User selection preserved
    expect(updated.recommended).toBe('commands');
  });

  it('resets selection when crossing from receive to commands', () => {
    const initial = initializeTabSelection(makeInput(8, 50)); // Receive time (09:00 is commands start)
    const userSelected = selectTab(initial, 'requisition', new Date(2026, 11, 13, 8, 55));
    
    const updated = updateForTimePassing(userSelected, makeInput(9, 5)); // Commands time now
    
    expect(updated.selected).toBe('commands'); // Reset to new recommended
    expect(updated.recommended).toBe('commands');
  });

  it('resets selection when crossing from commands to requisition', () => {
    const initial = initializeTabSelection(makeInput(22, 20)); // Commands time (22:30 is requisition start)
    const userSelected = selectTab(initial, 'receive', new Date(2026, 11, 13, 22, 25));
    
    const updated = updateForTimePassing(userSelected, makeInput(22, 35)); // Requisition time now
    
    expect(updated.selected).toBe('requisition'); // Reset
    expect(updated.recommended).toBe('requisition');
  });

  it('resets selection when crossing from requisition to receive (overnight)', () => {
    const initial = initializeTabSelection(makeInput(4, 55)); // Requisition time
    const userSelected = selectTab(initial, 'commands', new Date(2026, 11, 13, 4, 58));
    
    const updated = updateForTimePassing(userSelected, makeInput(5, 5)); // Receive time now
    
    expect(updated.selected).toBe('receive'); // Reset
    expect(updated.recommended).toBe('receive');
  });

  it('handles midnight boundary correctly', () => {
    const initial = initializeTabSelection(makeInput(23, 50)); // Requisition time
    const updated = updateForTimePassing(initial, makeInput(0, 10)); // Still requisition (crosses midnight)
    
    expect(updated.recommended).toBe('requisition');
    // No boundary crossed, so selection preserved if user had changed it
  });
});

describe('updateForAppResume', () => {
  it('preserves selection when less than 30 minutes passed', () => {
    const initial = initializeTabSelection(makeInput(15, 0)); // Commands time
    const userSelected = selectTab(initial, 'requisition', new Date(2026, 11, 13, 15, 5));
    
    const resumed = updateForAppResume(userSelected, makeInput(15, 20)); // 15 min later
    
    expect(resumed.selected).toBe('requisition'); // Preserved
    expect(resumed.recommended).toBe('commands');
  });

  it('resets selection when more than 30 minutes passed', () => {
    const initial = initializeTabSelection(makeInput(15, 0)); // Commands time
    const userSelected = selectTab(initial, 'requisition', new Date(2026, 11, 13, 15, 0));
    
    const resumed = updateForAppResume(userSelected, makeInput(15, 35)); // 35 min later
    
    expect(resumed.selected).toBe('commands'); // Reset to recommended
    expect(resumed.recommended).toBe('commands');
  });

  it('resets when more than 30min passed and time boundary also crossed', () => {
    const initial = initializeTabSelection(makeInput(21, 50)); // Commands time
    const userSelected = selectTab(initial, 'receive', new Date(2026, 11, 13, 21, 50));
    
    const resumed = updateForAppResume(userSelected, makeInput(22, 40)); // 50 min later, now requisition time
    
    expect(resumed.selected).toBe('requisition'); // Reset to new recommended
    expect(resumed.recommended).toBe('requisition');
  });

  it('updates timestamp on resume', () => {
    const initial = initializeTabSelection(makeInput(15, 0));
    const input = makeInput(15, 10);
    const resumed = updateForAppResume(initial, input);
    
    expect(resumed.lastUpdateTime).toBe(input.now.getTime());
  });
});

describe('updateForEnabledTabsChange', () => {
  it('preserves selection when selected tab still enabled', () => {
    const initial = initializeTabSelection(makeInput(15, 0, ['receive', 'commands', 'requisition']));
    const userSelected = selectTab(initial, 'requisition', new Date(2026, 11, 13, 15, 5));
    
    const updated = updateForEnabledTabsChange(userSelected, makeInput(15, 10, ['commands', 'requisition']));
    
    expect(updated.selected).toBe('requisition'); // Still enabled, preserved
    expect(updated.recommended).toBe('commands');
  });

  it('resets selection when selected tab becomes disabled', () => {
    const initial = initializeTabSelection(makeInput(15, 0, ['receive', 'commands', 'requisition']));
    const userSelected = selectTab(initial, 'requisition', new Date(2026, 11, 13, 15, 5));
    
    const updated = updateForEnabledTabsChange(userSelected, makeInput(15, 10, ['receive', 'commands']));
    
    expect(updated.selected).toBe('commands'); // Reset to recommended
    expect(updated.recommended).toBe('commands');
  });

  it('updates recommended when it becomes disabled', () => {
    const initial = initializeTabSelection(makeInput(15, 0, ['receive', 'commands', 'requisition']));
    
    const updated = updateForEnabledTabsChange(initial, makeInput(15, 10, ['receive', 'requisition']));
    
    // Commands was recommended but now disabled, should fall back
    expect(updated.recommended).toBe('requisition');
    expect(updated.selected).toBe('requisition');
  });
});
