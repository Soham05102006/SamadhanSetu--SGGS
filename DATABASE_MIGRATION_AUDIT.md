# SamadhanSetu — Database Migration Audit (SQLite → Supabase PostgreSQL)

**Audit Date:** 2026-12-23  
**Active Database:** Supabase PostgreSQL (`pg.Pool` via `DATABASE_URL` in `src/lib/db.ts`)  
**Supabase Pooler Region:** `aws-1-eu-west-1.pooler.supabase.com` (EU West — Ireland)

---

## 1. Active Database Architecture
- **Single Source of Truth:** All active runtime modules (`src/app/**`, `src/components/**`, `src/lib/**`) read and write exclusively through `getDb()` in `src/lib/db.ts`, which maintains a global `pg.Pool` (`max: 20`, `idleTimeoutMillis: 30000`, `keepAlive: true`) connected to Supabase PostgreSQL.
- **No Silent SQLite Fallback:** `getDb()` throws an explicit error if `DATABASE_URL` is missing and never falls back to a local `.db` file.
- **Schema & Initialization Guard:** `ensureInitialized()` runs a single probe query on cold start (`globalThis.__samadhanDbReady`) and skips DDL/seeding once verified.

---

## 2. Classification of Remaining SQLite References

| Location | Reference | Classification | Action Taken / Status |
|---|---|---|---|
| `next.config.ts:5` | `serverExternalPackages: ["node:sqlite"]` | **Obsolete build config** | **Removed** (not used anywhere in `src/`) |
| `src/lib/db.ts:9,44` | Comments mentioning SQLite `?` placeholder conversion | **Documentation comment** | Preserved (`convertPlaceholders()` translates `?` → `$1, $2...`) |
| `src/lib/eval-runner.ts:143`, `src/lib/map-service.ts:16,159` | Explanatory comments | **Historical comment** | Preserved |
| `src/components/AdminCommandCenter.tsx`, `AdminConsole.tsx`, `AdminOverview.tsx`, `AdminProfilePanel.tsx`, `AiRecommendationPanel.tsx`, `DepartmentMapView.tsx`, `RoleDashboards.tsx` | UI copy mentioning `"SQLite"` | **Historical UI label** | Non-functional text only; DB calls hit PostgreSQL |
| `scripts/verify-scale.mjs` | `import { DatabaseSync } from "node:sqlite"` reading `data/samadhansetu.db` | **Legacy pre-migration script** | Isolated offline script; not used at runtime |
| `data/samadhansetu.db`, `.db-shm`, `.db-wal` | Historical SQLite database files | **Pre-migration backup** | Preserved on disk (not accessed at runtime) |

---

## 3. Module-to-PostgreSQL Table Mapping

| Module | Data-Access Service | Primary PostgreSQL Tables | Runtime SQLite Usage | Migration Status |
|---|---|---|---|---|
| Authentication & Sessions | `src/lib/auth.ts` | `users`, `staff_assignments`, `user_sessions` | None | **Complete** |
| Citizen Portal & Tracking | `src/lib/grievance-service.ts` | `grievances`, `attachments`, `audit_events`, `info_requests`, `incidents` | None | **Complete** |
| Complaint Queue & Review | `src/lib/grievance-service.ts` | `grievances`, `departments`, `categories`, `users`, `mock_work_orders`, `mock_notifications` | None | **Complete** |
| Department Staff Portal | `src/lib/field-staff-service.ts` | `staff_tasks`, `staff_task_evidence`, `department_staff_members`, `grievances` | None | **Complete** |
| Leave & Reassignment | `src/lib/leave-service.ts` | `officer_leave_requests`, `complaint_reassignments`, `staff_assignments`, `grievances` | None | **Complete** |
| Analytics & AI Monitoring | `src/lib/analytics-ai-service.ts` | `grievances`, `ai_recommendations`, `ai_decision_feedback`, `ai_model_versions`, `agent_runs` | None | **Complete** |
| Profile & Sessions | `src/lib/profile-service.ts` | `users`, `staff_assignments`, `user_sessions`, `password_resets` | None | **Complete** |
| Admin Console & Audit | `src/lib/admin-service.ts` | `mock_work_orders`, `mock_notifications`, `audit_events`, `system_audit_events`, `agent_runs` | None | **Complete** |
| Regional & Dept Maps | `src/lib/map-service.ts` | `grievances`, `departments`, `categories`, `incidents` | None | **Complete** |

---

## 4. Supabase SQL Migrations
- Created [supabase/migrations/20261224_performance_indexes.sql](file:///c:/Users/sneha/Desktop/SamadhanSetu1/SamadhanSetu--SGGS/supabase/migrations/20261224_performance_indexes.sql) with idempotent `CREATE INDEX IF NOT EXISTS` definitions for all hot complaint queue, session, leave, staff task, and audit queries.
- **Note:** Migration parity checks against historical `data/samadhansetu.db` row-by-row diffs were not executed because `src/` already operates solely on Supabase PostgreSQL and destructive/bulk re-seeding was prohibited.
