# Samadhan Setu — Production Security Deployment Checklist

- [x] `npx tsc --noEmit` and `npm run build` pass cleanly (`64/64` static pages).
- [x] `publicTrack=1` blocks sensitive/identity-hidden complaints (`403`) and redacts PII & exact GPS coordinates.
- [x] File upload validation enforces size (`<= 5 MB`), count (`<= 5`), extension/MIME allowlist, and magic bytes.
- [x] Attachment downloads enforce `path.resolve` containment, `Content-Disposition: attachment`, and `nosniff`.
- [x] `/api/meta` hides account roster from unauthenticated and non-admin callers.
- [x] Security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`) and CSRF `Origin` checks active in `src/middleware.ts`.
- [x] Live 26-check security & regression suite passed (`26/26`).
- [ ] **Manual Gate:** Enforce MFA on `ADMIN` / officer accounts.
- [ ] **Manual Gate:** Disable/rotate seeded demo credentials (`src/lib/demo-credentials.ts`).
- [ ] **Manual Gate:** Set production `SESSION_SECRET`, `ALLOWED_ORIGINS`, HTTPS TLS termination, and edge rate limiting.
- [ ] **Manual Gate:** Schedule `next@16` upgrade to resolve `postcss` transitive advisory.
