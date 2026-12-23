# SamadhanSetu — Production Release Checklist

**Release Branch:** `main`  
**Previous Known Working Commit:** `591337c`  
**Target Repository:** `https://github.com/Soham05102006/SamadhanSetu--SGGS.git`

---

## 1. Pre-Push Verification
- [x] `npx.cmd tsc --noEmit` passed (exit code `0`).
- [x] `npm.cmd run build` passed (exit code `0`, `62/62` static pages generated).
- [x] `node scripts/test-cache-and-perf.mjs --live` passed (cache isolation, invalidation, and warm API latency checks).
- [x] No `.env*.local`, `node_modules/`, `.next/`, or `data/samadhansetu.db*` tracked in Git.
- [x] `next.config.ts` no longer references obsolete `node:sqlite`.

## 2. Required Production Environment Variables (Names Only)
Verify these are configured in the deployment provider's **Production** environment before release:
- `DATABASE_URL` (Supabase PostgreSQL pooler connection string)
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` (server-side only; never expose to browser)

## 3. Supabase Database Migration Status
- [x] 30 existing indexes verified in `pg_indexes` (`idx_grievances_queue_scope`, `idx_leave_officer`, `idx_user_sessions_user`, etc.).
- [ ] **Pending Manual Apply:** Run `supabase/migrations/20261224_performance_indexes.sql` in the Supabase SQL Editor to add `idx_mock_notifications_created` and `idx_mock_work_orders_created` (non-destructive `CREATE INDEX IF NOT EXISTS`).

## 4. Post-Deploy Verification (Manual on Deployed URL)
- [ ] Confirm deployed commit SHA matches the pushed `main` commit.
- [ ] Smoke test `/`, `/api/meta`, `/api/departments`, `/api/grievances?page=1&pageSize=15`, `/api/staff/leave`, `/api/profile`.
- [ ] Verify multi-role login (`Citizen`, `DEPT_STAFF`, `DEPT_OFFICER`, `CATEGORY_OFFICER`, `ADMIN`).
- [ ] Verify mutation cache invalidation (submit/cancel leave or update complaint status and confirm immediate UI refresh).

## 5. Rollback Procedure
If a critical regression occurs in production:
1. Revert to the previous known working deployment in the hosting provider dashboard, **or**
2. Run `git revert <release-commit-sha>` on `main` (avoid `git reset --hard` / force push) and push to trigger re-deployment.
3. Do **not** drop database indexes or truncate Supabase tables during rollback (`20261224_performance_indexes.sql` is additive and backward-compatible with `591337c`).
