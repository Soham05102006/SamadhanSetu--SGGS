import crypto from "node:crypto";
import { getDb, type DbClient } from "@/lib/db";
import type { SessionContext } from "@/lib/types";
import { activatePolicyVersion } from "./policy-activation";
import { computeDetailedPolicyDiff } from "./policy-diff";
import { rollbackPolicyVersion } from "./policy-rollback";
import type {
  PolicyApprovalRequestRecord,
  PolicyApprovalStatus,
  PolicyRolloutMode,
} from "./policy-types";
import { validateParsedPolicyPackage } from "./policy-validator";
import { getActivePolicySnapshot, loadPolicySnapshotByVersion } from "./policy-version-service";

function assertAdmin(session: SessionContext) {
  if (!session.isAuthenticated || session.role !== "ADMIN") {
    throw new Error("Forbidden: ADMIN role required.");
  }
}

async function writeGovernanceAuditLog(
  tx: DbClient,
  input: {
    actionType: string;
    fromVersionId: string | null;
    toVersionId: string;
    session: SessionContext;
    summary: string;
    details: Record<string, unknown>;
  }
) {
  await tx.run(
    `INSERT INTO policy_activation_logs (
      log_id, action_type, from_version_id, to_version_id, actor_user_id, actor_name, summary, details_json, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    `PLOG-${crypto.randomUUID().slice(0, 10).toUpperCase()}`,
    input.actionType,
    input.fromVersionId,
    input.toVersionId,
    input.session.userId ?? null,
    input.session.actorName,
    input.summary,
    JSON.stringify(input.details),
    new Date().toISOString()
  );
}

/**
 * Transitions a DRAFT policy to VALIDATED (or INVALID) without activating it.
 */
export async function markPolicyValidated(
  versionId: string,
  session: SessionContext,
  dbOverride?: DbClient
) {
  assertAdmin(session);
  const db = dbOverride ?? (await getDb());
  return db.transaction(async (tx) => {
    const snap = await loadPolicySnapshotByVersion(versionId, tx);
    if (!snap) throw new Error(`Policy "${versionId}" not found.`);
    if (snap.version.status === "ACTIVE") {
      throw new Error(`Policy "${versionId}" is already ACTIVE.`);
    }

    const report = validateParsedPolicyPackage({
      departments: snap.departments,
      categories: snap.categories,
      localRules: snap.localRules,
      fields: snap.fields,
      parseIssues: [],
    });

    const nextStatus = report.valid ? "VALIDATED" : "INVALID";
    const nextValStatus = report.valid ? "VALID" : "INVALID";

    await tx.run(
      `UPDATE policy_versions
       SET status = ?, validation_status = ?, validation_report_json = ?
       WHERE version_id = ?`,
      nextStatus,
      nextValStatus,
      JSON.stringify(report),
      versionId
    );

    await writeGovernanceAuditLog(tx, {
      actionType: report.valid ? "POLICY_VALIDATED" : "POLICY_VALIDATION_FAILED",
      fromVersionId: null,
      toVersionId: versionId,
      session,
      summary: report.valid
        ? `Validated policy ${versionId} (${report.warnings.length} warning(s)).`
        : `Validation failed for ${versionId} (${report.errors.length} error(s)).`,
      details: { errors: report.errors.length, warnings: report.warnings.length },
    });

    return { versionId, status: nextStatus, validationStatus: nextValStatus, report };
  });
}

/**
 * Submits a validated policy for approval, recording risk & diff summary.
 */
export async function submitPolicyForApproval(
  versionId: string,
  comment: string,
  session: SessionContext,
  dbOverride?: DbClient
): Promise<PolicyApprovalRequestRecord> {
  assertAdmin(session);
  const db = dbOverride ?? (await getDb());
  const nowIso = new Date().toISOString();

  return db.transaction(async (tx) => {
    const snap = await loadPolicySnapshotByVersion(versionId, tx);
    if (!snap) throw new Error(`Policy "${versionId}" not found.`);
    if (snap.version.validation_status !== "VALID") {
      throw new Error(`Policy "${versionId}" has validation errors and cannot be submitted for approval.`);
    }

    const active = await getActivePolicySnapshot(tx);
    const diff = computeDetailedPolicyDiff(snap, active);
    const requestId = `PREQ-${crypto.randomUUID().slice(0, 10).toUpperCase()}`;
    const requesterId = session.userId ?? session.actorName;

    await tx.run(
      `INSERT INTO policy_approval_requests (
        request_id, version_id, compared_against_version_id, risk_level,
        risk_summary_json, diff_summary_json, status, requested_by, requested_by_name,
        request_comment, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, 'PENDING', ?, ?, ?, ?)`,
      requestId,
      versionId,
      active?.version.version_id ?? null,
      diff.riskSummary.level,
      JSON.stringify(diff.riskSummary),
      JSON.stringify({ heading: diff.heading, counts: diff.counts }),
      requesterId,
      session.actorName,
      comment.trim(),
      nowIso
    );

    await tx.run(
      `UPDATE policy_versions
       SET approval_status = 'PENDING', risk_level = ?, risk_summary_json = ?
       WHERE version_id = ?`,
      diff.riskSummary.level,
      JSON.stringify(diff.riskSummary),
      versionId
    );

    await writeGovernanceAuditLog(tx, {
      actionType: "APPROVAL_SUBMITTED",
      fromVersionId: active?.version.version_id ?? null,
      toVersionId: versionId,
      session,
      summary: `Submitted ${versionId} for approval (Risk: ${diff.riskSummary.level}).`,
      details: { requestId, comment: comment.trim(), riskLevel: diff.riskSummary.level },
    });

    return {
      request_id: requestId,
      version_id: versionId,
      compared_against_version_id: active?.version.version_id ?? null,
      risk_level: diff.riskSummary.level,
      risk_summary: diff.riskSummary,
      diff_summary_json: JSON.stringify({ heading: diff.heading, counts: diff.counts }),
      status: "PENDING",
      requested_by: requesterId,
      requested_by_name: session.actorName,
      request_comment: comment.trim(),
      reviewed_by: null,
      reviewed_by_name: null,
      review_comment: null,
      created_at: nowIso,
      reviewed_at: null,
    };
  });
}

/**
 * Approves, rejects, or requests changes on a policy version.
 * Enforces separation of duties: creator/uploader cannot approve a CRITICAL policy change.
 */
export async function reviewPolicyApproval(
  input: {
    versionId: string;
    decision: "APPROVE" | "REJECT" | "REQUEST_CHANGES";
    comment: string;
  },
  session: SessionContext,
  dbOverride?: DbClient
) {
  assertAdmin(session);
  if (!input.comment?.trim()) {
    throw new Error("Approval/review comment is required.");
  }
  const db = dbOverride ?? (await getDb());
  const nowIso = new Date().toISOString();
  const actorId = session.userId ?? session.actorName;

  return db.transaction(async (tx) => {
    const snap = await loadPolicySnapshotByVersion(input.versionId, tx);
    if (!snap) throw new Error(`Policy "${input.versionId}" not found.`);
    if (snap.version.validation_status !== "VALID") {
      throw new Error(`Policy "${input.versionId}" has validation errors and cannot be approved.`);
    }

    const riskLevel = snap.version.risk_level ?? "LOW";
    if (
      input.decision === "APPROVE" &&
      riskLevel === "CRITICAL" &&
      snap.version.uploaded_by &&
      snap.version.uploaded_by === actorId
    ) {
      throw new Error(
        `Separation of duties violation: creator "${actorId}" cannot approve CRITICAL policy "${input.versionId}".`
      );
    }

    const nextApprovalStatus: PolicyApprovalStatus =
      input.decision === "APPROVE"
        ? "APPROVED"
        : input.decision === "REJECT"
          ? "REJECTED"
          : "CHANGES_REQUESTED";

    const nextVersionStatus =
      input.decision === "APPROVE"
        ? "APPROVED"
        : snap.version.status === "APPROVED"
          ? "VALIDATED"
          : snap.version.status;

    await tx.run(
      `UPDATE policy_versions
       SET approval_status = ?, status = ?, approved_by = ?, approved_at = ?, approval_comment = ?
       WHERE version_id = ?`,
      nextApprovalStatus,
      nextVersionStatus,
      actorId,
      nowIso,
      input.comment.trim(),
      input.versionId
    );

    await tx.run(
      `UPDATE policy_approval_requests
       SET status = ?, reviewed_by = ?, reviewed_by_name = ?, review_comment = ?, reviewed_at = ?
       WHERE version_id = ? AND status = 'PENDING'`,
      nextApprovalStatus,
      actorId,
      session.actorName,
      input.comment.trim(),
      nowIso,
      input.versionId
    );

    await writeGovernanceAuditLog(tx, {
      actionType: `APPROVAL_${input.decision}`,
      fromVersionId: null,
      toVersionId: input.versionId,
      session,
      summary: `${input.decision} on ${input.versionId}: ${input.comment.trim()}`,
      details: { decision: input.decision, riskLevel, comment: input.comment.trim() },
    });

    return {
      versionId: input.versionId,
      approvalStatus: nextApprovalStatus,
      status: nextVersionStatus,
      reviewedBy: actorId,
      reviewedAt: nowIso,
    };
  });
}

export async function schedulePolicyActivation(
  versionId: string,
  scheduledForIso: string,
  reason: string,
  session: SessionContext,
  dbOverride?: DbClient
) {
  assertAdmin(session);
  if (!scheduledForIso || Number.isNaN(Date.parse(scheduledForIso))) {
    throw new Error("Valid ISO timestamp is required for scheduled activation.");
  }
  const db = dbOverride ?? (await getDb());
  return db.transaction(async (tx) => {
    const snap = await loadPolicySnapshotByVersion(versionId, tx);
    if (!snap) throw new Error(`Policy "${versionId}" not found.`);
    if (snap.version.validation_status !== "VALID") {
      throw new Error(`Policy "${versionId}" failed validation and cannot be scheduled.`);
    }
    if (snap.version.risk_level === "CRITICAL" && snap.version.approval_status !== "APPROVED") {
      throw new Error(`CRITICAL policy "${versionId}" must be APPROVED before scheduling.`);
    }

    const actorId = session.userId ?? session.actorName;
    await tx.run(
      `UPDATE policy_versions
       SET status = 'SCHEDULED', scheduled_for = ?, scheduled_by = ?, activation_reason = ?
       WHERE version_id = ?`,
      scheduledForIso,
      actorId,
      reason.trim(),
      versionId
    );

    await writeGovernanceAuditLog(tx, {
      actionType: "POLICY_SCHEDULED",
      fromVersionId: null,
      toVersionId: versionId,
      session,
      summary: `Scheduled ${versionId} for ${scheduledForIso}.`,
      details: { scheduledForIso, reason: reason.trim() },
    });

    return { versionId, status: "SCHEDULED", scheduledFor: scheduledForIso };
  });
}

export async function configurePolicyRollout(
  input: {
    versionId: string;
    rolloutMode: PolicyRolloutMode;
    rolloutPercentage: number;
    autoRollbackThreshold?: number | null;
    reason?: string;
  },
  session: SessionContext,
  dbOverride?: DbClient
) {
  assertAdmin(session);
  const pct = Math.min(100, Math.max(0, Math.round(input.rolloutPercentage)));
  const db = dbOverride ?? (await getDb());

  return db.transaction(async (tx) => {
    const snap = await loadPolicySnapshotByVersion(input.versionId, tx);
    if (!snap) throw new Error(`Policy "${input.versionId}" not found.`);
    if (snap.version.validation_status !== "VALID") {
      throw new Error(`Policy "${input.versionId}" is not VALID.`);
    }

    await tx.run(
      `UPDATE policy_versions
       SET rollout_mode = ?, rollout_percentage = ?, auto_rollback_threshold = ?
       WHERE version_id = ?`,
      input.rolloutMode,
      pct,
      input.autoRollbackThreshold ?? null,
      input.versionId
    );

    await writeGovernanceAuditLog(tx, {
      actionType: "ROLLOUT_CONFIGURED",
      fromVersionId: null,
      toVersionId: input.versionId,
      session,
      summary: `Configured ${input.versionId} rollout: ${input.rolloutMode} (${pct}%).`,
      details: {
        rolloutMode: input.rolloutMode,
        rolloutPercentage: pct,
        autoRollbackThreshold: input.autoRollbackThreshold ?? null,
        reason: input.reason ?? "",
      },
    });

    return {
      versionId: input.versionId,
      rolloutMode: input.rolloutMode,
      rolloutPercentage: pct,
      autoRollbackThreshold: input.autoRollbackThreshold ?? null,
    };
  });
}

export async function listPolicyApprovalRequests(
  dbOverride?: DbClient
): Promise<PolicyApprovalRequestRecord[]> {
  const db = dbOverride ?? (await getDb());
  const rows = await db
    .prepare("SELECT * FROM policy_approval_requests ORDER BY created_at DESC LIMIT 50")
    .all<Record<string, unknown>>();
  return rows.map((r) => ({
    request_id: String(r.request_id),
    version_id: String(r.version_id),
    compared_against_version_id: r.compared_against_version_id
      ? String(r.compared_against_version_id)
      : null,
    risk_level: String(r.risk_level) as PolicyApprovalRequestRecord["risk_level"],
    risk_summary: JSON.parse(String(r.risk_summary_json || "{}")),
    diff_summary_json: String(r.diff_summary_json ?? "{}"),
    status: String(r.status) as PolicyApprovalStatus,
    requested_by: String(r.requested_by),
    requested_by_name: String(r.requested_by_name),
    request_comment: String(r.request_comment ?? ""),
    reviewed_by: r.reviewed_by ? String(r.reviewed_by) : null,
    reviewed_by_name: r.reviewed_by_name ? String(r.reviewed_by_name) : null,
    review_comment: r.review_comment ? String(r.review_comment) : null,
    created_at: String(r.created_at),
    reviewed_at: r.reviewed_at ? String(r.reviewed_at) : null,
  }));
}

export { activatePolicyVersion, rollbackPolicyVersion };
