# Samadhan Setu — Progressive Load Test Results

**Execution Date:** 2026-12-25  
**Target:** Single Next.js 15.5.31 production server (`npm run start`) on `http://localhost:3000`  
**Tool:** `scripts/load-test.mjs` (`--scenario=mixed --durationSec=10 --warmup=15`)  
**Dataset Size During Test:** `825` grievances in Supabase PostgreSQL (warm cache)

---

## Progressive Concurrency Results (10 to 500 Concurrent VUs)

| Concurrent VUs | Duration (s) | Total Requests | RPS | Avg (ms) | p50 (ms) | p90 (ms) | p95 (ms) | p99 (ms) | Errors | Error Rate |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **10** | 10.03 | 2,072 | 206.5 | 48 | 46 | 62 | 67 | 85 | 0 | 0.00% |
| **50** | 10.29 | 2,392 | 232.6 | 212 | 212 | 232 | 239 | 270 | 0 | 0.00% |
| **100** | 10.53 | 2,326 | 220.9 | 441 | 415 | 569 | 588 | 778 | 0 | 0.00% |
| **250** | 11.01 | 2,709 | 246.1 | 966 | 961 | 1,089 | 1,152 | 1,918 | 0 | 0.00% |
| **500** | 11.85 | 2,881 | 243.2 | 1,892 | 1,927 | 2,197 | 2,218 | 3,300 | 0 | 0.00% |

---

## Key Observations
1. **Zero Failures Under Load:** Across **12,380 requests** up to **500 concurrent VUs**, `errCount = 0` (`0.00%` error rate) and zero database pool exhaustion occurred.
2. **Single-Instance Throughput Ceiling:** Throughput plateaus at **~230–246 RPS** on a single Node.js instance; beyond ~80–100 VUs, event-loop queuing increases p95 latency (`588 ms` at 100 VUs, `1,152 ms` at 250 VUs, `2,218 ms` at 500 VUs).
3. **1,000 VUs & 100k Records:** Not executed on this single-node local environment / shared 825-row Supabase DB; requires multi-instance horizontal scaling and an isolated staging DB for 100,000-row soak testing.
