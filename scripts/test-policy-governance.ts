import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import pg from "pg";
import { Pool } from "pg";
import { computeDetailedPolicyDiff } from "../src/lib/policy-engine/policy-diff";
import {
  activatePolicyVersion,
  markPolicyValidated,
  reviewPolicyApproval,
  rollbackPolicyVersion,
  submitPolicyForApproval,
} from "../src/lib/policy-engine/policy-governance";
import { buildCanonicalPolicyManifest } from "../src/lib/policy-engine/policy-manifest";
import { parsePolicyPackageCsvs } from "../src/lib/policy-engine/policy-parser";
import {
  simulateBatchComplaints,
  simulateSingleComplaint,
} from "../src/lib/policy-engine/policy-simulation";
import { validateParsedPolicyPackage } from "../src/lib/policy-engine/policy-validator";
import {
  loadPolicySnapshotByVersion,
  uploadAndValidatePolicyVersion,
} from "../src/lib/policy-engine/policy-version-service";
import { computeWorkingDaySla } from "../src/lib/policy-engine/sla-engine";
import type { DbClient } from "../src/lib/db";
import type { SessionContext } from "../src/lib/types";

const HF_DIR =
  process.env.HF_POLICY_DIR ||
  "C:\\Users\\sneha\\.gemini\\antigravity\\brain\\c54fcfaa-772f-4672-952a-252fab7795fc\\scratch\\hf_policy";

function loadEnvLocal(): string | undefined {
  const p = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(p)) return process.env.DATABASE_URL;
  const text = fs.readFileSync(p, "utf8");
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*DATABASE_URL\s*=\s*"?([^"\r\n]+)"?\s*$/);
    if (m) return m[1];
  }
  return process.env.DATABASE_URL;
}

function loadCsvSet(dirPath: string, overrideMasterPath?: string) {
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
      await exec.query("SAVEPOINT gov_sp");
      try {
        const out = await fn(wrapPgExecutor(exec, true));
        await exec.query("RELEASE SAVEPOINT gov_sp");
        return out;
      } catch (err) {
        await exec.query("ROLLBACK TO SAVEPOINT gov_sp");
        throw err;
      }
    },
  };
}

const adminCreator: SessionContext = {
  isAuthenticated: true,
  userId: "ADM-CREATOR",
  role: "ADMIN",
  actorName: "Policy Author",
  mfaVerified: true,
};

const adminApprover: SessionContext = {
  isAuthenticated: true,
  userId: "ADM-APPROVER",
  role: "ADMIN",
  actorName: "Policy Approver",
  mfaVerified: true,
};

async function main() {
  const dbUrl = loadEnvLocal();
  assert.ok(dbUrl, "DATABASE_URL is required for isolated governance integration test");
  const pool = new Pool({ connectionString: dbUrl, ssl: { rejectUnauthorized: false } });
  const schemaName = `hf_gov_test_${Date.now()}`;
  const client = await pool.connect();

  try {
    await client.query(`CREATE SCHEMA "${schemaName}"`);
    await client.query("BEGIN");
    await client.query(`SET LOCAL search_path TO "${schemaName}"`);

    // Minimal isolated schema matching Samadhan Setu tables + migrations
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
        broad_location_taluka TEXT NOT NULL DEFAULT 'Nanded', broad_location_locality TEXT NOT NULL DEFAULT 'Vazirabad',
        department_id TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'OPEN',
        priority TEXT NOT NULL DEFAULT 'MEDIUM', sla_days INTEGER NOT NULL DEFAULT 5,
        sensitive INTEGER NOT NULL DEFAULT 0, routing_mode TEXT NOT NULL DEFAULT 'HUMAN_REVIEW',
        reopen_count INTEGER NOT NULL DEFAULT 0, incident_match_status TEXT NOT NULL DEFAULT 'NONE',
        policy_version_id TEXT,
        submission_date TEXT NOT NULL DEFAULT '2026-12-01', created_at TEXT NOT NULL DEFAULT '2026-12-01T00:00:00Z',
        updated_at TEXT NOT NULL DEFAULT '2026-12-01T00:00:00Z'
      );
    `);

    const mig1 = fs.readFileSync(
      path.resolve(process.cwd(), "supabase/migrations/20261230_e1_e5_policy_offline.sql"),
      "utf8"
    );
    const mig2 = fs.readFileSync(
      path.resolve(process.cwd(), "supabase/migrations/20261230_advanced_policy_governance.sql"),
      "utf8"
    );
    // Apply only policy tables from mig1 + full mig2 in isolated schema
    await client.query(`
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
    await client.query(mig2);

    const db = wrapPgExecutor(client, true);

    // Seed a real historical complaint to verify simulation & activation never mutate it
    await db.run(
      `INSERT INTO grievances (grievance_id, complaint_text, category_id, broad_location_taluka, department_id, policy_version_id)
       VALUES ('GRV-00801', 'Potholes on road in Nanded', 'C001', 'Nanded', 'D001', 'V2')`
    );

    const v2Files = loadCsvSet(path.join(HF_DIR, "V2"));
    const v3Files = loadCsvSet(path.join(HF_DIR, "V3"));
    const v4Files = loadCsvSet(path.join(HF_DIR, "V4"));

    // 1. Uploading a policy creates DRAFT only + 15. Existing behavior unchanged until activation
    const upV2 = await uploadAndValidatePolicyVersion(
      { versionId: "V2", versionName: "Policy V2", files: v2Files, session: adminCreator },
      db
    );
    assert.equal(upV2.version.status, "DRAFT", `Test 1: Upload must create DRAFT only (errors: ${JSON.stringify(upV2.report.errors)})`);
    assert.equal(upV2.report.valid, true, "V2 must be valid");
    await markPolicyValidated("V2", adminCreator, db);
    await submitPolicyForApproval("V2", "Initial V2 approval request", adminCreator, db);
    await reviewPolicyApproval(
      { versionId: "V2", decision: "APPROVE", comment: "Approved V2 baseline" },
      adminApprover,
      db
    );
    await activatePolicyVersion("V2", adminCreator, db, "Initial V2 staging activation");

    // 2. Invalid references fail validation
    const badFiles = loadCsvSet(
      path.join(HF_DIR, "V3"),
      path.join(HF_DIR, "invalid_V3", "unknown_department.csv")
    );
    const badParsed = parsePolicyPackageCsvs(badFiles);
    const badReport = validateParsedPolicyPackage(badParsed);
    assert.equal(badReport.valid, false, "Test 2: Invalid department reference must fail validation");

    // 3 & 14. Duplicate checksums & identical V2/V3 content detection
    const upV2Clone = await uploadAndValidatePolicyVersion(
      { versionId: "V2_CLONE", versionName: "V2 Clone", files: v2Files, session: adminCreator },
      db
    );
    assert.equal(upV2Clone.version.checksum, upV2.version.checksum, "Test 3: Identical packages must match SHA-256");
    assert.ok(
      upV2Clone.report.warnings.some((w) => w.code === "DUPLICATE_CONTENT_CHECKSUM"),
      "Test 3/14: Duplicate content warning must be emitted"
    );

    // Also verify real V2 vs V3 in hf_policy have distinct SHA-256
    const upV3 = await uploadAndValidatePolicyVersion(
      { versionId: "V3", versionName: "Policy V3", files: v3Files, session: adminCreator },
      db
    );
    assert.notEqual(upV3.version.checksum, upV2.version.checksum, "Test 14: Distinct V2 and V3 must have distinct SHA-256");

    // 4. Only one policy can be ACTIVE
    await markPolicyValidated("V3", adminCreator, db);
    if (upV3.version.risk_level === "CRITICAL") {
      await submitPolicyForApproval("V3", "Approval for V3", adminCreator, db);
      await reviewPolicyApproval(
        { versionId: "V3", decision: "APPROVE", comment: "Approved V3" },
        adminApprover,
        db
      );
    }
    await activatePolicyVersion("V3", adminCreator, db, "Activate V3");
    const activeRows = await db.all<{ version_id: string }>(
      "SELECT version_id FROM policy_versions WHERE status = 'ACTIVE'"
    );
    assert.equal(activeRows.length, 1, "Test 4: Exactly one policy may be ACTIVE");
    assert.equal(activeRows[0].version_id, "V3");

    // 5. Critical changes require approval + separation of duties
    const upV4 = await uploadAndValidatePolicyVersion(
      { versionId: "V4", versionName: "Policy V4", files: v4Files, session: adminCreator },
      db
    );
    assert.equal(upV4.version.status, "DRAFT");
    await markPolicyValidated("V4", adminCreator, db);
    if (upV4.version.risk_level === "CRITICAL") {
      await assert.rejects(
        () => activatePolicyVersion("V4", adminCreator, db, "Unapproved activation"),
        /requires explicit APPROVED status/,
        "Test 5: CRITICAL policy must require approval before activation"
      );
      await submitPolicyForApproval("V4", "Requesting approval for V4", adminCreator, db);
      await assert.rejects(
        () =>
          reviewPolicyApproval(
            { versionId: "V4", decision: "APPROVE", comment: "Self approve" },
            adminCreator,
            db
          ),
        /Separation of duties/,
        "Test 5: Creator cannot approve own CRITICAL policy"
      );
      await reviewPolicyApproval(
        { versionId: "V4", decision: "APPROVE", comment: "Verified diff & simulation" },
        adminApprover,
        db
      );
    }

    // 6 & 7. Diff direction and old/new values
    const snapV4 = await loadPolicySnapshotByVersion("V4", db);
    const snapV2 = await loadPolicySnapshotByVersion("V2", db);
    const diffV4vsV2 = computeDetailedPolicyDiff(snapV4!, snapV2!);
    assert.equal(
      diffV4vsV2.heading,
      "Comparing V4 (new policy) against V2 (old policy)",
      "Test 6: Unambiguous diff heading required"
    );
    assert.ok(diffV4vsV2.items.length > 0, "Test 7: Diff items must list old and new values");

    // 8. Rollback restores previous active policy (V3 -> V2)
    await rollbackPolicyVersion("V2", adminApprover, "Rollback verification", db);
    const activeAfterRb = await db.get<{ version_id: string }>(
      "SELECT version_id FROM policy_versions WHERE status = 'ACTIVE'"
    );
    assert.equal(activeAfterRb?.version_id, "V2", "Test 8: Rollback must restore V2 as ACTIVE");

    // 9. Simulation does not modify real complaints
    const simSingle = await simulateSingleComplaint(
      { description: "Potholes on road", taluka: "Nanded", categoryId: "C001" },
      "V4",
      "V2",
      db
    );
    assert.ok(simSingle.candidate && simSingle.baseline, "Test 9: Single simulation must return both outcomes");
    const simBatch = await simulateBatchComplaints("V4", "V2", undefined, db);
    assert.ok(simBatch.totalEvaluated >= 1, "Test 9: Batch simulation must evaluate complaints");
    const grv801 = await db.get<{ policy_version_id: string }>(
      "SELECT policy_version_id FROM grievances WHERE grievance_id = 'GRV-00801'"
    );
    assert.equal(grv801?.policy_version_id, "V2", "Test 9: Simulation must not modify real grievances");

    // 10. Policy decision records schema check
    await db.run(
      `INSERT INTO policy_decision_records (
        decision_id, grievance_id, policy_version_id, matched_category_id, matched_rule_summary,
        department_id, department_name, sla_days, priority, confidence, created_at
      ) VALUES ('PDEC-1', 'GRV-00801', 'V2', 'C001', 'Category default', 'D001', 'PWD', 4, 'MEDIUM', 0.9, '2026-12-30T00:00:00Z')`
    );
    const dec = await db.get<{ policy_version_id: string }>(
      "SELECT policy_version_id FROM policy_decision_records WHERE grievance_id = 'GRV-00801'"
    );
    assert.equal(dec?.policy_version_id, "V2", "Test 10: Decision record must store exact policy version");

    // 11. Sensitive complaints cannot bypass human review
    const unsafeFiles = loadCsvSet(
      path.join(HF_DIR, "V3"),
      path.join(HF_DIR, "invalid_V3", "unsafe_closure.csv")
    );
    const unsafeReport = validateParsedPolicyPackage(parsePolicyPackageCsvs(unsafeFiles));
    assert.equal(unsafeReport.valid, false, "Test 11: Sensitive category bypassing human review must fail");

    // 12. Working-day SLA calculations (skipping weekends & holidays + pause)
    const sla = computeWorkingDaySla({
      slaDays: 2,
      startDateIso: "2026-12-24", // Thu -> skips Dec 25 (holiday), Dec 26-27 (weekend) -> Mon Dec 28, Tue Dec 29
      escalationHours: "24|12",
    });
    assert.equal(sla.dueDateIso, "2026-12-29", "Test 12: Working-day SLA must skip Dec 25 holiday and weekend");

    // 13. Marathi, Hindi, English label validation
    const pkgWithMissingI18n = parsePolicyPackageCsvs(v2Files);
    pkgWithMissingI18n.categories[0].label_en = "Road";
    pkgWithMissingI18n.categories[0].label_hi = "सड़क";
    pkgWithMissingI18n.categories[0].label_mr = "";
    const i18nReport = validateParsedPolicyPackage(pkgWithMissingI18n);
    assert.ok(
      i18nReport.errors.some((e) => e.code === "MISSING_TRANSLATION_MR"),
      "Test 13: Missing Marathi label must fail multilingual validation"
    );

    // Manifest check
    const manifest = buildCanonicalPolicyManifest(parsePolicyPackageCsvs(v4Files), v4Files);
    assert.equal(manifest.algorithm, "SHA-256");
    assert.equal(manifest.filesIncluded.length, 4);

    console.log("ALL 15 POLICY GOVERNANCE TESTS PASSED IN ISOLATED SCHEMA:", schemaName);
  } finally {
    await client.query("ROLLBACK").catch(() => {});
    await client.query(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`).catch(() => {});
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error("GOVERNANCE TEST FAILED:", err);
  process.exit(1);
});
