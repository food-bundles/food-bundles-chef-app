/**
 * Pure function: determine which features are visible in the UI based on feature flags.
 * Used to conditionally show/hide tabs, cards, and shortcuts throughout the app.
 */

import type { KitchenFeaturesDto } from '@/api/kitchens-api';

export type VisibleFeature = 'stock' | 'requisition' | 'commands' | 'menu' | 'receiving' | 'assistant';

/** Features that can be switched off and have their own screens behind a route guard. */
export type GatedFeature = 'commands' | 'menu' | 'receiving';

/**
 * Client-side fallback used only until the server answers. Mirrors the backend defaults in
 * `backend/app/modules/kitchens/router.py`: Stock, Requisition and the assistant on,
 * everything else off.
 */
export const DEFAULT_KITCHEN_FEATURES: KitchenFeaturesDto = {
  stock: true,
  requisition: true,
  commands: false,
  menu: false,
  receiving: false,
  assistant: true,
  selling_prices: false,
};

/** First route segment (tab name or stack folder) → the feature that owns it. */
const ROUTE_FEATURE: Record<string, GatedFeature> = {
  commands: 'commands',
  sales: 'commands',
  menu: 'menu',
  receive: 'receiving',
  receiving: 'receiving',
};

/**
 * Which feature owns the current route, or null when the route is always reachable.
 * `segments` is expo-router's `useSegments()` value; group segments such as `(app)`
 * and `(tabs)` are skipped.
 */
export function featureForRoute(segments: readonly string[]): GatedFeature | null {
  const first = segments.find((s) => !(s.startsWith('(') && s.endsWith(')')));
  if (!first) return null;
  return ROUTE_FEATURE[first] ?? null;
}

export function isGatedFeature(value: string | undefined): value is GatedFeature {
  return value === 'commands' || value === 'menu' || value === 'receiving';
}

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
  // AI is always on (round 3, R2): the assistant no longer has a switch.
  visible.push('assistant');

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
  if (feature === 'assistant') return true;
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
