# Samadhan Setu — Production Scaling, Caching, Backup & Sharding Guide

## 1. Redis Caching Evaluation (Phase 4)
At the current scale (~800–5,000 grievances, single or dual Node.js instances), PostgreSQL (Supabase) with composite indexes (`20261224_performance_indexes.sql`), a warmed `pg.Pool` (`min: 5, max: 20`), and `server-cache.ts` (`getCachedAsync`) handles reads in < 20 ms warm.
- **Not required locally**: Installing Redis locally adds operational overhead without solving a local bottleneck.
- **When to enable Redis in production**: When running >= 3 stateless application replicas behind a load balancer where shared cross-instance cache invalidation is needed for `meta:departments`, `meta:categories`, `meta:supported_cities`, and `analytics:*` aggregates.
- **Production Redis template**:
  - Set `REDIS_URL=rediss://...`
  - Cache only non-PII reference/aggregate keys (`meta:departments` TTL 300s, `meta:categories` TTL 300s, `meta:supported_cities` TTL 300s, `analytics:*` TTL 15s) with explicit key invalidation on writes.
  - Never cache `samadhan_session` secrets or unmasked citizen PII; fail open to PostgreSQL if Redis is unreachable.

## 2. Horizontal Scaling Readiness (Phase 5.1)
- **Stateless sessions**: `samadhan_session` cookies are HMAC-SHA256 signed (`AUTH_SECRET`) and `HttpOnly`; session revocation & activity state live in PostgreSQL `user_sessions`.
- **Load balancer**: Route round-robin or least-connections across identical Next.js instances with health checks on `GET /api/health` (`200` healthy, `503` degraded). Set `AUTH_SECRET` identically on all instances.
- **Background jobs**: `email_notification_queue` uses database-backed status/retry columns (`PENDING`, `SENT`, `FAILED`) so background workers can claim rows with `FOR UPDATE SKIP LOCKED` without duplicate delivery across instances.

## 3. Database Sharding Feasibility Assessment (Phase 5.2)
- **Current workload**: ~820 grievances, < 100 MB total database size, indexed point/page queries execute in < 5 ms in PostgreSQL.
- **Recommendation**: **Do NOT shard now.** PostgreSQL handles millions of rows cleanly with:
  1. Existing composite indexes (`department_id`, `category_id`, `broad_location_taluka`, `status`, `submission_date`).
  2. `PgBouncer` / Supabase Transaction Pooler for high concurrency (1,000+ concurrent users).
  3. Read replicas for heavy `/api/admin/analytics/detailed` and `/api/staff/reports` workloads.
- **Future partitioning strategy** (when > 5–10M rows): Native PostgreSQL declarative partitioning by `submission_date` (yearly/monthly range) or `city` list partitioning while keeping `grievance_id` globally unique and routing cross-city admin analytics through a read replica.

## 4. Backup & Restoration Verification (Phase 9)
- Enable automated daily Supabase PITR (Point-in-Time Recovery) + `pg_dump --format=custom` nightly snapshots to encrypted object storage.
- Monthly restore drill: restore latest snapshot into an isolated staging DB, run `SELECT count(*) FROM grievances;`, and verify `GET /api/health` returns `200`.
## 5. Database Region & Deployment Strategy (Stage 3, Priority 4)

Current measurement: connecting from local India (`ap-south-1` proximity) to `aws-1-eu-west-1.pooler.supabase.com:6543` incurs **`~308 ms` p50 RTT per uncached DB round-trip**.

| Factor | Option A: Deploy Next.js in EU-West-1 | Option B: Migrate DB to Mumbai (`ap-south-1`) |
|---|---|---|
| **App-to-DB RTT** | ~2–5 ms (same AWS region) | ~5–15 ms (if app is also in `ap-south-1`) |
| **Indian Citizen Browser RTT** | ~150–180 ms (TLS + CDN mitigates static/SSR) | ~20–40 ms (lowest end-to-end latency) |
| **Migration Complexity** | Zero DB migration; deploy Vercel/ECS/Fly in `eu-west-1` | Requires `pg_dump`/`pg_restore` + DNS/connection cutover |
| **Downtime** | Zero downtime | ~5–15 min maintenance window for final cutover |
| **Cost & Availability** | Same Supabase project; multi-AZ in `eu-west-1` | New Supabase project in `ap-south-1` |

**Recommendation**: For immediate zero-downtime launch, **Option A (deploy Next.js in `eu-west-1`)** eliminates the `308 ms` app-to-DB RTT instantly (`POST /api/session` drops from `~700 ms` to `< 100 ms`). Long-term for peak Indian citizen traffic, schedule **Option B** (both app + DB in `ap-south-1` Mumbai).

## 6. Environment-Specific `pg.Pool` Profiles (Stage 3, Priority 5)

| Environment | `PG_POOL_MIN` | `PG_POOL_MAX` | `PG_QUERY_TIMEOUT_MS` | Notes |
|---|---:|---:|---:|---|
| **Local Development** | `2` | `8` | `15000` | Prevents dev HMR from exhausting shared DB slots |
| **Single-Instance Staging** | `3` | `15` | `15000` | Matches Supabase Transaction Pooler (`6543`) safely |
| **Multi-Instance Prod (4 instances)** | `3` | `12` | `15000` | `4 × 12 = 48` max pooled clients, well within Supabase Pooler limits |

- **Load-balancer health checks**: Point liveness probes to `GET /api/health/live` (zero DB queries), readiness probes to `GET /api/health/ready` (bounded 3s DB check), and authorized monitoring dashboards to `GET /api/health` (with `x-health-token` or `ADMIN` session).
