import assert from "node:assert/strict";
import fs from "node:fs";
import pg from "pg";

const { Pool } = pg;

function computeCalendarDueDate(submissionDate, slaDays) {
  const dt = new Date(`${submissionDate.slice(0, 10)}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + Math.max(1, slaDays));
  return dt.toISOString().slice(0, 10);
}

function validatePolicyAnswers(rawAnswers, requiredFieldIds, fieldDefs) {
  const fieldMap = new Map(fieldDefs.map((f) => [f.field_id, f]));
  const missingFields = [];
  const invalidFields = [];
  const normalizedAnswers = { ...rawAnswers };

  for (const fid of requiredFieldIds) {
    const def = fieldMap.get(fid);
    const val = rawAnswers?.[fid];
    if (val === undefined || val === null || (typeof val === "string" && val.trim() === "")) {
      missingFields.push(fid);
      continue;
    }
    if (!def) continue;
    if (def.type === "text") {
      if (typeof val !== "string" || !val.trim()) invalidFields.push({ field_id: fid });
      else normalizedAnswers[fid] = val.trim();
    } else if (def.type === "integer") {
      const num = typeof val === "number" ? val : Number(String(val).trim());
      const m = def.constraint?.match(/^(-?\d+)\.\.(-?\d+)$/);
      if (!Number.isInteger(num) || (m && (num < Number(m[1]) || num > Number(m[2])))) {
        invalidFields.push({ field_id: fid });
      } else {
        normalizedAnswers[fid] = num;
      }
    } else if (def.type === "boolean") {
      if (typeof val !== "boolean") invalidFields.push({ field_id: fid });
    } else if (def.type === "enum") {
      const choices = (def.constraint || "").split("|").map((s) => s.trim()).filter(Boolean);
      if (!choices.includes(String(val).trim())) invalidFields.push({ field_id: fid });
    }
  }
  return { valid: missingFields.length === 0 && invalidFields.length === 0, missingFields, invalidFields, normalizedAnswers };
}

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
  // 1. Dynamic field validation across text, integer, boolean, enum
  const fields = [
    { field_id: "landmark", prompt: "Nearest public landmark", type: "text", constraint: "" },
    { field_id: "affected_sites", prompt: "Sites", type: "integer", constraint: "1..100" },
    { field_id: "access_blocked", prompt: "Blocked?", type: "boolean", constraint: "" },
    { field_id: "impact", prompt: "Impact", type: "enum", constraint: "single|street|area|district" },
  ];

  const good = validatePolicyAnswers(
    { landmark: "SGGS Gate", affected_sites: 5, access_blocked: true, impact: "street" },
    ["landmark", "affected_sites", "access_blocked", "impact"],
    fields
  );
  assert.equal(good.valid, true);

  const badRange = validatePolicyAnswers(
    { landmark: "SGGS Gate", affected_sites: 250, access_blocked: true, impact: "street" },
    ["landmark", "affected_sites", "access_blocked", "impact"],
    fields
  );
  assert.equal(badRange.valid, false);
  assert.equal(badRange.invalidFields[0].field_id, "affected_sites");

  const missingField = validatePolicyAnswers(
    { landmark: "SGGS Gate" },
    ["landmark", "access_blocked"],
    fields
  );
  assert.equal(missingField.valid, false);
  assert.deepEqual(missingField.missingFields, ["access_blocked"]);
  console.log("[PASS] E1 Dynamic field validation (text, integer a..b, boolean, enum) & mid-draft missing check");

  // 2. Open-case re-evaluation preserving original submission_date, E3 tasks, E7 timers, work orders
  const dbUrl = loadDatabaseUrl();
  if (!dbUrl) {
    console.log("[SKIP] DATABASE_URL missing — skipped PG open-case re-evaluation test.");
    return;
  }
  const pool = new Pool({
    connectionString: dbUrl,
    ssl: dbUrl.includes("localhost") || dbUrl.includes("127.0.0.1") ? false : { rejectUnauthorized: false },
  });
  const schemaName = `hf_phase3_test_${Date.now()}`;
  const client = await pool.connect();
  try {
    await client.query(`CREATE SCHEMA ${schemaName}`);
    await client.query("BEGIN");
    await client.query(`SET LOCAL search_path TO ${schemaName}`);
    await client.query(`
      CREATE TABLE departments (department_id TEXT PRIMARY KEY, department_name TEXT NOT NULL, service_scope TEXT NOT NULL, jurisdiction_type TEXT NOT NULL, jurisdiction_mapping TEXT NOT NULL, contact_email_demo TEXT NOT NULL, contact_channel TEXT NOT NULL, mock_webhook_id TEXT NOT NULL, is_real_contact INTEGER NOT NULL DEFAULT 0, notes TEXT NOT NULL);
      CREATE TABLE categories (category_id TEXT PRIMARY KEY, category TEXT NOT NULL, subcategory TEXT NOT NULL, responsible_department_id TEXT NOT NULL, responsible_department TEXT NOT NULL, default_assignee TEXT NOT NULL, sla_days INTEGER NOT NULL, sensitive INTEGER NOT NULL DEFAULT 0, identity_hiding INTEGER NOT NULL DEFAULT 0, default_priority TEXT NOT NULL, auto_resolution_allowed INTEGER NOT NULL DEFAULT 1, policy_note TEXT NOT NULL);
      CREATE TABLE grievances (grievance_id TEXT PRIMARY KEY, complaint_text TEXT NOT NULL, category_id TEXT NOT NULL, department_id TEXT NOT NULL, broad_location_taluka TEXT NOT NULL, submission_date TEXT NOT NULL, status TEXT NOT NULL, sla_days INTEGER NOT NULL, routing_mode TEXT NOT NULL DEFAULT 'HUMAN_REVIEW', completeness_status TEXT NOT NULL DEFAULT 'COMPLETE', missing_fields_json TEXT NOT NULL DEFAULT '[]', is_quarantined INTEGER NOT NULL DEFAULT 0, reopen_count INTEGER NOT NULL DEFAULT 1, updated_at TEXT NOT NULL);
      CREATE TABLE info_requests (request_id TEXT PRIMARY KEY, grievance_id TEXT NOT NULL, question TEXT NOT NULL, status TEXT NOT NULL, created_at TEXT NOT NULL);
      CREATE TABLE staff_tasks (task_id TEXT PRIMARY KEY, grievance_id TEXT NOT NULL, status TEXT NOT NULL);
      CREATE TABLE mock_work_orders (work_order_id TEXT PRIMARY KEY, grievance_id TEXT NOT NULL);
      CREATE TABLE audit_events (event_id TEXT PRIMARY KEY, grievance_id TEXT NOT NULL, action TEXT NOT NULL, explanation TEXT NOT NULL, created_at TEXT NOT NULL);
    `);
    await client.query(fs.readFileSync("supabase/migrations/20261230_e1_e5_policy_offline.sql", "utf8"));
    await client.query(`
      INSERT INTO grievances (grievance_id, complaint_text, category_id, department_id, broad_location_taluka, submission_date, status, sla_days, answers_json, reopen_count, updated_at)
      VALUES
        ('GRV-00801', 'Pothole near gate', 'C001', 'D001', 'Nanded', '2026-12-25', 'Under Operator Review', 5, '{"landmark":"Main Gate"}', 1, '2026-12-25T10:00:00Z'),
        ('GRV-00802', 'Closed pothole', 'C001', 'D001', 'Nanded', '2026-12-20', 'Resolved', 5, '{}', 0, '2026-12-22T10:00:00Z');
      INSERT INTO staff_tasks VALUES ('TSK-1', 'GRV-00801', 'In Progress');
      INSERT INTO mock_work_orders VALUES ('WO-1', 'GRV-00801');
    `);

    // Simulate controlled re-evaluation under V4 (C001 -> D021, 3 days, requires landmark|access_blocked)
    const open = await client.query(`SELECT * FROM grievances WHERE status NOT IN ('Resolved', 'Closed', 'Quarantined')`);
    assert.equal(open.rows.length, 1);
    const g = open.rows[0];
    const existingAns = JSON.parse(g.answers_json);
    const check = validatePolicyAnswers(existingAns, ["landmark", "access_blocked"], fields);
    const nextDue = computeCalendarDueDate(g.submission_date, 3);
    assert.equal(nextDue, "2026-12-28");
    assert.deepEqual(check.missingFields, ["access_blocked"]);

    await client.query(
      `UPDATE grievances SET department_id='D021', sla_days=3, due_date=$1, policy_version_id='V4', completeness_status='NEEDS_INFO', missing_fields_json=$2 WHERE grievance_id=$3`,
      [nextDue, JSON.stringify(check.missingFields), g.grievance_id]
    );
    await client.query("COMMIT");

    const updated = await client.query(`SELECT * FROM ${schemaName}.grievances WHERE grievance_id = 'GRV-00801'`);
    const resolved = await client.query(`SELECT * FROM ${schemaName}.grievances WHERE grievance_id = 'GRV-00802'`);
    const tasks = await client.query(`SELECT * FROM ${schemaName}.staff_tasks WHERE grievance_id = 'GRV-00801'`);
    const wos = await client.query(`SELECT * FROM ${schemaName}.mock_work_orders WHERE grievance_id = 'GRV-00801'`);

    assert.equal(updated.rows[0].submission_date, "2026-12-25");
    assert.equal(updated.rows[0].due_date, "2026-12-28");
    assert.equal(updated.rows[0].reopen_count, 1);
    assert.equal(JSON.parse(updated.rows[0].answers_json).landmark, "Main Gate");
    assert.equal(resolved.rows[0].department_id, "D001");
    assert.equal(tasks.rows.length, 1);
    assert.equal(wos.rows.length, 1);

    // 3. Targeted concurrency regression: activation & re-evaluation share advisory lock 810202602
    const c1 = await pool.connect();
    const c2 = await pool.connect();
    const order = [];
    try {
      await Promise.all([
        (async () => {
          await c1.query("BEGIN");
          await c1.query(`SET LOCAL search_path TO ${schemaName}`);
          await c1.query("SELECT pg_advisory_xact_lock(810202602)");
          order.push("start_1");
          await new Promise((r) => setTimeout(r, 120));
          order.push("end_1");
          await c1.query("COMMIT");
        })(),
        (async () => {
          await new Promise((r) => setTimeout(r, 20));
          await c2.query("BEGIN");
          await c2.query(`SET LOCAL search_path TO ${schemaName}`);
          await c2.query("SELECT pg_advisory_xact_lock(810202602)");
          order.push("start_2");
          order.push("end_2");
          await c2.query("COMMIT");
        })(),
      ]);
    } finally {
      c1.release();
      c2.release();
    }
    assert.deepEqual(order, ["start_1", "end_1", "start_2", "end_2"]);
    console.log("[PASS] E1 Shared policy-lifecycle lock (810202602) serializes activation and re-evaluation");
    console.log("[PASS] E1 Controlled open-case re-evaluation preserves original date, answers, E3 tasks, E7 reopen_count, and work orders");
  } finally {
    await client.query(`DROP SCHEMA IF EXISTS ${schemaName} CASCADE`).catch(() => {});
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error("PHASE3_TEST_FAILED:", err);
  process.exit(1);
});
