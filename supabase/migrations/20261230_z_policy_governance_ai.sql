-- Phase 2: Minimal Additive Migration for AI Policy Governance Extensions
-- Reuses existing: policy_versions, policy_approval_requests, policy_decision_records,
-- policy_activation_logs, system_settings, notifications, sla_holidays, and grievances.
-- Preserves all existing E1-E7 tables, constraints, and records.

CREATE TABLE IF NOT EXISTS policy_digital_twin_scenarios (
  scenario_id TEXT PRIMARY KEY,
  scenario_name TEXT NOT NULL,
  policy_version_id TEXT NOT NULL,
  baseline_version_id TEXT,
  horizon_days INTEGER NOT NULL DEFAULT 30,
  config_json TEXT NOT NULL DEFAULT '{}',
  result_json TEXT NOT NULL DEFAULT '{}',
  created_by TEXT NOT NULL,
  created_by_name TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_digital_twin_version_created
  ON policy_digital_twin_scenarios(policy_version_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_grievances_geo_cat_status
  ON grievances(broad_location_taluka, category_id, status);

CREATE INDEX IF NOT EXISTS idx_grievances_policy_created
  ON grievances(policy_version_id, created_at DESC);

ALTER TABLE policy_digital_twin_scenarios ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON TABLE policy_digital_twin_scenarios FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON TABLE policy_digital_twin_scenarios FROM authenticated;
  END IF;
END $$;
