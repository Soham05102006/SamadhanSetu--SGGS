# HackFusion 4.0 — Extension E1 Architecture: Live Policy & Schema Changes

**Project:** Samadhan Setu (`SamadhanSetu--SGGS`)  
**Branch:** `feature/hf-e1-e5-policy-offline`  
**Base Commit:** `13c27ea`

## 1. Design Goals
- Allow authorized `ADMIN` users to upload, validate, preview, activate, and roll back government policy versions (`V1` → `V2` → `V3` → `V4`) without code changes or application restarts.
- Keep existing grievances, original `grievance_id`s, `submission_date`s, audit history, E3 tasks, and E7 escalation timers intact.
- Treat the server-side active policy snapshot as authoritative; never trust client-supplied department IDs, routing decisions, or policy versions.

## 2. Database Architecture (`supabase/migrations/20261230_e1_e5_policy_offline.sql`)
- `policy_versions`: Immutable version metadata (`version_id`, `status`, `validation_status`, `validation_report_json`, `checksum`, `activated_at`, `previous_active_version_id`).
- `policy_departments`: Versioned department directory (`PRIMARY KEY (version_id, department_id)`).
- `policy_categories`: Versioned category master (`PRIMARY KEY (version_id, category_id)`), including `required_fields`, `evidence_mode`, and `escalation_hours`.
- `policy_fields`: Versioned dynamic intake field definitions (`text`, `integer`, `boolean`, `enum`).
- `policy_local_rules`: Versioned `(category_id, taluka)` overrides (`department_id`, `sla_days`, `require_review`).
- `policy_activation_logs`: Append-only audit log of uploads, validations, activations, rollbacks, and open-case re-evaluations.
- Additive columns on `grievances`: `policy_version_id`, `answers_json`, `evidence_mode`, `escalation_hours`, `due_date`.
- Row Level Security (`ENABLE ROW LEVEL SECURITY`) is enabled on all policy tables; PostgREST `anon`/`authenticated` roles have zero direct access.

## 3. Baseline & Concurrency Model
- `ensureV1PolicyBaseline(db)` in `src/lib/db.ts` seeds `V1` atomically inside `db.transaction` under `pg_advisory_xact_lock(810202601)` from existing `departments` and `categories` only when no complete `ACTIVE` baseline exists.
- `activatePolicyVersion`, `rollbackPolicyVersion`, and `reevaluateOpenGrievancesUnderActivePolicy` share `pg_advisory_xact_lock(810202602)` so policy activation, rollback, and open-case re-evaluation cannot interleave.

## 4. API & UI Integration
- `GET /api/policy/active`: Citizen-safe active policy payload (categories, fields, local rules, version metadata).
- `GET / POST /api/admin/policies`: `ADMIN`-only endpoint for version listing, diff preview (`?preview=`), `UPLOAD_VALIDATE`, `ACTIVATE`, `ROLLBACK`, and `REEVALUATE_OPEN`.
- `/admin/policy-management`: Admin control panel (`PolicyManagementPanel.tsx`).
- `SubmitComplaintForm.tsx` + `CitizenPortal.tsx`: Dynamic field rendering (`text`, `integer`, `boolean`, `enum`) and mid-draft `409 POLICY_VERSION_CHANGED` conflict recovery preserving all entered answers and attachments.
