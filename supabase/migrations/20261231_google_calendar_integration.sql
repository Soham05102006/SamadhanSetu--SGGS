-- Google Calendar Integration for Staff Portal (non-destructive additive migration)

ALTER TABLE staff_tasks ADD COLUMN IF NOT EXISTS task_date TEXT;
ALTER TABLE staff_tasks ADD COLUMN IF NOT EXISTS due_time TEXT;
ALTER TABLE staff_tasks ADD COLUMN IF NOT EXISTS submission_date TEXT;
ALTER TABLE staff_tasks ADD COLUMN IF NOT EXISTS completed_at TEXT;
ALTER TABLE staff_tasks ADD COLUMN IF NOT EXISTS google_event_id TEXT;
ALTER TABLE staff_tasks ADD COLUMN IF NOT EXISTS google_calendar_id TEXT;
ALTER TABLE staff_tasks ADD COLUMN IF NOT EXISTS google_event_link TEXT;
ALTER TABLE staff_tasks ADD COLUMN IF NOT EXISTS google_sync_status TEXT NOT NULL DEFAULT 'NOT_CONNECTED';
ALTER TABLE staff_tasks ADD COLUMN IF NOT EXISTS google_sync_error TEXT;
ALTER TABLE staff_tasks ADD COLUMN IF NOT EXISTS google_last_synced_at TEXT;

CREATE INDEX IF NOT EXISTS idx_staff_tasks_google_event ON staff_tasks(google_event_id);

CREATE TABLE IF NOT EXISTS google_calendar_connections (
  connection_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL UNIQUE,
  google_account_email TEXT NOT NULL,
  encrypted_refresh_token TEXT NOT NULL,
  calendar_id TEXT NOT NULL DEFAULT 'primary',
  connection_status TEXT NOT NULL DEFAULT 'CONNECTED' CHECK (connection_status IN ('CONNECTED', 'REVOKED', 'EXPIRED', 'DISCONNECTED')),
  scopes TEXT NOT NULL DEFAULT '',
  connected_at TEXT NOT NULL,
  last_synced_at TEXT,
  revoked_at TEXT,
  last_error TEXT,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_gcal_connections_user ON google_calendar_connections(user_id, connection_status);

CREATE TABLE IF NOT EXISTS google_calendar_audit_logs (
  log_id TEXT PRIMARY KEY,
  task_id TEXT,
  grievance_id TEXT,
  user_id TEXT,
  actor_user_id TEXT,
  event_type TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('SUCCESS', 'FAILED', 'SKIPPED')),
  details TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_gcal_audit_task ON google_calendar_audit_logs(task_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_gcal_audit_user ON google_calendar_audit_logs(user_id, created_at DESC);

ALTER TABLE google_calendar_connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE google_calendar_audit_logs ENABLE ROW LEVEL SECURITY;
