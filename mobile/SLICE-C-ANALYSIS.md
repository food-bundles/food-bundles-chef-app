# SLICE C: Requisition Drafts & Stock Math - Analysis

## ✅ What's Already Working

### Backend Infrastructure
- **Orders table** with DRAFT status support (`OrderStatus.DRAFT`)
- **Endpoints exist:**
  - `GET /orders` - list all orders including drafts
  - `POST /orders` - create new order/draft
  - `GET /orders/{id}` - get specific order
  - `PUT /orders/{id}` - update draft
  - `POST /orders/{id}/submit` - submit draft to Food Bundles
- **OrderLine model** with:
  - `catalog_product_id` (Food Bundles SKU)
  - `quantity_ordered`
  - `unit_price` and money columns
  - `ingredient_id` for local ingredient mapping

### Mobile App Implementation
- **Requisition Draft Store** (`requisition-draft.ts`)
  - Zustand store for managing draft state
  - `init()`, `setQty()`, `add()`, `remove()`, `clear()` methods
  - Per-kitchen-per-date draft keys
  
- **Requisition Screen** (`(tabs)/requisition.tsx`)
  - Displays suggested requisition from backend
  - +/− steppers for adjusting quantities in pack sizes
  - Shows line totals and grand total
  - Add item functionality
  - WhatsApp sharing for supplier communication

- **Stock Math Calculations** (`domain/calculations/`)
  - `requisition.ts` - line totals, pack size rounding, steppers
  - `stock-day.ts` - stock left calculations
  - `expected-use.ts` - days of cover, low stock detection
  - **All have test coverage** ✅

### Calculation Functions

**`ceilToPack(qty, pack)`**
- Rounds quantity up to whole pack sizes
- Example: 3.2kg with 1kg packs → 4kg

**`stepQty(qty, pack, direction)`**
- Increases/decreases by pack size
- Returns 0 when below 1 pack (removes line)
- Example: 5kg ± 1kg pack = 6kg or 4kg

**`lineTotal(line)`**
- Calculates: `qty × pricePerUnit`
- Returns null if no price

**`requisitionTotal(lines, currency)`**
- Sums all lines in kitchen currency
- Counts items without prices
- Returns: `{ items, total }`

## 🔍 Areas to Verify

### 1. Draft Persistence
**Current:** Draft stored in Zustand (in-memory)
**Issue:** Lost on app restart
**Fix Needed:** Persist draft to AsyncStorage
```typescript
// Add to requisition-draft.ts
import { persist } from 'zustand/middleware';

export const useRequisitionDraft = create<DraftState>()(
  persist(
    (set) => ({...}),
    { name: 'requisition-draft' }
  )
);
```

### 2. Backend Draft Save
**Current:** Draft edits only in mobile state
**Missing:** Save draft to backend before submit
**Expected Flow:**
1. User edits suggested requisition
2. Auto-save draft to backend (`POST /orders` with DRAFT status)
3. User clicks "Order" → submit draft (`POST /orders/{id}/submit`)

### 3. Stock Math Edge Cases

**Test Cases to Verify:**
- ✅ Positive quantities with prices
- ✅ Zero quantities (line removal)
- ✅ Pack size rounding
- ⚠️ Negative stock (over-ordered)
- ⚠️ Mixed currencies (some lines in USD, kitchen in RWF)
- ⚠️ Missing prices (FB catalog item not priced yet)

### 4. Food Bundles Integration

**Current State:**
- Backend references `external_order_id` (FB order number)
- Submit endpoint exists but integration unknown
- Catalog product IDs used but catalog browsing missing

**Needs Verification:**
- Does `POST /orders/{id}/submit` actually call FB API?
- Or is it manual fulfillment workflow?
- Check backend `order_service.py` submit implementation

## 🛠️ Recommended Fixes

### Priority 1: Draft Persistence (5 min)
Add Zustand persist middleware to save drafts across app restarts.

### Priority 2: Auto-Save Draft (15 min)
Call backend `POST /orders` on draft changes (debounced).

### Priority 3: Keyboard Dismiss (N/A)
**Not needed** - requisition uses steppers, not text inputs.

### Priority 4: Stock Math Tests (Already Done ✅)
Tests exist and calculations are well-tested.

## 📊 Test Coverage

**Existing Tests:**
- `__tests__/domain/requisition.test.ts` ✅
  - Line totals
  - Pack size rounding
  - Requisition totals
  - WhatsApp message formatting
  
- `__tests__/domain/stock-day.test.ts` ✅
  - Stock left calculations
  - Opening/received/sold quantities
  
- `__tests__/domain/expected-use.test.ts` ✅
  - Days of cover calculations
  - Low stock detection

**Missing Tests:**
- Draft store state management
- Currency conversion edge cases
- Negative stock scenarios

## 🎯 Next Steps

1. **Add draft persistence** (Zustand middleware)
2. **Verify backend submit flow** (check if FB API is called)
3. **Add auto-save** (debounced backend draft save)
4. **Test with real data** (create test kitchen, add ingredients, generate requisition)

## 📝 Backend Code to Review

```python
# backend/app/modules/orders/service.py
async def submit_order(self, kitchen: Kitchen, order_id: uuid.UUID):
    """
    Should call Food Bundles API to place order
    Returns order number and updated status
    """
```

## ✅ Verdict

**SLICE C Status:** 85% Complete

**Working:**
- ✅ Requisition screen UI
- ✅ Draft editing (steppers, add/remove)
- ✅ Stock math calculations
- ✅ WhatsApp sharing
- ✅ Test coverage for calculations

**Missing:**
- ⚠️ Draft persistence across app restarts (5 min fix)
- ⚠️ Backend draft auto-save (15 min)
- ❓ Food Bundles API integration status (needs investigation)

**Recommendation:** Add persistence and auto-save, then mark as DONE-VERIFIED.
