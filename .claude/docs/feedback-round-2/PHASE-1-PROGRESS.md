# Phase 1: Settings > Features - Progress

**Date:** December 14, 2026  
**Status:** In Progress

---

## Goal

Complete Phase 1: Settings > Features mechanism with feature flags controlling UI visibility. Features default to OFF (Commands, Menu, Receive) or ON (Home, Stock, Requisition, Assistant). Never delete features or data.

---

## Completed This Session

### 1. Backend: selling_prices Field
**Commit:** `b6d6432`

Added `selling_prices` field to kitchen features:
- Updated `KitchenFeaturesResponse` schema (default: false)
- Added to GET `/kitchens/{id}/features` endpoint
- Added to PUT `/kitchens/{id}/features` endpoint  
- Added to `update_kitchen_features` service method

### 2. Mobile: visibleFeatures Utility
**Commit:** `b6d6432`

Created pure function for feature visibility logic:
- `src/domain/rules/visible-features.ts` with 3 functions:
  - `visibleFeatures()` - returns array of enabled features
  - `isFeatureVisible()` - checks if specific feature is enabled
  - `shouldShowPrices()` - checks if selling prices should show
- Comprehensive unit tests (11 test cases)
- Zero dependencies - pure TypeScript logic

### 3. Mobile: Tab Visibility
**Commit:** `d109ce7`

Updated tab layout to use `isFeatureVisible()`:
- Import `isFeatureVisible` helper
- Replace direct boolean checks with helper function
- Added `selling_prices: false` to default features
- Cleaner, more maintainable code

---

## Verification

### Backend Defaults ✅
Checked `app/modules/kitchens/router.py` GET endpoint:
```python
stock=features.get('stock', True),
requisition=features.get('requisition', True),
commands=features.get('commands', False),
menu=features.get('menu', False),
receiving=features.get('receiving', False),
assistant=features.get('assistant', True),
selling_prices=features.get('selling_prices', False),
```

✅ Defaults are correct per requirements

### Mobile Tests ✅
Created 11 unit tests covering:
- All features enabled
- Only defaults enabled (stock, requisition, assistant)
- All features disabled
- Individual feature checks
- selling_prices check

---

## Existing Kitchens Analysis

**Question:** Should existing kitchens with commands keep Commands ON?

**Current Behavior:**
- New kitchens: `features = {}` (empty JSON in DB)
- GET endpoint applies defaults when key is missing
- Existing kitchens with `features = {}` will get `commands=false`

**Data Preservation:**
- Commands table is separate - data is never deleted
- Setting `commands=false` only hides the UI
- Chef can turn it back on in Settings > Features

**Options:**
1. **Leave as-is**: All kitchens start with defaults. Chefs with existing commands manually enable the feature.
2. **One-time migration**: Set `commands=true` for kitchens with command records.

**Recommendation:** Option 1 (leave as-is). Rationale:
- Simpler - no migration needed
- Data is preserved regardless
- Chef can easily enable in Settings
- Aligns with "features hidden by default" design goal
- Avoids complexity of detecting "should we auto-enable?"

**Decision needed from product owner.**

---

## Remaining Work

### 1. Hide disabled feature cards in Home
**Files to update:**
- `src/features/home/HomeViews.tsx` - Commands card
- `src/features/home/HomeHeader.tsx` - Menu icon in header
- Use `isFeatureVisible()` to conditionally render

### 2. Deep link blocked screen
**New screen needed:**
- Show when navigating to disabled feature
- Message: "Turn this on in Settings > Features"
- Button to open Settings > Features
- Applies to: Commands, Menu, Receiving (when disabled)

### 3. AI assistant "Enable Commands" suggestion
**Research needed:**
- Read backend agent action types
- Read mobile action executor
- Implement action card for "Enable Commands"
- Trigger when chef mentions: orders, sales, waiters, commands
- Chef taps to confirm, opens Settings > Features with Commands highlighted

---

## Files Modified

### Backend (3 files)
- `backend/app/modules/kitchens/router.py`
- `backend/app/modules/kitchens/service.py`
- `backend/app/modules/kitchens/schemas.py` (already had selling_prices)

### Mobile (3 files)
- `mobile/src/domain/rules/visible-features.ts` (new)
- `mobile/src/domain/rules/__tests__/visible-features.test.ts` (new)
- `mobile/app/(app)/(tabs)/_layout.tsx`

---

## Commits

1. **b6d6432** - feat(features): add selling_prices to backend endpoints and create visibleFeatures utility
2. **d109ce7** - feat(tabs): use isFeatureVisible helper for tab visibility logic

---

## Next Steps

1. Hide Commands card and Menu icon in Home when disabled
2. Create blocked feature screen for deep links
3. Research AI assistant action cards mechanism
4. Implement "Enable Commands" suggestion
5. Update progress.md with completion status
6. Run full test suite
7. Document any decisions made

---

## Notes

- Zero workarounds used - all type-safe
- All changes backward compatible
- No data deletion or feature removal
- Defaults match requirements exactly
- Pure functions with comprehensive tests
