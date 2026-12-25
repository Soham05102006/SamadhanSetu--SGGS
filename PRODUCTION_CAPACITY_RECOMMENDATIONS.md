# Samadhan Setu — Production Capacity & Scaling Recommendations

**Decision:** **CONDITIONALLY READY**

---

## 1. Verified Capacity Envelope
- **Single-Instance Capacity:** Up to **~80–100 concurrent users** (`~220–246 RPS`, `p95 <= 588 ms`, `0.00%` errors).
- **500 Concurrent Users (Single Instance):** Completes with **0.00% errors**, but `p95` rises to **2,218 ms** due to Node.js event-loop saturation.
- **Database Volume Tested:** **825** grievance records (`< 0.5 ms` query execution).

## 2. Scaling Architecture for 500–1,000+ Concurrent Users
1. **Horizontal App Scaling:** Deploy **4–5 stateless Next.js instances** behind a load balancer / reverse proxy (`~240 RPS/instance` = `~1,000–1,200 RPS` total capacity, keeping `p95 < 500 ms`).
2. **Database Pool Sizing:** With `PG_POOL_MAX=15` per instance and 5 instances (`75` max connections), ensure Supabase Transaction Pooler (`pgbouncer`) is used so connection limits are not exhausted.
3. **Shared Rate Limiting & Cache:** Move per-instance rate-limit maps (`/api/session`, `/api/grievances`) and cross-instance invalidation to Redis or WAF/edge rate limiting.
4. **Isolated 100,000-Row Staging Soak Test:** Run a 100,000-record synthetic dataset test (with `pg_trgm` enabled) in an isolated staging database before unrestricted public launch.
