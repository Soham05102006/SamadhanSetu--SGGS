# Samadhan Setu — Phase 4 Security & Shared State Report

**Date:** 2026-12-25  
**Status:** **Completed (Multi-Instance Shared Revocation & Distributed Rate Limiting Verified)**

---

## 1. Remediated Multi-Instance Vulnerabilities

### A. Cross-Instance Session Revocation (`src/lib/auth.ts`, `src/lib/shared-state.ts`, `src/app/api/session/route.ts`)
- **Previous Gap:** `SESSION_STATUS_CACHE_TTL_MS` defaulted to `15,000 ms` in process-local memory, allowing Instance 2 to accept a session revoked on Instance 1 for up to 15 seconds.
- **Fix:**
  - Created `src/lib/shared-state.ts` supporting Upstash/REST Redis (`UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN`) with `markSharedSessionRevoked` and `checkSharedSessionRevoked`.
  - Updated `normalizeParsedSession` in `src/lib/auth.ts` to always verify `checkSharedSessionRevoked(sessionId)` first (fail-closed if Redis is configured and unreachable), and default `sesTtlMs = 0` when Redis is not configured so every instance queries PostgreSQL `user_sessions` directly with **fail-closed** handling if DB is unreachable.
  - Removed process-local `setCached("auth:ses_status:...", 15_000, ...)` from `POST /api/session`.

### B. Distributed Rate Limiting (`src/lib/shared-state.ts`, `session/route.ts`, `grievances/route.ts`, `otp/send/route.ts`)
- **Previous Gap:** In-memory `Map` rate limiters (`loginFailures`, `submitRateMap`) were per-process and had no protection on `/api/auth/otp/send`.
- **Fix:**
  - Implemented `consumeDistributedRateLimit`, `checkDistributedCounter`, and `resetDistributedRateLimit` backed by Redis (when configured) or an atomic PostgreSQL `rate_limits` `UPSERT` across all instances.
  - Applied **explicit fail-closed** policy (`503`) if the shared store is unreachable.
  - Protected:
    - `POST /api/session`: `5` failed attempts / `10 min` per `identifier + clientIp`
    - `POST /api/grievances`: `25` submissions / `10 min` per `userId + clientIp`
    - `POST /api/auth/otp/send`: `5` OTP requests / `10 min` per `clientIp + target`

## 2. Rollback Procedure
- To revert to process-local rate limiting or short-TTL caching in an emergency, restore `src/lib/auth.ts`, `src/app/api/session/route.ts`, `src/app/api/grievances/route.ts`, and `src/app/api/auth/otp/send/route.ts` via `git checkout`. The additive `rate_limits` table is non-breaking and safe to leave in place.
