# SamadhanSetu--SGGS
Agentic AI-Powered Grievance Redressal System  
INTELLIGENT • PROACTIVE • TRANSPARENT

> **Hackathon Demo Notice**: All seeded records (`data/seed/*.csv`), department routing channels (`demo-*@example.invalid`, `MOCK-WEBHOOK-DXXX`), work orders (`WO-...`), and notifications (`NTF-...`) are synthetic demo data. No real government systems, emails, or webhooks are contacted.

---

## Architecture
- **Framework**: Next.js 15 (App Router, TypeScript, Tailwind CSS v4)
- **Database**: PostgreSQL (Supabase via `pg.Pool` and `DATABASE_URL` in `src/lib/db.ts`), with SQL migrations in `supabase/migrations/` (including `supabase/migrations/20261227_atomic_sequences.sql` for atomic `grievance_id_seq` ID generation) and seed fixtures in `data/seed/*.csv`:
  - `data/seed/departments.csv` (20 departments: `D001`–`D020`)
  - `data/seed/categories.csv` (30 categories: `C001`–`C030`, source of truth for SLA, sensitivity, identity hiding, and auto-resolution rules)
  - `data/seed/grievances.csv` (800 synthetic grievances: `GRV-00001`–`GRV-00800`)
- **Attachments**: Stored on disk under `data/uploads/<grievance_id>/` with metadata in SQLite `attachments` table.
- **6-Agent Pipeline (`src/lib/agents.ts`)**:
  1. `INTAKE_AGENT`: Multilingual extraction (`en`/`hi`/`mr`), completeness check, and citizen info requests.
  2. `POLICY_GATE_AGENT`: Enforces Category Master rules (never auto-closes sensitive/disputed/low-confidence cases; quarantines suspected spam without deleting).
  3. `CASE_MEMORY_RAG_AGENT`: Retrieves similar past cases as supporting evidence only.
  4. `INCIDENT_GROUPING_AGENT`: Clusters related complaints by category, location, and time under `INC-XXXX` while preserving individual citizen IDs and statuses.
  5. `SLA_RISK_AGENT`: Estimates delay risk (`LOW`/`MEDIUM`/`HIGH`) from configured SLA and historical resolution durations (labelled as estimates, not verified facts).
  6. `ACTION_TOOLS_AGENT`: Executes idempotent mock work orders and mock notifications under `AI_SYSTEM`.
- **Observability (`src/lib/observability.ts`)**: Generates a `trace_id` (`TRC-...`) per workflow run, viewable at `/api/traces/[traceId]` or via optional `OBSERVABILITY_TRACE_URL_TEMPLATE` and `OBSERVABILITY_PLATFORM_NAME` environment variables.

---

## Role Hierarchy & Permissions
Enforced server-side in `src/lib/auth.ts` and `src/lib/grievance-service.ts` using persisted `users` and `staff_assignments`:
1. **Citizen (`CITIZEN`)**: Submit & confirm complaints (text/voice in EN/HI/MR + attachments), track status, reply to info requests, dispute decisions, or request reopening.
2. **Department Officer (`DEPT_OFFICER`)**: Consolidated department role scoped to assigned department(s). Performs intake completeness & attachment checks, requests missing info, returns cases for correction, flags/quarantines suspected spam, reviews AI routing, accepts/assigns eligible cases, creates mock work orders, resolves **routine** non-sensitive/non-disputed/high-confidence cases, or escalates sensitive/disputed/overdue/misrouted cases to Category Grievance Officer. (Legacy `DEPT_OPERATOR` records are non-destructively migrated to `DEPT_OFFICER` with `is_active = 0` while preserving `staff_assignments` and `audit_events`.)
3. **Category Grievance Officer (`CATEGORY_OFFICER`)**: Scoped to assigned category/categories. Reviews sensitive, disputed, low-confidence, or escalated cases, corrects category/routing, directs Department Officer to act, and resolves/closes cases while respecting identity hiding.
4. **Admin (`ADMIN`)**: Explicit admin role (never default). Views aggregate system health & AI metrics (without exposing unnecessary citizen PII), views audit logs, and manages officer role/department/category assignments via `/api/admin/assignments`.

---

## Status State Machine
`Submitted` → `Needs Info` / `Under Operator Review` (intake check) → `Forwarded to Officer` → `In Progress` → `Grievance Officer Review` (when sensitive, disputed, low-confidence, or escalated) → `Resolved` / `Closed` → (`Disputed` / `Reopened` → `Grievance Officer Review`).  
Suspected spam enters `Quarantined for Review` and can be restored to `Submitted` by an officer/admin (never silently deleted).

---

## Demo Accounts (Synthetic)
Selectable in the **Demo Staff Account** switcher on `/staff` or `/login`:
- `USR-CITIZEN-01`: Aarav Citizen (Demo) — `CITIZEN`
- `USR-OFF-D001`, `USR-OFF-D002`, `USR-OFF-D003`: Department Officers (`D001`, `D002`, `D003`)
- `USR-CAT-INFRA`: Category Grievance Officer (`C001–C005, C008`)
- `USR-CAT-SAFETY`: Sensitive & Safety Grievance Officer (`C010, C017, C018, C026, C030`)
- `USR-CAT-CIVIC`: Civic & Welfare Grievance Officer (`C006, C007, C009, C011–C016, C019–C025, C027–C029`)
- `USR-ADMIN-01`: System Administrator (Demo) — `ADMIN`

---

## How to Run & Verify
```bash
cd SamadhanSetu--SGGS
npm.cmd install
npx.cmd tsc --noEmit
npm.cmd run build
npm.cmd run dev
```
Open:
- Public Landing Page: `http://localhost:3000`
- Citizen Portal (Submit, Track, Help): `http://localhost:3000/citizen`
- Demo Sign-In (Role Selector): `http://localhost:3000/login`
- Staff & Admin Workbench: `http://localhost:3000/staff`

### Route Map & Demo Login
- **`/`**: Public homepage with navigation (`Home`, `How It Works`, `Track Complaint`, `Staff Login`), Submit/Track entry points, and trust/privacy overview.
- **`/citizen`**: Citizen workspace with **Submit Complaint**, **Track Complaint**, and **Help / How It Works**, supporting English, Hindi, and Marathi.
- **`/login`**: Hackathon demo sign-in page grouping synthetic accounts by role (`Citizen`, `Department Officer`, `Category Grievance Officer`, `Admin`). Calls `POST /api/session` using `userId`; all role permissions and department/category scopes remain enforced server-side from SQLite (`src/lib/auth.ts`). Production authentication is not configured.
- **`/staff`**: Protected Staff shell with role-specific dashboards (`RoleDashboard`), `Complaint Queue`, `Department Map`, `Flagged / Spam`, `Dept & Category Guide`, and compatibility link to `/admin`.
- **`/admin`**: Dedicated server-protected **Admin Command Center** organized into 5 sidebar groups:
  - **Overview**: `Executive Dashboard` (SQL-aggregated KPIs, intake/resolution trends, dept workload, taluka distribution, urgent review), `Regional Map` (2D taluka-level schematic with privacy masking).
  - **Complaint Operations**: `All Complaints`, `Human Review & Sensitive`, `Quarantined / Suspected Spam`, `Incident Groups & Matches`, `Disputed Cases` — with date-range filtering and privacy-safe CSV export (`/api/admin/export`).
  - **Departments & Access**: Searchable `Department Directory`, `Category Master`, and audited `Staff & Assignments` (`/api/admin/assignments`).
  - **AI & System Oversight**: `AI Quality & Evaluation`, `Work Orders & Notifications (Demo)`, paginated `Audit & System Activity` (`/api/admin/operations?kind=audit|system_audit`), and `Traces / System Health`.
  - **Account**: `Admin Profile` (`/api/admin/profile`) persisting display name and preferred language in SQLite with system audit logging.

### Department Map (Taluka-Level Schematic & Privacy Masking)
- Accessible from `/staff` (**Department Map**) via `GET /api/staff/map` and `src/components/DepartmentMapView.tsx`.
- **Role Scopes**: Department Officers see only their assigned department(s); Category Grievance Officers see only their assigned categories; Admin can inspect all departments or filter by a specific department.
- **Precision & Privacy**: Uses verified taluka names (`broad_location_taluka` across Nanded's 16 talukas) rather than fabricated GPS coordinates, and masks precise locality (`Protected Locality (Taluka-level only)`) and citizen identity for all sensitive or identity-hiding cases. Includes an accessible taluka summary table alongside the schematic view.

### Multilingual Demo Scenarios (English, Hindi, Marathi)
On `http://localhost:3000/citizen`, switch between **EN**, **हिन्दी**, and **मराठी** in the top bar or expand **Demo sample inputs (Synthetic)**:
1. **Pipeline Leak (EN)**: English routine intake -> normalized summary + English citizen notification.
2. **रस्ता खड्डा (MR)**: Marathi intake -> preserves original Marathi `complaint_text`, displays `Input Language: मराठी / Marathi (mr)` to staff, and creates a Marathi citizen notification.
3. **Sensitive Hazard (HI)**: Hindi electrical hazard (`C010`) -> held for mandatory human review with identity protection.
4. **Missing Location (HI)**: Hindi drainage issue without taluka/locality -> generates Hindi follow-up questions and saves `Needs Info` with a Hindi `info_requests` prompt.
- *Speech Input*: Uses browser Web Speech API (`en-IN`, `hi-IN`, `mr-IN`) when available; falls back cleanly to typing if unsupported or if capture fails.

### Cross-Language Incident Grouping
- `INCIDENT_GROUPING_AGENT` (`src/lib/concepts.ts`, `src/lib/triage.ts`, `src/lib/agents.ts`) links reports under an `INC-XXXX` incident only when **all four** match:
  1. Cross-language issue concepts (`extractCivicConcepts` across English, Hindi, and Marathi);
  2. Same `category_id`;
  3. Same `taluka` and `locality`;
  4. Submission dates within `INCIDENT_WINDOW_DAYS` (14 days).
- If location/category/window match but issue description overlap is uncertain, the case is marked **Possible Match Awaiting Review** instead of auto-grouping.
- Grouping never merges citizen records, never leaks one citizen's PII to another, and never auto-escalates priority or overrides Category Master policy.

To run the security, reliability, cache, and evaluation checks:
```bash
node scripts/test-security-reliability.mjs --unit-only
node scripts/test-security-reliability.mjs   # requires DATABASE_URL
node scripts/test-cache-and-perf.mjs
node scripts/test-keyboard.mjs
```
Before creating grievances on a new database, apply `supabase/migrations/20261227_atomic_sequences.sql` to initialize `grievance_id_seq`.

To run the automated end-to-end API, scale, and evaluation verification against a running server:
```bash
node scripts/verify-e2e.mjs
node scripts/verify-scale.mjs
npm.cmd run eval
```

### AI Quality & Evaluation Center (Synthetic Fixtures Only)
- **Purpose**: Helps Admins test and demonstrate multilingual AI triage, Category Master policy enforcement, completeness detection, spam quarantine, and cross-language incident grouping across English (`en`), Hindi (`hi`), and Marathi (`mr`) without mutating live complaints, creating work orders, or sending notifications.
- **Run from CLI**: `npm.cmd run eval` (or `node scripts/run-eval.mjs`) calls `POST /api/admin/eval` as `USR-ADMIN-01` and verifies zero database mutations.
- **Run in UI**: Sign in as **Admin** (`USR-ADMIN-01`) on `/staff`, open **Admin Console**, and click **Run Evaluation** in the **AI Quality & Evaluation Center** panel. Non-admin roles receive `403 Forbidden` from `/api/admin/eval`.
- **Adding a new synthetic fixture**: Append a case to `cases` in `data/eval/triage-safety-eval.json` (`version: "2.0.0"`) with `id`, `language` (`en` | `hi` | `mr`), `scenarioType`, `description`, `input` (`complaintText`, `taluka`, `locality`, `submissionDate`), and `expected` assertions (`categoryId`, `departmentId`, `completenessStatus`, `sensitive`, `identityHiding`, `suspectedSpam`, `routingMode`, `prohibitedActions`, `groupWithCaseId`, `mustNotGroupWithCaseId`, `explanation`).
- **Scope & Data Policy**: All reported accuracy, precision, and pass/fail metrics apply **only to the synthetic evaluation fixture set** and do not represent live operational performance. Real citizen form responses and PII are **never** imported or displayed by this feature.

---

### AI Image Detection & Multi-Issue Dispatch Module
- **Hybrid Pipeline**:
  1. **Next.js Validation & Auth (`src/lib/image-vision-service.ts`)**: Enforces authentication, distributed rate limits, magic-byte checks (JPEG, JPG, PNG, WEBP only; 8 MB max), filename sanitization, and Supabase Storage persistence (`grievance-uploads` bucket).
  2. **Python FastAPI + OpenCV Service (`services/image-vision-backend/main.py`, port `8010`)**: Performs dimension verification, Laplacian variance blur detection (`blur_score`), CLAHE contrast preprocessing, SHA-256 hashing, and 64-bit OpenCV DCT perceptual hashing (`pHash`) / `dHash` for near-duplicate detection.
  3. **Gemini Vision Analysis**: Extracts multiple civic defects from a single photo into structured JSON (`issue_name`, `category_key`, `category`, `description`, `severity`, `confidence`, `recommended_action`, `department`, `requires_human_review`, `bbox: null`), escalates electrical/flooding/manhole hazards to `Critical`/`High` with mandatory human review, and creates linked `grievance_tasks` + balanced department officer assignments (`staff_assignments`).
- **Database Migration**: `supabase/migrations/20261230_ai_image_detection.sql` (and `.down.sql` rollback) adds `complaint_images`, `image_detections`, and `image_audit_logs`.
- **Environment Variable**: Set `IMAGE_VISION_SERVICE_URL=http://127.0.0.1:8010` and `GEMINI_API_KEY` in `.env.local` (see `.env.example`).
- **Backend API Endpoints**:
  - `POST /api/complaints/image/analyze` — Validate, preprocess (OpenCV), check duplicates, analyze with Gemini Vision, and persist detection records.
  - `POST /api/complaints/image/submit` — Atomically confirm and submit analyzed image(s) into a grievance + linked multi-department tasks and authorized officers.
  - `GET /api/complaints/image/[imageId]/results` — Retrieve authorized image detection results (or `?raw=1` for RBAC-protected image download).
  - `GET /api/complaints/[id]/detections` — Retrieve all linked images and visual detections for a grievance.
  - `GET /api/complaints/[id]/tasks` — Retrieve citizen-safe progress or staff multi-department task workflow for a grievance.
- **Run Image Vision Microservice & Tests**:
```bash
cd SamadhanSetu--SGGS/services/image-vision-backend
pip install -r requirements.txt
python -m unittest test_opencv_service.py -v
python -m uvicorn main:app --host 127.0.0.1 --port 8010

# In SamadhanSetu--SGGS root:
node scripts/apply-image-vision-migration.mjs
node scripts/test-image-vision.mjs
```

