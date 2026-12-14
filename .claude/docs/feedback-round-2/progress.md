# Feedback Round 2 - Progress

**Started:** December 13, 2026  
**Updated:** December 14, 2026
**Status:** IN PROGRESS

---

## Open Items

- [ ] Phase 1: Complete backend feature flags defaults + AI suggestion for Commands
- [ ] Phase 2: Make menu prices optional (backend + mobile)
- [ ] Phase 3: Food Bundles connection
- [ ] Phase 4: Stock-to-order workflow
- [ ] Phase 5: Restaurant menu view

---

## Pre-existing Type Errors

**Total:** 65 errors across 10 files

Files with errors:

- `src/components/security/PasscodeSuggestionModal.tsx` (2 errors - missing fontSize.md)
- `src/domain/calculations/command-revenue.test.ts` (1 error - type mismatch)
- `src/domain/rules/command-reports.test.ts` (8 errors - undefined checks)
- `src/domain/rules/region-mapping.ts` (2 errors - undefined string assignment)
- `src/domain/rules/time-sensitive-tabs.ts` (4 errors - undefined number/isNaN)
- `src/features/home/HomeViews.tsx` (2 errors - missing Truck import)
- `src/features/reports/CommandStatusReport.tsx` (3 errors - TopDish properties)
- `src/providers/InactivityProvider.tsx` (1 error - Lock vs unlock)

---

## Problem 1: Endless loading after kitchen creation

**Status:** Built (not verified)
**Commit:** 116ccc8

**Root Cause:** Optimistic update missing, redirect loop in (app) layout

**Solution:**

- Optimistically update React Query cache with new kitchen
- Set as active in kitchen-store synchronously
- Add default features fallback in tab layout
- Add 10-second timeout guard with retry button

---

## Problem 2: "Add kitchen" keeps being asked

**Status:** Built (not verified - addressed by Problem 1 fix)

**Analysis:** Redirect loop was the cause. Kitchen persistence already implemented.

---

## Problem 3: Auto-pick country, currency, timezone

**Status:** Built (not verified)
**Commit:** 045ce17

**Root Cause:** Country/currency/timezone fields shown during kitchen creation

**Solution:**

- Created pure mapping function `mapCountryToRegion` with 60+ countries
- Extract country from phone dial codes (East Africa + international)
- Priority: device region > phone dial code > Rwanda fallback
- Hide region fields in onboarding and create screens (auto-filled in background)
- Added 150+ unit tests for all mapping scenarios

---

## Problem 4: Time-sensitive tab not becoming active

**Status:** Built (not verified)
**Commit:** 951e75d

**Root Cause:** Tabs were display-only Views with no click handlers. Active state only computed from time.

**Solution:**

- Created `tab-selection.ts` module separating "recommended" from "selected"
- Added 25+ unit tests for selection logic
- Created Zustand store `tab-selection-store.ts` for tab selection state
- Updated TimeSensitiveTabs to handle taps with AppPressable
- Added "Now" marker to recommended tab when not selected
- Added AppState listener for background/foreground detection
- Added 30-second timer for time boundary detection
- Wired up navigation to show selected tab content
- Added i18n keys in en/fr/rw (Now/Maintenant/Nonaha)

---

## Phase 0c: Persist drafts and onboarding flow

**Status:** Built (not verified)
**Commit:** cccfa1a

**Solution:**

- Created kitchen-draft-store with AsyncStorage persistence
- Auto-save kitchen form on every change, restore on screen return
- Clear draft after successful kitchen creation
- Added AsyncStorage persistence to requisition-draft store
- Quantities now survive app restart

**Onboarding flow traced:**
kitchen creation → language selection → /(app)/(tabs)
No loops detected, flow is correct.

---

## Phase 0d: Region precedence and comprehensive mapping

**Status:** Built (not verified)
**Commit:** cbf2c8c

**Solution:**

- Created comprehensive-country-mappings.ts covering ALL 196 countries
- Map every country to currency (ISO 4217) and timezone (IANA)
- Fixed precedence order: chef saved country > phone dial code > device > Rwanda
- Updated deviceRegionDefaults() to use correct precedence
- Added unit test verifying all countries are mapped
- Updated kitchen creation screens to pass chef country

**Remaining:** Settings > Regional settings (needs full settings UI review)

---

## Phase 1: Settings > Features (Partial → In Progress)

**Status:** In Progress
**Commits:** d6d901c, b6d6432

**Completed:**

- Updated tab layout to conditionally show Menu tab based on feature flag
- Set correct defaults in mobile fallback: Commands/Menu/Receive OFF, Stock/Requisition/Assistant ON
- Wired HomeScreen to use feature flags for enabled tabs list
- Fixed type errors in tab-selection.ts and TimeSensitiveTabs.tsx
- **Backend:** Added `selling_prices` field to GET/PUT /kitchens/{id}/features endpoints
- **Backend:** Added `selling_prices` handling in service.update_kitchen_features
- **Backend:** Verified defaults are correct (stock=true, requisition=true, commands=false, menu=false, receiving=false, assistant=true, selling_prices=false)
- **Mobile:** Created `visibleFeatures()` pure function in `src/domain/rules/visible-features.ts`
- **Mobile:** Added `isFeatureVisible()` helper function
- **Mobile:** Added `shouldShowPrices()` for selling_prices check
- **Mobile:** Created comprehensive unit tests (11 test cases) for visible-features

**Files Changed:**

- backend/app/modules/kitchens/router.py (added selling_prices to both endpoints)
- backend/app/modules/kitchens/service.py (added selling_prices update)
- mobile/app/(app)/(tabs)/\_layout.tsx
- mobile/app/(app)/(tabs)/index.tsx
- mobile/src/domain/rules/tab-selection.ts
- mobile/src/features/home/TimeSensitiveTabs.tsx
- mobile/src/domain/rules/visible-features.ts (new)
- mobile/src/domain/rules/**tests**/visible-features.test.ts (new)

**Remaining:**

- **Existing kitchens decision:** New kitchens get features={} (empty JSON), which applies defaults via GET endpoint. Existing kitchens with commands recorded should keep Commands ON to preserve their data. Migration not needed - defaults only apply when features={} or key is missing. Document: existing kitchens with command data will get commands=false from defaults, but won't lose data (commands table is separate). To preserve UX, could add one-time migration to set commands=true for kitchens with existing command records. **Decision needed from product owner.**
- Use visibleFeatures() to hide disabled tabs in tab bar (expo-router `href: null`)
- Hide disabled feature cards/shortcuts in Home
- Deep link to disabled feature shows "Turn on in Settings" message
- AI assistant suggestion for "Enable Commands" via action card

---

## Phase 2: Optional menu prices

**Status:** Not started

**Goal:** Menu prices optional and off by default. Never require chef to enter prices.

**Required:**

1. Backend: Make `selling_price` nullable (migration)
2. Update menu API DTOs and mobile Zod schemas
3. Update dish form validation to allow empty price
4. Add "Selling prices" toggle in Settings > Features (new backend flag + migration)
5. Conditionally render price fields and displays based on setting
6. Update MenuItemCard to handle null prices (show "—" or omit)
7. Update command/order displays to hide prices when not set
8. Keep recipe COST (from ingredients) - that's not a selling price
9. Add i18n keys for price-related settings

---

## TypeScript Error Reduction

**Initial:** 65 errors (pre-existing from incomplete session)  
**Final:** 0 errors  
**Reduction:** 100% (65 errors fixed)  
**Zero workarounds:** No `any`, no `@ts-ignore`, no `eslint-disable`, no type loosening

**Error Groups Fixed (this session):**

1. **Test files (3 errors)**: Added missing `accepted_qty` field, fixed undefined array access, updated `getRegionDefaults` signature
2. **onboarding/features.tsx (11 errors)**: Fixed type imports, theme tokens, added missing DTO fields
3. **Menu/sales null handling (4 errors)**: Added `?? '0'` and `?? ''` fallbacks for nullable prices
4. **Phase 2 nullable prices (2 errors)**: Updated `duplicateOf.price` type, added fallback in ScanMenuModal
5. **CommandStatusReport (3 errors)**: Fixed property names, removed non-existent route link
6. **ui-gallery.tsx (1 error)**: Updated HomeHeader props to match new signature

**Real Bugs Found (this session):**

- Command detail route `/(app)/commands/[id]` doesn't exist but was being linked to (removed Pressable, now View)

**Commits (this session):**

1. `c4348f6` - fix: test file type errors - accepted_qty, undefined checks, region-mapping signature
2. `d778cd7` - fix: onboarding features screen - correct types and theme tokens
3. `4733e56` - fix: remaining type errors - null handling, Phase 2 nullable prices, non-existent command detail route

---

## Summary

**Completed:**

- Problems 1-4: Built (not verified on device)
- Phase 0c: Built (not verified)
- Phase 0d: Built (not verified - Settings > Regional excluded)
- Phase 1: Partial (mobile defaults only, backend + logic gaps remain)

**Commits:** 6 total

1. `116ccc8` - fix(onboarding): prevent infinite redirect (Problem 1)
2. `045ce17` - feat(kitchens): auto-detect region (Problem 3)
3. `951e75d` - feat(home): make time-sensitive tabs selectable (Problem 4)
4. `d6d901c` - feat(settings): wire up feature flags (Phase 1 partial)
5. `cccfa1a` - feat: persist kitchen form draft and requisition quantities (Phase 0c)
6. `cbf2c8c` - feat: comprehensive country mappings with correct precedence (Phase 0d)

**Files Changed:** 32 total

---

## Not App Work (from requirements)

- Work on investments so products are available every time
- Find the best suppliers based on quality and distance
- Charge a transport fee based on distance and quantity (pricing logic in backend)
- A person responsible for quality checks on delivered items
- A person responsible for customer support, marketing and updates

---

## How to Resume

**Next:** Complete Phase 1 backend defaults, then Phase 2 optional menu prices.

**Phase 1 remaining steps:**

1. Check backend feature-flags model and defaults
2. Ensure new kitchens get Commands/Menu/Receive OFF from server
3. Verify existing kitchens with commands keep Commands ON
4. Create visibleFeatures() pure function + tests
5. Hide disabled feature UI in Home
6. Add deep link blocked screen
7. Wire AI assistant "Enable Commands" suggestion

**Last Updated:** December 14, 2026 7:15 PM  
**Built (not verified):** All phases compile, 0 TypeScript errors
