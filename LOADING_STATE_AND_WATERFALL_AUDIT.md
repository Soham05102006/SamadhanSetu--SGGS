# SamadhanSetu — Global Loading-State & Request Waterfall Audit

**Date:** 2026-12-23  
**Framework:** Next.js `15.5.29` App Router + React 19

---

## 1. Module Loading & Waterfall Audit

| Module | Initial API Requests | Sequential Waterfalls Found & Fixed | Loading & Refresh Behavior |
|---|---|---|---|
| **Admin Portal** (`/admin/**`) | `/api/meta`, `/api/admin/badge` (parallel in `AdminContext`) | `getAdminOperationsData` ran `COUNT(*)` before `SELECT` → parallelized via `Promise.all` | App shell remains mounted; `AdminContext` boots once across sub-routes |
| **Departmental & Grievance Officer** (`/staff`) | `/api/meta`, `/api/grievances`, `/api/staff/analytics`, `/api/staff/map`, `/api/staff/leave` | `listGrievances`, `getGrievanceDetail`, `getRoleScopedAnalytics`, and `listLeaveAndReassignments` ran sequential DB queries → parallelized via `Promise.all` + scoped caching | `StaffWorkbench` keeps headers/filters mounted, shows skeleton rows on first load, and keeps existing rows during refresh |
| **Department Staff** (`/field-staff`) | `/api/field-staff/tasks`, `/api/field-staff/tasks?action=notifications`, `/api/profile`, `/api/staff/leave` | `loadTasks` previously re-ran on `profile`/`sessions`/`leave` tab switches → decoupled to data tabs only; removed duplicate profile fetch | Uses `TableSkeleton`, `DetailPanelSkeleton`, and `InlineRefreshIndicator` from `src/components/shared/LoadingSkeletons.tsx` |
| **Citizen Portal** (`/citizen`) | `/api/citizen/profile`, `/api/grievances/my`, `/api/meta` | Initial mount runs profile, my-grievances, and meta concurrently via `Promise.all` | Displays complaint list immediately while secondary modals load on demand |
| **Leave Management** (`StaffLeavePanel`) | `/api/staff/leave` | `listLeaveAndReassignments` ran 4 sequential queries → parallelized + 20s scoped cache | Shows summary cards + request table; preserves entered form fields on error |

---

## 2. Critical vs. Secondary vs. On-Demand Data Classification
- **Critical Data**: Paginated complaint queue rows (`/api/grievances`), assigned staff tasks (`/api/field-staff/tasks`), leave request rows (`/api/staff/leave`), and session context.
- **Secondary Data**: Dashboard KPI summaries, work distribution charts, reassignment history, notifications.
- **On-Demand Data**: Full complaint detail (`/api/grievances/[id]`), task evidence photos (`/api/field-staff/evidence/[id]`), interactive Leaflet maps (`TaskLocationModal` / `DepartmentMapView` dynamically imported with `ssr: false`).

---

## 3. Shared Loading System (`src/components/shared/LoadingSkeletons.tsx`)
Created reusable, dark-mode-compatible components matching SamadhanSetu's existing Tailwind tokens:
- `TableSkeleton` (`aria-busy="true"`, preserves table layout without layout shift)
- `DashboardCardSkeleton`
- `DetailPanelSkeleton`
- `InlineRefreshIndicator` (`role="status"`, `aria-live="polite"`, shown only during background refresh when rows already exist)
- `DataErrorState` (`role="alert"` with explicit `Retry` button)

---

## 4. Caching & Invalidation Verification
- **Client Cache (`src/lib/client-cache.ts`)**: `cachedFetchJson` deduplicates concurrent identical GETs via `inflightRequests` and caches responses per URL; `invalidateClientCache()` clears user-scoped caches on account switch (`syncSessionToServer` in `src/app/staff/page.tsx`).
- **Server Cache (`src/lib/server-cache.ts`)**: Scoped keys (`queue:list:...`, `leave:${userId}:...`, `analytics:${scopeTag}:...`, `auth:session:${userId}`) prevent cross-user leakage and are invalidated immediately on mutations via `invalidateAllOperationalCaches()` and `invalidateUserAuthCache()`.

---

## 5. Before-and-After Summary (Production `next start`)
- **Warm API Latency**: Reduced `/api/grievances?page=1&pageSize=15` from `479 ms` median (`1,056 ms` p95) → **`4 ms` p50 (`6 ms` p95)**; `/api/staff/leave` from `306 ms` (`9,366 ms` cold) → **`4 ms` p50 (`6 ms` p95, `450 ms` cold)**; `/api/profile` from `17 ms` (`1,231 ms` cold) → **`3 ms` p50 (`5 ms` p95)** across 50 samples with `0` errors.
- **Untested**: Simulated browser "Slow 3G" DevTools trace was not run in headless Chrome this turn.
