# Samadhan Setu — Required Manual Actions Before Public Launch

These items require operational, infrastructure, or breaking-version decisions outside the scope of safe non-breaking code patches:

1. **Enforce MFA for Privileged Accounts (`FAIL` in Audit)**
   - Implement mandatory 2FA/MFA (TOTP or verified email/SMS OTP challenge) for `ADMIN`, `DEPT_OFFICER`, and `CATEGORY_OFFICER` logins before exposing the portal to the public internet.

2. **Rotate & Disable Seeded Demo Credentials**
   - Remove or disable seeded demo accounts (`USR-ADMIN-01`, `USR-OFF-D*`, `USR-STAFF-D*`, `USR-CITIZEN-*` in `src/lib/demo-credentials.ts`) in production, and provision unique, high-entropy passwords for real staff.

3. **Set Strong Production Environment Secrets**
   - Generate a cryptographically random `SESSION_SECRET` (>= 32 bytes) and set `ALLOWED_ORIGINS` to the exact production HTTPS origin(s) so CSRF `Origin` checks match only your deployed domain.
   - Verify `NODE_ENV=production` so `Secure` cookies are enforced over HTTPS.

4. **Plan `next@16` Upgrade Window (for `postcss` CVE)**
   - `npm audit --omit=dev` flagged `postcss <=8.5.22` (via `next 15.5.29`), which requires a breaking upgrade to `next@16.5.3` (`npm audit fix --force` was intentionally avoided). Schedule a dedicated upgrade & full regression test pass. Also monitor `mailparser` / `domutils` updates.

5. **Configure Edge / Distributed Rate Limiting**
   - Current login and grievance submission rate limits are in-memory per Node.js instance. Behind a multi-instance load balancer, configure Cloudflare / Nginx / API Gateway rate limiting on `/api/session`, `/api/auth/otp/*`, and `/api/grievances`.
