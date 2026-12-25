# Samadhan Setu — Phase 5 Privileged MFA Implementation Report

**Date:** 2026-12-25  
**Scope:** `ADMIN`, `DEPT_OFFICER`, `CATEGORY_OFFICER`, `DEPT_STAFF` (`CITIZEN` retains password/OTP flow).

---

## 1. Architecture & Security Controls (`src/lib/mfa-service.ts`)
- **TOTP Algorithm:** RFC 6238 HMAC-SHA1 6-digit codes, 30-second step (`±1` window), constant-time verification (`crypto.timingSafeEqual`).
- **Encrypted Secret Storage:** `user_mfa` PostgreSQL table stores `totp_secret_enc` encrypted with **AES-256-GCM** using a key derived from `MFA_ENCRYPTION_KEY || AUTH_SECRET || SESSION_SECRET || DATABASE_URL` (no hardcoded secret).
- **Recovery Mechanism:** 8 one-time recovery codes per enrollment, stored as salted SHA-256 hashes (`recovery_hashes_json`) and deleted atomically on single use.
- **API Endpoints:**
  - `POST /api/auth/mfa/enroll` — validates HMAC-SHA256 5-minute `challengeToken`, generates secret + `otpauth://` URI + 8 recovery codes, rate-limited (`5` / `10 min`).
  - `POST /api/auth/mfa/verify` — validates `challengeToken` + 6-digit TOTP, rate-limited (`5` / `10 min`), creates `user_sessions` row, issues signed cookie with `mfaVerified: true`, and writes `MFA_VERIFIED` audit log.
  - `POST /api/auth/mfa/recover` — validates `challengeToken` + one-time recovery code, consumes code, issues session, and writes `MFA_RECOVERY_USED` audit log.
- **Server-Side Bypass Protection (`src/lib/auth.ts` & `src/app/api/session/route.ts`):**
  - When `ENFORCE_PRIVILEGED_MFA=true`, `POST /api/session` withholds the `samadhan_session` cookie and returns `{ mfaRequired: true, challengeToken }`.
  - `normalizeParsedSession` in `src/lib/auth.ts` rejects any privileged session cookie lacking `mfaVerified: true`.

## 2. Automated Verification (`ENFORCE_PRIVILEGED_MFA=true`)
- Admin login withholds cookie & requires MFA: **PASS**
- MFA enrollment generates TOTP secret & 8 recovery codes: **PASS**
- Wrong TOTP (`000000`) rejected (`401`): **PASS**
- Valid TOTP grants session & `200` on `/api/admin/users`: **PASS**
- One-time recovery code succeeds once (`200`) and replay is blocked (`401`): **PASS**
- Citizen login remains password-only: **PASS**
