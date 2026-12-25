# Samadhan Setu — Performance & Security Optimization Report

**Date:** 2026-12-25  
**Build Status:** `npx tsc --noEmit` + `npm run build` (`Next.js 15.5.31`, `64/64` static pages) exited `0`.  
**Security Regression:** `26/26` live tests passed, `0` failed.

---

## 1. Dependency Security Patches (Non-Breaking)
- Upgraded `mailparser` to `3.15.12` and `next` to `15.5.31` (without `npm audit fix --force`).
- **Result:** Reduced `npm audit --omit=dev` from **6 advisories (1 moderate, 5 high)** to **2 advisories (1 moderate, 1 high)** — eliminating all 4 `domutils`/`htmlparser2`/`html-to-text`/`mailparser` high advisories. Remaining `postcss <=8.5.22` advisory requires breaking `next@16.5.3`.

## 2. Database Index Additions
- **Files Modified:** `supabase/migrations/20261224_performance_indexes.sql` (and applied idempotently to Supabase PostgreSQL).
- Added 3 targeted indexes:
  1. `idx_grievances_active_coords` on `grievances(is_quarantined, submission_date DESC) WHERE latitude IS NOT NULL AND longitude IS NOT NULL`
  2. `idx_grievances_citizen_sub` on `grievances(citizen_user_id, is_quarantined, submission_date DESC)`
  3. `idx_grievances_dept_sub` on `grievances(department_id, is_quarantined, submission_date DESC)`

## 3. SSRF Hardening
- **File Modified:** `src/app/api/interviewer/speech/route.ts`
- Blocked link-local/metadata hostnames (`169.254.169.254`, `169.254.*`, `0.0.0.0`, `metadata.google.internal`), enforced `redirect: "error"`, and added `AbortSignal.timeout(8_000)` on outbound TTS calls.
