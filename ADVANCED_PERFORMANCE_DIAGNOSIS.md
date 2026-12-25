# Samadhan Setu — Phase 1 Advanced Performance Diagnosis

**Date:** 2026-12-25  
**Target:** Single Next.js 15.5.31 production server (`npm run start`) on `http://localhost:3000` + Supabase PostgreSQL (`pg.Pool`)

---

## 1. What `scripts/load-test.mjs` Actually Tests
- **Virtual User Loop (`THINK_MS = 0`):** Each VU runs in a tight `while (true)` loop with **0 ms think time**, firing the next request immediately when the previous one finishes. Thus, 1,000 VUs represent 1,000 saturated concurrent sockets rather than 1,000 human users clicking every few seconds.
- **Mixed Workload Distribution (`mixedPool`):** `1/6` `/api/health/live`, `1/6` `/api/meta`, `2/6` `/api/grievances?page=1&pageSize=15`, `1/6` `/api/staff/analytics`, `1/6` `/api/staff/map` (login `POST /api/session` runs once before the loop).

---

## 2. Single-Endpoint & Telemetry Measurements

| Endpoint | Concurrency | Runs | Payload (KB) | RPS | p50 (ms) | p95 (ms) | p99 (ms) | Errors |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `GET /api/health/live` (0 DB queries) | 50 | 300 | 0.1 | **242.7** | 196 | 244 | 301 | 0 |
| `GET /api/meta` | 50 | 300 | 29.0 | **266.2** | 184 | 206 | 208 | 0 |
| `GET /api/grievances?page=1&pageSize=15` | 50 | 300 | 39.1 | **238.1** | 202 | 225 | 228 | 0 |
| `GET /api/staff/analytics` | 50 | 300 | 5.5 | **280.2** | 172 | 194 | 196 | 0 |
| `GET /api/staff/map` | 50 | 300 | **155.8** | **159.0** | 317 | 368 | 373 | 0 |
| `GET /api/grievances/my` | 50 | 300 | 19.7 | **296.4** | 169 | 178 | 181 | 0 |
| `GET /api/citizen/profile` | 50 | 300 | 19.3 | **284.6** | 168 | 198 | 200 | 0 |
| `POST /api/session` (Login) | 5 | 10 | 0.2 | **2.9** | **1,432** | **2,968** | **2,968** | 0 |

### Server Health Telemetry (`GET /api/health` before vs. after 2,110-request burst)
- **Database Pool:** `totalCount: 5 → 8`, `idleCount: 4 → 8`, **`waitingCount: 0`** (no pool contention).
- **Server Cache:** `hits: 21,651 → 27,097`, `misses: 21 → 32` (**`99.9%` hit rate**).
- **Uncached DB RTT (`dbLatencyMs`):** **`297 ms` (before) / `710 ms` (after)** to Supabase `aws-1-eu-west-1`.
- **Memory RSS:** **`61 MB` → `261 MB`**.

---

## 3. Ranked Bottlenecks (Proven by Measurement)

1. **Rank 1 — Single-Process Next.js Request Pipeline Ceiling (~242–296 RPS):**  
   `/api/health/live` performs **zero DB queries** and returns **0.1 KB**, yet caps at **242.7 RPS (`p50 = 196 ms`)** at 50 concurrent callers — matching the ~225–248 RPS ceiling of the mixed workload. This proves the 500–1,000 VU latency spike (`3.47s–5.90s p95`) is **single-process Node.js + Next.js App Router/middleware CPU saturation**, not PostgreSQL pool exhaustion (`waitingCount = 0`).
2. **Rank 2 — Uncached Supabase Cross-Region Network RTT on Writes/Login (`297–710 ms` per round trip):**  
   `POST /api/session` averages `p50 = 1,432 ms` (`p95 = 2,968 ms`) because it executes uncached sequential round trips (`user lookup + staff assignment + session INSERT + audit INSERT`) across regions (`eu-west-1`).
3. **Rank 3 — Heavy `/api/staff/map` JSON Payload (`155.8 KB`):**  
   Nearly 4× larger than `/api/grievances` (`39.1 KB`), reducing map throughput to **159.0 RPS** (`p95 = 368 ms` at 50 VUs) due to JSON serialization and transfer overhead.
4. **Rank 4 — Memory Growth Under Burst (`61 MB → 261 MB` RSS):**  
   Must be monitored over a 15–30 minute sustained soak test to confirm V8 garbage collection stabilizes without leaking.
