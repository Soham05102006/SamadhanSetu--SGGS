# Samadhan Setu — Stage 4 Production Readiness, Load Testing & Scalability Report

**Date:** 2026-12-25  
**Target Environment:** Next.js 15.5.29 production server (`http://localhost:3000`) + Supabase PostgreSQL Transaction Pooler (`aws-1-eu-west-1.pooler.supabase.com:6543`)

---

## 1. Issues Discovered
1. **Inconsistent Stage 3 Load-Test Curve (`30.5 -> 177.1 -> 40.1 -> 199.2` RPS)**: `scripts/load-test.mjs` had no warm-up phase, used fixed request counts instead of fixed duration, and had no request timeouts. At 50 VUs, `/api/staff/analytics`'s 5-second cache TTL expired mid-run, causing cold-cache spikes.
2. **`/api/health/ready` 12% Timeout Rate at 25 VUs**: Diagnostic profiling (`diag-pool.mjs`) revealed that establishing a new TLS + PostgreSQL connection to Supabase `eu-west-1` takes **`2,460–2,765 ms`**, whereas warm `SELECT 1` takes **`306–308 ms`**. Concurrent readiness probes triggered lazy pool expansion beyond `3,000 ms`.
3. **Cross-Instance Session Revocation Window**: `auth:ses_status:*` in `src/lib/auth.ts` had a hardcoded 15-second process-local TTL. Without Redis or configurable strict mode, a session revoked on Instance A could remain valid on Instance B for up to 15 seconds.

## 2. Root Causes
- **Connection Acquisition vs Query Latency**: `pg.Pool` opened connections lazily (`min` was not pre-opened by `warmDb()`), causing `pool.connect()` to pay a ~2.5s cross-region TLS handshake during sudden 25-VU bursts.
- **Unbounded Readiness Probe Burst**: `/api/health/ready` executed an uncoalesced `SELECT 1` on every concurrent probe.
- **Cross-Region Database RTT**: India-to-`eu-west-1` network RTT is `~308 ms` per uncached DB round-trip (`698–1,619 ms` for password login depending on pool warmth).

## 3. Fixes Implemented
1. **Pool Pre-Warming (`src/lib/db.ts`)**: Updated `warmDb()` to pre-open `PG_POOL_MIN` connections on server startup (`instrumentation.ts`) instead of only 1 connection.
2. **Coalesced Readiness Check (`src/app/api/health/ready/route.ts`)**: Added 1-second in-flight coalescing (`getCachedAsync("health:ready", 1000, ...)`) with the same `3,000 ms` bounded DB timeout so probe bursts do not stampede `pg.Pool`.
3. **Configurable Session Status TTL (`src/lib/auth.ts`)**: Added `STRICT_SESSION_CHECK=true` / `SESSION_STATUS_CACHE_TTL_MS` so multi-instance deployments without Redis can enforce `0 ms` revocation lag directly against PostgreSQL `user_sessions`.
4. **Controlled Load-Testing Harness (`scripts/load-test.mjs`)**: Added `--warmup=N`, `--durationSec=S`, `--timeoutMs=N`, deterministic 6-slot `mixed` distribution, and explicit `cold` vs `warm` cache reporting.

## 4. Files Changed
- `src/lib/db.ts` (`warmDb()` pre-opens `min` connections; configurable `PG_POOL_*` timeouts)
- `src/app/api/health/ready/route.ts` (1s coalesced bounded DB readiness check)
- `src/lib/auth.ts` (`STRICT_SESSION_CHECK` / `SESSION_STATUS_CACHE_TTL_MS` configuration)
- `scripts/load-test.mjs` (warm-up, fixed-duration, timeout-aware multi-scenario suite)
- `STAGE_4_PRODUCTION_READINESS_REPORT.md` (this report)

## 5. Database Changes
- No schema changes, no deleted records, and no modified historical complaint coordinates. All `819` non-quarantined grievances remain intact.

## 6. Before-and-After Measurements

| Metric | Stage 3 Before | Stage 4 After |
|---|---:|---:|
| `/api/health/ready` @ 25 VUs (err %) | `12%` (`p95=3092ms`) | **`0%` (`p95=152ms`, `184.4` RPS)** |
| `pg.Pool` warm `SELECT 1` | `308 ms` | `306–308 ms` *(EU-West-1 RTT)* |
| `pg.Pool` cold connection open | `2,460–2,765 ms` | Pre-warmed at boot via `warmDb()` |

## 7. Controlled Warm-Cache Load-Test Results (`scripts/load-test.mjs`, `--warmup=12`, `--durationSec=4`, `--thinkMs=50`)

| Scenario | VUs | Requests | RPS | Avg | p50 | p90 | p95 | p99 | Err % |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `ready` (`warmup=2`) | `25` | `100` | `184.4` | `121 ms` | `129 ms` | `144 ms` | `152 ms` | `163 ms` | `0%` |
| `mixed` (`warm`) | `10` | `607` | `149.8` | `14 ms` | `13 ms` | `21 ms` | `25 ms` | `45 ms` | `0%` |
| `mixed` (`warm`) | `25` | `780` | `190.1` | `78 ms` | `64 ms` | `103 ms` | `133 ms` | `309 ms` | `0%` |
| `mixed` (`warm`) | `50` | `1027` | `241.9` | `149 ms` | `146 ms` | `175 ms` | `205 ms` | `227 ms` | `0%` |
| `mixed` (`warm`) | `100` | `1119` | `255.8` | `321 ms` | `326 ms` | `358 ms` | `363 ms` | `397 ms` | `0%` |

## 8. Map GPS Accuracy, Security & Regression Results (`verify-stage4.mjs`)
- **Map GPS Audit (`/api/staff/map` as `USR-ADMIN-01`)**:
  - Total authorized complaints in DB: **`819`**
  - Total mapped markers returned: **`819`**
  - Exact stored GPS (`VERIFIED_GPS`): **`8`**
  - Approximate taluka-centroid derived (`TALUKA_CENTROID`): **`811`**
  - Records without coordinates (`UNAVAILABLE`): **`0`**
- **Workflow & RBAC Regression**:
  - Citizen (`USR-CITIZEN-01`): Login `200`, My Grievances `200`, Profile `200`, Staff Analytics **`403`**, Admin Analytics **`403`**.
  - Departmental Officer (`USR-OFF-D001`): Queue/Map/Analytics/Reports `200`, Cross-Dept `D002` **`403`**, Admin Users **`403`**.
  - Category Grievance Officer (`USR-CAT-INFRA`): Analytics/Map `200` (`698 ms` login), Admin Officers **`403`**.
  - Super Admin (`USR-ADMIN-01`): Login `200`, Overview `200`.
  - Logout Revocation (`DELETE /api/session`): Reusing revoked cookie on `/api/staff/analytics` returned **`403`**.
- **Type-Check & Production Build**: `npx.cmd tsc --noEmit` and `npm.cmd run build` passed (`64/64` static pages).

## 9. Remaining Production Risks
1. **Cross-Region Database Latency (`~308 ms` RTT)**: Uncached DB operations (login, cold analytics, complaint submission) are bounded by the network distance from India to `aws-1-eu-west-1.pooler.supabase.com`.
2. **Multi-Instance Cache Synchronization**: `server-cache.ts` is process-local. With >1 app instance, either set `STRICT_SESSION_CHECK=true` (zero revocation window) or introduce Redis for shared `auth:ses_status:*` and `analytics:*` invalidation.
3. **250–500 VU Tiers**: Not executed locally against the shared remote Supabase pooler to avoid external pooler saturation.

## 10. Deployment Recommendations
1. **Region Alignment**: Deploy Next.js in `eu-west-1` immediately (zero DB migration, cuts app-to-DB RTT from `308 ms` to `~2–5 ms`), or plan a scheduled maintenance migration of Supabase to `ap-south-1` (Mumbai) for optimal end-to-end Indian citizen latency.
2. **Environment Configuration**: Set identical `AUTH_SECRET`, `COOKIE_SECURE=true`, `HEALTH_CHECK_TOKEN`, and `PG_POOL_MIN=3` / `PG_POOL_MAX=12` per replica (`4 × 12 = 48` max connections).
3. **Load-Balancer Probes**: Point liveness to `GET /api/health/live` and readiness to `GET /api/health/ready`.
