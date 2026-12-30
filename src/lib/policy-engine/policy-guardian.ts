import crypto from "node:crypto";
import { getDb, type DbClient } from "@/lib/db";
import type { SessionContext } from "@/lib/types";
import { invalidatePolicyCaches } from "./policy-cache";
import { computePolicyMonitoringMetrics, type PolicyHealthMetrics } from "./policy-monitoring";
import { loadPolicySnapshotByVersion } from "./policy-version-service";

export interface PolicyGuardianConfig {
  autoRollbackEnabled: boolean;
  emergencyDisabled: boolean;
  observationWindowHours: number;
  minSampleSize: number;
  maxOverrideRate: number;
  maxSlaBreachRate: number;
  maxReopenRate: number;
  updatedBy: string | null;
  updatedAt: string | null;
}

export interface GuardianEvaluationResult {
  status:
    | "HEALTHY"
    | "DEGRADED_ALERT_ONLY"
    | "AUTO_ROLLED_BACK"
    | "INSUFFICIENT_DATA"
    | "EMERGENCY_DISABLED"
    | "NO_ROLLBACK_TARGET";
  activeVersionId: string | null;
  previousVersionId: string | null;
  sampleSize: number;
  requiredSampleSize: number;
  observationWindowHours: number;
  hoursSinceActivation: number;
  degradationReasons: string[];
  activeMetrics: PolicyHealthMetrics | null;
  previousMetrics: PolicyHealthMetrics | null;
  rollbackExecuted: boolean;
  restoredVersionId: string | null;
  schedulingNote: string;
  evaluatedAt: string;
}

const GUARDIAN_SETTING_KEY = "policy_guardian_config";

const DEFAULT_GUARDIAN_CONFIG: PolicyGuardianConfig = {
  autoRollbackEnabled: false,
  emergencyDisabled: false,
  observationWindowHours: 24,
  minSampleSize: 20,
  maxOverrideRate: 0.2,
  maxSlaBreachRate: 0.25,
  maxReopenRate: 0.15,
  updatedBy: null,
  updatedAt: null,
};

function assertAdmin(session: SessionContext) {
  if (!session.isAuthenticated || session.role !== "ADMIN") {
    throw new Error("Forbidden: ADMIN role required for Policy Safety Guardian.");
  }
}

export async function getGuardianConfig(
  session: SessionContext,
  dbOverride?: DbClient
): Promise<PolicyGuardianConfig> {
  assertAdmin(session);
  const db = dbOverride ?? (await getDb());
  const row = await db
    .prepare("SELECT setting_value FROM system_settings WHERE setting_key = ? LIMIT 1")
    .get<{ setting_value: string }>(GUARDIAN_SETTING_KEY)
    .catch(() => undefined);

  if (!row?.setting_value) return { ...DEFAULT_GUARDIAN_CONFIG };
  try {
    const parsed = JSON.parse(row.setting_value);
    return {
      ...DEFAULT_GUARDIAN_CONFIG,
      ...parsed,
      autoRollbackEnabled: Boolean(parsed.autoRollbackEnabled),
      emergencyDisabled: Boolean(parsed.emergencyDisabled),
    };
  } catch {
    return { ...DEFAULT_GUARDIAN_CONFIG };
  }
}

export async function updateGuardianConfig(
  patch: Partial<Omit<PolicyGuardianConfig, "updatedBy" | "updatedAt">>,
  session: SessionContext,
  dbOverride?: DbClient
): Promise<PolicyGuardianConfig> {
  assertAdmin(session);
  const db = dbOverride ?? (await getDb());
  const current = await getGuardianConfig(session, db);

  const next: PolicyGuardianConfig = {
    autoRollbackEnabled:
      patch.autoRollbackEnabled !== undefined
        ? Boolean(patch.autoRollbackEnabled)
        : current.autoRollbackEnabled,
    emergencyDisabled:
      patch.emergencyDisabled !== undefined
        ? Boolean(patch.emergencyDisabled)
        : current.emergencyDisabled,
    observationWindowHours: Math.max(
      1,
      Math.min(720, Math.round(Number(patch.observationWindowHours ?? current.observationWindowHours)))
    ),
    minSampleSize: Math.max(
      5,
      Math.min(1000, Math.round(Number(patch.minSampleSize ?? current.minSampleSize)))
    ),
    maxOverrideRate: Math.max(
      0.05,
      Math.min(0.9, Number(patch.maxOverrideRate ?? current.maxOverrideRate))
    ),
    maxSlaBreachRate: Math.max(
      0.05,
      Math.min(0.9, Number(patch.maxSlaBreachRate ?? current.maxSlaBreachRate))
    ),
    maxReopenRate: Math.max(
      0.05,
      Math.min(0.9, Number(patch.maxReopenRate ?? current.maxReopenRate))
    ),
    updatedBy: session.userId ?? session.actorName,
    updatedAt: new Date().toISOString(),
  };

  if (next.emergencyDisabled) {
    next.autoRollbackEnabled = false;
  }

  const nowIso = next.updatedAt!;
  await db.transaction(async (tx) => {
    await tx.run(
      `INSERT INTO system_settings (setting_key, setting_value, category, description, updated_by, updated_at)
       VALUES (?, ?, 'POLICY_GOVERNANCE', 'Policy Safety Guardian thresholds and opt-in auto-rollback config', ?, ?)
       ON CONFLICT (setting_key) DO UPDATE SET
         setting_value = EXCLUDED.setting_value,
         updated_by = EXCLUDED.updated_by,
         updated_at = EXCLUDED.updated_at`,
      GUARDIAN_SETTING_KEY,
      JSON.stringify(next),
      next.updatedBy,
      nowIso
    );

    await tx.run(
      `INSERT INTO policy_activation_logs (
        log_id, action_type, from_version_id, to_version_id, actor_user_id, actor_name, summary, details_json, created_at
      ) VALUES (?, ?, NULL, 'GUARDIAN', ?, ?, ?, ?, ?)`,
      `PLOG-${crypto.randomUUID().slice(0, 10).toUpperCase()}`,
      next.emergencyDisabled ? "GUARDIAN_EMERGENCY_DISABLE" : "GUARDIAN_CONFIG_UPDATED",
      session.userId ?? null,
      session.actorName,
      next.emergencyDisabled
        ? "Emergency-disabled Policy Safety Guardian auto-rollback."
        : `Updated Policy Safety Guardian (autoRollback=${next.autoRollbackEnabled}, minSample=${next.minSampleSize}, window=${next.observationWindowHours}h).`,
      JSON.stringify(next),
      nowIso
    );
  });

  return next;
}

/**
 * Evaluates active policy health under advisory lock 810202602.
 * Never triggers automatic rollback on insufficient data, when disabled, or without explicit opt-in.
 */
export async function evaluatePolicyGuardian(
  session: SessionContext,
  dbOverride?: DbClient
): Promise<GuardianEvaluationResult> {
  assertAdmin(session);
  const db = dbOverride ?? (await getDb());
  const nowIso = new Date().toISOString();
  const schedulingNote =
    "Guardian evaluation runs on-demand or via an external scheduler/cron invoking POST /api/admin/policies (action=GUARDIAN_EVALUATE). Continuous autonomous monitoring requires an external scheduler.";

  let rolledBack = false;
  const result = await db.transaction(async (tx) => {
    await tx.get("SELECT pg_advisory_xact_lock(810202602) as locked");

    const config = await getGuardianConfig(session, tx);
    const activeRow = await tx
      .prepare(
        "SELECT version_id, activated_at, previous_active_version_id FROM policy_versions WHERE status = 'ACTIVE' LIMIT 1"
      )
      .get<{
        version_id: string;
        activated_at: string | null;
        previous_active_version_id: string | null;
      }>();

    if (!activeRow) {
      return {
        status: "NO_ROLLBACK_TARGET" as const,
        activeVersionId: null,
        previousVersionId: null,
        sampleSize: 0,
        requiredSampleSize: config.minSampleSize,
        observationWindowHours: config.observationWindowHours,
        hoursSinceActivation: 0,
        degradationReasons: [],
        activeMetrics: null,
        previousMetrics: null,
        rollbackExecuted: false,
        restoredVersionId: null,
        schedulingNote,
        evaluatedAt: nowIso,
      };
    }

    const activeId = activeRow.version_id;
    const prevId = activeRow.previous_active_version_id;
    const actMs = activeRow.activated_at ? Date.parse(activeRow.activated_at) : Date.now();
    const hoursSinceActivation = Number(
      Math.max(0, (Date.now() - actMs) / (1000 * 60 * 60)).toFixed(2)
    );

    const activeMetrics = await computePolicyMonitoringMetrics(activeId, tx);
    const prevMetrics = prevId ? await computePolicyMonitoringMetrics(prevId, tx) : null;

    if (config.emergencyDisabled) {
      return {
        status: "EMERGENCY_DISABLED" as const,
        activeVersionId: activeId,
        previousVersionId: prevId,
        sampleSize: activeMetrics.totalRouted,
        requiredSampleSize: config.minSampleSize,
        observationWindowHours: config.observationWindowHours,
        hoursSinceActivation,
        degradationReasons: ["Policy Safety Guardian is emergency-disabled."],
        activeMetrics,
        previousMetrics: prevMetrics,
        rollbackExecuted: false,
        restoredVersionId: null,
        schedulingNote,
        evaluatedAt: nowIso,
      };
    }

    if (activeMetrics.totalRouted < config.minSampleSize) {
      return {
        status: "INSUFFICIENT_DATA" as const,
        activeVersionId: activeId,
        previousVersionId: prevId,
        sampleSize: activeMetrics.totalRouted,
        requiredSampleSize: config.minSampleSize,
        observationWindowHours: config.observationWindowHours,
        hoursSinceActivation,
        degradationReasons: [
          `Sample size (${activeMetrics.totalRouted}) is below required minimum (${config.minSampleSize}).`,
        ],
        activeMetrics,
        previousMetrics: prevMetrics,
        rollbackExecuted: false,
        restoredVersionId: null,
        schedulingNote,
        evaluatedAt: nowIso,
      };
    }

    const reasons: string[] = [];
    if (activeMetrics.humanOverrideRate > config.maxOverrideRate) {
      reasons.push(
        `Wrong-department override rate ${(activeMetrics.humanOverrideRate * 100).toFixed(1)}% exceeds ${(config.maxOverrideRate * 100).toFixed(1)}%.`
      );
    }
    if (activeMetrics.slaBreachRate > config.maxSlaBreachRate) {
      reasons.push(
        `SLA breach rate ${(activeMetrics.slaBreachRate * 100).toFixed(1)}% exceeds ${(config.maxSlaBreachRate * 100).toFixed(1)}%.`
      );
    }
    if (activeMetrics.citizenAppealRate > config.maxReopenRate) {
      reasons.push(
        `Grievance reopen rate ${(activeMetrics.citizenAppealRate * 100).toFixed(1)}% exceeds ${(config.maxReopenRate * 100).toFixed(1)}%.`
      );
    }
    if (
      prevMetrics &&
      prevMetrics.totalRouted >= config.minSampleSize &&
      activeMetrics.healthScore + 15 < prevMetrics.healthScore
    ) {
      reasons.push(
        `Health score dropped from ${prevMetrics.healthScore} (${prevId}) to ${activeMetrics.healthScore} (${activeId}).`
      );
    }

    if (reasons.length === 0) {
      return {
        status: "HEALTHY" as const,
        activeVersionId: activeId,
        previousVersionId: prevId,
        sampleSize: activeMetrics.totalRouted,
        requiredSampleSize: config.minSampleSize,
        observationWindowHours: config.observationWindowHours,
        hoursSinceActivation,
        degradationReasons: [],
        activeMetrics,
        previousMetrics: prevMetrics,
        rollbackExecuted: false,
        restoredVersionId: null,
        schedulingNote,
        evaluatedAt: nowIso,
      };
    }

    await tx.run(
      `INSERT INTO policy_activation_logs (
        log_id, action_type, from_version_id, to_version_id, actor_user_id, actor_name, summary, details_json, created_at
      ) VALUES (?, 'GUARDIAN_ALERT', ?, ?, ?, ?, ?, ?, ?)`,
      `PLOG-${crypto.randomUUID().slice(0, 10).toUpperCase()}`,
      prevId,
      activeId,
      session.userId ?? null,
      "Policy Safety Guardian",
      `Safety alert on ${activeId}: ${reasons.join(" ")}`,
      JSON.stringify({ reasons, activeMetrics, previousMetrics: prevMetrics }),
      nowIso
    );

    if (!config.autoRollbackEnabled || !prevId || hoursSinceActivation > config.observationWindowHours) {
      return {
        status: prevId ? ("DEGRADED_ALERT_ONLY" as const) : ("NO_ROLLBACK_TARGET" as const),
        activeVersionId: activeId,
        previousVersionId: prevId,
        sampleSize: activeMetrics.totalRouted,
        requiredSampleSize: config.minSampleSize,
        observationWindowHours: config.observationWindowHours,
        hoursSinceActivation,
        degradationReasons: reasons,
        activeMetrics,
        previousMetrics: prevMetrics,
        rollbackExecuted: false,
        restoredVersionId: null,
        schedulingNote,
        evaluatedAt: nowIso,
      };
    }

    const prevSnap = await loadPolicySnapshotByVersion(prevId, tx);
    if (!prevSnap || prevSnap.version.validation_status !== "VALID") {
      return {
        status: "NO_ROLLBACK_TARGET" as const,
        activeVersionId: activeId,
        previousVersionId: prevId,
        sampleSize: activeMetrics.totalRouted,
        requiredSampleSize: config.minSampleSize,
        observationWindowHours: config.observationWindowHours,
        hoursSinceActivation,
        degradationReasons: reasons,
        activeMetrics,
        previousMetrics: prevMetrics,
        rollbackExecuted: false,
        restoredVersionId: null,
        schedulingNote,
        evaluatedAt: nowIso,
      };
    }

    // Perform atomic rollback inside the same advisory-locked transaction
    for (const d of prevSnap.departments) {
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

    for (const c of prevSnap.categories) {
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

    await tx.run(
      `UPDATE policy_versions
       SET status = 'ROLLED_BACK', rolled_back_by = 'POLICY_GUARDIAN', rolled_back_at = ?, rollback_reason = ?
       WHERE version_id = ? AND status = 'ACTIVE'`,
      nowIso,
      reasons.join("; "),
      activeId
    );
    await tx.run(
      "UPDATE policy_versions SET status = 'ACTIVE', activated_at = ? WHERE version_id = ?",
      nowIso,
      prevId
    );

    await tx.run(
      `INSERT INTO policy_activation_logs (
        log_id, action_type, from_version_id, to_version_id, actor_user_id, actor_name, summary, details_json, created_at
      ) VALUES (?, 'GUARDIAN_AUTO_ROLLBACK', ?, ?, ?, ?, ?, ?, ?)`,
      `PLOG-${crypto.randomUUID().slice(0, 10).toUpperCase()}`,
      activeId,
      prevId,
      session.userId ?? null,
      "Policy Safety Guardian",
      `Guardian auto-rolled back ${activeId} -> ${prevId}: ${reasons.join(" ")}`,
      JSON.stringify({ reasons, sampleSize: activeMetrics.totalRouted }),
      nowIso
    );

    rolledBack = true;
    return {
      status: "AUTO_ROLLED_BACK" as const,
      activeVersionId: activeId,
      previousVersionId: prevId,
      sampleSize: activeMetrics.totalRouted,
      requiredSampleSize: config.minSampleSize,
      observationWindowHours: config.observationWindowHours,
      hoursSinceActivation,
      degradationReasons: reasons,
      activeMetrics,
      previousMetrics: prevMetrics,
      rollbackExecuted: true,
      restoredVersionId: prevId,
      schedulingNote,
      evaluatedAt: nowIso,
    };
  });

  if (rolledBack) {
    invalidatePolicyCaches();
  }
  return result;
}
