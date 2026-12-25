# Samadhan Setu — Demo Credential Removal & Production Guard Report

**Date:** 2026-12-25  
**Files Audited & Updated:** `src/lib/demo-credentials.ts`, `src/lib/password-utils.ts`, `src/app/api/session/route.ts`

---

## 1. Changes Implemented
- Consolidated `getSeededDemoPassword` into `src/lib/demo-credentials.ts` (removed duplicate definition from `src/lib/password-utils.ts`).
- Added `isDemoCredentialsDisabled()` and `isSeededDemoAccount(userId)` in `src/lib/demo-credentials.ts`:
  - Returns `true` when `DISABLE_DEMO_CREDENTIALS=true` **or** in cloud production (`NODE_ENV === "production" && VERCEL === "1" && ALLOW_DEMO_CREDENTIALS !== "true"`).
- Updated `POST /api/session` to reject any seeded demo account (`USR-ADMIN-01`, `USR-CAT-*`, `USR-OFF-D*`, `USR-STAFF-D*`, `USR-CITIZEN-*`) with HTTP `401` (`"Demo credentials are disabled in production."`) when `isDemoCredentialsDisabled()` is active, while preserving local development/testing.
- `{ userId }` switching without password remains blocked (`403`) in production (`ALLOW_DEMO_USERID_SWITCH !== "true"`).

## 2. Automated Verification (`DISABLE_DEMO_CREDENTIALS=true`)
- `USR-ADMIN-01` (`Admin@Nanded2026`) → **`401`** (**PASS**)
- `USR-OFF-D001` (`Officer@D001!`) → **`401`** (**PASS**)
- `USR-CITIZEN-01` (`Citizen@2026`) → **`401`** (**PASS**)
