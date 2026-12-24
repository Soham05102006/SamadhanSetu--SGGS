# SamadhanSetu — Performance Engineering Checklist

Use this checklist whenever adding or modifying pages, API routes, or database queries so we do not reintroduce slow loads or duplicate requests.

## 1. Database & Queries
- [ ] Reuse `getDb()` from `src/lib/db.ts` (never create new `pg.Pool` instances per request).
- [ ] Execute independent SQL queries concurrently with `Promise.all([...])` instead of sequential `await`s.
- [ ] Never run full-table aggregations (`COUNT`, `SUM`, `AVG`) on every page/filter click if a short-lived scoped server cache (`getCachedAsync`) can hold KPI summaries.
- [ ] Use explicit column lists instead of `SELECT *` on wide tables, and paginate all list endpoints (`LIMIT` / `OFFSET`).
- [ ] Add composite indexes in `src/lib/db.ts` when introducing new `WHERE` + `ORDER BY` patterns.

## 2. Server-Side Caching & Auth
- [ ] Use `getCachedAsync(key, ttlMs, loader)` from `src/lib/server-cache.ts` for read-heavy reference data and role-scoped aggregates.
- [ ] Always include user/role/scope tags in cache keys when data is role-scoped or user-specific; never share PII across users.
- [ ] Call `invalidateAllOperationalCaches()`, `invalidateReferenceCaches()`, or `invalidateUserAuthCache(userId, sessionId)` after mutations.
- [ ] Never block API responses on non-critical telemetry writes (e.g., `last_active_at` updates).

## 3. Client-Side Data Fetching & Navigation
- [ ] Use `cachedFetchJson(url, ttlMs)` and `useDebouncedValue` from `src/lib/client-cache.ts` for read requests in client portals.
- [ ] Call `invalidateClientCache()` on logout and account switching.
- [ ] Do not trigger `loadTasks` / `loadQueue` effects when switching to unrelated tabs (`profile`, `sessions`, `leave`).
- [ ] Use Next.js `<Link>` / client state instead of `window.location.href` for internal navigation.
- [ ] Keep heavy visualization components (`Leaflet` maps, 3D/AI panels) dynamically imported with `ssr: false`.
