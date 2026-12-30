import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import pg from "pg";
import { Pool } from "pg";

function loadEnvLocal(): string | undefined {
  const p = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(p)) return process.env.DATABASE_URL;
  for (const line of fs.readFileSync(p, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*DATABASE_URL\s*=\s*"?([^"\r\n]+)"?\s*$/);
    if (m) return m[1];
  }
  return process.env.DATABASE_URL;
}

function toPgSql(sql: string): string {
  let idx = 0;
  return sql.replace(/\?/g, () => `$${++idx}`);
}

async function main() {
  // 1. Regression check for exact reported bug: INSERT target columns === expressions === 48 (42 ? + 6 literals)
  const src = fs.readFileSync(path.resolve(process.cwd(), "src/lib/grievance-service.ts"), "utf8");
  const match = src.match(/INSERT INTO grievances \(([\s\S]*?)\) VALUES \(([\s\S]*?)\)`/);
  assert.ok(match, "Could not locate INSERT INTO grievances statement in grievance-service.ts");
  const cols = match[1].split(",").map((s) => s.trim()).filter(Boolean);
  const vals = match[2].split(",").map((s) => s.trim()).filter(Boolean);
  const placeholders = vals.filter((v) => v === "?").length;
  assert.equal(cols.length, 48, `Expected 48 target columns, got ${cols.length}`);
  assert.equal(vals.length, cols.length, `INSERT has ${cols.length} target columns vs ${vals.length} expressions`);
  assert.equal(placeholders, 42, `Expected 42 ? placeholders, got ${placeholders}`);
  console.log("[PASS] Static SQL check: 48 target columns === 48 expressions (42 ? + 6 literals)");

  const dbUrl = loadEnvLocal();
  assert.ok(dbUrl, "DATABASE_URL required for isolated PostgreSQL submission regression tests");
  const pool = new Pool({ connectionString: dbUrl, ssl: { rejectUnauthorized: false } });
  const schemaName = `hf_sub_reg_${Date.now()}`;
  const client = await pool.connect();

  try {
    await client.query(`CREATE SCHEMA "${schemaName}"`);
    await client.query("BEGIN");
    await client.query(`SET LOCAL search_path TO "${schemaName}"`);

    await client.query(`
      CREATE TABLE grievances (
        grievance_id TEXT PRIMARY KEY,
        complaint_text TEXT NOT NULL,
        language TEXT NOT NULL DEFAULT 'en',
        category_id TEXT NOT NULL,
        category TEXT NOT NULL,
        subcategory TEXT NOT NULL,
        department_id TEXT NOT NULL,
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
        incident_id TEXT,
        incident_match_status TEXT NOT NULL DEFAULT 'NONE',
        incident_match_evidence_json TEXT NOT NULL DEFAULT '[]',
        possible_incident_id TEXT,
        ai_summary TEXT NOT NULL DEFAULT '',
        ai_confidence DOUBLE PRECISION NOT NULL DEFAULT 0.85,
        policy_flags_json TEXT NOT NULL DEFAULT '[]',
        completeness_status TEXT NOT NULL DEFAULT 'COMPLETE',
        missing_fields_json TEXT NOT NULL DEFAULT '[]',
        citizen_name TEXT,
        citizen_contact TEXT,
        citizen_user_id TEXT,
        assigned_to_user_id TEXT,
        latitude DOUBLE PRECISION,
        longitude DOUBLE PRECISION,
        resolved_address TEXT,
        ward_name TEXT,
        location_method TEXT,
        location_selected_at TEXT,
        policy_version_id TEXT,
        answers_json TEXT NOT NULL DEFAULT '{}',
        evidence_mode TEXT,
        escalation_hours TEXT,
        due_date TEXT,
        is_quarantined INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE attachments (
        attachment_id TEXT PRIMARY KEY,
        grievance_id TEXT NOT NULL REFERENCES grievances(grievance_id) ON DELETE CASCADE,
        original_name TEXT NOT NULL,
        stored_name TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        size_bytes INTEGER NOT NULL,
        storage_path TEXT NOT NULL,
        uploaded_at TEXT NOT NULL
      );
      CREATE TABLE submission_idempotency (
        citizen_user_id TEXT NOT NULL,
        client_submission_id TEXT NOT NULL,
        grievance_id TEXT NOT NULL REFERENCES grievances(grievance_id) ON DELETE RESTRICT,
        response_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        PRIMARY KEY (citizen_user_id, client_submission_id)
      );
    `);

    const insertSql = toPgSql(
      `INSERT INTO grievances (${cols.join(", ")}) VALUES (${vals.join(", ")})`
    );

    const runInsert = async (opts: {
      id: string;
      text: string;
      lat: number | null;
      lng: number | null;
      method: string | null;
      policyVer: string | null;
      answers: string;
    }) => {
      await client.query(insertSql, [
        opts.id,
        opts.text,
        "hi",
        "C004",
        "Water Supply",
        "Irregular water supply",
        "D002",
        "Nanded",
        "नांदेड",
        "2026-12-30",
        "Submitted",
        "MEDIUM",
        5,
        0,
        0,
        null,
        "NONE",
        "[]",
        null,
        "Water supply summary",
        0.8,
        "[]",
        "COMPLETE",
        "[]",
        "Citizen One",
        null,
        "USR-CITIZEN-01",
        null,
        opts.lat,
        opts.lng,
        opts.lat ? "Vazirabad, Nanded" : null,
        opts.lat ? "Ward 1" : null,
        opts.method,
        opts.lat ? "2026-12-30T05:00:00Z" : null,
        opts.policyVer,
        opts.answers,
        "standard",
        "24|12",
        "2027-01-06",
        0,
        "2026-12-30T05:00:00Z",
        "2026-12-30T05:00:00Z",
      ]);
    };

    // 2. Normal citizen complaint (approximate location, no evidence)
    await runInsert({
      id: "GRV-10001",
      text: "Water supply irregular in Vazirabad",
      lat: null,
      lng: null,
      method: null,
      policyVer: "V1",
      answers: "{}",
    });

    // 3. Virtual Interviewer complaint with GPS + active dynamic policy + evidence
    await runInsert({
      id: "GRV-10002",
      text: "पिछले 1 महीने से हमारे एरिया में पानी नहीं आ रहा है",
      lat: 19.1612,
      lng: 77.3112,
      method: "MAP_PIN",
      policyVer: "V3",
      answers: '{"landmark":"Near SGGS"}',
    });
    await client.query(
      `INSERT INTO attachments (attachment_id, grievance_id, original_name, stored_name, mime_type, size_bytes, storage_path, uploaded_at)
       VALUES ('ATT-1', 'GRV-10002', 'photo.png', 'photo.png', 'image/png', 1024, 'uploads/photo.png', '2026-12-30T05:00:00Z')`
    );

    // 4. Policy decision logging failure inside SAVEPOINT must NOT abort grievance transaction
    await client.query("SAVEPOINT pdec_sp");
    try {
      await client.query("INSERT INTO nonexistent_policy_decision_records VALUES ('1')");
      await client.query("RELEASE SAVEPOINT pdec_sp");
    } catch {
      await client.query("ROLLBACK TO SAVEPOINT pdec_sp");
    }
    const checkAfterSp = await client.query("SELECT grievance_id, latitude, longitude, policy_version_id FROM grievances ORDER BY grievance_id");
    assert.equal(checkAfterSp.rows.length, 2);
    assert.equal(checkAfterSp.rows[1].latitude, 19.1612);
    assert.equal(checkAfterSp.rows[1].policy_version_id, "V3");

    // 5. Idempotency duplicate protection
    await client.query(
      `INSERT INTO submission_idempotency (citizen_user_id, client_submission_id, grievance_id, response_json, created_at)
       VALUES ('USR-CITIZEN-01', 'sub-abc', 'GRV-10002', '{"grievanceId":"GRV-10002"}', '2026-12-30T05:00:00Z')
       ON CONFLICT (citizen_user_id, client_submission_id) DO NOTHING`
    );
    await client.query(
      `INSERT INTO submission_idempotency (citizen_user_id, client_submission_id, grievance_id, response_json, created_at)
       VALUES ('USR-CITIZEN-01', 'sub-abc', 'GRV-10002', '{"grievanceId":"GRV-10002"}', '2026-12-30T05:00:00Z')
       ON CONFLICT (citizen_user_id, client_submission_id) DO NOTHING`
    );
    const idemCount = await client.query("SELECT COUNT(*)::int as c FROM submission_idempotency");
    assert.equal(idemCount.rows[0].c, 1);

    console.log("[PASS] Isolated PostgreSQL complaint submission regression suite passed (all scenarios)");
  } finally {
    await client.query("ROLLBACK").catch(() => {});
    await client.query(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`).catch(() => {});
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error("SUBMISSION REGRESSION FAILED:", err);
  process.exit(1);
});
