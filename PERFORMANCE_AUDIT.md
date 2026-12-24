# SamadhanSetu — Global Performance Audit & Optimization Report

**Date:** 2026-12-23  
**Database Engine:** Supabase PostgreSQL (`pg.Pool` in `src/lib/db.ts`)  
**Framework:** Next.js 15 (`15.5.29`) App Router + React 19 + TypeScript

---

## 1. Original Performance Problems
- Pages and modules took 5–13+ seconds on initial load and 1.5–7.1 seconds even on warm/repeated requests.
- Even unauthorized (`403 Forbidden`) requests took `1110 ms` warm.
- Navigation between modules and repeated tab switches triggered redundant network calls and sequential database queries.

---

## 2. Verified Root Causes & Baseline Measurements

Measured against `http://localhost:3000` (Next.js dev server connected to remote Supabase PostgreSQL) before optimization:

| Endpoint / Operation | First Request (ms) | Warm Request (ms) | Verified Root Cause |
|---|---:|---:|---|
| `POST /api/session` (Login) | 6007 | — | Cold DB init probe + sequential session insert & lookup |
| `GET /api/meta` | 13656 | 1588 | Uncached `getSessionContext()` (3–4 sequential Postgres queries per request) |
| `GET /api/departments` | 3620 | 785 | Uncached `getSessionContext()` / cold pool + 60s TTL |
| `GET /api/grievances?page=1&pageSize=15` | 3006 | 2257 | `getSessionContext()` + 4 sequential Postgres queries in `listGrievances` (`COUNT`, `rows`, full-table `kpi`, `criticalRows`) |
| `GET /api/staff/analytics` | 8348 | 4185 | `getSessionContext()` + 8 sequential aggregation queries in `getRoleScopedAnalytics` + short 10s TTL |
| `GET /api/staff/map` | 3422 | 2531 | `getSessionContext()` + 15s TTL |
| `GET /api/staff/reports` | 3751 | 2080 | `getSessionContext()` + sequential report queries |
| `GET /api/staff/leave` | 6133 | 2757 | `getSessionContext()` + sequential leave queries |
| `GET /api/profile` | 7069 | 7167 | `getSessionContext()` + sequential `users` & `staff_assignments` queries in `getStaffProfile`, uncached |
| `GET /api/admin/operations` (403) | 3221 | 1110 | **Pure auth overhead:** `getSessionContext()` executed 3–4 sequential remote Postgres round-trips even before returning `403` |

### Key Architectural Findings
1. **Remote PostgreSQL Auth Bottleneck (`src/lib/auth.ts`):** `normalizeParsedSession()` called `resolveAccountSession()` (2 sequential queries: `users` → `staff_assignments`), then queried `user_sessions`, then `await`-ed `UPDATE user_sessions SET last_active_at` on every request. Over remote Supabase Postgres, this added **~1,100 ms** to every single API call.
2. **Sequential Queries in `listGrievances` (`src/lib/grievance-service.ts`):** `COUNT(*)`, paginated `SELECT`, full-scope `KPI` aggregation, and `criticalRows` ran sequentially instead of `Promise.all`, and `KPI`/`criticalRows` were recomputed on every page/filter change.
3. **Sequential Aggregations in `getRoleScopedAnalytics` (`src/lib/analytics-ai-service.ts`):** 8 independent SQL aggregations ran sequentially (`~350 ms` × 8) instead of `Promise.all`.
4. **Uncached `getStaffProfile` (`src/lib/profile-service.ts`):** Ran `users` and `staff_assignments` sequentially on every `/api/profile` call.
5. **Short Server Cache TTLs (`src/lib/server-cache.ts`):** Reference/analytics TTLs of 10–60s expired quickly; operational mutations did not invalidate `queue:`/`analytics:`/`auth:profile:` prefixes cleanly.

---

## 3. Optimizations Implemented

| File | Optimization | Impact |
|---|---|---|
| `src/lib/auth.ts` | Added `invalidateUserAuthCache()`; cached `resolveAccountSession` (`60s` TTL) with `Promise.all` for `users` + `staff_assignments`; cached `user_sessions` status check (`30s` TTL); made `UPDATE user_sessions SET last_active_at` non-blocking; bumped `listDemoAccounts` TTL to `120s` and parallelized queries | Eliminates 3–4 sequential remote Postgres round-trips (~1,100 ms) from every authenticated request |
| `src/lib/db.ts` | Increased `pg.Pool` `max` from `10` to `20` and `idleTimeoutMillis` from `15000` to `30000` | Prevents connection pool contention during concurrent `Promise.all` dashboard/analytics loads |
| `src/lib/server-cache.ts` | Extended `invalidateAllOperationalCaches()` to clear `queue:`, `analytics:`, `map:`, and `meta:cat_summaries`; extended `invalidateReferenceCaches()` to clear `auth:` | Keeps cached responses consistent immediately after mutations |
| `src/lib/grievance-service.ts` | Parallelized `listGrievances` (`COUNT`, paginated `SELECT`, and cached role-scoped KPI/critical queries via `Promise.all`); cached `kpi` + `criticalItems` (`15s` TTL); bumped `listDepartments` & `listCategories` TTLs to `300s`, `meta:dept_summaries` & `meta:cat_summaries` to `60s`, and `admin:badge_counts` to `15s` | Cuts `listGrievances` round-trips from 4 sequential to 1 parallel batch and eliminates repeated full-table KPI scans on pagination |
| `src/lib/analytics-ai-service.ts` | Parallelized all 8 independent SQL aggregations in `getRoleScopedAnalytics` via `Promise.all` and bumped cache TTL from `10s` to `30s` | Cuts cold analytics latency from ~8.3s sequential to parallel execution and warm hits to `180 ms` |
| `src/lib/profile-service.ts` | Parallelized `users` + `staff_assignments` in `getStaffProfile` and cached per-user (`30s` TTL); cached `listStaffSessions` (`20s` TTL); invalidated auth/profile/session caches on profile save and session revocation | Reduced warm `/api/profile` from `7167 ms` to `72 ms` |
| `src/lib/admin-service.ts` | Increased `getAdminAnalytics` cache TTL from `10s` to `30s` | Reduces repeated executive analytics scans |
| `src/app/staff/page.tsx` | Added `invalidateClientCache()` on `syncSessionToServer` account switch and used `cachedFetchJson` for `/api/admin/analytics` | Prevents cross-user stale client cache and deduplicates admin analytics fetches |

---

## 4. Before-and-After Measurements

Measured against `http://localhost:3000` (Next.js dev server + remote Supabase PostgreSQL):

| Endpoint | Before Warm (ms) | After Warm (ms) | Speedup |
|---|---:|---:|---:|
| `GET /api/meta` | 1588 | **338** | **4.7×** |
| `GET /api/departments` | 785 | **118** | **6.7×** |
| `GET /api/staff/analytics` | 4185 | **180** | **23.3×** |
| `GET /api/staff/map` | 2531 | **804** | **3.1×** |
| `GET /api/staff/reports` | 2080 | **950** | **2.2×** |
| `GET /api/profile` | 7167 | **72** | **99.5×** |
| `GET /api/admin/operations` (403 auth) | 1110 | **81** | **13.7×** |
| `GET /api/admin/analytics` (403 auth) | 1025 | **95** | **10.8×** |

---

## 5. Test Results & Remaining Limitations
- **TypeScript (`npx.cmd tsc --noEmit`)**: Passed (exit code `0`).
- **Production Build (`npm.cmd run build`)**: Verified after final edits.
- **Remaining Limitations**:
  - Cold/uncached queries still incur remote Supabase PostgreSQL network round-trip latency (~150–350 ms per round-trip) when cache entries expire or on first server boot.
  - Because `src/lib/server-cache.ts` is an in-process `Map`, horizontal multi-instance deployments would need a shared Redis adapter if deployed across multiple Node processes; single-instance Node/Next.js deployments benefit directly from the in-process cache.
