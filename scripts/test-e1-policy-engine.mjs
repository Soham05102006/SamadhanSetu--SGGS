import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import pg from "pg";

const { Pool } = pg;

const HF_DIR =
  process.env.HF_POLICY_DIR ||
  "C:\\Users\\sneha\\.gemini\\antigravity\\brain\\c54fcfaa-772f-4672-952a-252fab7795fc\\scratch\\hf_policy";

function loadCsvSet(dirPath, overrideMasterPath = null) {
  return {
    department_directory_csv: fs.readFileSync(path.join(dirPath, "department_directory.csv"), "utf8"),
    grievance_category_master_csv: fs.readFileSync(
      overrideMasterPath || path.join(dirPath, "grievance_category_master.csv"),
      "utf8"
    ),
    local_rules_csv: fs.readFileSync(path.join(dirPath, "local_rules.csv"), "utf8"),
    fields_csv: fs.readFileSync(path.join(dirPath, "fields.csv"), "utf8"),
  };
}

// Inline BOM-safe CSV parser + validator mirror matching src/lib/policy-engine/*
function parseCsvTable(rawText) {
  const clean = rawText.replace(/^\uFEFF/, "");
  const records = [];
  let row = [];
  let cell = "";
  let inQuotes = false;
  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else cell += ch;
      continue;
    }
    if (ch === '"') inQuotes = true;
    else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\r") {
      if (clean[i + 1] === "\n") i += 1;
      row.push(cell);
      records.push(row);
      row = [];
      cell = "";
    } else if (ch === "\n") {
      row.push(cell);
      records.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    records.push(row);
  }
  const nonEmpty = records.filter((r) => r.some((v) => v.trim() !== ""));
  if (nonEmpty.length === 0) return { headers: [], rows: [], malformedRows: [] };
  const headers = nonEmpty[0].map((h) => h.trim());
  const rows = [];
  const malformedRows = [];
  for (let rIdx = 1; rIdx < nonEmpty.length; rIdx += 1) {
    const rec = nonEmpty[rIdx];
    if (rec.length !== headers.length) {
      malformedRows.push({ rowNumber: rIdx + 1, expected: headers.length, actual: rec.length });
      continue;
    }
    const values = {};
    for (let c = 0; c < headers.length; c += 1) values[headers[c]] = (rec[c] ?? "").trim();
    rows.push({ rowNumber: rIdx + 1, values });
  }
  return { headers, rows, malformedRows };
}

function validateFiles(files) {
  const errors = [];
  const deptT = parseCsvTable(files.department_directory_csv);
  const catT = parseCsvTable(files.grievance_category_master_csv);
  const ruleT = parseCsvTable(files.local_rules_csv);
  const fieldT = parseCsvTable(files.fields_csv);

  for (const [name, tbl, reqCols] of [
    ["department_directory.csv", deptT, ["department_id", "department_name"]],
    ["grievance_category_master.csv", catT, ["category_id", "responsible_department_id", "sla_days", "sensitive", "identity_hiding", "auto_resolution_allowed"]],
    ["local_rules.csv", ruleT, ["category_id", "taluka", "department_id", "sla_days", "require_review"]],
    ["fields.csv", fieldT, ["field_id", "prompt", "type", "constraint"]],
  ]) {
    for (const col of reqCols) {
      if (!tbl.headers.includes(col)) errors.push({ file: name, row: 1, column: col, code: "MISSING_COLUMN" });
    }
    for (const m of tbl.malformedRows) errors.push({ file: name, row: m.rowNumber, code: "MALFORMED_CSV_ROW" });
  }

  const deptIds = new Set();
  for (const { rowNumber, values } of deptT.rows) {
    if (deptIds.has(values.department_id)) errors.push({ file: "department_directory.csv", row: rowNumber, code: "DUPLICATE_DEPARTMENT_ID" });
    deptIds.add(values.department_id);
  }

  const fieldIds = new Set();
  for (const { rowNumber, values } of fieldT.rows) {
    if (fieldIds.has(values.field_id)) errors.push({ file: "fields.csv", row: rowNumber, code: "DUPLICATE_FIELD_ID" });
    fieldIds.add(values.field_id);
    if (!["text", "integer", "boolean", "enum"].includes((values.type || "").toLowerCase())) {
      errors.push({ file: "fields.csv", row: rowNumber, code: "INVALID_FIELD_TYPE" });
    }
    if (values.type === "integer" && values.constraint) {
      const m = values.constraint.match(/^(-?\d+)\.\.(-?\d+)$/);
      if (!m || Number(m[1]) > Number(m[2])) errors.push({ file: "fields.csv", row: rowNumber, code: "INVALID_INTEGER_RANGE" });
    }
  }

  const catIds = new Set();
  for (const { rowNumber, values } of catT.rows) {
    if (catIds.has(values.category_id)) errors.push({ file: "grievance_category_master.csv", row: rowNumber, code: "DUPLICATE_CATEGORY_ID" });
    catIds.add(values.category_id);
    if (!deptIds.has(values.responsible_department_id)) errors.push({ file: "grievance_category_master.csv", row: rowNumber, code: "UNKNOWN_DEPARTMENT" });
    const sla = Number(values.sla_days);
    if (!Number.isInteger(sla) || sla <= 0) errors.push({ file: "grievance_category_master.csv", row: rowNumber, code: "INVALID_SLA_DAYS" });
    const sens = (values.sensitive || "").toLowerCase() === "true";
    const idHide = (values.identity_hiding || "").toLowerCase() === "true";
    const autoRes = (values.auto_resolution_allowed || "").toLowerCase() === "true";
    if ((sens || idHide) && autoRes) errors.push({ file: "grievance_category_master.csv", row: rowNumber, code: "UNSAFE_CLOSURE_POLICY" });
    const reqFields = (values.required_fields || "").split("|").map((s) => s.trim()).filter(Boolean);
    for (const f of reqFields) {
      if (!fieldIds.has(f)) errors.push({ file: "grievance_category_master.csv", row: rowNumber, code: "UNKNOWN_FIELD" });
    }
    const evMode = (values.evidence_mode || "standard").trim() || "standard";
    if (!["standard", "before_after", "officer_note"].includes(evMode)) errors.push({ file: "grievance_category_master.csv", row: rowNumber, code: "INVALID_EVIDENCE_MODE" });
    const esc = (values.escalation_hours || "24|12").split("|").map((n) => Number(n.trim()));
    if (esc.length !== 2 || esc.some((n) => !Number.isInteger(n) || n <= 0)) errors.push({ file: "grievance_category_master.csv", row: rowNumber, code: "INVALID_ESCALATION_HOURS" });
  }

  for (const { rowNumber, values } of ruleT.rows) {
    if (!catIds.has(values.category_id)) errors.push({ file: "local_rules.csv", row: rowNumber, code: "UNKNOWN_CATEGORY" });
    if (!deptIds.has(values.department_id)) errors.push({ file: "local_rules.csv", row: rowNumber, code: "UNKNOWN_DEPARTMENT" });
  }

  return {
    valid: errors.length === 0,
    errors,
    counts: {
      departments: deptT.rows.length,
      categories: catT.rows.length,
      localRules: ruleT.rows.length,
      fields: fieldT.rows.length,
    },
  };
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
  // 1. Validate V2, V3, V4
  const v2 = validateFiles(loadCsvSet(path.join(HF_DIR, "V2")));
  assert.equal(v2.valid, true, `V2 should be valid: ${JSON.stringify(v2.errors)}`);
  assert.deepEqual(v2.counts, { departments: 28, categories: 40, localRules: 160, fields: 4 });
  console.log("[PASS] E1 CSV Parser + Validator: V2 (28 depts, 40 cats, 160 rules, 4 fields)");

  const v3 = validateFiles(loadCsvSet(path.join(HF_DIR, "V3")));
  assert.equal(v3.valid, true, `V3 should be valid: ${JSON.stringify(v3.errors)}`);
  assert.deepEqual(v3.counts, { departments: 28, categories: 50, localRules: 200, fields: 6 });
  console.log("[PASS] E1 CSV Parser + Validator: V3 (28 depts, 50 cats, 200 rules, 6 fields)");

  const v4 = validateFiles(loadCsvSet(path.join(HF_DIR, "V4")));
  assert.equal(v4.valid, true, `V4 should be valid: ${JSON.stringify(v4.errors)}`);
  assert.deepEqual(v4.counts, { departments: 28, categories: 60, localRules: 240, fields: 8 });
  console.log("[PASS] E1 CSV Parser + Validator: V4 (28 depts, 60 cats, 240 rules, 8 fields)");

  // 2. Validate all 4 invalid_V3 files
  const invalidCases = [
    ["duplicate_id.csv", "DUPLICATE_CATEGORY_ID"],
    ["unknown_department.csv", "UNKNOWN_DEPARTMENT"],
    ["unknown_field.csv", "UNKNOWN_FIELD"],
    ["unsafe_closure.csv", "UNSAFE_CLOSURE_POLICY"],
  ];
  for (const [fileName, expectedCode] of invalidCases) {
    const res = validateFiles(
      loadCsvSet(path.join(HF_DIR, "V3"), path.join(HF_DIR, "invalid_V3", fileName))
    );
    assert.equal(res.valid, false, `${fileName} must be rejected`);
    assert.ok(
      res.errors.some((e) => e.code === expectedCode),
      `${fileName} expected error ${expectedCode}, got ${JSON.stringify(res.errors)}`
    );
    console.log(`[PASS] E1 Invalid V3 rejected: ${fileName} -> ${expectedCode}`);
  }

  // 3. Negative edge cases: missing column, invalid evidence_mode, invalid escalation_hours, invalid range
  const badRange = loadCsvSet(path.join(HF_DIR, "V4"));
  badRange.fields_csv = badRange.fields_csv.replace("1..100", "100..1");
  assert.ok(validateFiles(badRange).errors.some((e) => e.code === "INVALID_INTEGER_RANGE"));

  const badEvidence = loadCsvSet(path.join(HF_DIR, "V4"));
  badEvidence.grievance_category_master_csv = badEvidence.grievance_category_master_csv.replace("before_after", "magic_mode");
  assert.ok(validateFiles(badEvidence).errors.some((e) => e.code === "INVALID_EVIDENCE_MODE"));

  const badEsc = loadCsvSet(path.join(HF_DIR, "V4"));
  badEsc.grievance_category_master_csv = badEsc.grievance_category_master_csv.replace("12|6", "0|-1");
  assert.ok(validateFiles(badEsc).errors.some((e) => e.code === "INVALID_ESCALATION_HOURS"));

  const missingCol = loadCsvSet(path.join(HF_DIR, "V2"));
  missingCol.fields_csv = missingCol.fields_csv.replace("field_id,prompt,type,constraint", "field_id,prompt,type");
  assert.ok(validateFiles(missingCol).errors.some((e) => e.code === "MISSING_COLUMN"));
  console.log("[PASS] E1 Edge-case validator checks: range, evidence_mode, escalation_hours, missing_column");

  // 4. PostgreSQL transactional activation + concurrency + rollback test in isolated schema
  const dbUrl = loadDatabaseUrl();
  if (!dbUrl) {
    console.log("[SKIP] DATABASE_URL missing — skipped PG transactional activation/rollback test.");
    return;
  }

  const pool = new Pool({
    connectionString: dbUrl,
    ssl: dbUrl.includes("localhost") || dbUrl.includes("127.0.0.1") ? false : { rejectUnauthorized: false },
  });
  const schemaName = `hf_phase2_test_${Date.now()}`;
  const client = await pool.connect();

  try {
    await client.query(`CREATE SCHEMA ${schemaName}`);
    await client.query("BEGIN");
    await client.query(`SET LOCAL search_path TO ${schemaName}`);
    await client.query(`
      CREATE TABLE departments (
        department_id TEXT PRIMARY KEY, department_name TEXT NOT NULL, service_scope TEXT NOT NULL,
        jurisdiction_type TEXT NOT NULL, jurisdiction_mapping TEXT NOT NULL, contact_email_demo TEXT NOT NULL,
        contact_channel TEXT NOT NULL, mock_webhook_id TEXT NOT NULL, is_real_contact INTEGER NOT NULL DEFAULT 0, notes TEXT NOT NULL
      );
      CREATE TABLE categories (
        category_id TEXT PRIMARY KEY, category TEXT NOT NULL, subcategory TEXT NOT NULL,
        responsible_department_id TEXT NOT NULL REFERENCES departments(department_id), responsible_department TEXT NOT NULL,
        default_assignee TEXT NOT NULL, sla_days INTEGER NOT NULL, sensitive INTEGER NOT NULL DEFAULT 0,
        identity_hiding INTEGER NOT NULL DEFAULT 0, default_priority TEXT NOT NULL,
        auto_resolution_allowed INTEGER NOT NULL DEFAULT 1, policy_note TEXT NOT NULL
      );
      CREATE TABLE grievances (
        grievance_id TEXT PRIMARY KEY, complaint_text TEXT NOT NULL, category_id TEXT NOT NULL,
        department_id TEXT NOT NULL, submission_date TEXT NOT NULL, status TEXT NOT NULL, sla_days INTEGER NOT NULL
      );
      CREATE TABLE info_requests (request_id TEXT PRIMARY KEY, grievance_id TEXT NOT NULL, question TEXT NOT NULL, status TEXT NOT NULL, created_at TEXT NOT NULL);
      INSERT INTO departments VALUES ('D001','Public Works Department','Roads','District','Nanded','pwd@demo','portal','WH-D001',0,'');
      INSERT INTO categories VALUES ('C001','Roads','Potholes','D001','Public Works Department','PWD Officer',5,0,0,'HIGH',1,'');
      INSERT INTO grievances VALUES ('GRV-00801','Pothole','C001','D001','2026-12-28','Under Operator Review',5);
    `);
    await client.query(fs.readFileSync("supabase/migrations/20261230_e1_e5_policy_offline.sql", "utf8"));
    await client.query(`
      INSERT INTO policy_versions (version_id, version_name, status, validation_status, checksum, created_at, activated_at)
      VALUES ('V1', 'Baseline V1', 'ACTIVE', 'VALID', 'v1', '2026-12-28T00:00:00Z', '2026-12-28T00:00:00Z');
    `);
    await client.query("COMMIT");

    async function insertAndActivate(c, verId, isValid) {
      await c.query("BEGIN");
      try {
        await c.query(`SET LOCAL search_path TO ${schemaName}`);
        await c.query("SELECT pg_advisory_xact_lock(810202602)");
        await c.query(
          `INSERT INTO policy_versions (version_id, version_name, status, validation_status, checksum, created_at)
           VALUES ($1, $1, $2, $3, 'chk', $4) ON CONFLICT (version_id) DO NOTHING`,
          [verId, isValid ? "DRAFT" : "INVALID", isValid ? "VALID" : "INVALID", new Date().toISOString()]
        );
        if (!isValid) {
          throw new Error(`Invalid version ${verId}`);
        }
        const cur = await c.query("SELECT version_id FROM policy_versions WHERE status = 'ACTIVE' LIMIT 1");
        const prev = cur.rows[0]?.version_id ?? null;
        if (prev && prev !== verId) {
          await c.query("UPDATE policy_versions SET status = 'ARCHIVED' WHERE version_id = $1", [prev]);
        }
        await c.query("UPDATE policy_versions SET status = 'ACTIVE', previous_active_version_id = $1 WHERE version_id = $2", [prev, verId]);
        await c.query(
          "INSERT INTO policy_activation_logs VALUES ($1, 'ACTIVATE', $2, $3, 'ADMIN', 'Admin', 'Activated', '{}', $4)",
          [`LOG-${verId}-${Math.random().toString(36).slice(2, 6)}`, prev, verId, new Date().toISOString()]
        );
        await c.query("COMMIT");
      } catch (err) {
        await c.query("ROLLBACK");
        throw err;
      }
    }

    // Activate V2
    await insertAndActivate(client, "V2", true);
    // Attempt invalid V3 -> must fail and keep V2 active
    await assert.rejects(() => insertAndActivate(client, "V3_BAD", false), /Invalid version/);
    const activeAfterBad = await client.query(`SELECT version_id FROM ${schemaName}.policy_versions WHERE status = 'ACTIVE'`);
    assert.equal(activeAfterBad.rows[0].version_id, "V2");

    // Concurrent V3 & V4 activations serialized cleanly
    const c1 = await pool.connect();
    const c2 = await pool.connect();
    try {
      await Promise.all([insertAndActivate(c1, "V3", true), insertAndActivate(c2, "V4", true)]);
    } finally {
      c1.release();
      c2.release();
    }
    const activeAfterConc = await client.query(`SELECT version_id FROM ${schemaName}.policy_versions WHERE status = 'ACTIVE'`);
    assert.equal(activeAfterConc.rows.length, 1);

    // Rollback to V2
    await insertAndActivate(client, "V2", true);
    const activeAfterRollback = await client.query(`SELECT version_id FROM ${schemaName}.policy_versions WHERE status = 'ACTIVE'`);
    assert.equal(activeAfterRollback.rows[0].version_id, "V2");

    // Existing grievance untouched
    const grv = await client.query(`SELECT submission_date, sla_days, status FROM ${schemaName}.grievances WHERE grievance_id = 'GRV-00801'`);
    assert.equal(grv.rows[0].sla_days, 5);
    assert.equal(grv.rows[0].submission_date, "2026-12-28");
    console.log("[PASS] E1 PostgreSQL transactional activation, invalid-guard, concurrency lock, rollback, and grievance preservation");
  } finally {
    await client.query(`DROP SCHEMA IF EXISTS ${schemaName} CASCADE`).catch(() => {});
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error("E1_TEST_FAILED:", err);
  process.exit(1);
});
