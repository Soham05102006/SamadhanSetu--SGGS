-- HackFusion 4.0: E4 – Field Verification and Anti-Spoofing
-- Safe, additive migration extending existing staff_task_evidence.

ALTER TABLE staff_task_evidence
  ADD COLUMN IF NOT EXISTS submitted_lat DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS submitted_lng DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS submitted_accuracy_m DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS sha256_hash TEXT,
  ADD COLUMN IF NOT EXISTS phash TEXT;

CREATE INDEX IF NOT EXISTS idx_staff_evidence_sha256
  ON staff_task_evidence(sha256_hash)
  WHERE sha256_hash IS NOT NULL;

CREATE TABLE IF NOT EXISTS evidence_verifications (
  verification_id TEXT PRIMARY KEY,
  grievance_id TEXT NOT NULL,
  task_id TEXT NOT NULL,
  evidence_id TEXT NOT NULL,
  original_attachment_id TEXT,
  version_number INTEGER NOT NULL DEFAULT 1,
  verification_status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (verification_status IN (
      'PENDING',
      'PROCESSING',
      'VERIFIED_FOR_REVIEW',
      'REVIEW_REQUIRED',
      'SUSPICIOUS',
      'APPROVED',
      'REJECTED',
      'ADDITIONAL_EVIDENCE_REQUIRED'
    )),
  duplicate_result TEXT,
  location_result TEXT,
  metadata_result TEXT,
  visual_comparison_result TEXT,
  warning_count INTEGER NOT NULL DEFAULT 0,
  warning_details_json TEXT NOT NULL DEFAULT '[]',
  verification_details_json TEXT NOT NULL DEFAULT '{}',
  report_text TEXT NOT NULL DEFAULT '',
  confidence_note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_ev_verif_grievance ON evidence_verifications(grievance_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ev_verif_task ON evidence_verifications(task_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ev_verif_evidence ON evidence_verifications(evidence_id, version_number DESC);
CREATE INDEX IF NOT EXISTS idx_ev_verif_status ON evidence_verifications(verification_status, created_at DESC);

CREATE TABLE IF NOT EXISTS evidence_verification_checks (
  check_id TEXT PRIMARY KEY,
  verification_id TEXT NOT NULL REFERENCES evidence_verifications(verification_id) ON DELETE CASCADE,
  check_key TEXT NOT NULL,
  check_label TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('PASSED', 'WARNING', 'SUSPICIOUS', 'UNAVAILABLE', 'INFO')),
  summary TEXT NOT NULL,
  details_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_ev_checks_verif ON evidence_verification_checks(verification_id, check_key);

CREATE TABLE IF NOT EXISTS evidence_review_history (
  review_id TEXT PRIMARY KEY,
  verification_id TEXT NOT NULL REFERENCES evidence_verifications(verification_id) ON DELETE CASCADE,
  grievance_id TEXT NOT NULL,
  task_id TEXT NOT NULL,
  evidence_id TEXT NOT NULL,
  decision TEXT NOT NULL CHECK (decision IN ('APPROVED', 'REJECTED', 'ADDITIONAL_EVIDENCE_REQUIRED', 'SENT_BACK')),
  reason_code TEXT,
  reason_text TEXT NOT NULL DEFAULT '',
  reviewer_user_id TEXT NOT NULL,
  reviewer_name TEXT NOT NULL,
  reviewer_role TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_ev_review_verif ON evidence_review_history(verification_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ev_review_grv ON evidence_review_history(grievance_id, created_at DESC);
