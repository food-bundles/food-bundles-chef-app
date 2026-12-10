/**
 * Tests for nullable price handling in recipe cost calculations (Phase 4).
 */
import { describe, expect, it } from '@jest/globals';
import { dishMargin } from './recipe-cost';

describe('dishMargin with nullable prices (Phase 4)', () => {
  describe('when selling price is null', () => {
    it('returns null amount and fraction', () => {
      const result = dishMargin(null, 500, 0);
      expect(result.amount).toBeNull();
      expect(result.fraction).toBeNull();
    });

    it('handles zero cost', () => {
      const result = dishMargin(null, 0, 0);
      expect(result.amount).toBeNull();
      expect(result.fraction).toBeNull();
    });

    it('handles high cost', () => {
      const result = dishMargin(null, 10000, 0);
      expect(result.amount).toBeNull();
      expect(result.fraction).toBeNull();
    });
  });

  describe('when selling price is a valid number', () => {
    it('calculates positive margin', () => {
      const result = dishMargin(1000, 400, 0);
      expect(result.amount).toBe(600);
      expect(result.fraction).toBeCloseTo(0.6, 2);
    });

    it('calculates zero margin', () => {
      const result = dishMargin(500, 500, 0);
      expect(result.amount).toBe(0);
      expect(result.fraction).toBe(0);
    });

    it('calculates negative margin (loss)', () => {
      const result = dishMargin(400, 500, 0);
      expect(result.amount).toBe(-100);
      expect(result.fraction).toBeCloseTo(-0.25, 2);
    });

    it('handles zero selling price', () => {
      const result = dishMargin(0, 500, 0);
      expect(result.amount).toBe(-500);
      expect(result.fraction).toBeNull();
    });
  });

  describe('when selling price is not finite', () => {
    it('handles Infinity', () => {
      const result = dishMargin(Infinity, 500, 0);
      expect(result.amount).toBeNull();
      expect(result.fraction).toBeNull();
    });

    it('handles -Infinity', () => {
      const result = dishMargin(-Infinity, 500, 0);
      expect(result.amount).toBeNull();
      expect(result.fraction).toBeNull();
    });

    it('handles NaN', () => {
      const result = dishMargin(NaN, 500, 0);
      expect(result.amount).toBeNull();
      expect(result.fraction).toBeNull();
    });
  });

  describe('realistic scenarios', () => {
    it('menu item without price (Phase 4 feature)', () => {
      // Chef creates dish but doesn't set price yet
      const cost = 3500; // RWF per portion
      const result = dishMargin(null, cost, 0);
      
      expect(result.amount).toBeNull();
      expect(result.fraction).toBeNull();
      // Chef can still see cost, just no margin calculation
    });

    it('menu item with price set', () => {
      // Chef sets price at 8000 RWF
      const cost = 3500;
      const price = 8000;
      const result = dishMargin(price, cost, 0);
      
      expect(result.amount).toBe(4500);
      expect(result.fraction).toBeCloseTo(0.5625, 4); // 56.25% margin
    });

    it('high-margin dish', () => {
      // Drinks often have high margins
      const cost = 200; // Cost of juice
      const price = 1000; // Selling price
      const result = dishMargin(price, cost, 0);
      
      expect(result.amount).toBe(800);
      expect(result.fraction).toBe(0.8); // 80% margin
    });

    it('low-margin dish', () => {
      // Staples often have low margins
      const cost = 1800;
      const price = 2000;
      const result = dishMargin(price, cost, 0);
      
      expect(result.amount).toBe(200);
      expect(result.fraction).toBe(0.1); // 10% margin
    });

    it('loss-making dish (needs price adjustment)', () => {
      const cost = 5000;
      const price = 4000; // Price too low
      const result = dishMargin(price, cost, 0);
      
      expect(result.amount).toBe(-1000);
      expect(result.fraction).toBe(-0.25); // 25% loss
    });
  });

  describe('decimal rounding', () => {
    it('rounds to specified decimals', () => {
      const result = dishMargin(1000.567, 400.123, 2);
      // 1000.57 - 400.12 = 600.45 (rounded to 2 decimals)
      expect(result.amount).toBeCloseTo(600.44, 2);
    });

    it('handles RWF (0 decimals)', () => {
      const result = dishMargin(1000, 400, 0);
      expect(result.amount).toBe(600);
      expect(Number.isInteger(result.amount)).toBe(true);
    });

    it('handles USD (2 decimals)', () => {
      const result = dishMargin(10.99, 4.50, 2);
      expect(result.amount).toBeCloseTo(6.49, 2);
    });
  });

  describe('backward compatibility', () => {
    it('existing code with number prices still works', () => {
      // All existing calls with number should work unchanged
      const scenarios = [
        { price: 5000, cost: 2000, expectedAmount: 3000 },
        { price: 10000, cost: 7500, expectedAmount: 2500 },
        { price: 2000, cost: 1800, expectedAmount: 200 },
      ];

      scenarios.forEach(({ price, cost, expectedAmount }) => {
        const result = dishMargin(price, cost, 0);
        expect(result.amount).toBe(expectedAmount);
        expect(result.fraction).not.toBeNull();
      });
    });
  });
});
