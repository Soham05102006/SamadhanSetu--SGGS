-- HackFusion 4.0: Extension E1 (Live Policy & Schema Changes) + Extension E5 (Offline Idempotency & Silent Citizens)
-- Strictly additive and non-destructive. Existing grievance records, IDs, and audit logs remain intact.

CREATE TABLE IF NOT EXISTS policy_versions (
  version_id TEXT PRIMARY KEY,
  version_name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'DRAFT',
  validation_status TEXT NOT NULL DEFAULT 'PENDING',
  validation_report_json TEXT NOT NULL DEFAULT '{}',
  checksum TEXT NOT NULL,
  uploaded_by TEXT,
  created_at TEXT NOT NULL,
  activated_at TEXT,
  previous_active_version_id TEXT
);

CREATE TABLE IF NOT EXISTS policy_departments (
  version_id TEXT NOT NULL REFERENCES policy_versions(version_id) ON DELETE CASCADE,
  department_id TEXT NOT NULL,
  department_name TEXT NOT NULL,
  service_scope TEXT NOT NULL,
  jurisdiction_type TEXT NOT NULL,
  jurisdiction_mapping TEXT NOT NULL,
  contact_email_demo TEXT NOT NULL,
  contact_channel TEXT NOT NULL,
  mock_webhook_id TEXT NOT NULL,
  is_real_contact INTEGER NOT NULL DEFAULT 0,
  notes TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (version_id, department_id)
);

CREATE TABLE IF NOT EXISTS policy_categories (
  version_id TEXT NOT NULL REFERENCES policy_versions(version_id) ON DELETE CASCADE,
  category_id TEXT NOT NULL,
  category TEXT NOT NULL,
  subcategory TEXT NOT NULL,
  responsible_department_id TEXT NOT NULL,
  responsible_department TEXT NOT NULL,
  default_assignee TEXT NOT NULL,
  sla_days INTEGER NOT NULL,
  sensitive INTEGER NOT NULL DEFAULT 0,
  identity_hiding INTEGER NOT NULL DEFAULT 0,
  default_priority TEXT NOT NULL,
  auto_resolution_allowed INTEGER NOT NULL DEFAULT 1,
  policy_note TEXT NOT NULL DEFAULT '',
  required_fields TEXT NOT NULL DEFAULT '',
  evidence_mode TEXT NOT NULL DEFAULT 'standard',
  escalation_hours TEXT NOT NULL DEFAULT '24|12',
  PRIMARY KEY (version_id, category_id)
);

CREATE TABLE IF NOT EXISTS policy_fields (
  version_id TEXT NOT NULL REFERENCES policy_versions(version_id) ON DELETE CASCADE,
  field_id TEXT NOT NULL,
  prompt TEXT NOT NULL,
  field_type TEXT NOT NULL,
  field_constraint TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (version_id, field_id)
);

CREATE TABLE IF NOT EXISTS policy_local_rules (
  version_id TEXT NOT NULL REFERENCES policy_versions(version_id) ON DELETE CASCADE,
  category_id TEXT NOT NULL,
  taluka TEXT NOT NULL,
  department_id TEXT NOT NULL,
  sla_days INTEGER NOT NULL,
  require_review INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (version_id, category_id, taluka)
);

CREATE TABLE IF NOT EXISTS policy_activation_logs (
  log_id TEXT PRIMARY KEY,
  action_type TEXT NOT NULL,
  from_version_id TEXT,
  to_version_id TEXT NOT NULL,
  actor_user_id TEXT,
  actor_name TEXT NOT NULL,
  summary TEXT NOT NULL,
  details_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS submission_idempotency (
  citizen_user_id TEXT NOT NULL,
  client_submission_id TEXT NOT NULL,
  grievance_id TEXT NOT NULL REFERENCES grievances(grievance_id) ON DELETE RESTRICT,
  response_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (citizen_user_id, client_submission_id)
);

ALTER TABLE grievances ADD COLUMN IF NOT EXISTS policy_version_id TEXT;
ALTER TABLE grievances ADD COLUMN IF NOT EXISTS answers_json TEXT NOT NULL DEFAULT '{}';
ALTER TABLE grievances ADD COLUMN IF NOT EXISTS evidence_mode TEXT;
ALTER TABLE grievances ADD COLUMN IF NOT EXISTS escalation_hours TEXT;
ALTER TABLE grievances ADD COLUMN IF NOT EXISTS due_date TEXT;

ALTER TABLE info_requests ADD COLUMN IF NOT EXISTS response_deadline_at TEXT;
ALTER TABLE info_requests ADD COLUMN IF NOT EXISTS reminder_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE info_requests ADD COLUMN IF NOT EXISTS last_reminded_at TEXT;
ALTER TABLE info_requests ADD COLUMN IF NOT EXISTS followup_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE info_requests ADD COLUMN IF NOT EXISTS last_followup_at TEXT;
ALTER TABLE info_requests ADD COLUMN IF NOT EXISTS citizen_response_state TEXT NOT NULL DEFAULT 'AWAITING_RESPONSE';
ALTER TABLE info_requests ADD COLUMN IF NOT EXISTS requires_officer_attention INTEGER NOT NULL DEFAULT 0;
ALTER TABLE info_requests ADD COLUMN IF NOT EXISTS delivery_status TEXT NOT NULL DEFAULT 'SENT';

CREATE INDEX IF NOT EXISTS idx_policy_versions_status ON policy_versions(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_policy_local_rules_lookup ON policy_local_rules(version_id, category_id, taluka);
CREATE INDEX IF NOT EXISTS idx_policy_activation_logs_created ON policy_activation_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_grievances_policy_version ON grievances(policy_version_id);
CREATE INDEX IF NOT EXISTS idx_info_requests_silent ON info_requests(status, citizen_response_state, response_deadline_at);
CREATE INDEX IF NOT EXISTS idx_submission_idempotency_grv ON submission_idempotency(grievance_id);

ALTER TABLE policy_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE policy_departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE policy_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE policy_fields ENABLE ROW LEVEL SECURITY;
ALTER TABLE policy_local_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE policy_activation_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE submission_idempotency ENABLE ROW LEVEL SECURITY;
