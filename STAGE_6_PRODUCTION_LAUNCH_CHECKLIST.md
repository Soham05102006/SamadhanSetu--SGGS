# Samadhan Setu — Stage 6 Final Production Launch Checklist

**Date:** 2026-12-25  
**Launch Recommendation:** **CONDITIONAL GO** *(Ready for controlled staging/production launch once the 3 pre-launch infrastructure conditions in Section 8 are applied.)*

---

## 1. Fixes Implemented & Files Changed
1. **Bounded Stale-While-Revalidate (`getCachedSWR`) + Cache Metrics (`src/lib/server-cache.ts`)**:
   - Added `getCachedSWR(key, freshTtlMs, staleTtlMs, loader)` with in-flight promise coalescing (`__samadhanCacheInflight`) so analytics cache-expiration boundaries (`5s` fresh, `25s` bounded stale) never block concurrent users on 8-query DB recomputations.
   - Added `invalidateCache` cleanup of matching `__samadhanCacheInflight` keys so mutations (complaint submission, status change, assignment) immediately clear both stored and in-flight entries and never serve stale post-mutation analytics.
   - Added `getCacheMetrics()` (`hits`, `staleHits`, `misses`, `invalidations`, `entries`, `hitRatePct`).
2. **Analytics SWR Integration (`src/lib/analytics-ai-service.ts`)**:
   - Switched `getRoleScopedAnalytics` from `getCachedAsync(..., 5_000)` to `getCachedSWR(cacheKey, 5_000, 25_000, ...)` while preserving strict role/department/category cache key isolation.
3. **Cache Observability (`src/app/api/health/route.ts`)**:
   - Exposed `cache: getCacheMetrics()` inside the `ADMIN` / `x-health-token`-protected diagnostics payload of `GET /api/health` (hidden from unauthenticated callers).

---

## 2. Before-and-After Analytics & Load Performance (`scripts/load-test.mjs`, `--warmup=12`, `--durationSec=15`, `--thinkMs=50`)

| Tier (VUs) | Stage 5 Before (RPS / p99 / Err%) | Stage 6 After SWR (RPS / p99 / Err%) | Total Requests |
|---:|---|---|---:|
| **25 VUs** | `102.8` RPS / `10,001 ms` / `1.13%` (25 timeouts) | **`204.0` RPS / `212 ms` / `0.00%`** | `3,084` |
| **50 VUs** | `160.2` RPS / `6,855 ms` / `0.00%` | **`264.1` RPS / `332 ms` / `0.00%`** | `4,030` |
| **100 VUs** | `251.2` RPS / `1,586 ms` / `0.00%` | **`277.0` RPS / `584 ms` / `0.00%`** | `4,235` |

- **Median (`p50`) & `p95` Latency (Stage 6)**:
  - `25` VUs: `p50=63 ms`, `p95=126 ms`
  - `50` VUs: `p50=130 ms`, `p95=192 ms`
  - `100` VUs: `p50=303 ms`, `p95=392 ms`

---

## 3. Isolated Soak Tests, DB Failure & Backup Restoration Status

| Requirement | Status | Details |
|---|---|---|
| **15s Sustained Mixed Load (25/50/100 VUs)** | **Verified** | `11,349` total requests, `0` errors (`0.00%`). |
| **15–30 Min Isolated Staging Soak Tests** | **Not tested** | Not executed locally against the shared remote Supabase `eu-west-1` pooler to avoid impacting shared dev/staging infrastructure; must be run on an isolated staging DB before high-traffic public launch. |
| **DB Failure & Recovery Simulation** | **Not tested** | Destructive network/DB outage injection was not run on the shared remote Supabase instance. Bounded `3,000 ms` readiness timeout (`/api/health/ready` → `503`) and transient retry handling (`isTransientConnectionError`) are verified in code. |
| **Backup & Restoration Drill** | **Partially verified** | Backup/PITR and monthly restore drill procedure are documented in `docs/PRODUCTION_SCALING_AND_SHARDING.md`, but an actual restore into an isolated Supabase branch/DB has not yet been executed. |

---

## 4. Production Security Checklist

| Security Control | Status | Verification |
|---|---|---|
| Strong `AUTH_SECRET` & HMAC-SHA256 signed cookies | **Verified** | `signSessionCookie` / `verifySessionCookie` with `timingSafeEqual` in `src/lib/auth.ts`; unsigned cookies rejected (`403`). |
| `HttpOnly`, `SameSite=Lax`, `Secure` (HTTPS) cookies | **Verified** | `getSessionCookieOptions` sets `httpOnly: true`, `sameSite: "lax"`, `secure: true` when `COOKIE_SECURE=true` or HTTPS. |
| Protected `HEALTH_CHECK_TOKEN` & non-leaky `/api/health` | **Verified** | Public `/api/health` returns only `{ ok, status, timestamp }`; pool/cache/memory metrics require `ADMIN` or `x-health-token`. |
| Demo userId switching disabled in production | **Verified** | `{ userId }` switching in `POST /api/session` returns `403` unless `ALLOW_DEMO_USERID_SWITCH=true`. |
| Server-side RBAC (Citizen / Officer / Dept / Admin) | **Verified** | `verify-stage4.mjs` confirmed `403` on all unauthorized cross-role and cross-department requests. |
| Auth rate limiting & no SQL/stack leaks | **Verified** | 5-attempt / 10-min login rate limiter in `POST /api/session`; generic error messages returned. |
| `STRICT_SESSION_CHECK=true` for multi-instance | **Verified** | Verified across `:3000` & `:3001` (`403` immediately after logout on sibling instance). |

---

## 5. Monitoring & Alerting Configuration
- **Liveness**: `GET /api/health/live` (zero DB queries, fast process check).
- **Readiness**: `GET /api/health/ready` (`1s` coalesced, `3s` bounded DB check; alert if non-`200` for > 15s).
- **Diagnostics**: `GET /api/health` (with `x-health-token`) exposes `dbLatencyMs`, `pool.{totalCount, idleCount, waitingCount}`, `cache.{hits, staleHits, misses, hitRatePct}`, and `memoryRssMb`.
- **Slow-Query Log**: Queries `> 500 ms` log `[pg slow query ...]` without parameter values or PII.

---

## 6. Final Regression Verification (`verify-stage4.mjs`)
- **Build & Type-check**: `npx.cmd tsc --noEmit` & `npm.cmd run build` passed (`64/64` static pages).
- **Citizen / Dept Officer / Category Officer / Admin**: All logins (`576–688 ms`), queues, maps, analytics, and reports returned `200`; unauthorized routes returned `403`.
- **Map GPS Integrity**: `823` total = `823` mapped (`12` `VERIFIED_GPS` exact + `811` `TALUKA_CENTROID`, `0` `UNAVAILABLE`).
- **Session Revocation**: `DELETE /api/session` immediately rejected old cookie reuse (`403`).

---

## 7. Remaining Risks & Pre-Launch Conditions (Required for **GO**)
1. **Co-locate App & Database Region**: Deploy Next.js in `eu-west-1` (matching `aws-1-eu-west-1.pooler.supabase.com`) or migrate Supabase to `ap-south-1` (Mumbai) to eliminate the `~308 ms` cross-region RTT.
2. **Production Environment Variables**: Set `AUTH_SECRET`, `COOKIE_SECURE=true`, `HEALTH_CHECK_TOKEN`, `STRICT_SESSION_CHECK=true` (if >1 instance without Redis), and `ALLOW_DEMO_USERID_SWITCH=false`.
3. **Isolated Staging Soak & Backup Restore Drill**: Execute the 15–30 min soak test and a full `pg_restore` verification into an isolated staging DB before public civic launch.
