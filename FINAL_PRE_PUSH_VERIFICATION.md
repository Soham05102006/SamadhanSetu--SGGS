# Samadhan Setu — Final Pre-Push Verification Report

**Date:** 2026-12-27  
**Branch:** `fix/pre-deployment-security-reliability` (branched from `main` at `47c27b207861eedfa4991ccf1ef8176df2abcec6`)  
**Verified Commit:** `8919f63ae31397061b579622cba18bc025548aee`  
**Recommendation:** **CONDITIONAL GO** (safe to push `fix/pre-deployment-security-reliability` for PR/CI review; complete staging-only validation and migration rollout checks before merging/deploying to production)

---

## A. Verification of Reported Results

1. **Complete Git Diff & Changed Files (`47c27b2..8919f63`):**
   - Verified 12 files changed (`+483`, `-29`):
     - `supabase/migrations/20261227_atomic_sequences.sql`
     - `src/lib/grievance-service.ts`
     - `src/lib/otp-service.ts`
     - `src/lib/types.ts`
     - `src/lib/auth.ts`
     - `src/app/api/profile/password/route.ts`
     - `src/lib/mfa-service.ts`
     - `.github/workflows/ci.yml`
     - `scripts/test-security-reliability.mjs`
     - `DEPENDENCY_UPGRADE_RECOMMENDATION.md`
     - `SAMADHAN_SETU_REMEDIATION_REPORT.md`
     - `SAMADHAN_SETU_FINAL_PRE_DEPLOYMENT_AUDIT.md`

2. **Migration Safety (`supabase/migrations/20261227_atomic_sequences.sql`):**
   - Committed in `8919f63`.
   - Uses `CREATE SEQUENCE IF NOT EXISTS grievance_id_seq START WITH 801;` and `SELECT setval('grievance_id_seq', GREATEST(COALESCE((SELECT MAX(NULLIF(regexp_replace(grievance_id, '[^0-9]', '', 'g'), '')::bigint) FROM grievances), 800), 800), true);`.
   - Safe for existing records: idempotent, preserves existing `GRV-XXXXX` IDs, strips non-digits safely via `NULLIF(regexp_replace(...), '')`, and starts above `MAX` (minimum `800` -> next `801`).

3. **Concurrency-Test ID Discrepancy (`836..843` vs 10 Unique IDs):**
   - **Root cause:** `scripts/test-security-reliability.mjs` logged `(${seqNums[0]}..${seqNums[9]})` from the **unsorted** `Promise.all` result array, where index `0` and index `9` reflect promise-creation order rather than PostgreSQL `nextval()` execution order across concurrent pool connections.
   - **Re-verified exact output:** Running 10 concurrent `nextval('grievance_id_seq')` calls after syncing to `MAX` (`835`) produced:
     - `count`: `10`, `unique`: `10`
     - `raw`: `[836, 842, 838, 837, 841, 839, 840, 844, 843, 845]`
     - `sorted`: `[836, 837, 838, 839, 840, 841, 842, 843, 844, 845]`

4. **OTP Expiry, Purpose/Email Matching & Attempt Limits (`src/lib/otp-service.ts`):**
   - `verifyEmailSignupOtp` enforces `channel = 'EMAIL'`, `LOWER(target)` normalization, `consumed_at IS NULL`, `expires_at` (`OTP_TTL_MS`), and `attempts >= MAX_VERIFY_ATTEMPTS` (`429`).
   - `validateAndConsumeEmailOtp` atomically sets `consumed_at` in a single `UPDATE ... WHERE otp_id = (SELECT ... WHERE channel = 'EMAIL' AND target = ? AND verified_token = ? AND consumed_at IS NULL LIMIT 1) AND consumed_at IS NULL RETURNING otp_id, verified_at`, and checks `VERIFIED_TOKEN_TTL_MS` on `verified_at`.

5. **MFA Session Preservation & Recovery-Code One-Time Consumption:**
   - `src/lib/types.ts` adds `mfaVerified?: boolean` to `SessionContext`.
   - `src/lib/auth.ts` (`normalizeParsedSession`) propagates `mfaVerified: true` only when `parsed.mfaVerified === true`.
   - `src/app/api/profile/password/route.ts` preserves `mfaVerified: true` on `samadhan_session` re-signing only when `session.mfaVerified === true`.
   - `src/lib/mfa-service.ts` (`consumeUserRecoveryCode`) uses `SELECT ... LIMIT 1 FOR UPDATE` and removes the matched SHA-256 hash inside `db.transaction(...)`.

6. **Single-Connection Transaction Verification (`src/lib/db.ts`):**
   - Confirmed `db.transaction(fn)` acquires a single `PoolClient` via `await poolForTx.connect()`, executes `BEGIN`, runs all `tx` queries on that `pgClient`, executes `COMMIT` (or `ROLLBACK` on error), and releases `pgClient` in `finally`.

7. **`.env*` CI Guard (`.github/workflows/ci.yml`):**
   - `git ls-files | grep -E '^\.env(\.local|\.production)?$'` rejects `.env`, `.env.local`, and `.env.production` while allowing `.env.example` (verified `git ls-files ".env*"` returns only `.env.example`).

8. **Dependency Audit Documentation (`DEPENDENCY_UPGRADE_RECOMMENDATION.md`):**
   - Explicitly documents `next@15.5.31` -> nested `postcss <=8.5.22` (1 moderate on `next`, 1 high on nested `postcss`; `GHSA-qx2v-qp2m-jg93`, `GHSA-6g55-p6wh-862q`, `GHSA-fxqj-rqcc-2cmp`, `GHSA-r28c-9q8g-f849`) and the `next@16.5.3` migration plan without blind `npm audit fix --force`.

---

## B. Regression Checks Executed

| Check | Result | Notes |
|---|---|---|
| `node scripts/test-security-reliability.mjs --unit-only` | **PASS** (exit `0`) | `FIND-07` IST SLA + `FIND-03` `mfaVerified` claims |
| `node scripts/test-security-reliability.mjs` | **PASS** (exit `0`) | 5/5 passed (10-way `grievance_id_seq`, 5-way OTP, 5-way MFA recovery, `FIND-07`, `FIND-03`) |
| `node scripts/test-cache-and-perf.mjs` | **PASS** (exit `0`) | Cache key isolation & operational invalidation |
| `node scripts/test-keyboard.mjs` | **PASS** (exit `0`) | Enter, repeat, busy, multiline, Hindi/Marathi IME |
| `npx.cmd tsc --noEmit` | **PASS** (exit `0`) | 0 TypeScript errors |
| `npm.cmd run build` | **PASS** (exit `0`) | Next.js 15.5.31 production build, 67/67 static pages |

---

## C. Git Safety Verification

- **Current branch:** `fix/pre-deployment-security-reliability`
- **Base commit:** `47c27b2` (`fix(mobile): scroll detail header container into view below sticky navbar`)
- **Latest commit:** `8919f63` (`fix(security,reliability): atomic IDs, OTP & MFA recovery, IST SLA, CI guards`)
- **Tracked `.env*` files:** `.env.example` only (no `.env`, `.env.local`, or `.env.production` tracked).
- **Working tree:** Clean prior to creating `FINAL_PRE_PUSH_VERIFICATION.md` (no unintended modifications, no resets/pushes performed).

---

## D. Remaining Release Blockers & Scope Boundaries

- **Fixed & Verified:**
  - `FIND-01` (atomic `grievance_id_seq`), `FIND-02` (atomic email OTP consumption), `FIND-03` (`mfaVerified` claim preservation logic), `FIND-04` (transactional `FOR UPDATE` recovery-code consumption), `FIND-07` (IST `Asia/Kolkata` SLA date formatting), `FIND-08` (CI guards & unit checks).
- **Fixed / Documented, Not Live-E2E Verified:**
  - `FIND-03` end-to-end HTTP `POST /api/profile/password` with live privileged MFA session cookies (unit-verified; requires staging privileged accounts).
  - `FIND-05` (`next@15.5.31` / nested `postcss` advisories): documented in `DEPENDENCY_UPGRADE_RECOMMENDATION.md`; upgrade to `next@16.5.3` deferred to a dedicated upgrade branch.
- **Not Executed (Requires Isolated Staging / Running Server):**
  - `FIND-06` 8 Admin/Officer `security-suite.mjs` checks and multi-step E2E/interviewer/workflow scripts (`test-interviewer-safeguards.mjs`, `test-comprehensive-workflow.mjs`, `test-email-onboarding-map.mjs`, `verify-e2e.mjs`, `verify-admin-command-center.mjs`, `verify-scale.mjs`, `load-test.mjs`), avoided against the shared Supabase DB to prevent mutating production data.
  - CodeRabbit automated review (`coderabbit` CLI not installed; MCP awaiting sign-in).
- **Outstanding Risks:**
  - SQL `overdueOnly` filter does not subtract `"Needs Info"` / `"Returned for Correction"` dwell time (no pause/resume policy exists in schema/docs).
  - Standalone `eslint` is not configured in `package.json` (`next lint` prompts interactively).
