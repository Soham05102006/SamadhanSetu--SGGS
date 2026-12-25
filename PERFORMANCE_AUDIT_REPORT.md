# Samadhan Setu — Performance & Scalability Audit Report

**Audit Date:** 2026-12-25  
**Target:** Samadhan Setu (Next.js 15.5.31, React 19, TypeScript, Supabase PostgreSQL via `pg.Pool`)  
**Decision:** **CONDITIONALLY READY**

---

## 1. Architecture & Bottleneck Summary

| Layer | Observed State | Bottleneck / Finding | Severity |
|---|---|---|---|
| **Database (`pg.Pool` + Supabase)** | Singleton `pg.Pool` (`min: 5` prod, `max: 15`, `idleTimeoutMillis: 120000`, `query_timeout: 15000`, `statement_timeout: 15000`). | Map coordinate query (`latitude IS NOT NULL AND longitude IS NOT NULL AND is_quarantined = 0`) performed a **Seq Scan (25.849 ms)**; Citizen Queue lacked composite `(citizen_user_id, is_quarantined, submission_date DESC)` index. | High (at 100k+ rows) |
| **Search (`ILIKE '%term%'`)** | Parameterized `ILIKE` across `grievance_id`, `complaint_text`, `broad_location_locality`. | Measured **18.825 ms** (pre-index) / **0.485 ms** (post-index) at 825 rows; without `pg_trgm` GIN indexes, substring `ILIKE` will degrade linearly at 100,000+ rows. | Medium (at 100k+ rows) |
| **Single-Instance Compute** | Next.js 15.5.31 production server (`npm run start`) on Windows. | Single Node.js event loop saturates at **~230–246 RPS** (`p95 = 239 ms` at 50 VUs, `588 ms` at 100 VUs, `1152 ms` at 250 VUs, `2218 ms` at 500 VUs, `0%` errors). | High (for >100 VUs/instance) |
| **Multi-Instance State** | In-memory rate-limit maps (`/api/session`, `/api/grievances`) and process-local cache (`server-cache.ts`). | Process-local rate limits and caches are not shared across multiple Node.js instances behind a load balancer. | Medium |
| **Frontend Bundles** | `next build` (`64/64` static pages). | Shared First Load JS is **103 kB**; largest dynamic pages are `/citizen` (**200 kB**) and `/staff` (**185 kB**). | Low |

---

## 2. Dataset & Concurrency Distinction
- **Measured Database Volume:** **825** grievance rows, **38** users, **313** `user_sessions`, **884** `audit_events`, **52** `email_messages`, **5** `officer_leave_requests`, **3** `staff_tasks`.
- **10,000 / 100,000 Synthetic Records:** Not inserted into the shared Supabase PostgreSQL database to avoid polluting active citizen/demo records; must be executed in an isolated staging database.
- **Measured Concurrency:** Verified up to **500 concurrent VUs** on a single Next.js instance (`0%` errors across `12,380` total requests).
