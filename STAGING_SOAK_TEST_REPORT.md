# Samadhan Setu — Staging Soak Test Report

**Date:** 2026-12-25  
**Status:** **NOT EXECUTED ON CLOUD STAGING INFRASTRUCTURE (Localhost Benchmarks Only)**

---

## 1. Local Benchmarks Completed (Up to Phase 4)
- **Single-Instance Mixed Load (10–1,000 VUs, 10–13.5s bursts):** `0.00%` errors across all levels; `p95 = 67 ms` (10 VUs), `239 ms` (50 VUs), `588 ms` (100 VUs), `1,152 ms` (250 VUs), `2,218–3,465 ms` (500 VUs), `4,006 ms` (750 VUs), `5,897 ms` (1,000 VUs).
- **3-Instance Realistic 500 VUs (`THINK_MS=500`):** `432.7 RPS`, `p50: 454 ms`, `p95: 1,403 ms`, `0.00%` errors.
- **100,000-Row Isolated Schema Benchmark:** `0.041–2.563 ms` indexed query execution.

## 2. Unverified Staging Gates (Required Before Public Production)
- [ ] Deploy to India-region (`ap-south-1`) staging hosting + managed Redis + dedicated ALB/Nginx + `ap-south-1` Supabase PostgreSQL.
- [ ] Run **15–30 minute sustained soak test** at 100 / 250 / 500 / 1,000 VUs monitoring CPU, RSS/heap, event-loop delay, DB pool, and Redis latency.
- [ ] Run high-concurrency simultaneous complaint update & duplicate notification stress tests on staging.
