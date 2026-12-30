# Samadhan Setu — Advanced Policy Governance Deployment Guide

## 1. Deployment Prerequisites
1. **Apply Additive SQL Migrations in Order (Staging First, Then Production):**
   - [20261230_e1_e5_policy_offline.sql](file:///c:/Users/sneha/Desktop/SamadhanSetu1/SamadhanSetu--SGGS/supabase/migrations/20261230_e1_e5_policy_offline.sql)
   - [20261230_advanced_policy_governance.sql](file:///c:/Users/sneha/Desktop/SamadhanSetu1/SamadhanSetu--SGGS/supabase/migrations/20261230_advanced_policy_governance.sql)
   - [20261230_z_policy_governance_ai.sql](file:///c:/Users/sneha/Desktop/SamadhanSetu1/SamadhanSetu--SGGS/supabase/migrations/20261230_z_policy_governance_ai.sql)
2. **Environment Configuration:**
   - Set `POLICY_ENV="PRODUCTION"` on production deployments (defaults to `STAGING` otherwise).
   - Ensure `DATABASE_URL` and `SESSION_SECRET` are configured.

## 2. Safety Guardian External Scheduler Requirement
- **Important:** `evaluatePolicyGuardian` is **disabled by default** (`autoRollbackEnabled: false`) and runs **on-demand** when invoked by an administrator via `POST /api/admin/policies` (`action: "GUARDIAN_EVALUATE"`).
- Continuous autonomous background monitoring in production is **not operational** until an external cron job or scheduled worker is configured to periodically invoke `GUARDIAN_EVALUATE` with an authorized admin/service session and verified in staging.

## 3. Rollback Procedure
- Manual one-click rollback to the immediately previous active version is available in the `Policy Management` header (`Rollback to <prevVersionId>`) or via `POST /api/admin/policies` (`action: "ROLLBACK_PREVIOUS"`).
- Emergency-disable for Safety Guardian is available via the `Safety Guardian` tab (`Emergency Disable`) or `action: "GUARDIAN_EMERGENCY_DISABLE"`.
