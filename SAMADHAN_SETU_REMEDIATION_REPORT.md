# Samadhan Setu — Pre-Deployment Security & Reliability Remediation Report

**Date:** 2026-12-27  
**Branch:** `fix/pre-deployment-security-reliability` (branched from `main` at `47c27b207861eedfa4991ccf1ef8176df2abcec6`)  
**Status:** Local remediation & verification complete on audit branch (**not pushed, merged, or deployed**).

---

## 1. Remediated Findings

### `FIND-01` — Atomic Complaint ID Generation
- **Original Problem & Root Cause:** `createConfirmedGrievance` in `src/lib/grievance-service.ts` computed `MAX(grievance_id) + 1` in JS, creating a race condition under concurrent submissions.
- **Files Changed:** `supabase/migrations/20261227_atomic_sequences.sql`, `src/lib/grievance-service.ts`.
- **Technical Solution:** Added PostgreSQL sequence `grievance_id_seq` synced to `GREATEST(MAX(numeric_id), 800)` and updated `createConfirmedGrievance` to allocate `GRV-${String(nextval).padStart(5, "0")}` atomically.
- **Tests Executed & Result:** `node scripts/test-security-reliability.mjs` — **PASS** (`10` concurrent `nextval('grievance_id_seq')` calls produced 10 unique sequential IDs).
- **Remaining Risks:** None for ID collisions; if a transaction aborts after `nextval`, a harmless numeric gap may occur (standard sequence behavior).

### `FIND-02` — Atomic Email OTP Consumption
- **Original Problem & Root Cause:** `validateAndConsumeEmailOtp` in `src/lib/otp-service.ts` used separate `SELECT ... WHERE consumed_at IS NULL` and `UPDATE` queries.
- **Files Changed:** `src/lib/otp-service.ts`.
- **Technical Solution:** Replaced with a single atomic `UPDATE signup_otps SET consumed_at = ? WHERE otp_id = (SELECT otp_id ... WHERE consumed_at IS NULL LIMIT 1) AND consumed_at IS NULL RETURNING otp_id, verified_at`.
- **Tests Executed & Result:** `node scripts/test-security-reliability.mjs` — **PASS** (`5` concurrent claims on one disposable OTP token resulted in **exactly 1** success).
- **Remaining Risks:** None.

### `FIND-03` — Password Change and MFA Session Consistency
- **Original Problem & Root Cause:** `POST /api/profile/password` re-signed `samadhan_session` without preserving `mfaVerified: true`.
- **Files Changed:** `src/lib/types.ts`, `src/lib/auth.ts`, `src/app/api/profile/password/route.ts`.
- **Technical Solution:** Added `mfaVerified?: boolean` to `SessionContext`, populated it in `normalizeParsedSession` only when `parsed.mfaVerified === true`, and preserved it on password-change re-signing without ever marking unverified sessions as MFA-verified.
- **Tests Executed & Result:** `node scripts/test-security-reliability.mjs` (`FIND-03` unit assertion) — **PASS**.
- **Remaining Risks:** Multi-instance live password-change + MFA test requires an active privileged account login.

### `FIND-04` — Atomic MFA Recovery-Code Consumption
- **Original Problem & Root Cause:** `consumeUserRecoveryCode` in `src/lib/mfa-service.ts` read and updated `recovery_hashes_json` without a transaction row lock.
- **Files Changed:** `src/lib/mfa-service.ts`.
- **Technical Solution:** Wrapped `SELECT ... LIMIT 1 FOR UPDATE` and `UPDATE` inside `db.transaction(...)`.
- **Tests Executed & Result:** `node scripts/test-security-reliability.mjs` — **PASS** (`5` concurrent recovery-code claims resulted in **exactly 1** success).
- **Remaining Risks:** None.

### `FIND-07` — SLA Timezone (IST) & Pause/Resume Audit
- **Original Problem & Root Cause:** `computeSlaDueDate` in `src/lib/grievance-service.ts` formatted due dates in UTC (`.toISOString().slice(0, 10)`).
- **Files Changed:** `src/lib/grievance-service.ts`, `scripts/test-security-reliability.mjs`.
- **Technical Solution:** Updated `computeSlaDueDate` to use `Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" })`. Audited schema/docs and confirmed no SLA pause/resume columns or business policy exist; no synthetic pause policy was invented.
- **Tests Executed & Result:** `node scripts/test-security-reliability.mjs` (`2026-12-27T19:00:00.000Z` + 3d → `2026-12-31` IST) — **PASS**.
- **Remaining Risks:** SQL `overdueOnly` compares `NOW()` against `submission_date::timestamptz + sla_days`, which does not subtract `"Needs Info"` / `"Returned for Correction"` dwell time unless a pause policy is formally defined.

### `FIND-08` — CI Pipeline Improvements
- **Original Problem & Root Cause:** `.github/workflows/ci.yml` lacked secret tracking checks, security/reliability unit tests, and dependency audit checks.
- **Files Changed:** `.github/workflows/ci.yml`, `scripts/test-security-reliability.mjs`.
- **Technical Solution:** Added `.env*` tracked-file guard, `node scripts/test-security-reliability.mjs --unit-only`, and `npm audit --omit=dev --audit-level=critical`.
- **Remaining Risks:** Standalone `eslint` is not installed in `package.json` (`next lint` prompts interactively), so lint remains covered by `next build` validation until ESLint CLI is explicitly added.

---

## 2. `FIND-06` — Safe Test Plan for Unverified Admin/Officer Checks
1. Provision dedicated synthetic test accounts (`USR-TEST-ADMIN`, `USR-TEST-OFF-D001`, `USR-TEST-OFF-D002`, `USR-TEST-CAT-INFRA`) in an isolated staging database with known test passwords and enrolled TOTP secrets.
2. Re-run `security-suite.mjs` against staging to verify the 8 previously `401`-blocked Admin/Officer checks (login, `/api/grievances` list, D001→D002 IDOR, `/api/meta` roster, SQLi search, `/api/staff/map`) plus `POST /api/profile/password` with `ENFORCE_PRIVILEGED_MFA=true`.

---

## 3. Summary of Executed Checks
- `node scripts/test-security-reliability.mjs`: **5/5 PASS** (IST SLA, `mfaVerified` claims, 10-way concurrent `grievance_id_seq`, 5-way concurrent OTP, 5-way concurrent MFA recovery).
- `node scripts/test-cache-and-perf.mjs`: **PASS**.
- `npx tsc --noEmit`: **PASS** (`0` errors).
- `npm run build`: **PASS** (`67/67` static pages).
- **Plugins & Tools:** Ponytail (`ponytail`, `ponytail-review`) applied for minimal-diff fixes; CodeRabbit CLI unavailable (`coderabbit` not installed, MCP awaiting sign-in).
