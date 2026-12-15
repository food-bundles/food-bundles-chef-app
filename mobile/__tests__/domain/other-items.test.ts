import { describe, expect, it } from '@jest/globals';
import {
  commandSummary,
  otherItemLines,
  otherItemsAsPicked,
  parseOtherItemPrice,
  type OtherItemDraft,
} from '@/domain/rules/commands';

const item = (over: Partial<OtherItemDraft>): OtherItemDraft => ({
  key: 'k',
  name: 'Juice',
  qty: 1,
  price: '',
  ...over,
});

describe('"Other item" lines: a command with no menu (round 3, R3)', () => {
  it('parses a typed price, or gives null', () => {
    expect(parseOtherItemPrice('1500')).toBe('1500');
    expect(parseOtherItemPrice(' 2,5 ')).toBe('2.50');
    expect(parseOtherItemPrice('2.75')).toBe('2.75');
    expect(parseOtherItemPrice('1 500')).toBe('1500');
    expect(parseOtherItemPrice('')).toBeNull();
    expect(parseOtherItemPrice('-5')).toBeNull();
    expect(parseOtherItemPrice('2.555')).toBeNull();
    expect(parseOtherItemPrice('abc')).toBeNull();
  });

  it('drops blank names and zero quantities, trims names', () => {
    expect(
      otherItemLines([
        item({ name: '  Fresh juice ', qty: 2, price: '1500' }),
        item({ name: '   ' }),
        item({ name: 'Tea', qty: 0 }),
        item({ name: 'Chapati', qty: 3 }),
      ]),
    ).toEqual([
      { name: 'Fresh juice', qty: 2, unit_price: '1500' },
      { name: 'Chapati', qty: 3, unit_price: null },
    ]);
  });

  it('counts in the save summary; the total is unknown when a price is missing', () => {
    const lines = otherItemLines([item({ name: 'Juice', qty: 2, price: '1500' })]);
    expect(commandSummary(otherItemsAsPicked(lines))).toEqual({
      label: '2 × Juice',
      portions: 2,
      total: 3000,
    });
    const mixed = otherItemsAsPicked(
      otherItemLines([item({ name: 'Juice', qty: 2, price: '1500' }), item({ name: 'Tea' })]),
    );
    expect(commandSummary(mixed)).toEqual({ label: '', portions: 3, total: null });
  });

  it('sends no price when Selling prices is off, even one typed earlier', () => {
    const typed = [item({ name: 'Juice', qty: 2, price: '1500' })];
    expect(otherItemLines(typed, false)).toEqual([{ name: 'Juice', qty: 2, unit_price: null }]);
    expect(otherItemLines(typed, true)).toEqual([{ name: 'Juice', qty: 2, unit_price: '1500' }]);
  });
});
