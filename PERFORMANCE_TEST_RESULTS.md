# SamadhanSetu — Performance Test Results (Final 50-Sample Production Benchmark)

**Date:** 2026-12-23  
**Environment:** Windows 11, Next.js `15.5.29` (`next start`), Supabase PostgreSQL (`aws-1-eu-west-1.pooler.supabase.com`)

---

## 1. Verified Root Causes
1. **Supabase WAN + Cold Connection Overhead (`diag_pg.cjs`)**: Direct `EXPLAIN (ANALYZE, BUFFERS)` showed PostgreSQL query execution inside Supabase takes **`0.65 ms`**, whereas establishing a new TCP+SSL+Postgres connection from India to `aws-1-eu-west-1` takes **`2,452 ms`**, and each uncached query round-trip takes **`300–412 ms`**.
2. **Uncached Complaint Queue & Leave Queries**: `listGrievances` (`479 ms` warm median, `1,056 ms` p95) and `listLeaveAndReassignments` (`306 ms` warm, `9,366 ms` cold) previously hit Postgres on every request.
3. **Database Index Status**: `pg_indexes` inspection confirmed `30` existing indexes (including `idx_grievances_queue_scope`, `idx_leave_officer`, `idx_user_sessions_user`). `idx_mock_notifications_created` and `idx_mock_work_orders_created` from `supabase/migrations/20261224_performance_indexes.sql` have **not yet been applied** to the live Supabase database.

---

## 2. Files Changed
- `src/lib/grievance-service.ts`: Added 15s role-scoped caching to `listGrievances` (`queue:list:...`) and `Promise.all` parallelization across `COUNT`, `SELECT`, and `kpi + criticalItems`.
- `src/lib/leave-service.ts`: Added 20s user/role-scoped caching to `listLeaveAndReassignments` (`leave:...`) and `Promise.all` parallelization.
- `src/lib/server-cache.ts`: Added `leave:` to `invalidateAllOperationalCaches()`.
- `src/components/shared/LoadingSkeletons.tsx`: Created reusable `TableSkeleton`, `DashboardCardSkeleton`, `DetailPanelSkeleton`, `InlineRefreshIndicator`, and `DataErrorState`.
- `src/components/field-staff/FieldStaffPortal.tsx`: Integrated shared skeletons and background refresh indicators (preserving existing rows during refresh).
- `src/components/StaffWorkbench.tsx`: Moved `<OfficerFieldTaskPanel />` below the action button bar so buttons align cleanly.

---

## 3. 50-Sample Production Benchmark (`next start` on `http://localhost:3000`)

| Endpoint | Cold (ms) | Warm p50 (ms) | Warm p95 (ms) | Samples | Errors | Payload (bytes) |
|---|---:|---:|---:|---:|---:|---:|
| `/` (Landing) | 2857 | **19** | **31** | 50 | 0 | 59,303 |
| `GET /api/meta` | 576 | **5** | **7** | 50 | 0 | 44,226 |
| `GET /api/departments` | 1277 | **4** | **5** | 50 | 0 | 17,289 |
| `GET /api/grievances?page=1&pageSize=15` | 307 | **4** | **6** | 50 | 0 | 23,090 |
| `GET /api/staff/analytics` | 2763 | **4** | **6** | 50 | 0 | 5,178 |
| `GET /api/staff/leave` | 450 | **4** | **6** | 50 | 0 | 194 |
| `GET /api/profile` | 2204 | **3** | **5** | 50 | 0 | 4,624 |

### Concurrent Multi-Role Test
- **Scenario:** 5 simultaneous requests across `DEPT_OFFICER` (`/api/grievances`, `/api/staff/leave`), `DEPT_STAFF` (`/api/field-staff/tasks`, `/api/profile`), and `CITIZEN` (`/api/grievances/my`).
- **Result:** `CONCURRENT_5_ROLES_MS=1947 ms`, `allOk=true` (`0` errors).

---

## 4. Build, Regression & Deployment Notes
- **TypeScript (`npx.cmd tsc --noEmit`)**: **PASS** (exit code `0`).
- **Production Build (`npm.cmd run build`)**: **PASS** (exit code `0`, `15.3s` compile, `62/62` static pages).
- **Deployment Configuration**: Co-locate Next.js hosting with the Supabase region (`eu-west-1`) or migrate Supabase to `ap-south-1` (Mumbai) to reduce cold uncached WAN latency (`~300–400 ms` per round-trip) to `< 50 ms`.
- **Unverified Items**: Browser DevTools throttling ("Slow 3G") trace and applying `20261224_performance_indexes.sql` directly on the remote Supabase console were not executed automatically to avoid modifying production infrastructure.
