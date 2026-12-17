/**
 * Home summaries (round 3, R6). Pure: shapes the data Home already has into what each pill
 * shows. Nothing here invents a number: missing data stays null and the screen hides it.
 */
import type { StockLevel } from './stock-day';

// ── Stock ────────────────────────────────────────────────────────────────────

export interface StockRowInput {
  ingredient_id: string;
  name: string;
  unit: string;
  left: string;
  level: StockLevel;
}

export interface StockSummary {
  tracked: number;
  low: number;
  /** Up to 3 low items, very low first, then the smallest quantity left. */
  topLow: { id: string; name: string; left: number; unit: string; level: StockLevel }[];
}

const LEVEL_RANK: Record<StockLevel, number> = { very_low: 0, low: 1, ok: 2 };

/** Items tracked, how many are low (amber or red) and the 3 most urgent ones. */
export function stockSummary(rows: readonly StockRowInput[]): StockSummary {
  const low = rows
    .filter((r) => r.level !== 'ok')
    .map((r) => ({
      id: r.ingredient_id,
      name: r.name,
      left: Number(r.left),
      unit: r.unit,
      level: r.level,
    }))
    .sort(
      (a, b) =>
        LEVEL_RANK[a.level] - LEVEL_RANK[b.level] ||
        a.left - b.left ||
        a.name.localeCompare(b.name),
    );
  return { tracked: rows.length, low: low.length, topLow: low.slice(0, 3) };
}

// ── History ──────────────────────────────────────────────────────────────────

export interface HistoryDayInput {
  day: string;
  commands_total: number;
  commands_served: number;
  commands_cancelled: number;
  commands_declined: number;
  lines_received: number;
  stock_counts: number;
}

export interface HistoryTotals {
  commandsTotal: number;
  served: number;
  cancelled: number;
  declined: number;
  linesReceived: number;
  stockCounts: number;
}

export type HistoryView =
  | { kind: 'today'; day: string; totals: HistoryTotals }
  | { kind: 'yesterday'; day: string; totals: HistoryTotals }
  | { kind: 'last7'; days: number; totals: HistoryTotals }
  | { kind: 'none' };

function hasData(d: HistoryDayInput): boolean {
  return d.commands_total + d.lines_received + d.stock_counts > 0;
}

function sum(days: readonly HistoryDayInput[]): HistoryTotals {
  return days.reduce<HistoryTotals>(
    (t, d) => ({
      commandsTotal: t.commandsTotal + d.commands_total,
      served: t.served + d.commands_served,
      cancelled: t.cancelled + d.commands_cancelled,
      declined: t.declined + d.commands_declined,
      linesReceived: t.linesReceived + d.lines_received,
      stockCounts: t.stockCounts + d.stock_counts,
    }),
    { commandsTotal: 0, served: 0, cancelled: 0, declined: 0, linesReceived: 0, stockCounts: 0 },
  );
}

/** The calendar day before `day` ("YYYY-MM-DD"), without time zones. */
export function previousDay(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  const date = new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1));
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

/**
 * What Home's history shows: today when today has data; else yesterday when it has data;
 * else the last 7 days added up; else nothing (Home then shows a next step, never an empty card).
 */
export function historyView(
  days: readonly HistoryDayInput[],
  today: string,
  windowDays = 7,
): HistoryView {
  const withData = days.filter(hasData);
  const todayRow = withData.find((d) => d.day === today);
  if (todayRow) return { kind: 'today', day: today, totals: sum([todayRow]) };
  const yesterday = previousDay(today);
  const yesterdayRow = withData.find((d) => d.day === yesterday);
  if (yesterdayRow) return { kind: 'yesterday', day: yesterday, totals: sum([yesterdayRow]) };
  const inWindow = withData.filter((d) => d.day < today);
  if (inWindow.length > 0) return { kind: 'last7', days: windowDays, totals: sum(inWindow) };
  return { kind: 'none' };
}

// ── Receive ──────────────────────────────────────────────────────────────────

export interface OrderInput {
  id: string;
  status: string;
  external_order_id: string | null;
  delivery_date: string | null;
  updated_at: string;
}

/** The most recently received order (status "delivered"), or null. */
export function lastDelivered<T extends OrderInput>(orders: readonly T[]): T | null {
  let best: T | null = null;
  for (const o of orders) {
    if (o.status !== 'delivered') continue;
    if (!best || o.updated_at > best.updated_at) best = o;
  }
  return best;
}
