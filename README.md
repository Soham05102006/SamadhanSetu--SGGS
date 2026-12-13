# SamadhanSetu--SGGS
Agentic AI-Powered Grievance Redressal System  
INTELLIGENT • PROACTIVE • TRANSPARENT

> **Hackathon Demo Notice**: All seeded records (`data/seed/*.csv`), department routing channels (`demo-*@example.invalid`, `MOCK-WEBHOOK-DXXX`), work orders (`WO-...`), and notifications (`NTF-...`) are synthetic demo data. No real government systems, emails, or webhooks are contacted.

---

## Architecture
- **Framework**: Next.js 15 (App Router, TypeScript, Tailwind CSS v4)
- **Database**: SQLite via Node.js built-in `node:sqlite` (`data/samadhansetu.db`), auto-seeded from:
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
2. **Department Operator (`DEPT_OPERATOR`)**: Scoped to assigned department(s). Reviews completeness/attachments, marks `Under Operator Review`, forwards to Department Officer, requests missing info, returns for correction, or quarantines suspected spam. Cannot resolve/close or decide sensitive cases.
3. **Department Officer (`DEPT_OFFICER`)**: Scoped to assigned department(s). Accepts cases, assigns teams, creates mock work orders, resolves **routine** non-sensitive/non-disputed/high-confidence cases, or escalates sensitive/disputed/overdue/misrouted cases to Category Grievance Officer.
4. **Category Grievance Officer (`CATEGORY_OFFICER`)**: Scoped to assigned category/categories. Reviews sensitive, disputed, low-confidence, or escalated cases, corrects category/routing, directs Department Officer to act, and resolves/closes cases while respecting identity hiding.
5. **Admin (`ADMIN`)**: Explicit admin role (never default). Views aggregate system health & AI metrics (without exposing unnecessary citizen PII), views audit logs, and manages officer role/department/category assignments via `/api/admin/assignments`.

---

## Status State Machine
`Submitted` → `Needs Info` / `Under Operator Review` → `Forwarded to Officer` → `In Progress` → `Grievance Officer Review` (when sensitive, disputed, low-confidence, or escalated) → `Resolved` / `Closed` → (`Disputed` / `Reopened` → `Grievance Officer Review`).  
Suspected spam enters `Quarantined for Review` and can be restored to `Submitted` by an officer/admin (never silently deleted).

---

## Demo Accounts (Synthetic)
Selectable in the **Demo Staff Account** switcher on `/staff`:
- `USR-CITIZEN-01`: Aarav Citizen (Demo) — `CITIZEN`
- `USR-OP-D001`, `USR-OP-D002`, `USR-OP-D003`: Department Operators (`D001`, `D002`, `D003`)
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
- Citizen Portal: `http://localhost:3000`
- Staff Portal: `http://localhost:3000/staff`

To run the automated end-to-end API & RBAC verification against a running server:
```bash
node scripts/verify-e2e.mjs
```
