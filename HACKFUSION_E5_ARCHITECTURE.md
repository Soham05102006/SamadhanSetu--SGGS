# HackFusion 4.0 — Extension E5 Architecture: Silent Citizens & Poor Connectivity

**Project:** Samadhan Setu (`SamadhanSetu--SGGS`)  
**Branch:** `feature/hf-e1-e5-policy-offline`

## 1. Design Principles
- **Poor connectivity must never lose citizen complaints or evidence.**
- **Citizen silence must never auto-resolve, close, or imply satisfaction/consent.**
- **Database-backed idempotency is the sole authority against duplicate submissions.**

## 2. Server-Side Idempotency (Phase 4)
- **Table:** `submission_idempotency` with `PRIMARY KEY (citizen_user_id, client_submission_id)` and `grievance_id REFERENCES grievances(grievance_id) ON DELETE RESTRICT`.
- **Execution (`createConfirmedGrievance` in `src/lib/grievance-service.ts`):**
  1. Citizen identity is derived strictly from the authenticated `session.userId`.
  2. Fast-path lookup checks `submission_idempotency` before allocating a sequence ID or uploading attachments.
  3. Inside `db.transaction`, `pg_advisory_xact_lock(hashtext(citizenUserId + ':' + clientSubmissionId))` serializes concurrent duplicate requests.
  4. The `grievances` row and `submission_idempotency` row commit in the **exact same transaction**. Failed transactions roll back cleanly.
  5. Retries return `{ ...originalResponse, deduplicated: true }` (HTTP `200`).

## 3. Silent Citizen Workflow & Scheduling (Phase 4)
- **Module:** `src/lib/silent-citizen-service.ts` + `POST /api/grievances/reminders`.
- **Scheduling:** Headless endpoint authorized via `Authorization: Bearer <HEALTH_CHECK_TOKEN|CRON_SECRET>` (or authenticated staff), requiring no open admin browser. Protected by `pg_advisory_xact_lock(810202604)`.
- **Explicit States on `info_requests`:** `AWAITING_RESPONSE`, `REMINDER_SENT`, `FOLLOWUP_SENT`, `NOTIFICATION_FAILED`, `ATTENTION_REQUIRED`, `DECLINED_TO_RESPOND`, `RESPONDED`.
- **Notifications:** Reuses `email_notification_queue` (`INFO_REMINDER`, `INFO_FOLLOWUP`) with per-request idempotency buckets (`${requestId}:reminder:1`, `${requestId}:followup:1`).

## 4. Client Offline Storage & Sync (`src/lib/offline/`)
- **IndexedDB (`samadhan_offline_v1`):** Stores citizen-scoped drafts (`by_citizen` index), `answersJson`, GIS location, evidence `Blob`s, `policyVersionId`, and stable `clientSubmissionId`. Never stores auth tokens or passwords.
- **Sync & Retry:** `connectivity-service.ts` probes `/api/health/live`; `sync-service.ts` uses an in-memory mutex + `navigator.locks` to prevent concurrent syncs, checks `/api/policy/active` for E1 conflicts, and uses bounded exponential backoff with jitter (`retry-service.ts`).
- **Authoritative Confirmation:** Local evidence `Blob`s are retained until the server returns `200`/`201` with a confirmed `grievanceId`.
