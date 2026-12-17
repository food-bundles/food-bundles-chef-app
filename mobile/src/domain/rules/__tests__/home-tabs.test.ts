import { describe, expect, it } from '@jest/globals';
import type { KitchenFeaturesDto } from '@/api/kitchens-api';
import {
  dayWindow,
  enabledHomeTabs,
  HOME_TAB_ORDER,
  recommendedHomeTab,
  type DayWindow,
  type HomeTab,
} from '../home-tabs';

const m = (hhmm: string): number => {
  const [h, min] = hhmm.split(':').map(Number);
  return (h ?? 0) * 60 + (min ?? 0);
};

/** Window for a kitchen open 10:00–23:00 unless given. */
const at = (now: string, open = '10:00', close = '23:00'): DayWindow =>
  dayWindow({ minutesNow: m(now), openingMinutes: m(open), closingMinutes: m(close) });

const features = (on: Partial<Record<HomeTab, boolean>>): KitchenFeaturesDto => ({
  stock: on.stock ?? false,
  requisition: on.requisition ?? false,
  commands: on.commands ?? false,
  menu: on.menu ?? false,
  receiving: on.receive ?? false,
  assistant: true,
  selling_prices: false,
});

describe('dayWindow (open 10:00, close 23:00)', () => {
  it('starts the Receive window at exactly 05:00', () => {
    expect(at('04:59')).toBe('requisition');
    expect(at('05:00')).toBe('receive');
  });

  it('ends Receive 1 h before opening', () => {
    expect(at('08:59')).toBe('receive');
    expect(at('09:00')).toBe('commands');
  });

  it('ends Commands 30 min before closing', () => {
    expect(at('22:29')).toBe('commands');
    expect(at('22:30')).toBe('requisition');
  });

  it('keeps Requisition across midnight', () => {
    expect(at('23:59')).toBe('requisition');
    expect(at('00:00')).toBe('requisition');
    expect(at('02:30')).toBe('requisition');
  });
});

describe('dayWindow, other service hours', () => {
  it('closing after midnight keeps Commands across midnight (12:00–02:00)', () => {
    expect(at('23:30', '12:00', '02:00')).toBe('commands');
    expect(at('00:00', '12:00', '02:00')).toBe('commands');
    expect(at('01:29', '12:00', '02:00')).toBe('commands');
    expect(at('01:30', '12:00', '02:00')).toBe('requisition');
    expect(at('05:00', '12:00', '02:00')).toBe('receive');
  });

  it('opening at 06:00 leaves no Receive window', () => {
    expect(at('05:00', '06:00', '20:00')).toBe('commands');
  });

  it('opening before 06:00 leaves no Receive window', () => {
    expect(at('05:00', '05:30', '20:00')).toBe('commands');
    expect(at('19:30', '05:30', '20:00')).toBe('requisition');
  });

  it('open around the clock (00:00–23:59)', () => {
    expect(at('05:00', '00:00', '23:59')).toBe('commands');
    expect(at('23:40', '00:00', '23:59')).toBe('requisition');
  });
});

describe('enabledHomeTabs', () => {
  it('defaults (Stock and Requisition) give exactly those two pills', () => {
    expect(enabledHomeTabs(features({ stock: true, requisition: true }))).toEqual([
      'stock',
      'requisition',
    ]);
  });

  it('keeps the display order Stock, Requisition, Commands, Receive, Menu', () => {
    const all = features({
      stock: true,
      requisition: true,
      commands: true,
      receive: true,
      menu: true,
    });
    expect(enabledHomeTabs(all)).toEqual(['stock', 'requisition', 'commands', 'receive', 'menu']);
  });

  it('maps the receiving flag to the Receive pill', () => {
    expect(enabledHomeTabs(features({ receive: true }))).toEqual(['receive']);
  });

  it('ignores the assistant and selling prices flags', () => {
    expect(enabledHomeTabs(features({}))).toEqual([]);
  });
});

describe('recommendedHomeTab', () => {
  const defaults: HomeTab[] = ['stock', 'requisition'];

  it('defaults: Receive window -> Stock, Commands window -> Stock, evening -> Requisition', () => {
    expect(recommendedHomeTab('receive', defaults)).toBe('stock');
    expect(recommendedHomeTab('commands', defaults)).toBe('stock');
    expect(recommendedHomeTab('requisition', defaults)).toBe('requisition');
  });

  it('uses Receive and Commands when they are on', () => {
    const all: HomeTab[] = [...HOME_TAB_ORDER];
    expect(recommendedHomeTab('receive', all)).toBe('receive');
    expect(recommendedHomeTab('commands', all)).toBe('commands');
    expect(recommendedHomeTab('requisition', all)).toBe('requisition');
  });

  it('falls back to the first enabled tab when Stock is off too', () => {
    expect(recommendedHomeTab('receive', ['requisition', 'menu'])).toBe('requisition');
    expect(recommendedHomeTab('commands', ['menu'])).toBe('menu');
  });

  it('returns null with no enabled tab', () => {
    expect(recommendedHomeTab('commands', [])).toBeNull();
  });

  it('is always an enabled tab, for every combination of features and every window', () => {
    const windows: DayWindow[] = ['receive', 'commands', 'requisition'];
    for (let mask = 0; mask < 1 << HOME_TAB_ORDER.length; mask++) {
      const on: Partial<Record<HomeTab, boolean>> = {};
      HOME_TAB_ORDER.forEach((tab, i) => {
        on[tab] = (mask & (1 << i)) !== 0;
      });
      const enabled = enabledHomeTabs(features(on));
      for (const w of windows) {
        const tab = recommendedHomeTab(w, enabled);
        if (enabled.length === 0) {
          expect(tab).toBeNull();
          continue;
        }
        expect(tab).not.toBeNull();
        expect(enabled).toContain(tab);
        // The window's own feature wins; else Stock; else the first pill.
        const expected = enabled.includes(w) ? w : enabled.includes('stock') ? 'stock' : enabled[0];
        expect({ mask, w, tab }).toEqual({ mask, w, tab: expected });
      }
    }
  });
});
