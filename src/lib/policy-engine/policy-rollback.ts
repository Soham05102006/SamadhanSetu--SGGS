import crypto from "node:crypto";
import { getDb, type DbClient } from "@/lib/db";
import type { SessionContext } from "@/lib/types";
import { invalidatePolicyCaches } from "./policy-cache";
import { loadPolicySnapshotByVersion } from "./policy-version-service";

export interface PolicyRollbackResult {
  rolledBack: boolean;
  fromVersionId: string | null;
  restoredVersionId: string;
  restoredAt: string;
}

/**
 * Atomically rolls back to a previously validated policy snapshot.
 * Preserves all activation logs, historical policy versions, and existing grievances.
 */
export async function rollbackPolicyVersion(
  targetVersionId: string,
  session: SessionContext,
  reason?: string,
  dbOverride?: DbClient
): Promise<PolicyRollbackResult> {
  if (session.role !== "ADMIN") {
    throw new Error("Forbidden: ADMIN role required to roll back policy versions.");
  }

  const db = dbOverride ?? (await getDb());
  const nowIso = new Date().toISOString();

  const result = await db.transaction(async (tx) => {
    await tx.get("SELECT pg_advisory_xact_lock(810202602) as locked");

    const target = await loadPolicySnapshotByVersion(targetVersionId, tx);
    if (!target) {
      throw new Error(`Rollback target "${targetVersionId}" not found.`);
    }
    if (target.version.validation_status !== "VALID") {
      throw new Error(`Rollback target "${targetVersionId}" is not VALID and cannot be restored.`);
    }

    const currentActive = await tx
      .prepare("SELECT version_id FROM policy_versions WHERE status = 'ACTIVE' LIMIT 1")
      .get<{ version_id: string }>();
    const fromId = currentActive?.version_id ?? null;

    if (fromId === targetVersionId) {
      throw new Error(`Policy version "${targetVersionId}" is already active.`);
    }

    for (const d of target.departments) {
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

    for (const c of target.categories) {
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

    if (fromId) {
      await tx.run(
        `UPDATE policy_versions
         SET status = 'ROLLED_BACK', rolled_back_by = ?, rolled_back_at = ?, rollback_reason = ?
         WHERE version_id = ? AND status = 'ACTIVE'`,
        session.userId ?? session.actorName,
        nowIso,
        reason?.trim() || "Manual rollback",
        fromId
      );
    }

    await tx.run(
      `UPDATE policy_versions
       SET status = 'ACTIVE', activated_at = ?, previous_active_version_id = ?
       WHERE version_id = ?`,
      nowIso,
      fromId,
      targetVersionId
    );

    await tx.run(
      `INSERT INTO policy_activation_logs (
        log_id, action_type, from_version_id, to_version_id, actor_user_id, actor_name, summary, details_json, created_at
      ) VALUES (?, 'ROLLBACK', ?, ?, ?, ?, ?, ?, ?)`,
      `PLOG-${crypto.randomUUID().slice(0, 10).toUpperCase()}`,
      fromId,
      targetVersionId,
      session.userId ?? null,
      session.actorName,
      `Rolled back policy from ${fromId ?? "NONE"} to ${targetVersionId}.${reason ? ` Reason: ${reason}` : ""}`,
      JSON.stringify({ reason: reason ?? null, checksum: target.version.checksum }),
      nowIso
    );

    return {
      rolledBack: true,
      fromVersionId: fromId,
      restoredVersionId: targetVersionId,
      restoredAt: nowIso,
    };
  });

  invalidatePolicyCaches();
  return result;
}

export async function rollbackToPreviousActiveVersion(
  session: SessionContext,
  reason?: string,
  dbOverride?: DbClient
): Promise<PolicyRollbackResult> {
  const db = dbOverride ?? (await getDb());
  const currentActive = await db
    .prepare("SELECT version_id, previous_active_version_id FROM policy_versions WHERE status = 'ACTIVE' LIMIT 1")
    .get<{ version_id: string; previous_active_version_id: string | null }>();
  if (!currentActive?.previous_active_version_id) {
    throw new Error("No immediately previous active policy version recorded for rollback.");
  }
  return rollbackPolicyVersion(currentActive.previous_active_version_id, session, reason, db);
}
