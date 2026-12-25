-- SamadhanSetu PostgreSQL Performance Indexes (Non-Destructive, Idempotent)
-- Supports complaint queue filtering/sorting, officer leave lookups,
-- staff task queues, session verification, and audit pagination.

CREATE INDEX IF NOT EXISTS idx_grievances_queue_scope
  ON grievances(is_quarantined, department_id, status, submission_date);

CREATE INDEX IF NOT EXISTS idx_grievances_admin_queue
  ON grievances(is_quarantined, status, priority, submission_date DESC);

CREATE INDEX IF NOT EXISTS idx_grievances_sla_status
  ON grievances(status, is_quarantined, sla_risk_level, submission_date DESC);

CREATE INDEX IF NOT EXISTS idx_grievances_cat_quar
  ON grievances(category_id, is_quarantined, submission_date DESC);

CREATE INDEX IF NOT EXISTS idx_grievances_quar_sub_id
  ON grievances(is_quarantined, submission_date DESC, grievance_id DESC);

CREATE INDEX IF NOT EXISTS idx_user_sessions_user
  ON user_sessions(user_id, status, last_active_at DESC);

CREATE INDEX IF NOT EXISTS idx_leave_officer
  ON officer_leave_requests(officer_user_id, status);

CREATE INDEX IF NOT EXISTS idx_staff_tasks_staff
  ON staff_tasks(assigned_user_id, assigned_staff_id, status);

CREATE INDEX IF NOT EXISTS idx_staff_tasks_dept
  ON staff_tasks(department_id, grievance_id, status);

CREATE INDEX IF NOT EXISTS idx_staff_evidence_task
  ON staff_task_evidence(task_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_audit_grv_created
  ON audit_events(grievance_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_mock_notifications_created
  ON mock_notifications(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_mock_work_orders_created
  ON mock_work_orders(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_grievances_active_coords
  ON grievances(is_quarantined, submission_date DESC)
  WHERE latitude IS NOT NULL AND longitude IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_grievances_citizen_sub
  ON grievances(citizen_user_id, is_quarantined, submission_date DESC);

CREATE INDEX IF NOT EXISTS idx_grievances_dept_sub
  ON grievances(department_id, is_quarantined, submission_date DESC);
