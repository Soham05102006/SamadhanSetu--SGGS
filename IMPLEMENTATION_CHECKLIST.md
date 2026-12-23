# SamadhanSetu — Phased Implementation Checklist

## Phase 0 — Repository Audit & Baseline
- [x] Inspected Next.js 15 App Router, TypeScript, Tailwind CSS v4, and Supabase PostgreSQL (`pg` + Supabase Storage) architecture.
- [x] Audited existing roles, 6-agent pipeline (`src/lib/agents.ts`), triage (`src/lib/triage.ts`), and database schema (`src/lib/db.ts`).

## Phase 1 — Essential Navigation & Validation (P0)
- [x] **1.1 Citizen Management → All Complaints**: Direct **Citizen Complaints →** link to `/admin/complaints` in `src/components/UserManagementPanel.tsx`.
- [x] **1.2 Duplicate Mobile Number Validation**: Normalized `+91`/`0`/10-digit helper (`src/lib/mobile-validation.ts`), `GET /api/auth/check-mobile`, enforced in `POST /api/auth/signup` (`409`), `updateStaffPersonalInfo()` (`409`), and `src/app/signup/page.tsx`.
- [x] **1.3 Supported City Complaint Validation**: Centralized `src/lib/city-service.ts` (Nanded District & configurable `supported_cities_json` + bounding-box coordinate check) enforced in `POST /api/grievances` and `POST /api/triage/preview`.

## Phase 2–4 — Department Staff Role, Task Assignment, Execution & Evidence (P1)
- [x] **2.1 Role & Auth**: Added `DEPT_STAFF` role across `types.ts`, `auth.ts`, `navigation.ts`, `db.ts` (seeded `USR-STAFF-D001`, `USR-STAFF-D002`), and `/login` redirect to `/field-staff`.
- [x] **3.1–3.3 Task Data Model & Officer Assignment**: Added `staff_tasks` & `staff_task_evidence` tables, `src/lib/field-staff-service.ts`, `/api/field-staff/tasks`, and `OfficerFieldTaskPanel.tsx` in `StaffWorkbench.tsx`.
- [x] **4.1–4.7 Staff Execution & Verification**: Built mobile-responsive `/field-staff` portal (`FieldStaffPortal.tsx`) with Dashboard, My Assigned Tasks, Map Location link, Start Work, Update Progress, Incomplete/Completed Evidence Upload, Officer Approve/Return for Correction, and resubmission.

## Phase 5 — Strengthen 6-Agent AI Pipeline (P2)
- [x] Hardened `src/lib/agents.ts` with in-flight duplicate lock, skip-if-already-processed check (unless `forceRerun`), bounded retry (`withRetry`), and live PostgreSQL department/category grounding.

## Phase 6–7 — Staff Leave, Reports, Profile & Active Sessions (P3)
- [x] **6.1–6.3 Leave**: Enabled `DEPT_STAFF` in `/api/staff/leave` + `FieldStaffPortal.tsx` Leave Requests tab + officer assignment leave-overlap warning.
- [x] **7.1–7.3 Reports, Profile, Sessions**: Real CSV export (`/api/field-staff/export`), Profile editing (`/api/profile` with duplicate mobile check), and Active Sessions (`/api/profile/sessions`).

## Phase 8–11 — Testing & Final Verification (P0/P4)
- [x] `npx.cmd tsc --noEmit` passed (exit code `0`).
- [x] `scripts/test-comprehensive-workflow.mjs` passed (`CITY_AND_MOBILE_VALIDATION_OK`, `STAFF_TASK_LIFECYCLE_OK`).
- [x] `scripts/test-learning-pipeline.mjs` & `scripts/benchmark-interviewer.mjs` passed (`8/8`).
