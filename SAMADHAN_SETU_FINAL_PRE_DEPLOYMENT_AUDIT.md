# Samadhan Setu — Final Pre-Deployment Security, Reliability, Performance & Production Readiness Audit

**Audit Date:** 2026-12-27  
**Auditor Mode:** Read-only codebase inspection + safe non-destructive automated verification  
**Release Decision:** **CONDITIONAL GO (Approved for Staging Only / NO-GO for Unrestricted Public Production)** until `FIND-01`–`FIND-06` and `FIND-10` are resolved and verified.

---

## 1. Release and Commit Identification (Phase 0)
- **Current Branch:** `main`
- **Local HEAD Commit:** `47c27b2` (`fix(mobile): scroll detail header container into view below sticky navbar`)
- **Remote `origin/main` Commit:** `47c27b207861eedfa4991ccf1ef8176df2abcec6` (in sync; latest pushed code checked out)
- **Working Tree Status:** Clean prior to creating this audit report (no uncommitted code changes).
- **CI Workflow Present:** `.github/workflows/ci.yml` (`npx tsc --noEmit`, `node scripts/test-cache-and-perf.mjs`, `npm run build`).

---

## 2. Executive Summary
Samadhan Setu has strong foundational protections (signed HMAC-SHA256 cookies, server-side `user_sessions` validation with shared Redis/PostgreSQL revocation, distributed rate limiting, `publicTrack=1` PII redaction, magic-byte file upload validation, CSRF `Origin` checks, and `pg.Pool` parameterized SQL).  
However, our read-only audit **confirmed 4 HIGH reliability/auth bugs** (non-atomic `GRV-XXXXX` ID generation, non-atomic OTP consumption, non-atomic MFA recovery-code consumption, and `mfaVerified` omission on password change), **2 HIGH dependency/config blockers** (`postcss <=8.5.22` in `next@15.5.31`, and admin/officer test logins returning `401` with seeded passwords), and **unverified staging/backup/browser gates**.

---

## 3. Confirmed Security & Reliability Vulnerabilities

### `FIND-01` — Non-Atomic Complaint ID Generation (Race Condition)
- **Severity:** **HIGH**
- **Affected Files:** `src/lib/grievance-service.ts:951-956` (`createConfirmedGrievance`)
- **Evidence:** Computes `lastNum = maxRow ? Number(maxRow.grievance_id.replace("GRV-", "")) || 800 : 800` and `GRV-${String(lastNum + 1).padStart(5, "0")}` outside a PostgreSQL `SEQUENCE` or atomic allocator.
- **Reproduction:** Two citizens submit complaints simultaneously; both read the same `MAX(grievance_id)` and attempt to insert the same primary key.
- **Impact:** Primary-key collision (`23505`) causes failed submissions under concurrent load.
- **Recommended Fix:** Use a PostgreSQL `SEQUENCE` (`nextval('grievance_id_seq')`) or `INSERT ... ON CONFLICT` retry loop inside a transaction.
- **Verification Test:** 20-way parallel `POST /api/grievances` burst verifying 20 unique `GRV-XXXXX` IDs and 0 duplicate errors.

### `FIND-02` — Non-Atomic Email OTP Consumption (Replay Race)
- **Severity:** **HIGH**
- **Affected Files:** `src/lib/otp-service.ts:220-248` (`validateAndConsumeEmailOtp`)
- **Evidence:** Executes `SELECT otp_id, verified_at FROM signup_otps WHERE ... AND consumed_at IS NULL LIMIT 1`, checks TTL in JS, then runs `UPDATE signup_otps SET consumed_at = ? WHERE otp_id = ?`.
- **Reproduction:** Two parallel `/api/auth/signup` requests with the same `emailVerificationToken` can both pass the `SELECT` before either `UPDATE` marks `consumed_at`.
- **Impact:** Allows race-condition reuse of a single OTP verification token.
- **Recommended Fix:** Replace with single atomic `UPDATE signup_otps SET consumed_at = ? WHERE channel = 'EMAIL' AND target = ? AND verified_token = ? AND consumed_at IS NULL RETURNING otp_id, verified_at`.
- **Verification Test:** 10 concurrent signup requests with the same OTP token; assert exactly 1 succeeds and 9 fail.

### `FIND-03` — Password Change Omits `mfaVerified` Flag on Refreshed Cookie
- **Severity:** **HIGH**
- **Affected Files:** `src/app/api/profile/password/route.ts:29-37`
- **Evidence:** `POST /api/profile/password` re-signs `samadhan_session` with `{ userId, sessionId, role, mustChangePassword: false }` without preserving `mfaVerified: true`.
- **Reproduction:** When `ENFORCE_PRIVILEGED_MFA=true`, an authenticated privileged user changes their password; subsequent requests fail `normalizeParsedSession` (`parsed.mfaVerified !== true`) in `src/lib/auth.ts:285`.
- **Impact:** Immediately locks out the user's own session after password change in MFA-enforced production.
- **Recommended Fix:** Preserve `mfaVerified: isPrivilegedMfaEnforced() && isPrivilegedRole(refreshedSession.role) ? true : undefined` when re-signing after an already MFA-verified session.
- **Verification Test:** Login with MFA (`ENFORCE_PRIVILEGED_MFA=true`) → `POST /api/profile/password` → `GET /api/admin/users` returns `200`.

### `FIND-04` — Non-Atomic MFA Recovery-Code Consumption
- **Severity:** **HIGH**
- **Affected Files:** `src/lib/mfa-service.ts:255-272` (`consumeUserRecoveryCode`)
- **Evidence:** Reads `recovery_hashes_json`, splices the matched hash in JS, and updates `user_mfa` without a transaction row lock (`FOR UPDATE`).
- **Reproduction:** Two concurrent `POST /api/auth/mfa/recover` calls with the same recovery code can both read the un-spliced array and succeed.
- **Impact:** One-time recovery code could be consumed twice under concurrent replay.
- **Recommended Fix:** Wrap `SELECT ... FOR UPDATE` + `UPDATE` inside `db.transaction(...)`.
- **Verification Test:** Parallel `POST /api/auth/mfa/recover` with identical recovery code; assert only 1 succeeds.

### `FIND-05` — Remaining Production Dependency Advisories (`postcss <=8.5.22`)
- **Severity:** **HIGH**
- **Affected Files:** `package.json`, `package-lock.json` (`next@15.5.31`)
- **Evidence:** `npm audit --omit=dev` reports **2 vulnerabilities (1 moderate, 1 high)**: `postcss <=8.5.22` (`GHSA-qx2v-qp2m-jg93`, `GHSA-6g55-p6wh-862q`, `GHSA-fxqj-rqcc-2cmp`, `GHSA-r28c-9q8g-f849`) via `next`.
- **Impact:** Requires a breaking major upgrade to `next@16.5.3` (no non-breaking Next 15 patch exists).
- **Recommended Fix:** Schedule a dedicated `next@16.5.3` upgrade branch with full build and E2E regression testing.

### `FIND-06` — Seeded Admin/Officer Test Credentials Invalidated / Env Flags Unset Locally
- **Severity:** **HIGH (Verification Gap)**
- **Affected Files:** `.env.local`, `src/lib/demo-credentials.ts`
- **Evidence:** During Phase 8 live testing on `http://localhost:3000`, `USR-ADMIN-01`, `USR-OFF-D001`, and `USR-CAT-INFRA` returned `401` (`Citizen 1` returned `200`), causing 8/26 checks in `security-suite.mjs` that depend on Admin/Officer cookies to fail. Also `ENFORCE_PRIVILEGED_MFA` and `DISABLE_DEMO_CREDENTIALS` are `False` in local `.env.local`.
- **Recommended Fix:** Confirm production `ENFORCE_PRIVILEGED_MFA=true` and `DISABLE_DEMO_CREDENTIALS=true` in deployment variables, and use dedicated synthetic test accounts for automated CI/staging verification.

---

## 4. SLA, AI Classification, Code Quality & Governance Findings (Phases 1–4)

### `FIND-07` — SLA Due Date Uses UTC Boundary & Lacks Pause/Resume Tracking
- **Severity:** **MEDIUM**
- **Affected Files:** `src/lib/grievance-service.ts:51-56, 365`
- **Evidence:** `computeSlaDueDate` adds `slaDays * 86400000` using `.toISOString().slice(0, 10)` (UTC), and `overdueOnly` computes `(NOW() - submission_date) / 86400.0 > sla_days` without subtracting time spent in `"Needs Info"` / `"Returned for Correction"` or adjusting for reopened complaints.
- **Recommended Fix:** Standardize IST (`Asia/Kolkata`) date boundaries and document or implement SLA pause/resume policy if required by district governance rules.

### `FIND-08` — CI Pipeline Gaps
- **Severity:** **MEDIUM**
- **Affected Files:** `.github/workflows/ci.yml`
- **Evidence:** CI runs `tsc --noEmit`, `test-cache-and-perf.mjs`, and `next build`, but does not run ESLint (non-interactive config missing), `npm audit`, secret scanning, migration validation, or API authorization tests.

### `FIND-09` — Monolithic Component & Service Files
- **Severity:** **LOW**
- **Affected Files:** `StaffWorkbench.tsx` (`160.3 KB`), `grievance-service.ts` (`127.2 KB`), `FieldStaffPortal.tsx` (`100 KB`), `DepartmentDetailView.tsx` (`97 KB`), `db.ts` (`92.2 KB`).
- **Recommended Fix:** Incrementally extract sub-panels/services during future feature sprints (no rewrite needed now).

### Phase 3 Governance Architecture Evaluation (No Code Modified)
- **Impact Lab Simulator:** Feasible as a read-only analytical simulation endpoint using aggregate parameters (`department_id`, `sla_days`, incoming rate) in memory/separate simulation schema without writing to `grievances`.
- **Cross-Department Root-Cause Intelligence:** Partially supported via `incident_id` clustering and `map-service.ts` taluka/category aggregations; should explicitly label correlations as heuristic signals rather than proven causes.
- **Verified Grievance Closure:** Currently supported via citizen feedback/dispute/reopen workflows (`InteractiveComplaintTimeline.tsx`) and resolution evidence; ensure UI and reports clearly distinguish `"Officer Resolved"` from `"Citizen Confirmed"`.

---

## 5. Automated Checks & Untested Areas (Phases 5–8)

### Executed Checks on Commit `47c27b2`
| Check | Command | Exit Code | Actual Result |
|---|---|---:|---|
| TypeScript Check | `npx tsc --noEmit` | `0` | **PASS** (`0` errors) |
| Cache & Perf Unit Check | `node scripts/test-cache-and-perf.mjs` | `0` | **PASS** (`Cache key isolation and operational invalidation checks`) |
| Production Build | `npm run build` | `0` | **PASS** (`67/67` static pages) |
| Dependency Audit | `npm audit --omit=dev` | `1` | **2 advisories** (`postcss <=8.5.22` — 1 moderate, 1 high) |
| Photo Upload & Delete E2E | `node .../upload-e2e-test.mjs` | `0` | **PASS** (`POST 201`, `DELETE 200`) |
| Security Regression Suite | `node .../security-suite.mjs` | `0` | **18/26 PASS, 8 FAIL** (Admin/Dept/Cat Officer logins `401` with old seeded passwords; all unauth, Citizen IDOR, `publicTrack=1` PII redaction, spoofed upload, CSRF, headers, `/api/health/*` checks **PASS**) |

### Unverified / Unavailable Areas (Honest Disclosure)
- **CodeRabbit Review:** Unavailable (`coderabbit` CLI not installed; `coderabbit_coderabbit` MCP waiting on sign-in).
- **Live Chrome Browser / Mobile Viewport Tests (`375×812`, `390×844`, `430×932`):** **NOT TESTED** (`BLOCKED_BROWSER_CONNECTION` — `DevToolsActivePort` missing in Chrome).
- **Staging Backup & Restore (`pg_restore`) and 15–30 Min Staging Soak Test:** **NOT EXECUTED** in this read-only local audit.

---

## 6. Release Decision & Prioritized Remediation Plan
**Decision:** **CONDITIONAL GO (Staging Only) / NO-GO for Unrestricted Public Production**

**Priority Order (Awaiting User Approval Before Editing Code):**
1. **P0/P1:** Fix `FIND-01` (atomic `GRV-XXXXX` sequence), `FIND-02` (atomic OTP consumption), `FIND-03` (`mfaVerified` on password change), and `FIND-04` (transactional `FOR UPDATE` recovery-code consumption).
2. **P1:** Verify production env flags (`ENFORCE_PRIVILEGED_MFA=true`, `DISABLE_DEMO_CREDENTIALS=true`), run live browser mobile checks once Chrome remote debugging is enabled, and execute `pg_restore` + 15–30 min staging soak test.
3. **P2:** Add non-interactive ESLint + `npm audit` to `.github/workflows/ci.yml`, refine IST SLA rules (`FIND-07`), and schedule `next@16.5.3` upgrade (`FIND-05`).
