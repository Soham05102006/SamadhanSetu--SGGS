# Samadhan Setu — Staging Deployment Architecture & Readiness Report

**Date:** 2026-12-25  
**Status:** **Ready for Staging Deployment / Not Yet Approved for Unrestricted Public Production**

---

## 1. Recommended Staging / Initial Production Architecture
- **Edge / Reverse Proxy:** Dedicated managed load balancer / reverse proxy (ALB / Nginx / Caddy) with HTTPS TLS termination and `/api/health/ready` readiness checks (`/api/health/live` for liveness).
- **Application Tier (Baseline: 3 Instances):** Three stateless Next.js 15.5.31 production instances (`432.7 RPS` realistic 500-VU baseline in local tests; optimal count must be validated on actual staging hardware).
- **Shared State Tier:** Managed Redis (`UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN`) for sub-millisecond cross-instance session revocation and distributed rate limiting (PostgreSQL `rate_limits` active as built-in fallback).
- **Database Tier:** Supabase PostgreSQL via Transaction Pooler (`PG_POOL_MAX=4–6` per instance) hosted in **`ap-south-1` (Mumbai)** co-located with Indian application instances to eliminate the 297–710 ms cross-region `eu-west-1` RTT.

## 2. Remaining Staging & Pre-Production Verification Gates
- [ ] Deploy to staging hosting infrastructure in `ap-south-1` and repeat 100 / 250 / 500 / 1,000 VU tests.
- [ ] Run a 15–30 minute sustained soak test monitoring CPU, RSS/heap, event-loop delay, DB connections, and Redis latency.
- [ ] Enforce mandatory MFA for `ADMIN` and officer accounts.
- [ ] Disable/rotate seeded demo credentials (`src/lib/demo-credentials.ts`).
- [ ] Set strong `SESSION_SECRET`, `ALLOWED_ORIGINS`, HTTPS cookies, and verify DB backup/restore.
- [ ] Schedule `next@16.5.3` upgrade to clear the remaining 2 `postcss` advisories.
