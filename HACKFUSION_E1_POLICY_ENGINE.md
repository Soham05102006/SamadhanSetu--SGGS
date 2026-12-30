# HackFusion 4.0 — E1 Policy Engine Reference

## Module Breakdown (`src/lib/policy-engine/`)
1. `policy-types.ts`: Shared TypeScript contracts for versions, departments, categories, fields, local rules, validation reports, and active snapshots.
2. `policy-parser.ts`: UTF-8 / BOM-safe RFC-4180 CSV parser handling quoted commas, escaped quotes (`""`), CRLF/LF endings, required header verification, malformed row length detection, and strict `True`/`False` boolean parsing.
3. `policy-validator.ts`: Cross-file referential and policy-rule validator producing row-level diagnostics (`file`, `row`, `column`, `code`, `message`, `suggestion`):
   - Rejects duplicate `department_id`, `category_id`, `field_id`, and `(category_id, taluka)` keys.
   - Rejects unknown `responsible_department_id`, `local_rules.department_id`, `local_rules.category_id`, and `required_fields`.
   - Rejects unsafe closure (`sensitive=True` or `identity_hiding=True` with `auto_resolution_allowed=True`).
   - Validates `sla_days > 0`, `default_priority`, `evidence_mode` (`standard | before_after | officer_note`), `escalation_hours` (`supervisor|senior`), and `fields.csv` types/ranges (`integer` `a..b`, `enum` `>= 2` choices).
4. `policy-version-service.ts`: Computes SHA-256 checksums, stores immutable snapshots (`DRAFT`/`INVALID`), prevents overwriting historical versions, computes policy diffs (`previewPolicyDiff`), and exposes `getActivePolicySnapshot`.
5. `policy-activation.ts`: Atomically activates `VALID` versions under `pg_advisory_xact_lock(810202602)`, re-validates integrity, non-destructively upserts `departments` and `categories`, archives the prior active version, records `ACTIVATE` in `policy_activation_logs`, and invalidates caches (`policy-cache.ts`).
6. `policy-rollback.ts`: Atomically restores any previously `VALID` snapshot under `pg_advisory_xact_lock(810202602)`, logs `ROLLBACK`, and invalidates caches without rewriting historical grievances.
7. `policy-evaluation.ts`:
   - `validatePolicyAnswers`: Server-side validation of `answers_json` against `fields.csv` definitions.
   - `resolveEffectivePolicyRule`: Applies `(category_id, taluka)` local rules while preserving master `sensitive`/`identity_hiding`/`auto_resolution_allowed` safeguards.
   - `reevaluateOpenGrievancesUnderActivePolicy`: Controlled, separately auditable open-case re-evaluation under `pg_advisory_xact_lock(810202602)`, computing `due_date = submission_date + effectiveSlaDays` while preserving `grievance_id`, `submission_date`, E3 `staff_tasks`, E7 `reopen_count`/timers, and `mock_work_orders`.
