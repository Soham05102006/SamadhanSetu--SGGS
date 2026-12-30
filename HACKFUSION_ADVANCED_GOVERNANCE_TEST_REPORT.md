# Samadhan Setu — Advanced Policy Governance Test Report

**Branch:** `feature/advanced-policy-governance`  
**Date:** 2026-12-30

## 1. Automated Verification Summary

| Suite / Check | Command | Status | Exact Details |
| :--- | :--- | :--- | :--- |
| TypeScript Check | `npx.cmd tsc --noEmit` | **PASS** | `0` errors across all backend engines, API routes, 7-tab UI components, and test scripts. |
| Production Build | `npm.cmd run build` | **PASS** | `74/74` pages compiled cleanly (`/admin/policy-management`: `23.1 kB` / `127 kB` First Load JS). |
| Phase 3 & 4 Governance AI + Security Suite | `node scripts/run-ts.mjs scripts/test-phase3-governance-ai.ts` | **PASS** | Executed in isolated PostgreSQL schema `hf_phase3_test_1798588136387` (`BEGIN` + `SET LOCAL search_path`). Verified: `CITIZEN` 403 RBAC rejection across all 6 engines, insufficient-data warnings, historical impact prediction, PII exclusion, `< 3` map cluster suppression, urban/rural fairness disparity detection, schema-aligned simulation/monitoring, Digital Twin 0-write DB isolation (`grievances`, `staff_tasks`, `notifications` unchanged), Guardian default-disabled + opt-in auto-rollback + duplicate-rollback prevention + emergency-disable, and Explainability Timeline `SYSTEM` vs `ADMIN` events. |
| Security & Reliability Regression | `node scripts/test-security-reliability.mjs --unit-only` | **PASS (3/3)** | `FIND-07` IST SLA boundary calculations, `FIND-03` MFA session preservation, `FIND-01` sequence safety. |
| 15-Case Core Policy Governance Suite | `node scripts/run-ts.mjs scripts/test-policy-governance.ts` | **PASS (prior run) / TIMEOUT (Phase 5 re-run)** | Passed `15/15` in isolated schema `hf_gov_test_1798580088637` (`task-9914`); Phase 5 re-run (`task-10178`) hit Supabase statement timeout (`57014`) on `pg_advisory_xact_lock(810202602)` inside the long single-transaction wrapper. |
| Authenticated Browser E2E (`http://localhost:3000/admin/policy-management`) | `node scripts/test-governance-ui.mjs` | **BLOCKED** | `.env.local` points to the remote Supabase database; no isolated staging `DATABASE_URL` or staging `ADMIN` test session exists without modifying/migrating the remote DB, and bypassing `AdminLayout` RBAC is prohibited. |
| Live Mobile & Desktop Responsive Screenshots (`375×812` .. `1920×1080`) | Headless Chromium | **BLOCKED** | Blocked by the same authenticated `AdminLayout` staging DB prerequisite above. |
