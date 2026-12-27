# PR #5 — Targeted `FIND-01` Sequence Race Remediation

**Repository:** `Soham05102006/SamadhanSetu--SGGS`  
**Branch:** `fix/pre-deployment-security-reliability`  
**PR:** `#5` → `main`  
**Base Reviewed Commit:** `6e21681`  
**Status:** Local remediation & verification complete (**not committed or pushed**; awaiting review/approval)

---

## 1. Root Cause

`ensureGrievanceSequence()` in `src/lib/grievance-service.ts` executed:

```sql
CREATE SEQUENCE IF NOT EXISTS grievance_id_seq START WITH 801;
SELECT setval('grievance_id_seq', GREATEST(COALESCE((SELECT MAX(...) FROM grievances), 800), 800), true);
```

once per Node.js process cold start. Under concurrent multi-instance operation, if Instance A called `nextval('grievance_id_seq')` before committing its `INSERT INTO grievances`, Instance B starting concurrently could read a stale `MAX(grievance_id)` and rewind `grievance_id_seq` via `setval()`, causing a primary-key collision.

---

## 2. Exact Files Changed

- `src/lib/grievance-service.ts` — Removed `ensureGrievanceSequence()`, `grievanceSeqReady`, `grievanceSeqPromise`, and all runtime `CREATE SEQUENCE` / `setval(MAX(...))` calls; added `allocateNextGrievanceId(db)` which calls `SELECT nextval('grievance_id_seq') AS seq_val`, formats `GRV-${String(seqNum).padStart(5, "0")}`, and fails clearly on missing sequence (`42P01`) with an actionable migration error referencing `supabase/migrations/20261227_atomic_sequences.sql`.
- `scripts/test-security-reliability.mjs` — Added unit checks (`--unit-only`) verifying no runtime `setval(` / `CREATE SEQUENCE` in `src/lib/grievance-service.ts` and actionable migration error text, plus real PostgreSQL multi-instance tests using two `pg.Pool` instances (`pool` and `poolB`).
- `FIND_01_SEQUENCE_RACE_REMEDIATION.md` — This remediation report.

*(Unchanged authoritative migration: `supabase/migrations/20261227_atomic_sequences.sql`.)*

---

## 3. Before / After Behavior

| Aspect | Before | After |
|---|---|---|
| Sequence initialization & sync | `ensureGrievanceSequence()` ran `CREATE SEQUENCE IF NOT EXISTS` + `setval(MAX(...))` on every process cold start | `supabase/migrations/20261227_atomic_sequences.sql` is the sole initialization & sync mechanism |
| Runtime ID allocation | `ensureGrievanceSequence()` + `nextval('grievance_id_seq')` | `allocateNextGrievanceId(db)` calls `SELECT nextval('grievance_id_seq') AS seq_val` directly |
| Missing sequence behavior | Silently attempted to create and `setval` at runtime | Fails explicitly with `Missing database sequence 'grievance_id_seq'. Apply migration supabase/migrations/20261227_atomic_sequences.sql before creating grievances.` |
| Multi-instance uninserted `nextval` | Could be rewound by a second cold-starting instance | Strictly monotonic across instances; no runtime `setval` exists |

---

## 4. Regression Tests & Verification Results

- **`node scripts/test-security-reliability.mjs --unit-only`** (**PASS**, exit `0`):
  - `[PASS] FIND-07: IST (Asia/Kolkata) SLA boundary calculations`
  - `[PASS] FIND-03: mfaVerified preserved only when previously verified`
  - `[PASS] FIND-01 (unit): no runtime setval/CREATE SEQUENCE; actionable migration error present`
- **`node scripts/test-security-reliability.mjs`** against real Supabase PostgreSQL (**PASS**, exit `0`):
  - Verified missing sequence query fails with PostgreSQL `42P01` (`assert.rejects` on non-existent sequence).
  - Simulated two independent `pg.Pool` instances (`pool` & `poolB`): Instance A allocated `836` (uninserted), Instance B allocated `837` (monotonic, no rewind), and 10 concurrent allocations across both instances produced 10 unique strictly monotonic IDs (`838..847`).
  - `[PASS] FIND-02: 5 concurrent OTP claims -> exactly 1 succeeded`
  - `[PASS] FIND-04: 5 concurrent MFA recovery-code claims -> exactly 1 succeeded`
- **`node scripts/test-cache-and-perf.mjs`** (**PASS**, exit `0`)
- **`npx.cmd tsc --noEmit`** (**PASS**, exit `0`)
- **`npm.cmd run build`** (**PASS**, exit `0`, Next.js 15.5.31, 67/67 static pages)

---

## 5. Remaining Limitations & Resolution Status

- **`FIND-01` Status:** **Resolved** at the application and migration levels.
- **Limitations:**
  - `supabase/migrations/20261227_atomic_sequences.sql` must be applied to any fresh/staging/production database before grievance submissions occur.
  - `SamadhanSetu CI` runs `node scripts/test-security-reliability.mjs --unit-only` (without a live PostgreSQL service), so multi-instance DB sequence tests are verified locally/in staging rather than in GitHub Actions.
  - Pre-existing `FIND-06` (live Admin/Officer staging tests) and `FIND-05` (`next@16.5.3` upgrade) remain outside this targeted fix.

---

## 6. Updated Merge Recommendation

**CONDITIONAL GO** — The `FIND-01` sequence race is resolved. PR #5 is ready to push/merge to `main` provided `supabase/migrations/20261227_atomic_sequences.sql` is applied to target databases prior to traffic, and `FIND-06` / `FIND-05` are completed before public production launch.
