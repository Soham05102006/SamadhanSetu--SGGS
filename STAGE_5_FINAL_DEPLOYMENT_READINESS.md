# Samadhan Setu — Stage 5 Final Deployment Readiness Report

**Date:** 2026-12-25  
**Environment:** Next.js 15.5.29 production build (`http://localhost:3000` + second instance `http://localhost:3001` with `STRICT_SESSION_CHECK=true`) connected to Supabase PostgreSQL Transaction Pooler (`aws-1-eu-west-1.pooler.supabase.com:6543`).

---

## 1. Readiness Classification Matrix

| Area | Status | Evidence & Notes |
|---|---|---|
| **Type-check & Production Build** | **Verified** | `npx.cmd tsc --noEmit` & `npm.cmd run build` exit `0` (`64/64` static pages). |
| **Multi-Instance Security & `STRICT_SESSION_CHECK=true`** | **Verified** | Tested across Instance A (`:3000`) & Instance B (`:3001`): login on A accepted on B (`386 ms` strict DB check vs `9–15 ms` cached on A); logout on A immediately rejected on B (`authenticated: false`, protected route `403`). |
| **Full E2E Grievance Workflow** | **Verified** | `GRV-00823` submitted by `USR-CITIZEN-01` with exact GPS (`19.145, 77.319`), updated to `In Progress` (`200`), resolved (`200`), tracked by citizen (`status: Resolved`, coords preserved), with all 4 `audit_events` recorded. |
| **Email Notification Delivery** | **Verified** | `email_notification_queue` for `GRV-00823` recorded real Gmail SMTP delivery: `REGISTERED` (`status: SENT`, `attempts: 1`, `provider_message_id` present) & `RESOLVED` (`status: SENT`, `attempts: 1`, `provider_message_id` present). |
| **Map GPS & DB Reconciliation** | **Verified** | `/api/staff/map` (`USR-ADMIN-01`): `819` total = `819` mapped (`8` `VERIFIED_GPS` + `811` `TALUKA_CENTROID`, `0` `UNAVAILABLE`), matching PostgreSQL counts and filter totals (`Bhokar: 62`, `In Progress: 233`). |
| **RBAC & Access Control** | **Verified** | Citizen → Staff/Admin `403`; Dept Officer `D001` → `D002` `403` & Admin `403`; Category Officer → Admin `403`; forged/unsigned/revoked cookies `403`. |
| **Sustained Load Testing (15–30 min)** | **Partially verified** | Executed 15–21s sustained `mixed` runs (9,565 total requests across 25, 50, 100 VUs; `0%` errors at 50 & 100 VUs, `1.13%` timeout rate at 25 VUs during analytics 5s TTL cold miss). Full 15–30 min runs were not executed locally against the shared remote Supabase EU-West-1 pooler. |
| **Live DB Failure Simulation** | **Not tested** | Network/Supabase outage injection was not run against the shared remote Supabase instance; bounded `3,000 ms` readiness timeout (`/api/health/ready` → `503`) and transient retry logic (`isTransientConnectionError`) were verified by code inspection and earlier timeout observations. |

---

## 2. Sustained Mixed Load-Test Results (`scripts/load-test.mjs`)

- **Endpoint Distribution (`mixed`)**: `16.7%` `/api/health/live`, `16.7%` `/api/meta`, `33.3%` `/api/grievances?page=1&pageSize=15`, `16.7%` `/api/staff/analytics`, `16.7%` `/api/staff/map` (`--warmup=12`, `--thinkMs=50`, `--timeoutMs=10000`).

| VUs | Total Req | Duration | RPS | Avg | p50 | p90 | p95 | p99 | Err % |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `25` | `2,213` | `21.52 s` | `102.8` | `179 ms` | `58 ms` | `86 ms` | `109 ms` | `10001 ms` | `1.13%` *(25 timeouts on 5s TTL expiry)* |
| `50` | `3,471` | `21.67 s` | `160.2` | `244 ms` | `151 ms` | `214 ms` | `247 ms` | `6855 ms` | `0.00%` |
| `100` | `3,881` | `15.45 s` | `251.2` | `342 ms` | `332 ms` | `391 ms` | `512 ms` | `1586 ms` | `0.00%` |

---

## 3. End-to-End Workflow & Email Delivery Verification (`GRV-00823`)
1. **Submission (`POST /api/grievances`)**: `201 Created`, `GRV-00823`, coordinates `(19.145, 77.319)` saved.
2. **Departmental Updates (`PATCH /api/grievances/GRV-00823`)**: `UPDATE_STATUS` (`In Progress`) → `200`, `RESOLVE` (`Resolved`) → `200`.
3. **Citizen Tracking (`GET /api/grievances/GRV-00823`)**: Returned `status: "Resolved"`, `latitude: 19.145`, `longitude: 77.319`.
4. **PostgreSQL `audit_events`**: `CITIZEN_CONFIRMED_SUBMISSION`, `AI_TRIAGED_AND_ROUTED`, `UPDATE_STATUS`, `RESOLVE`.
5. **PostgreSQL `email_notification_queue`**:
   - `REGISTERED` → `SENT` (`attempts: 1`, Gmail `provider_message_id`)
   - `RESOLVED` → `SENT` (`attempts: 1`, Gmail `provider_message_id`)

---

## 4. Remaining Limitations & Manual Attention Before Production Go-Live
1. **Database Region Latency (`~308 ms` RTT)**: Deploying Next.js in `eu-west-1` (same region as Supabase) or migrating Supabase to `ap-south-1` (Mumbai) is required to eliminate the `25`-VU cold-analytics timeout tail (`1.13%`) and bring uncached login/analytics below `200 ms`.
2. **Multi-Instance Cache**: Enable `STRICT_SESSION_CHECK=true` (measured `386–392 ms` per request over EU-West-1, `< 15 ms` once co-located) or add Redis when running multiple replicas behind a load balancer.
3. **Environment Secrets**: Configure production `AUTH_SECRET`, `COOKIE_SECURE=true`, `HEALTH_CHECK_TOKEN`, and `ALLOW_DEMO_USERID_SWITCH=false` before public launch.
4. **Full 15–30 Min Soak & Chaos Testing**: Execute the 15–30 minute sustained load and DB-failover tests in an isolated staging environment co-located with the target database region.
