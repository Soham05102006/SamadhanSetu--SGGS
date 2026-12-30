-- Rollback script for HackFusion 4.0 Extension 03 additions
-- Safely reverts Extension 03 additive tables/columns on a test database.

DROP TABLE IF EXISTS grievance_task_evidence;
DROP TABLE IF EXISTS task_loop_detection_rules;

DROP INDEX IF EXISTS idx_task_alerts_senior_status;
DROP INDEX IF EXISTS idx_task_alerts_status_created;
DROP INDEX IF EXISTS idx_task_transfers_dept;
DROP INDEX IF EXISTS idx_task_transfers_idem;
DROP INDEX IF EXISTS idx_task_deps_task_up;
DROP INDEX IF EXISTS idx_grv_tasks_dept_status_due;
DROP INDEX IF EXISTS idx_grv_tasks_staff;
DROP INDEX IF EXISTS idx_grv_tasks_idem;

ALTER TABLE task_handoff_alerts
  DROP COLUMN IF EXISTS idempotency_key,
  DROP COLUMN IF EXISTS reviewed_at,
  DROP COLUMN IF EXISTS resolution_remarks,
  DROP COLUMN IF EXISTS resolution_action,
  DROP COLUMN IF EXISTS reviewer_name,
  DROP COLUMN IF EXISTS reviewer_user_id,
  DROP COLUMN IF EXISTS accountable_officer_id,
  DROP COLUMN IF EXISTS accountable_department_id,
  DROP COLUMN IF EXISTS transfer_count,
  DROP COLUMN IF EXISTS original_department_id;

ALTER TABLE task_transfer_history
  DROP COLUMN IF EXISTS idempotency_key,
  DROP COLUMN IF EXISTS material_change_details,
  DROP COLUMN IF EXISTS transfer_status,
  DROP COLUMN IF EXISTS transferred_by_name,
  DROP COLUMN IF EXISTS transferred_by_user_id;

ALTER TABLE task_dependencies
  DROP COLUMN IF EXISTS created_by_user_id,
  DROP COLUMN IF EXISTS dependency_type;

ALTER TABLE grievance_tasks
  DROP COLUMN IF EXISTS idempotency_key,
  DROP COLUMN IF EXISTS needs_senior_review,
  DROP COLUMN IF EXISTS reviewed_at,
  DROP COLUMN IF EXISTS reviewer_comment,
  DROP COLUMN IF EXISTS reviewer_name,
  DROP COLUMN IF EXISTS reviewer_user_id,
  DROP COLUMN IF EXISTS assigned_by_name,
  DROP COLUMN IF EXISTS assigned_by_user_id,
  DROP COLUMN IF EXISTS created_by_name,
  DROP COLUMN IF EXISTS created_by_user_id,
  DROP COLUMN IF EXISTS completion_remarks,
  DROP COLUMN IF EXISTS completed_at,
  DROP COLUMN IF EXISTS started_at,
  DROP COLUMN IF EXISTS priority,
  DROP COLUMN IF EXISTS assigned_staff_name,
  DROP COLUMN IF EXISTS assigned_staff_id;
