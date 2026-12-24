# SamadhanSetu — Deployment & Operations Runbook

## 1. Build & Runtime Configuration
- **Framework:** Next.js `15.5.29` (App Router, Node.js runtime)
- **Package Manager:** `npm` (`package-lock.json`)
- **Install Command:** `npm ci`
- **Build Command:** `npm run build`
- **Start Command:** `npm run start`
- **CI Workflow:** `.github/workflows/ci.yml` runs `npm ci`, `npx tsc --noEmit`, `node scripts/test-cache-and-perf.mjs`, and `npm run build` on every push and PR to `main`.

## 2. Supabase PostgreSQL Connection Architecture
- All active runtime data access uses `getDb()` in `src/lib/db.ts` with a singleton `pg.Pool` (`max: 20`, `idleTimeoutMillis: 30000`, `keepAlive: true`) via `DATABASE_URL`.
- If `DATABASE_URL` is missing or unreachable, `getDb()` throws an explicit error (no SQLite fallback).
- **Region Latency Note:** The current Supabase pooler (`aws-1-eu-west-1.pooler.supabase.com`) is in EU West (Ireland). For lowest cold/uncached latency, host the Next.js server in `eu-west-1` or align the Supabase project region with the hosting region.

## 3. Caching & Invalidation Architecture
- **Server Cache (`src/lib/server-cache.ts`):** Process-local in-memory `Map` with TTLs and inflight deduplication (`getCachedAsync`).
  - Reference data (`departments`, `categories`): `300s`
  - Demo accounts: `120s`
  - Auth session & profile (`auth:session:*`, `auth:profile:*`, `auth:sessions:*`): `20–60s`
  - Role-scoped complaint queue (`queue:list:*`, `queue:kpi:*`): `15s`
  - Leave requests (`leave:*`): `20s`
  - Analytics (`analytics:*`, `admin:analytics:*`): `30s`
  - Note: In multi-instance serverless deployments, each instance maintains its own process-local cache; mutations invalidate all operational prefixes (`invalidateAllOperationalCaches()`) on the handling instance.
- **Client Cache (`src/lib/client-cache.ts`):** `cachedFetchJson` deduplicates concurrent GETs and clears on account switch/logout (`invalidateClientCache()`).

## 4. Database Migrations
1. Open the Supabase Dashboard → SQL Editor.
2. Execute `supabase/migrations/20261224_performance_indexes.sql` (`CREATE INDEX IF NOT EXISTS ...`).
3. Verify with: `SELECT indexname FROM pg_indexes WHERE tablename IN ('mock_notifications', 'mock_work_orders');`

## 5. Investigating Performance Regressions
1. Run `node scripts/test-cache-and-perf.mjs --live` against the target `BASE_URL` (e.g. `BASE_URL=https://your-app.example.com node scripts/test-cache-and-perf.mjs --live`).
2. Compare cold vs warm p50/p95 against `PERFORMANCE_TEST_RESULTS.md`.
3. Check if `DATABASE_URL` points to the pooler endpoint and whether hosting/DB regions are aligned.

## 6. Rollback
- Roll back to commit `591337c` (last known working release prior to this performance release) via the hosting provider's deployment history or `git revert <sha> && git push origin main`.
