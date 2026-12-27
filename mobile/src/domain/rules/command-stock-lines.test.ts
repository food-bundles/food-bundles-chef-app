import {
  addStockLine,
  setStockLineQty,
  stockItemLines,
  stockItemsAsPicked,
  stockLineMax,
  type StockLineDraft,
  type StockPickable,
} from './command-stock-lines';
import { commandSummary } from './commands';

const soda: StockPickable = { ingredientId: 'soda', name: 'Soda', unit: 'bottle', left: '10' };
const water: StockPickable = { ingredientId: 'water', name: 'Water', unit: 'bottle', left: '2.5' };

describe('stockLineMax', () => {
  it('is the whole units left, at most 500', () => {
    expect(stockLineMax('10')).toBe(10);
    expect(stockLineMax('2.5')).toBe(2);
    expect(stockLineMax('1200')).toBe(500);
  });

  it('is 0 when nothing (or less than one unit) is left, or the figure is unreadable', () => {
    expect(stockLineMax('0')).toBe(0);
    expect(stockLineMax('0.4')).toBe(0);
    expect(stockLineMax('-3')).toBe(0);
    expect(stockLineMax('abc')).toBe(0);
  });
});

describe('addStockLine', () => {
  it('adds a new line with 1', () => {
    expect(addStockLine([], soda)).toEqual([
      { ingredientId: 'soda', name: 'Soda', unit: 'bottle', qty: 1, price: '' },
    ]);
  });

  it('adds one more to a picked item, never above what is left', () => {
    let lines = addStockLine([], water);
    lines = addStockLine(lines, water);
    lines = addStockLine(lines, water);
    expect(lines).toHaveLength(1);
    expect(lines[0]?.qty).toBe(2);
  });

  it('does not add an item with nothing left', () => {
    expect(addStockLine([], { ...soda, left: '0' })).toEqual([]);
  });
});

describe('setStockLineQty', () => {
  const lines: StockLineDraft[] = [
    { ingredientId: 'soda', name: 'Soda', unit: 'bottle', qty: 3, price: '' },
  ];

  it('keeps whole units between 1 and the maximum', () => {
    expect(setStockLineQty(lines, 'soda', 12, 10)[0]?.qty).toBe(10);
    expect(setStockLineQty(lines, 'soda', 0, 10)[0]?.qty).toBe(1);
    expect(setStockLineQty(lines, 'soda', 4.7, 10)[0]?.qty).toBe(4);
  });

  it('leaves other lines alone', () => {
    expect(setStockLineQty(lines, 'other', 5, 10)).toEqual(lines);
  });
});

describe('stockItemLines', () => {
  const sodaLine: StockLineDraft = {
    ingredientId: 'soda',
    name: 'Soda',
    unit: 'bottle',
    qty: 2,
    price: '1000',
  };
  const lines: StockLineDraft[] = [
    sodaLine,
    { ingredientId: 'water', name: 'Water', unit: 'bottle', qty: 1, price: 'abc' },
  ];

  it('sends the item, the quantity and a valid price', () => {
    expect(stockItemLines(lines)).toEqual([
      { ingredient_id: 'soda', qty: 2, unit_price: '1000' },
      { ingredient_id: 'water', qty: 1, unit_price: null },
    ]);
  });

  it('sends no price with Selling prices off', () => {
    expect(stockItemLines(lines, false).map((l) => l.unit_price)).toEqual([null, null]);
  });

  it('drops a line with no quantity', () => {
    expect(stockItemLines([{ ...sodaLine, qty: 0 }])).toEqual([]);
  });
});

describe('stockItemsAsPicked', () => {
  it('feeds the Save summary with dishes and other items', () => {
    const stock = stockItemsAsPicked([
      { ingredientId: 'soda', name: 'Soda', unit: 'bottle', qty: 2, price: '1000' },
    ]);
    const dish = { menuItemId: 'dish-1', name: 'Chicken Legs', qty: 1, price: 5000 };
    expect(commandSummary([dish, ...stock])).toEqual({ label: '', portions: 3, total: 7000 });
    expect(commandSummary(stock)).toEqual({ label: '2 × Soda', portions: 2, total: 2000 });
  });

  it('has no price with Selling prices off, so no total is shown', () => {
    const stock = stockItemsAsPicked(
      [{ ingredientId: 'soda', name: 'Soda', unit: 'bottle', qty: 2, price: '1000' }],
      false,
    );
    expect(commandSummary(stock).total).toBeNull();
  });
});
