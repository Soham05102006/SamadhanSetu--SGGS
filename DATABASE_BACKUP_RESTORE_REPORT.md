# Samadhan Setu — Database Backup & Restore Validation Report

**Date:** 2026-12-25  
**Status:** **UNVERIFIED (No Isolated Restore Executed)**

---

## 1. Current State
- Live database runs on Supabase PostgreSQL (`825` grievances, `38` users, `313` sessions, `884` audit events).
- **Unverified:** Automated backup retention inspection, Point-in-Time Recovery (PITR) verification, and an actual `pg_restore` into an isolated staging database have **not** been executed in this local workspace.

## 2. Required Procedure Before Public Launch
1. Verify Supabase automated daily backup schedule & PITR status on the target production project plan.
2. Perform a full `pg_dump` / Supabase backup restore into an isolated staging PostgreSQL instance.
3. Verify row counts, foreign keys, `user_mfa`, `rate_limits`, `user_sessions`, `audit_events`, and all performance indexes from `supabase/migrations/20261224_performance_indexes.sql`.
