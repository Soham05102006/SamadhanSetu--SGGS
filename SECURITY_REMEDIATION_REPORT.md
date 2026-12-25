# Samadhan Setu — Security Remediation Report

**Date:** 2026-12-25  
**Build Verification:** `npx tsc --noEmit` and `npm run build` exited `0` (`64/64` static pages).

---

## Implemented Security Fixes

### 1. Closed `publicTrack=1` IDOR & PII Exposure
- **File:** `src/lib/grievance-service.ts` (`getGrievanceDetail`)
- **Risk:** Unauthenticated callers using `?publicTrack=1` could retrieve sensitive/identity-hiding complaints and inspect citizen names, masked contacts, exact GPS coordinates, resolved addresses, attachments, and internal audit/work-order details.
- **Fix:**
  - Return `{ forbidden: true }` (`403`) when `publicTrack=1` targets a `sensitive` or `identity_hiding` complaint.
  - Redact `complaint_text`, `citizen_name` (`"Protected"`), `citizen_contact_masked`, `broad_location_locality`, `resolved_address`, `latitude`, `longitude`, `attachments`, `auditEvents`, `infoRequests`, `workOrders`, and `notifications` on non-sensitive `publicTrack=1` responses.

### 2. Strict File Upload Validation (Magic Bytes, Size, Count, Allowlist)
- **File:** `src/lib/grievance-service.ts` (`createConfirmedGrievance`)
- **Risk:** Relying solely on client MIME type or filename extension allowed spoofed uploads (e.g., HTML/script bytes disguised as `.png`).
- **Fix:**
  - Enforced max `5` attachments per grievance and max `5 MB` per file.
  - Enforced extension allowlist (`.jpg`, `.jpeg`, `.png`, `.pdf`), MIME allowlist, and magic-byte verification (JPEG `FF D8 FF`, PNG `89 50 4E 47`, PDF `%PDF-`).
  - Sanitized `originalName` before persistence.

### 3. Hardened Attachment Downloads
- **File:** `src/app/api/attachments/[id]/route.ts`
- **Risk:** Potential path traversal or inline browser execution of downloaded attachments.
- **Fix:**
  - Added `path.resolve` root containment check before serving files.
  - Enforced sanitized `Content-Disposition: attachment; filename=...`, `X-Content-Type-Options: nosniff`, and `Cache-Control: private, no-store, max-age=0`.

### 4. Restricted Account Roster Disclosure on `/api/meta`
- **File:** `src/app/api/meta/route.ts`
- **Risk:** `GET /api/meta` previously returned all 38 demo/staff accounts (`listDemoAccounts()`) to unauthenticated users.
- **Fix:** Restricted `accounts` to authenticated `ADMIN` sessions only; unauthenticated and non-admin callers receive `accounts: []`.

### 5. HTTP Security Headers & CSRF Origin Validation
- **File:** `src/middleware.ts`
- **Risk:** Missing clickjacking/MIME-sniffing headers and lack of explicit `Origin` validation on mutating API routes.
- **Fix:**
  - Added `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Permissions-Policy: camera=(), microphone=(self), geolocation=(self)`.
  - Added `Origin` validation against `Host` / `ALLOWED_ORIGINS` on mutating (`POST`, `PUT`, `PATCH`, `DELETE`) `/api/*` requests.

### 6. Submission Rate Limiting & Speech Backend Validation
- **Files:** `src/app/api/grievances/route.ts`, `src/app/api/interviewer/speech/route.ts`
- **Fix:**
  - Added per-user rate limit (`25` submissions / `10 min`) on `POST /api/grievances`.
  - Validated `INTERVIEWER_BACKEND_URL` protocol (`http:` / `https:`) and capped `text` length (`<= 1000` chars) on `/api/interviewer/speech`.
