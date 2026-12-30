-- Advanced Policy Governance & Version Management (Additive Migration)
-- Preserves all existing policy versions, grievances, E3 staff_tasks, and E7 escalation data.

ALTER TABLE policy_versions ADD COLUMN IF NOT EXISTS manifest_json TEXT NOT NULL DEFAULT '{}';
ALTER TABLE policy_versions ADD COLUMN IF NOT EXISTS file_hashes_json TEXT NOT NULL DEFAULT '{}';
ALTER TABLE policy_versions ADD COLUMN IF NOT EXISTS risk_level TEXT NOT NULL DEFAULT 'LOW';
ALTER TABLE policy_versions ADD COLUMN IF NOT EXISTS risk_summary_json TEXT NOT NULL DEFAULT '{}';
ALTER TABLE policy_versions ADD COLUMN IF NOT EXISTS approval_status TEXT NOT NULL DEFAULT 'NOT_REQUIRED';
ALTER TABLE policy_versions ADD COLUMN IF NOT EXISTS approved_by TEXT;
ALTER TABLE policy_versions ADD COLUMN IF NOT EXISTS approved_at TEXT;
ALTER TABLE policy_versions ADD COLUMN IF NOT EXISTS approval_comment TEXT;
ALTER TABLE policy_versions ADD COLUMN IF NOT EXISTS activated_by TEXT;
ALTER TABLE policy_versions ADD COLUMN IF NOT EXISTS activation_reason TEXT;
ALTER TABLE policy_versions ADD COLUMN IF NOT EXISTS scheduled_for TEXT;
ALTER TABLE policy_versions ADD COLUMN IF NOT EXISTS scheduled_by TEXT;
ALTER TABLE policy_versions ADD COLUMN IF NOT EXISTS rolled_back_by TEXT;
ALTER TABLE policy_versions ADD COLUMN IF NOT EXISTS rolled_back_at TEXT;
ALTER TABLE policy_versions ADD COLUMN IF NOT EXISTS rollback_reason TEXT;
ALTER TABLE policy_versions ADD COLUMN IF NOT EXISTS rollout_mode TEXT NOT NULL DEFAULT 'FULL';
ALTER TABLE policy_versions ADD COLUMN IF NOT EXISTS rollout_percentage INTEGER NOT NULL DEFAULT 100;
ALTER TABLE policy_versions ADD COLUMN IF NOT EXISTS auto_rollback_threshold REAL;
ALTER TABLE policy_versions ADD COLUMN IF NOT EXISTS environment TEXT NOT NULL DEFAULT 'STAGING';

CREATE TABLE IF NOT EXISTS policy_approval_requests (
  request_id TEXT PRIMARY KEY,
  version_id TEXT NOT NULL REFERENCES policy_versions(version_id) ON DELETE CASCADE,
  compared_against_version_id TEXT,
  risk_level TEXT NOT NULL DEFAULT 'LOW',
  risk_summary_json TEXT NOT NULL DEFAULT '{}',
  diff_summary_json TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'PENDING',
  requested_by TEXT NOT NULL,
  requested_by_name TEXT NOT NULL,
  request_comment TEXT NOT NULL DEFAULT '',
  reviewed_by TEXT,
  reviewed_by_name TEXT,
  review_comment TEXT,
  created_at TEXT NOT NULL,
  reviewed_at TEXT
);

CREATE TABLE IF NOT EXISTS policy_decision_records (
  decision_id TEXT PRIMARY KEY,
  grievance_id TEXT NOT NULL REFERENCES grievances(grievance_id) ON DELETE CASCADE,
  policy_version_id TEXT NOT NULL,
  matched_category_id TEXT NOT NULL,
  matched_rule_summary TEXT NOT NULL DEFAULT '',
  department_id TEXT NOT NULL,
  department_name TEXT NOT NULL,
  sla_days INTEGER NOT NULL,
  priority TEXT NOT NULL,
  confidence REAL NOT NULL DEFAULT 0,
  locality_rule_used INTEGER NOT NULL DEFAULT 0,
  human_review_required INTEGER NOT NULL DEFAULT 0,
  human_review_status TEXT NOT NULL DEFAULT 'NOT_REQUIRED',
  overridden_by_officer INTEGER NOT NULL DEFAULT 0,
  override_reason TEXT,
  shadow_version_id TEXT,
  shadow_department_id TEXT,
  shadow_differs INTEGER NOT NULL DEFAULT 0,
  explanation_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sla_holidays (
  holiday_date TEXT PRIMARY KEY,
  holiday_name TEXT NOT NULL,
  department_id TEXT NOT NULL DEFAULT '*',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_policy_approval_version ON policy_approval_requests(version_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_policy_decision_grv ON policy_decision_records(grievance_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_policy_decision_version ON policy_decision_records(policy_version_id, created_at DESC);

ALTER TABLE policy_approval_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE policy_decision_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE sla_holidays ENABLE ROW LEVEL SECURITY;
