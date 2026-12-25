# Samadhan Setu — Security & Regression Test Results

**Execution Date:** 2026-12-25  
**Target:** Production Next.js server (`npm run start`) on `http://localhost:3000`  
**Build Check:** `npx tsc --noEmit` + `npm run build` passed (`0` errors, `64/64` static pages).  
**Dependency Check:** `npm audit --omit=dev` completed (6 advisories: 1 moderate, 5 high; see `SECURITY_AUDIT_REPORT.md`).

---

## Live Executable Security Suite (`26/26` Passed, `0` Failed)

| Test Case | Outcome | Observed Result |
|---|---|---|
| Auth: unauthenticated `GET /api/grievances` | PASS | `status=403` |
| Auth: unauthenticated `GET /api/profile` | PASS | `status=401` |
| Auth: unauthenticated `GET /api/admin/users` | PASS | `status=403` |
| Session: unsigned forged cookie rejected | PASS | `authenticated=false` |
| Session: tampered signed cookie rejected | PASS | `authenticated=false` |
| Auth: unauthenticated `{userId}` switch blocked | PASS | `status=403` |
| Regression: Admin login | PASS | `status=200` |
| Regression: Dept Officer D001 login | PASS | `status=200` |
| Regression: Category Officer INFRA login | PASS | `status=200` |
| Regression: Citizen 1 login | PASS | `status=200` |
| Session: revoked cookie after `DELETE /api/session` rejected | PASS | `del=200, reuseAuth=false` |
| RBAC: Citizen blocked from `/api/admin/users` | PASS | `status=403` |
| RBAC: Citizen blocked from `/api/staff/map` | PASS | `status=403` |
| RBAC: Category Officer blocked from `/api/admin/users` | PASS | `status=403` |
| Regression: Admin `/api/grievances` list | PASS | `status=200, count=10` |
| IDOR: Citizen blocked from another citizen's complaint (`GRV-00811`) | PASS | `cit1=200, cit2=403` |
| IDOR: Dept Officer D001 blocked from other department complaint (`GRV-00811`) | PASS | `status=403` |
| IDOR/PII: `publicTrack=1` blocks sensitive `GRV-00142` | PASS | `status=403` |
| PII Redaction: `publicTrack=1` redacts citizen PII & exact coords (`GRV-00061`) | PASS | `status=200, name=Protected, lat=null` |
| Info Disclosure: `GET /api/meta` hides accounts when unauthenticated | PASS | `unauthAccounts=0, adminAccounts=38` |
| SQLi: parameterized search rejects/neutralizes SQL payload | PASS | `status=200, sqlErr=false` |
| Upload Validation: fake PNG with HTML bytes rejected | PASS | `status=400` |
| CSRF: cross-origin `POST /api/grievances` rejected | PASS | `status=403` |
| Headers: security headers present | PASS | `nosniff=nosniff, xfo=DENY, ref=strict-origin-when-cross-origin` |
| Regression: `/api/health/live` & `/api/health/ready` | PASS | `live=200, ready=200` |
| Regression: Dept Officer `/api/staff/map` | PASS | `status=200` |
