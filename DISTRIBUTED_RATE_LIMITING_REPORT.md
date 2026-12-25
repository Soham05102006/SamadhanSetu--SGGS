# Samadhan Setu — Distributed Rate Limiting Report

**Date:** 2026-12-25  
**Implementation:** `src/lib/shared-state.ts` (Redis REST `INCR`/`EXPIRE` when `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN` are set; atomic PostgreSQL `rate_limits` `INSERT ... ON CONFLICT DO UPDATE` otherwise).

---

## 1. Protected Endpoints & Dimensions

| Endpoint | Dimension Key | Limit / Window | Failure Policy |
|---|---|---|---|
| `POST /api/session` | `login:<identifier>:<clientIp>` | 5 failed attempts / 10 min | Fail-closed (`503`) |
| `POST /api/grievances` | `submit:<userId>:<clientIp>` | 25 submissions / 10 min | Fail-closed (`503`) |
| `POST /api/auth/otp/send` | `otp:<clientIp>:<target>` | 5 OTP requests / 10 min | Fail-closed (`503`) |

## 2. Multi-Instance Verification
- Sent 3 failed login attempts to Instance 1 (`127.0.0.1:3001`) followed by 3 failed login attempts to Instance 2 (`127.0.0.1:3002`) using the same synthetic identifier.
- **Observed HTTP Statuses:** `[401, 401, 401, 401, 401, 429]` — **PASS**. Switching instances did not reset or bypass the counter.
