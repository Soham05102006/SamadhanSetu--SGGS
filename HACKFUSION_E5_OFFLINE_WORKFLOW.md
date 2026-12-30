# HackFusion 4.0 — E5 Offline & Silent Citizen Workflow

## 1. Citizen Offline Submission Flow
1. **Draft Auto-Save:** Authenticated edits on `/citizen` debounce-save (600ms) to IndexedDB (`samadhan_offline_v1`) under `DRAFT_<citizenUserId>` with a stable `SUB-<uuid>` `clientSubmissionId`.
2. **Quota Protection:** If `QuotaExceededError` occurs while caching large attachments, text/location/answers are preserved and a storage warning is shown.
3. **Refresh / Reopen Recovery:** On reload or browser reopen, `loadCitizenActiveDraft(citizenUserId)` restores text, taluka, locality, GIS pin, `answersJson`, `policyVersionId`, `clientSubmissionId`, and `File` attachments (`offlineBlobsToFiles`).
4. **Offline Queueing:** Submitting while offline (or on network/5xx interruption) queues the draft as `PENDING_SYNC` with the same `clientSubmissionId` and local evidence `Blob`s. No fake-success message or `grievanceId` is shown.
5. **Reconnection & Sync:** When `/api/health/live` becomes reachable, `syncPendingCitizenQueue` runs under `navigator.locks`:
   - Checks `/api/policy/active` for E1 compatibility. If `policyVersionId` changed and new fields are required, transitions to `REQUIRES_USER_ACTION` without discarding data.
   - Submits `FormData` with `clientSubmissionId`.
   - On `401`, transitions to `REQUIRES_USER_ACTION` (preserving the draft until re-authenticated).
   - On `5xx`/network error, schedules `FAILED_RETRYABLE` with bounded jittered backoff (`1500ms..60750ms`, max 5 retries).
   - On `200`/`201` with `grievanceId`, marks `SUBMITTED` and clears local evidence `Blob`s.

## 2. Silent Citizen Follow-Up Flow
1. Officer requests clarification (`REQUEST_INFO`) → sets `response_deadline_at` (`+24h` default) and `citizen_response_state = 'AWAITING_RESPONSE'`.
2. After `24h` (`SILENT_REMINDER_AFTER_HOURS`): sends `INFO_REMINDER` once (`reminder_count = 1`).
3. After `48h` (`SILENT_FOLLOWUP_AFTER_HOURS`): sends `INFO_FOLLOWUP` once (`followup_count = 1`).
4. After `72h` (`SILENT_ATTENTION_AFTER_HOURS`) or on `email_notification_queue` `FAILED` status: sets `requires_officer_attention = 1` (`ATTENTION_REQUIRED` or `NOTIFICATION_FAILED`) and logs an audit event. Complaint remains open (`Needs Info`).
5. When the citizen reconnects and replies via `POST /api/grievances/[id]/respond`, `citizen_response_state` transitions to `RESPONDED` and `requires_officer_attention` resets to `0`.
