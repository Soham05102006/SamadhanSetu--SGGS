import crypto from "node:crypto";
import { getDb, type DbClient } from "@/lib/db";
import type { SessionContext } from "@/lib/types";
import { getCachedActivePolicy } from "./policy-cache";
import { computeDetailedPolicyDiff } from "./policy-diff";
import { buildCanonicalPolicyManifest } from "./policy-manifest";
import { parsePolicyPackageCsvs } from "./policy-parser";
import type {
  ActivePolicySnapshot,
  DetailedPolicyDiff,
  PolicyActivationLogRecord,
  PolicyCategoryInput,
  PolicyDepartmentInput,
  PolicyEvidenceMode,
  PolicyFieldInput,
  PolicyFieldType,
  PolicyLocalRuleInput,
  PolicyManifest,
  PolicyPackageRawFiles,
  PolicyRiskSummary,
  PolicyValidationReport,
  PolicyVersionRecord,
} from "./policy-types";
import { validateParsedPolicyPackage } from "./policy-validator";

export function computePolicyChecksum(files: PolicyPackageRawFiles): string {
  const parsed = parsePolicyPackageCsvs(files);
  return buildCanonicalPolicyManifest(parsed, files).packageHash;
}

function mapVersionRow(row: Record<string, unknown>): PolicyVersionRecord {
  let report: PolicyValidationReport = {
    valid: false,
    errors: [],
    warnings: [],
    infos: [],
    summary: { departmentsCount: 0, categoriesCount: 0, localRulesCount: 0, fieldsCount: 0 },
  };
  try {
    const parsed = JSON.parse(String(row.validation_report_json || "{}"));
    if (parsed && typeof parsed === "object") {
      report = {
        valid: Boolean(parsed.valid),
        errors: Array.isArray(parsed.errors) ? parsed.errors : [],
        warnings: Array.isArray(parsed.warnings) ? parsed.warnings : [],
        infos: Array.isArray(parsed.infos) ? parsed.infos : [],
        summary: parsed.summary ?? report.summary,
      };
    }
  } catch {
    // keep default empty report
  }
  let manifest: PolicyManifest | null = null;
  try {
    const parsedManifest = JSON.parse(String(row.manifest_json || "{}"));
    if (parsedManifest && parsedManifest.packageHash) {
      manifest = parsedManifest as PolicyManifest;
    }
  } catch {
    // ignore
  }
  let fileHashes: Record<string, string> | undefined;
  try {
    const parsedHashes = JSON.parse(String(row.file_hashes_json || "{}"));
    if (parsedHashes && typeof parsedHashes === "object" && Object.keys(parsedHashes).length > 0) {
      fileHashes = parsedHashes as Record<string, string>;
    }
  } catch {
    // ignore
  }
  let riskSummary: PolicyRiskSummary | null = null;
  try {
    const parsedRisk = JSON.parse(String(row.risk_summary_json || "{}"));
    if (parsedRisk && parsedRisk.level) {
      riskSummary = parsedRisk as PolicyRiskSummary;
    }
  } catch {
    // ignore
  }
  return {
    version_id: String(row.version_id),
    version_name: String(row.version_name),
    description: String(row.description ?? ""),
    status: String(row.status) as PolicyVersionRecord["status"],
    validation_status: String(row.validation_status) as PolicyVersionRecord["validation_status"],
    validation_report: report,
    checksum: String(row.checksum ?? ""),
    manifest,
    file_hashes: fileHashes,
    risk_level: (row.risk_level ? String(row.risk_level) : "LOW") as PolicyVersionRecord["risk_level"],
    risk_summary: riskSummary,
    approval_status: (row.approval_status
      ? String(row.approval_status)
      : "NOT_REQUIRED") as PolicyVersionRecord["approval_status"],
    approved_by: row.approved_by ? String(row.approved_by) : null,
    approved_at: row.approved_at ? String(row.approved_at) : null,
    approval_comment: row.approval_comment ? String(row.approval_comment) : null,
    uploaded_by: row.uploaded_by ? String(row.uploaded_by) : null,
    created_at: String(row.created_at),
    activated_at: row.activated_at ? String(row.activated_at) : null,
    activated_by: row.activated_by ? String(row.activated_by) : null,
    activation_reason: row.activation_reason ? String(row.activation_reason) : null,
    scheduled_for: row.scheduled_for ? String(row.scheduled_for) : null,
    scheduled_by: row.scheduled_by ? String(row.scheduled_by) : null,
    rolled_back_by: row.rolled_back_by ? String(row.rolled_back_by) : null,
    rolled_back_at: row.rolled_back_at ? String(row.rolled_back_at) : null,
    rollback_reason: row.rollback_reason ? String(row.rollback_reason) : null,
    rollout_mode: (row.rollout_mode ? String(row.rollout_mode) : "FULL") as PolicyVersionRecord["rollout_mode"],
    rollout_percentage: row.rollout_percentage !== undefined ? Number(row.rollout_percentage) : 100,
    auto_rollback_threshold:
      row.auto_rollback_threshold !== null && row.auto_rollback_threshold !== undefined
        ? Number(row.auto_rollback_threshold)
        : null,
    environment: row.environment ? String(row.environment) : "STAGING",
    previous_active_version_id: row.previous_active_version_id
      ? String(row.previous_active_version_id)
      : null,
  };
}

export async function listPolicyVersions(dbOverride?: DbClient): Promise<PolicyVersionRecord[]> {
  const db = dbOverride ?? (await getDb());
  const rows = await db
    .prepare("SELECT * FROM policy_versions ORDER BY created_at DESC, version_id DESC")
    .all<Record<string, unknown>>();
  const mapped = rows.map(mapVersionRow);
  const byChecksum = new Map<string, string[]>();
  for (const v of mapped) {
    if (!v.checksum) continue;
    const list = byChecksum.get(v.checksum) ?? [];
    list.push(v.version_id);
    byChecksum.set(v.checksum, list);
  }
  return mapped.map((v) => ({
    ...v,
    duplicate_of_version_ids: (byChecksum.get(v.checksum) ?? []).filter((id) => id !== v.version_id),
  }));
}

export async function getPolicyActivationLogs(
  limit = 50,
  dbOverride?: DbClient
): Promise<PolicyActivationLogRecord[]> {
  const db = dbOverride ?? (await getDb());
  const safeLimit = Math.min(200, Math.max(1, limit));
  const rows = await db
    .prepare("SELECT * FROM policy_activation_logs ORDER BY created_at DESC LIMIT ?")
    .all<Record<string, unknown>>(safeLimit);
  return rows.map((r) => ({
    log_id: String(r.log_id),
    action_type: String(r.action_type),
    from_version_id: r.from_version_id ? String(r.from_version_id) : null,
    to_version_id: String(r.to_version_id),
    actor_user_id: r.actor_user_id ? String(r.actor_user_id) : null,
    actor_name: String(r.actor_name),
    summary: String(r.summary),
    details_json: String(r.details_json ?? "{}"),
    created_at: String(r.created_at),
  }));
}

export async function loadPolicySnapshotByVersion(
  versionId: string,
  dbOverride?: DbClient
): Promise<ActivePolicySnapshot | null> {
  const db = dbOverride ?? (await getDb());
  const vRow = await db
    .prepare("SELECT * FROM policy_versions WHERE version_id = ? LIMIT 1")
    .get<Record<string, unknown>>(versionId);
  if (!vRow) return null;

  const [deptRows, catRows, fieldRows, ruleRows] = await Promise.all([
    db
      .prepare("SELECT * FROM policy_departments WHERE version_id = ? ORDER BY department_id ASC")
      .all<Record<string, unknown>>(versionId),
    db
      .prepare("SELECT * FROM policy_categories WHERE version_id = ? ORDER BY category_id ASC")
      .all<Record<string, unknown>>(versionId),
    db
      .prepare("SELECT * FROM policy_fields WHERE version_id = ? ORDER BY sort_order ASC, field_id ASC")
      .all<Record<string, unknown>>(versionId),
    db
      .prepare("SELECT * FROM policy_local_rules WHERE version_id = ? ORDER BY category_id ASC, taluka ASC")
      .all<Record<string, unknown>>(versionId),
  ]);

  const departments: PolicyDepartmentInput[] = deptRows.map((d) => ({
    department_id: String(d.department_id),
    department_name: String(d.department_name),
    service_scope: String(d.service_scope),
    jurisdiction_type: String(d.jurisdiction_type),
    jurisdiction_mapping: String(d.jurisdiction_mapping),
    contact_email_demo: String(d.contact_email_demo),
    contact_channel: String(d.contact_channel),
    mock_webhook_id: String(d.mock_webhook_id),
    is_real_contact: Boolean(d.is_real_contact),
    notes: String(d.notes ?? ""),
  }));

  const categories: PolicyCategoryInput[] = catRows.map((c) => ({
    category_id: String(c.category_id),
    category: String(c.category),
    subcategory: String(c.subcategory),
    responsible_department_id: String(c.responsible_department_id),
    responsible_department: String(c.responsible_department),
    default_assignee: String(c.default_assignee),
    sla_days: Number(c.sla_days),
    sensitive: Boolean(c.sensitive),
    identity_hiding: Boolean(c.identity_hiding),
    default_priority: String(c.default_priority) as PolicyCategoryInput["default_priority"],
    auto_resolution_allowed: Boolean(c.auto_resolution_allowed),
    policy_note: String(c.policy_note ?? ""),
    required_fields: String(c.required_fields ?? "")
      .split("|")
      .map((s) => s.trim())
      .filter(Boolean),
    evidence_mode: (String(c.evidence_mode || "standard") as PolicyEvidenceMode),
    escalation_hours: String(c.escalation_hours || "24|12"),
  }));

  const fields: PolicyFieldInput[] = fieldRows.map((f) => ({
    field_id: String(f.field_id),
    prompt: String(f.prompt),
    type: String(f.field_type) as PolicyFieldType,
    constraint: String(f.field_constraint ?? ""),
    sort_order: Number(f.sort_order ?? 0),
  }));

  const localRules: PolicyLocalRuleInput[] = ruleRows.map((r) => ({
    category_id: String(r.category_id),
    taluka: String(r.taluka),
    department_id: String(r.department_id),
    sla_days: Number(r.sla_days),
    require_review: Boolean(r.require_review),
  }));

  return {
    version: mapVersionRow(vRow),
    departments,
    categories,
    fields,
    localRules,
  };
}

export async function getActivePolicySnapshot(
  dbOverride?: DbClient
): Promise<ActivePolicySnapshot | null> {
  if (dbOverride) {
    const activeRow = await dbOverride
      .prepare("SELECT version_id FROM policy_versions WHERE status = 'ACTIVE' ORDER BY activated_at DESC LIMIT 1")
      .get<{ version_id: string }>();
    if (!activeRow) return null;
    return loadPolicySnapshotByVersion(activeRow.version_id, dbOverride);
  }
  return getCachedActivePolicy(async () => {
    const db = await getDb();
    const activeRow = await db
      .prepare("SELECT version_id FROM policy_versions WHERE status = 'ACTIVE' ORDER BY activated_at DESC LIMIT 1")
      .get<{ version_id: string }>();
    if (!activeRow) return null;
    return loadPolicySnapshotByVersion(activeRow.version_id, db);
  });
}

export async function uploadAndValidatePolicyVersion(
  input: {
    versionId: string;
    versionName: string;
    description?: string;
    files: PolicyPackageRawFiles;
    session: SessionContext;
  },
  dbOverride?: DbClient
): Promise<{
  version: PolicyVersionRecord;
  report: PolicyValidationReport;
}> {
  const versionId = input.versionId.trim();
  if (!/^[A-Za-z0-9._-]{2,40}$/.test(versionId)) {
    throw new Error("Invalid versionId. Use 2-40 alphanumeric, dot, underscore, or dash characters.");
  }

  const db = dbOverride ?? (await getDb());
  const existing = await db
    .prepare("SELECT version_id FROM policy_versions WHERE version_id = ? LIMIT 1")
    .get<{ version_id: string }>(versionId);
  if (existing) {
    throw new Error(`Policy version "${versionId}" already exists. Historical versions are immutable.`);
  }

  const parsed = parsePolicyPackageCsvs(input.files);
  const report = validateParsedPolicyPackage(parsed);
  const manifest = buildCanonicalPolicyManifest(parsed, input.files);
  const checksum = manifest.packageHash;
  const nowIso = new Date().toISOString();
  // Uploading always creates a DRAFT (or INVALID if semantic/structural errors exist)
  const status = report.valid ? "DRAFT" : "INVALID";
  const validationStatus = report.valid ? "VALID" : "INVALID";
  const currentActive = await getActivePolicySnapshot(db);
  const draftSnapshot: ActivePolicySnapshot = {
    version: {
      version_id: versionId,
      version_name: input.versionName.trim() || versionId,
      description: input.description?.trim() || "",
      status,
      validation_status: validationStatus,
      validation_report: report,
      checksum,
      manifest,
      file_hashes: manifest.fileHashes,
      uploaded_by: input.session.userId ?? input.session.actorName,
      created_at: nowIso,
      activated_at: null,
      previous_active_version_id: null,
    },
    departments: parsed.departments,
    categories: parsed.categories,
    fields: parsed.fields,
    localRules: parsed.localRules,
  };
  const diffAgainstActive = computeDetailedPolicyDiff(draftSnapshot, currentActive);
  const riskSummary = diffAgainstActive.riskSummary;
  const approvalStatus = riskSummary.requiresApproval ? "PENDING" : "NOT_REQUIRED";
  const environment = process.env.NODE_ENV === "production" && process.env.POLICY_ENV === "PRODUCTION"
    ? "PRODUCTION"
    : "STAGING";

  const duplicateRows = await db
    .prepare("SELECT version_id FROM policy_versions WHERE checksum = ?")
    .all<{ version_id: string }>(checksum);
  const duplicateIds = duplicateRows.map((r) => r.version_id);
  if (duplicateIds.length > 0) {
    report.warnings.push({
      severity: "warning",
      file: "manifest",
      row: null,
      code: "DUPLICATE_CONTENT_CHECKSUM",
      message: `Identical canonical SHA-256 content already exists in version(s): ${duplicateIds.join(", ")}.`,
      suggestion: "Verify whether you intended to upload an unchanged policy package.",
    });
  }

  await db.transaction(async (tx) => {
    await tx.run(
      `INSERT INTO policy_versions (
        version_id, version_name, description, status, validation_status,
        validation_report_json, checksum, manifest_json, file_hashes_json,
        risk_level, risk_summary_json, approval_status, environment,
        uploaded_by, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      versionId,
      input.versionName.trim() || versionId,
      input.description?.trim() || "",
      status,
      validationStatus,
      JSON.stringify(report),
      checksum,
      JSON.stringify(manifest),
      JSON.stringify(manifest.fileHashes),
      riskSummary.level,
      JSON.stringify(riskSummary),
      approvalStatus,
      environment,
      input.session.userId ?? input.session.actorName,
      nowIso
    );

    if (report.valid) {
      for (const d of parsed.departments) {
        await tx.run(
          `INSERT INTO policy_departments (
            version_id, department_id, department_name, service_scope, jurisdiction_type,
            jurisdiction_mapping, contact_email_demo, contact_channel, mock_webhook_id, is_real_contact, notes
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          versionId,
          d.department_id,
          d.department_name,
          d.service_scope,
          d.jurisdiction_type,
          d.jurisdiction_mapping,
          d.contact_email_demo,
          d.contact_channel,
          d.mock_webhook_id,
          d.is_real_contact ? 1 : 0,
          d.notes
        );
      }

      for (const c of parsed.categories) {
        await tx.run(
          `INSERT INTO policy_categories (
            version_id, category_id, category, subcategory, responsible_department_id,
            responsible_department, default_assignee, sla_days, sensitive, identity_hiding,
            default_priority, auto_resolution_allowed, policy_note, required_fields, evidence_mode, escalation_hours
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          versionId,
          c.category_id,
          c.category,
          c.subcategory,
          c.responsible_department_id,
          c.responsible_department,
          c.default_assignee,
          c.sla_days,
          c.sensitive ? 1 : 0,
          c.identity_hiding ? 1 : 0,
          c.default_priority,
          c.auto_resolution_allowed ? 1 : 0,
          c.policy_note,
          c.required_fields.join("|"),
          c.evidence_mode,
          c.escalation_hours
        );
      }

      for (const f of parsed.fields) {
        await tx.run(
          `INSERT INTO policy_fields (
            version_id, field_id, prompt, field_type, field_constraint, sort_order
          ) VALUES (?, ?, ?, ?, ?, ?)`,
          versionId,
          f.field_id,
          f.prompt,
          f.type,
          f.constraint,
          f.sort_order
        );
      }

      for (const r of parsed.localRules) {
        await tx.run(
          `INSERT INTO policy_local_rules (
            version_id, category_id, taluka, department_id, sla_days, require_review
          ) VALUES (?, ?, ?, ?, ?, ?)`,
          versionId,
          r.category_id,
          r.taluka,
          r.department_id,
          r.sla_days,
          r.require_review ? 1 : 0
        );
      }
    }

    await tx.run(
      `INSERT INTO policy_activation_logs (
        log_id, action_type, from_version_id, to_version_id, actor_user_id, actor_name, summary, details_json, created_at
      ) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?)`,
      `PLOG-${crypto.randomUUID().slice(0, 10).toUpperCase()}`,
      report.valid ? "UPLOAD_VALIDATED" : "UPLOAD_REJECTED",
      versionId,
      input.session.userId ?? null,
      input.session.actorName,
      report.valid
        ? `Uploaded and validated policy ${versionId} (${report.summary.categoriesCount} categories, ${report.summary.localRulesCount} local rules, ${report.summary.fieldsCount} fields).`
        : `Rejected policy ${versionId} with ${report.errors.length} validation error(s).`,
      JSON.stringify({ checksum, errorCount: report.errors.length }),
      nowIso
    );
  });

  const saved = await db
    .prepare("SELECT * FROM policy_versions WHERE version_id = ? LIMIT 1")
    .get<Record<string, unknown>>(versionId);

  return {
    version: mapVersionRow(saved!),
    report,
  };
}

export async function previewPolicyDiff(
  newVersionId: string,
  oldVersionId?: string | null,
  dbOverride?: DbClient
): Promise<DetailedPolicyDiff & {
  currentVersionId: string | null;
  targetVersionId: string;
  validationStatus: string;
  countsSummary: {
    departments: number;
    categories: number;
    localRules: number;
    fields: number;
  };
  addedCategoriesCount: number;
  changedCategoriesCount: number;
  addedFieldsCount: number;
  sampleChanges: Array<{
    category_id: string;
    subcategory: string;
    prevDepartment: string;
    nextDepartment: string;
    prevSlaDays: number;
    nextSlaDays: number;
    prevEvidenceMode: string;
    nextEvidenceMode: string;
  }>;
  addedFields: Array<{
    field_id: string;
    prompt: string;
    type: string;
    constraint: string;
  }>;
}> {
  const db = dbOverride ?? (await getDb());
  const [baseline, target] = await Promise.all([
    oldVersionId ? loadPolicySnapshotByVersion(oldVersionId, db) : getActivePolicySnapshot(db),
    loadPolicySnapshotByVersion(newVersionId, db),
  ]);
  if (!target) throw new Error(`Policy version "${newVersionId}" not found.`);

  const detailed = computeDetailedPolicyDiff(target, baseline);
  const curCatMap = new Map((baseline?.categories ?? []).map((c) => [c.category_id, c]));
  const curFieldSet = new Set((baseline?.fields ?? []).map((f) => f.field_id));

  const addedCategories = target.categories.filter((c) => !curCatMap.has(c.category_id));
  const changedCategories = target.categories
    .filter((c) => {
      const prev = curCatMap.get(c.category_id);
      if (!prev) return false;
      return (
        prev.responsible_department_id !== c.responsible_department_id ||
        prev.sla_days !== c.sla_days ||
        prev.evidence_mode !== c.evidence_mode ||
        prev.escalation_hours !== c.escalation_hours ||
        prev.required_fields.join("|") !== c.required_fields.join("|")
      );
    })
    .map((c) => {
      const prev = curCatMap.get(c.category_id)!;
      return {
        category_id: c.category_id,
        subcategory: c.subcategory,
        prevDepartment: prev.responsible_department_id,
        nextDepartment: c.responsible_department_id,
        prevSlaDays: prev.sla_days,
        nextSlaDays: c.sla_days,
        prevEvidenceMode: prev.evidence_mode,
        nextEvidenceMode: c.evidence_mode,
      };
    });

  const addedFields = target.fields.filter((f) => !curFieldSet.has(f.field_id));

  return {
    ...detailed,
    currentVersionId: baseline?.version.version_id ?? null,
    targetVersionId: target.version.version_id,
    validationStatus: target.version.validation_status,
    countsSummary: {
      departments: target.departments.length,
      categories: target.categories.length,
      localRules: target.localRules.length,
      fields: target.fields.length,
    },
    addedCategoriesCount: addedCategories.length,
    changedCategoriesCount: changedCategories.length,
    addedFieldsCount: addedFields.length,
    sampleChanges: changedCategories.slice(0, 15),
    addedFields,
  };
}
