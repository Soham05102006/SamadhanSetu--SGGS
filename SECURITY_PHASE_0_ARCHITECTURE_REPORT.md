# Security Phase 0 — Repository Discovery & Architecture Report

**Application:** Samadhan Setu (Civic Grievance Management Platform)  
**Date:** 2026-12-25

---

## 1. Technology Stack
- **Frontend**: Next.js `15.3.3` (installed `15.5.29`), React `19.1.0`, TypeScript `5.8.3`, Tailwind CSS `4.1.8`, Lucide/Hugeicons, Leaflet + `leaflet.markercluster`, Three.js / `@pixiv/three-vrm`.
- **Backend**: Next.js App Router Route Handlers (`src/app/api/*`) + Node.js runtime (`src/instrumentation.ts`, `src/middleware.ts`).
- **Database**: PostgreSQL via `pg` (`8.23.1`) connected to Supabase Transaction Pooler (`aws-1-eu-west-1.pooler.supabase.com:6543`) with parameterized `?` -> `$1` query wrapper (`src/lib/db.ts`).
- **File Storage**: Supabase Storage (`@supabase/supabase-js` `2.121.0`, `GRIEVANCE_UPLOADS_BUCKET`, `EMAIL_ATTACHMENTS_BUCKET`) with local `data/` fallback.
- **Email & Sync**: `nodemailer` (`10.6.8`) via SMTP + `mailparser` (`3.15.7`) + custom TLS IMAP client + `sanitize-html` (`2.19.0`) + DB-backed `email_notification_queue`.
- **AI / Interviewer**: Deterministic multilingual rules + optional local/remote Ollama/OpenAI-compatible endpoint (`LLM_BASE_URL`), FastAPI TTS (`INTERVIEWER_BACKEND_URL`), and remote QLoRA worker (`TRAINING_SERVER_URL`).

## 2. Authentication & Session Lifecycle
- **Password Hashing**: `crypto.scrypt` (`N=16384, r=8, p=1`, 16-byte random salt, 64-byte derived key) with `crypto.timingSafeEqual` (`src/lib/password-utils.ts`).
- **Session Persistence & Cookies**:
  - Login (`POST /api/session`) verifies credentials, persists a `SES-*` row in PostgreSQL `user_sessions`, and sets an `HttpOnly`, `SameSite=Lax`, HMAC-SHA256 signed `samadhan_session` cookie (`base64url(payload).hmacHex` in `src/lib/auth.ts`).
  - `getSessionContext()` verifies the HMAC signature, re-hydrates `role`, `departmentIds`, and `categoryIds` from PostgreSQL `users` & `staff_assignments` (preventing cookie role tampering), checks `user_sessions.status === 'ACTIVE'` and 7-day expiration, and supports `STRICT_SESSION_CHECK=true` for zero-lag multi-instance revocation.
  - Logout (`DELETE /api/session`) revokes the `user_sessions` row, invalidates server cache, and deletes `samadhan_session`.

## 3. Role Boundaries Discovered
| Role | Intended Access Boundary |
|---|---|
| `CITIZEN` | Own complaints (`citizen_user_id = session.userId`), own attachments, own citizen profile, public department summaries. |
| `DEPT_STAFF` | Assigned field tasks (`staff_tasks.assigned_user_id`), own task evidence, own leave requests, own profile. |
| `DEPT_OFFICER` | Complaints, team, grievance officers, map, analytics, and reports scoped strictly to `session.departmentIds`. |
| `CATEGORY_OFFICER` | Complaints (including sensitive/identity-hidden/escalated/wrong-routed), map, analytics, and reports scoped to `session.categoryIds`. |
| `ADMIN` | Platform-wide administrative command center, user/officer/department/category/SLA management, communications, AI monitoring, audit logs. |

## 4. API Inventory Summary (67 Route Files)
- **Public / Auth**: `/api/health/live`, `/api/health/ready`, `/api/health` (diagnostics gated), `/api/session`, `/api/auth/signup`, `/api/auth/check-mobile`, `/api/auth/otp/send`, `/api/auth/otp/verify`, `/api/departments`, `/api/departments/[id]`, `/api/meta`, `/api/triage/preview`, `/api/incidents`, `/api/demo/scenarios`.
- **Citizen**: `/api/grievances` (`POST`), `/api/grievances/my`, `/api/grievances/[id]`, `/api/attachments/[id]`, `/api/citizen/profile`, `/api/requests`, `/api/interviewer/*`.
- **Officer / Staff**: `/api/grievances` (`GET`), `/api/grievances/bulk`, `/api/staff/analytics`, `/api/staff/map`, `/api/staff/reports`, `/api/staff/team`, `/api/staff/grievance-officers`, `/api/staff/leave`, `/api/field-staff/*`, `/api/profile/*`, `/api/communications/*`, `/api/comms/*`.
- **Admin**: `/api/admin/*` (24 administrative route handlers).
