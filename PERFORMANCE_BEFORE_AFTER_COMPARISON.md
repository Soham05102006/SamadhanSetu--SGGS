# Samadhan Setu — Performance Before / After Comparison

**Date:** 2026-12-25  
**Current Decision:** **CONDITIONALLY READY** (Staging Ready / Not Yet Approved for Unrestricted Public Production)

---

## 1. Phase 2 Application Optimization Comparison

| Metric | Before (Phase 1) | After (Phase 2) | Change |
|---|---:|---:|---|
| `GET /api/staff/map` Payload Size | `155.8 KB` | **`85.7 KB`** | **-45.0%** |
| `POST /api/session` Login `p50` | `1,432 ms` | **`823 ms`** | **-42.5%** |
| Security & Regression Suite | `26/26` | **`26/26`** | Preserved |
| Production Build (`tsc` + `next build`) | `0` errors (`64/64`) | **`0` errors (`64/64`)** | Preserved |

---

## 2. Phase 3 Realistic 500-VU Cluster Comparison (`THINK_MS = 500`)

| Configuration | RPS | p50 (ms) | p95 (ms) | Errors | Pool Wait |
|---|---:|---:|---:|---:|---:|
| **1 Instance** | 255.9 | 1,165 | 2,578 | 0.40% | 0 |
| **2 Instances** | 360.3 | 714 | **1,294** | **0.00%** | 0 |
| **3 Instances** | **432.7** | **454** | 1,403 | **0.00%** | 0 |

---

## 3. Recommended Production Architecture & Remaining Blockers
- **Recommended Architecture:** **3–4 stateless Next.js instances** behind a native load balancer (Nginx/ALB), connected via **Supabase Transaction Pooler** (`PG_POOL_MAX=4–6` per instance) in the **same AWS region (`ap-south-1` Mumbai)** as Indian users to eliminate the 297–710 ms cross-region `eu-west-1` RTT.
- **Mandatory Shared State Before Multi-Instance Launch:** Move `auth:ses_status:*` revocation and login/submission rate limits to **Redis** so logout on Instance 1 invalidates Instance 2 immediately.
- **Remaining Security Blockers:** Privileged MFA (`ADMIN` / officers), removing/rotating seeded demo credentials (`src/lib/demo-credentials.ts`), and scheduling `next@16.5.3` upgrade for the remaining `postcss` advisories.
- **Remaining Verification Gate:** 15–30 minute sustained soak test on actual staging hosting infrastructure.
