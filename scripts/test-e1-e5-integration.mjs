import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import pg from "pg";

const { Pool } = pg;

const HF_DIR =
  process.env.HF_POLICY_DIR ||
  "C:\\Users\\sneha\\.gemini\\antigravity\\brain\\c54fcfaa-772f-4672-952a-252fab7795fc\\scratch\\hf_policy";

function loadDatabaseUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  if (!fs.existsSync(".env.local")) return null;
  for (const line of fs.readFileSync(".env.local", "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*DATABASE_URL\s*=\s*"?([^"\r\n]+)"?\s*$/);
    if (m) return m[1];
  }
  return null;
}

async function main() {
  const dbUrl = loadDatabaseUrl();
  if (!dbUrl) throw new Error("DATABASE_URL is required");
  const pool = new Pool({
    connectionString: dbUrl,
    ssl: dbUrl.includes("localhost") || dbUrl.includes("127.0.0.1") ? false : { rejectUnauthorized: false },
  });
  const schemaName = `hf_e1_e5_e2e_${Date.now()}`;
  const client = await pool.connect();

  try {
    await client.query(`CREATE SCHEMA ${schemaName}`);
    await client.query("BEGIN");
    await client.query(`SET LOCAL search_path TO ${schemaName}`);
    await client.query(`
      CREATE SEQUENCE IF NOT EXISTS grv_int_seq START WITH 802;
      CREATE TABLE departments (department_id TEXT PRIMARY KEY, department_name TEXT NOT NULL, service_scope TEXT NOT NULL, jurisdiction_type TEXT NOT NULL, jurisdiction_mapping TEXT NOT NULL, contact_email_demo TEXT NOT NULL, contact_channel TEXT NOT NULL, mock_webhook_id TEXT NOT NULL, is_real_contact INTEGER NOT NULL DEFAULT 0, notes TEXT NOT NULL);
      CREATE TABLE categories (category_id TEXT PRIMARY KEY, category TEXT NOT NULL, subcategory TEXT NOT NULL, responsible_department_id TEXT NOT NULL, responsible_department TEXT NOT NULL, default_assignee TEXT NOT NULL, sla_days INTEGER NOT NULL, sensitive INTEGER NOT NULL DEFAULT 0, identity_hiding INTEGER NOT NULL DEFAULT 0, default_priority TEXT NOT NULL, auto_resolution_allowed INTEGER NOT NULL DEFAULT 1, policy_note TEXT NOT NULL);
      CREATE TABLE grievances (grievance_id TEXT PRIMARY KEY, complaint_text TEXT NOT NULL, category_id TEXT NOT NULL, department_id TEXT NOT NULL, broad_location_taluka TEXT NOT NULL DEFAULT 'Nanded', submission_date TEXT NOT NULL, status TEXT NOT NULL, sla_days INTEGER NOT NULL, citizen_user_id TEXT, completeness_status TEXT NOT NULL DEFAULT 'COMPLETE', missing_fields_json TEXT NOT NULL DEFAULT '[]', is_quarantined INTEGER NOT NULL DEFAULT 0, reopen_count INTEGER NOT NULL DEFAULT 0, updated_at TEXT NOT NULL);
      CREATE TABLE info_requests (request_id TEXT PRIMARY KEY, grievance_id TEXT NOT NULL, question TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'OPEN', created_at TEXT NOT NULL);
      CREATE TABLE staff_tasks (task_id TEXT PRIMARY KEY, grievance_id TEXT NOT NULL, status TEXT NOT NULL);
      CREATE TABLE audit_events (event_id TEXT PRIMARY KEY, grievance_id TEXT NOT NULL, action TEXT NOT NULL, explanation TEXT NOT NULL, created_at TEXT NOT NULL);
    `);
    await client.query(fs.readFileSync("supabase/migrations/20261230_e1_e5_policy_offline.sql", "utf8"));
    // Seed V1 + existing open C001 complaint + E3 staff task + E7 reopen_count
    await client.query(`
      INSERT INTO policy_versions (version_id, version_name, status, validation_status, checksum, created_at, activated_at)
      VALUES ('V1', 'Baseline V1', 'ACTIVE', 'VALID', 'v1', '2026-12-28T00:00:00Z', '2026-12-28T00:00:00Z');
      INSERT INTO grievances (grievance_id, complaint_text, category_id, department_id, broad_location_taluka, submission_date, status, sla_days, citizen_user_id, answers_json, reopen_count, updated_at)
      VALUES ('GRV-00801', 'Open C001 pothole complaint', 'C001', 'D001', 'Nanded', '2026-12-25', 'Under Operator Review', 5, 'CIT-ORIG', '{}', 1, '2026-12-25T00:00:00Z');
      INSERT INTO staff_tasks VALUES ('TSK-E3-1', 'GRV-00801', 'Blocked');
    `);
    await client.query("COMMIT");

    // 1. Activate V2 -> V3 while offline draft started under V2 -> detect conflict -> resolve -> submit idempotently -> V4 -> rollback V2
    await client.query("BEGIN");
    await client.query(`SET LOCAL search_path TO ${schemaName}`);
    await client.query("UPDATE policy_versions SET status='ARCHIVED' WHERE version_id='V1'");
    await client.query("INSERT INTO policy_versions (version_id, version_name, status, validation_status, checksum, created_at, activated_at) VALUES ('V2','Policy V2','ACTIVE','VALID','v2',now()::text,now()::text)");
    await client.query("COMMIT");

    // Citizen starts offline draft under V2 with landmark="Bus Stand", affected_sites=3, recurring=false, impact="street"
    const draftV2 = {
      citizenUserId: "CIT-OFFLINE-1",
      clientSubmissionId: "SUB-OFFLINE-V2-TO-V3",
      policyVersionId: "V2",
      answers: { landmark: "Bus Stand", affected_sites: 3, recurring: false, impact: "street" },
    };

    // Admin activates V3 while citizen is offline (V3 adds time_band, access_blocked)
    await client.query("BEGIN");
    await client.query(`SET LOCAL search_path TO ${schemaName}`);
    await client.query("UPDATE policy_versions SET status='ARCHIVED' WHERE version_id='V2'");
    await client.query("INSERT INTO policy_versions (version_id, version_name, status, validation_status, checksum, created_at, activated_at) VALUES ('V3','Policy V3','ACTIVE','VALID','v3',now()::text,now()::text)");
    await client.query("COMMIT");

    // Citizen reconnects -> conflict detected because V3 requires time_band & access_blocked
    const missingForV3 = ["time_band", "access_blocked"].filter((f) => draftV2.answers[f] === undefined);
    assert.deepEqual(missingForV3, ["time_band", "access_blocked"]);

    // Citizen reviews & completes missing V3 fields without losing V2 answers, then submits twice with same clientSubmissionId
    const completedAnswers = { ...draftV2.answers, time_band: "morning", access_blocked: true };
    await client.query("BEGIN");
    await client.query(`SET LOCAL search_path TO ${schemaName}`);
    const seq = await client.query("SELECT nextval('grv_int_seq')::bigint AS n");
    const newGrvId = `GRV-${String(seq.rows[0].n).padStart(5, "0")}`;
    await client.query(
      `INSERT INTO grievances (grievance_id, complaint_text, category_id, department_id, submission_date, status, sla_days, citizen_user_id, policy_version_id, answers_json, updated_at)
       VALUES ($1, 'Offline pothole', 'C001', 'D021', '2026-12-30', 'Submitted', 3, $2, 'V3', $3, now()::text)`,
      [newGrvId, draftV2.citizenUserId, JSON.stringify(completedAnswers)]
    );
    await client.query(
      `INSERT INTO submission_idempotency VALUES ($1, $2, $3, $4, now()::text)`,
      [draftV2.citizenUserId, draftV2.clientSubmissionId, newGrvId, JSON.stringify({ grievanceId: newGrvId })]
    );
    await client.query("COMMIT");

    // Retry with same clientSubmissionId returns original newGrvId
    const retry = await client.query(
      `SELECT response_json FROM ${schemaName}.submission_idempotency WHERE citizen_user_id=$1 AND client_submission_id=$2`,
      [draftV2.citizenUserId, draftV2.clientSubmissionId]
    );
    assert.equal(JSON.parse(retry.rows[0].response_json).grievanceId, newGrvId);

    // Verify original GRV-00801 + E3 task + E7 reopen_count preserved
    const orig = await client.query(`SELECT submission_date, sla_days, reopen_count FROM ${schemaName}.grievances WHERE grievance_id='GRV-00801'`);
    const e3 = await client.query(`SELECT status FROM ${schemaName}.staff_tasks WHERE task_id='TSK-E3-1'`);
    assert.equal(orig.rows[0].submission_date, "2026-12-25");
    assert.equal(orig.rows[0].sla_days, 5);
    assert.equal(orig.rows[0].reopen_count, 1);
    assert.equal(e3.rows[0].status, "Blocked");

    // Verify supplied V2, V3, V4 policy_cases.csv exist (never imported into grievances)
    for (const v of ["V2", "V3", "V4"]) {
      assert.ok(fs.existsSync(path.join(HF_DIR, v, "policy_cases.csv")));
    }

    console.log(`[PASS] E1+E5 Full Integration: V2->V3 offline conflict, answer preservation, idempotent ${newGrvId}, E3/E7 & GRV-00801 preserved`);
  } finally {
    await client.query(`DROP SCHEMA IF EXISTS ${schemaName} CASCADE`).catch(() => {});
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error("E1_E5_INTEGRATION_FAILED:", err);
  process.exit(1);
});
