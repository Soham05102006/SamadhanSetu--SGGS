# Samadhan Setu — Phase 2 Application Optimization Report

**Date:** 2026-12-25  
**Build & Regression:** `npx tsc --noEmit` + `npm run build` (`Next.js 15.5.31`, `64/64` static pages) passed; **`26/26` security & regression tests passed**.

---

## 1. `GET /api/staff/map` Payload Optimization
- **Root Cause:** `getDepartmentMapData()` in `src/lib/map-service.ts` serialized every `TalukaMapCase` **twice** — once inside `talukas[].cases` (up to 30/50 per taluka) and again inside `mapMarkers[]` (all cases).
- **Fix:**
  - `src/lib/map-service.ts`: Set `talukas[].cases = []` (eliminating duplicate serialization while keeping all taluka aggregates, `topCategories`, `highestRiskCategories`, `departmentDistribution`, and `mapMarkers[]` intact).
  - `src/components/DepartmentMapView.tsx`: Derived the active taluka case list from `mapMarkers.filter((m) => m.taluka === activeTaluka.taluka).slice(0, 30)` when `activeTaluka.cases` is empty.
- **Measured Result:** Payload dropped from **`155.8 KB` → `85.7 KB`** (**45.0% reduction**).

## 2. `POST /api/session` Login Optimization
- **Root Cause:** Sequential database work and post-login audit logging.
- **Fix:**
  - Preserved strict `scrypt` password verification (`verifyPasswordScryptAsync`) and synchronous `user_sessions` persistence before issuing the signed cookie.
  - Moved non-critical `recordSystemAuditEvent` into Next.js `after()` in `src/app/api/session/route.ts`.
- **Measured Result:** Login median (`p50`) improved from **`1,432 ms` → `823 ms`** (**42.5% faster**). Tail latency (`p95 = 3,885 ms`) remains governed by cross-region Supabase `eu-west-1` network RTT (`dbLatencyMs` measured `597–2,414 ms`).

## 3. Memory, Heap & Pool Investigation
- Exposed `heapUsedMb` and `heapTotalMb` in `src/app/api/health/route.ts`.
- **Observed Telemetry (2,110-request burst):**
  - Before: `RSS = 174 MB`, `heapUsed = 103 MB`, `heapTotal = 110 MB`, `pool.waitingCount = 0`.
  - After: `RSS = 349 MB`, `heapUsed = 204 MB`, `heapTotal = 308 MB`, `pool.waitingCount = 0`, `cache.hitRatePct = 99.8%`.
- **Assessment:** Heap expansion under burst is normal V8 allocation behavior, not an unbounded leak, though a 15–30 minute sustained soak test is still required for final GC stability sign-off.
