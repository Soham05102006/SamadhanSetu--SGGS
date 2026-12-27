# Samadhan Setu — Dependency Upgrade Recommendation (`FIND-05`)

**Date:** 2026-12-27  
**Branch:** `fix/pre-deployment-security-reliability`  
**Current Package Versions:** `next@15.5.31`, `react@19.1.0`, `react-dom@19.1.0`, `mailparser@3.15.12`, `tailwindcss@4.1.8`

---

## 1. Exact Vulnerable Dependency Path (`npm audit --omit=dev`)
- **Path:** `next@15.5.31` → `postcss <=8.5.22` (nested under `node_modules/next/node_modules/postcss`)
- **Advisories:** 2 advisories total (1 moderate on `next`, 1 high on nested `postcss`):
  - `GHSA-qx2v-qp2m-jg93` — PostCSS XSS via unescaped `</style>` in CSS stringify output
  - `GHSA-6g55-p6wh-862q` / `GHSA-fxqj-rqcc-2cmp` / `GHSA-r28c-9q8g-f849` — Arbitrary `.map` file read / path traversal via attacker-controlled `sourceMappingURL`
- **Patched Version:** `next@16.5.3` (major version upgrade; no patched `next@15.x` release clears the nested `postcss` advisory).

## 2. Compatibility, Breaking Changes & Migration Risks
- **Runtime Risk Assessment:** In Samadhan Setu, `postcss` is used at **build time** by Next.js CSS compilation on trusted local Tailwind/CSS files, not on untrusted user-supplied CSS at runtime.
- **Migration Risks for `next@16.5.3`:**
  1. **Async Request APIs & Caching:** Next.js 16 enforces stricter async `cookies()`, `headers()`, `params`, `searchParams`, and caching defaults across App Router pages/APIs.
  2. **Middleware / Proxy & ESLint Changes:** `next lint` is removed in Next.js 16 (requiring migration to ESLint CLI).
  3. **React 19 / `leaflet` / `three` Compatibility:** Must verify `@pixiv/three-vrm`, `react-leaflet`, and dynamic client imports compile and hydrate cleanly.

## 3. Recommendation
- **Do NOT run `npm audit fix --force` blindly.**
- Schedule a dedicated upgrade branch (`chore/nextjs-16-upgrade`) after merging `fix/pre-deployment-security-reliability`, run `npx @next/codemod@canary upgrade 16`, and execute full `tsc`, `next build`, MFA/auth, and UI regression testing before deploying.
