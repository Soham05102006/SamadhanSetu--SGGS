# Samadhan Setu — Dependency Security Remediation Report

**Date:** 2026-12-25

---

## 1. Resolved Advisories (Non-Breaking)
- Upgraded `mailparser` `3.15.10` → **`3.15.12`** and `next` `15.5.29` → **`15.5.31`** without `--force`.
- **Cleared 4 High Advisories:** `domutils <=4.0.2` (`GHSA-42h4-gpjh-8xhf`, `GHSA-qx47-vpjg-465w`, `GHSA-f3vc-4w2g-4762`, `GHSA-5pwf-qwq7-cwxj`, `GHSA-pvqx-4ghw-x6gp`, `GHSA-67qx-9g9r-35qr`) via `htmlparser2` → `html-to-text` → `mailparser`.

## 2. Remaining Advisories (2 Total: 1 Moderate, 1 High)
- **Package:** `postcss <=8.5.22` (nested under `node_modules/next/node_modules/postcss`, `next` `9.3.4-canary.0 - 16.3.0-preview.10`).
- **Advisories:** `GHSA-qx2v-qp2m-jg93`, `GHSA-6g55-p6wh-862q`, `GHSA-fxqj-rqcc-2cmp`, `GHSA-r28c-9q8g-f849`.
- **Evaluation of `next@16.5.3`:** No patched `next@15.x` release resolves the nested `postcss` advisory; clearing it requires a **major version migration (`next@16.5.3`)** with React/App Router/middleware compatibility regression testing. Not blindly forced during Phase 5.
