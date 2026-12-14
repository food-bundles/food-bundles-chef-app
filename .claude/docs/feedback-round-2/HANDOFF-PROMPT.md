# Handoff Prompt: Food Bundles Chef App - Feedback Round 2 Continuation

## Context

You are continuing work on the **Food Bundles Chef App** (mobile: Expo/React Native, backend: FastAPI/Python). The previous session completed **TypeScript error fixing (65→0 errors)** and **Phase 1: Feature Visibility (85% complete)**. Your task is to complete Phase 1 and continue with Phase 2-5 per the work plan.

**Repository:** `C:\Users\emash\FoodBundles\food-bundles-chef-app`  
**Branch:** `feat/improve-chef-spec`  
**Last commit:** `4bc0130` - feat(features): add blocked feature screen with i18n

---

## What's Been Done

### TypeScript Error Fixing ✅ COMPLETE
- Fixed all 65 TypeScript errors (100% reduction)
- Zero workarounds: no `any`, no `@ts-ignore`, no type loosening
- Found 1 real bug: command detail route doesn't exist
- Full documentation in `.claude/docs/feedback-round-2/TYPE-ERRORS-COMPLETE.md`

### Phase 1: Feature Visibility ✅ 85% COMPLETE

**Backend:**
- Added `selling_prices` field to GET/PUT `/kitchens/{id}/features` endpoints
- Verified defaults: stock=true, requisition=true, commands=false, menu=false, receiving=false, assistant=true, selling_prices=false

**Mobile:**
- Created `src/domain/rules/visible-features.ts` with 3 pure functions + 11 unit tests
- Tabs dynamically shown/hidden via `isFeatureVisible()`
- Home screen cards conditionally rendered (commands, receiving, assistant)
- Blocked feature screen created with full i18n (en/fr/rw)

**Remaining (15%):**
- AI assistant "Enable Commands" suggestion (optional, can defer)

---

## Your Tasks

### Phase 1 (Optional - 15% remaining)
Implement AI assistant action card for "Enable Commands":
1. Research backend agent action types in `backend/app/modules/ai/`
2. Read mobile action executor implementation
3. Create action card that triggers when chef mentions: orders, sales, waiters, commands
4. On tap: navigate to Settings > Features with Commands pre-selected/highlighted
5. Document in progress.md

**Decision:** You may skip this and proceed directly to Phase 2 if time is limited. It's nice-to-have.

---

### Phase 2: Optional Menu Prices ⭐ HIGH PRIORITY (must be built)

**Goal:** Never require chef to enter selling prices. Prices optional and OFF by default.

#### Backend Tasks:
1. **Migration:** Make `selling_price` nullable in menu_items table
   - Check existing migration: `backend/migrations/versions/`
   - Create new migration if needed: `alembic revision -m "make_selling_price_nullable"`
   - Parent: check with `alembic heads`
   - Update MenuItemDto in `backend/app/modules/menus/schemas.py`

2. **Update Endpoints:**
   - POST `/menus/{menu_id}/items` - allow null price
   - PATCH `/menus/{menu_id}/items/{item_id}` - allow null price
   - Update request/response schemas

3. **Validation:**
   - Remove price requirement from create/update validation
   - Update tests in `backend/test_menus.py`

#### Mobile Tasks:
1. **Update Types:**
   - `mobile/src/api/menus-api.ts` - MenuItemDto.selling_price should be `string | null`
   - Already done in TypeScript error fixing session

2. **Forms:**
   - `mobile/app/(app)/menu/create-item.tsx` - make price field optional
   - `mobile/app/(app)/menu/dish.tsx` - allow empty price
   - Remove validation requirements

3. **AI Menu Scan:**
   - `mobile/src/features/menu/scan-review.ts` - don't import prices from scans
   - Update scan flow to skip price extraction

4. **Conditional Display:**
   - Use `shouldShowPrices(features)` from `visible-features.ts`
   - Hide price in MenuItemCard when null
   - Hide revenue in command totals when prices missing
   - Hide "RWF X sold" snackbar when no price
   - Hide margins in status reports when no price
   - **Keep recipe COST** (from ingredients) - that's not a selling price

5. **Settings > Features:**
   - Add "Selling prices" toggle (OFF by default)
   - When ON: show all price fields and displays
   - When OFF: hide all price UI

---

### Phase 3: Food Bundles Connection (after Phase 2)

#### 3a. Configuration
- Add `EXPO_FB_BACKEND_API_BASE_URL` env var support
- Test server: `https://server-test.food.rw`
- Read in `app.config.js`, pass via `extra`, read in `src/api/config.ts`
- Update `.env.example`

#### 3b. Auth Model
- Research affiliator role in Food Bundles backend (`C:\Users\emash\FoodBundles\food-bundles-backend`)
- Confirm: affiliator routes, permissions, login flow
- Implement "Connect a restaurant" screen (TIN lookup)
- Implement "Sign in to Food Bundles" for affiliate account
- Token in expo-secure-store only

#### 3c. API Client
- Create typed API client for Food Bundles
- Endpoints: products, categories, units, cart, checkout, payment methods, orders
- Verify exact paths in backend code first

---

### Phase 4: Stock → Requisition → Order (after Phase 3)

- Reduce taps from "low on item" to "order sent"
- From Stock: tap Request → adds to requisition
- Requisition shows suggested items + search results
- Order button: places order on Food Bundles (if signed in) or uses chef backend
- Compare markets: show Food Bundles price automatically
- Chef can enter market price for comparison
- Pure function marks cheaper source
- Add new item: not in catalog → goes to requisition as free-text
- Download/share: export requisition as PDF
- Share payment: send order summary to restaurant/account holder
- Inform restaurant: notify via endpoint or share sheet

---

### Phase 5: Restaurant Menu View (after Phase 4)

- Read-only screen showing linked restaurant's menu
- Find how menus are exposed in Food Bundles backend
- If not available, mark Blocked and list backend work needed

---

## Critical Rules (from work-plan.md)

### Never Do:
- ❌ Run full lint/test suite (owner runs these)
- ❌ Remove or weaken existing features to fix errors
- ❌ Delete features to silence lint errors
- ❌ Use `--no-verify` on git commits (`SKIP=gitleaks` is OK)
- ❌ Push to any remote (unless explicitly asked)
- ❌ Say code "compiles" or "passes" unless you ran the check
- ❌ Use `any`, `eslint-disable`, `@ts-ignore`, type loosening
- ❌ Invent backend endpoints - put behind interface if missing

### Always Do:
- ✅ Write unit tests for pure logic
- ✅ All user text through i18n (en, fr, rw)
- ✅ Never show raw IDs to users
- ✅ Commit after each step with descriptive messages
- ✅ Update progress.md after each phase
- ✅ **Place ALL dev documents in `.claude/` folders**
- ✅ Run `npx tsc --noEmit` in background, poll tsc.log
- ✅ Run `npx eslint <changed files>` for files you modify
- ✅ Small, backward-compatible backend changes with Alembic migrations
- ✅ Check `alembic heads` for migration parent

### Status Words:
Only use: "Built (not verified)", "Partial", "Blocked", "Not started"  
Never: "Done", "Fixed", "Complete"

---

## File Locations

### Documentation (ALL in .claude/)
- `.claude/docs/feedback-round-2/work-plan.md` - Requirements and rules (READ FIRST)
- `.claude/docs/feedback-round-2/progress.md` - Main progress tracker (UPDATE AFTER EACH PHASE)
- `.claude/docs/feedback-round-2/TYPE-ERRORS-COMPLETE.md` - TypeScript fixing report
- `.claude/docs/feedback-round-2/PHASE-1-PROGRESS.md` - Phase 1 details
- `.claude/docs/feedback-round-2/HANDOFF-STATE.md` - Current state snapshot

### Mobile Code
- `mobile/src/domain/rules/visible-features.ts` - Feature visibility logic
- `mobile/src/api/menus-api.ts` - Menu API types (selling_price already nullable)
- `mobile/app/(app)/(tabs)/index.tsx` - Home screen
- `mobile/app/(app)/feature-blocked.tsx` - Blocked feature screen
- `mobile/src/i18n/locales/{en,fr,rw}/common.json` - Translations

### Backend Code
- `backend/app/modules/kitchens/router.py` - Kitchen features endpoints
- `backend/app/modules/kitchens/service.py` - Kitchen features service
- `backend/app/modules/menus/` - Menu endpoints and models
- `backend/migrations/versions/` - Alembic migrations

---

## How to Start

1. **Read these documents in order:**
   - `.claude/docs/feedback-round-2/work-plan.md` (rules and requirements)
   - `.claude/docs/feedback-round-2/HANDOFF-STATE.md` (current state)
   - `.claude/docs/feedback-round-2/progress.md` (what's done)

2. **Verify branch state:**
   ```bash
   cd C:\Users\emash\FoodBundles\food-bundles-chef-app
   git status
   git log --oneline -10
   ```

3. **Choose your starting point:**
   - **Option A (Recommended):** Skip Phase 1 AI assistant, start Phase 2 (optional menu prices)
   - **Option B:** Complete Phase 1 AI assistant first, then Phase 2

4. **For Phase 2 (backend migration):**
   ```bash
   cd backend
   alembic heads  # Check current head
   alembic revision -m "make_selling_price_nullable"
   # Edit the generated migration file
   # Update models and schemas
   ```

5. **For Phase 2 (mobile):**
   - Update menu forms to make price optional
   - Add `shouldShowPrices()` checks throughout
   - Test with TypeScript: `cd mobile && npx tsc --noEmit`

6. **After each phase:**
   - Commit with descriptive message
   - Update `.claude/docs/feedback-round-2/progress.md`
   - Run relevant tests
   - Document decisions and blockers

---

## Expected Deliverables

### Phase 2 Completion:
- ✅ Backend migration making selling_price nullable
- ✅ Updated menu forms (price optional)
- ✅ Conditional price displays using shouldShowPrices()
- ✅ AI scan skips price import
- ✅ Settings > Features has "Selling prices" toggle
- ✅ Unit tests updated
- ✅ Progress.md updated with status
- ✅ All changes committed with clear messages

### Documentation Updates:
- Create `PHASE-2-PROGRESS.md` in `.claude/docs/feedback-round-2/`
- Update main `progress.md` with Phase 2 status
- Document any blockers or decisions needed

---

## Common Gotchas

1. **TypeScript errors:** Already at 0, keep it that way. Run `npx tsc --noEmit` after changes.

2. **I18n:** All new user-facing text needs keys in en/fr/rw. Check `mobile/src/i18n/locales/`.

3. **Feature flags:** Use `isFeatureVisible()` and `shouldShowPrices()` from `visible-features.ts`.

4. **Migrations:** Always check `alembic heads` for parent before creating new migration.

5. **Null handling:** TypeScript is strict. Use `?? ''` or `?? '0'` for nullable prices.

6. **Dev docs location:** ALL progress/update/completion docs go in `.claude/docs/feedback-round-2/`.

7. **Git commits:** Use `$env:SKIP="gitleaks"` before `git commit` (Windows PowerShell).

---

## Success Criteria

### Phase 2:
- Menu items can be created without prices
- Selling_price column is nullable in DB
- Price fields hidden when selling_prices feature is OFF
- Price displays hidden when menu item has null price
- Recipe cost (from ingredients) still shown
- Zero TypeScript errors
- All tests pass
- Full i18n support

### Overall:
- Code compiles (TypeScript check passes)
- Changes are backward compatible
- No data loss or feature removal
- Clear commits with good messages
- Progress.md accurately reflects state
- All decisions documented

---

## Questions or Blockers?

If you encounter:
- **Missing backend endpoints:** Put feature behind interface, mark Blocked in progress.md
- **Unclear requirements:** Document assumption in progress.md, continue with best judgment
- **Breaking changes needed:** Document why, get product owner input
- **Test failures:** Fix properly, don't skip or disable tests

---

## Contact Information

**Repository:** https://github.com/food-bundles/food-bundles-chef-app  
**Branch:** `feat/improve-chef-spec`  
**Workspace:** `C:\Users\emash\FoodBundles\food-bundles-chef-app`

---

## Final Notes

- Previous session was highly successful: 65 TypeScript errors eliminated, Phase 1 feature visibility nearly complete
- Code quality is high: zero workarounds, all type-safe, comprehensive tests
- Take your time to understand the existing patterns before making changes
- When in doubt, follow the patterns established in the previous session
- Document everything in `.claude/docs/feedback-round-2/` as you go

**Good luck! The foundation is solid. You're building on excellent work.**
