import { describe, it, expect } from '@jest/globals';
import { visibleFeatures, isFeatureVisible, shouldShowPrices } from '../visible-features';
import type { KitchenFeaturesDto } from '@/api/kitchens-api';

describe('visible-features', () => {
  describe('visibleFeatures', () => {
    it('returns all features when all are enabled', () => {
      const features: KitchenFeaturesDto = {
        stock: true,
        requisition: true,
        commands: true,
        menu: true,
        receiving: true,
        assistant: true,
        selling_prices: false,
      };
      const result = visibleFeatures(features);
      expect(result).toEqual(['stock', 'requisition', 'commands', 'menu', 'receiving', 'assistant']);
    });

    it('returns only enabled features', () => {
      const features: KitchenFeaturesDto = {
        stock: true,
        requisition: true,
        commands: false,
        menu: false,
        receiving: false,
        assistant: true,
        selling_prices: false,
      };
      const result = visibleFeatures(features);
      expect(result).toEqual(['stock', 'requisition', 'assistant']);
    });

    it('returns empty array when all features are disabled', () => {
      const features: KitchenFeaturesDto = {
        stock: false,
        requisition: false,
        commands: false,
        menu: false,
        receiving: false,
        assistant: false,
        selling_prices: false,
      };
      const result = visibleFeatures(features);
      expect(result).toEqual([]);
    });

    it('returns default visible features (stock, requisition, assistant)', () => {
      const features: KitchenFeaturesDto = {
        stock: true,
        requisition: true,
        commands: false,
        menu: false,
        receiving: false,
        assistant: true,
        selling_prices: false,
      };
      const result = visibleFeatures(features);
      expect(result).toContain('stock');
      expect(result).toContain('requisition');
      expect(result).toContain('assistant');
      expect(result).not.toContain('commands');
      expect(result).not.toContain('menu');
      expect(result).not.toContain('receiving');
    });

    it('handles commands enabled', () => {
      const features: KitchenFeaturesDto = {
        stock: true,
        requisition: true,
        commands: true,
        menu: false,
        receiving: false,
        assistant: true,
        selling_prices: false,
      };
      const result = visibleFeatures(features);
      expect(result).toContain('commands');
    });

    it('handles menu enabled', () => {
      const features: KitchenFeaturesDto = {
        stock: true,
        requisition: true,
        commands: false,
        menu: true,
        receiving: false,
        assistant: true,
        selling_prices: false,
      };
      const result = visibleFeatures(features);
      expect(result).toContain('menu');
    });

    it('handles receiving enabled', () => {
      const features: KitchenFeaturesDto = {
        stock: true,
        requisition: true,
        commands: false,
        menu: false,
        receiving: true,
        assistant: true,
        selling_prices: false,
      };
      const result = visibleFeatures(features);
      expect(result).toContain('receiving');
    });
  });

  describe('isFeatureVisible', () => {
    const features: KitchenFeaturesDto = {
      stock: true,
      requisition: true,
      commands: false,
      menu: false,
      receiving: false,
      assistant: true,
      selling_prices: false,
    };

    it('returns true for enabled features', () => {
      expect(isFeatureVisible(features, 'stock')).toBe(true);
      expect(isFeatureVisible(features, 'requisition')).toBe(true);
      expect(isFeatureVisible(features, 'assistant')).toBe(true);
    });

    it('returns false for disabled features', () => {
      expect(isFeatureVisible(features, 'commands')).toBe(false);
      expect(isFeatureVisible(features, 'menu')).toBe(false);
      expect(isFeatureVisible(features, 'receiving')).toBe(false);
    });
  });

  describe('shouldShowPrices', () => {
    it('returns true when selling_prices is enabled', () => {
      const features: KitchenFeaturesDto = {
        stock: true,
        requisition: true,
        commands: false,
        menu: false,
        receiving: false,
        assistant: true,
        selling_prices: true,
      };
      expect(shouldShowPrices(features)).toBe(true);
    });

    it('returns false when selling_prices is disabled', () => {
      const features: KitchenFeaturesDto = {
        stock: true,
        requisition: true,
        commands: false,
        menu: false,
        receiving: false,
        assistant: true,
        selling_prices: false,
      };
      expect(shouldShowPrices(features)).toBe(false);
    });

    it('returns false by default (selling_prices OFF)', () => {
      const features: KitchenFeaturesDto = {
        stock: true,
        requisition: true,
        commands: false,
        menu: false,
        receiving: false,
        assistant: true,
        selling_prices: false,
      };
      expect(shouldShowPrices(features)).toBe(false);
    });
  });
});
