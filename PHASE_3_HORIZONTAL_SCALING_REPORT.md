# Samadhan Setu — Phase 3 Horizontal Scaling Report

**Date:** 2026-12-25  
**Setup:** 1 to 5 Next.js 15.5.31 production workers (`PORT=3001..3005`, `PG_POOL_MIN=1`, `PG_POOL_MAX=4` per worker) behind an in-process Node.js round-robin HTTP proxy (`127.0.0.1:3010`) on Windows.

---

## 1. Progressive Cluster Scaling Measurements (500 Concurrent VUs)

### A. Realistic Workload (`500 VUs`, `THINK_MS = 500`, 10s)

| Instances | Total Req | RPS | p50 (ms) | p95 (ms) | p99 (ms) | Error Rate | Total RSS (MB) | Total Heap (MB) | Total Pool Conns | Pool Wait |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **1** | 3,024 | 255.9 | 1,165 | 2,578 | 6,458 | 0.40% | 440 | 270 | 4 | 0 |
| **2** | 4,183 | 360.3 | 714 | **1,294** | **1,361** | **0.00%** | 847 | 413 | 8 | 0 |
| **3** | 5,023 | **432.7** | **454** | 1,403 | 1,536 | **0.00%** | 952 | 466 | 12 | 0 |
| **4** | 4,620 | 386.0 | 509 | 1,855 | 3,319 | 0.00% | 1,261 | 638 | 16 | 0 |
| **5** | 4,683 | 438.6 | 390 | 1,356 | 1,945 | **66.65%** | — | — | — | — |

### B. Saturation Workload (`500 VUs`, `THINK_MS = 0`, 10s via Node.js HTTP Proxy)

| Instances | Total Req | RPS | p50 (ms) | p95 (ms) | p99 (ms) | Error Rate |
|---:|---:|---:|---:|---:|---:|---:|
| **1** | 5,805 | 490.1 | 249 | 2,704 | 8,045 | 58.16% |
| **2** | 4,817 | 424.9 | 1,005 | 2,658 | 4,678 | 30.18% |
| **3** | 5,474 | 479.9 | 845 | 2,123 | 3,908 | 25.98% |
| **4** | 3,782 | 335.8 | 1,192 | 3,991 | 4,498 | 38.76% |
| **5** | 3,882 | 363.6 | 1,058 | 4,024 | 5,192 | 79.08% |

*Note on `THINK_MS=0` proxy errors:* Direct single-instance testing on port `3000` achieved `0.00%` errors up to 1,000 VUs (`phase1`/`stage7`). The `25–79%` errors in `sat500` above came from our single-host Node.js `http.request` proxy saturating Windows ephemeral loopback sockets/CPU when proxying 500 tight-loop connections. Production deployments must use a dedicated native reverse proxy (Nginx/Envoy/ALB) on separate compute nodes.

---

## 2. Cross-Instance Authentication & Revocation Verification

| Check | 2 Instances | 3 Instances | 4 Instances |
|---|---|---|---|
| Login on Instance 1 → valid on Instance 2 | `true` | `true` | `true` |
| Logout (`DELETE /api/session`) on Instance 1 → immediately rejected on Instance 2? | **NO (`true` still accepted)** | **NO (`true` still accepted)** | **NO (`true` still accepted)** |

**Critical Finding:** Because `auth:ses_status:*` is cached in process-local memory for `15,000 ms`, a session revoked on Instance 1 remains accepted on Instance 2 for up to **15 seconds**. Before deploying multiple instances in production, session revocation and rate limiting MUST be backed by a shared store (e.g., Redis) or the 15s process-local `auth:ses_status:*` cache must be removed.
