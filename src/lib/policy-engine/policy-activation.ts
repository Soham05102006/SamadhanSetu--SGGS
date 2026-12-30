import crypto from "node:crypto";
import { getDb, type DbClient } from "@/lib/db";
import type { SessionContext } from "@/lib/types";
import { invalidatePolicyCaches } from "./policy-cache";
import type { PolicyValidationReport } from "./policy-types";
import { validateParsedPolicyPackage } from "./policy-validator";
import { loadPolicySnapshotByVersion } from "./policy-version-service";

export interface PolicyActivationResult {
  activated: boolean;
  alreadyActive: boolean;
  previousVersionId: string | null;
  activeVersionId: string;
  activatedAt: string;
}

/**
 * Atomically activates a validated policy version under a PostgreSQL transaction + advisory lock.
 * - Rejects unvalidated or invalid snapshots without changing the active version.
 * - Syncs `departments` and `categories` lookup tables via non-destructive upserts.
 * - Preserves all existing grievance records, original submission dates, deadlines, and escalation history.
 */
export async function activatePolicyVersion(
  versionId: string,
  session: SessionContext,
  dbOverride?: DbClient,
  activationReason?: string
): Promise<PolicyActivationResult> {
  if (session.role !== "ADMIN") {
    throw new Error("Forbidden: ADMIN role required to activate policy versions.");
  }

  const db = dbOverride ?? (await getDb());
  const nowIso = new Date().toISOString();

  const result = await db.transaction(async (tx) => {
    // Serialize concurrent policy activation/rollback attempts
    await tx.get("SELECT pg_advisory_xact_lock(810202602) as locked");

    const snapshot = await loadPolicySnapshotByVersion(versionId, tx);
    if (!snapshot) {
      throw new Error(`Policy version "${versionId}" not found.`);
    }

    if (snapshot.version.status === "ACTIVE") {
      return {
        activated: true,
        alreadyActive: true,
        previousVersionId: snapshot.version.previous_active_version_id,
        activeVersionId: versionId,
        activatedAt: snapshot.version.activated_at ?? nowIso,
      };
    }

    if (snapshot.version.validation_status !== "VALID") {
      throw new Error(
        `Policy version "${versionId}" has validation status ${snapshot.version.validation_status} and cannot be activated.`
      );
    }

    if (
      snapshot.version.risk_level === "CRITICAL" &&
      snapshot.version.approval_status !== "APPROVED"
    ) {
      throw new Error(
        `Policy version "${versionId}" has CRITICAL risk and requires explicit APPROVED status before activation.`
      );
    }

    // Re-validate snapshot integrity right before activation
    const recheck: PolicyValidationReport = validateParsedPolicyPackage({
      departments: snapshot.departments,
      categories: snapshot.categories,
      localRules: snapshot.localRules,
      fields: snapshot.fields,
      parseIssues: [],
    });
    if (!recheck.valid) {
      await tx.run(
        `UPDATE policy_versions SET validation_status = 'INVALID', status = 'INVALID', validation_report_json = ? WHERE version_id = ?`,
        JSON.stringify(recheck),
        versionId
      );
      throw new Error(
        `Policy version "${versionId}" failed pre-activation integrity check (${recheck.errors.length} error(s)).`
      );
    }

    const currentActive = await tx
      .prepare("SELECT version_id FROM policy_versions WHERE status = 'ACTIVE' LIMIT 1")
      .get<{ version_id: string }>();
    const prevId = currentActive?.version_id ?? null;

    // Non-destructive upsert into live departments & categories lookup tables
    for (const d of snapshot.departments) {
      await tx.run(
        `INSERT INTO departments (
          department_id, department_name, service_scope, jurisdiction_type,
          jurisdiction_mapping, contact_email_demo, contact_channel, mock_webhook_id,
          is_real_contact, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (department_id) DO UPDATE SET
          department_name = EXCLUDED.department_name,
          service_scope = EXCLUDED.service_scope,
          jurisdiction_type = EXCLUDED.jurisdiction_type,
          jurisdiction_mapping = EXCLUDED.jurisdiction_mapping,
          contact_email_demo = EXCLUDED.contact_email_demo,
          contact_channel = EXCLUDED.contact_channel,
          mock_webhook_id = EXCLUDED.mock_webhook_id,
          is_real_contact = EXCLUDED.is_real_contact,
          notes = EXCLUDED.notes`,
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

    for (const c of snapshot.categories) {
      await tx.run(
        `INSERT INTO categories (
          category_id, category, subcategory, responsible_department_id,
          responsible_department, default_assignee, sla_days, sensitive,
          identity_hiding, default_priority, auto_resolution_allowed, policy_note
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (category_id) DO UPDATE SET
          category = EXCLUDED.category,
          subcategory = EXCLUDED.subcategory,
          responsible_department_id = EXCLUDED.responsible_department_id,
          responsible_department = EXCLUDED.responsible_department,
          default_assignee = EXCLUDED.default_assignee,
          sla_days = EXCLUDED.sla_days,
          sensitive = EXCLUDED.sensitive,
          identity_hiding = EXCLUDED.identity_hiding,
          default_priority = EXCLUDED.default_priority,
          auto_resolution_allowed = EXCLUDED.auto_resolution_allowed,
          policy_note = EXCLUDED.policy_note`,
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
        c.policy_note
      );
    }

    if (prevId) {
      await tx.run(
        "UPDATE policy_versions SET status = 'ARCHIVED' WHERE version_id = ? AND status = 'ACTIVE'",
        prevId
      );
    }

    await tx.run(
      `UPDATE policy_versions
       SET status = 'ACTIVE', activated_at = ?, activated_by = ?, activation_reason = ?, previous_active_version_id = ?
       WHERE version_id = ?`,
      nowIso,
      session.userId ?? session.actorName,
      (activationReason ?? "").trim(),
      prevId,
      versionId
    );

    await tx.run(
      `INSERT INTO policy_activation_logs (
        log_id, action_type, from_version_id, to_version_id, actor_user_id, actor_name, summary, details_json, created_at
      ) VALUES (?, 'ACTIVATE', ?, ?, ?, ?, ?, ?, ?)`,
      `PLOG-${crypto.randomUUID().slice(0, 10).toUpperCase()}`,
      prevId,
      versionId,
      session.userId ?? null,
      session.actorName,
      `Activated policy ${versionId}${prevId ? ` (replacing ${prevId})` : ""}${activationReason ? `: ${activationReason.trim()}` : ""}.`,
      JSON.stringify({
        checksum: snapshot.version.checksum,
        riskLevel: snapshot.version.risk_level ?? "LOW",
        approvalStatus: snapshot.version.approval_status ?? "NOT_REQUIRED",
        activationReason: (activationReason ?? "").trim(),
        departments: snapshot.departments.length,
        categories: snapshot.categories.length,
        localRules: snapshot.localRules.length,
        fields: snapshot.fields.length,
      }),
      nowIso
    );

    return {
      activated: true,
      alreadyActive: false,
      previousVersionId: prevId,
      activeVersionId: versionId,
      activatedAt: nowIso,
    };
  });

  if (!result.alreadyActive) {
    invalidatePolicyCaches();
  }
  return result;
}
