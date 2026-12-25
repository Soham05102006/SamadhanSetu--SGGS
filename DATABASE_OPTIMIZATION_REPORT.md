# Samadhan Setu — Database Optimization Report

**Date:** 2026-12-25  
**Engine:** Supabase PostgreSQL (via `pg.Pool`, singleton `globalThis.__samadhanPgPool`)  
**Migration File:** `supabase/migrations/20261224_performance_indexes.sql`

---

## 1. Connection Pool Configuration (`src/lib/db.ts`)
- `min`: `5` (production) / `2` (dev)
- `max`: `15`
- `idleTimeoutMillis`: `120,000`
- `connectionTimeoutMillis`: `15,000`
- `query_timeout` / `statement_timeout`: `15,000`
- `keepAlive`: `true` (`10,000 ms`)

## 2. `EXPLAIN (ANALYZE, BUFFERS)` Before vs. After (825 Grievances)

| Query | Before Execution Time | After Execution Time | Plan Used |
|---|---:|---:|---|
| **Citizen Queue** (`citizen_user_id = ... AND is_quarantined = 0`) | 0.921 ms | **0.102 ms** | Index Scan (`idx_grievances_citizen_user`) |
| **Dept Queue** (`is_quarantined = 0 AND department_id = 'D001' AND status = 'In Progress'`) | 2.143 ms | **0.102 ms** | Index Scan Backward (`idx_grievances_queue_scope`) |
| **Admin Queue** (`is_quarantined = 0 ORDER BY submission_date DESC LIMIT 20`) | 0.303 ms | **0.067 ms** | Index Scan (`idx_grievances_quar_sub_id`) |
| **Search `ILIKE`** (`grievance_id / complaint_text / locality ILIKE '%water%'`) | 18.825 ms | **0.485 ms** | Index Scan (`idx_grievances_quar_sub_id`) |
| **Map Coords** (`is_quarantined = 0 AND latitude IS NOT NULL`) | 25.849 ms | **0.496 ms** | Seq Scan at 825 rows (`idx_grievances_active_coords` created for 100k+ scale) |
| **Session Lookup** (`user_id = ... AND status = 'ACTIVE'`) | 0.103 ms | **0.053 ms** | Index Scan (`idx_user_sessions_user`) |
| **Admin Analytics Agg** (`GROUP BY status`) | 0.567 ms | **0.375 ms** | Index Only Scan (`idx_grievances_map_scope`) |

## 3. Recommendation for 100,000+ Rows
- Enable `pg_trgm` (`CREATE EXTENSION IF NOT EXISTS pg_trgm`) and add GIN trigram indexes on `complaint_text` and `broad_location_locality` before scaling past 50,000+ records if substring `ILIKE '%term%'` search remains active.
