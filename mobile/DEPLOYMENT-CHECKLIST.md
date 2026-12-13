# Food Bundles Chef App - Production Deployment Checklist

**Version:** 1.0.0  
**Date:** December 12, 2026  
**Status:** Ready for Production

---

## ✅ Pre-Deployment Verification

### Backend Health
- [x] Database migrations applied (including k7f8d2e3b9a1)
- [x] API server running and responsive on port 8001
- [x] Health endpoints returning 200 OK
- [x] Feature flags persisting correctly
- [ ] Nginx proxy configured (if needed for port 8001 → 443)
- [ ] SSL certificates valid
- [ ] Environment variables set correctly
- [ ] Log monitoring active

### Mobile Build
- [x] TypeScript compilation clean
- [x] No runtime errors in modified files
- [x] Translation keys complete (en/fr/rw)
- [ ] ESLint passes (run if required)
- [ ] Build succeeds for both iOS and Android
- [ ] Version number bumped in app.json/app.config.js
- [ ] Build signed with production certificates

### Feature Verification
- [x] Feature toggles persist across app restarts
- [x] Onboarding flow shows features screen
- [x] Tab bar updates based on feature flags
- [x] Time-sensitive tabs are display-only
- [x] Settings accessible from home header
- [x] Passcode set/change/remove works
- [x] Recipe quantity warnings display correctly
- [x] Requisition drafts survive app restarts

---

## 📱 Testing Checklist

### Critical User Flows

**Onboarding (New Chef)**
- [ ] Install app → Language selection
- [ ] Phone verification → OTP received and validated
- [ ] Kitchen creation → Features selection shown
- [ ] Enable/disable features → Persists correctly
- [ ] Bottom tabs reflect selected features

**Feature Flag Management**
- [ ] Navigate to Settings → Features
- [ ] Toggle Stock feature OFF → Stock tab disappears
- [ ] Toggle Requisition feature OFF → Requisition tab disappears
- [ ] Close app completely
- [ ] Reopen app → Features still OFF
- [ ] Toggle features back ON → Tabs reappear

**Dashboard (Home Screen)**
- [ ] Time-sensitive tabs show correct translations
- [ ] Tabs do not navigate when tapped
- [ ] Active tab highlighted with green background
- [ ] Settings icon (gear) in header
- [ ] Tapping settings icon navigates to Settings

**Requisition Drafts**
- [ ] Navigate to Requisition screen
- [ ] Server suggestion loads
- [ ] Add custom item to draft
- [ ] Edit quantity on existing item
- [ ] Close app completely
- [ ] Reopen app → Draft still present with edits
- [ ] Submit requisition → Draft cleared

**Passcode Management**
- [ ] Navigate to Profile → Set Passcode
- [ ] Enter 4-digit code → Confirm code
- [ ] Passcode saved successfully
- [ ] Change passcode → Old code required
- [ ] Remove passcode → Confirmation shown
- [ ] App restart → Passcode requirement works

**Recipe Quantity Validation**
- [ ] Navigate to Menu → Recipe → Add Ingredient
- [ ] Enter very high quantity (e.g., 3000g)
- [ ] Warning banner appears (orange/red)
- [ ] Can still submit despite warning
- [ ] Enter very low quantity (e.g., 0.5g)
- [ ] Warning suggests unit conversion
- [ ] Enter reasonable quantity → No warning

### Edge Cases

**Offline Behavior**
- [ ] Enable airplane mode
- [ ] Feature flags still load from cache
- [ ] Draft requisitions accessible
- [ ] Appropriate offline indicators shown
- [ ] Re-enable network → Data syncs

**Kitchen Switching**
- [ ] Switch to different kitchen
- [ ] Feature flags load for new kitchen
- [ ] Requisition draft scoped to correct kitchen
- [ ] No data leakage between kitchens

**Multi-Language Support**
- [ ] Switch language to French
- [ ] All UI text translated correctly
- [ ] Switch to Kinyarwanda
- [ ] No translation keys visible (e.g., "home.tabReceive")

---

## 🚀 Deployment Steps

### 1. Backend Deployment
```bash
# On production server (server-chef.food.rw)
cd /path/to/food-bundles-chef-app/backend
git pull origin main  # or appropriate branch
docker-compose down
docker-compose up -d --build
docker-compose logs -f  # Monitor for errors
```

**Verify:**
```bash
curl http://localhost:8001/health
# Expected: {"status":"ok","app":"Food Bundles Chef API"}

curl http://localhost:8001/health/ready
# Expected: {"status":"ready"}
```

### 2. Mobile App Build & Upload

**iOS (via EAS Build)**
```bash
cd mobile
eas build --platform ios --profile production
# Wait for build to complete
eas submit --platform ios --latest
```

**Android (via EAS Build)**
```bash
cd mobile
eas build --platform android --profile production
# Wait for build to complete
eas submit --platform android --latest
```

**Manual Testing Before Release**
- [ ] Download build to test device
- [ ] Run through testing checklist above
- [ ] Check crash reporting dashboard
- [ ] Verify analytics events firing

### 3. Staged Rollout (Recommended)
- [ ] Release to 10% of users initially
- [ ] Monitor for 24 hours
- [ ] Check error rates, crash reports, user feedback
- [ ] Increase to 50% if stable
- [ ] Monitor for another 24 hours
- [ ] Release to 100% if no issues

---

## 🔧 Post-Deployment Monitoring

### Metrics to Watch (First 48 Hours)

**Backend**
- [ ] API response times (p50, p95, p99)
- [ ] Database connection pool usage
- [ ] Error rate on feature flag endpoints
- [ ] Database query performance on JSONB features column

**Mobile**
- [ ] App crash rate (target: <1%)
- [ ] Feature flag load success rate
- [ ] Onboarding completion rate
- [ ] Requisition submission success rate
- [ ] Passcode flow completion rate

**User Feedback Channels**
- [ ] In-app support messages
- [ ] App store reviews
- [ ] Direct chef feedback
- [ ] Support ticket volume

---

## 🚨 Rollback Plan

### If Critical Issues Arise

**Backend Rollback**
```bash
# On production server
cd /path/to/food-bundles-chef-app/backend
git checkout <previous-commit-hash>
docker-compose down
docker-compose up -d --build

# If database migration needs rollback
docker-compose exec backend alembic downgrade -1
```

**Mobile Rollback**
- Phased rollout on App Store/Play Store allows reducing percentage
- Cannot force users to downgrade
- Consider kill switch for new features via remote config

**Feature Flag Emergency Disable**
- Database update to set all features to default safe state:
```sql
UPDATE kitchens 
SET features = '{"stock": true, "requisition": true}'::jsonb
WHERE features IS NOT NULL;
```

---

## 📋 Known Limitations

### Out of Scope (Future Releases)

**Photo Uploads (Slice D)**
- Backend S3/storage service not implemented
- Photo picker UI exists but no upload endpoint
- Blocking: Backend file storage service needed

**Food Bundles Catalog (Slice E)**
- Public catalog API contract not available
- Currently using mocked data
- Blocking: FB public API specification

**Pre-existing Issues (Not Addressed)**
- Worker SQLAlchemy import error (pre-existing, non-blocking)
- Backend running on port 8001 instead of 8000 (may need nginx config)

---

## 📞 Emergency Contacts

**If Issues Arise:**
1. Check server logs: `docker-compose logs -f backend worker`
2. Check database: `docker-compose exec db psql -U chef -d food_bundles_chef`
3. Monitor Sentry/error tracking dashboard
4. Contact on-call engineer

**Key Files for Troubleshooting:**
- Backend: `backend/app/main.py`, `backend/app/modules/kitchens/service.py`
- Mobile: `mobile/src/features/kitchens/useFeatureFlags.ts`
- Database: `backend/migrations/versions/k7f8d2e3b9a1_add_features_column.py`

---

## ✅ Sign-Off

**Technical Lead:** _________________ Date: _______

**QA Lead:** _________________ Date: _______

**Product Owner:** _________________ Date: _______

**DevOps Lead:** _________________ Date: _______

---

**Last Updated:** December 12, 2026  
**Deployment Version:** 1.0.0  
**Git Commit:** (to be filled at deployment)
