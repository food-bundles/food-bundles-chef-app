/**
 * Home tabs (round 3, R6): one pill per ENABLED feature, and the one recommended for the time
 * of day (it carries the "Now" marker). Pure: no React, no clock. Times are minutes since
 * midnight in the kitchen's own time zone.
 *
 * Time windows (a kitchen day starts at 05:00):
 * - 05:00 → 1 h before opening: Receive (falls back to Stock when Receive is off)
 * - 1 h before opening → 30 min before closing: Commands (falls back to Stock when Commands is off)
 * - 30 min before closing → 05:00 (across midnight): Requisition (falls back to Stock when off)
 */
import type { KitchenFeaturesDto } from '@/api/kitchens-api';

export type HomeTab = 'stock' | 'requisition' | 'commands' | 'receive' | 'menu';

/** Display order of the pills. */
export const HOME_TAB_ORDER: readonly HomeTab[] = [
  'stock',
  'requisition',
  'commands',
  'receive',
  'menu',
];

/** Which part of the kitchen day it is. */
export type DayWindow = 'receive' | 'commands' | 'requisition';

const DAY_START = 5 * 60;
const MINUTES_PER_DAY = 24 * 60;

/** Minutes after 05:00, wrapped into 0..1439, so the kitchen day never crosses midnight. */
function sinceDayStart(minutes: number): number {
  return (((minutes - DAY_START) % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
}

export interface DayWindowInput {
  /** Now, minutes since midnight (kitchen time). */
  minutesNow: number;
  openingMinutes: number;
  closingMinutes: number;
}

/**
 * The part of the day for the time-of-day recommendation. Closing after midnight works (for
 * example 01:00). A kitchen that opens before 06:00 has no Receive window.
 */
export function dayWindow({
  minutesNow,
  openingMinutes,
  closingMinutes,
}: DayWindowInput): DayWindow {
  const now = sinceDayStart(minutesNow);
  const commandsEnd = sinceDayStart(closingMinutes - 30);
  // Opening before 06:00 (an early or all-night kitchen): no Receive window. Same when the
  // hour before opening comes after the end of the Commands window (odd hours).
  let receiveEnd = openingMinutes < DAY_START + 60 ? 0 : sinceDayStart(openingMinutes - 60);
  if (receiveEnd > commandsEnd) receiveEnd = 0;
  if (now < receiveEnd) return 'receive';
  if (now < commandsEnd) return 'commands';
  return 'requisition';
}

/** The Home pills for the kitchen's switched-on features, in display order. */
export function enabledHomeTabs(features: KitchenFeaturesDto): HomeTab[] {
  const on: Record<HomeTab, boolean> = {
    stock: features.stock === true,
    requisition: features.requisition === true,
    commands: features.commands === true,
    receive: features.receiving === true,
    menu: features.menu === true,
  };
  return HOME_TAB_ORDER.filter((tab) => on[tab]);
}

/**
 * The tab for the time of day: the window's own feature when it is on, else Stock, else the
 * first enabled tab; null when no tab is enabled.
 */
export function recommendedHomeTab(window: DayWindow, enabled: readonly HomeTab[]): HomeTab | null {
  if (enabled.includes(window)) return window;
  if (enabled.includes('stock')) return 'stock';
  return enabled[0] ?? null;
}
