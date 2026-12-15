import { describe, it, expect } from '@jest/globals';
import {
  DEFAULT_KITCHEN_FEATURES,
  featureForRoute,
  isGatedFeature,
  visibleFeatures,
  isFeatureVisible,
  shouldShowPrices,
} from '../visible-features';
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

    it('keeps only the assistant when all features are disabled (AI is always on, round 3)', () => {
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
      expect(result).toEqual(['assistant']);
    });

    it('shows the assistant even when an older kitchen switched it off', () => {
      const features: KitchenFeaturesDto = {
        stock: true,
        requisition: true,
        commands: false,
        menu: false,
        receiving: false,
        assistant: false,
        selling_prices: false,
      };
      expect(isFeatureVisible(features, 'assistant')).toBe(true);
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

  describe('DEFAULT_KITCHEN_FEATURES', () => {
    it('shows only Stock, Requisition and the assistant by default', () => {
      expect(visibleFeatures(DEFAULT_KITCHEN_FEATURES)).toEqual(['stock', 'requisition', 'assistant']);
      expect(shouldShowPrices(DEFAULT_KITCHEN_FEATURES)).toBe(false);
    });
  });

  describe('featureForRoute', () => {
    it('maps stack routes to their feature', () => {
      expect(featureForRoute(['(app)', 'menu', 'dish'])).toBe('menu');
      expect(featureForRoute(['(app)', 'commands', 'new'])).toBe('commands');
      expect(featureForRoute(['(app)', 'sales', 'entry'])).toBe('commands');
      expect(featureForRoute(['(app)', 'receiving', '[deliveryId]'])).toBe('receiving');
    });

    it('maps hidden tabs to their feature', () => {
      expect(featureForRoute(['(app)', '(tabs)', 'commands'])).toBe('commands');
      expect(featureForRoute(['(app)', '(tabs)', 'menu'])).toBe('menu');
      expect(featureForRoute(['(app)', '(tabs)', 'receive'])).toBe('receiving');
    });

    it('returns null for always-reachable routes', () => {
      expect(featureForRoute(['(app)', '(tabs)'])).toBeNull();
      expect(featureForRoute(['(app)', '(tabs)', 'stock'])).toBeNull();
      expect(featureForRoute(['(app)', 'settings', 'features'])).toBeNull();
      expect(featureForRoute(['(app)', 'feature-blocked'])).toBeNull();
      expect(featureForRoute(['(app)', 'orders', '[orderId]'])).toBeNull();
      expect(featureForRoute([])).toBeNull();
    });
  });

  describe('isGatedFeature', () => {
    it('accepts only gated feature names', () => {
      expect(isGatedFeature('menu')).toBe(true);
      expect(isGatedFeature('stock')).toBe(false);
      expect(isGatedFeature(undefined)).toBe(false);
    });
  });
});
