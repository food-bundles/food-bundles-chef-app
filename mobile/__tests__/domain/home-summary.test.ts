import { describe, expect, it } from '@jest/globals';
import {
  historyView,
  lastDelivered,
  previousDay,
  stockSummary,
  type HistoryDayInput,
  type StockRowInput,
} from '@/domain/calculations/home-summary';

const row = (name: string, left: string, level: StockRowInput['level']): StockRowInput => ({
  ingredient_id: name.toLowerCase(),
  name,
  unit: 'kg',
  left,
  level,
});

const day = (d: string, over: Partial<HistoryDayInput> = {}): HistoryDayInput => ({
  day: d,
  commands_total: 0,
  commands_served: 0,
  commands_cancelled: 0,
  commands_declined: 0,
  lines_received: 0,
  stock_counts: 0,
  ...over,
});

describe('stockSummary', () => {
  it('counts tracked and low items and lists the 3 most urgent, very low first', () => {
    const s = stockSummary([
      row('Rice', '20', 'ok'),
      row('Onion', '1.5', 'low'),
      row('Chicken', '1.9', 'very_low'),
      row('Tomato', '0.5', 'low'),
      row('Oil', '0.2', 'very_low'),
      row('Salt', '3', 'low'),
    ]);
    expect(s.tracked).toBe(6);
    expect(s.low).toBe(5);
    expect(s.topLow.map((i) => i.name)).toEqual(['Oil', 'Chicken', 'Tomato']);
    expect(s.topLow[0]).toMatchObject({ left: 0.2, unit: 'kg', level: 'very_low' });
  });

  it('handles no stock items', () => {
    expect(stockSummary([])).toEqual({ tracked: 0, low: 0, topLow: [] });
  });

  it('has no low list when everything is fine', () => {
    expect(stockSummary([row('Rice', '20', 'ok')])).toEqual({ tracked: 1, low: 0, topLow: [] });
  });
});

describe('previousDay', () => {
  it('crosses month and year ends', () => {
    expect(previousDay('2026-12-17')).toBe('2026-12-16');
    expect(previousDay('2026-03-01')).toBe('2026-02-28');
    expect(previousDay('2027-01-01')).toBe('2026-12-31');
  });
});

describe('historyView', () => {
  const today = '2026-12-17';

  it('shows today when today has data', () => {
    const v = historyView(
      [
        day(today, { commands_total: 3, commands_served: 2 }),
        day('2026-12-16', { commands_total: 9 }),
      ],
      today,
    );
    expect(v).toEqual({
      kind: 'today',
      day: today,
      totals: {
        commandsTotal: 3,
        served: 2,
        cancelled: 0,
        declined: 0,
        linesReceived: 0,
        stockCounts: 0,
      },
    });
  });

  it('shows yesterday when today has nothing', () => {
    const v = historyView(
      [day('2026-12-16', { lines_received: 4 }), day('2026-12-14', { commands_total: 2 })],
      today,
    );
    expect(v).toMatchObject({ kind: 'yesterday', day: '2026-12-16', totals: { linesReceived: 4 } });
  });

  it('adds up the last 7 days when neither today nor yesterday has data', () => {
    const v = historyView(
      [
        day('2026-12-15', { commands_total: 2, commands_served: 2 }),
        day('2026-12-12', { commands_total: 1, commands_cancelled: 1, stock_counts: 1 }),
      ],
      today,
    );
    expect(v).toEqual({
      kind: 'last7',
      days: 7,
      totals: {
        commandsTotal: 3,
        served: 2,
        cancelled: 1,
        declined: 0,
        linesReceived: 0,
        stockCounts: 1,
      },
    });
  });

  it('ignores rows with no data (never an empty "today")', () => {
    expect(historyView([day(today)], today)).toEqual({ kind: 'none' });
  });

  it('says none when the window is empty', () => {
    expect(historyView([], today)).toEqual({ kind: 'none' });
  });
});

describe('lastDelivered', () => {
  const o = (id: string, status: string, updated_at: string) => ({
    id,
    status,
    external_order_id: null,
    delivery_date: null,
    updated_at,
  });

  it('picks the newest received order', () => {
    const got = lastDelivered([
      o('a', 'delivered', '2026-12-10T08:00:00Z'),
      o('b', 'out_for_delivery', '2026-12-16T08:00:00Z'),
      o('c', 'delivered', '2026-12-15T08:00:00Z'),
    ]);
    expect(got?.id).toBe('c');
  });

  it('is null when nothing was received', () => {
    expect(lastDelivered([o('a', 'submitted', '2026-12-10T08:00:00Z')])).toBeNull();
  });
});
