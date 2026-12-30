-- Before & After Work Photo Documentation table (non-destructive additive migration)
CREATE TABLE IF NOT EXISTS work_photos (
  photo_id TEXT PRIMARY KEY,
  grievance_id TEXT NOT NULL REFERENCES grievances(grievance_id) ON DELETE CASCADE,
  category TEXT NOT NULL CHECK (category IN ('BEFORE', 'PROGRESS', 'AFTER')),
  storage_key TEXT NOT NULL,
  original_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  uploaded_by_user_id TEXT NOT NULL,
  uploaded_by_role TEXT NOT NULL,
  uploaded_at TEXT NOT NULL,
  verification_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (verification_status IN ('PENDING', 'APPROVED', 'REJECTED', 'MORE_PHOTOS_REQUESTED')),
  verified_by_officer_id TEXT,
  verified_by_name TEXT,
  verified_at TEXT,
  verification_note TEXT
);

CREATE INDEX IF NOT EXISTS idx_work_photos_grv_cat ON work_photos(grievance_id, category, uploaded_at DESC);
CREATE INDEX IF NOT EXISTS idx_work_photos_status ON work_photos(verification_status, uploaded_at DESC);
