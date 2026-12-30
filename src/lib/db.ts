import fs from "node:fs";
import path from "node:path";
import { Pool, types, type PoolClient, type QueryResultRow } from "pg";
import { getSeededDemoPassword } from "./demo-credentials";
import { hashPasswordScrypt } from "./password-utils";
import { parseCsv } from "./csv";

// Return Postgres BIGINT (INT8) counts and NUMERIC aggregates as JS numbers
// so existing numeric comparisons remain consistent with SQLite.
types.setTypeParser(20, (val: string) => Number(val));
types.setTypeParser(1700, (val: string) => Number(val));

const DATA_DIR = path.join(process.cwd(), "data");
const SEED_DIR = path.join(DATA_DIR, "seed");
export const UPLOADS_DIR = path.join(DATA_DIR, "uploads");
export const EMAIL_ATTACHMENTS_DIR = path.join(DATA_DIR, "email_attachments");

export interface PreparedStatement {
  get<T = Record<string, unknown>>(...params: unknown[]): Promise<T | undefined>;
  all<T = Record<string, unknown>>(...params: unknown[]): Promise<T[]>;
  run(...params: unknown[]): Promise<{ changes: number }>;
}

export interface DbClient {
  query<T extends QueryResultRow = Record<string, unknown>>(
    sql: string,
    params?: unknown[]
  ): Promise<{ rows: T[]; rowCount: number }>;
  get<T = Record<string, unknown>>(sql: string, ...params: unknown[]): Promise<T | undefined>;
  all<T = Record<string, unknown>>(sql: string, ...params: unknown[]): Promise<T[]>;
  run(sql: string, ...params: unknown[]): Promise<{ changes: number }>;
  exec(sql: string): Promise<void>;
  prepare(sql: string): PreparedStatement;
  transaction<T>(fn: (tx: DbClient) => Promise<T>): Promise<T>;
}

const globalForDb = globalThis as typeof globalThis & {
  __samadhanPgPool?: Pool;
  __samadhanDbInitPromise?: Promise<void>;
  __samadhanDbReady?: boolean;
};

/**
 * Convert SQLite-style `?` placeholders into Postgres `$1, $2, ...`
 * without altering `?` characters inside string literals, quoted identifiers, or comments.
 */
export function convertPlaceholders(sql: string): string {
  if (!sql.includes("?")) return sql;
  let out = "";
  let idx = 1;
  let i = 0;
  const n = sql.length;

  while (i < n) {
    const ch = sql[i];
    if (ch === "'") {
      out += ch;
      i++;
      while (i < n) {
        const c = sql[i];
        out += c;
        i++;
        if (c === "'") {
          if (i < n && sql[i] === "'") {
            out += sql[i];
            i++;
          } else {
            break;
          }
        }
      }
      continue;
    }
    if (ch === '"') {
      out += ch;
      i++;
      while (i < n) {
        const c = sql[i];
        out += c;
        i++;
        if (c === '"') {
          if (i < n && sql[i] === '"') {
            out += sql[i];
            i++;
          } else {
            break;
          }
        }
      }
      continue;
    }
    if (ch === "-" && i + 1 < n && sql[i + 1] === "-") {
      const nl = sql.indexOf("\n", i);
      if (nl === -1) {
        out += sql.slice(i);
        break;
      }
      out += sql.slice(i, nl + 1);
      i = nl + 1;
      continue;
    }
    if (ch === "/" && i + 1 < n && sql[i + 1] === "*") {
      const end = sql.indexOf("*/", i + 2);
      if (end === -1) {
        out += sql.slice(i);
        break;
      }
      out += sql.slice(i, end + 2);
      i = end + 2;
      continue;
    }
    if (ch === "?") {
      out += `$${idx++}`;
      i++;
      continue;
    }
    out += ch;
    i++;
  }
  return out;
}

function getPool(): Pool {
  if (!globalForDb.__samadhanPgPool) {
    const connectionString = process.env.DATABASE_URL?.trim();
    if (!connectionString) {
      throw new Error(
        "DATABASE_URL is not configured. Add your Supabase Postgres connection string to .env.local or environment variables."
      );
    }
    const isLocal =
      connectionString.includes("localhost") || connectionString.includes("127.0.0.1");
    const pool = new Pool({
      connectionString,
      ssl: isLocal ? undefined : { rejectUnauthorized: false },
      min: Number(process.env.PG_POOL_MIN || (process.env.NODE_ENV === "production" ? 2 : 0)),
      max: Number(process.env.PG_POOL_MAX || 15),
      idleTimeoutMillis: Number(process.env.PG_IDLE_TIMEOUT_MS || 25_000),
      connectionTimeoutMillis: Number(process.env.PG_CONN_TIMEOUT_MS || 15_000),
      query_timeout: Number(process.env.PG_QUERY_TIMEOUT_MS || 15_000),
      statement_timeout: Number(process.env.PG_STATEMENT_TIMEOUT_MS || 15_000),
      keepAlive: true,
      keepAliveInitialDelayMillis: 10_000,
    });
    pool.on("connect", (client) => {
      client.query("SET search_path TO public, extensions").catch(() => {});
    });
    pool.on("error", (err) => {
      console.warn("[pg pool] idle client error:", err.message);
    });
    globalForDb.__samadhanPgPool = pool;
  }
  return globalForDb.__samadhanPgPool;
}

function isTransientConnectionError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const msg = err.message || "";
  const causeMsg = err.cause instanceof Error ? err.cause.message : "";
  const combined = `${msg} ${causeMsg}`.toLowerCase();
  return (
    combined.includes("connection terminated") ||
    combined.includes("connection timeout") ||
    combined.includes("query read timeout") ||
    combined.includes("econnreset") ||
    combined.includes("etimedout") ||
    combined.includes("epipe") ||
    combined.includes("eai_again")
  );
}

function isSearchPathMissError(err: unknown): boolean {
  const code = (err as { code?: string } | null)?.code;
  return code === "42P01";
}

function createClientWrapper(runner: Pool | PoolClient, poolForTx?: Pool): DbClient {
  const client: DbClient = {
    async query<T extends QueryResultRow = Record<string, unknown>>(
      sql: string,
      params: unknown[] = []
    ) {
      const pgSql = convertPlaceholders(sql);
      const t0 = performance.now();
      try {
        const res = await runner.query<T>(pgSql, params);
        const ms = performance.now() - t0;
        if (ms > 500) {
          const snippet = pgSql.replace(/\s+/g, " ").trim().slice(0, 90);
          console.warn(`[pg slow query ${Math.round(ms)}ms] ${snippet}`);
        }
        return { rows: res.rows, rowCount: res.rowCount ?? res.rows.length };
      } catch (err) {
        if (poolForTx && isSearchPathMissError(err)) {
          const retryClient = await poolForTx.connect();
          try {
            await retryClient.query("SET search_path TO public, extensions");
            const res = await retryClient.query<T>(pgSql, params);
            return { rows: res.rows, rowCount: res.rowCount ?? res.rows.length };
          } finally {
            retryClient.release();
          }
        }
        if (poolForTx && isTransientConnectionError(err)) {
          const res = await runner.query<T>(pgSql, params);
          return { rows: res.rows, rowCount: res.rowCount ?? res.rows.length };
        }
        throw err;
      }
    },
    async get<T = Record<string, unknown>>(sql: string, ...params: unknown[]) {
      const { rows } = await client.query(sql, params);
      return rows[0] as T | undefined;
    },
    async all<T = Record<string, unknown>>(sql: string, ...params: unknown[]) {
      const { rows } = await client.query(sql, params);
      return rows as T[];
    },
    async run(sql: string, ...params: unknown[]) {
      const { rowCount } = await client.query(sql, params);
      return { changes: rowCount };
    },
    async exec(sql: string) {
      try {
        await runner.query(sql);
      } catch (err) {
        if (poolForTx && isSearchPathMissError(err)) {
          const retryClient = await poolForTx.connect();
          try {
            await retryClient.query("SET search_path TO public, extensions");
            await retryClient.query(sql);
            return;
          } finally {
            retryClient.release();
          }
        }
        if (poolForTx && isTransientConnectionError(err)) {
          await runner.query(sql);
          return;
        }
        throw err;
      }
    },
    prepare(sql: string): PreparedStatement {
      return {
        get: <T = Record<string, unknown>>(...params: unknown[]) =>
          client.get<T>(sql, ...params),
        all: <T = Record<string, unknown>>(...params: unknown[]) =>
          client.all<T>(sql, ...params),
        run: (...params: unknown[]) => client.run(sql, ...params),
      };
    },
    async transaction<T>(fn: (tx: DbClient) => Promise<T>): Promise<T> {
      if (!poolForTx) {
        // Already inside an active client transaction
        return fn(client);
      }
      const pgClient = await poolForTx.connect();
      let clientBroken = false;
      const onClientError = (err: Error) => {
        clientBroken = true;
        console.warn("[pg pool] transaction client error:", err.message);
      };
      pgClient.on("error", onClientError);
      const txClient = createClientWrapper(pgClient);
      try {
        await pgClient.query("BEGIN");
        await pgClient.query("SET LOCAL search_path TO public, extensions");
        const result = await fn(txClient);
        await pgClient.query("COMMIT");
        return result;
      } catch (err) {
        await pgClient.query("ROLLBACK").catch(() => {});
        throw err;
      } finally {
        pgClient.off("error", onClientError);
        pgClient.release(clientBroken);
      }
    },
  };
  return client;
}

async function batchInsert(
  tx: DbClient,
  table: string,
  columns: string[],
  rows: unknown[][],
  conflictClause = "",
  chunkSize = 150
) {
  if (rows.length === 0) return;
  const colList = columns.join(", ");
  for (let start = 0; start < rows.length; start += chunkSize) {
    const chunk = rows.slice(start, start + chunkSize);
    const params: unknown[] = [];
    const tuples: string[] = [];
    let p = 1;
    for (const row of chunk) {
      const placeholders: string[] = [];
      for (const val of row) {
        params.push(val);
        placeholders.push(`$${p++}`);
      }
      tuples.push(`(${placeholders.join(", ")})`);
    }
    const sql = `INSERT INTO ${table} (${colList}) VALUES ${tuples.join(", ")}${
      conflictClause ? ` ${conflictClause}` : ""
    }`;
    await tx.query(sql, params);
  }
}

const ALL_TABLES = [
  "departments",
  "categories",
  "incidents",
  "grievances",
  "attachments",
  "audit_events",
  "info_requests",
  "agent_runs",
  "mock_work_orders",
  "mock_notifications",
  "idempotency_keys",
  "users",
  "password_resets",
  "internal_requests",
  "internal_request_messages",
  "official_communications",
  "user_verifications",
  "user_suspensions",
  "user_flags",
  "system_audit_events",
  "staff_assignments",
  "user_sessions",
  "sla_escalation_rules",
  "officer_leave_requests",
  "complaint_reassignments",
  "communication_dispatches",
  "notification_preferences",
  "system_settings",
  "role_permissions",
  "department_staff_members",
  "ai_recommendations",
  "ai_decision_feedback",
  "ai_model_versions",
  "email_messages",
  "email_sync_logs",
  "email_attachments",
  "email_sync_checkpoints",
  "user_e2ee_keys",
  "signup_otps",
  "interviewer_sessions",
  "interviewer_evidence",
  "interviewer_learning_examples",
  "interviewer_dataset_versions",
  "interviewer_training_jobs",
  "interviewer_retrieval_logs",
  "interviewer_background_jobs",
  "staff_tasks",
  "staff_task_evidence",
  "hotspot_records",
  "hotspot_complaint_links",
  "hotspot_metrics",
  "hotspot_insights",
  "hotspot_config",
  "policy_versions",
  "policy_departments",
  "policy_categories",
  "policy_fields",
  "policy_local_rules",
  "policy_activation_logs",
  "submission_idempotency",
  "policy_approval_requests",
  "policy_decision_records",
  "sla_holidays",
  "policy_digital_twin_scenarios",
  "push_subscriptions",
  "grievance_tasks",
  "grievance_task_evidence",
  "task_dependencies",
  "task_transfer_history",
  "task_handoff_alerts",
  "task_loop_detection_rules",
  "grievance_escalations",
  "work_photos",
  "incident_similarity_scores",
  "incident_audit_logs",
  "incident_similarity_config",
  "google_calendar_connections",
  "google_calendar_audit_logs",
];

async function createSchema(db: DbClient) {
  await db.exec(`
    CREATE SEQUENCE IF NOT EXISTS grievance_id_seq START WITH 801;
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
      notes TEXT NOT NULL,
      assignment_rule TEXT NOT NULL DEFAULT 'LOAD_BALANCED',
      escalation_hours INTEGER NOT NULL DEFAULT 24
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
      ai_confidence DOUBLE PRECISION NOT NULL DEFAULT 0.85,
      policy_flags_json TEXT NOT NULL DEFAULT '[]',
      completeness_status TEXT NOT NULL DEFAULT 'COMPLETE',
      missing_fields_json TEXT NOT NULL DEFAULT '[]',
      citizen_name TEXT,
      citizen_contact TEXT,
      is_quarantined INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      trace_id TEXT,
      sla_risk_level TEXT NOT NULL DEFAULT 'LOW',
      sla_risk_score DOUBLE PRECISION NOT NULL DEFAULT 0.1,
      sla_risk_factors_json TEXT NOT NULL DEFAULT '[]',
      routing_mode TEXT NOT NULL DEFAULT 'HUMAN_REVIEW',
      assigned_to_user_id TEXT,
      assigned_team TEXT,
      dispute_reason TEXT,
      latitude DOUBLE PRECISION,
      longitude DOUBLE PRECISION,
      resolved_address TEXT,
      ward_name TEXT,
      location_method TEXT,
      location_selected_at TEXT,
      reopen_count INTEGER NOT NULL DEFAULT 0,
      citizen_user_id TEXT,
      incident_match_status TEXT NOT NULL DEFAULT 'NONE',
      incident_match_evidence_json TEXT NOT NULL DEFAULT '[]',
      possible_incident_id TEXT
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
      confidence DOUBLE PRECISION,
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
      confidence DOUBLE PRECISION,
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
      mobile_demo TEXT,
      verification_status TEXT NOT NULL DEFAULT 'Pending Verification',
      account_status TEXT NOT NULL DEFAULT 'Active',
      is_flagged INTEGER NOT NULL DEFAULT 0,
      flag_reason TEXT,
      avatar_path TEXT,
      password_hash TEXT,
      password_updated_at TEXT,
      first_name TEXT,
      last_name TEXT,
      assigned_region TEXT,
      permissions_json TEXT NOT NULL DEFAULT '{}',
      designation TEXT,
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
      is_e2ee INTEGER NOT NULL DEFAULT 0,
      ciphertext TEXT,
      iv TEXT,
      encrypted_keys_json TEXT,
      sender_fingerprint TEXT,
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
      confidence_score DOUBLE PRECISION NOT NULL DEFAULT 0.7,
      explanation TEXT NOT NULL DEFAULT '',
      similar_cases_json TEXT NOT NULL DEFAULT '[]',
      source_engine TEXT NOT NULL DEFAULT 'HISTORICAL_RAG',
      status TEXT NOT NULL DEFAULT 'PENDING',
      reviewed_by_user_id TEXT,
      reviewed_by_name TEXT,
      review_reason TEXT,
      reviewed_at TEXT,
      structured_analysis_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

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
      resolution_days DOUBLE PRECISION,
      citizen_reopened INTEGER NOT NULL DEFAULT 0,
      officer_accepted_resolution INTEGER,
      validated_for_training INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ai_model_versions (
      version_id TEXT PRIMARY KEY,
      model_name TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'ACTIVE',
      training_sample_count INTEGER NOT NULL DEFAULT 0,
      accuracy_score DOUBLE PRECISION,
      acceptance_rate DOUBLE PRECISION,
      notes TEXT NOT NULL DEFAULT '',
      approved_by TEXT,
      approved_at TEXT,
      created_at TEXT NOT NULL,
      base_model TEXT NOT NULL DEFAULT 'Qwen/Qwen3-8B-Instruct',
      fine_tuning_method TEXT NOT NULL DEFAULT 'PRETRAINED',
      dataset_version TEXT,
      rollback_version_id TEXT,
      eval_results_json TEXT NOT NULL DEFAULT '{}',
      checksum TEXT,
      license TEXT NOT NULL DEFAULT 'Apache-2.0',
      model_scope TEXT NOT NULL DEFAULT 'GRIEVANCE_DSS'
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
      folder TEXT NOT NULL DEFAULT 'INBOX',
      imap_uid INTEGER,
      cc_emails TEXT NOT NULL DEFAULT '',
      bcc_emails TEXT NOT NULL DEFAULT '',
      html_body_sanitized TEXT,
      raw_headers_json TEXT NOT NULL DEFAULT '{}',
      is_starred INTEGER NOT NULL DEFAULT 0,
      sent_at TEXT,
      received_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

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

    CREATE TABLE IF NOT EXISTS signup_otps (
      otp_id TEXT PRIMARY KEY,
      channel TEXT NOT NULL,
      target TEXT NOT NULL,
      otp_hash TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      verified_token TEXT,
      expires_at TEXT NOT NULL,
      verified_at TEXT,
      consumed_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_grievances_status ON grievances(status);
    CREATE INDEX IF NOT EXISTS idx_grievances_department ON grievances(department_id);
    CREATE INDEX IF NOT EXISTS idx_grievances_category ON grievances(category_id);
    CREATE INDEX IF NOT EXISTS idx_grievances_created ON grievances(submission_date, created_at);
    CREATE INDEX IF NOT EXISTS idx_grievances_location ON grievances(broad_location_taluka, broad_location_locality);
    CREATE INDEX IF NOT EXISTS idx_grievances_incident ON grievances(incident_id);
    CREATE INDEX IF NOT EXISTS idx_grievances_quarantined ON grievances(is_quarantined);
    CREATE INDEX IF NOT EXISTS idx_grievances_assigned ON grievances(assigned_to_user_id);
    CREATE INDEX IF NOT EXISTS idx_grievances_citizen_user ON grievances(citizen_user_id);
    CREATE INDEX IF NOT EXISTS idx_grievances_queue_scope ON grievances(is_quarantined, department_id, status, submission_date);
    CREATE INDEX IF NOT EXISTS idx_grievances_sla_risk ON grievances(sla_risk_level);
    CREATE INDEX IF NOT EXISTS idx_grievances_priority ON grievances(priority);
    CREATE INDEX IF NOT EXISTS idx_grievances_admin_queue ON grievances(is_quarantined, status, priority, submission_date DESC);
    CREATE INDEX IF NOT EXISTS idx_grievances_sla_status ON grievances(status, is_quarantined, sla_risk_level, submission_date DESC);
    CREATE INDEX IF NOT EXISTS idx_grievances_cat_quar ON grievances(category_id, is_quarantined, submission_date DESC);
    CREATE INDEX IF NOT EXISTS idx_grievances_taluka_quar ON grievances(broad_location_taluka, is_quarantined);
    CREATE INDEX IF NOT EXISTS idx_grievances_quar_sub_id ON grievances(is_quarantined, submission_date DESC, grievance_id DESC);
    CREATE INDEX IF NOT EXISTS idx_grievances_quar_inc_sub ON grievances(is_quarantined, incident_id, submission_date DESC);
    CREATE INDEX IF NOT EXISTS idx_audit_grievance ON audit_events(grievance_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_events(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_audit_grv_created ON audit_events(grievance_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_info_req_grv_created ON info_requests(grievance_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_agent_runs_grievance ON agent_runs(grievance_id, step_order);
    CREATE INDEX IF NOT EXISTS idx_agent_runs_trace ON agent_runs(trace_id);
    CREATE INDEX IF NOT EXISTS idx_agent_runs_created ON agent_runs(created_at DESC, step_order ASC);
    CREATE INDEX IF NOT EXISTS idx_staff_assign_user ON staff_assignments(user_id);
    CREATE INDEX IF NOT EXISTS idx_staff_assign_dept ON staff_assignments(department_id);
    CREATE INDEX IF NOT EXISTS idx_staff_assign_cat ON staff_assignments(category_id);
    CREATE INDEX IF NOT EXISTS idx_sys_audit_created ON system_audit_events(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_user_sessions_user ON user_sessions(user_id, status, last_active_at DESC);
    CREATE INDEX IF NOT EXISTS idx_users_citizen_mod ON users(role, account_status, verification_status);
    CREATE INDEX IF NOT EXISTS idx_users_lower_email ON users (LOWER(email_demo));
    CREATE INDEX IF NOT EXISTS idx_users_lower_id ON users (LOWER(user_id));
    CREATE INDEX IF NOT EXISTS idx_req_recipient ON internal_requests(recipient_user_id, status);
    CREATE INDEX IF NOT EXISTS idx_req_sender ON internal_requests(sender_user_id, status);
    CREATE INDEX IF NOT EXISTS idx_comm_recipient ON official_communications(recipient_user_id, is_read);
    CREATE INDEX IF NOT EXISTS idx_leave_officer ON officer_leave_requests(officer_user_id, status);
    CREATE INDEX IF NOT EXISTS idx_reassign_grievance ON complaint_reassignments(grievance_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_dispatch_created ON communication_dispatches(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_dept_staff_dept ON department_staff_members(department_id, status);
    CREATE INDEX IF NOT EXISTS idx_ai_rec_grv ON ai_recommendations(grievance_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_ai_rec_status ON ai_recommendations(status, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_ai_fb_grv ON ai_decision_feedback(grievance_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_ai_fb_validated ON ai_decision_feedback(validated_for_training, decision_type);
    CREATE INDEX IF NOT EXISTS idx_email_thread ON email_messages(thread_id, received_at ASC);
    CREATE INDEX IF NOT EXISTS idx_email_matched ON email_messages(matched_status, is_read, received_at DESC);
    CREATE INDEX IF NOT EXISTS idx_email_folder_date ON email_messages(folder, received_at DESC);
    CREATE INDEX IF NOT EXISTS idx_email_uid ON email_messages(folder, imap_uid);
    CREATE INDEX IF NOT EXISTS idx_email_att_email ON email_attachments(email_id);
    CREATE INDEX IF NOT EXISTS idx_e2ee_keys_user ON user_e2ee_keys(user_id, is_active);
    CREATE INDEX IF NOT EXISTS idx_signup_otps_lookup ON signup_otps(channel, target, created_at DESC);

    CREATE TABLE IF NOT EXISTS interviewer_sessions (
      session_id TEXT PRIMARY KEY,
      user_id TEXT,
      owner_token TEXT,
      language TEXT NOT NULL DEFAULT 'en',
      status TEXT NOT NULL DEFAULT 'ACTIVE',
      version INTEGER NOT NULL DEFAULT 1,
      state_json TEXT NOT NULL,
      learning_consent INTEGER NOT NULL DEFAULT 0,
      questions_asked INTEGER NOT NULL DEFAULT 0,
      repeated_questions INTEGER NOT NULL DEFAULT 0,
      last_latency_ms INTEGER,
      llm_failures INTEGER NOT NULL DEFAULT 0,
      field_corrections INTEGER NOT NULL DEFAULT 0,
      expires_at TEXT,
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
      quality_score DOUBLE PRECISION NOT NULL DEFAULT 0.75,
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
      top_similarity DOUBLE PRECISION NOT NULL DEFAULT 0,
      latency_ms DOUBLE PRECISION NOT NULL DEFAULT 0,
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

    CREATE TABLE IF NOT EXISTS staff_tasks (
      task_id TEXT PRIMARY KEY,
      grievance_id TEXT NOT NULL,
      department_id TEXT NOT NULL,
      assigned_staff_id TEXT NOT NULL,
      assigned_user_id TEXT,
      assigned_by_user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      instructions TEXT NOT NULL DEFAULT '',
      priority TEXT NOT NULL DEFAULT 'MEDIUM',
      location_text TEXT NOT NULL DEFAULT '',
      taluka TEXT NOT NULL DEFAULT '',
      locality TEXT NOT NULL DEFAULT '',
      due_date TEXT,
      status TEXT NOT NULL DEFAULT 'Assigned',
      progress_note TEXT,
      incomplete_reason TEXT,
      is_incomplete_report INTEGER NOT NULL DEFAULT 0,
      reviewer_user_id TEXT,
      reviewer_comment TEXT,
      reviewed_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS staff_task_evidence (
      evidence_id TEXT PRIMARY KEY,
      task_id TEXT NOT NULL,
      grievance_id TEXT NOT NULL,
      submitted_by_user_id TEXT NOT NULL,
      completion_status TEXT NOT NULL DEFAULT 'COMPLETED',
      work_performed TEXT NOT NULL DEFAULT '',
      completion_notes TEXT NOT NULL DEFAULT '',
      incomplete_reason TEXT,
      work_completed_date TEXT,
      file_name TEXT,
      mime_type TEXT,
      size_bytes INTEGER NOT NULL DEFAULT 0,
      storage_path TEXT,
      review_status TEXT NOT NULL DEFAULT 'PENDING',
      reviewer_comment TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_staff_tasks_staff ON staff_tasks(assigned_user_id, assigned_staff_id, status);
    CREATE INDEX IF NOT EXISTS idx_staff_tasks_dept ON staff_tasks(department_id, grievance_id, status);
    CREATE INDEX IF NOT EXISTS idx_staff_evidence_task ON staff_task_evidence(task_id, created_at DESC);

    ALTER TABLE staff_task_evidence ADD COLUMN IF NOT EXISTS submitted_lat DOUBLE PRECISION;
    ALTER TABLE staff_task_evidence ADD COLUMN IF NOT EXISTS submitted_lng DOUBLE PRECISION;
    ALTER TABLE staff_task_evidence ADD COLUMN IF NOT EXISTS submitted_accuracy_m DOUBLE PRECISION;
    ALTER TABLE staff_task_evidence ADD COLUMN IF NOT EXISTS sha256_hash TEXT;
    ALTER TABLE staff_task_evidence ADD COLUMN IF NOT EXISTS phash TEXT;
    CREATE INDEX IF NOT EXISTS idx_staff_evidence_sha256 ON staff_task_evidence(sha256_hash) WHERE sha256_hash IS NOT NULL;

    CREATE TABLE IF NOT EXISTS evidence_verifications (
      verification_id TEXT PRIMARY KEY,
      grievance_id TEXT NOT NULL,
      task_id TEXT NOT NULL,
      evidence_id TEXT NOT NULL,
      original_attachment_id TEXT,
      version_number INTEGER NOT NULL DEFAULT 1,
      verification_status TEXT NOT NULL DEFAULT 'PENDING',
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
      status TEXT NOT NULL,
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
      decision TEXT NOT NULL,
      reason_code TEXT,
      reason_text TEXT NOT NULL DEFAULT '',
      reviewer_user_id TEXT NOT NULL,
      reviewer_name TEXT NOT NULL,
      reviewer_role TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_ev_review_verif ON evidence_review_history(verification_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_ev_review_grv ON evidence_review_history(grievance_id, created_at DESC);

    ALTER TABLE ai_model_versions ADD COLUMN IF NOT EXISTS base_model TEXT NOT NULL DEFAULT 'Qwen/Qwen3-8B-Instruct';
    ALTER TABLE ai_model_versions ADD COLUMN IF NOT EXISTS fine_tuning_method TEXT NOT NULL DEFAULT 'PRETRAINED';
    ALTER TABLE ai_model_versions ADD COLUMN IF NOT EXISTS dataset_version TEXT;
    ALTER TABLE ai_model_versions ADD COLUMN IF NOT EXISTS rollback_version_id TEXT;
    ALTER TABLE ai_model_versions ADD COLUMN IF NOT EXISTS eval_results_json TEXT NOT NULL DEFAULT '{}';
    ALTER TABLE ai_model_versions ADD COLUMN IF NOT EXISTS checksum TEXT;
    ALTER TABLE ai_model_versions ADD COLUMN IF NOT EXISTS license TEXT NOT NULL DEFAULT 'Apache-2.0';
    ALTER TABLE ai_model_versions ADD COLUMN IF NOT EXISTS model_scope TEXT NOT NULL DEFAULT 'GRIEVANCE_DSS';
    ALTER TABLE interviewer_sessions ADD COLUMN IF NOT EXISTS learning_consent INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE interviewer_sessions ADD COLUMN IF NOT EXISTS questions_asked INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE interviewer_sessions ADD COLUMN IF NOT EXISTS repeated_questions INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE interviewer_sessions ADD COLUMN IF NOT EXISTS owner_token TEXT;
    ALTER TABLE interviewer_sessions ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 1;
    ALTER TABLE interviewer_sessions ADD COLUMN IF NOT EXISTS expires_at TEXT;
    ALTER TABLE interviewer_sessions ADD COLUMN IF NOT EXISTS last_latency_ms INTEGER;
    ALTER TABLE interviewer_sessions ADD COLUMN IF NOT EXISTS llm_failures INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE interviewer_sessions ADD COLUMN IF NOT EXISTS field_corrections INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE grievances ADD COLUMN IF NOT EXISTS latitude DOUBLE PRECISION;
    ALTER TABLE grievances ADD COLUMN IF NOT EXISTS longitude DOUBLE PRECISION;
    ALTER TABLE grievances ADD COLUMN IF NOT EXISTS resolved_address TEXT;
    ALTER TABLE grievances ADD COLUMN IF NOT EXISTS ward_name TEXT;
    ALTER TABLE grievances ADD COLUMN IF NOT EXISTS location_method TEXT;
    ALTER TABLE grievances ADD COLUMN IF NOT EXISTS location_selected_at TEXT;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS temp_password_expires_at TEXT;
    CREATE TABLE IF NOT EXISTS email_notification_queue (
      notification_id TEXT PRIMARY KEY,
      idempotency_key TEXT UNIQUE NOT NULL,
      grievance_id TEXT NOT NULL,
      recipient_email TEXT NOT NULL,
      recipient_name TEXT,
      language TEXT NOT NULL DEFAULT 'en',
      event_type TEXT NOT NULL,
      subject TEXT NOT NULL,
      body_text TEXT NOT NULL,
      body_html TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'PENDING',
      attempts INTEGER NOT NULL DEFAULT 0,
      max_attempts INTEGER NOT NULL DEFAULT 3,
      next_retry_at TEXT,
      provider_message_id TEXT,
      failure_reason TEXT,
      triggered_at TEXT NOT NULL,
      sent_at TEXT,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_email_queue_poll ON email_notification_queue(status, next_retry_at, triggered_at ASC);
    CREATE INDEX IF NOT EXISTS idx_email_queue_grv ON email_notification_queue(grievance_id, triggered_at DESC);

    CREATE TABLE IF NOT EXISTS push_subscriptions (
      subscription_id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      role TEXT,
      endpoint TEXT UNIQUE NOT NULL,
      p256dh TEXT NOT NULL,
      auth TEXT NOT NULL,
      user_agent TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_push_subs_user ON push_subscriptions(user_id);

    CREATE TABLE IF NOT EXISTS telecom_logs (
      log_id TEXT PRIMARY KEY,
      channel TEXT NOT NULL CHECK (channel IN ('SMS', 'VOICE_CALL')),
      provider TEXT NOT NULL,
      grievance_id TEXT,
      recipient_user_id TEXT,
      recipient_phone TEXT NOT NULL,
      event_type TEXT NOT NULL,
      message_text TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'PENDING',
      attempts INTEGER NOT NULL DEFAULT 0,
      max_attempts INTEGER NOT NULL DEFAULT 3,
      provider_message_id TEXT,
      failure_reason TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_telecom_logs_created ON telecom_logs(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_telecom_logs_channel_status ON telecom_logs(channel, status);
    CREATE INDEX IF NOT EXISTS idx_telecom_logs_grv ON telecom_logs(grievance_id, created_at DESC);

    CREATE INDEX IF NOT EXISTS idx_grievances_coords ON grievances(latitude, longitude) WHERE latitude IS NOT NULL AND longitude IS NOT NULL;
    CREATE INDEX IF NOT EXISTS idx_grievances_map_scope ON grievances(is_quarantined, status, department_id, category_id, submission_date DESC);
    ALTER TABLE interviewer_learning_examples ADD COLUMN IF NOT EXISTS quality_score DOUBLE PRECISION NOT NULL DEFAULT 0.75;
    ALTER TABLE interviewer_learning_examples ADD COLUMN IF NOT EXISTS embedding_json TEXT;
    ALTER TABLE interviewer_background_jobs ADD COLUMN IF NOT EXISTS next_run_at TEXT;
    ALTER TABLE interviewer_background_jobs ADD COLUMN IF NOT EXISTS locked_by TEXT;
    ALTER TABLE interviewer_background_jobs ADD COLUMN IF NOT EXISTS locked_at TEXT;
    CREATE INDEX IF NOT EXISTS idx_bg_jobs_poll ON interviewer_background_jobs(status, next_run_at, created_at ASC);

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

    CREATE TABLE IF NOT EXISTS hotspot_records (
      hotspot_id TEXT PRIMARY KEY,
      location_identifier TEXT NOT NULL,
      location_name TEXT NOT NULL,
      taluka TEXT NOT NULL DEFAULT '',
      locality TEXT NOT NULL DEFAULT '',
      ward_name TEXT,
      latitude DOUBLE PRECISION,
      longitude DOUBLE PRECISION,
      location_precision TEXT NOT NULL DEFAULT 'LOCALITY',
      primary_category TEXT NOT NULL,
      related_categories_json TEXT NOT NULL DEFAULT '[]',
      department_id TEXT,
      department_name TEXT,
      pattern_types_json TEXT NOT NULL DEFAULT '[]',
      hotspot_score DOUBLE PRECISION NOT NULL DEFAULT 0,
      confidence_score DOUBLE PRECISION NOT NULL DEFAULT 0,
      data_coverage DOUBLE PRECISION NOT NULL DEFAULT 0,
      severity_level TEXT NOT NULL DEFAULT 'LOW',
      trend_direction TEXT NOT NULL DEFAULT 'STABLE',
      complaint_count INTEGER NOT NULL DEFAULT 0,
      distinct_citizen_count INTEGER NOT NULL DEFAULT 0,
      duplicate_suppressed_count INTEGER NOT NULL DEFAULT 0,
      recurrence_count INTEGER NOT NULL DEFAULT 0,
      first_detected_at TEXT NOT NULL,
      last_reported_at TEXT NOT NULL,
      last_updated_at TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'ACTIVE',
      is_insufficient_data INTEGER NOT NULL DEFAULT 0,
      is_bulk_flagged INTEGER NOT NULL DEFAULT 0,
      explanation_text TEXT NOT NULL DEFAULT '',
      suggested_action TEXT NOT NULL DEFAULT '',
      score_breakdown_json TEXT NOT NULL DEFAULT '{}'
    );

    CREATE TABLE IF NOT EXISTS hotspot_complaint_links (
      id TEXT PRIMARY KEY,
      hotspot_id TEXT NOT NULL REFERENCES hotspot_records(hotspot_id) ON DELETE CASCADE,
      grievance_id TEXT NOT NULL REFERENCES grievances(grievance_id) ON DELETE CASCADE,
      relationship_type TEXT NOT NULL DEFAULT 'PRIMARY',
      matching_confidence DOUBLE PRECISION NOT NULL DEFAULT 0.8,
      is_duplicate_of TEXT,
      citizen_hash TEXT,
      created_at TEXT NOT NULL,
      UNIQUE(hotspot_id, grievance_id)
    );

    CREATE TABLE IF NOT EXISTS hotspot_metrics (
      id TEXT PRIMARY KEY,
      hotspot_id TEXT NOT NULL REFERENCES hotspot_records(hotspot_id) ON DELETE CASCADE,
      period_key TEXT NOT NULL,
      period_start TEXT NOT NULL,
      period_end TEXT NOT NULL,
      complaint_count INTEGER NOT NULL DEFAULT 0,
      distinct_citizen_count INTEGER NOT NULL DEFAULT 0,
      severity_score DOUBLE PRECISION NOT NULL DEFAULT 0,
      recurrence_count INTEGER NOT NULL DEFAULT 0,
      trend_score DOUBLE PRECISION NOT NULL DEFAULT 0,
      growth_rate DOUBLE PRECISION NOT NULL DEFAULT 0,
      data_coverage DOUBLE PRECISION NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS hotspot_insights (
      id TEXT PRIMARY KEY,
      hotspot_id TEXT NOT NULL REFERENCES hotspot_records(hotspot_id) ON DELETE CASCADE,
      insight_type TEXT NOT NULL,
      explanation TEXT NOT NULL,
      suggested_action TEXT NOT NULL,
      evidence_reference TEXT NOT NULL DEFAULT '',
      suggested_department_id TEXT,
      suggested_priority TEXT NOT NULL DEFAULT 'MEDIUM',
      human_verification_required INTEGER NOT NULL DEFAULT 1,
      is_hypothesis INTEGER NOT NULL DEFAULT 1,
      confidence DOUBLE PRECISION NOT NULL DEFAULT 0.7,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS hotspot_config (
      config_id TEXT PRIMARY KEY,
      config_json TEXT NOT NULL,
      last_analysis_at TEXT,
      last_analysis_duration_ms INTEGER,
      updated_by TEXT,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_hotspot_records_score ON hotspot_records(hotspot_score DESC, severity_level);
    CREATE INDEX IF NOT EXISTS idx_hotspot_records_loc ON hotspot_records(location_identifier, primary_category);
    CREATE INDEX IF NOT EXISTS idx_hotspot_links_grv ON hotspot_complaint_links(grievance_id);
    CREATE INDEX IF NOT EXISTS idx_hotspot_links_hs ON hotspot_complaint_links(hotspot_id, relationship_type);
    CREATE INDEX IF NOT EXISTS idx_hotspot_metrics_hs ON hotspot_metrics(hotspot_id, period_key);
    CREATE INDEX IF NOT EXISTS idx_hotspot_insights_hs ON hotspot_insights(hotspot_id, insight_type);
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
    ALTER TABLE policy_versions ADD COLUMN IF NOT EXISTS manifest_json TEXT NOT NULL DEFAULT '{}';
    ALTER TABLE policy_versions ADD COLUMN IF NOT EXISTS file_hashes_json TEXT NOT NULL DEFAULT '{}';
    ALTER TABLE policy_versions ADD COLUMN IF NOT EXISTS risk_level TEXT NOT NULL DEFAULT 'LOW';
    ALTER TABLE policy_versions ADD COLUMN IF NOT EXISTS risk_summary_json TEXT NOT NULL DEFAULT '{}';
    ALTER TABLE policy_versions ADD COLUMN IF NOT EXISTS approval_status TEXT NOT NULL DEFAULT 'NOT_REQUIRED';
    ALTER TABLE policy_versions ADD COLUMN IF NOT EXISTS approved_by TEXT;
    ALTER TABLE policy_versions ADD COLUMN IF NOT EXISTS approved_at TEXT;
    ALTER TABLE policy_versions ADD COLUMN IF NOT EXISTS approval_comment TEXT;
    ALTER TABLE policy_versions ADD COLUMN IF NOT EXISTS activated_by TEXT;
    ALTER TABLE policy_versions ADD COLUMN IF NOT EXISTS activation_reason TEXT;
    ALTER TABLE policy_versions ADD COLUMN IF NOT EXISTS scheduled_for TEXT;
    ALTER TABLE policy_versions ADD COLUMN IF NOT EXISTS scheduled_by TEXT;
    ALTER TABLE policy_versions ADD COLUMN IF NOT EXISTS rolled_back_by TEXT;
    ALTER TABLE policy_versions ADD COLUMN IF NOT EXISTS rolled_back_at TEXT;
    ALTER TABLE policy_versions ADD COLUMN IF NOT EXISTS rollback_reason TEXT;
    ALTER TABLE policy_versions ADD COLUMN IF NOT EXISTS rollout_mode TEXT NOT NULL DEFAULT 'FULL';
    ALTER TABLE policy_versions ADD COLUMN IF NOT EXISTS rollout_percentage INTEGER NOT NULL DEFAULT 100;
    ALTER TABLE policy_versions ADD COLUMN IF NOT EXISTS auto_rollback_threshold REAL;
    ALTER TABLE policy_versions ADD COLUMN IF NOT EXISTS environment TEXT NOT NULL DEFAULT 'STAGING';
    CREATE TABLE IF NOT EXISTS policy_approval_requests (
      request_id TEXT PRIMARY KEY,
      version_id TEXT NOT NULL REFERENCES policy_versions(version_id) ON DELETE CASCADE,
      compared_against_version_id TEXT,
      risk_level TEXT NOT NULL DEFAULT 'LOW',
      risk_summary_json TEXT NOT NULL DEFAULT '{}',
      diff_summary_json TEXT NOT NULL DEFAULT '{}',
      status TEXT NOT NULL DEFAULT 'PENDING',
      requested_by TEXT NOT NULL,
      requested_by_name TEXT NOT NULL,
      request_comment TEXT NOT NULL DEFAULT '',
      reviewed_by TEXT,
      reviewed_by_name TEXT,
      review_comment TEXT,
      created_at TEXT NOT NULL,
      reviewed_at TEXT
    );
    CREATE TABLE IF NOT EXISTS policy_decision_records (
      decision_id TEXT PRIMARY KEY,
      grievance_id TEXT NOT NULL REFERENCES grievances(grievance_id) ON DELETE CASCADE,
      policy_version_id TEXT NOT NULL,
      matched_category_id TEXT NOT NULL,
      matched_rule_summary TEXT NOT NULL DEFAULT '',
      department_id TEXT NOT NULL,
      department_name TEXT NOT NULL,
      sla_days INTEGER NOT NULL,
      priority TEXT NOT NULL,
      confidence REAL NOT NULL DEFAULT 0,
      locality_rule_used INTEGER NOT NULL DEFAULT 0,
      human_review_required INTEGER NOT NULL DEFAULT 0,
      human_review_status TEXT NOT NULL DEFAULT 'NOT_REQUIRED',
      overridden_by_officer INTEGER NOT NULL DEFAULT 0,
      override_reason TEXT,
      shadow_version_id TEXT,
      shadow_department_id TEXT,
      shadow_differs INTEGER NOT NULL DEFAULT 0,
      explanation_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sla_holidays (
      holiday_date TEXT PRIMARY KEY,
      holiday_name TEXT NOT NULL,
      department_id TEXT NOT NULL DEFAULT '*',
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS policy_digital_twin_scenarios (
      scenario_id TEXT PRIMARY KEY,
      scenario_name TEXT NOT NULL,
      policy_version_id TEXT NOT NULL,
      baseline_version_id TEXT,
      horizon_days INTEGER NOT NULL DEFAULT 30,
      config_json TEXT NOT NULL DEFAULT '{}',
      result_json TEXT NOT NULL DEFAULT '{}',
      created_by TEXT NOT NULL,
      created_by_name TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_policy_approval_version ON policy_approval_requests(version_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_policy_decision_grv ON policy_decision_records(grievance_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_policy_decision_version ON policy_decision_records(policy_version_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_digital_twin_version_created ON policy_digital_twin_scenarios(policy_version_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_grievances_geo_cat_status ON grievances(broad_location_taluka, category_id, status);
    CREATE INDEX IF NOT EXISTS idx_grievances_policy_created ON grievances(policy_version_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS push_subscriptions (
      subscription_id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
      role TEXT NOT NULL,
      endpoint TEXT UNIQUE NOT NULL,
      p256dh TEXT NOT NULL,
      auth TEXT NOT NULL,
      user_agent TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_push_subs_user ON push_subscriptions(user_id);

    CREATE TABLE IF NOT EXISTS grievance_tasks (
      task_id TEXT PRIMARY KEY,
      grievance_id TEXT NOT NULL REFERENCES grievances(grievance_id) ON DELETE CASCADE,
      task_code TEXT NOT NULL,
      department_id TEXT NOT NULL REFERENCES departments(department_id),
      assigned_owner_user_id TEXT,
      assigned_owner_name TEXT,
      assigned_staff_id TEXT,
      assigned_staff_name TEXT,
      linked_staff_task_id TEXT,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      priority TEXT NOT NULL DEFAULT 'MEDIUM',
      status TEXT NOT NULL DEFAULT 'AVAILABLE',
      is_required INTEGER NOT NULL DEFAULT 1,
      due_date TEXT,
      started_at TEXT,
      completed_at TEXT,
      completion_remarks TEXT,
      progress_note TEXT NOT NULL DEFAULT '',
      evidence_count INTEGER NOT NULL DEFAULT 0,
      state_fingerprint TEXT NOT NULL,
      loop_frozen INTEGER NOT NULL DEFAULT 0,
      needs_senior_review INTEGER NOT NULL DEFAULT 0,
      senior_owner_user_id TEXT,
      senior_owner_name TEXT,
      created_by_user_id TEXT,
      created_by_name TEXT,
      assigned_by_user_id TEXT,
      assigned_by_name TEXT,
      reviewer_user_id TEXT,
      reviewer_name TEXT,
      reviewer_comment TEXT,
      reviewed_at TEXT,
      idempotency_key TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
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
    UPDATE grievance_tasks SET status = 'AVAILABLE' WHERE status = 'READY';
    UPDATE grievance_tasks SET status = 'NEEDS_SENIOR_REVIEW', needs_senior_review = 1 WHERE status = 'FROZEN_LOOP';
    CREATE INDEX IF NOT EXISTS idx_grv_tasks_grv ON grievance_tasks(grievance_id, task_code ASC);
    CREATE INDEX IF NOT EXISTS idx_grv_tasks_dept ON grievance_tasks(department_id, status);
    CREATE INDEX IF NOT EXISTS idx_grv_tasks_staff ON grievance_tasks(assigned_staff_id, status);
    CREATE INDEX IF NOT EXISTS idx_grv_tasks_dept_status_due ON grievance_tasks(department_id, status, due_date);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_grv_tasks_idem ON grievance_tasks(grievance_id, idempotency_key) WHERE idempotency_key IS NOT NULL;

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

    CREATE TABLE IF NOT EXISTS task_dependencies (
      dependency_id TEXT PRIMARY KEY,
      grievance_id TEXT NOT NULL REFERENCES grievances(grievance_id) ON DELETE CASCADE,
      task_id TEXT NOT NULL REFERENCES grievance_tasks(task_id) ON DELETE CASCADE,
      depends_on_task_id TEXT NOT NULL REFERENCES grievance_tasks(task_id) ON DELETE CASCADE,
      dependency_type TEXT NOT NULL DEFAULT 'FINISH_TO_START',
      created_by_user_id TEXT,
      created_at TEXT NOT NULL,
      UNIQUE(task_id, depends_on_task_id)
    );
    ALTER TABLE task_dependencies ADD COLUMN IF NOT EXISTS dependency_type TEXT NOT NULL DEFAULT 'FINISH_TO_START';
    ALTER TABLE task_dependencies ADD COLUMN IF NOT EXISTS created_by_user_id TEXT;
    CREATE INDEX IF NOT EXISTS idx_task_deps_upstream ON task_dependencies(depends_on_task_id);
    CREATE INDEX IF NOT EXISTS idx_task_deps_grv ON task_dependencies(grievance_id);
    CREATE INDEX IF NOT EXISTS idx_task_deps_task_up ON task_dependencies(task_id, depends_on_task_id);

    CREATE TABLE IF NOT EXISTS task_transfer_history (
      transfer_id TEXT PRIMARY KEY,
      grievance_id TEXT NOT NULL REFERENCES grievances(grievance_id) ON DELETE CASCADE,
      task_id TEXT NOT NULL REFERENCES grievance_tasks(task_id) ON DELETE CASCADE,
      from_department_id TEXT NOT NULL,
      to_department_id TEXT NOT NULL,
      from_user_id TEXT,
      to_user_id TEXT,
      transferred_by_user_id TEXT,
      transferred_by_name TEXT,
      reason TEXT NOT NULL,
      state_fingerprint TEXT NOT NULL,
      progress_detected INTEGER NOT NULL DEFAULT 0,
      blocked_as_loop INTEGER NOT NULL DEFAULT 0,
      transfer_status TEXT NOT NULL DEFAULT 'ALLOWED',
      material_change_details TEXT,
      idempotency_key TEXT,
      created_at TEXT NOT NULL
    );
    ALTER TABLE task_transfer_history ADD COLUMN IF NOT EXISTS transferred_by_user_id TEXT;
    ALTER TABLE task_transfer_history ADD COLUMN IF NOT EXISTS transferred_by_name TEXT;
    ALTER TABLE task_transfer_history ADD COLUMN IF NOT EXISTS transfer_status TEXT NOT NULL DEFAULT 'ALLOWED';
    ALTER TABLE task_transfer_history ADD COLUMN IF NOT EXISTS material_change_details TEXT;
    ALTER TABLE task_transfer_history ADD COLUMN IF NOT EXISTS idempotency_key TEXT;
    UPDATE task_transfer_history SET transfer_status = 'BLOCKED_LOOP' WHERE blocked_as_loop = 1 AND transfer_status = 'ALLOWED';
    CREATE INDEX IF NOT EXISTS idx_task_transfers_task ON task_transfer_history(task_id, created_at ASC);
    CREATE INDEX IF NOT EXISTS idx_task_transfers_dept ON task_transfer_history(from_department_id, to_department_id, created_at DESC);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_task_transfers_idem ON task_transfer_history(task_id, idempotency_key) WHERE idempotency_key IS NOT NULL;

    CREATE TABLE IF NOT EXISTS task_handoff_alerts (
      alert_id TEXT PRIMARY KEY,
      grievance_id TEXT NOT NULL REFERENCES grievances(grievance_id) ON DELETE CASCADE,
      task_id TEXT NOT NULL REFERENCES grievance_tasks(task_id) ON DELETE CASCADE,
      cycle_path TEXT NOT NULL,
      involved_departments_json TEXT NOT NULL DEFAULT '[]',
      original_department_id TEXT,
      transfer_count INTEGER NOT NULL DEFAULT 0,
      accountable_department_id TEXT,
      accountable_officer_id TEXT,
      assigned_senior_user_id TEXT NOT NULL,
      assigned_senior_name TEXT NOT NULL,
      reason TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'OPEN',
      reviewer_user_id TEXT,
      reviewer_name TEXT,
      resolution_action TEXT,
      resolution_remarks TEXT,
      reviewed_at TEXT,
      idempotency_key TEXT,
      created_at TEXT NOT NULL,
      resolved_at TEXT
    );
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
    CREATE INDEX IF NOT EXISTS idx_task_alerts_grv ON task_handoff_alerts(grievance_id, status);
    CREATE INDEX IF NOT EXISTS idx_task_alerts_status_created ON task_handoff_alerts(status, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_task_alerts_senior_status ON task_handoff_alerts(assigned_senior_user_id, status);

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
      1, 2, 1, 1, 1, 1, 'SYSTEM', '2026-12-30T00:00:00.000Z'
    ) ON CONFLICT (rule_id) DO NOTHING;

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

    ALTER TABLE grievances ADD COLUMN IF NOT EXISTS escalation_level INTEGER NOT NULL DEFAULT 1;
    ALTER TABLE grievances ADD COLUMN IF NOT EXISTS escalation_owner_user_id TEXT;
    ALTER TABLE grievances ADD COLUMN IF NOT EXISTS current_deadline_at TEXT;
    ALTER TABLE grievances ADD COLUMN IF NOT EXISTS human_intervention_required INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE grievances ADD COLUMN IF NOT EXISTS human_intervention_reason TEXT;

    CREATE TABLE IF NOT EXISTS grievance_escalations (
      escalation_id TEXT PRIMARY KEY,
      grievance_id TEXT NOT NULL REFERENCES grievances(grievance_id) ON DELETE CASCADE,
      trigger_key TEXT UNIQUE NOT NULL,
      trigger_type TEXT NOT NULL,
      from_level INTEGER NOT NULL,
      to_level INTEGER NOT NULL,
      from_owner_user_id TEXT,
      to_owner_user_id TEXT,
      from_owner_name TEXT,
      to_owner_name TEXT,
      previous_deadline_at TEXT,
      next_deadline_at TEXT,
      original_submission_date TEXT NOT NULL,
      original_age_days DOUBLE PRECISION NOT NULL DEFAULT 0,
      reason TEXT NOT NULL,
      flagged_human_intervention INTEGER NOT NULL DEFAULT 0,
      triggered_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_grv_esc_grv ON grievance_escalations(grievance_id, triggered_at ASC);

    CREATE TABLE IF NOT EXISTS work_photos (
      photo_id TEXT PRIMARY KEY,
      grievance_id TEXT NOT NULL REFERENCES grievances(grievance_id) ON DELETE CASCADE,
      category TEXT NOT NULL,
      storage_key TEXT NOT NULL,
      original_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      uploaded_by_user_id TEXT NOT NULL,
      uploaded_by_role TEXT NOT NULL,
      uploaded_at TEXT NOT NULL,
      verification_status TEXT NOT NULL DEFAULT 'PENDING',
      verified_by_officer_id TEXT,
      verified_by_name TEXT,
      verified_at TEXT,
      verification_note TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_work_photos_grv_cat ON work_photos(grievance_id, category, uploaded_at DESC);
    CREATE INDEX IF NOT EXISTS idx_work_photos_status ON work_photos(verification_status, uploaded_at DESC);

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
      connection_status TEXT NOT NULL DEFAULT 'CONNECTED',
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
      status TEXT NOT NULL,
      details TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_gcal_audit_task ON google_calendar_audit_logs(task_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_gcal_audit_user ON google_calendar_audit_logs(user_id, created_at DESC);
  `);

  // Enable Row Level Security on every public table so PostgREST anon/authenticated
  // keys cannot read/write sensitive portal tables directly; Next.js server uses postgres pooler.
  const rlsSql = ALL_TABLES.map(
    (tbl) => `ALTER TABLE ${tbl} ENABLE ROW LEVEL SECURITY;`
  ).join("\n");
  await db.exec(rlsSql);

  // Best-effort pgvector extension & vector(384) column for semantic example retrieval
  try {
    await db.exec(`
      CREATE EXTENSION IF NOT EXISTS vector;
      ALTER TABLE interviewer_learning_examples ADD COLUMN IF NOT EXISTS embedding_vector vector(384);
    `);
  } catch {
    // Fallback to embedding_json cosine similarity in learning-service.ts if pgvector is restricted
  }

  const modelCount = await db.get<{ c: number }>(
    "SELECT COUNT(*) as c FROM ai_model_versions"
  );
  if ((modelCount?.c ?? 0) === 0) {
    const nowIso = new Date().toISOString();
    await db.run(
      `INSERT INTO ai_model_versions (
        version_id, model_name, status, training_sample_count, accuracy_score, acceptance_rate,
        notes, approved_by, approved_at, created_at
      ) VALUES ($1, $2, 'ACTIVE', 0, NULL, NULL, $3, 'SYSTEM', $4, $5)
      ON CONFLICT DO NOTHING`,
      "MDL-V1.0",
      "v1.0-hybrid-rag-dss",
      "Initial evidence-based historical RAG + Gemini synthesis model with human-in-the-loop oversight.",
      nowIso,
      nowIso
    );
  }

  const hasIntModel = await db.get(
    "SELECT 1 FROM ai_model_versions WHERE version_id = 'INT-V1.0'"
  );
  if (!hasIntModel) {
    const nowIso = new Date().toISOString();
    await db.run(
      `INSERT INTO ai_model_versions (
        version_id, model_name, status, training_sample_count, accuracy_score, acceptance_rate,
        notes, approved_by, approved_at, created_at,
        base_model, fine_tuning_method, license, model_scope
      ) VALUES (?, ?, 'ACTIVE', 0, NULL, NULL, ?, 'SYSTEM', ?, ?, 'Qwen/Qwen3-8B-Instruct', 'PRETRAINED', 'Apache-2.0', 'INTERVIEWER_LLM')
      ON CONFLICT DO NOTHING`,
      "INT-V1.0",
      "Qwen3-8B-Instruct (Pretrained + Context-Aware NLU)",
      "Initial pretrained open-weight model configuration with deterministic domain guard and context-aware NLU. No fine-tuning performed yet.",
      nowIso,
      nowIso
    );
  }
}

export async function ensureV1PolicyBaseline(db: DbClient) {
  await db.transaction(async (tx) => {
    // Serialize concurrent baseline initialization across instances
    await tx.get("SELECT pg_advisory_xact_lock(810202601) as locked");

    const activeRow = await tx.get<{ version_id: string }>(
      "SELECT version_id FROM policy_versions WHERE status = 'ACTIVE' LIMIT 1"
    );

    if (activeRow && activeRow.version_id !== "V1") {
      // Another active policy version (e.g. V2/V3/V4) is already authoritative; never overwrite it
      return;
    }

    if (activeRow?.version_id === "V1") {
      const [v1Depts, v1Cats] = await Promise.all([
        tx.get<{ c: number }>(
          "SELECT COUNT(*) as c FROM policy_departments WHERE version_id = 'V1'"
        ),
        tx.get<{ c: number }>(
          "SELECT COUNT(*) as c FROM policy_categories WHERE version_id = 'V1'"
        ),
      ]);
      if ((v1Depts?.c ?? 0) > 0 && (v1Cats?.c ?? 0) > 0) {
        return;
      }
    }

    const [deptCount, catCount] = await Promise.all([
      tx.get<{ c: number }>("SELECT COUNT(*) as c FROM departments"),
      tx.get<{ c: number }>("SELECT COUNT(*) as c FROM categories"),
    ]);
    if ((deptCount?.c ?? 0) === 0 || (catCount?.c ?? 0) === 0) {
      return;
    }

    const nowIso = new Date().toISOString();
    await tx.run(
      `INSERT INTO policy_versions (
        version_id, version_name, description, status, validation_status,
        validation_report_json, checksum, uploaded_by, created_at, activated_at
      ) VALUES (?, ?, ?, 'ACTIVE', 'VALID', ?, 'v1-baseline', 'SYSTEM', ?, ?)
      ON CONFLICT (version_id) DO UPDATE SET
        status = 'ACTIVE',
        validation_status = 'VALID',
        activated_at = COALESCE(policy_versions.activated_at, EXCLUDED.activated_at)`,
      "V1",
      "Baseline District Policy V1",
      "Initial baseline policy snapshot derived from existing departments and categories.",
      JSON.stringify({ valid: true, errors: [], warnings: [] }),
      nowIso,
      nowIso
    );

    await tx.exec(`
      INSERT INTO policy_departments (
        version_id, department_id, department_name, service_scope, jurisdiction_type,
        jurisdiction_mapping, contact_email_demo, contact_channel, mock_webhook_id, is_real_contact, notes
      )
      SELECT 'V1', department_id, department_name, service_scope, jurisdiction_type,
             jurisdiction_mapping, contact_email_demo, contact_channel, mock_webhook_id, is_real_contact, notes
      FROM departments
      ON CONFLICT (version_id, department_id) DO NOTHING;

      INSERT INTO policy_categories (
        version_id, category_id, category, subcategory, responsible_department_id,
        responsible_department, default_assignee, sla_days, sensitive, identity_hiding,
        default_priority, auto_resolution_allowed, policy_note, required_fields, evidence_mode, escalation_hours
      )
      SELECT 'V1', category_id, category, subcategory, responsible_department_id,
             responsible_department, default_assignee, sla_days, sensitive, identity_hiding,
             default_priority, auto_resolution_allowed, policy_note, '', 'standard', '24|12'
      FROM categories
      ON CONFLICT (version_id, category_id) DO NOTHING;
    `);

    await tx.run(
      `INSERT INTO policy_activation_logs (
        log_id, action_type, from_version_id, to_version_id, actor_user_id, actor_name, summary, details_json, created_at
      ) VALUES (?, 'BASELINE_SEED', NULL, 'V1', 'SYSTEM', 'System Initialization', ?, '{}', ?)
      ON CONFLICT (log_id) DO NOTHING`,
      "PLOG-V1-BASELINE",
      "Seeded V1 baseline policy snapshot from existing departments and categories.",
      nowIso
    );
  });
}

async function seedIfEmpty(db: DbClient) {
  const countRow = await db.get<{ cnt: number }>("SELECT COUNT(*) as cnt FROM departments");
  if ((countRow?.cnt ?? 0) > 0) return;

  const deptCsv = fs.readFileSync(path.join(SEED_DIR, "departments.csv"), "utf8");
  const catCsv = fs.readFileSync(path.join(SEED_DIR, "categories.csv"), "utf8");
  const grvCsv = fs.readFileSync(path.join(SEED_DIR, "grievances.csv"), "utf8");

  const depts = parseCsv(deptCsv);
  const cats = parseCsv(catCsv);
  const grvs = parseCsv(grvCsv);

  await db.transaction(async (tx) => {
    await batchInsert(
      tx,
      "departments",
      [
        "department_id",
        "department_name",
        "service_scope",
        "jurisdiction_type",
        "jurisdiction_mapping",
        "contact_email_demo",
        "contact_channel",
        "mock_webhook_id",
        "is_real_contact",
        "notes",
      ],
      depts.map((d) => [
        d.department_id,
        d.department_name,
        d.service_scope,
        d.jurisdiction_type,
        d.jurisdiction_mapping,
        d.contact_email_demo,
        d.contact_channel,
        d.mock_webhook_id,
        d.is_real_contact.toLowerCase() === "true" ? 1 : 0,
        d.notes,
      ]),
      "ON CONFLICT (department_id) DO NOTHING"
    );

    await batchInsert(
      tx,
      "categories",
      [
        "category_id",
        "category",
        "subcategory",
        "responsible_department_id",
        "responsible_department",
        "default_assignee",
        "sla_days",
        "sensitive",
        "identity_hiding",
        "default_priority",
        "auto_resolution_allowed",
        "policy_note",
      ],
      cats.map((c) => [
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
        c.policy_note,
      ]),
      "ON CONFLICT (category_id) DO NOTHING"
    );

    const groupCounts = new Map<string, typeof grvs>();
    for (const g of grvs) {
      const key = `${g.category_id}::${g.broad_location_taluka}::${g.broad_location_locality}`;
      const list = groupCounts.get(key) ?? [];
      list.push(g);
      groupCounts.set(key, list);
    }

    const incidentMap = new Map<
      string,
      { incident_id: string; count: number; priority: string; status: string; created_at: string }
    >();
    const incidentRows: unknown[][] = [];
    let incSeq = 1;

    for (const [key, list] of groupCounts.entries()) {
      if (list.length >= 2) {
        const first = list[0];
        const incId = `INC-${String(incSeq++).padStart(4, "0")}`;
        const hasOpen = list.some((x) => x.status === "Submitted" || x.status === "In Progress");
        const status = hasOpen ? "Active Cluster" : "Resolved";
        const createdAt = `${first.submission_date}T09:00:00Z`;
        incidentRows.push([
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
          createdAt,
        ]);
        incidentMap.set(key, {
          incident_id: incId,
          count: list.length,
          priority: first.priority,
          status,
          created_at: createdAt,
        });
      }
    }

    await batchInsert(
      tx,
      "incidents",
      [
        "incident_id",
        "title",
        "category_id",
        "department_id",
        "taluka",
        "locality",
        "status",
        "priority",
        "complaint_count",
        "created_at",
        "updated_at",
      ],
      incidentRows,
      "ON CONFLICT (incident_id) DO NOTHING"
    );

    const grvRows: unknown[][] = [];
    const auditRows: unknown[][] = [];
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

      grvRows.push([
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
        updatedAt,
      ]);

      auditRows.push([
        `EVT-${String(evtSeq++).padStart(6, "0")}`,
        g.grievance_id,
        "SYSTEM",
        "SEEDER",
        "SamadhanSetu Seed Engine",
        "policy-router-v1",
        0.92,
        "SEEDED_FROM_HISTORY",
        `Imported synthetic grievance ${g.grievance_id} under ${g.category_id} (${g.subcategory}) routed to ${g.department_id}.`,
        JSON.stringify([
          `Category ${g.category_id}`,
          `Location ${g.broad_location_taluka} / ${g.broad_location_locality}`,
        ]),
        isSensitive
          ? "Sensitive category: mandatory human review; auto-closure disabled."
          : "Standard category policy applied from Category Master.",
        createdAt,
      ]);
    }

    await batchInsert(
      tx,
      "grievances",
      [
        "grievance_id",
        "complaint_text",
        "language",
        "category_id",
        "category",
        "subcategory",
        "department_id",
        "broad_location_taluka",
        "broad_location_locality",
        "submission_date",
        "resolution_date",
        "status",
        "resolution_text",
        "citizen_feedback",
        "priority",
        "sla_days",
        "sensitive",
        "identity_hiding",
        "resolution_actor",
        "ai_auto_closed",
        "data_origin",
        "incident_id",
        "ai_summary",
        "ai_confidence",
        "policy_flags_json",
        "completeness_status",
        "missing_fields_json",
        "citizen_name",
        "citizen_contact",
        "is_quarantined",
        "created_at",
        "updated_at",
      ],
      grvRows,
      "ON CONFLICT (grievance_id) DO NOTHING",
      100
    );

    await batchInsert(
      tx,
      "audit_events",
      [
        "event_id",
        "grievance_id",
        "actor_type",
        "actor_role",
        "actor_name",
        "model_name",
        "confidence",
        "action",
        "explanation",
        "evidence_json",
        "policy_rationale",
        "created_at",
      ],
      auditRows,
      "ON CONFLICT (event_id) DO NOTHING",
      150
    );
  });
}

async function ensureAllDepartmentOfficers(db: DbClient) {
  const now = new Date().toISOString();
  const officers: Array<{ userId: string; deptId: string; email: string; fullName: string }> = [
    { userId: "USR-OFF-D001", deptId: "D001", email: "pwd.officer@nanded.samadhansetu.in", fullName: "Meera Joshi — PWD Dept Officer" },
    { userId: "USR-OFF-D002", deptId: "D002", email: "water.officer@nanded.samadhansetu.in", fullName: "Anil Patil — Water Dept Officer" },
    { userId: "USR-OFF-D003", deptId: "D003", email: "sanitation.officer@nanded.samadhansetu.in", fullName: "Kavita Shinde — Sanitation Dept Officer" },
    { userId: "USR-OFF-D004", deptId: "D004", email: "health.officer@nanded.samadhansetu.in", fullName: "Dr. Sneha Kulkarni — Public Health Officer" },
    { userId: "USR-OFF-D005", deptId: "D005", email: "electricity.officer@nanded.samadhansetu.in", fullName: "Vikram Jadhav — Electricity Dept Officer" },
    { userId: "USR-OFF-D006", deptId: "D006", email: "revenue.officer@nanded.samadhansetu.in", fullName: "Prashant Deshpande — Revenue Dept Officer" },
    { userId: "USR-OFF-D007", deptId: "D007", email: "rural.officer@nanded.samadhansetu.in", fullName: "Sunita Pawar — Rural Dev Officer" },
    { userId: "USR-OFF-D008", deptId: "D008", email: "municipal.officer@nanded.samadhansetu.in", fullName: "Nitin More — Municipal Admin Officer" },
    { userId: "USR-OFF-D009", deptId: "D009", email: "wcd.officer@nanded.samadhansetu.in", fullName: "Anjali Bhosale — WCD Dept Officer" },
    { userId: "USR-OFF-D010", deptId: "D010", email: "socialjustice.officer@nanded.samadhansetu.in", fullName: "Mahesh Kamble — Social Justice Officer" },
    { userId: "USR-OFF-D011", deptId: "D011", email: "education.officer@nanded.samadhansetu.in", fullName: "Vandana Gaikwad — Education Dept Officer" },
    { userId: "USR-OFF-D012", deptId: "D012", email: "transport.officer@nanded.samadhansetu.in", fullName: "Rameshwar Mane — Transport Dept Officer" },
    { userId: "USR-OFF-D013", deptId: "D013", email: "agriculture.officer@nanded.samadhansetu.in", fullName: "Sharad Wagh — Agriculture Dept Officer" },
    { userId: "USR-OFF-D014", deptId: "D014", email: "animal.officer@nanded.samadhansetu.in", fullName: "Dr. Pallavi Shastri — Animal Husbandry Officer" },
    { userId: "USR-OFF-D015", deptId: "D015", email: "foodsupply.officer@nanded.samadhansetu.in", fullName: "Sanjay Ingale — Food & Supplies Officer" },
    { userId: "USR-OFF-D016", deptId: "D016", email: "safety.officer@nanded.samadhansetu.in", fullName: "Inspector Ajay Rathod — Safety Liaison Officer" },
    { userId: "USR-OFF-D017", deptId: "D017", email: "womensupport.officer@nanded.samadhansetu.in", fullName: "Adv. Rohini Deshmukh — Women Support Officer" },
    { userId: "USR-OFF-D018", deptId: "D018", email: "childprotection.officer@nanded.samadhansetu.in", fullName: "Deepak Suryawanshi — Child Protection Officer" },
    { userId: "USR-OFF-D019", deptId: "D019", email: "disaster.officer@nanded.samadhansetu.in", fullName: "Kiran Kadam — Disaster Mgmt Officer" },
    { userId: "USR-OFF-D020", deptId: "D020", email: "coordination.officer@nanded.samadhansetu.in", fullName: "Ashwini Gokhale — Grievance Coordination Officer" },
    { userId: "USR-OFF-D021", deptId: "D021", email: "roadinspection.officer@nanded.samadhansetu.in", fullName: "Sameer Kulkarni — Road Inspection Officer" },
    { userId: "USR-OFF-D022", deptId: "D022", email: "waterops.officer@nanded.samadhansetu.in", fullName: "Rajeshwari Chavan — Water Operations Officer" },
    { userId: "USR-OFF-D023", deptId: "D023", email: "sewermaint.officer@nanded.samadhansetu.in", fullName: "Nikhil Bansode — Sewer Maintenance Officer" },
    { userId: "USR-OFF-D024", deptId: "D024", email: "urbanforestry.officer@nanded.samadhansetu.in", fullName: "Pallavi Deshpande — Urban Forestry Officer" },
    { userId: "USR-OFF-D025", deptId: "D025", email: "accessibility.officer@nanded.samadhansetu.in", fullName: "Sagar Ghorpade — Accessibility Cell Officer" },
    { userId: "USR-OFF-D026", deptId: "D026", email: "healthinspection.officer@nanded.samadhansetu.in", fullName: "Dr. Amol Patwardhan — Health Inspection Officer" },
    { userId: "USR-OFF-D027", deptId: "D027", email: "digitalservices.officer@nanded.samadhansetu.in", fullName: "Tejaswini Joshi — Digital Services Officer" },
    { userId: "USR-OFF-D028", deptId: "D028", email: "trafficeng.officer@nanded.samadhansetu.in", fullName: "Omkar Shinde — Traffic Engineering Officer" },
  ];

  const existing = await db.get<{ cnt: number }>(
    "SELECT COUNT(*) as cnt FROM users WHERE user_id LIKE 'USR-OFF-D%' AND role = 'DEPT_OFFICER'"
  );
  const legacyEmails = await db.get<{ cnt: number }>(
    "SELECT COUNT(*) as cnt FROM users WHERE user_id LIKE 'USR-OFF-D%' AND email_demo LIKE '%@example.invalid'"
  );
  if ((existing?.cnt ?? 0) >= 28 && (legacyEmails?.cnt ?? 0) === 0) return;

  await db.transaction(async (tx) => {
    await batchInsert(
      tx,
      "users",
      [
        "user_id",
        "email_demo",
        "full_name",
        "role",
        "preferred_language",
        "must_change_password",
        "is_active",
        "assigned_region",
        "designation",
        "created_at",
      ],
      officers.map((off) => [
        off.userId,
        off.email,
        off.fullName,
        "DEPT_OFFICER",
        "en",
        0,
        1,
        "All Talukas",
        "Department Officer",
        now,
      ]),
      "ON CONFLICT DO NOTHING"
    );

    for (const off of officers) {
      await tx.run(
        "UPDATE users SET email_demo = $1 WHERE user_id = $2 AND email_demo LIKE '%@example.invalid'",
        off.email,
        off.userId
      );
    }

    await batchInsert(
      tx,
      "staff_assignments",
      ["assignment_id", "user_id", "department_id", "category_id", "is_primary", "created_at"],
      officers.map((off) => [`ASN-OFF-${off.deptId}`, off.userId, off.deptId, null, 1, now]),
      "ON CONFLICT DO NOTHING"
    );
  });
}

async function ensureAllDepartmentGrievanceOfficers(db: DbClient) {
  const existing = await db.get<{ cnt: number }>(
    "SELECT COUNT(*) as cnt FROM users WHERE user_id LIKE 'USR-CAT-D%' AND role = 'CATEGORY_OFFICER'"
  );
  if ((existing?.cnt ?? 0) >= 28) return;

  const depts = await db.all<{ department_id: string; department_name: string }>(
    "SELECT department_id, department_name FROM departments ORDER BY department_id ASC"
  );
  if (depts.length === 0) return;

  const cats = await db.all<{ category_id: string; responsible_department_id: string }>(
    "SELECT category_id, responsible_department_id FROM categories ORDER BY category_id ASC"
  );
  const catsByDept = new Map<string, string[]>();
  for (const c of cats) {
    const arr = catsByDept.get(c.responsible_department_id) ?? [];
    arr.push(c.category_id);
    catsByDept.set(c.responsible_department_id, arr);
  }

  const officerNames: Record<string, string> = {
    D001: "Madhav Deshmukh — PWD Grievance Officer",
    D002: "Archana Kulkarni — Water Supply Grievance Officer",
    D003: "Prakash Chavan — Sanitation Grievance Officer",
    D004: "Dr. Vaishali Patwardhan — Public Health Grievance Officer",
    D005: "Sanjeev Shinde — Electricity Grievance Officer",
    D006: "Dilip Suryawanshi — Revenue Grievance Officer",
    D007: "Sadhana Pawar — Rural Dev Grievance Officer",
    D008: "Yogesh Jadhav — Municipal Admin Grievance Officer",
    D009: "Dr. Manisha Joshi — WCD Grievance Officer",
    D010: "Rajaram Kamble — Social Justice Grievance Officer",
    D011: "Prof. Sunita Gaikwad — Education Grievance Officer",
    D012: "Amol Dabhade — Transport Grievance Officer",
    D013: "Balaji Wagh — Agriculture Grievance Officer",
    D014: "Dr. Ravindra Shastri — Animal Husbandry Grievance Officer",
    D015: "Nandkumar Ingale — Food & Supplies Grievance Officer",
    D016: "ACP Vijay Rathod — Public Safety Grievance Officer",
    D017: "Adv. Snehal Deshpande — Women Support Grievance Officer",
    D018: "Seema Bhosale — Child Protection Grievance Officer",
    D019: "Col. Ashok Kadam — Disaster Mgmt Grievance Officer",
    D020: "Minal Gokhale — Coordination Cell Grievance Officer",
    D021: "Vishwas Kulkarni — Road Inspection Grievance Officer",
    D022: "Pallavi More — Water Operations Grievance Officer",
    D023: "Dinesh Bansode — Sewer Maint Grievance Officer",
    D024: "Shilpa Patil — Urban Forestry Grievance Officer",
    D025: "Rohan Ghorpade — Accessibility Grievance Officer",
    D026: "Dr. Vidya Thorat — Health Inspection Grievance Officer",
    D027: "Siddharth Joshi — Digital Services Grievance Officer",
    D028: "Mahendra Mane — Traffic Eng Grievance Officer",
  };

  const now = new Date().toISOString();
  await db.transaction(async (tx) => {
    for (const d of depts) {
      const deptId = d.department_id;
      const userId = `USR-CAT-${deptId}`;
      const email = `grievance.${deptId.toLowerCase()}@nanded.samadhansetu.in`;
      const fullName = officerNames[deptId] ?? `${d.department_name} Grievance Officer`;
      const pw = getSeededDemoPassword(userId) ?? `Grievance#${deptId}#2026!`;
      const hash = hashPasswordScrypt(pw);

      await tx.run(
        `INSERT INTO users (
           user_id, email_demo, full_name, role, preferred_language, must_change_password,
           password_hash, password_updated_at, is_active, assigned_region, designation, created_at
         ) VALUES (?, ?, ?, 'CATEGORY_OFFICER', 'en', 0, ?, ?, 1, 'All Talukas', 'Category Grievance Officer', ?)
         ON CONFLICT (user_id) DO NOTHING`,
        userId,
        email,
        fullName,
        hash,
        now,
        now
      );

      await tx.run(
        `INSERT INTO staff_assignments (assignment_id, user_id, department_id, category_id, is_primary, created_at)
         VALUES (?, ?, ?, NULL, 1, ?)
         ON CONFLICT (assignment_id) DO NOTHING`,
        `ASN-CAT-${deptId}`,
        userId,
        deptId,
        now
      );

      for (const cid of catsByDept.get(deptId) ?? []) {
        await tx.run(
          `INSERT INTO staff_assignments (assignment_id, user_id, department_id, category_id, is_primary, created_at)
           VALUES (?, ?, NULL, ?, 1, ?)
           ON CONFLICT (assignment_id) DO NOTHING`,
          `ASN-CAT-${deptId}-${cid}`,
          userId,
          cid,
          now
        );
      }
    }
  });
}

async function ensureDepartmentStaffSeeded(db: DbClient) {
  await db.run(
    "UPDATE department_staff_members SET email_demo = replace(email_demo, '@example.invalid', '@nanded.samadhansetu.in') WHERE email_demo LIKE '%@example.invalid'"
  );

  const existing = await db.get<{ cnt: number }>(
    "SELECT COUNT(*) as cnt FROM department_staff_members"
  );
  const existingUsersCnt = await db.get<{ cnt: number }>(
    "SELECT COUNT(*) as cnt FROM users WHERE user_id LIKE 'USR-STF-D%' AND role = 'DEPT_STAFF'"
  );
  if ((existing?.cnt ?? 0) >= 112 && (existingUsersCnt?.cnt ?? 0) >= 112) return;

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
    { deptId: "D021", unitA: "Road Surface Inspection", unitB: "Bridge & Culvert Audit", names: ["Saurabh Kulkarni", "Mayuri Deshmukh", "Pranav Jadhav", "Komal Pawar"], talukas: ["Nanded", "Loha", "Bhokar", "Ardhapur"] },
    { deptId: "D022", unitA: "Water Distribution Control", unitB: "Pipeline Valve Operations", names: ["Nitin Suryawanshi", "Reshma Chavan", "Vivek Shinde", "Sneha Kamble"], talukas: ["Nanded", "Mukhed", "Hadgaon", "Biloli"] },
    { deptId: "D023", unitA: "Sewer Line Maintenance", unitB: "Stormwater & Desilting", names: ["Omkar Bansode", "Sonali Gaikwad", "Tushar Salunkhe", "Priya More"], talukas: ["Nanded", "Mudkhed", "Degloor", "Umri"] },
    { deptId: "D024", unitA: "Urban Tree Care", unitB: "Green Belt Plantation", names: ["Rohan Patwardhan", "Ankita Deshpande", "Siddhesh Wagh", "Neha Shelke"], talukas: ["Nanded", "Kinwat", "Mahur", "Kandhar"] },
    { deptId: "D025", unitA: "Public Ramp Inspection", unitB: "Accessible Infra Unit", names: ["Akshay Ghorpade", "Shraddha Nair", "Gaurav Patkar", "Rutuja Bhosale"], talukas: ["Nanded", "Naigaon", "Dharmabad", "Loha"] },
    { deptId: "D026", unitA: "Clinic & Sanitation Check", unitB: "Field Health Audit", names: ["Dr. Rahul Joshi", "Pooja Patwardhan", "Yashwant Thorat", "Sayali Kadam"], talukas: ["Nanded", "Kinwat", "Hadgaon", "Mukhed"] },
    { deptId: "D027", unitA: "e-Governance Support", unitB: "Portal & Kiosk Ops", names: ["Aditya Gokhale", "Mrunal Kulkarni", "Sanket Joshi", "Dhanashri Patil"], talukas: ["Nanded", "Degloor", "Bhokar", "Dharmabad"] },
    { deptId: "D028", unitA: "Traffic Signal Control", unitB: "Junction Safety Squad", names: ["Harishchandra Mane", "Pallavi Shinde", "Kiran Dabhade", "Shweta Chavan"], talukas: ["Nanded", "Ardhapur", "Kinwat", "Naigaon"] },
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

  const staffRows: unknown[][] = [];
  let seq = 1;
  for (const cfg of deptConfigs) {
    for (let i = 0; i < 4; i++) {
      const staffId = `STF-${cfg.deptId}-0${i + 1}`;
      const rawName = cfg.names[i].replace(/([a-z])([A-Z])/g, "$1 $2");
      const slug = rawName.toLowerCase().replace(/[^a-z0-9]+/g, ".").replace(/^\.|\.$/g, "");
      const email = `${slug}.${cfg.deptId.toLowerCase()}@nanded.samadhansetu.in`;
      const mobile = `98${String(22100000 + seq++).slice(0, 8)}`;
      const unit = i < 2 ? cfg.unitA : cfg.unitB;
      const activeCases = i === 0 ? 3 : i === 1 ? 2 : i === 2 ? 1 : 0;
      staffRows.push([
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
        "Verified",
        activeCases,
        i === 0 ? 1 : 0,
        joinedDates[i],
        now,
      ]);
    }
  }

  await db.transaction(async (tx) => {
    await batchInsert(
      tx,
      "department_staff_members",
      [
        "staff_id",
        "department_id",
        "reporting_officer_id",
        "full_name",
        "designation",
        "unit_name",
        "email_demo",
        "mobile_demo",
        "assigned_taluka",
        "status",
        "verification_status",
        "active_cases",
        "is_team_lead",
        "joined_date",
        "created_at",
      ],
      staffRows,
      "ON CONFLICT (staff_id) DO NOTHING"
    );

    const allRosterStaff = await tx.all<{
      staff_id: string;
      department_id: string;
      full_name: string;
      designation: string;
      email_demo: string | null;
      assigned_taluka: string;
    }>(
      `SELECT staff_id, department_id, full_name, designation, email_demo, assigned_taluka
       FROM department_staff_members
       WHERE email_demo IS NOT NULL AND TRIM(email_demo) <> ''
       ORDER BY department_id, staff_id`
    );

    for (const st of allRosterStaff) {
      const email = String(st.email_demo || "").trim();
      if (!email) continue;
      const existingByEmail = await tx.get<{ user_id: string }>(
        "SELECT user_id FROM users WHERE LOWER(email_demo) = LOWER(?) LIMIT 1",
        email
      );
      if (existingByEmail) continue;

      const userId = `USR-${st.staff_id}`;
      const pw = getSeededDemoPassword(userId) ?? `Staff#${st.staff_id.replace(/^STF-/, "")}#2026`;
      const hash = hashPasswordScrypt(pw);

      await tx.run(
        `INSERT INTO users (
           user_id, email_demo, full_name, role, preferred_language, must_change_password,
           password_hash, password_updated_at, is_active, assigned_region, designation, created_at
         ) VALUES (?, ?, ?, 'DEPT_STAFF', 'en', 0, ?, ?, 1, ?, ?, ?)
         ON CONFLICT (user_id) DO NOTHING`,
        userId,
        email,
        st.full_name,
        hash,
        now,
        st.assigned_taluka || "Nanded",
        st.designation || "Field Staff",
        now
      );

      await tx.run(
        `INSERT INTO staff_assignments (assignment_id, user_id, department_id, category_id, is_primary, created_at)
         VALUES (?, ?, ?, NULL, 1, ?)
         ON CONFLICT (assignment_id) DO NOTHING`,
        `ASN-ROSTER-${st.staff_id}`,
        userId,
        st.department_id,
        now
      );
    }
  });
}

async function ensureStaffAssignmentsSeeded(db: DbClient) {
  const alreadyAssigned = await db.get<{ cnt: number }>(
    "SELECT COUNT(*) as cnt FROM grievances WHERE assigned_team LIKE '% (%)'"
  );
  if ((alreadyAssigned?.cnt ?? 0) > 0) return;

  const staffRows = await db.all<{
    staff_id: string;
    department_id: string;
    full_name: string;
    unit_name: string;
    assigned_taluka: string;
  }>(
    `SELECT staff_id, department_id, full_name, unit_name, assigned_taluka
     FROM department_staff_members
     ORDER BY department_id ASC, is_team_lead DESC, staff_id ASC`
  );

  if (staffRows.length === 0) return;

  const byDept = new Map<string, typeof staffRows>();
  for (const s of staffRows) {
    const list = byDept.get(s.department_id) ?? [];
    list.push(s);
    byDept.set(s.department_id, list);
  }

  const grvs = await db.all<{
    grievance_id: string;
    department_id: string;
    broad_location_taluka: string;
    status: string;
  }>(
    `SELECT grievance_id, department_id, broad_location_taluka, status
     FROM grievances
     WHERE is_quarantined = 0 AND (assigned_team IS NULL OR TRIM(assigned_team) = '')
     ORDER BY department_id ASC, submission_date DESC`
  );

  if (grvs.length === 0) return;

  const updates: Array<[string, string]> = [];
  const rr = new Map<string, number>();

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
    updates.push([g.grievance_id, `${chosen.full_name} (${chosen.unit_name})`]);
  }

  if (updates.length === 0) return;

  await db.transaction(async (tx) => {
    const chunkSize = 150;
    for (let start = 0; start < updates.length; start += chunkSize) {
      const chunk = updates.slice(start, start + chunkSize);
      const params: unknown[] = [];
      const valuesSql: string[] = [];
      let p = 1;
      for (const [id, team] of chunk) {
        params.push(id, team);
        valuesSql.push(`($${p++}::text, $${p++}::text)`);
      }
      await tx.query(
        `UPDATE grievances AS g
         SET assigned_team = v.team
         FROM (VALUES ${valuesSql.join(", ")}) AS v(id, team)
         WHERE g.grievance_id = v.id`,
        params
      );
    }
  });
}

async function ensureCitizenDemoCasesLinked(db: DbClient) {
  const existing = await db.get<{ cnt: number }>(
    "SELECT COUNT(*) as cnt FROM grievances WHERE citizen_user_id = 'USR-CITIZEN-01'"
  );
  if ((existing?.cnt ?? 0) > 0) return;

  const sampleIds = ["GRV-00001", "GRV-00007", "GRV-00023", "GRV-00459"];
  await db.run(
    "UPDATE grievances SET citizen_user_id = 'USR-CITIZEN-01' WHERE grievance_id = ANY($1::text[]) AND (citizen_user_id IS NULL OR TRIM(citizen_user_id) = '')",
    sampleIds
  );

  const extraRows = await db.all<{ grievance_id: string }>(
    `SELECT DISTINCT ON (status) grievance_id FROM grievances
     WHERE is_quarantined = 0 AND sensitive = 0 AND (citizen_user_id IS NULL OR TRIM(citizen_user_id) = '')
       AND status IN ('Submitted', 'Resolved')
     ORDER BY status, submission_date DESC
     LIMIT 2`
  );
  if (extraRows.length > 0) {
    await db.run(
      "UPDATE grievances SET citizen_user_id = 'USR-CITIZEN-01' WHERE grievance_id = ANY($1::text[]) AND (citizen_user_id IS NULL OR TRIM(citizen_user_id) = '')",
      extraRows.map((r) => r.grievance_id)
    );
  }
}

async function ensureAllUserCredentialsSeeded(db: DbClient) {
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

  for (const [uid, newEmail] of emailUpgrades) {
    await db.run(
      "UPDATE users SET email_demo = $1 WHERE user_id = $2 AND email_demo LIKE '%@example.invalid'",
      newEmail,
      uid
    );
  }

  const usersWithoutPassword = await db.all<{ user_id: string }>(
    "SELECT user_id FROM users WHERE is_active = 1 AND (password_hash IS NULL OR TRIM(password_hash) = '')"
  );

  if (usersWithoutPassword.length === 0) return;

  const now = new Date().toISOString();
  await db.transaction(async (tx) => {
    const params: unknown[] = [];
    const valuesSql: string[] = [];
    let p = 1;
    for (const u of usersWithoutPassword) {
      const demoPw = getSeededDemoPassword(u.user_id) ?? "gravience@2026";
      params.push(u.user_id, hashPasswordScrypt(demoPw), now);
      valuesSql.push(`($${p++}::text, $${p++}::text, $${p++}::text)`);
    }
    await tx.query(
      `UPDATE users AS u
       SET password_hash = v.pw,
           password_updated_at = COALESCE(u.password_updated_at, v.ts)
       FROM (VALUES ${valuesSql.join(", ")}) AS v(uid, pw, ts)
       WHERE u.user_id = v.uid`,
      params
    );
  });
}

async function seedDemoUsersIfEmpty(db: DbClient) {
  await db.run(
    `UPDATE users
     SET role = 'DEPT_OFFICER',
         is_active = 0,
         full_name = CASE
           WHEN full_name LIKE '%(Legacy%' THEN full_name
           ELSE replace(full_name, '(Demo)', '(Legacy — Migrated to Dept Officer)')
         END
     WHERE role = 'DEPT_OPERATOR'`
  );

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
      full_name: "Aarav Citizen",
      role: "CITIZEN",
      depts: [],
      cats: [],
    },
    {
      user_id: "USR-OFF-D001",
      email_demo: "pwd.officer@nanded.samadhansetu.in",
      full_name: "Meera Joshi — PWD Dept Officer",
      role: "DEPT_OFFICER",
      depts: ["D001"],
      cats: [],
    },
    {
      user_id: "USR-OFF-D002",
      email_demo: "water.officer@nanded.samadhansetu.in",
      full_name: "Anil Patil — Water Dept Officer",
      role: "DEPT_OFFICER",
      depts: ["D002"],
      cats: [],
    },
    {
      user_id: "USR-OFF-D003",
      email_demo: "sanitation.officer@nanded.samadhansetu.in",
      full_name: "Kavita Shinde — Sanitation Dept Officer",
      role: "DEPT_OFFICER",
      depts: ["D003"],
      cats: [],
    },
    {
      user_id: "USR-CAT-INFRA",
      email_demo: "grievance.infra@nanded.samadhansetu.in",
      full_name: "Dr. Rajesh Sawant — Infra & Water Grievance Officer",
      role: "CATEGORY_OFFICER",
      depts: [],
      cats: ["C001", "C002", "C003", "C004", "C005", "C008"],
    },
    {
      user_id: "USR-CAT-SAFETY",
      email_demo: "grievance.safety@nanded.samadhansetu.in",
      full_name: "Priya Nair — Safety & Sensitive Grievance Officer",
      role: "CATEGORY_OFFICER",
      depts: [],
      cats: ["C010", "C017", "C018", "C026", "C030"],
    },
    {
      user_id: "USR-CAT-CIVIC",
      email_demo: "grievance.civic@nanded.samadhansetu.in",
      full_name: "Suresh Chavan — Civic & Welfare Grievance Officer",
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
      full_name: "System Administrator",
      role: "ADMIN",
      depts: [],
      cats: [],
    },
  ];

  const cntRow = await db.get<{ cnt: number }>("SELECT COUNT(*) as cnt FROM users");
  if ((cntRow?.cnt ?? 0) === 0) {
    const userRows: unknown[][] = [];
    const assignRows: unknown[][] = [];
    let aSeq = 1;
    for (const u of demoUsers) {
      userRows.push([u.user_id, u.email_demo, u.full_name, u.role, 1, now]);
      for (const d of u.depts) {
        assignRows.push([`ASN-${String(aSeq++).padStart(4, "0")}`, u.user_id, d, null, 1, now]);
      }
      for (const c of u.cats) {
        assignRows.push([`ASN-${String(aSeq++).padStart(4, "0")}`, u.user_id, null, c, 1, now]);
      }
    }
    await db.transaction(async (tx) => {
      await batchInsert(
        tx,
        "users",
        ["user_id", "email_demo", "full_name", "role", "is_active", "created_at"],
        userRows,
        "ON CONFLICT DO NOTHING"
      );
      await batchInsert(
        tx,
        "staff_assignments",
        ["assignment_id", "user_id", "department_id", "category_id", "is_primary", "created_at"],
        assignRows,
        "ON CONFLICT DO NOTHING"
      );
    });
  }

  // Ensure demo Department Staff (DEPT_STAFF) accounts exist for fieldwork workflow
  const demoFieldStaff = [
    {
      user_id: "USR-STAFF-D001",
      email_demo: "field.pwd@nanded.samadhansetu.in",
      full_name: "Ramesh Kulkarni — PWD Field Staff",
      dept: "D001",
      assign_id: "ASN-STF-0001",
    },
    {
      user_id: "USR-STAFF-D002",
      email_demo: "field.water@nanded.samadhansetu.in",
      full_name: "Sunita Deshmukh — Water Supply Field Staff",
      dept: "D002",
      assign_id: "ASN-STF-0002",
    },
  ];
  const staffNow = new Date().toISOString();
  for (const s of demoFieldStaff) {
    const staffPw = getSeededDemoPassword(s.user_id) ?? "Staff@D001!";
    const staffHash = hashPasswordScrypt(staffPw);
    await db
      .prepare(
        `INSERT INTO users (user_id, email_demo, full_name, role, designation, assigned_region, password_hash, is_active, created_at)
         VALUES (?, ?, ?, 'DEPT_STAFF', 'Field Technician', 'Nanded', ?, 1, ?)
         ON CONFLICT (user_id) DO UPDATE SET password_hash = COALESCE(users.password_hash, EXCLUDED.password_hash)`
      )
      .run(s.user_id, s.email_demo, s.full_name, staffHash, staffNow);
    await db
      .prepare(
        `INSERT INTO staff_assignments (assignment_id, user_id, department_id, category_id, is_primary, created_at)
         VALUES (?, ?, ?, NULL, 1, ?)
         ON CONFLICT (assignment_id) DO NOTHING`
      )
      .run(s.assign_id, s.user_id, s.dept, staffNow);
  }

  const nowDemo = new Date().toISOString();
  await db.run(
    `UPDATE users SET verification_status = 'Verified', mobile_demo = COALESCE(mobile_demo, '9800000001')
     WHERE user_id = 'USR-CITIZEN-01' AND mobile_demo IS NULL`
  );
  await batchInsert(
    db,
    "users",
    [
      "user_id",
      "email_demo",
      "full_name",
      "role",
      "preferred_language",
      "mobile_demo",
      "verification_status",
      "account_status",
      "is_flagged",
      "flag_reason",
      "is_active",
      "created_at",
    ],
    [
      ["USR-CITIZEN-02", "priya.citizen@nanded.samadhansetu.in", "Priya Deshmukh", "CITIZEN", "mr", "9800000002", "Pending Verification", "Active", 0, null, 1, nowDemo],
      ["USR-CITIZEN-03", "rohan.citizen@nanded.samadhansetu.in", "Rohan Kulkarni", "CITIZEN", "hi", "9800000003", "Additional Information Required", "Active", 0, null, 1, nowDemo],
      ["USR-CITIZEN-04", "anita.citizen@nanded.samadhansetu.in", "Anita Patil", "CITIZEN", "en", "9800000004", "Pending Verification", "Active", 1, "Repeated duplicate submissions in 24h (Synthetic demo signal)", 1, nowDemo],
    ],
    "ON CONFLICT DO NOTHING"
  );

  await ensureAllDepartmentOfficers(db);
  await ensureAllDepartmentGrievanceOfficers(db);
  await ensureDepartmentStaffSeeded(db);
  await ensureStaffAssignmentsSeeded(db);
  await ensureCitizenDemoCasesLinked(db);
  await ensureAllUserCredentialsSeeded(db);
}

async function seedAdminDefaults(db: DbClient) {
  const now = new Date().toISOString();

  const slaCnt = await db.get<{ cnt: number }>("SELECT COUNT(*) as cnt FROM sla_escalation_rules");
  if ((slaCnt?.cnt ?? 0) === 0) {
    await batchInsert(
      db,
      "sla_escalation_rules",
      [
        "rule_id",
        "level_order",
        "level_name",
        "trigger_condition",
        "threshold_pct",
        "escalate_to_role",
        "auto_notify",
        "description",
        "is_active",
        "updated_at",
      ],
      [
        ["SLA-L1", 1, "Approaching SLA Deadline", "APPROACHING_SLA", 80, "DEPT_OFFICER", 1, "Alert assigned Department Officer when open complaint age reaches 80% of configured Category Master SLA days.", 1, now],
        ["SLA-L2", 2, "SLA Breached", "SLA_BREACHED", 100, "CATEGORY_OFFICER", 1, "Escalate open non-quarantined complaints past 100% of SLA days to Category Grievance Officer.", 1, now],
        ["SLA-L3", 3, "Critical / Disputed Escalation", "CRITICAL_DISPUTED", 100, "CATEGORY_OFFICER", 1, "Mandatory human review by Category Grievance Officer for disputed, reopened, sensitive, or critical overdue cases.", 1, now],
        ["SLA-L4", 4, "Super Admin Oversight", "ADMIN_OVERSIGHT", 150, "ADMIN", 1, "Surface severely overdue (>150% SLA) or unassigned complaints for Super Admin reassignment and intervention.", 1, now],
      ],
      "ON CONFLICT (rule_id) DO NOTHING"
    );
  }

  const setCnt = await db.get<{ cnt: number }>("SELECT COUNT(*) as cnt FROM system_settings");
  if ((setCnt?.cnt ?? 0) === 0) {
    await batchInsert(
      db,
      "system_settings",
      ["setting_key", "setting_value", "category", "description", "updated_by", "updated_at"],
      [
        ["default_portal_language", "en", "GENERAL", "Default display language for the public & admin portals (en/hi/mr).", "SYSTEM", now],
        ["incident_window_days", "14", "AI_POLICY", "Time window (days) used by INCIDENT_GROUPING_AGENT to group cross-language local complaints.", "SYSTEM", now],
        ["ai_min_confidence_auto", "0.72", "AI_POLICY", "Minimum confidence threshold before routine non-sensitive complaints qualify for auto-routing.", "SYSTEM", now],
        ["sensitive_requires_human_review", "true", "AI_POLICY", "Safety invariant: sensitive or identity-hidden cases always require human officer review.", "SYSTEM", now],
        ["portal_inbox_notifications", "true", "NOTIFICATIONS", "Deliver in-app portal notifications for complaint milestones and admin broadcasts.", "SYSTEM", now],
        ["email_gateway_enabled", "false", "NOTIFICATIONS", "Allow outbound SMTP email delivery when SMTP environment credentials are configured.", "SYSTEM", now],
        ["whatsapp_gateway_enabled", "false", "NOTIFICATIONS", "Allow outbound WhatsApp Business delivery when API credentials are configured.", "SYSTEM", now],
        ["sla_breach_alerts", "true", "NOTIFICATIONS", "Flag SLA warning and breach alerts inside officer and Super Admin dashboards.", "SYSTEM", now],
        ["audit_retention_policy", "APPEND_ONLY_IMMUTABLE", "SECURITY", "Audit logs are append-only; deletion and retroactive modification are disabled.", "SYSTEM", now],
        ["session_timeout_hours", "8", "SECURITY", "Cookie session lifetime (hours) for authenticated staff and Super Admin sessions.", "SYSTEM", now],
      ],
      "ON CONFLICT (setting_key) DO NOTHING"
    );
  }

  const permCnt = await db.get<{ cnt: number }>("SELECT COUNT(*) as cnt FROM role_permissions");
  if ((permCnt?.cnt ?? 0) === 0) {
    const defaults: Array<[string, string, number, number, string, string]> = [
      ["ADMIN", "manage_departments_sla", 1, 1, "Create and edit departments, categories, and SLA escalation rules.", now],
      ["ADMIN", "manage_officers_citizens", 1, 1, "Manage officer accounts, assignments, and citizen account moderation.", now],
      ["ADMIN", "reassign_complaints", 1, 1, "Approve leave requests and reassign grievances across officers/departments.", now],
      ["ADMIN", "view_analytics_reports", 1, 1, "Access executive analytics, detailed performance charts, and report exports.", now],
      ["ADMIN", "audit_and_settings", 1, 1, "Inspect immutable audit logs and manage system settings.", now],
      ["CATEGORY_OFFICER", "resolve_sensitive_cases", 1, 1, "Review and resolve sensitive, identity-hidden, or disputed category complaints.", now],
      ["CATEGORY_OFFICER", "approve_routing", 1, 0, "Approve AI routing or redirect misrouted complaints within category scope.", now],
      ["CATEGORY_OFFICER", "create_work_order", 1, 0, "Issue simulated work orders for scoped complaints.", now],
      ["CATEGORY_OFFICER", "request_citizen_info", 1, 0, "Request additional information from citizens.", now],
      ["CATEGORY_OFFICER", "submit_leave_request", 1, 0, "Submit officer leave requests for Super Admin review.", now],
      ["DEPT_OFFICER", "resolve_routine_cases", 1, 0, "Resolve eligible routine non-sensitive department complaints.", now],
      ["DEPT_OFFICER", "resolve_sensitive_cases", 0, 1, "Safety invariant: Department Officers cannot resolve sensitive/identity-hidden cases.", now],
      ["DEPT_OFFICER", "create_work_order", 1, 0, "Create simulated department work orders.", now],
      ["DEPT_OFFICER", "quarantine_spam", 1, 0, "Flag suspected spam into Quarantine for Review (never auto-delete).", now],
      ["DEPT_OFFICER", "request_citizen_info", 1, 0, "Request missing location/details from citizens.", now],
      ["DEPT_OFFICER", "submit_leave_request", 1, 0, "Submit officer leave requests for Super Admin review.", now],
      ["CITIZEN", "submit_track_complaints", 1, 1, "Submit, confirm, track, reply to info requests, and dispute/reopen own complaints.", now],
    ];
    await batchInsert(
      db,
      "role_permissions",
      ["role", "permission_key", "allowed", "locked", "description", "updated_at"],
      defaults,
      "ON CONFLICT (role, permission_key) DO NOTHING"
    );
  }
}

async function ensureInitialized(db: DbClient): Promise<void> {
  if (globalForDb.__samadhanDbReady) return;
  if (!globalForDb.__samadhanDbInitPromise) {
    globalForDb.__samadhanDbInitPromise = (async () => {
      // Ensure pooled connection starts cleanly in public schema (guards against external pooler search_path drift)
      await db.exec("SET search_path TO public, extensions").catch(() => {});
      // Fast check so warm/already-seeded Supabase Postgres skips full DDL+seed loop
      try {
        const probe = await db.get<{
          has_otp: string | null;
          has_int: string | null;
          has_staff_tasks: string | null;
          has_e3_tasks: string | null;
          has_e3_evidence: string | null;
          has_e3_rules: string | null;
          has_e3_ext_col: boolean;
          has_e7_escalations: string | null;
          has_scope: boolean;
          has_grv_coords: boolean;
          has_email_queue: string | null;
          has_policy_versions: string | null;
          has_sub_idem: string | null;
          has_policy_decisions: string | null;
          has_digital_twin: string | null;
          has_hotspots: string | null;
          has_push_subs: string | null;
          has_gcal_conn: string | null;
          has_gcal_audit: string | null;
          has_staff_gcal_col: boolean;
          has_int_model: boolean;
          has_int_telemetry: boolean;
          has_ev_verif: string | null;
          has_telecom: string | null;
          has_dept: boolean;
          has_staff_80: boolean;
          has_cit: boolean;
        }>(`
          SELECT
            to_regclass('signup_otps')::text as has_otp,
            to_regclass('interviewer_background_jobs')::text as has_int,
            to_regclass('staff_tasks')::text as has_staff_tasks,
            to_regclass('grievance_tasks')::text as has_e3_tasks,
            to_regclass('grievance_task_evidence')::text as has_e3_evidence,
            to_regclass('task_loop_detection_rules')::text as has_e3_rules,
            EXISTS (
              SELECT 1 FROM information_schema.columns
              WHERE table_schema = current_schema() AND table_name = 'grievance_tasks' AND column_name = 'needs_senior_review'
            ) as has_e3_ext_col,
            to_regclass('grievance_escalations')::text as has_e7_escalations,
            EXISTS (
              SELECT 1 FROM information_schema.columns
              WHERE table_schema = current_schema() AND table_name = 'ai_model_versions' AND column_name = 'model_scope'
            ) as has_scope,
            EXISTS (
              SELECT 1 FROM ai_model_versions WHERE version_id = 'INT-V1.0'
            ) as has_int_model,
            EXISTS (
              SELECT 1 FROM information_schema.columns
              WHERE table_schema = current_schema() AND table_name = 'grievances' AND column_name = 'latitude'
            ) as has_grv_coords,
            to_regclass('email_notification_queue')::text as has_email_queue,
            to_regclass('public.evidence_verifications')::text as has_ev_verif,
            to_regclass('public.telecom_logs')::text as has_telecom,
            to_regclass('policy_versions')::text as has_policy_versions,
            to_regclass('submission_idempotency')::text as has_sub_idem,
            to_regclass('policy_decision_records')::text as has_policy_decisions,
            to_regclass('policy_digital_twin_scenarios')::text as has_digital_twin,
            to_regclass('hotspot_records')::text as has_hotspots,
            to_regclass('push_subscriptions')::text as has_push_subs,
            to_regclass('google_calendar_connections')::text as has_gcal_conn,
            to_regclass('google_calendar_audit_logs')::text as has_gcal_audit,
            EXISTS (
              SELECT 1 FROM information_schema.columns
              WHERE table_schema = current_schema() AND table_name = 'staff_tasks' AND column_name = 'google_event_id'
            ) as has_staff_gcal_col,
            EXISTS (
              SELECT 1 FROM information_schema.columns
              WHERE table_schema = current_schema() AND table_name = 'interviewer_sessions' AND column_name = 'owner_token'
            ) as has_int_telemetry,
            EXISTS (SELECT 1 FROM departments LIMIT 1) as has_dept,
            EXISTS (SELECT 1 FROM department_staff_members LIMIT 1 OFFSET 79) as has_staff_80,
            EXISTS (SELECT 1 FROM users WHERE user_id = 'USR-CITIZEN-04' LIMIT 1) as has_cit
        `);
        if (
          probe?.has_otp &&
          probe?.has_int &&
          probe?.has_staff_tasks &&
          probe?.has_e3_tasks &&
          probe?.has_e3_evidence &&
          probe?.has_e3_rules &&
          probe?.has_e3_ext_col &&
          probe?.has_e7_escalations &&
          probe?.has_scope &&
          probe?.has_grv_coords &&
          probe?.has_email_queue &&
          probe?.has_ev_verif &&
          probe?.has_telecom &&
          probe?.has_policy_versions &&
          probe?.has_sub_idem &&
          probe?.has_policy_decisions &&
          probe?.has_digital_twin &&
          probe?.has_hotspots &&
          probe?.has_push_subs &&
          probe?.has_gcal_conn &&
          probe?.has_gcal_audit &&
          probe?.has_staff_gcal_col &&
          probe?.has_int_model &&
          probe?.has_int_telemetry &&
          probe?.has_dept &&
          probe?.has_staff_80 &&
          probe?.has_cit
        ) {
          globalForDb.__samadhanDbReady = true;
          return;
        }
      } catch {
        // Fresh database: run full schema + seeding below
      }

      await createSchema(db);
      await seedIfEmpty(db);
      await seedDemoUsersIfEmpty(db);
      await seedAdminDefaults(db);
      await ensureV1PolicyBaseline(db);
      globalForDb.__samadhanDbReady = true;
    })().catch((err) => {
      globalForDb.__samadhanDbInitPromise = undefined;
      throw err;
    });
  }
  await globalForDb.__samadhanDbInitPromise;
}

export async function getDb(): Promise<DbClient> {
  const pool = getPool();
  const db = createClientWrapper(pool, pool);
  await ensureInitialized(db);
  return db;
}

export async function warmDb(): Promise<void> {
  await getDb();
  const pool = globalForDb.__samadhanPgPool;
  if (pool) {
    const targetMin = Math.min(5, Number(process.env.PG_POOL_MIN || (process.env.NODE_ENV === "production" ? 5 : 2)));
    await Promise.allSettled(
      Array.from({ length: targetMin }, () => pool.query("SELECT 1"))
    );
  }
}

export function getPoolStats(): { totalCount: number; idleCount: number; waitingCount: number } {
  const pool = globalForDb.__samadhanPgPool;
  if (!pool) return { totalCount: 0, idleCount: 0, waitingCount: 0 };
  return {
    totalCount: pool.totalCount,
    idleCount: pool.idleCount,
    waitingCount: pool.waitingCount,
  };
}
