import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import pg from "pg";

const { Pool } = pg;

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
  if (!dbUrl) {
    throw new Error("DATABASE_URL is required for Phase 4 PostgreSQL integration tests.");
  }

  const pool = new Pool({
    connectionString: dbUrl,
    ssl: dbUrl.includes("localhost") || dbUrl.includes("127.0.0.1") ? false : { rejectUnauthorized: false },
  });
  const schemaName = `hf_phase4_test_${Date.now()}`;
  const client = await pool.connect();

  try {
    await client.query(`CREATE SCHEMA ${schemaName}`);
    await client.query("BEGIN");
    await client.query(`SET LOCAL search_path TO ${schemaName}`);
    await client.query(`
      CREATE SEQUENCE IF NOT EXISTS grv_test_seq START WITH 901;
      CREATE TABLE departments (department_id TEXT PRIMARY KEY, department_name TEXT NOT NULL, service_scope TEXT NOT NULL, jurisdiction_type TEXT NOT NULL, jurisdiction_mapping TEXT NOT NULL, contact_email_demo TEXT NOT NULL, contact_channel TEXT NOT NULL, mock_webhook_id TEXT NOT NULL, is_real_contact INTEGER NOT NULL DEFAULT 0, notes TEXT NOT NULL);
      CREATE TABLE categories (category_id TEXT PRIMARY KEY, category TEXT NOT NULL, subcategory TEXT NOT NULL, responsible_department_id TEXT NOT NULL, responsible_department TEXT NOT NULL, default_assignee TEXT NOT NULL, sla_days INTEGER NOT NULL, sensitive INTEGER NOT NULL DEFAULT 0, identity_hiding INTEGER NOT NULL DEFAULT 0, default_priority TEXT NOT NULL, auto_resolution_allowed INTEGER NOT NULL DEFAULT 1, policy_note TEXT NOT NULL);
      CREATE TABLE grievances (grievance_id TEXT PRIMARY KEY, complaint_text TEXT NOT NULL, category_id TEXT NOT NULL, department_id TEXT NOT NULL, submission_date TEXT NOT NULL, status TEXT NOT NULL, sla_days INTEGER NOT NULL, citizen_user_id TEXT, is_quarantined INTEGER NOT NULL DEFAULT 0, updated_at TEXT NOT NULL);
      CREATE TABLE info_requests (request_id TEXT PRIMARY KEY, grievance_id TEXT NOT NULL REFERENCES grievances(grievance_id) ON DELETE CASCADE, requested_by_role TEXT NOT NULL, requested_by_name TEXT NOT NULL, question TEXT NOT NULL, citizen_response TEXT, status TEXT NOT NULL DEFAULT 'OPEN', created_at TEXT NOT NULL, responded_at TEXT);
      CREATE TABLE audit_events (event_id TEXT PRIMARY KEY, grievance_id TEXT NOT NULL, actor_type TEXT NOT NULL, actor_role TEXT NOT NULL, actor_name TEXT NOT NULL, action TEXT NOT NULL, explanation TEXT NOT NULL, evidence_json TEXT NOT NULL DEFAULT '[]', policy_rationale TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL);
      CREATE TABLE email_notification_queue (notification_id TEXT PRIMARY KEY, idempotency_key TEXT UNIQUE NOT NULL, grievance_id TEXT NOT NULL, event_type TEXT NOT NULL, status TEXT NOT NULL, triggered_at TEXT NOT NULL);
    `);
    await client.query(fs.readFileSync("supabase/migrations/20261230_e1_e5_policy_offline.sql", "utf8"));
    await client.query("COMMIT");

    async function submitIdempotent(c, citizenUserId, clientSubmissionId, forceFail = false) {
      await c.query("BEGIN");
      try {
        await c.query(`SET LOCAL search_path TO ${schemaName}`);
        await c.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`${citizenUserId}:${clientSubmissionId}`]);
        const existing = await c.query(
          "SELECT response_json FROM submission_idempotency WHERE citizen_user_id = $1 AND client_submission_id = $2 LIMIT 1",
          [citizenUserId, clientSubmissionId]
        );
        if (existing.rows.length > 0) {
          await c.query("COMMIT");
          return { ...JSON.parse(existing.rows[0].response_json), deduplicated: true };
        }
        const seqRes = await c.query("SELECT nextval('grv_test_seq')::bigint AS n");
        const grievanceId = `GRV-${String(seqRes.rows[0].n).padStart(5, "0")}`;
        const nowIso = new Date().toISOString();
        await c.query(
          "INSERT INTO grievances (grievance_id, complaint_text, category_id, department_id, submission_date, status, sla_days, citizen_user_id, updated_at) VALUES ($1, 'Pothole', 'C001', 'D001', '2026-12-30', 'Submitted', 5, $2, $3)",
          [grievanceId, citizenUserId, nowIso]
        );
        if (forceFail) {
          throw new Error("SIMULATED_TX_FAILURE");
        }
        const payload = { grievanceId, status: "Submitted", deduplicated: false };
        await c.query(
          "INSERT INTO submission_idempotency (citizen_user_id, client_submission_id, grievance_id, response_json, created_at) VALUES ($1, $2, $3, $4, $5)",
          [citizenUserId, clientSubmissionId, grievanceId, JSON.stringify(payload), nowIso]
        );
        await c.query("COMMIT");
        return payload;
      } catch (err) {
        await c.query("ROLLBACK");
        throw err;
      }
    }

    // 1. First submission + repeated submission (same citizen + same clientSubmissionId)
    const r1 = await submitIdempotent(client, "CIT-1", "SUB-AAA");
    const r2 = await submitIdempotent(client, "CIT-1", "SUB-AAA");
    assert.equal(r1.deduplicated, false);
    assert.equal(r2.deduplicated, true);
    assert.equal(r2.grievanceId, r1.grievanceId);
    console.log(`[PASS] E5 Idempotency: repeated submission returned original ${r1.grievanceId}`);

    // 2. Different citizen + same clientSubmissionId -> independent grievance
    const r3 = await submitIdempotent(client, "CIT-2", "SUB-AAA");
    assert.equal(r3.deduplicated, false);
    assert.notEqual(r3.grievanceId, r1.grievanceId);
    console.log(`[PASS] E5 Idempotency: different citizen with same clientSubmissionId created independent ${r3.grievanceId}`);

    // 3. Concurrent duplicate submissions (5 parallel connections)
    const conns = await Promise.all(Array.from({ length: 5 }, () => pool.connect()));
    let concRes;
    try {
      concRes = await Promise.all(
        conns.map(async (cc) => {
          try {
            return await submitIdempotent(cc, "CIT-3", "SUB-CONC");
          } finally {
            cc.release();
          }
        })
      );
    } catch (e) {
      conns.forEach((cc) => { try { cc.release(); } catch {} });
      throw e;
    }
    const uniqueIds = new Set(concRes.map((x) => x.grievanceId));
    assert.equal(uniqueIds.size, 1);
    assert.equal(concRes.filter((x) => !x.deduplicated).length, 1);
    assert.equal(concRes.filter((x) => x.deduplicated).length, 4);
    console.log(`[PASS] E5 Concurrent duplicate submissions: 5 requests -> 1 grievance (${[...uniqueIds][0]})`);

    // 4. Transaction failure + retry
    await assert.rejects(() => submitIdempotent(client, "CIT-4", "SUB-FAIL", true), /SIMULATED_TX_FAILURE/);
    const afterFail = await submitIdempotent(client, "CIT-4", "SUB-FAIL", false);
    assert.equal(afterFail.deduplicated, false);
    console.log(`[PASS] E5 Transaction failure rolled back cleanly; retry created ${afterFail.grievanceId}`);

    // 5. Silent citizen reminders, duplicate prevention, attention escalation, and delivery failure
    const baseCreated = "2026-12-27T00:00:00.000Z";
    const baseDeadline = "2026-12-28T00:00:00.000Z";
    await client.query(
      `UPDATE ${schemaName}.grievances SET status = 'Needs Info' WHERE grievance_id IN ($1, $2)`,
      [r1.grievanceId, r3.grievanceId]
    );
    await client.query(
      `INSERT INTO ${schemaName}.info_requests (
        request_id, grievance_id, requested_by_role, requested_by_name, question, status,
        created_at, response_deadline_at, citizen_response_state, requires_officer_attention, delivery_status
      ) VALUES
        ('REQ-SILENT-1', $1, 'DEPT_OFFICER', 'Officer A', 'Please share landmark', 'OPEN', $3, $4, 'AWAITING_RESPONSE', 0, 'SENT'),
        ('REQ-FAIL-2', $2, 'DEPT_OFFICER', 'Officer B', 'Please confirm ward', 'OPEN', $3, $4, 'AWAITING_RESPONSE', 0, 'SENT')`,
      [r1.grievanceId, r3.grievanceId, baseCreated, baseDeadline]
    );
    await client.query(
      `INSERT INTO ${schemaName}.email_notification_queue (
        notification_id, idempotency_key, grievance_id, event_type, status, triggered_at
      ) VALUES ('NOTIF-FAIL', 'K-FAIL', $1, 'INFO_REQUESTED', 'FAILED', $2)`,
      [r3.grievanceId, baseCreated]
    );

    async function runReminderStep(nowIso) {
      await client.query("BEGIN");
      await client.query(`SET LOCAL search_path TO ${schemaName}`);
      const rows = await client.query(`
        SELECT ir.*, g.status AS grievance_status
        FROM info_requests ir JOIN grievances g ON g.grievance_id = ir.grievance_id
        WHERE ir.status = 'OPEN' AND g.status NOT IN ('Resolved', 'Closed', 'Quarantined')
      `);
      const nowMs = Date.parse(nowIso);
      for (const row of rows.rows) {
        const failed = await client.query(
          `SELECT status FROM email_notification_queue WHERE grievance_id = $1 ORDER BY triggered_at DESC LIMIT 1`,
          [row.grievance_id]
        );
        if (failed.rows[0]?.status === "FAILED" && row.delivery_status !== "FAILED") {
          await client.query(
            `UPDATE info_requests SET delivery_status='FAILED', citizen_response_state='NOTIFICATION_FAILED', requires_officer_attention=1 WHERE request_id=$1`,
            [row.request_id]
          );
          continue;
        }
        if (row.delivery_status === "FAILED") continue;
        const elapsedHrs = (nowMs - Date.parse(row.created_at)) / 3600_000;
        if (nowMs >= Date.parse(row.response_deadline_at) && row.reminder_count === 0) {
          await client.query(
            `UPDATE info_requests SET reminder_count=1, last_reminded_at=$1, citizen_response_state='REMINDER_SENT' WHERE request_id=$2 AND reminder_count=0`,
            [nowIso, row.request_id]
          );
        } else if (elapsedHrs >= 48 && row.followup_count === 0) {
          await client.query(
            `UPDATE info_requests SET followup_count=1, last_followup_at=$1, citizen_response_state='FOLLOWUP_SENT' WHERE request_id=$2 AND followup_count=0`,
            [nowIso, row.request_id]
          );
        } else if (elapsedHrs >= 72 && row.requires_officer_attention === 0) {
          await client.query(
            `UPDATE info_requests SET requires_officer_attention=1, citizen_response_state='ATTENTION_REQUIRED' WHERE request_id=$1`,
            [row.request_id]
          );
        }
      }
      await client.query("COMMIT");
    }

    await runReminderStep("2026-12-28T01:00:00.000Z"); // 25h -> reminder 1
    await runReminderStep("2026-12-28T02:00:00.000Z"); // 26h -> no duplicate reminder
    let s1 = await client.query(`SELECT reminder_count, followup_count, citizen_response_state, requires_officer_attention FROM ${schemaName}.info_requests WHERE request_id='REQ-SILENT-1'`);
    let s2 = await client.query(`SELECT delivery_status, citizen_response_state, requires_officer_attention FROM ${schemaName}.info_requests WHERE request_id='REQ-FAIL-2'`);
    assert.equal(s1.rows[0].reminder_count, 1);
    assert.equal(s1.rows[0].citizen_response_state, "REMINDER_SENT");
    assert.equal(s2.rows[0].delivery_status, "FAILED");
    assert.equal(s2.rows[0].citizen_response_state, "NOTIFICATION_FAILED");
    assert.equal(s2.rows[0].requires_officer_attention, 1);

    await runReminderStep("2026-12-29T01:00:00.000Z"); // 49h -> followup 1
    s1 = await client.query(`SELECT followup_count, citizen_response_state FROM ${schemaName}.info_requests WHERE request_id='REQ-SILENT-1'`);
    assert.equal(s1.rows[0].followup_count, 1);
    assert.equal(s1.rows[0].citizen_response_state, "FOLLOWUP_SENT");

    await runReminderStep("2026-12-30T01:00:00.000Z"); // 73h -> officer attention
    s1 = await client.query(`SELECT citizen_response_state, requires_officer_attention FROM ${schemaName}.info_requests WHERE request_id='REQ-SILENT-1'`);
    const g1 = await client.query(`SELECT status FROM ${schemaName}.grievances WHERE grievance_id=$1`, [r1.grievanceId]);
    assert.equal(s1.rows[0].citizen_response_state, "ATTENTION_REQUIRED");
    assert.equal(s1.rows[0].requires_officer_attention, 1);
    assert.equal(g1.rows[0].status, "Needs Info"); // Silence NEVER resolves or closes!
    console.log("[PASS] E5 Silent citizen reminders, duplicate prevention, delivery failure flagging, and open-case preservation");
  } finally {
    await client.query(`DROP SCHEMA IF EXISTS ${schemaName} CASCADE`).catch(() => {});
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error("PHASE4_TEST_FAILED:", err);
  process.exit(1);
});
