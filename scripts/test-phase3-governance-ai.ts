import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import pg from "pg";
import { Pool } from "pg";
import type { DbClient } from "../src/lib/db";
import { generateCitizenImpactPreview } from "../src/lib/policy-engine/citizen-impact-preview";
import {
  activatePolicyVersion,
  markPolicyValidated,
  reviewPolicyApproval,
  submitPolicyForApproval,
} from "../src/lib/policy-engine/policy-governance";
import {
  listDigitalTwinScenarios,
  runPolicyDigitalTwin,
  saveDigitalTwinScenario,
} from "../src/lib/policy-engine/policy-digital-twin";
import { analyzePolicyFairness } from "../src/lib/policy-engine/policy-fairness-detector";
import {
  evaluatePolicyGuardian,
  getGuardianConfig,
  updateGuardianConfig,
} from "../src/lib/policy-engine/policy-guardian";
import { predictPolicyImpact } from "../src/lib/policy-engine/policy-impact-predictor";
import { computePolicyMonitoringMetrics } from "../src/lib/policy-engine/policy-monitoring";
import { simulateBatchComplaints } from "../src/lib/policy-engine/policy-simulation";
import { getPolicyExplainabilityTimeline } from "../src/lib/policy-engine/policy-timeline";
import { uploadAndValidatePolicyVersion } from "../src/lib/policy-engine/policy-version-service";
import type { SessionContext } from "../src/lib/types";

const HF_DIR =
  process.env.HF_POLICY_DIR ||
  "C:\\Users\\sneha\\.gemini\\antigravity\\brain\\c54fcfaa-772f-4672-952a-252fab7795fc\\scratch\\hf_policy";

function loadEnvLocal(): string | undefined {
  const p = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(p)) return process.env.DATABASE_URL;
  for (const line of fs.readFileSync(p, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*DATABASE_URL\s*=\s*"?([^"\r\n]+)"?\s*$/);
    if (m) return m[1];
  }
  return process.env.DATABASE_URL;
}

function loadCsvSet(dirPath: string) {
  return {
    department_directory_csv: fs.readFileSync(path.join(dirPath, "department_directory.csv"), "utf8"),
    grievance_category_master_csv: fs.readFileSync(path.join(dirPath, "grievance_category_master.csv"), "utf8"),
    local_rules_csv: fs.readFileSync(path.join(dirPath, "local_rules.csv"), "utf8"),
    fields_csv: fs.readFileSync(path.join(dirPath, "fields.csv"), "utf8"),
  };
}

function toPgSql(sql: string): string {
  let idx = 0;
  return sql.replace(/\?/g, () => `$${++idx}`);
}

function wrapPgExecutor(exec: pg.PoolClient, inTx = false): DbClient {
  const makePrepared = (sql: string) => {
    const pgSql = toPgSql(sql);
    return {
      get: async <T = Record<string, unknown>>(...params: unknown[]) => {
        const res = await exec.query(pgSql, params);
        return (res.rows[0] as T | undefined) ?? undefined;
      },
      all: async <T = Record<string, unknown>>(...params: unknown[]) => {
        const res = await exec.query(pgSql, params);
        return res.rows as T[];
      },
      run: async (...params: unknown[]) => {
        const res = await exec.query(pgSql, params);
        return { changes: res.rowCount ?? 0, lastInsertRowid: 0 };
      },
    };
  };
  return {
    prepare: makePrepared,
    query: async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => {
      const res = await exec.query(toPgSql(sql), params);
      return { rows: res.rows as T[], rowCount: res.rowCount ?? 0 };
    },
    exec: async (sql: string) => {
      await exec.query(sql);
    },
    get: async <T = Record<string, unknown>>(sql: string, ...params: unknown[]) =>
      makePrepared(sql).get<T>(...params),
    all: async <T = Record<string, unknown>>(sql: string, ...params: unknown[]) =>
      makePrepared(sql).all<T>(...params),
    run: async (sql: string, ...params: unknown[]) => makePrepared(sql).run(...params),
    transaction: async <T>(fn: (tx: DbClient) => Promise<T>) => {
      if (!inTx) {
        await exec.query("BEGIN");
        try {
          const out = await fn(wrapPgExecutor(exec, true));
          await exec.query("COMMIT");
          return out;
        } catch (err) {
          await exec.query("ROLLBACK");
          throw err;
        }
      }
      await exec.query("SAVEPOINT p3_sp");
      try {
        const out = await fn(wrapPgExecutor(exec, true));
        await exec.query("RELEASE SAVEPOINT p3_sp");
        return out;
      } catch (err) {
        await exec.query("ROLLBACK TO SAVEPOINT p3_sp");
        throw err;
      }
    },
  };
}

const adminA: SessionContext = {
  isAuthenticated: true,
  userId: "ADM-A",
  role: "ADMIN",
  actorName: "Admin A",
  mfaVerified: true,
};
const adminB: SessionContext = {
  isAuthenticated: true,
  userId: "ADM-B",
  role: "ADMIN",
  actorName: "Admin B",
  mfaVerified: true,
};
const citizenSession: SessionContext = {
  isAuthenticated: true,
  userId: "CIT-1",
  role: "CITIZEN",
  actorName: "Citizen One",
  mfaVerified: false,
};

async function main() {
  const dbUrl = loadEnvLocal();
  assert.ok(dbUrl, "DATABASE_URL required");
  const pool = new Pool({ connectionString: dbUrl, ssl: { rejectUnauthorized: false } });
  const schemaName = `hf_phase3_test_${Date.now()}`;
  const client = await pool.connect();

  try {
    await client.query(`CREATE SCHEMA "${schemaName}"`);
    await client.query("BEGIN");
    await client.query(`SET LOCAL search_path TO "${schemaName}"`);

    await client.query(`
      CREATE TABLE departments (
        department_id TEXT PRIMARY KEY, department_name TEXT NOT NULL, service_scope TEXT NOT NULL,
        jurisdiction_type TEXT NOT NULL, jurisdiction_mapping TEXT NOT NULL, contact_email_demo TEXT NOT NULL,
        contact_channel TEXT NOT NULL, mock_webhook_id TEXT NOT NULL, is_real_contact INTEGER NOT NULL DEFAULT 0,
        notes TEXT NOT NULL DEFAULT ''
      );
      CREATE TABLE categories (
        category_id TEXT PRIMARY KEY, category TEXT NOT NULL, subcategory TEXT NOT NULL,
        responsible_department_id TEXT NOT NULL, responsible_department TEXT NOT NULL,
        default_assignee TEXT NOT NULL, sla_days INTEGER NOT NULL, sensitive INTEGER NOT NULL DEFAULT 0,
        identity_hiding INTEGER NOT NULL DEFAULT 0, default_priority TEXT NOT NULL,
        auto_resolution_allowed INTEGER NOT NULL DEFAULT 1, policy_note TEXT NOT NULL DEFAULT ''
      );
      CREATE TABLE grievances (
        grievance_id TEXT PRIMARY KEY, complaint_text TEXT NOT NULL, category_id TEXT NOT NULL,
        department_id TEXT NOT NULL, broad_location_taluka TEXT NOT NULL, broad_location_locality TEXT NOT NULL,
        submission_date TEXT NOT NULL, resolution_date TEXT, status TEXT NOT NULL, priority TEXT NOT NULL,
        sla_days INTEGER NOT NULL, sensitive INTEGER NOT NULL DEFAULT 0, routing_mode TEXT NOT NULL DEFAULT 'HUMAN_REVIEW',
        reopen_count INTEGER NOT NULL DEFAULT 0, incident_match_status TEXT NOT NULL DEFAULT 'NONE',
        citizen_name TEXT, citizen_contact TEXT, citizen_user_id TEXT,
        latitude DOUBLE PRECISION, longitude DOUBLE PRECISION, ward_name TEXT, location_method TEXT,
        policy_version_id TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
      );
      CREATE TABLE staff_tasks (task_id TEXT PRIMARY KEY, grievance_id TEXT NOT NULL);
      CREATE TABLE notifications (notification_id TEXT PRIMARY KEY, grievance_id TEXT);
      CREATE TABLE system_settings (
        setting_key TEXT PRIMARY KEY, setting_value TEXT NOT NULL, category TEXT NOT NULL,
        description TEXT NOT NULL, updated_by TEXT, updated_at TEXT NOT NULL
      );
      CREATE TABLE policy_versions (
        version_id TEXT PRIMARY KEY, version_name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'DRAFT', validation_status TEXT NOT NULL DEFAULT 'PENDING',
        validation_report_json TEXT NOT NULL DEFAULT '{}', checksum TEXT NOT NULL,
        uploaded_by TEXT, created_at TEXT NOT NULL, activated_at TEXT, previous_active_version_id TEXT
      );
      CREATE TABLE policy_departments (
        version_id TEXT NOT NULL REFERENCES policy_versions(version_id) ON DELETE CASCADE,
        department_id TEXT NOT NULL, department_name TEXT NOT NULL, service_scope TEXT NOT NULL,
        jurisdiction_type TEXT NOT NULL, jurisdiction_mapping TEXT NOT NULL, contact_email_demo TEXT NOT NULL,
        contact_channel TEXT NOT NULL, mock_webhook_id TEXT NOT NULL, is_real_contact INTEGER NOT NULL DEFAULT 0,
        notes TEXT NOT NULL DEFAULT '', PRIMARY KEY (version_id, department_id)
      );
      CREATE TABLE policy_categories (
        version_id TEXT NOT NULL REFERENCES policy_versions(version_id) ON DELETE CASCADE,
        category_id TEXT NOT NULL, category TEXT NOT NULL, subcategory TEXT NOT NULL,
        responsible_department_id TEXT NOT NULL, responsible_department TEXT NOT NULL,
        default_assignee TEXT NOT NULL, sla_days INTEGER NOT NULL, sensitive INTEGER NOT NULL DEFAULT 0,
        identity_hiding INTEGER NOT NULL DEFAULT 0, default_priority TEXT NOT NULL,
        auto_resolution_allowed INTEGER NOT NULL DEFAULT 1, policy_note TEXT NOT NULL DEFAULT '',
        required_fields TEXT NOT NULL DEFAULT '', evidence_mode TEXT NOT NULL DEFAULT 'standard',
        escalation_hours TEXT NOT NULL DEFAULT '24|12', PRIMARY KEY (version_id, category_id)
      );
      CREATE TABLE policy_fields (
        version_id TEXT NOT NULL REFERENCES policy_versions(version_id) ON DELETE CASCADE,
        field_id TEXT NOT NULL, prompt TEXT NOT NULL, field_type TEXT NOT NULL,
        field_constraint TEXT NOT NULL DEFAULT '', sort_order INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (version_id, field_id)
      );
      CREATE TABLE policy_local_rules (
        version_id TEXT NOT NULL REFERENCES policy_versions(version_id) ON DELETE CASCADE,
        category_id TEXT NOT NULL, taluka TEXT NOT NULL, department_id TEXT NOT NULL,
        sla_days INTEGER NOT NULL, require_review INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (version_id, category_id, taluka)
      );
      CREATE TABLE policy_activation_logs (
        log_id TEXT PRIMARY KEY, action_type TEXT NOT NULL, from_version_id TEXT,
        to_version_id TEXT NOT NULL, actor_user_id TEXT, actor_name TEXT NOT NULL,
        summary TEXT NOT NULL, details_json TEXT NOT NULL DEFAULT '{}', created_at TEXT NOT NULL
      );
    `);

    const migGov = fs.readFileSync(
      path.resolve(process.cwd(), "supabase/migrations/20261230_advanced_policy_governance.sql"),
      "utf8"
    );
    const migAi = fs.readFileSync(
      path.resolve(process.cwd(), "supabase/migrations/20261230_z_policy_governance_ai.sql"),
      "utf8"
    );
    await client.query(migGov);
    await client.query(migAi);

    const db = wrapPgExecutor(client, true);

    // Upload & activate V2, upload V3
    const v2Files = loadCsvSet(path.join(HF_DIR, "V2"));
    const v3Files = loadCsvSet(path.join(HF_DIR, "V3"));
    await uploadAndValidatePolicyVersion({ versionId: "V2", versionName: "V2", files: v2Files, session: adminA }, db);
    await markPolicyValidated("V2", adminA, db);
    await submitPolicyForApproval("V2", "V2 approval", adminA, db);
    await reviewPolicyApproval({ versionId: "V2", decision: "APPROVE", comment: "Approved V2" }, adminB, db);
    await activatePolicyVersion("V2", adminA, db, "Activate V2");

    await uploadAndValidatePolicyVersion({ versionId: "V3", versionName: "V3", files: v3Files, session: adminA }, db);
    await markPolicyValidated("V3", adminA, db);

    // 1. Authorization tests: CITIZEN must be rejected on all 6 engines
    await assert.rejects(() => predictPolicyImpact("V3", citizenSession, "V2", db), /Forbidden/);
    await assert.rejects(() => generateCitizenImpactPreview("V3", citizenSession, "V2", {}, db), /Forbidden/);
    await assert.rejects(() => analyzePolicyFairness(citizenSession, 5, db), /Forbidden/);
    await assert.rejects(() => getGuardianConfig(citizenSession, db), /Forbidden/);
    await assert.rejects(() => evaluatePolicyGuardian(citizenSession, db), /Forbidden/);
    await assert.rejects(() => runPolicyDigitalTwin({ candidateVersionId: "V3", horizonDays: 30 }, citizenSession, db), /Forbidden/);
    await assert.rejects(() => getPolicyExplainabilityTimeline(citizenSession, {}, db), /Forbidden/);

    // 2. Insufficient historical data test (0 complaints)
    const emptyImpact = await predictPolicyImpact("V3", adminA, "V2", db);
    assert.equal(emptyImpact.sufficientData, false);
    assert.equal(emptyImpact.confidenceLevel, "LOW");
    assert.ok(emptyImpact.riskWarnings.some((w) => w.includes("Insufficient historical data")));

    // Guardian disabled by default + insufficient data check
    const defaultGuard = await getGuardianConfig(adminA, db);
    assert.equal(defaultGuard.autoRollbackEnabled, false, "Guardian must be disabled by default");
    const guardInsuff = await evaluatePolicyGuardian(adminA, db);
    assert.equal(guardInsuff.status, "INSUFFICIENT_DATA");
    assert.equal(guardInsuff.rollbackExecuted, false);

    // Seed realistic historical complaints (with urban vs rural disparity + PII that must never leak + small cluster)
    for (let i = 1; i <= 6; i++) {
      // Urban Nanded resolved fast (1 day)
      await db.run(
        `INSERT INTO grievances (
          grievance_id, complaint_text, category_id, department_id, broad_location_taluka, broad_location_locality,
          submission_date, resolution_date, status, priority, sla_days, citizen_name, citizen_contact, citizen_user_id,
          latitude, longitude, ward_name, location_method, policy_version_id, created_at, updated_at
        ) VALUES (?, ?, 'C001', 'D021', 'Nanded', 'Vazirabad', '2026-12-01', '2026-12-02', 'RESOLVED', 'HIGH', 4, 'Secret Citizen', '9999999999', 'CIT-SECRET', 19.1612, 77.3112, 'Ward 1', 'MAP_PIN', 'V2', '2026-12-01T00:00:00Z', '2026-12-02T00:00:00Z')`,
        `GRV-U-${i}`,
        `Potholes in Vazirabad ${i}`
      );
      // Rural Kinwat resolved slowly (6 days, breaching 4d SLA)
      await db.run(
        `INSERT INTO grievances (
          grievance_id, complaint_text, category_id, department_id, broad_location_taluka, broad_location_locality,
          submission_date, resolution_date, status, priority, sla_days, citizen_name, citizen_contact, citizen_user_id,
          latitude, longitude, ward_name, location_method, policy_version_id, created_at, updated_at
        ) VALUES (?, ?, 'C001', 'D021', 'Kinwat', 'Islapur', '2026-12-01', '2026-12-07', 'RESOLVED', 'HIGH', 4, 'Secret Rural', '8888888888', 'CIT-RURAL', 19.6234, 78.2034, 'Islapur', 'CENTROID', 'V2', '2026-12-01T00:00:00Z', '2026-12-07T00:00:00Z')`,
        `GRV-R-${i}`,
        `Road damage in Islapur ${i}`
      );
    }
    // Single isolated complaint in Bhokar (< 3 cluster threshold -> must be suppressed from mapClusters)
    await db.run(
      `INSERT INTO grievances (
        grievance_id, complaint_text, category_id, department_id, broad_location_taluka, broad_location_locality,
        submission_date, status, priority, sla_days, latitude, longitude, location_method, policy_version_id, created_at, updated_at
      ) VALUES ('GRV-SOLO-1', 'Water leak', 'C003', 'D022', 'Bhokar', 'Thara', '2026-12-10', 'OPEN', 'HIGH', 2, 19.2511, 77.6711, 'MAP_PIN', 'V2', '2026-12-10T00:00:00Z', '2026-12-10T00:00:00Z')`
    );

    // 3. Impact Predictor with real data
    const impact = await predictPolicyImpact("V3", adminA, "V2", db);
    assert.equal(impact.sufficientData, true);
    assert.equal(impact.sampleSize, 13);
    assert.ok(impact.departmentImpacts.length > 0);

    // 4. Citizen Impact Preview + PII & Geographic Privacy
    const preview = await generateCitizenImpactPreview("V3", adminA, "V2", {}, db);
    assert.equal(preview.verifiedGpsCount, 7);
    assert.equal(preview.centroidApproximateCount, 6);
    assert.ok(preview.suppressedSmallClusterCount >= 1, "Single-complaint cluster must be suppressed");
    const previewJson = JSON.stringify(preview);
    assert.ok(!previewJson.includes("Secret Citizen") && !previewJson.includes("9999999999"), "PII must never appear");
    for (const c of preview.mapClusters) {
      assert.ok(c.complaintCount >= 3, "Every exposed map cluster must have >= 3 complaints");
    }

    // 5. Fairness Detector
    const fairness = await analyzePolicyFairness(adminA, 5, db);
    assert.ok(fairness.inequalityAlerts.length >= 1, "Should detect Nanded vs Kinwat disparity for C001 HIGH");
    assert.ok(fairness.insufficientSampleAreas.some((a) => a.taluka === "Bhokar"), "Bhokar n=1 must be excluded from alerts");

    // 6. Schema fix verification for policy-simulation & policy-monitoring
    const simBatch = await simulateBatchComplaints("V3", "V2", undefined, db);
    assert.equal(simBatch.totalEvaluated, 13);
    const mon = await computePolicyMonitoringMetrics("V2", db);
    assert.equal(mon.totalRouted, 13);

    // 7. Digital Twin isolation + scenario saving
    const twin7 = await runPolicyDigitalTwin({ candidateVersionId: "V3", baselineVersionId: "V2", horizonDays: 7 }, adminA, db);
    assert.equal(twin7.horizonDays, 7);
    assert.equal(twin7.readOnlyIsolated, true);
    const saved = await saveDigitalTwinScenario("V3 30-Day Stress", { candidateVersionId: "V3", baselineVersionId: "V2", horizonDays: 30, volumeMultiplier: 1.5 }, adminA, db);
    const list = await listDigitalTwinScenarios(adminA, 10, db);
    assert.ok(list.some((s) => s.scenario_id === saved.scenario_id));
    const grvCount = await db.get<{ c: number }>("SELECT COUNT(*)::int as c FROM grievances");
    const taskCount = await db.get<{ c: number }>("SELECT COUNT(*)::int as c FROM staff_tasks");
    const notifCount = await db.get<{ c: number }>("SELECT COUNT(*)::int as c FROM notifications");
    assert.equal(grvCount?.c, 13, "Digital Twin must not create/modify grievances");
    assert.equal(taskCount?.c, 0, "Digital Twin must not create staff_tasks");
    assert.equal(notifCount?.c, 0, "Digital Twin must not create notifications");

    // 8. Guardian Opt-In Auto-Rollback & Idempotency
    await submitPolicyForApproval("V3", "V3 approval", adminA, db);
    await reviewPolicyApproval({ versionId: "V3", decision: "APPROVE", comment: "Approved V3" }, adminB, db);
    await activatePolicyVersion("V3", adminA, db, "Activate V3");

    // Seed 6 degraded V3 grievances (all breached + reopened) and configure minSampleSize=5 + autoRollbackEnabled=true
    for (let i = 1; i <= 6; i++) {
      await db.run(
        `INSERT INTO grievances (
          grievance_id, complaint_text, category_id, department_id, broad_location_taluka, broad_location_locality,
          submission_date, status, priority, sla_days, reopen_count, policy_version_id, created_at, updated_at
        ) VALUES (?, 'Degraded case', 'C001', 'D021', 'Nanded', 'Cidco', '2026-12-01', 'OPEN', 'HIGH', 1, 1, 'V3', '2026-12-01T00:00:00Z', '2026-12-01T00:00:00Z')`,
        `GRV-V3-${i}`
      );
    }
    await updateGuardianConfig(
      { autoRollbackEnabled: true, minSampleSize: 5, maxSlaBreachRate: 0.2, maxReopenRate: 0.1 },
      adminA,
      db
    );
    const guard1 = await evaluatePolicyGuardian(adminA, db);
    assert.equal(guard1.status, "AUTO_ROLLED_BACK");
    assert.equal(guard1.rollbackExecuted, true);
    assert.equal(guard1.restoredVersionId, "V2");

    // Second evaluation must NOT trigger another rollback
    const guard2 = await evaluatePolicyGuardian(adminA, db);
    assert.equal(guard2.rollbackExecuted, false);

    // Emergency disable test
    const disabledCfg = await updateGuardianConfig({ emergencyDisabled: true }, adminA, db);
    assert.equal(disabledCfg.emergencyDisabled, true);
    assert.equal(disabledCfg.autoRollbackEnabled, false);

    // 9. Explainability Timeline
    const timeline = await getPolicyExplainabilityTimeline(adminA, {}, db);
    assert.ok(timeline.events.some((e) => e.eventType === "GUARDIAN_AUTO_ROLLBACK" && e.source === "SYSTEM"));
    assert.ok(timeline.events.some((e) => e.eventType === "ACTIVATE" && e.source === "ADMIN"));

    console.log("ALL PHASE 3 GOVERNANCE AI TESTS PASSED IN ISOLATED SCHEMA:", schemaName);
  } finally {
    await client.query("ROLLBACK").catch(() => {});
    await client.query(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`).catch(() => {});
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error("PHASE 3 TEST FAILED:", err);
  process.exit(1);
});
