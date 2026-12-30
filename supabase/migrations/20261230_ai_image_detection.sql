-- AI Image Detection Module Migration for SamadhanSetu
-- Safe & additive: links to existing grievances, attachments, grievance_tasks, categories, departments, and users.

CREATE TABLE IF NOT EXISTS complaint_images (
  image_id TEXT PRIMARY KEY,
  grievance_id TEXT REFERENCES grievances(grievance_id) ON DELETE CASCADE,
  attachment_id TEXT REFERENCES attachments(attachment_id) ON DELETE SET NULL,
  uploaded_by_user_id TEXT REFERENCES users(user_id) ON DELETE SET NULL,
  original_filename TEXT NOT NULL,
  safe_filename TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  file_size_bytes INTEGER NOT NULL,
  width INTEGER,
  height INTEGER,
  blur_score DOUBLE PRECISION,
  is_blurry INTEGER NOT NULL DEFAULT 0,
  quality_status TEXT NOT NULL DEFAULT 'VALID',
  quality_warnings_json TEXT NOT NULL DEFAULT '[]',
  sha256_hash TEXT NOT NULL,
  perceptual_hash TEXT NOT NULL DEFAULT '',
  duplicate_of_image_id TEXT REFERENCES complaint_images(image_id) ON DELETE SET NULL,
  similarity_score DOUBLE PRECISION NOT NULL DEFAULT 0,
  storage_bucket TEXT NOT NULL DEFAULT 'grievance-uploads',
  storage_path TEXT NOT NULL,
  preprocessed_path TEXT,
  analysis_status TEXT NOT NULL DEFAULT 'ANALYZED',
  analysis_provider TEXT NOT NULL DEFAULT 'gemini-vision',
  model_identifier TEXT NOT NULL DEFAULT '',
  analysis_latency_ms INTEGER NOT NULL DEFAULT 0,
  requires_human_review INTEGER NOT NULL DEFAULT 0,
  raw_summary TEXT NOT NULL DEFAULT '',
  error_message TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_complaint_images_grievance ON complaint_images(grievance_id);
CREATE INDEX IF NOT EXISTS idx_complaint_images_uploader ON complaint_images(uploaded_by_user_id);
CREATE INDEX IF NOT EXISTS idx_complaint_images_sha256 ON complaint_images(sha256_hash);
CREATE INDEX IF NOT EXISTS idx_complaint_images_phash ON complaint_images(perceptual_hash);
CREATE INDEX IF NOT EXISTS idx_complaint_images_created ON complaint_images(created_at DESC);

CREATE TABLE IF NOT EXISTS image_detections (
  detection_id TEXT PRIMARY KEY,
  image_id TEXT NOT NULL REFERENCES complaint_images(image_id) ON DELETE CASCADE,
  grievance_id TEXT REFERENCES grievances(grievance_id) ON DELETE CASCADE,
  issue_name TEXT NOT NULL,
  category_key TEXT NOT NULL,
  category_label TEXT NOT NULL,
  mapped_category_id TEXT REFERENCES categories(category_id) ON DELETE SET NULL,
  mapped_department_id TEXT REFERENCES departments(department_id) ON DELETE SET NULL,
  mapped_department_name TEXT NOT NULL,
  description TEXT NOT NULL,
  severity TEXT NOT NULL,
  confidence DOUBLE PRECISION NOT NULL,
  recommended_action TEXT NOT NULL,
  requires_human_review INTEGER NOT NULL DEFAULT 0,
  safety_hazard INTEGER NOT NULL DEFAULT 0,
  bbox_json TEXT,
  linked_task_id TEXT REFERENCES grievance_tasks(task_id) ON DELETE SET NULL,
  assigned_officer_user_id TEXT REFERENCES users(user_id) ON DELETE SET NULL,
  assigned_officer_name TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_image_detections_image ON image_detections(image_id);
CREATE INDEX IF NOT EXISTS idx_image_detections_grievance ON image_detections(grievance_id);
CREATE INDEX IF NOT EXISTS idx_image_detections_dept ON image_detections(mapped_department_id);
CREATE INDEX IF NOT EXISTS idx_image_detections_task ON image_detections(linked_task_id);
CREATE INDEX IF NOT EXISTS idx_image_detections_severity ON image_detections(severity);

CREATE TABLE IF NOT EXISTS image_audit_logs (
  audit_id TEXT PRIMARY KEY,
  image_id TEXT REFERENCES complaint_images(image_id) ON DELETE CASCADE,
  grievance_id TEXT REFERENCES grievances(grievance_id) ON DELETE CASCADE,
  actor_user_id TEXT,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'SUCCESS',
  details_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_image_audit_logs_image ON image_audit_logs(image_id);
CREATE INDEX IF NOT EXISTS idx_image_audit_logs_grievance ON image_audit_logs(grievance_id);
CREATE INDEX IF NOT EXISTS idx_image_audit_logs_created ON image_audit_logs(created_at DESC);
