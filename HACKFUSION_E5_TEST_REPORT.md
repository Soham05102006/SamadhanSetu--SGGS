# HackFusion 4.0 — E5 Test Report

**Branch:** `feature/hf-e1-e5-policy-offline`  
**Date:** 2026-12-30

## 1. Automated Test Results

### `node scripts/test-e5-phase4.mjs` — **PASSED (5/5 assertions)**
- `[PASS]` Repeated submission (`CIT-1`, `SUB-AAA`) returned original `GRV-00901` (`deduplicated: true`).
- `[PASS]` Different citizen with same `clientSubmissionId` (`CIT-2`, `SUB-AAA`) created independent `GRV-00902`.
- `[PASS]` Concurrent duplicate submissions (`5` parallel connections for `CIT-3`, `SUB-CONC`) produced `1` grievance (`GRV-00903`).
- `[PASS]` Simulated DB transaction failure rolled back cleanly (`grievances` + `submission_idempotency`); retry created `GRV-00905`.
- `[PASS]` Silent citizen progression (`25h` reminder, `26h` duplicate prevented, `49h` follow-up, `73h` `ATTENTION_REQUIRED`), `NOTIFICATION_FAILED` handling, and `Needs Info` open-case preservation.

### `node scripts/test-e5-phase5.mjs` — **PASSED (2/2 assertions)**
- `[PASS]` Bounded exponential backoff with jitter (`1500ms..60750ms`, max 5 attempts).
- `[PASS]` Error classification: `401` → `REQUIRES_USER_ACTION`, `409 POLICY_VERSION_CHANGED` → `REQUIRES_USER_ACTION` with `conflictFields`, `503` → `FAILED_RETRYABLE`.

### Live HTTP Checks (`http://localhost:3000`)
- `GET /api/health/live`: `200` (`{"ok":true,"status":"alive"}`)
- `POST /api/grievances/reminders` (unauthenticated): `401 Unauthorized`
- `GET /citizen`: `200`

## 2. Browser E2E Verification (`scripts/test-browser-e2e.mjs` — **PASSED 5/5**)
- **Browser:** `Google Chrome for Testing 156.0.8078.4` (`chrome-headless-shell.exe` via CDP at `http://localhost:3000/citizen?tab=submit` using isolated `--user-data-dir` and CDP Fetch route interception so zero writes hit the remote database).
- `[PASS]` Mobile `375x812` viewport renders `/citizen` cleanly with zero horizontal overflow (`e2e-mobile-citizen.png`).
- `[PASS]` Offline draft + PNG evidence persisted in IndexedDB (`samadhan_offline_v1`) across page reload (`draftCount: 1`, `evidenceCount: 1`, zero auth tokens/passwords stored).
- `[PASS]` Account isolation: Citizen B (`CIT-B`) cannot see Citizen A's (`CIT-A`) drafts; re-logging in as `CIT-A` restores the saved draft.
- `[PASS]` V2→V3 offline policy conflict detected in the Offline & Sync Queue UI (`e2e-mobile-queue.png`) with the same `clientSubmissionId`.
