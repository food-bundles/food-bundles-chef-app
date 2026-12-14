/**
 * Pure function: determine which features are visible in the UI based on feature flags.
 * Used to conditionally show/hide tabs, cards, and shortcuts throughout the app.
 */

import type { KitchenFeaturesDto } from '@/api/kitchens-api';

export type VisibleFeature = 'stock' | 'requisition' | 'commands' | 'menu' | 'receiving' | 'assistant';

/**
 * Returns the list of features that should be visible in the UI.
 * Features are visible when their flag is true.
 * 
 * @param features - Feature flags for the kitchen
 * @returns Array of feature names that should be shown
 */
export function visibleFeatures(features: KitchenFeaturesDto): VisibleFeature[] {
  const visible: VisibleFeature[] = [];

  if (features.stock) visible.push('stock');
  if (features.requisition) visible.push('requisition');
  if (features.commands) visible.push('commands');
  if (features.menu) visible.push('menu');
  if (features.receiving) visible.push('receiving');
  if (features.assistant) visible.push('assistant');

  return visible;
}

/**
 * Check if a specific feature is visible.
 * 
 * @param features - Feature flags for the kitchen
 * @param feature - Feature to check
 * @returns true if the feature should be shown
 */
export function isFeatureVisible(features: KitchenFeaturesDto, feature: VisibleFeature): boolean {
  return features[feature] === true;
}

/**
 * Check if selling prices should be shown.
 * This is a separate flag from feature visibility.
 * 
 * @param features - Feature flags for the kitchen
 * @returns true if selling prices should be displayed
 */
export function shouldShowPrices(features: KitchenFeaturesDto): boolean {
  return features.selling_prices === true;
}
