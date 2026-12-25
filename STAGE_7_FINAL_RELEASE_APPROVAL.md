# Samadhan Setu — Stage 7 Final Release Approval

**Date:** 2026-12-25  
**Final Decision:** **CONDITIONAL GO**  
**Rationale:** All application-level functional, security, RBAC, email delivery, map GPS, multi-instance session consistency, and 15-second SWR load tests (`0.00%` error rate up to `100` VUs / `277` RPS) are **Verified**. Two infrastructure-level gates — (1) full 15–30 minute sustained soak tests on an isolated staging DB and (2) an actual `pg_restore` execution into an isolated staging DB — could not be executed in this local Windows environment (`pg_restore` is not installed locally and only the shared remote Supabase `eu-west-1` DB is provisioned) and remain mandatory pre-cutover checks in staging.

---

## 1. Staging Configuration Verified
- **Runtime**: Next.js 15.5.29 (`npm run build` → `64/64` static pages; `npx tsc --noEmit` → `0` errors).
- **Database**: Supabase PostgreSQL Transaction Pooler (`aws-1-eu-west-1.pooler.supabase.com:6543`), `pg.Pool` configurable via `PG_POOL_MIN`, `PG_POOL_MAX`, `PG_QUERY_TIMEOUT_MS`, `PG_STATEMENT_TIMEOUT_MS`.
- **Health Endpoints**: `/api/health/live` (zero-DB), `/api/health/ready` (`1s` coalesced, `3s` bounded DB check), `/api/health` (admin/`x-health-token`-gated diagnostics with `pool` & `cache` metrics).
- **Email Queue**: Asynchronous `email_notification_queue` verified with real Gmail SMTP delivery (`SENT`, `attempts: 1`).

## 2. Region Recommendation
- **Measured Latency (India → `eu-west-1` DB)**: App-to-DB RTT is `~308 ms` per uncached query (`567–1,433 ms` login depending on pool warmth; `292–308 ms` `/api/health/ready`).
- **Recommendation**:
  1. **Immediate Launch (Zero DB Migration)**: Deploy Next.js in **`eu-west-1`** (same region as Supabase) behind a global CDN edge (e.g. Vercel/Cloudflare) for static assets. App-to-DB RTT drops from `~308 ms` to `~2–5 ms`, eliminating multi-query waterfall delays on login, analytics, and complaint submission while CDN edge caching serves static/SSR shells rapidly to Indian citizens.
  2. **Post-Launch Optimization**: Schedule a planned maintenance migration of Supabase to **`ap-south-1` (Mumbai)** with co-located Next.js instances for lowest end-to-end citizen latency (`~20–40 ms`).

## 3. Sustained Load-Test Results (`scripts/load-test.mjs`)
- **Verified (15s bounded sustained `mixed` runs with `--warmup=12`, `--thinkMs=50`, SWR enabled)**:
  - **25 VUs**: `3,084` reqs, **`204.0` RPS**, `p50=63 ms`, `p95=126 ms`, `p99=212 ms`, **`0.00%` errors**
  - **50 VUs**: `4,030` reqs, **`264.1` RPS**, `p50=130 ms`, `p95=192 ms`, `p99=332 ms`, **`0.00%` errors**
  - **100 VUs**: `4,235` reqs, **`277.0` RPS**, `p50=303 ms`, `p95=392 ms`, `p99=584 ms`, **`0.00%` errors**
- **Not Tested Locally**: 15-minute (25/50 VUs) and 30-minute (100 VUs) continuous soak tests require an isolated staging database to avoid saturating the shared remote Supabase pooler.

## 4. Database Restoration Evidence
- **Status**: **Not executed locally** (`pg_restore` CLI is not installed on this Windows machine, and no separate isolated staging PostgreSQL database is provisioned).
- **Mandatory Pre-Cutover Staging Procedure**:
  ```bash
  pg_dump --format=custom --no-owner --no-privileges "$PROD_DATABASE_URL" -f samadhan_backup.dump
  pg_restore --clean --if-exists --no-owner --no-privileges -d "$STAGING_DATABASE_URL" samadhan_backup.dump
  ```
  Verify row counts (`grievances`, `users`, `staff_assignments`, `audit_events`, `email_notification_queue`), indexes, and `GET /api/health/ready` (`200`).

## 5. Functional Regression Results (Latest Run)
- **Citizen Workflow (`USR-CITIZEN-01`)**: Login `200`, My Grievances `200`, Profile `200`.
- **E2E Grievance Lifecycle (`GRV-00823`)**: Created (`201`) with exact GPS `(19.145, 77.319)`, updated to `In Progress` (`200`), resolved (`200`), citizen tracked (`status: Resolved`), `4` `audit_events` persisted, `2` Gmail SMTP emails `SENT`.
- **Departmental Officer (`USR-OFF-D001`)**: Login `200` (`567 ms`), Queue `200`, Map `200`, Analytics `200`, Reports `200`.
- **Category Officer (`USR-CAT-INFRA`)**: Login `200` (`582 ms`), Analytics `200`, Map `200`.
- **Super Admin (`USR-ADMIN-01`) & Map GPS**: Overview `200`; `823` total = `823` mapped (`12` `VERIFIED_GPS` + `811` `TALUKA_CENTROID`, `0` `UNAVAILABLE`).

## 6. Security Results
- **RBAC Enforcement**: Citizen → Staff/Admin `403`; Dept Officer `D001` → `D002` `403` & Admin `403`; Category Officer → Admin `403`.
- **Session & Cookie Security**: HMAC-SHA256 signed `HttpOnly` cookies; forged/unsigned cookies `403`; `DELETE /api/session` immediately revokes cookies (`403` on reuse); multi-instance `STRICT_SESSION_CHECK=true` verified across `:3000` and `:3001`.
- **Public Diagnostics**: `/api/health` hides `pool`, `cache`, and `memoryRssMb` unless `ADMIN` or `x-health-token` is provided.

## 7. Performance Summary
- `GET /api/session`: `7–15 ms` (cached) / `287–392 ms` (`STRICT_SESSION_CHECK=true` over EU-West-1)
- `GET /api/meta`: `7–11 ms` warm
- `GET /api/grievances?page=1&pageSize=15`: `7–16 ms` warm
- `GET /api/staff/analytics`: `6 ms` warm (bounded SWR `5s` fresh / `25s` stale)
- `GET /api/staff/map`: `10 ms` warm (`823` markers)

## 8. Unresolved Risks
1. **Isolated Staging Soak & `pg_restore` Drill**: Must be executed in an isolated staging DB before opening public traffic.
2. **Cross-Region RTT (`~308 ms`)**: Present until Next.js is deployed in `eu-west-1` or Supabase is moved to `ap-south-1`.
3. **Multi-Instance `analytics:*` Cache**: `server-cache.ts` is process-local; for >1 replica, add Redis if sub-5s cross-replica analytics consistency is required.

## 9. Deployment Instructions
1. Provision production hosting in `eu-west-1` (or `ap-south-1` with Mumbai DB).
2. Set required environment variables:
   - `DATABASE_URL` (Supabase Transaction Pooler port `6543`)
   - `AUTH_SECRET` (64+ char random hex, identical across all instances)
   - `COOKIE_SECURE=true`
   - `STRICT_SESSION_CHECK=true` (for multi-instance without Redis)
   - `HEALTH_CHECK_TOKEN` (strong random token for monitoring)
   - `ALLOW_DEMO_USERID_SWITCH=false`
   - `PG_POOL_MIN=3`, `PG_POOL_MAX=12`, `PG_QUERY_TIMEOUT_MS=15000`
3. Configure load-balancer liveness probe → `GET /api/health/live` and readiness probe → `GET /api/health/ready`.
4. Run `npm ci && npm run build && npm run start`.
5. Run smoke check on `/api/health/ready`, `/login`, and `/api/grievances?page=1&pageSize=15`.

## 10. Rollback Instructions
1. **Application Rollback**: Re-point load balancer / hosting alias to the previous verified container/build artifact (`git revert` or previous release tag) and restart instances.
2. **Database Rollback**: No destructive schema migrations were introduced in Stages 1–7; if needed, restore from the pre-deploy `pg_dump` snapshot (`samadhan_backup.dump`) or Supabase PITR into a new instance and update `DATABASE_URL`.
