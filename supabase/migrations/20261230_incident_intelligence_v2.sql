-- E4 / Incident Intelligence v2: Multi-signal similarity scores, configurable thresholds, and incident audit history
CREATE TABLE IF NOT EXISTS incident_similarity_scores (
  score_id TEXT PRIMARY KEY,
  grievance_id TEXT NOT NULL REFERENCES grievances(grievance_id) ON DELETE CASCADE,
  candidate_grievance_id TEXT REFERENCES grievances(grievance_id) ON DELETE SET NULL,
  incident_id TEXT REFERENCES incidents(incident_id) ON DELETE SET NULL,
  text_score DOUBLE PRECISION NOT NULL DEFAULT 0,
  location_score DOUBLE PRECISION NOT NULL DEFAULT 0,
  department_score DOUBLE PRECISION NOT NULL DEFAULT 0,
  time_score DOUBLE PRECISION NOT NULL DEFAULT 0,
  image_score DOUBLE PRECISION NOT NULL DEFAULT 0,
  identifier_score DOUBLE PRECISION NOT NULL DEFAULT 0,
  total_score DOUBLE PRECISION NOT NULL DEFAULT 0,
  decision TEXT NOT NULL,
  matched_identifiers_json TEXT NOT NULL DEFAULT '[]',
  explanation TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS incident_audit_logs (
  audit_id TEXT PRIMARY KEY,
  incident_id TEXT,
  grievance_id TEXT NOT NULL REFERENCES grievances(grievance_id) ON DELETE CASCADE,
  action TEXT NOT NULL,
  actor_user_id TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  actor_name TEXT NOT NULL,
  previous_incident_id TEXT,
  new_incident_id TEXT,
  reason TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS incident_similarity_config (
  config_id TEXT PRIMARY KEY,
  strong_match_threshold DOUBLE PRECISION NOT NULL DEFAULT 90,
  possible_match_threshold DOUBLE PRECISION NOT NULL DEFAULT 75,
  max_geo_distance_km DOUBLE PRECISION NOT NULL DEFAULT 1.5,
  window_days INTEGER NOT NULL DEFAULT 14,
  updated_by TEXT,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_inc_sim_grv ON incident_similarity_scores(grievance_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_inc_audit_inc ON incident_audit_logs(incident_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_inc_audit_grv ON incident_audit_logs(grievance_id, created_at DESC);
