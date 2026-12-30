-- HackFusion 4.0 Extension 03: Department Dependencies and Hand-off Loops
-- Strictly additive & idempotent migration. Preserves all existing grievance, staff_task, and grievance_task records.

-- 1. Extend grievance_tasks with full multi-department task lifecycle metadata
ALTER TABLE grievance_tasks ADD COLUMN IF NOT EXISTS assigned_staff_id TEXT;
ALTER TABLE grievance_tasks ADD COLUMN IF NOT EXISTS assigned_staff_name TEXT;
ALTER TABLE grievance_tasks ADD COLUMN IF NOT EXISTS priority TEXT NOT NULL DEFAULT 'MEDIUM';
ALTER TABLE grievance_tasks ADD COLUMN IF NOT EXISTS started_at TEXT;
ALTER TABLE grievance_tasks ADD COLUMN IF NOT EXISTS completed_at TEXT;
ALTER TABLE grievance_tasks ADD COLUMN IF NOT EXISTS completion_remarks TEXT;
ALTER TABLE grievance_tasks ADD COLUMN IF NOT EXISTS created_by_user_id TEXT;
ALTER TABLE grievance_tasks ADD COLUMN IF NOT EXISTS created_by_name TEXT;
ALTER TABLE grievance_tasks ADD COLUMN IF NOT EXISTS assigned_by_user_id TEXT;
ALTER TABLE grievance_tasks ADD COLUMN IF NOT EXISTS assigned_by_name TEXT;
ALTER TABLE grievance_tasks ADD COLUMN IF NOT EXISTS reviewer_user_id TEXT;
ALTER TABLE grievance_tasks ADD COLUMN IF NOT EXISTS reviewer_name TEXT;
ALTER TABLE grievance_tasks ADD COLUMN IF NOT EXISTS reviewer_comment TEXT;
ALTER TABLE grievance_tasks ADD COLUMN IF NOT EXISTS reviewed_at TEXT;
ALTER TABLE grievance_tasks ADD COLUMN IF NOT EXISTS needs_senior_review INTEGER NOT NULL DEFAULT 0;
ALTER TABLE grievance_tasks ADD COLUMN IF NOT EXISTS idempotency_key TEXT;

-- Normalize legacy statuses safely while preserving data
UPDATE grievance_tasks SET status = 'AVAILABLE' WHERE status = 'READY';
UPDATE grievance_tasks SET status = 'NEEDS_SENIOR_REVIEW', needs_senior_review = 1 WHERE status = 'FROZEN_LOOP';

CREATE UNIQUE INDEX IF NOT EXISTS idx_grv_tasks_idem
  ON grievance_tasks(grievance_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_grv_tasks_staff
  ON grievance_tasks(assigned_staff_id, status);
CREATE INDEX IF NOT EXISTS idx_grv_tasks_dept_status_due
  ON grievance_tasks(department_id, status, due_date);

-- 2. Extend task_dependencies with dependency_type & creator metadata
ALTER TABLE task_dependencies ADD COLUMN IF NOT EXISTS dependency_type TEXT NOT NULL DEFAULT 'FINISH_TO_START';
ALTER TABLE task_dependencies ADD COLUMN IF NOT EXISTS created_by_user_id TEXT;

CREATE INDEX IF NOT EXISTS idx_task_deps_task_up
  ON task_dependencies(task_id, depends_on_task_id);

-- 3. Multi-department task evidence attachments
CREATE TABLE IF NOT EXISTS grievance_task_evidence (
  evidence_id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL REFERENCES grievance_tasks(task_id) ON DELETE CASCADE,
  grievance_id TEXT NOT NULL REFERENCES grievances(grievance_id) ON DELETE CASCADE,
  submitted_by_user_id TEXT NOT NULL,
  submitted_by_name TEXT NOT NULL,
  work_performed TEXT NOT NULL DEFAULT '',
  completion_remarks TEXT NOT NULL DEFAULT '',
  file_name TEXT,
  mime_type TEXT,
  size_bytes INTEGER NOT NULL DEFAULT 0,
  storage_path TEXT,
  review_status TEXT NOT NULL DEFAULT 'PENDING',
  reviewer_user_id TEXT,
  reviewer_comment TEXT,
  created_at TEXT NOT NULL,
  reviewed_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_grv_task_evidence_task ON grievance_task_evidence(task_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_grv_task_evidence_grv ON grievance_task_evidence(grievance_id, created_at DESC);

-- 4. Extend task_transfer_history with transfer actor, status, material change details, and idempotency
ALTER TABLE task_transfer_history ADD COLUMN IF NOT EXISTS transferred_by_user_id TEXT;
ALTER TABLE task_transfer_history ADD COLUMN IF NOT EXISTS transferred_by_name TEXT;
ALTER TABLE task_transfer_history ADD COLUMN IF NOT EXISTS transfer_status TEXT NOT NULL DEFAULT 'ALLOWED';
ALTER TABLE task_transfer_history ADD COLUMN IF NOT EXISTS material_change_details TEXT;
ALTER TABLE task_transfer_history ADD COLUMN IF NOT EXISTS idempotency_key TEXT;

UPDATE task_transfer_history
SET transfer_status = 'BLOCKED_LOOP'
WHERE blocked_as_loop = 1 AND transfer_status = 'ALLOWED';

CREATE UNIQUE INDEX IF NOT EXISTS idx_task_transfers_idem
  ON task_transfer_history(task_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_task_transfers_dept
  ON task_transfer_history(from_department_id, to_department_id, created_at DESC);

-- 5. Extend task_handoff_alerts with accountability, transfer count, senior review & resolution fields
ALTER TABLE task_handoff_alerts ADD COLUMN IF NOT EXISTS original_department_id TEXT;
ALTER TABLE task_handoff_alerts ADD COLUMN IF NOT EXISTS transfer_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE task_handoff_alerts ADD COLUMN IF NOT EXISTS accountable_department_id TEXT;
ALTER TABLE task_handoff_alerts ADD COLUMN IF NOT EXISTS accountable_officer_id TEXT;
ALTER TABLE task_handoff_alerts ADD COLUMN IF NOT EXISTS reviewer_user_id TEXT;
ALTER TABLE task_handoff_alerts ADD COLUMN IF NOT EXISTS reviewer_name TEXT;
ALTER TABLE task_handoff_alerts ADD COLUMN IF NOT EXISTS resolution_action TEXT;
ALTER TABLE task_handoff_alerts ADD COLUMN IF NOT EXISTS resolution_remarks TEXT;
ALTER TABLE task_handoff_alerts ADD COLUMN IF NOT EXISTS reviewed_at TEXT;
ALTER TABLE task_handoff_alerts ADD COLUMN IF NOT EXISTS idempotency_key TEXT;

CREATE INDEX IF NOT EXISTS idx_task_alerts_status_created ON task_handoff_alerts(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_task_alerts_senior_status ON task_handoff_alerts(assigned_senior_user_id, status);

-- 6. Configurable loop detection rules
CREATE TABLE IF NOT EXISTS task_loop_detection_rules (
  rule_id TEXT PRIMARY KEY,
  rule_name TEXT NOT NULL,
  max_unchanged_revisits INTEGER NOT NULL DEFAULT 1,
  min_transfers_before_loop INTEGER NOT NULL DEFAULT 2,
  require_material_change INTEGER NOT NULL DEFAULT 1,
  freeze_on_loop INTEGER NOT NULL DEFAULT 1,
  auto_escalate_to_senior INTEGER NOT NULL DEFAULT 1,
  is_active INTEGER NOT NULL DEFAULT 1,
  updated_by TEXT,
  updated_at TEXT NOT NULL
);

INSERT INTO task_loop_detection_rules (
  rule_id, rule_name, max_unchanged_revisits, min_transfers_before_loop,
  require_material_change, freeze_on_loop, auto_escalate_to_senior, is_active, updated_by, updated_at
) VALUES (
  'RULE-DEFAULT',
  'Standard Unchanged Hand-off Loop Guard (A -> B -> A)',
  1,
  2,
  1,
  1,
  1,
  1,
  'SYSTEM',
  '2026-12-30T00:00:00.000Z'
) ON CONFLICT (rule_id) DO NOTHING;

-- Enable Row Level Security on new tables
ALTER TABLE grievance_task_evidence ENABLE ROW LEVEL SECURITY;
ALTER TABLE task_loop_detection_rules ENABLE ROW LEVEL SECURITY;
