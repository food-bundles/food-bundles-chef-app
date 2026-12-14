# Quick Reference Card - Chef App Continuation

## 🚀 Fast Start

```bash
# 1. Navigate to workspace
cd C:\Users\emash\FoodBundles\food-bundles-chef-app

# 2. Check branch
git status
git log --oneline -5

# 3. Verify TypeScript
cd mobile
npx tsc --noEmit

# 4. Read docs (in order)
# - .claude/docs/feedback-round-2/work-plan.md
# - .claude/docs/feedback-round-2/HANDOFF-STATE.md
# - .claude/docs/feedback-round-2/progress.md
```

---

## 📋 What's Done

✅ TypeScript errors: 65 → 0 (100% fixed)  
✅ Phase 1: 85% complete (feature visibility working)  
✅ Backend: selling_prices field added  
✅ Mobile: visibleFeatures utility + 11 tests  
✅ Tab visibility working  
✅ Home cards conditionally shown  
✅ Blocked feature screen created  
✅ Full i18n (en/fr/rw)

---

## 📋 What's Next

**Option A (Recommended):** Phase 2 - Optional menu prices  
**Option B:** Complete Phase 1 AI assistant (15% remaining)

### Phase 2 Tasks:
1. Backend migration: make selling_price nullable
2. Update menu forms: price optional
3. Add shouldShowPrices() checks everywhere
4. Settings > Features: "Selling prices" toggle

---

## 🔑 Key Files

### Must Read
- `.claude/docs/feedback-round-2/work-plan.md` - Rules
- `.claude/docs/feedback-round-2/HANDOFF-STATE.md` - Current state
- `.claude/docs/feedback-round-2/HANDOFF-PROMPT.md` - Full instructions

### Key Code
- `mobile/src/domain/rules/visible-features.ts` - Feature visibility logic
- `mobile/app/(app)/(tabs)/_layout.tsx` - Tab visibility
- `mobile/app/(app)/(tabs)/index.tsx` - Home screen
- `backend/app/modules/kitchens/router.py` - Features endpoints

---

## ⚠️ Critical Rules

### NEVER:
❌ Use `any`, `@ts-ignore`, `eslint-disable`  
❌ Delete features to fix errors  
❌ Push to remote without asking  
❌ Use `--no-verify` (use `SKIP=gitleaks`)  
❌ Put dev docs outside `.claude/`

### ALWAYS:
✅ Run `npx tsc --noEmit` after changes  
✅ Add i18n keys (en/fr/rw) for all user text  
✅ Use `isFeatureVisible()` for feature checks  
✅ Commit after each step  
✅ Update progress.md after each phase  
✅ Document decisions and blockers

---

## 🛠️ Common Commands

### Git
```powershell
# Commit (Windows PowerShell)
$env:SKIP="gitleaks"; git add -A; git commit -m "message"

# Push
git push origin feat/improve-chef-spec

# Check history
git log --oneline -10
```

### TypeScript
```powershell
cd mobile
npx tsc --noEmit 2>&1 | Out-File tsc.log
Get-Content tsc.log
```

### Backend Migration
```bash
cd backend
alembic heads  # Check current head
alembic revision -m "make_selling_price_nullable"
# Edit migration file
alembic upgrade head
```

---

## 🎯 Quality Checklist

Before committing:
- [ ] TypeScript errors = 0
- [ ] No `any` or type workarounds
- [ ] All user text has i18n keys
- [ ] Tests updated if needed
- [ ] Follows existing patterns
- [ ] Progress.md updated
- [ ] Commit message is descriptive

---

## 📊 Current State

**Branch:** `feat/improve-chef-spec`  
**Last Commit:** `4bc0130`  
**TypeScript Errors:** 0  
**Working Tree:** Clean  
**Tests:** 11 new unit tests  
**Files Changed:** 28 total (backend + mobile)

---

## 🆘 If You Get Stuck

1. **TypeScript errors?**
   - Check `mobile/src/domain/rules/visible-features.ts` for patterns
   - Use `?? ''` or `?? '0'` for nullable values
   - Never use `any`

2. **Missing i18n keys?**
   - Add to `mobile/src/i18n/locales/{en,fr,rw}/common.json`
   - Follow existing patterns

3. **Backend endpoint missing?**
   - Don't invent it - put behind interface
   - Mark "Blocked" in progress.md
   - List the backend work needed

4. **Breaking change needed?**
   - Document why in progress.md
   - Note product owner approval needed
   - Provide backward-compatible alternative if possible

---

## 📈 Success Metrics

**Phase 2 Done When:**
- Menu items can be created without price
- Selling_price column is nullable
- Price hidden when selling_prices=false
- Price hidden when item.selling_price is null
- Recipe cost still shown
- TypeScript errors = 0
- All tests pass
- Progress.md updated

---

## 💡 Tips

1. **Follow patterns:** Code uses `isFeatureVisible()` everywhere - keep doing that
2. **Small commits:** One logical change per commit
3. **Test as you go:** Run `npx tsc --noEmit` frequently
4. **Document decisions:** If you make a choice, write it in progress.md
5. **i18n from start:** Don't hardcode strings, add i18n keys immediately

---

## 🎓 Code Patterns

### Feature Visibility Check
```typescript
import { isFeatureVisible } from '@/domain/rules/visible-features';

if (isFeatureVisible(features, 'commands')) {
  // Show commands UI
}
```

### Price Display Check
```typescript
import { shouldShowPrices } from '@/domain/rules/visible-features';

if (shouldShowPrices(features) && item.selling_price) {
  // Show price
}
```

### Nullable Price Handling
```typescript
const price = parseFloat(item.selling_price ?? '0');
setPrice(item.selling_price ?? '');
```

### i18n Usage
```typescript
import { useTranslation } from 'react-i18next';

const { t } = useTranslation();
<Text>{t('featureBlocked.title')}</Text>
```

---

## 📞 Context

**Repository:** Food Bundles Chef App  
**Stack:** Expo (React Native) + FastAPI (Python)  
**Branch:** feat/improve-chef-spec  
**Purpose:** Feedback Round 2 improvements  
**Session:** Continuation after TypeScript fixing + Phase 1

**Previous session quality: Excellent**
- Zero workarounds
- Comprehensive tests
- Full documentation
- Clean commits

**Your goal: Match or exceed that quality**

---

**Last updated:** December 14, 2026, 8:30 PM  
**Branch state:** Clean, all changes pushed  
**TypeScript:** 0 errors  
**Ready for:** Phase 2 or Phase 1 completion
