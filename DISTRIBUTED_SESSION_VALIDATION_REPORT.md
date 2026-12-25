# Samadhan Setu — Distributed Session Validation Report

**Execution Date:** 2026-12-25  
**Test Setup:** Two independent Next.js 15.5.31 production instances (`127.0.0.1:3001` and `127.0.0.1:3002`) connected to shared Supabase PostgreSQL.

---

## Cross-Instance Session Revocation Results

| Role | Login (Inst 1) → Read Protected API (Inst 2) | Logout `DELETE /api/session` (Inst 1) → Immediate Protected API (Inst 2) | Immediate `/api/session` on Inst 2 | Result |
|---|---|---|---|---|
| **ADMIN** (`USR-ADMIN-01`) | `200` (`/api/admin/users`) | **`403`** | `authenticated: false` | **PASS** |
| **DEPT_OFFICER** (`USR-OFF-D001`) | `200` (`/api/grievances`) | **`403`** | `authenticated: false` | **PASS** |
| **CATEGORY_OFFICER** (`USR-CAT-INFRA`) | `200` (`/api/grievances`) | **`403`** | `authenticated: false` | **PASS** |
| **CITIZEN** (`USR-CITIZEN-01`) | `200` (`/api/citizen/profile`) | **`401`** | `authenticated: false` | **PASS** |

- **Session Expiry Enforcement:** Sessions older than 7 days (`created_at`) or with `status !== 'ACTIVE'` are rejected by `normalizeParsedSession` in `src/lib/auth.ts`.
- **Fail-Closed Policy:** Both `checkSharedSessionRevoked` (Redis) and `loadSessionRow` (PostgreSQL) catch store errors and return `null` (unauthenticated) rather than falling back to stale local caches.
