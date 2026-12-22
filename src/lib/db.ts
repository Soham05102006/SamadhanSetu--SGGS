import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { getSeededDemoPassword } from "./demo-credentials";
import { hashPasswordScrypt } from "./password-utils";
import { parseCsv } from "./csv";

const DATA_DIR = path.join(process.cwd(), "data");
const DB_PATH = path.join(DATA_DIR, "samadhansetu.db");
const SEED_DIR = path.join(DATA_DIR, "seed");
export const UPLOADS_DIR = path.join(DATA_DIR, "uploads");
export const EMAIL_ATTACHMENTS_DIR = path.join(DATA_DIR, "email_attachments");

const globalForDb = globalThis as typeof globalThis & { __samadhanDbInstance?: DatabaseSync; __samadhanDbInitialized?: boolean; };


function ensureDirs() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  if (!fs.existsSync(EMAIL_ATTACHMENTS_DIR)) fs.mkdirSync(EMAIL_ATTACHMENTS_DIR, { recursive: true });
}

function createSchema(db: DatabaseSync) {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    PRAGMA foreign_keys = ON;
    PRAGMA temp_store = MEMORY;
    PRAGMA cache_size = -16000;
    PRAGMA busy_timeout = 5000;

    CREATE TABLE IF NOT EXISTS departments (
      department_id TEXT PRIMARY KEY,
      department_name TEXT NOT NULL,
      service_scope TEXT NOT NULL,
      jurisdiction_type TEXT NOT NULL,
      jurisdiction_mapping TEXT NOT NULL,
      contact_email_demo TEXT NOT NULL,
      contact_channel TEXT NOT NULL,
      mock_webhook_id TEXT NOT NULL,
      is_real_contact INTEGER NOT NULL DEFAULT 0,
      notes TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS categories (
      category_id TEXT PRIMARY KEY,
      category TEXT NOT NULL,
      subcategory TEXT NOT NULL,
      responsible_department_id TEXT NOT NULL REFERENCES departments(department_id),
      responsible_department TEXT NOT NULL,
      default_assignee TEXT NOT NULL,
      sla_days INTEGER NOT NULL,
      sensitive INTEGER NOT NULL DEFAULT 0,
      identity_hiding INTEGER NOT NULL DEFAULT 0,
      default_priority TEXT NOT NULL,
      auto_resolution_allowed INTEGER NOT NULL DEFAULT 1,
      policy_note TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS incidents (
      incident_id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      category_id TEXT NOT NULL REFERENCES categories(category_id),
      department_id TEXT NOT NULL REFERENCES departments(department_id),
      taluka TEXT NOT NULL,
      locality TEXT NOT NULL,
      status TEXT NOT NULL,
      priority TEXT NOT NULL,
      complaint_count INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS grievances (
      grievance_id TEXT PRIMARY KEY,
      complaint_text TEXT NOT NULL,
      language TEXT NOT NULL DEFAULT 'en',
      category_id TEXT NOT NULL REFERENCES categories(category_id),
      category TEXT NOT NULL,
      subcategory TEXT NOT NULL,
      department_id TEXT NOT NULL REFERENCES departments(department_id),
      broad_location_taluka TEXT NOT NULL,
      broad_location_locality TEXT NOT NULL,
      submission_date TEXT NOT NULL,
      resolution_date TEXT,
      status TEXT NOT NULL,
      resolution_text TEXT,
      citizen_feedback TEXT NOT NULL DEFAULT 'Not yet provided',
      priority TEXT NOT NULL,
      sla_days INTEGER NOT NULL,
      sensitive INTEGER NOT NULL DEFAULT 0,
      identity_hiding INTEGER NOT NULL DEFAULT 0,
      resolution_actor TEXT NOT NULL DEFAULT 'NOT_RESOLVED',
      ai_auto_closed INTEGER NOT NULL DEFAULT 0,
      data_origin TEXT NOT NULL DEFAULT 'CITIZEN_SUBMISSION',
      incident_id TEXT REFERENCES incidents(incident_id),
      ai_summary TEXT NOT NULL DEFAULT '',
      ai_confidence REAL NOT NULL DEFAULT 0.85,
      policy_flags_json TEXT NOT NULL DEFAULT '[]',
      completeness_status TEXT NOT NULL DEFAULT 'COMPLETE',
      missing_fields_json TEXT NOT NULL DEFAULT '[]',
      citizen_name TEXT,
      citizen_contact TEXT,
      is_quarantined INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS attachments (
      attachment_id TEXT PRIMARY KEY,
      grievance_id TEXT NOT NULL REFERENCES grievances(grievance_id) ON DELETE CASCADE,
      original_name TEXT NOT NULL,
      stored_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      storage_path TEXT NOT NULL,
      uploaded_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_events (
      event_id TEXT PRIMARY KEY,
      grievance_id TEXT NOT NULL REFERENCES grievances(grievance_id) ON DELETE CASCADE,
      actor_type TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      actor_name TEXT NOT NULL,
      model_name TEXT,
      confidence REAL,
      action TEXT NOT NULL,
      explanation TEXT NOT NULL,
      evidence_json TEXT NOT NULL DEFAULT '[]',
      policy_rationale TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS info_requests (
      request_id TEXT PRIMARY KEY,
      grievance_id TEXT NOT NULL REFERENCES grievances(grievance_id) ON DELETE CASCADE,
      requested_by_role TEXT NOT NULL,
      requested_by_name TEXT NOT NULL,
      question TEXT NOT NULL,
      citizen_response TEXT,
      status TEXT NOT NULL DEFAULT 'OPEN',
      created_at TEXT NOT NULL,
      responded_at TEXT
    );

    CREATE TABLE IF NOT EXISTS agent_runs (
      run_id TEXT PRIMARY KEY,
      grievance_id TEXT NOT NULL REFERENCES grievances(grievance_id) ON DELETE CASCADE,
      trace_id TEXT NOT NULL,
      agent_name TEXT NOT NULL,
      step_order INTEGER NOT NULL,
      confidence REAL,
      outcome TEXT NOT NULL,
      routing_decision TEXT NOT NULL,
      evidence_json TEXT NOT NULL DEFAULT '[]',
      policy_rule TEXT NOT NULL DEFAULT '',
      action_taken TEXT,
      duration_ms INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS mock_work_orders (
      work_order_id TEXT PRIMARY KEY,
      grievance_id TEXT NOT NULL REFERENCES grievances(grievance_id) ON DELETE CASCADE,
      department_id TEXT NOT NULL,
      title TEXT NOT NULL,
      status TEXT NOT NULL,
      actor TEXT NOT NULL,
      idempotency_key TEXT UNIQUE NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS mock_notifications (
      notification_id TEXT PRIMARY KEY,
      grievance_id TEXT NOT NULL REFERENCES grievances(grievance_id) ON DELETE CASCADE,
      channel TEXT NOT NULL,
      recipient_demo TEXT NOT NULL,
      message TEXT NOT NULL,
      idempotency_key TEXT UNIQUE NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS idempotency_keys (
      idempotency_key TEXT PRIMARY KEY,
      grievance_id TEXT NOT NULL,
      action_name TEXT NOT NULL,
      result_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      user_id TEXT PRIMARY KEY,
      email_demo TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      role TEXT NOT NULL,
      preferred_language TEXT NOT NULL DEFAULT 'en',
      must_change_password INTEGER NOT NULL DEFAULT 0,
      last_login_at TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS password_resets (
      reset_id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL,
      initiated_by TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      used_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS internal_requests (
      request_id TEXT PRIMARY KEY,
      subject TEXT NOT NULL,
      description TEXT NOT NULL,
      category TEXT NOT NULL,
      sender_user_id TEXT NOT NULL,
      sender_role TEXT NOT NULL,
      sender_name TEXT NOT NULL,
      recipient_user_id TEXT NOT NULL,
      recipient_role TEXT NOT NULL,
      recipient_name TEXT NOT NULL,
      priority TEXT NOT NULL DEFAULT 'MEDIUM',
      related_grievance_id TEXT,
      deadline TEXT,
      status TEXT NOT NULL DEFAULT 'Pending',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS internal_request_messages (
      message_id TEXT PRIMARY KEY,
      request_id TEXT NOT NULL REFERENCES internal_requests(request_id) ON DELETE CASCADE,
      sender_user_id TEXT NOT NULL,
      sender_role TEXT NOT NULL,
      sender_name TEXT NOT NULL,
      body TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS official_communications (
      comm_id TEXT PRIMARY KEY,
      comm_type TEXT NOT NULL DEFAULT 'DIRECT',
      subject TEXT NOT NULL,
      body TEXT NOT NULL,
      sender_user_id TEXT NOT NULL,
      sender_role TEXT NOT NULL,
      sender_name TEXT NOT NULL,
      recipient_user_id TEXT,
      recipient_role TEXT,
      department_id TEXT,
      is_read INTEGER NOT NULL DEFAULT 0,
      is_archived INTEGER NOT NULL DEFAULT 0,
      parent_comm_id TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_verifications (
      verification_id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
      decision TEXT NOT NULL,
      reason TEXT NOT NULL DEFAULT '',
      reviewed_by_user_id TEXT NOT NULL,
      reviewed_by_name TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_suspensions (
      suspension_id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
      action TEXT NOT NULL,
      suspension_type TEXT NOT NULL DEFAULT 'Temporary',
      duration_days INTEGER,
      reason TEXT NOT NULL,
      evidence_ids_json TEXT NOT NULL DEFAULT '[]',
      acted_by_user_id TEXT NOT NULL,
      acted_by_name TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_flags (
      flag_id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
      flag_type TEXT NOT NULL,
      reason TEXT NOT NULL,
      acted_by_user_id TEXT NOT NULL,
      acted_by_name TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS system_audit_events (
      event_id TEXT PRIMARY KEY,
      module TEXT NOT NULL,
      target_id TEXT NOT NULL,
      actor_user_id TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      actor_name TEXT NOT NULL,
      action TEXT NOT NULL,
      reason TEXT NOT NULL DEFAULT '',
      details_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS staff_assignments (
      assignment_id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
      department_id TEXT REFERENCES departments(department_id) ON DELETE CASCADE,
      category_id TEXT REFERENCES categories(category_id) ON DELETE CASCADE,
      is_primary INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_grievances_status ON grievances(status);
    CREATE INDEX IF NOT EXISTS idx_grievances_department ON grievances(department_id);
    CREATE INDEX IF NOT EXISTS idx_grievances_category ON grievances(category_id);
    CREATE INDEX IF NOT EXISTS idx_grievances_created ON grievances(submission_date, created_at);
    CREATE INDEX IF NOT EXISTS idx_grievances_location ON grievances(broad_location_taluka, broad_location_locality);
    CREATE INDEX IF NOT EXISTS idx_grievances_incident ON grievances(incident_id);
    CREATE INDEX IF NOT EXISTS idx_grievances_quarantined ON grievances(is_quarantined);
    CREATE INDEX IF NOT EXISTS idx_audit_grievance ON audit_events(grievance_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_agent_runs_grievance ON agent_runs(grievance_id, step_order);
    CREATE INDEX IF NOT EXISTS idx_agent_runs_trace ON agent_runs(trace_id);
    CREATE INDEX IF NOT EXISTS idx_staff_assign_user ON staff_assignments(user_id);
    CREATE INDEX IF NOT EXISTS idx_staff_assign_dept ON staff_assignments(department_id);
    CREATE INDEX IF NOT EXISTS idx_staff_assign_cat ON staff_assignments(category_id);
  `);

  // Safe migrations for existing SQLite databases
  const cols = db.prepare("PRAGMA table_info(grievances)").all() as Array<{ name: string }>;
  const existingCols = new Set(cols.map((c) => c.name));
  const migrations: Array<[string, string]> = [
    ["trace_id", "ALTER TABLE grievances ADD COLUMN trace_id TEXT"],
    ["sla_risk_level", "ALTER TABLE grievances ADD COLUMN sla_risk_level TEXT NOT NULL DEFAULT 'LOW'"],
    ["sla_risk_score", "ALTER TABLE grievances ADD COLUMN sla_risk_score REAL NOT NULL DEFAULT 0.1"],
    ["sla_risk_factors_json", "ALTER TABLE grievances ADD COLUMN sla_risk_factors_json TEXT NOT NULL DEFAULT '[]'"],
    ["routing_mode", "ALTER TABLE grievances ADD COLUMN routing_mode TEXT NOT NULL DEFAULT 'HUMAN_REVIEW'"],
    ["assigned_to_user_id", "ALTER TABLE grievances ADD COLUMN assigned_to_user_id TEXT"],
    ["assigned_team", "ALTER TABLE grievances ADD COLUMN assigned_team TEXT"],
    ["dispute_reason", "ALTER TABLE grievances ADD COLUMN dispute_reason TEXT"],
    ["reopen_count", "ALTER TABLE grievances ADD COLUMN reopen_count INTEGER NOT NULL DEFAULT 0"],
    ["citizen_user_id", "ALTER TABLE grievances ADD COLUMN citizen_user_id TEXT"],
    ["incident_match_status", "ALTER TABLE grievances ADD COLUMN incident_match_status TEXT NOT NULL DEFAULT 'NONE'"],
    ["incident_match_evidence_json", "ALTER TABLE grievances ADD COLUMN incident_match_evidence_json TEXT NOT NULL DEFAULT '[]'"],
    ["possible_incident_id", "ALTER TABLE grievances ADD COLUMN possible_incident_id TEXT"],
  ];
  for (const [colName, ddl] of migrations) {
    if (!existingCols.has(colName)) {
      db.exec(ddl);
    }
  }
  db.exec("CREATE INDEX IF NOT EXISTS idx_grievances_assigned ON grievances(assigned_to_user_id);");
  db.exec("CREATE INDEX IF NOT EXISTS idx_grievances_citizen_user ON grievances(citizen_user_id);");
  db.exec("CREATE INDEX IF NOT EXISTS idx_grievances_queue_scope ON grievances(is_quarantined, department_id, status, submission_date);");
  db.exec("CREATE INDEX IF NOT EXISTS idx_grievances_sla_risk ON grievances(sla_risk_level);");
  db.exec("CREATE INDEX IF NOT EXISTS idx_grievances_priority ON grievances(priority);");
  db.exec("CREATE INDEX IF NOT EXISTS idx_sys_audit_created ON system_audit_events(created_at DESC);");

  const userCols = db.prepare("PRAGMA table_info(users)").all() as Array<{ name: string }>;
  if (!userCols.some((c) => c.name === "preferred_language")) {
    db.exec("ALTER TABLE users ADD COLUMN preferred_language TEXT NOT NULL DEFAULT 'en'");
  }
  if (!userCols.some((c) => c.name === "must_change_password")) {
    db.exec("ALTER TABLE users ADD COLUMN must_change_password INTEGER NOT NULL DEFAULT 0");
  }
  if (!userCols.some((c) => c.name === "last_login_at")) {
    db.exec("ALTER TABLE users ADD COLUMN last_login_at TEXT");
  }
  if (!userCols.some((c) => c.name === "mobile_demo")) {
    db.exec("ALTER TABLE users ADD COLUMN mobile_demo TEXT");
  }
  if (!userCols.some((c) => c.name === "verification_status")) {
    db.exec("ALTER TABLE users ADD COLUMN verification_status TEXT NOT NULL DEFAULT 'Pending Verification'");
  }
  if (!userCols.some((c) => c.name === "account_status")) {
    db.exec("ALTER TABLE users ADD COLUMN account_status TEXT NOT NULL DEFAULT 'Active'");
  }
  if (!userCols.some((c) => c.name === "is_flagged")) {
    db.exec("ALTER TABLE users ADD COLUMN is_flagged INTEGER NOT NULL DEFAULT 0");
  }
  if (!userCols.some((c) => c.name === "flag_reason")) {
    db.exec("ALTER TABLE users ADD COLUMN flag_reason TEXT");
  }
  if (!userCols.some((c) => c.name === "avatar_path")) {
    db.exec("ALTER TABLE users ADD COLUMN avatar_path TEXT");
  }
  if (!userCols.some((c) => c.name === "password_hash")) {
    db.exec("ALTER TABLE users ADD COLUMN password_hash TEXT");
  }
  if (!userCols.some((c) => c.name === "password_updated_at")) {
    db.exec("ALTER TABLE users ADD COLUMN password_updated_at TEXT");
  }
  if (!userCols.some((c) => c.name === "first_name")) {
    db.exec("ALTER TABLE users ADD COLUMN first_name TEXT");
  }
  if (!userCols.some((c) => c.name === "last_name")) {
    db.exec("ALTER TABLE users ADD COLUMN last_name TEXT");
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS user_sessions (
      session_id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
      user_agent TEXT NOT NULL DEFAULT '',
      browser_label TEXT NOT NULL DEFAULT 'Web Browser',
      device_label TEXT NOT NULL DEFAULT 'Desktop / Web',
      ip_hint TEXT NOT NULL DEFAULT 'Local Session',
      status TEXT NOT NULL DEFAULT 'ACTIVE',
      created_at TEXT NOT NULL,
      last_active_at TEXT NOT NULL,
      revoked_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_user_sessions_user ON user_sessions(user_id, status, last_active_at DESC);
  `);
  db.exec("CREATE INDEX IF NOT EXISTS idx_users_citizen_mod ON users(role, account_status, verification_status);");
  db.exec("CREATE INDEX IF NOT EXISTS idx_req_recipient ON internal_requests(recipient_user_id, status);");
  db.exec("CREATE INDEX IF NOT EXISTS idx_req_sender ON internal_requests(sender_user_id, status);");
  db.exec("CREATE INDEX IF NOT EXISTS idx_comm_recipient ON official_communications(recipient_user_id, is_read);");

  // Super Admin Command Center schema extensions
  db.exec(`
    CREATE TABLE IF NOT EXISTS sla_escalation_rules (
      rule_id TEXT PRIMARY KEY,
      level_order INTEGER NOT NULL,
      level_name TEXT NOT NULL,
      trigger_condition TEXT NOT NULL,
      threshold_pct INTEGER NOT NULL DEFAULT 80,
      escalate_to_role TEXT NOT NULL,
      auto_notify INTEGER NOT NULL DEFAULT 1,
      description TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS officer_leave_requests (
      leave_id TEXT PRIMARY KEY,
      officer_user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
      officer_name TEXT NOT NULL,
      officer_role TEXT NOT NULL,
      leave_type TEXT NOT NULL,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      reason TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Pending',
      replacement_user_id TEXT,
      admin_remarks TEXT,
      reviewed_by_user_id TEXT,
      reviewed_by_name TEXT,
      reviewed_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS complaint_reassignments (
      reassignment_id TEXT PRIMARY KEY,
      grievance_id TEXT NOT NULL REFERENCES grievances(grievance_id) ON DELETE CASCADE,
      from_user_id TEXT,
      from_user_name TEXT,
      to_user_id TEXT NOT NULL,
      to_user_name TEXT NOT NULL,
      from_department_id TEXT,
      to_department_id TEXT,
      leave_id TEXT REFERENCES officer_leave_requests(leave_id),
      reason TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Completed',
      acted_by_user_id TEXT NOT NULL,
      acted_by_name TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS communication_dispatches (
      dispatch_id TEXT PRIMARY KEY,
      audience_type TEXT NOT NULL,
      recipient_user_id TEXT,
      recipient_label TEXT NOT NULL,
      channel TEXT NOT NULL,
      subject TEXT NOT NULL,
      body TEXT NOT NULL,
      related_grievance_id TEXT,
      delivery_status TEXT NOT NULL,
      status_detail TEXT NOT NULL,
      sender_user_id TEXT NOT NULL,
      sender_name TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notification_preferences (
      user_id TEXT PRIMARY KEY REFERENCES users(user_id) ON DELETE CASCADE,
      portal_inbox_enabled INTEGER NOT NULL DEFAULT 1,
      email_enabled INTEGER NOT NULL DEFAULT 1,
      whatsapp_enabled INTEGER NOT NULL DEFAULT 0,
      sla_alerts_enabled INTEGER NOT NULL DEFAULT 1,
      announcements_enabled INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS system_settings (
      setting_key TEXT PRIMARY KEY,
      setting_value TEXT NOT NULL,
      category TEXT NOT NULL,
      description TEXT NOT NULL,
      updated_by TEXT,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS role_permissions (
      role TEXT NOT NULL,
      permission_key TEXT NOT NULL,
      allowed INTEGER NOT NULL DEFAULT 0,
      locked INTEGER NOT NULL DEFAULT 0,
      description TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (role, permission_key)
    );

    CREATE INDEX IF NOT EXISTS idx_leave_officer ON officer_leave_requests(officer_user_id, status);
    CREATE INDEX IF NOT EXISTS idx_reassign_grievance ON complaint_reassignments(grievance_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_dispatch_created ON communication_dispatches(created_at DESC);

    CREATE TABLE IF NOT EXISTS department_staff_members (
      staff_id TEXT PRIMARY KEY,
      department_id TEXT NOT NULL REFERENCES departments(department_id) ON DELETE CASCADE,
      reporting_officer_id TEXT NOT NULL,
      full_name TEXT NOT NULL,
      designation TEXT NOT NULL,
      unit_name TEXT NOT NULL,
      email_demo TEXT NOT NULL,
      mobile_demo TEXT NOT NULL,
      assigned_taluka TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Active',
      verification_status TEXT NOT NULL DEFAULT 'Verified',
      active_cases INTEGER NOT NULL DEFAULT 0,
      is_team_lead INTEGER NOT NULL DEFAULT 0,
      joined_date TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_dept_staff_dept ON department_staff_members(department_id, status);

    CREATE TABLE IF NOT EXISTS ai_recommendations (
      recommendation_id TEXT PRIMARY KEY,
      grievance_id TEXT NOT NULL REFERENCES grievances(grievance_id) ON DELETE CASCADE,
      model_version TEXT NOT NULL,
      problem_summary TEXT NOT NULL,
      recommended_department_id TEXT,
      recommended_department_name TEXT,
      recommended_officer_id TEXT,
      recommended_officer_name TEXT,
      suggested_action TEXT NOT NULL,
      required_evidence_json TEXT NOT NULL DEFAULT '[]',
      field_inspection_recommended INTEGER NOT NULL DEFAULT 0,
      historical_resolution_approach TEXT NOT NULL DEFAULT '',
      estimated_resolution_days INTEGER,
      escalation_recommended INTEGER NOT NULL DEFAULT 0,
      duplicate_or_related_ids_json TEXT NOT NULL DEFAULT '[]',
      recommended_priority TEXT NOT NULL DEFAULT 'MEDIUM',
      confidence_score REAL NOT NULL DEFAULT 0.7,
      explanation TEXT NOT NULL DEFAULT '',
      similar_cases_json TEXT NOT NULL DEFAULT '[]',
      source_engine TEXT NOT NULL DEFAULT 'HISTORICAL_RAG',
      status TEXT NOT NULL DEFAULT 'PENDING',
      reviewed_by_user_id TEXT,
      reviewed_by_name TEXT,
      review_reason TEXT,
      reviewed_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_ai_rec_grv ON ai_recommendations(grievance_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_ai_rec_status ON ai_recommendations(status, created_at DESC);

    CREATE TABLE IF NOT EXISTS ai_decision_feedback (
      feedback_id TEXT PRIMARY KEY,
      recommendation_id TEXT REFERENCES ai_recommendations(recommendation_id) ON DELETE SET NULL,
      grievance_id TEXT NOT NULL REFERENCES grievances(grievance_id) ON DELETE CASCADE,
      actor_user_id TEXT,
      actor_role TEXT NOT NULL,
      actor_name TEXT NOT NULL,
      decision_type TEXT NOT NULL,
      workflow_action TEXT,
      recommended_department_id TEXT,
      actual_department_id TEXT,
      recommended_priority TEXT,
      actual_priority TEXT,
      reason TEXT,
      outcome_status TEXT,
      resolution_days REAL,
      citizen_reopened INTEGER NOT NULL DEFAULT 0,
      officer_accepted_resolution INTEGER,
      validated_for_training INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_ai_fb_grv ON ai_decision_feedback(grievance_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_ai_fb_validated ON ai_decision_feedback(validated_for_training, decision_type);

    CREATE TABLE IF NOT EXISTS ai_model_versions (
      version_id TEXT PRIMARY KEY,
      model_name TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'ACTIVE',
      training_sample_count INTEGER NOT NULL DEFAULT 0,
      accuracy_score REAL,
      acceptance_rate REAL,
      notes TEXT NOT NULL DEFAULT '',
      approved_by TEXT,
      approved_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS email_messages (
      email_id TEXT PRIMARY KEY,
      thread_id TEXT NOT NULL,
      comm_id TEXT,
      dispatch_id TEXT,
      message_id_header TEXT UNIQUE,
      in_reply_to TEXT,
      references_header TEXT,
      direction TEXT NOT NULL,
      sender_email TEXT NOT NULL,
      sender_name TEXT NOT NULL,
      recipient_email TEXT NOT NULL,
      recipient_name TEXT NOT NULL,
      subject TEXT NOT NULL,
      body_text TEXT NOT NULL,
      attachments_json TEXT NOT NULL DEFAULT '[]',
      is_read INTEGER NOT NULL DEFAULT 0,
      matched_status TEXT NOT NULL DEFAULT 'MATCHED',
      sync_status TEXT NOT NULL DEFAULT 'SYNCED',
      received_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_email_thread ON email_messages(thread_id, received_at ASC);
    CREATE INDEX IF NOT EXISTS idx_email_matched ON email_messages(matched_status, is_read, received_at DESC);

    CREATE TABLE IF NOT EXISTS email_sync_logs (
      sync_id TEXT PRIMARY KEY,
      provider TEXT NOT NULL,
      status TEXT NOT NULL,
      fetched_count INTEGER NOT NULL DEFAULT 0,
      updated_count INTEGER NOT NULL DEFAULT 0,
      matched_count INTEGER NOT NULL DEFAULT 0,
      unmatched_count INTEGER NOT NULL DEFAULT 0,
      error_message TEXT,
      triggered_by TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS email_attachments (
      attachment_id TEXT PRIMARY KEY,
      email_id TEXT NOT NULL REFERENCES email_messages(email_id) ON DELETE CASCADE,
      filename TEXT NOT NULL,
      content_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      content_id TEXT,
      is_inline INTEGER NOT NULL DEFAULT 0,
      storage_path TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_email_att_email ON email_attachments(email_id);

    CREATE TABLE IF NOT EXISTS email_sync_checkpoints (
      folder TEXT PRIMARY KEY,
      imap_mailbox TEXT NOT NULL,
      uid_validity INTEGER,
      last_uid INTEGER NOT NULL DEFAULT 0,
      total_remote INTEGER NOT NULL DEFAULT 0,
      last_sync_at TEXT,
      last_status TEXT
    );

    CREATE TABLE IF NOT EXISTS user_e2ee_keys (
      key_id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
      device_label TEXT NOT NULL DEFAULT 'Browser Device',
      public_key_jwk TEXT NOT NULL,
      fingerprint TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      last_used_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_e2ee_keys_user ON user_e2ee_keys(user_id, is_active);

    CREATE TABLE IF NOT EXISTS interviewer_sessions (
      session_id TEXT PRIMARY KEY,
      user_id TEXT,
      language TEXT NOT NULL DEFAULT 'en',
      status TEXT NOT NULL DEFAULT 'IN_PROGRESS',
      state_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS interviewer_evidence (
      evidence_id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL REFERENCES interviewer_sessions(session_id) ON DELETE CASCADE,
      draft_id TEXT NOT NULL,
      user_id TEXT,
      original_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      storage_path TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS interviewer_learning_examples (
      example_id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      user_id_hash TEXT NOT NULL,
      consent_status TEXT NOT NULL DEFAULT 'approved',
      language TEXT NOT NULL,
      source TEXT NOT NULL DEFAULT 'citizen_interview',
      synthetic INTEGER NOT NULL DEFAULT 0,
      anonymized INTEGER NOT NULL DEFAULT 1,
      conversation_json TEXT NOT NULL,
      expected_intent TEXT NOT NULL DEFAULT '',
      expected_information_json TEXT NOT NULL DEFAULT '{}',
      expected_next_question TEXT NOT NULL DEFAULT '',
      predicted_category TEXT,
      predicted_department TEXT,
      error_flags_json TEXT NOT NULL DEFAULT '[]',
      citizen_rating TEXT,
      citizen_feedback_notes TEXT,
      review_status TEXT NOT NULL DEFAULT 'pending',
      reviewed_by TEXT,
      reviewed_at TEXT,
      model_version TEXT NOT NULL DEFAULT 'INT-V1.0',
      engine_version TEXT NOT NULL DEFAULT 'context-nlu-v2',
      content_hash TEXT UNIQUE NOT NULL,
      dataset_version TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_learning_review ON interviewer_learning_examples(review_status, language);

    CREATE TABLE IF NOT EXISTS interviewer_dataset_versions (
      version_id TEXT PRIMARY KEY,
      example_count INTEGER NOT NULL DEFAULT 0,
      train_count INTEGER NOT NULL DEFAULT 0,
      val_count INTEGER NOT NULL DEFAULT 0,
      test_count INTEGER NOT NULL DEFAULT 0,
      lang_dist_json TEXT NOT NULL DEFAULT '{}',
      intent_dist_json TEXT NOT NULL DEFAULT '{}',
      source_dist_json TEXT NOT NULL DEFAULT '{}',
      reviewed_count INTEGER NOT NULL DEFAULT 0,
      rejected_count INTEGER NOT NULL DEFAULT 0,
      provenance TEXT NOT NULL DEFAULT '',
      validation_status TEXT NOT NULL DEFAULT 'VALIDATED',
      file_path TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS interviewer_training_jobs (
      job_id TEXT PRIMARY KEY,
      dataset_version TEXT NOT NULL,
      base_model TEXT NOT NULL,
      fine_tune_method TEXT NOT NULL DEFAULT 'QLoRA',
      status TEXT NOT NULL DEFAULT 'QUEUED',
      candidate_version_id TEXT,
      eval_metrics_json TEXT NOT NULL DEFAULT '{}',
      logs_text TEXT NOT NULL DEFAULT '',
      triggered_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS interviewer_retrieval_logs (
      log_id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      query_language TEXT NOT NULL,
      retrieved_example_ids_json TEXT NOT NULL DEFAULT '[]',
      top_similarity REAL NOT NULL DEFAULT 0,
      latency_ms REAL NOT NULL DEFAULT 0,
      was_useful INTEGER,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS interviewer_background_jobs (
      job_id TEXT PRIMARY KEY,
      job_type TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'QUEUED',
      idempotency_key TEXT UNIQUE,
      payload_json TEXT NOT NULL DEFAULT '{}',
      attempts INTEGER NOT NULL DEFAULT 0,
      max_attempts INTEGER NOT NULL DEFAULT 3,
      last_error TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);

  const modelCount = (db.prepare("SELECT COUNT(*) as c FROM ai_model_versions").get() as { c: number }).c;
  if (modelCount === 0) {
    const nowIso = new Date().toISOString();
    db.prepare(
      `INSERT INTO ai_model_versions (
        version_id, model_name, status, training_sample_count, accuracy_score, acceptance_rate,
        notes, approved_by, approved_at, created_at
      ) VALUES (?, ?, 'ACTIVE', 0, NULL, NULL, ?, 'SYSTEM', ?, ?)`
    ).run(
      "MDL-V1.0",
      "v1.0-hybrid-rag-dss",
      "Initial evidence-based historical RAG + Gemini synthesis model with human-in-the-loop oversight.",
      nowIso,
      nowIso
    );
  }

  if (!userCols.some((c) => c.name === "assigned_region")) {
    db.exec("ALTER TABLE users ADD COLUMN assigned_region TEXT");
  }
  if (!userCols.some((c) => c.name === "permissions_json")) {
    db.exec("ALTER TABLE users ADD COLUMN permissions_json TEXT NOT NULL DEFAULT '{}'");
  }
  if (!userCols.some((c) => c.name === "designation")) {
    db.exec("ALTER TABLE users ADD COLUMN designation TEXT");
  }

  const deptCols = db.prepare("PRAGMA table_info(departments)").all() as Array<{ name: string }>;
  if (!deptCols.some((c) => c.name === "assignment_rule")) {
    db.exec("ALTER TABLE departments ADD COLUMN assignment_rule TEXT NOT NULL DEFAULT 'LOAD_BALANCED'");
  }
  if (!deptCols.some((c) => c.name === "escalation_hours")) {
    db.exec("ALTER TABLE departments ADD COLUMN escalation_hours INTEGER NOT NULL DEFAULT 24");
  }

  const aiRecCols = db.prepare("PRAGMA table_info(ai_recommendations)").all() as Array<{ name: string }>;
  if (!aiRecCols.some((c) => c.name === "structured_analysis_json")) {
    db.exec("ALTER TABLE ai_recommendations ADD COLUMN structured_analysis_json TEXT NOT NULL DEFAULT '{}'");
  }

  const emailCols = db.prepare("PRAGMA table_info(email_messages)").all() as Array<{ name: string }>;
  const emailAddCols: Array<[string, string]> = [
    ["folder", "TEXT NOT NULL DEFAULT 'INBOX'"],
    ["imap_uid", "INTEGER"],
    ["cc_emails", "TEXT NOT NULL DEFAULT ''"],
    ["bcc_emails", "TEXT NOT NULL DEFAULT ''"],
    ["html_body_sanitized", "TEXT"],
    ["raw_headers_json", "TEXT NOT NULL DEFAULT '{}'"],
    ["is_starred", "INTEGER NOT NULL DEFAULT 0"],
    ["sent_at", "TEXT"],
  ];
  for (const [col, def] of emailAddCols) {
    if (!emailCols.some((c) => c.name === col)) {
      db.exec(`ALTER TABLE email_messages ADD COLUMN ${col} ${def}`);
    }
  }

  const syncLogCols = db.prepare("PRAGMA table_info(email_sync_logs)").all() as Array<{ name: string }>;
  if (!syncLogCols.some((c) => c.name === "updated_count")) {
    db.exec("ALTER TABLE email_sync_logs ADD COLUMN updated_count INTEGER NOT NULL DEFAULT 0");
  }

  const modelCols = db.prepare("PRAGMA table_info(ai_model_versions)").all() as Array<{ name: string }>;
  const modelAddCols: Array<[string, string]> = [
    ["base_model", "TEXT NOT NULL DEFAULT 'Qwen/Qwen3-8B-Instruct'"],
    ["fine_tuning_method", "TEXT NOT NULL DEFAULT 'PRETRAINED'"],
    ["dataset_version", "TEXT"],
    ["rollback_version_id", "TEXT"],
    ["eval_results_json", "TEXT NOT NULL DEFAULT '{}'"],
    ["checksum", "TEXT"],
    ["license", "TEXT NOT NULL DEFAULT 'Apache-2.0'"],
    ["model_scope", "TEXT NOT NULL DEFAULT 'GRIEVANCE_DSS'"],
  ];
  for (const [col, def] of modelAddCols) {
    if (!modelCols.some((c) => c.name === col)) {
      db.exec(`ALTER TABLE ai_model_versions ADD COLUMN ${col} ${def}`);
    }
  }

  const hasIntModel = db
    .prepare("SELECT 1 FROM ai_model_versions WHERE version_id = 'INT-V1.0'")
    .get();
  if (!hasIntModel) {
    const nowIso = new Date().toISOString();
    db.prepare(
      `INSERT INTO ai_model_versions (
        version_id, model_name, status, training_sample_count, accuracy_score, acceptance_rate,
        notes, approved_by, approved_at, created_at,
        base_model, fine_tuning_method, license, model_scope
      ) VALUES (?, ?, 'ACTIVE', 0, NULL, NULL, ?, 'SYSTEM', ?, ?, 'Qwen/Qwen3-8B-Instruct', 'PRETRAINED', 'Apache-2.0', 'INTERVIEWER_LLM')`
    ).run(
      "INT-V1.0",
      "Qwen3-8B-Instruct (Pretrained + Context-Aware NLU)",
      "Initial pretrained open-weight model configuration with deterministic domain guard and context-aware NLU. No fine-tuning performed yet.",
      nowIso,
      nowIso
    );
  }

  const intSessCols = db.prepare("PRAGMA table_info(interviewer_sessions)").all() as Array<{ name: string }>;
  if (!intSessCols.some((c) => c.name === "learning_consent")) {
    db.exec("ALTER TABLE interviewer_sessions ADD COLUMN learning_consent INTEGER NOT NULL DEFAULT 0");
  }

  const lrnCols = db.prepare("PRAGMA table_info(interviewer_learning_examples)").all() as Array<{ name: string }>;
  if (!lrnCols.some((c) => c.name === "quality_score")) {
    db.exec("ALTER TABLE interviewer_learning_examples ADD COLUMN quality_score REAL NOT NULL DEFAULT 0.75");
  }

  const commCols = db.prepare("PRAGMA table_info(official_communications)").all() as Array<{ name: string }>;
  const commAddCols: Array<[string, string]> = [
    ["is_e2ee", "INTEGER NOT NULL DEFAULT 0"],
    ["ciphertext", "TEXT"],
    ["iv", "TEXT"],
    ["encrypted_keys_json", "TEXT"],
    ["sender_fingerprint", "TEXT"],
  ];
  for (const [col, def] of commAddCols) {
    if (!commCols.some((c) => c.name === col)) {
      db.exec(`ALTER TABLE official_communications ADD COLUMN ${col} ${def}`);
    }
  }

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_email_folder_date ON email_messages(folder, received_at DESC);
    CREATE INDEX IF NOT EXISTS idx_email_uid ON email_messages(folder, imap_uid);
    CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_events(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_audit_grv_created ON audit_events(grievance_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_agent_runs_created ON agent_runs(created_at DESC, step_order ASC);
    CREATE INDEX IF NOT EXISTS idx_grievances_admin_queue ON grievances(is_quarantined, status, priority, submission_date DESC);
    CREATE INDEX IF NOT EXISTS idx_grievances_sla_status ON grievances(status, is_quarantined, sla_risk_level, submission_date DESC);
    CREATE INDEX IF NOT EXISTS idx_grievances_cat_quar ON grievances(category_id, is_quarantined, submission_date DESC);
    CREATE INDEX IF NOT EXISTS idx_grievances_taluka_quar ON grievances(broad_location_taluka, is_quarantined);
    CREATE INDEX IF NOT EXISTS idx_grievances_quar_sub_id ON grievances(is_quarantined, submission_date DESC, grievance_id DESC);
    CREATE INDEX IF NOT EXISTS idx_grievances_quar_inc_sub ON grievances(is_quarantined, incident_id, submission_date DESC);
    CREATE INDEX IF NOT EXISTS idx_info_req_grv_created ON info_requests(grievance_id, created_at DESC);
  `);
}



function seedIfEmpty(db: DatabaseSync) {
  const countRow = db.prepare("SELECT COUNT(*) as cnt FROM departments").get() as { cnt: number };
  if (countRow.cnt > 0) return;

  const deptCsv = fs.readFileSync(path.join(SEED_DIR, "departments.csv"), "utf8");
  const catCsv = fs.readFileSync(path.join(SEED_DIR, "categories.csv"), "utf8");
  const grvCsv = fs.readFileSync(path.join(SEED_DIR, "grievances.csv"), "utf8");

  const depts = parseCsv(deptCsv);
  const cats = parseCsv(catCsv);
  const grvs = parseCsv(grvCsv);

  db.exec("BEGIN TRANSACTION");
  try {
    const insertDept = db.prepare(`
      INSERT INTO departments (
        department_id, department_name, service_scope, jurisdiction_type,
        jurisdiction_mapping, contact_email_demo, contact_channel,
        mock_webhook_id, is_real_contact, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const d of depts) {
      insertDept.run(
        d.department_id,
        d.department_name,
        d.service_scope,
        d.jurisdiction_type,
        d.jurisdiction_mapping,
        d.contact_email_demo,
        d.contact_channel,
        d.mock_webhook_id,
        d.is_real_contact.toLowerCase() === "true" ? 1 : 0,
        d.notes
      );
    }

    const insertCat = db.prepare(`
      INSERT INTO categories (
        category_id, category, subcategory, responsible_department_id,
        responsible_department, default_assignee, sla_days, sensitive,
        identity_hiding, default_priority, auto_resolution_allowed, policy_note
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const c of cats) {
      insertCat.run(
        c.category_id,
        c.category,
        c.subcategory,
        c.responsible_department_id,
        c.responsible_department,
        c.default_assignee,
        Number(c.sla_days) || 5,
        c.sensitive.toLowerCase() === "true" ? 1 : 0,
        c.identity_hiding.toLowerCase() === "true" ? 1 : 0,
        c.default_priority,
        c.auto_resolution_allowed.toLowerCase() === "true" ? 1 : 0,
        c.policy_note
      );
    }

    // Group related open/recent synthetic grievances by category + taluka + locality into incidents
    const incidentMap = new Map<string, { incident_id: string; count: number; priority: string; status: string; created_at: string }>();
    let incSeq = 1;

    const insertIncident = db.prepare(`
      INSERT INTO incidents (
        incident_id, title, category_id, department_id, taluka, locality,
        status, priority, complaint_count, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const insertGrv = db.prepare(`
      INSERT INTO grievances (
        grievance_id, complaint_text, language, category_id, category, subcategory,
        department_id, broad_location_taluka, broad_location_locality,
        submission_date, resolution_date, status, resolution_text, citizen_feedback,
        priority, sla_days, sensitive, identity_hiding, resolution_actor, ai_auto_closed,
        data_origin, incident_id, ai_summary, ai_confidence, policy_flags_json,
        completeness_status, missing_fields_json, citizen_name, citizen_contact,
        is_quarantined, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const insertAudit = db.prepare(`
      INSERT INTO audit_events (
        event_id, grievance_id, actor_type, actor_role, actor_name,
        model_name, confidence, action, explanation, evidence_json,
        policy_rationale, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    // Pre-pass to create incidents for groups with >= 2 grievances in same category + locality
    const groupCounts = new Map<string, typeof grvs>();
    for (const g of grvs) {
      const key = `${g.category_id}::${g.broad_location_taluka}::${g.broad_location_locality}`;
      const list = groupCounts.get(key) ?? [];
      list.push(g);
      groupCounts.set(key, list);
    }

    for (const [key, list] of groupCounts.entries()) {
      if (list.length >= 2) {
        const first = list[0];
        const incId = `INC-${String(incSeq++).padStart(4, "0")}`;
        const hasOpen = list.some((x) => x.status === "Submitted" || x.status === "In Progress");
        const status = hasOpen ? "Active Cluster" : "Resolved";
        const createdAt = `${first.submission_date}T09:00:00Z`;
        insertIncident.run(
          incId,
          `${first.subcategory} in ${first.broad_location_locality} (${first.broad_location_taluka})`,
          first.category_id,
          first.department_id,
          first.broad_location_taluka,
          first.broad_location_locality,
          status,
          first.priority,
          list.length,
          createdAt,
          createdAt
        );
        incidentMap.set(key, { incident_id: incId, count: list.length, priority: first.priority, status, created_at: createdAt });
      }
    }

    let evtSeq = 1;
    for (const g of grvs) {
      const isSensitive = g.sensitive.toLowerCase() === "true";
      const isIdentityHiding = g.identity_hiding.toLowerCase() === "true";
      const flags: string[] = [];
      if (isSensitive) flags.push("SENSITIVE_MANDATORY_HUMAN_REVIEW");
      if (isIdentityHiding) flags.push("IDENTITY_PROTECTED");
      if (g.data_origin === "SYNTHETIC_DEMO") flags.push("SYNTHETIC_DEMO_DATA");

      const key = `${g.category_id}::${g.broad_location_taluka}::${g.broad_location_locality}`;
      const inc = incidentMap.get(key);
      const createdAt = `${g.submission_date}T10:00:00Z`;
      const updatedAt = g.resolution_date ? `${g.resolution_date}T16:00:00Z` : createdAt;

      insertGrv.run(
        g.grievance_id,
        g.complaint_text,
        "en",
        g.category_id,
        g.category,
        g.subcategory,
        g.department_id,
        g.broad_location_taluka,
        g.broad_location_locality,
        g.submission_date,
        g.resolution_date || null,
        g.status,
        g.resolution_text || null,
        g.citizen_feedback || "Not yet provided",
        g.priority,
        Number(g.sla_days) || 5,
        isSensitive ? 1 : 0,
        isIdentityHiding ? 1 : 0,
        g.resolution_actor || "NOT_RESOLVED",
        g.ai_auto_closed.toLowerCase() === "true" ? 1 : 0,
        g.data_origin || "SYNTHETIC_DEMO",
        inc ? inc.incident_id : null,
        `Seeded ${g.subcategory} report in ${g.broad_location_locality}, ${g.broad_location_taluka} (${g.priority} priority, ${g.sla_days}d SLA).`,
        0.92,
        JSON.stringify(flags),
        "COMPLETE",
        "[]",
        isIdentityHiding ? "Protected Citizen" : "Synthetic Citizen",
        null,
        0,
        createdAt,
        updatedAt
      );

      insertAudit.run(
        `EVT-${String(evtSeq++).padStart(6, "0")}`,
        g.grievance_id,
        "SYSTEM",
        "SEEDER",
        "SamadhanSetu Seed Engine",
        "policy-router-v1",
        0.92,
        "SEEDED_FROM_HISTORY",
        `Imported synthetic grievance ${g.grievance_id} under ${g.category_id} (${g.subcategory}) routed to ${g.department_id}.`,
        JSON.stringify([`Category ${g.category_id}`, `Location ${g.broad_location_taluka} / ${g.broad_location_locality}`]),
        isSensitive
          ? "Sensitive category: mandatory human review; auto-closure disabled."
          : "Standard category policy applied from Category Master.",
        createdAt
      );
    }

    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

export function getDb(): DatabaseSync {
  if (!globalForDb.__samadhanDbInstance) {
    ensureDirs();
    globalForDb.__samadhanDbInstance = new DatabaseSync(DB_PATH);
  }
  if (!globalForDb.__samadhanDbInitialized) {
    createSchema(globalForDb.__samadhanDbInstance!);
    seedIfEmpty(globalForDb.__samadhanDbInstance!);
    seedDemoUsersIfEmpty(globalForDb.__samadhanDbInstance!);
    seedAdminDefaults(globalForDb.__samadhanDbInstance!);
    globalForDb.__samadhanDbInitialized = true;
    globalForDb.__samadhanDbInitialized = true;
  }
  return globalForDb.__samadhanDbInstance!;
}

function ensureAllDepartmentOfficers(db: DatabaseSync) {
  const now = new Date().toISOString();
  const officers: Array<{ userId: string; deptId: string; email: string; fullName: string }> = [
    { userId: "USR-OFF-D001", deptId: "D001", email: "pwd.officer@nanded.samadhansetu.in", fullName: "Meera Joshi — PWD Dept Officer (Demo)" },
    { userId: "USR-OFF-D002", deptId: "D002", email: "water.officer@nanded.samadhansetu.in", fullName: "Anil Patil — Water Dept Officer (Demo)" },
    { userId: "USR-OFF-D003", deptId: "D003", email: "sanitation.officer@nanded.samadhansetu.in", fullName: "Kavita Shinde — Sanitation Dept Officer (Demo)" },
    { userId: "USR-OFF-D004", deptId: "D004", email: "health.officer@nanded.samadhansetu.in", fullName: "Dr. Sneha Kulkarni — Public Health Officer (Demo)" },
    { userId: "USR-OFF-D005", deptId: "D005", email: "electricity.officer@nanded.samadhansetu.in", fullName: "Vikram Jadhav — Electricity Dept Officer (Demo)" },
    { userId: "USR-OFF-D006", deptId: "D006", email: "revenue.officer@nanded.samadhansetu.in", fullName: "Prashant Deshpande — Revenue Dept Officer (Demo)" },
    { userId: "USR-OFF-D007", deptId: "D007", email: "rural.officer@nanded.samadhansetu.in", fullName: "Sunita Pawar — Rural Dev Officer (Demo)" },
    { userId: "USR-OFF-D008", deptId: "D008", email: "municipal.officer@nanded.samadhansetu.in", fullName: "Nitin More — Municipal Admin Officer (Demo)" },
    { userId: "USR-OFF-D009", deptId: "D009", email: "wcd.officer@nanded.samadhansetu.in", fullName: "Anjali Bhosale — WCD Dept Officer (Demo)" },
    { userId: "USR-OFF-D010", deptId: "D010", email: "socialjustice.officer@nanded.samadhansetu.in", fullName: "Mahesh Kamble — Social Justice Officer (Demo)" },
    { userId: "USR-OFF-D011", deptId: "D011", email: "education.officer@nanded.samadhansetu.in", fullName: "Vandana Gaikwad — Education Dept Officer (Demo)" },
    { userId: "USR-OFF-D012", deptId: "D012", email: "transport.officer@nanded.samadhansetu.in", fullName: "Rameshwar Mane — Transport Dept Officer (Demo)" },
    { userId: "USR-OFF-D013", deptId: "D013", email: "agriculture.officer@nanded.samadhansetu.in", fullName: "Sharad Wagh — Agriculture Dept Officer (Demo)" },
    { userId: "USR-OFF-D014", deptId: "D014", email: "animal.officer@nanded.samadhansetu.in", fullName: "Dr. Pallavi Shastri — Animal Husbandry Officer (Demo)" },
    { userId: "USR-OFF-D015", deptId: "D015", email: "foodsupply.officer@nanded.samadhansetu.in", fullName: "Sanjay Ingale — Food & Supplies Officer (Demo)" },
    { userId: "USR-OFF-D016", deptId: "D016", email: "safety.officer@nanded.samadhansetu.in", fullName: "Inspector Ajay Rathod — Safety Liaison Officer (Demo)" },
    { userId: "USR-OFF-D017", deptId: "D017", email: "womensupport.officer@nanded.samadhansetu.in", fullName: "Adv. Rohini Deshmukh — Women Support Officer (Demo)" },
    { userId: "USR-OFF-D018", deptId: "D018", email: "childprotection.officer@nanded.samadhansetu.in", fullName: "Deepak Suryawanshi — Child Protection Officer (Demo)" },
    { userId: "USR-OFF-D019", deptId: "D019", email: "disaster.officer@nanded.samadhansetu.in", fullName: "Kiran Kadam — Disaster Mgmt Officer (Demo)" },
    { userId: "USR-OFF-D020", deptId: "D020", email: "coordination.officer@nanded.samadhansetu.in", fullName: "Ashwini Gokhale — Grievance Coordination Officer (Demo)" },
  ];

  const existing = db
    .prepare("SELECT COUNT(*) as cnt FROM users WHERE user_id LIKE 'USR-OFF-D%' AND role = 'DEPT_OFFICER'")
    .get() as { cnt: number };
  const legacyEmails = db
    .prepare("SELECT COUNT(*) as cnt FROM users WHERE user_id LIKE 'USR-OFF-D%' AND email_demo LIKE '%@example.invalid'")
    .get() as { cnt: number };
  if (existing.cnt >= 20 && legacyEmails.cnt === 0) return;

  const insUser = db.prepare(
    `INSERT OR IGNORE INTO users (
       user_id, email_demo, full_name, role, preferred_language,
       must_change_password, is_active, assigned_region, designation, created_at
     ) VALUES (?, ?, ?, 'DEPT_OFFICER', 'en', 0, 1, 'All Talukas', 'Department Officer', ?)`
  );
  const updateLegacyEmail = db.prepare(
    "UPDATE users SET email_demo = ? WHERE user_id = ? AND email_demo LIKE '%@example.invalid'"
  );
  const checkAssign = db.prepare(
    "SELECT 1 FROM staff_assignments WHERE user_id = ? AND department_id = ? LIMIT 1"
  );
  const insAssign = db.prepare(
    "INSERT OR IGNORE INTO staff_assignments (assignment_id, user_id, department_id, category_id, is_primary, created_at) VALUES (?, ?, ?, NULL, 1, ?)"
  );

  db.exec("BEGIN TRANSACTION");
  try {
    for (const off of officers) {
      insUser.run(off.userId, off.email, off.fullName, now);
      updateLegacyEmail.run(off.email, off.userId);
      const hasAssign = checkAssign.get(off.userId, off.deptId);
      if (!hasAssign) {
        insAssign.run(`ASN-OFF-${off.deptId}`, off.userId, off.deptId, now);
      }
    }
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

function ensureDepartmentStaffSeeded(db: DatabaseSync) {
  db.prepare(
    "UPDATE department_staff_members SET email_demo = replace(email_demo, '@example.invalid', '@nanded.samadhansetu.in') WHERE email_demo LIKE '%@example.invalid'"
  ).run();

  const existing = db
    .prepare("SELECT COUNT(*) as cnt FROM department_staff_members")
    .get() as { cnt: number };
  if (existing.cnt >= 80) return;

  const deptConfigs: Array<{
    deptId: string;
    unitA: string;
    unitB: string;
    names: [string, string, string, string];
    talukas: [string, string, string, string];
  }> = [
    { deptId: "D001", unitA: "Road Maintenance Unit", unitB: "Bridge & Footpath Squad", names: ["Sagar Kulkarni", "Pratiksha Jadhav", "Omkar Shinde", "Vaishali More"], talukas: ["Nanded", "Loha", "Bhokar", "Kinwat"] },
    { deptId: "D002", unitA: "Pipeline Repair Crew", unitB: "Water Quality Lab", names: ["Amol Deshmukh", "Pooja Suryawanshi", "Kunal Chavan", "Snehal Patil"], talukas: ["Nanded", "Mukhed", "Hadgaon", "Biloli"] },
    { deptId: "D003", unitA: "Ward Sanitation Squad", unitB: "Drainage Desilting Team", names: ["Rohan Kamble", "Manisha Gaikwad", "Vishal Pawar", "Aarti Salunkhe"], talukas: ["Nanded", "Mudkhed", "Degloor", "Umri"] },
    { deptId: "D004", unitA: "PHC Inspection Team", unitB: "Epidemic Response Unit", names: ["Dr. Akshay Joshi", "Priyanka Kale", "TusharBhosale", "Neha Kulkarni"], talukas: ["Nanded", "Kinwat", "Mahur", "Kandhar"] },
    { deptId: "D005", unitA: "Substation & Line Crew", unitB: "Streetlight Maintenance", names: ["Shubham Mane", "Komal Thorat", "Deepak Ingale", "Rutuja Deshpande"], talukas: ["Nanded", "Kinwat", "Bhokar", "Ardhapur"] },
    { deptId: "D006", unitA: "e-Ferfar & Land Records", unitB: "Certificate Verification", names: ["Ganesh Patwardhan", "Madhuri Gokhale", "Nikhil Wagh", "Swati Shelke"], talukas: ["Nanded", "Naigaon", "Dharmabad", "Loha"] },
    { deptId: "D007", unitA: "Gram Panchayat Cell", unitB: "Rural Works Monitoring", names: ["Santosh Rathod", "Pallavi Chavan", "Harshal Kadam", "Kalyani Sawant"], talukas: ["Himayatnagar", "Kinwat", "Hadgaon", "Mukhed"] },
    { deptId: "D008", unitA: "Municipal Civic Wing", unitB: "Urban Encroachment Unit", names: ["Abhijit Sonawane", "Sheetal Bhoir", "Mayur Jadhav", "Tejaswini Kulkarni"], talukas: ["Nanded", "Degloor", "Bhokar", "Dharmabad"] },
    { deptId: "D009", unitA: "Anganwadi Monitoring", unitB: "Women Welfare Outreach", names: ["Sunanda Deshmukh", "Prajakta Nair", "Roshni Patkar", "Gauri Bhosale"], talukas: ["Nanded", "Kandhar", "Biloli", "Umri"] },
    { deptId: "D010", unitA: "Scholarship & DBT Desk", unitB: "Inclusion & Hostel Cell", names: ["Milind Waghmare", "Ashwini Bansode", "Siddharth Kamble", "Kaveri More"], talukas: ["Nanded", "Loha", "Mudkhed", "Naigaon"] },
    { deptId: "D011", unitA: "School Infra Inspection", unitB: "Mid-Day Meal Audit", names: ["Prof. Uday Kulkarni", "Meenakshi Joshi", "Sanket Patole", "Archana Shinde"], talukas: ["Nanded", "Ardhapur", "Hadgaon", "Kinwat"] },
    { deptId: "D012", unitA: "Bus Stand & Route Ops", unitB: "Road Safety Enforcement", names: ["Rajendra Dabhade", "Shweta Deshpande", "Kishor Pawar", "Tanvi Chavan"], talukas: ["Nanded", "Bhokar", "Degloor", "Mukhed"] },
    { deptId: "D013", unitA: "Crop & Seed Verification", unitB: "PM-KISAN & Insurance", names: ["Vilasrao Shinde", "Rohini Jadhav", "Nilesh Deshmukh", "Bhakti Patil"], talukas: ["Ardhapur", "Hadgaon", "Kandhar", "Biloli"] },
    { deptId: "D014", unitA: "Mobile Veterinary Unit", unitB: "Livestock Care Squad", names: ["Dr.Sameer Kulkarni", "Yogita Mane", "Pravin Thorat", "Shraddha Kadam"], talukas: ["Mahur", "Kinwat", "Umri", "Naigaon"] },
    { deptId: "D015", unitA: "Fair Price Shop Audit", unitB: "e-KYC & Ration Card", names: ["Satish Kulkarni", "Varsha Gaikwad", "Prasad Shelke", "Namrata Bhosale"], talukas: ["Nanded", "Dharmabad", "Himayatnagar", "Loha"] },
    { deptId: "D016", unitA: "Rapid Field Liaison", unitB: "Civic Safety Desk", names: ["ASI Suresh Rathod", "PSI Kavita Mane", "Const. Aditya More", "Const. Sneha Jadhav"], talukas: ["Nanded", "Kinwat", "Bhokar", "Degloor"] },
    { deptId: "D017", unitA: "Sakhi One-Stop Counseling", unitB: "Confidential Case Desk", names: ["Adv. Madhura Joshi", "Seema Deshpande", "Nandini Kulkarni", "Revati Chavan"], talukas: ["Nanded", "Loha", "Mukhed", "Hadgaon"] },
    { deptId: "D018", unitA: "Childline Rapid Unit", unitB: "Juvenile Care & Followup", names: ["Pradeep Suryawanshi", "Kirti Patwardhan", "Swapnil Kamble", "Ankita Pawar"], talukas: ["Nanded", "Kinwat", "Biloli", "Kandhar"] },
    { deptId: "D019", unitA: "Flood & Monsoon Ops", unitB: "24x7 Control Room", names: ["Capt. Mahesh Sawant", "Dipali Shinde", "Rakesh Chavan", "Pooja Deshmukh"], talukas: ["Nanded", "Mudkhed", "Dharmabad", "Mahur"] },
    { deptId: "D020", unitA: "Cross-Dept Escalation", unitB: "SLA Audit & Followup", names: ["Chetan Kulkarni", "Rupali Deshpande", "Akash Jadhav", "Sonali Patil"], talukas: ["Nanded", "Bhokar", "Ardhapur", "Naigaon"] },
  ];

  const designations = [
    "Senior Field Supervisor",
    "Junior Field Engineer",
    "Taluka Inspection Officer",
    "Grievance Field Assistant",
  ];
  const statuses = ["Active", "Active", "On Field", "Active"];
  const joinedDates = ["12/06/2026", "14/08/2026", "03/10/2026", "18/12/2026"];
  const now = new Date().toISOString();

  const ins = db.prepare(
    `INSERT OR IGNORE INTO department_staff_members (
       staff_id, department_id, reporting_officer_id, full_name, designation,
       unit_name, email_demo, mobile_demo, assigned_taluka, status,
       verification_status, active_cases, is_team_lead, joined_date, created_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Verified', ?, ?, ?, ?)`
  );

  db.exec("BEGIN TRANSACTION");
  try {
    let seq = 1;
    for (const cfg of deptConfigs) {
      for (let i = 0; i < 4; i++) {
        const staffId = `STF-${cfg.deptId}-0${i + 1}`;
        const rawName = cfg.names[i].replace(/([a-z])([A-Z])/g, "$1 $2");
        const slug = rawName.toLowerCase().replace(/[^a-z0-9]+/g, ".").replace(/^\.|\.$/g, "");
        const email = `${slug}.${cfg.deptId.toLowerCase()}@nanded.samadhansetu.in`;
        const mobile = `98${String(22100000 + seq++).slice(0, 8)}`;
        const unit = i < 2 ? cfg.unitA : cfg.unitB;
        const activeCases = (i === 0 ? 3 : i === 1 ? 2 : i === 2 ? 1 : 0);
        ins.run(
          staffId,
          cfg.deptId,
          `USR-OFF-${cfg.deptId}`,
          rawName,
          designations[i],
          unit,
          email,
          mobile,
          cfg.talukas[i],
          statuses[i],
          activeCases,
          i === 0 ? 1 : 0,
          joinedDates[i],
          now
        );
      }
    }
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

function ensureStaffAssignmentsSeeded(db: DatabaseSync) {
  const alreadyAssigned = db
    .prepare("SELECT COUNT(*) as cnt FROM grievances WHERE assigned_team LIKE '% (%)'")
    .get() as { cnt: number };
  if (alreadyAssigned.cnt > 0) return;

  const staffRows = db
    .prepare(
      `SELECT staff_id, department_id, full_name, unit_name, assigned_taluka
       FROM department_staff_members
       ORDER BY department_id ASC, is_team_lead DESC, staff_id ASC`
    )
    .all() as Array<{
    staff_id: string;
    department_id: string;
    full_name: string;
    unit_name: string;
    assigned_taluka: string;
  }>;

  if (staffRows.length === 0) return;

  const byDept = new Map<string, typeof staffRows>();
  for (const s of staffRows) {
    const list = byDept.get(s.department_id) ?? [];
    list.push(s);
    byDept.set(s.department_id, list);
  }

  const grvs = db
    .prepare(
      `SELECT grievance_id, department_id, broad_location_taluka, status
       FROM grievances
       WHERE is_quarantined = 0 AND (assigned_team IS NULL OR TRIM(assigned_team) = '')
       ORDER BY department_id ASC, submission_date DESC`
    )
    .all() as Array<{
    grievance_id: string;
    department_id: string;
    broad_location_taluka: string;
    status: string;
  }>;

  if (grvs.length === 0) return;

  const upd = db.prepare("UPDATE grievances SET assigned_team = ? WHERE grievance_id = ?");
  const rr = new Map<string, number>();

  db.exec("BEGIN TRANSACTION");
  try {
    for (let idx = 0; idx < grvs.length; idx++) {
      const g = grvs[idx];
      if (g.status === "Submitted" && idx % 7 === 0) continue;
      const deptStaff = byDept.get(g.department_id);
      if (!deptStaff || deptStaff.length === 0) continue;

      const talukaMatch = deptStaff.find(
        (s) => s.assigned_taluka.toLowerCase() === String(g.broad_location_taluka || "").toLowerCase()
      );
      const cursor = rr.get(g.department_id) ?? 0;
      const chosen = talukaMatch && idx % 3 !== 0 ? talukaMatch : deptStaff[cursor % deptStaff.length];
      rr.set(g.department_id, cursor + 1);

      upd.run(`${chosen.full_name} (${chosen.unit_name})`, g.grievance_id);
    }
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

function ensureCitizenDemoCasesLinked(db: DatabaseSync) {
  const existing = db
    .prepare("SELECT COUNT(*) as cnt FROM grievances WHERE citizen_user_id = 'USR-CITIZEN-01'")
    .get() as { cnt: number };
  if (existing.cnt > 0) return;

  const sampleIds = ["GRV-00001", "GRV-00007", "GRV-00023", "GRV-00459"];
  const upd = db.prepare(
    "UPDATE grievances SET citizen_user_id = 'USR-CITIZEN-01' WHERE grievance_id = ? AND (citizen_user_id IS NULL OR TRIM(citizen_user_id) = '')"
  );
  for (const id of sampleIds) {
    upd.run(id);
  }

  // Also link 1 Submitted and 1 Resolved non-sensitive demo case so every status bucket is populated
  const extraRows = db
    .prepare(
      `SELECT grievance_id FROM grievances
       WHERE is_quarantined = 0 AND sensitive = 0 AND (citizen_user_id IS NULL OR TRIM(citizen_user_id) = '')
         AND status IN ('Submitted', 'Resolved')
       GROUP BY status
       LIMIT 2`
    )
    .all() as Array<{ grievance_id: string }>;
  for (const r of extraRows) {
    upd.run(r.grievance_id);
  }
}

function ensureAllUserCredentialsSeeded(db: DatabaseSync) {
  const emailUpgrades: Array<[string, string]> = [
    ["USR-ADMIN-01", "admin@nanded.samadhansetu.in"],
    ["USR-CAT-INFRA", "grievance.infra@nanded.samadhansetu.in"],
    ["USR-CAT-SAFETY", "grievance.safety@nanded.samadhansetu.in"],
    ["USR-CAT-CIVIC", "grievance.civic@nanded.samadhansetu.in"],
    ["USR-CITIZEN-01", "aarav.citizen@nanded.samadhansetu.in"],
    ["USR-CITIZEN-02", "priya.citizen@nanded.samadhansetu.in"],
    ["USR-CITIZEN-03", "rohan.citizen@nanded.samadhansetu.in"],
    ["USR-CITIZEN-04", "anita.citizen@nanded.samadhansetu.in"],
  ];

  const updEmail = db.prepare(
    "UPDATE users SET email_demo = ? WHERE user_id = ? AND email_demo LIKE '%@example.invalid'"
  );
  for (const [uid, newEmail] of emailUpgrades) {
    updEmail.run(newEmail, uid);
  }

  const usersWithoutPassword = db
    .prepare(
      "SELECT user_id FROM users WHERE is_active = 1 AND (password_hash IS NULL OR TRIM(password_hash) = '')"
    )
    .all() as Array<{ user_id: string }>;

  if (usersWithoutPassword.length === 0) return;

  const now = new Date().toISOString();
  const updPass = db.prepare(
    "UPDATE users SET password_hash = ?, password_updated_at = COALESCE(password_updated_at, ?) WHERE user_id = ?"
  );

  db.exec("BEGIN TRANSACTION");
  try {
    for (const u of usersWithoutPassword) {
      const demoPw = getSeededDemoPassword(u.user_id) ?? "Samadhan@2026";
      updPass.run(hashPasswordScrypt(demoPw), now, u.user_id);
    }
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

function seedDemoUsersIfEmpty(db: DatabaseSync) {
  // Repeatable, non-destructive migration: convert any legacy DEPT_OPERATOR accounts
  // to DEPT_OFFICER (inactive in UI) while preserving staff_assignments and audit_events.
  db.prepare(
    `UPDATE users
     SET role = 'DEPT_OFFICER',
         is_active = 0,
         full_name = CASE
           WHEN full_name LIKE '%(Legacy%' THEN full_name
           ELSE replace(full_name, '(Demo)', '(Legacy — Migrated to Dept Officer)')
         END
     WHERE role = 'DEPT_OPERATOR'`
  ).run();

  ensureAllDepartmentOfficers(db);
  ensureDepartmentStaffSeeded(db);
  ensureStaffAssignmentsSeeded(db);
  ensureCitizenDemoCasesLinked(db);
  ensureAllUserCredentialsSeeded(db);

  const cnt = (db.prepare("SELECT COUNT(*) as cnt FROM users").get() as { cnt: number }).cnt;
  const hasSeededCitizen04 = db.prepare("SELECT 1 FROM users WHERE user_id = 'USR-CITIZEN-04' LIMIT 1").get();
  if (cnt > 0 && hasSeededCitizen04) return;

  // Idempotently ensure synthetic demo citizen accounts exist for User Management & Verification
  const nowDemo = new Date().toISOString();
  db.prepare(
    `UPDATE users SET verification_status = 'Verified', mobile_demo = COALESCE(mobile_demo, '9800000001')
     WHERE user_id = 'USR-CITIZEN-01' AND mobile_demo IS NULL`
  ).run();
  const insCitizen = db.prepare(
    `INSERT OR IGNORE INTO users (
       user_id, email_demo, full_name, role, preferred_language,
       mobile_demo, verification_status, account_status, is_flagged, flag_reason,
       is_active, created_at
     ) VALUES (?, ?, ?, 'CITIZEN', ?, ?, ?, ?, ?, ?, 1, ?)`
  );
  insCitizen.run("USR-CITIZEN-02", "priya.citizen@nanded.samadhansetu.in", "Priya Deshmukh (Demo)", "mr", "9800000002", "Pending Verification", "Active", 0, null, nowDemo);
  insCitizen.run("USR-CITIZEN-03", "rohan.citizen@nanded.samadhansetu.in", "Rohan Kulkarni (Demo)", "hi", "9800000003", "Additional Information Required", "Active", 0, null, nowDemo);
  insCitizen.run("USR-CITIZEN-04", "anita.citizen@nanded.samadhansetu.in", "Anita Patil (Demo)", "en", "9800000004", "Pending Verification", "Active", 1, "Repeated duplicate submissions in 24h (Synthetic demo signal)", nowDemo);

  const now = new Date().toISOString();
  const demoUsers: Array<{
    user_id: string;
    email_demo: string;
    full_name: string;
    role: string;
    depts: string[];
    cats: string[];
  }> = [
    {
      user_id: "USR-CITIZEN-01",
      email_demo: "aarav.citizen@nanded.samadhansetu.in",
      full_name: "Aarav Citizen (Demo)",
      role: "CITIZEN",
      depts: [],
      cats: [],
    },
    {
      user_id: "USR-OFF-D001",
      email_demo: "pwd.officer@nanded.samadhansetu.in",
      full_name: "Meera Joshi — PWD Dept Officer (Demo)",
      role: "DEPT_OFFICER",
      depts: ["D001"],
      cats: [],
    },
    {
      user_id: "USR-OFF-D002",
      email_demo: "water.officer@nanded.samadhansetu.in",
      full_name: "Anil Patil — Water Dept Officer (Demo)",
      role: "DEPT_OFFICER",
      depts: ["D002"],
      cats: [],
    },
    {
      user_id: "USR-OFF-D003",
      email_demo: "sanitation.officer@nanded.samadhansetu.in",
      full_name: "Kavita Shinde — Sanitation Dept Officer (Demo)",
      role: "DEPT_OFFICER",
      depts: ["D003"],
      cats: [],
    },
    {
      user_id: "USR-CAT-INFRA",
      email_demo: "grievance.infra@nanded.samadhansetu.in",
      full_name: "Dr. Rajesh Sawant — Infra & Water Grievance Officer (Demo)",
      role: "CATEGORY_OFFICER",
      depts: [],
      cats: ["C001", "C002", "C003", "C004", "C005", "C008"],
    },
    {
      user_id: "USR-CAT-SAFETY",
      email_demo: "grievance.safety@nanded.samadhansetu.in",
      full_name: "Priya Nair — Safety & Sensitive Grievance Officer (Demo)",
      role: "CATEGORY_OFFICER",
      depts: [],
      cats: ["C010", "C017", "C018", "C026", "C030"],
    },
    {
      user_id: "USR-CAT-CIVIC",
      email_demo: "grievance.civic@nanded.samadhansetu.in",
      full_name: "Suresh Chavan — Civic & Welfare Grievance Officer (Demo)",
      role: "CATEGORY_OFFICER",
      depts: [],
      cats: [
        "C006", "C007", "C009", "C011", "C012", "C013", "C014", "C015", "C016",
        "C019", "C020", "C021", "C022", "C023", "C024", "C025", "C027", "C028", "C029",
      ],
    },
    {
      user_id: "USR-ADMIN-01",
      email_demo: "admin@nanded.samadhansetu.in",
      full_name: "System Administrator (Demo)",
      role: "ADMIN",
      depts: [],
      cats: [],
    },
  ];

  const insertUser = db.prepare(
    "INSERT OR IGNORE INTO users (user_id, email_demo, full_name, role, is_active, created_at) VALUES (?, ?, ?, ?, 1, ?)"
  );
  const checkAssignDept = db.prepare(
    "SELECT 1 FROM staff_assignments WHERE user_id = ? AND department_id = ? LIMIT 1"
  );
  const checkAssignCat = db.prepare(
    "SELECT 1 FROM staff_assignments WHERE user_id = ? AND category_id = ? LIMIT 1"
  );
  const insertAssign = db.prepare(
    "INSERT OR IGNORE INTO staff_assignments (assignment_id, user_id, department_id, category_id, is_primary, created_at) VALUES (?, ?, ?, ?, 1, ?)"
  );

  let aSeq = 1;
  db.exec("BEGIN TRANSACTION");
  try {
    for (const u of demoUsers) {
      insertUser.run(u.user_id, u.email_demo, u.full_name, u.role, now);
      for (const d of u.depts) {
        if (!checkAssignDept.get(u.user_id, d)) {
          insertAssign.run(`ASN-${u.user_id}-${d}`, u.user_id, d, null, now);
        }
        aSeq++;
      }
      for (const c of u.cats) {
        if (!checkAssignCat.get(u.user_id, c)) {
          insertAssign.run(`ASN-${u.user_id}-${c}`, u.user_id, null, c, now);
        }
        aSeq++;
      }
    }
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}


function seedAdminDefaults(db: DatabaseSync) {
  const now = new Date().toISOString();

  const slaCnt = (db.prepare("SELECT COUNT(*) as cnt FROM sla_escalation_rules").get() as { cnt: number }).cnt;
  if (slaCnt === 0) {
    const insSla = db.prepare(
      `INSERT INTO sla_escalation_rules (
        rule_id, level_order, level_name, trigger_condition, threshold_pct,
        escalate_to_role, auto_notify, description, is_active, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
    );
    insSla.run(
      "SLA-L1",
      1,
      "Approaching SLA Deadline",
      "APPROACHING_SLA",
      80,
      "DEPT_OFFICER",
      1,
      "Alert assigned Department Officer when open complaint age reaches 80% of configured Category Master SLA days.",
      now
    );
    insSla.run(
      "SLA-L2",
      2,
      "SLA Breached",
      "SLA_BREACHED",
      100,
      "CATEGORY_OFFICER",
      1,
      "Escalate open non-quarantined complaints past 100% of SLA days to Category Grievance Officer.",
      now
    );
    insSla.run(
      "SLA-L3",
      3,
      "Critical / Disputed Escalation",
      "CRITICAL_DISPUTED",
      100,
      "CATEGORY_OFFICER",
      1,
      "Mandatory human review by Category Grievance Officer for disputed, reopened, sensitive, or critical overdue cases.",
      now
    );
    insSla.run(
      "SLA-L4",
      4,
      "Super Admin Oversight",
      "ADMIN_OVERSIGHT",
      150,
      "ADMIN",
      1,
      "Surface severely overdue (>150% SLA) or unassigned complaints for Super Admin reassignment and intervention.",
      now
    );
  }

  const setCnt = (db.prepare("SELECT COUNT(*) as cnt FROM system_settings").get() as { cnt: number }).cnt;
  if (setCnt === 0) {
    const insSet = db.prepare(
      `INSERT INTO system_settings (setting_key, setting_value, category, description, updated_by, updated_at)
       VALUES (?, ?, ?, ?, 'SYSTEM', ?)`
    );
    insSet.run("default_portal_language", "en", "GENERAL", "Default display language for the public & admin portals (en/hi/mr).", now);
    insSet.run("incident_window_days", "14", "AI_POLICY", "Time window (days) used by INCIDENT_GROUPING_AGENT to group cross-language local complaints.", now);
    insSet.run("ai_min_confidence_auto", "0.72", "AI_POLICY", "Minimum confidence threshold before routine non-sensitive complaints qualify for auto-routing.", now);
    insSet.run("sensitive_requires_human_review", "true", "AI_POLICY", "Safety invariant: sensitive or identity-hidden cases always require human officer review.", now);
    insSet.run("portal_inbox_notifications", "true", "NOTIFICATIONS", "Deliver in-app portal notifications for complaint milestones and admin broadcasts.", now);
    insSet.run("email_gateway_enabled", "false", "NOTIFICATIONS", "Allow outbound SMTP email delivery when SMTP environment credentials are configured.", now);
    insSet.run("whatsapp_gateway_enabled", "false", "NOTIFICATIONS", "Allow outbound WhatsApp Business delivery when API credentials are configured.", now);
    insSet.run("sla_breach_alerts", "true", "NOTIFICATIONS", "Flag SLA warning and breach alerts inside officer and Super Admin dashboards.", now);
    insSet.run("audit_retention_policy", "APPEND_ONLY_IMMUTABLE", "SECURITY", "Audit logs are append-only; deletion and retroactive modification are disabled.", now);
    insSet.run("session_timeout_hours", "8", "SECURITY", "Cookie session lifetime (hours) for authenticated staff and Super Admin sessions.", now);
  }

  const permCnt = (db.prepare("SELECT COUNT(*) as cnt FROM role_permissions").get() as { cnt: number }).cnt;
  if (permCnt === 0) {
    const insPerm = db.prepare(
      `INSERT INTO role_permissions (role, permission_key, allowed, locked, description, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    );
    const defaults: Array<[string, string, number, number, string]> = [
      ["ADMIN", "manage_departments_sla", 1, 1, "Create and edit departments, categories, and SLA escalation rules."],
      ["ADMIN", "manage_officers_citizens", 1, 1, "Manage officer accounts, assignments, and citizen account moderation."],
      ["ADMIN", "reassign_complaints", 1, 1, "Approve leave requests and reassign grievances across officers/departments."],
      ["ADMIN", "view_analytics_reports", 1, 1, "Access executive analytics, detailed performance charts, and report exports."],
      ["ADMIN", "audit_and_settings", 1, 1, "Inspect immutable audit logs and manage system settings."],
      ["CATEGORY_OFFICER", "resolve_sensitive_cases", 1, 1, "Review and resolve sensitive, identity-hidden, or disputed category complaints."],
      ["CATEGORY_OFFICER", "approve_routing", 1, 0, "Approve AI routing or redirect misrouted complaints within category scope."],
      ["CATEGORY_OFFICER", "create_work_order", 1, 0, "Issue simulated work orders for scoped complaints."],
      ["CATEGORY_OFFICER", "request_citizen_info", 1, 0, "Request additional information from citizens."],
      ["CATEGORY_OFFICER", "submit_leave_request", 1, 0, "Submit officer leave requests for Super Admin review."],
      ["DEPT_OFFICER", "resolve_routine_cases", 1, 0, "Resolve eligible routine non-sensitive department complaints."],
      ["DEPT_OFFICER", "resolve_sensitive_cases", 0, 1, "Safety invariant: Department Officers cannot resolve sensitive/identity-hidden cases."],
      ["DEPT_OFFICER", "create_work_order", 1, 0, "Create simulated department work orders."],
      ["DEPT_OFFICER", "quarantine_spam", 1, 0, "Flag suspected spam into Quarantine for Review (never auto-delete)."],
      ["DEPT_OFFICER", "request_citizen_info", 1, 0, "Request missing location/details from citizens."],
      ["DEPT_OFFICER", "submit_leave_request", 1, 0, "Submit officer leave requests for Super Admin review."],
      ["CITIZEN", "submit_track_complaints", 1, 1, "Submit, confirm, track, reply to info requests, and dispute/reopen own complaints."],
    ];
    for (const [role, key, allowed, locked, desc] of defaults) {
      insPerm.run(role, key, allowed, locked, desc, now);
    }
  }
}
