import { parseStockQuantity, stockItemInput } from '@/domain/calculations/stock-day';

describe('parseStockQuantity', () => {
  it('reads whole numbers, dots and commas', () => {
    expect(parseStockQuantity('2')).toBe(2);
    expect(parseStockQuantity(' 2.5 ')).toBe(2.5);
    expect(parseStockQuantity('2,25')).toBe(2.25);
    expect(parseStockQuantity('0')).toBe(0);
  });

  it('keeps 3 decimals', () => {
    expect(parseStockQuantity('1.23456')).toBe(1.235);
  });

  it('rejects blank, negative and non-numbers', () => {
    expect(parseStockQuantity('')).toBeNull();
    expect(parseStockQuantity('-1')).toBeNull();
    expect(parseStockQuantity('abc')).toBeNull();
    expect(parseStockQuantity('1.2.3')).toBeNull();
  });
});

describe('stockItemInput', () => {
  const base = { name: ' Rice ', unit: 'kg', quantity: '10', lowLevel: '' };

  it('accepts an item with no low level', () => {
    expect(stockItemInput(base)).toEqual({
      name: 'Rice',
      unit: 'kg',
      quantity: 10,
      lowLevel: null,
    });
  });

  it('accepts an opening quantity of 0 and a low level', () => {
    expect(stockItemInput({ ...base, quantity: '0', lowLevel: '2,5' })).toEqual({
      name: 'Rice',
      unit: 'kg',
      quantity: 0,
      lowLevel: 2.5,
    });
  });

  it('rejects a blank name or unit, a bad quantity or a low level of 0', () => {
    expect(stockItemInput({ ...base, name: '  ' })).toBeNull();
    expect(stockItemInput({ ...base, unit: '' })).toBeNull();
    expect(stockItemInput({ ...base, quantity: '' })).toBeNull();
    expect(stockItemInput({ ...base, lowLevel: '0' })).toBeNull();
    expect(stockItemInput({ ...base, lowLevel: 'x' })).toBeNull();
  });
});
