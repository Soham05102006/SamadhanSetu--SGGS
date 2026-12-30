import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { getEffectiveDeptScope, isStaffRole } from "./auth";
import type { DbClient } from "./db";
import { getDb, UPLOADS_DIR } from "./db";
import { getCachedAsync, invalidateAllOperationalCaches } from "./server-cache";
import { downloadStorageObject, GRIEVANCE_UPLOADS_BUCKET, uploadStorageObject } from "./supabase";
import {
  canDepartmentMutateTask,
  canOfficerManageDepartmentTask,
  computeSemanticWorkFingerprint,
  computeTaskStateFingerprint,
  emitInternalTaskNotification,
  isSeniorAuthoritySession,
  normalizeTaskStatus,
  resolveDefaultDepartmentOwner,
  resolveSeniorAuthority,
  writeTaskAuditEvent,
  type GrievanceTaskEvidenceView,
  type GrievanceTaskStatus,
  type LoopDetectionRuleRecord,
  type TaskHandoffAlertRecord,
  type TaskTransferRecord,
} from "./task-dependency-shared";
import type { SessionContext } from "./types";

const MAX_EVIDENCE_BYTES = 5 * 1024 * 1024;
const ALLOWED_EVIDENCE_MIME = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
]);

function mapEvidenceRow(r: Record<string, unknown>): GrievanceTaskEvidenceView {
  return {
    evidence_id: String(r.evidence_id),
    task_id: String(r.task_id),
    grievance_id: String(r.grievance_id),
    submitted_by_user_id: String(r.submitted_by_user_id),
    submitted_by_name: String(r.submitted_by_name),
    work_performed: String(r.work_performed ?? ""),
    completion_remarks: String(r.completion_remarks ?? ""),
    file_name: r.file_name ? String(r.file_name) : null,
    mime_type: r.mime_type ? String(r.mime_type) : null,
    size_bytes: Number(r.size_bytes ?? 0),
    storage_path: r.storage_path ? String(r.storage_path) : null,
    review_status: String(r.review_status || "PENDING") as GrievanceTaskEvidenceView["review_status"],
    reviewer_user_id: r.reviewer_user_id ? String(r.reviewer_user_id) : null,
    reviewer_comment: r.reviewer_comment ? String(r.reviewer_comment) : null,
    created_at: String(r.created_at),
    reviewed_at: r.reviewed_at ? String(r.reviewed_at) : null,
  };
}

export async function loadActiveLoopRule(dbClient: DbClient): Promise<LoopDetectionRuleRecord> {
  const row = await dbClient
    .prepare("SELECT * FROM task_loop_detection_rules WHERE is_active = 1 ORDER BY updated_at DESC LIMIT 1")
    .get<Record<string, unknown>>();
  if (!row) {
    return {
      rule_id: "RULE-DEFAULT",
      rule_name: "Standard Unchanged Hand-off Loop Guard (A -> B -> A)",
      max_unchanged_revisits: 1,
      min_transfers_before_loop: 2,
      require_material_change: true,
      freeze_on_loop: true,
      auto_escalate_to_senior: true,
      is_active: true,
      updated_by: "SYSTEM",
      updated_at: new Date().toISOString(),
    };
  }
  return {
    rule_id: String(row.rule_id),
    rule_name: String(row.rule_name),
    max_unchanged_revisits: Math.max(1, Number(row.max_unchanged_revisits ?? 1)),
    min_transfers_before_loop: Math.max(2, Number(row.min_transfers_before_loop ?? 2)),
    require_material_change: Boolean(row.require_material_change),
    freeze_on_loop: Boolean(row.freeze_on_loop),
    auto_escalate_to_senior: Boolean(row.auto_escalate_to_senior),
    is_active: Boolean(row.is_active),
    updated_by: row.updated_by ? String(row.updated_by) : null,
    updated_at: String(row.updated_at),
  };
}

export async function getLoopDetectionRules(session: SessionContext) {
  if (!session.isAuthenticated || !session.userId || session.role === "CITIZEN") {
    return { ok: false as const, error: "Forbidden.", httpStatus: 403 as const };
  }
  const db = await getDb();
  const rows = await db
    .prepare("SELECT * FROM task_loop_detection_rules ORDER BY is_active DESC, updated_at DESC")
    .all<Record<string, unknown>>();
  const rules: LoopDetectionRuleRecord[] = rows.map((row) => ({
    rule_id: String(row.rule_id),
    rule_name: String(row.rule_name),
    max_unchanged_revisits: Number(row.max_unchanged_revisits ?? 1),
    min_transfers_before_loop: Number(row.min_transfers_before_loop ?? 2),
    require_material_change: Boolean(row.require_material_change),
    freeze_on_loop: Boolean(row.freeze_on_loop),
    auto_escalate_to_senior: Boolean(row.auto_escalate_to_senior),
    is_active: Boolean(row.is_active),
    updated_by: row.updated_by ? String(row.updated_by) : null,
    updated_at: String(row.updated_at),
  }));
  return { ok: true as const, rules };
}

export async function updateLoopDetectionRules(
  session: SessionContext,
  input: {
    ruleId?: string;
    ruleName?: string;
    maxUnchangedRevisits?: number;
    minTransfersBeforeLoop?: number;
    requireMaterialChange?: boolean;
    freezeOnLoop?: boolean;
    autoEscalateToSenior?: boolean;
  }
) {
  if (!isSeniorAuthoritySession(session)) {
    return {
      ok: false as const,
      error: "Forbidden: only Admin or Senior Officer (D020 / Category Officer) can configure loop detection rules.",
      httpStatus: 403 as const,
    };
  }
  const db = await getDb();
  const ruleId = input.ruleId?.trim() || "RULE-DEFAULT";
  const now = new Date().toISOString();
  const existing = await db
    .prepare("SELECT * FROM task_loop_detection_rules WHERE rule_id = ?")
    .get<Record<string, unknown>>(ruleId);
  if (!existing) {
    return { ok: false as const, error: "Loop detection rule not found.", httpStatus: 404 as const };
  }

  const maxRevisits = Math.max(1, Math.min(10, Number(input.maxUnchangedRevisits ?? existing.max_unchanged_revisits ?? 1)));
  const minTransfers = Math.max(2, Math.min(20, Number(input.minTransfersBeforeLoop ?? existing.min_transfers_before_loop ?? 2)));
  const requireMaterial = input.requireMaterialChange !== undefined ? (input.requireMaterialChange ? 1 : 0) : Number(existing.require_material_change ?? 1);
  const freezeOnLoop = input.freezeOnLoop !== undefined ? (input.freezeOnLoop ? 1 : 0) : Number(existing.freeze_on_loop ?? 1);
  const autoEscalate = input.autoEscalateToSenior !== undefined ? (input.autoEscalateToSenior ? 1 : 0) : Number(existing.auto_escalate_to_senior ?? 1);

  await db
    .prepare(
      `UPDATE task_loop_detection_rules
       SET rule_name = ?, max_unchanged_revisits = ?, min_transfers_before_loop = ?,
           require_material_change = ?, freeze_on_loop = ?, auto_escalate_to_senior = ?,
           updated_by = ?, updated_at = ?
       WHERE rule_id = ?`
    )
    .run(
      input.ruleName?.trim() || String(existing.rule_name),
      maxRevisits,
      minTransfers,
      requireMaterial,
      freezeOnLoop,
      autoEscalate,
      session.userId ?? session.actorName,
      now,
      ruleId
    );

  const rule = await loadActiveLoopRule(db);
  return { ok: true as const, rule };
}

export async function transferGrievanceTask(
  session: SessionContext,
  taskId: string,
  input: {
    toDepartmentId: string;
    reason: string;
    updatedTitle?: string;
    updatedDescription?: string;
    idempotencyKey?: string;
  }
) {
  if (!session.isAuthenticated || !session.userId || !isStaffRole(session.role)) {
    return { ok: false as const, error: "Forbidden: officer or Admin role required.", httpStatus: 403 as const };
  }
  const toDeptId = input.toDepartmentId?.trim();
  const reason = input.reason?.trim();
  if (!toDeptId || !reason) {
    return { ok: false as const, error: "toDepartmentId and reason are required.", httpStatus: 400 as const };
  }

  const db = await getDb();

  if (input.idempotencyKey?.trim()) {
    const prev = await db
      .prepare("SELECT * FROM task_transfer_history WHERE task_id = ? AND idempotency_key = ? LIMIT 1")
      .get<Record<string, unknown>>(taskId, input.idempotencyKey.trim());
    if (prev) {
      if (Boolean(prev.blocked_as_loop)) {
        return {
          ok: false as const,
          loopDetected: true as const,
          httpStatus: 409 as const,
          transferId: String(prev.transfer_id),
          error: "Hand-off loop detected previously for this idempotent request.",
        };
      }
      return {
        ok: true as const,
        deduplicated: true as const,
        transferId: String(prev.transfer_id),
        fromDepartmentId: String(prev.from_department_id),
        toDepartmentId: String(prev.to_department_id),
      };
    }
  }

  const targetDept = await db
    .prepare("SELECT department_id, department_name FROM departments WHERE department_id = ?")
    .get<{ department_id: string; department_name: string }>(toDeptId);
  if (!targetDept) {
    return { ok: false as const, error: "Target department not found.", httpStatus: 404 as const };
  }

  const result = await db.transaction(async (tx) => {
    const taskRow = await tx
      .prepare("SELECT * FROM grievance_tasks WHERE task_id = ? FOR UPDATE")
      .get<Record<string, unknown>>(taskId);
    if (!taskRow) {
      return { ok: false as const, error: "Linked task not found.", httpStatus: 404 as const };
    }

    const fromDeptId = String(taskRow.department_id);
    if (!canOfficerManageDepartmentTask(session, fromDeptId)) {
      return {
        ok: false as const,
        error: `Forbidden: only ${fromDeptId} officer, Category Officer, or Admin can transfer this task.`,
        httpStatus: 403 as const,
      };
    }
    if (fromDeptId === toDeptId) {
      return {
        ok: false as const,
        error: "Target department must differ from current owning department.",
        httpStatus: 400 as const,
      };
    }
    const normalizedStatus = normalizeTaskStatus(String(taskRow.status));
    if (
      Boolean(taskRow.loop_frozen) ||
      Boolean(taskRow.needs_senior_review) ||
      normalizedStatus === "NEEDS_SENIOR_REVIEW"
    ) {
      return {
        ok: false as const,
        loopDetected: true as const,
        httpStatus: 409 as const,
        error: "Transfers are locked because this task is awaiting Senior Officer review for a hand-off loop.",
      };
    }
    if (normalizedStatus === "COMPLETED" || normalizedStatus === "CANCELLED") {
      return {
        ok: false as const,
        error: `${normalizedStatus} tasks cannot be transferred.`,
        httpStatus: 409 as const,
      };
    }

    const grievanceId = String(taskRow.grievance_id);
    const grv = await tx
      .prepare("SELECT category_id FROM grievances WHERE grievance_id = ?")
      .get<{ category_id: string }>(grievanceId);

    const rule = await loadActiveLoopRule(tx);
    const now = new Date().toISOString();

    const nextTitle = input.updatedTitle?.trim() || String(taskRow.title ?? "");
    const nextDescription = input.updatedDescription?.trim() ?? String(taskRow.description ?? "");
    const currentNote = String(taskRow.progress_note ?? "");
    const currentRemarks = taskRow.completion_remarks ? String(taskRow.completion_remarks) : "";
    const currentEvidence = Number(taskRow.evidence_count ?? 0);

    const semanticFp = computeSemanticWorkFingerprint({
      title: nextTitle,
      description: nextDescription,
      progressNote: currentNote,
      completionRemarks: currentRemarks,
      evidenceCount: currentEvidence,
      completionState: normalizedStatus,
    });
    const fullFp = computeTaskStateFingerprint({
      status: normalizedStatus,
      title: nextTitle,
      description: nextDescription,
      progressNote: currentNote,
      completionRemarks: currentRemarks,
      evidenceCount: currentEvidence,
    });

    const history = await tx
      .prepare(
        `SELECT transfer_id, from_department_id, to_department_id, state_fingerprint,
                progress_detected, blocked_as_loop, transfer_status
         FROM task_transfer_history
         WHERE task_id = ?
         ORDER BY created_at ASC`
      )
      .all<{
        transfer_id: string;
        from_department_id: string;
        to_department_id: string;
        state_fingerprint: string;
        progress_detected: number;
        blocked_as_loop: number;
        transfer_status: string;
      }>(taskId);

    const lastTransfer = history[history.length - 1];
    // Compare against the semantic work fingerprint stored on prior transfer, or check for new evidence/scope/status progress
    const materialChangeReasons: string[] = [];
    if (input.updatedTitle?.trim() && input.updatedTitle.trim() !== String(taskRow.title ?? "").trim()) {
      materialChangeReasons.push("title updated");
    }
    if (input.updatedDescription !== undefined && input.updatedDescription.trim() !== String(taskRow.description ?? "").trim()) {
      materialChangeReasons.push("scope/description updated");
    }
    if (lastTransfer) {
      if (semanticFp !== lastTransfer.state_fingerprint && fullFp !== lastTransfer.state_fingerprint) {
        materialChangeReasons.push("task work state, notes, or evidence changed");
      }
      if (lastTransfer.transfer_status === "SENIOR_APPROVED") {
        materialChangeReasons.push("authorized senior officer decision applied");
      }
    } else if (
      normalizedStatus === "IN_PROGRESS" ||
      normalizedStatus === "SUBMITTED_FOR_APPROVAL" ||
      currentEvidence > 0 ||
      currentNote.trim().length > 0 ||
      currentRemarks.trim().length > 0
    ) {
      materialChangeReasons.push("active field progress or evidence recorded");
    }

    const progressMade = materialChangeReasons.length > 0;

    // Collect uninterrupted no-progress department chain since the last material progress or senior approval
    const noProgressChain: string[] = [];
    if (!progressMade && history.length > 0) {
      const chainDepts: string[] = [];
      for (let i = history.length - 1; i >= 0; i -= 1) {
        const h = history[i];
        if (h.blocked_as_loop || h.progress_detected || h.transfer_status === "SENIOR_APPROVED") break;
        if (h.state_fingerprint !== semanticFp && h.state_fingerprint !== fullFp) break;
        chainDepts.unshift(h.to_department_id);
        if (
          i === 0 ||
          history[i - 1].progress_detected ||
          history[i - 1].blocked_as_loop ||
          history[i - 1].transfer_status === "SENIOR_APPROVED" ||
          (history[i - 1].state_fingerprint !== semanticFp && history[i - 1].state_fingerprint !== fullFp)
        ) {
          chainDepts.unshift(h.from_department_id);
        }
      }
      noProgressChain.push(...chainDepts);
    }

    const revisitCount = noProgressChain.filter((d) => d === toDeptId).length;
    const totalProjectedTransfers = noProgressChain.length > 0 ? noProgressChain.length : history.length + 1;
    const shouldCheckLoop = rule.require_material_change ? !progressMade : true;
    const isLoop =
      shouldCheckLoop &&
      noProgressChain.length >= rule.min_transfers_before_loop &&
      revisitCount >= rule.max_unchanged_revisits;

    const transferId = `TRF-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;

    if (isLoop) {
      const cycleNodes = [...noProgressChain, toDeptId];
      const cyclePath = cycleNodes.join(" → ");
      const involvedDepts = Array.from(new Set(cycleNodes));
      const originalDeptId = cycleNodes[0] ?? fromDeptId;
      const senior = await resolveSeniorAuthority(tx, grv?.category_id);
      const alertId = `HAL-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
      const existingOwnerId = taskRow.assigned_owner_user_id ? String(taskRow.assigned_owner_user_id) : null;

      await tx
        .prepare(
          `INSERT INTO task_transfer_history (
             transfer_id, grievance_id, task_id, from_department_id, to_department_id,
             from_user_id, to_user_id, transferred_by_user_id, transferred_by_name,
             reason, state_fingerprint, progress_detected, blocked_as_loop,
             transfer_status, material_change_details, idempotency_key, created_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 1, 'BLOCKED_LOOP', ?, ?, ?)`
        )
        .run(
          transferId,
          grievanceId,
          taskId,
          fromDeptId,
          toDeptId,
          existingOwnerId ?? session.userId,
          senior.userId,
          session.userId,
          session.actorName,
          `[STOPPED LOOP] ${reason}`,
          semanticFp,
          `Blocked by rule ${rule.rule_id}: unchanged scope, status (${normalizedStatus}), and ${currentEvidence} evidence item(s).`,
          input.idempotencyKey?.trim() || null,
          now
        );

      // Preserve the last valid accountable department_id and assigned_owner_user_id!
      await tx
        .prepare(
          `UPDATE grievance_tasks
           SET status = ?,
               loop_frozen = ?,
               needs_senior_review = 1,
               senior_owner_user_id = ?,
               senior_owner_name = ?,
               updated_at = ?
           WHERE task_id = ?`
        )
        .run(
          rule.freeze_on_loop ? "NEEDS_SENIOR_REVIEW" : normalizedStatus,
          rule.freeze_on_loop ? 1 : 0,
          senior.userId,
          senior.fullName,
          now,
          taskId
        );

      await tx
        .prepare(
          `INSERT INTO task_handoff_alerts (
             alert_id, grievance_id, task_id, cycle_path, involved_departments_json,
             original_department_id, transfer_count, accountable_department_id, accountable_officer_id,
             assigned_senior_user_id, assigned_senior_name, reason, status, created_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'OPEN', ?)`
        )
        .run(
          alertId,
          grievanceId,
          taskId,
          cyclePath,
          JSON.stringify(involvedDepts),
          originalDeptId,
          cycleNodes.length - 1,
          fromDeptId,
          existingOwnerId,
          senior.userId,
          senior.fullName,
          `Repeated unchanged hand-off loop detected (${cyclePath}) with identical description, scope, and completion state.`,
          now
        );

      await writeTaskAuditEvent(tx, {
        grievanceId,
        actorType: "SYSTEM",
        actorRole: "WORKFLOW_ENGINE",
        actorName: "Loop Guard Engine",
        action: "TASK_HANDOFF_LOOP_STOPPED",
        explanation: `Stopped repeated unchanged transfer (${cyclePath}) on ${String(taskRow.task_code)}. Last accountable department preserved as ${fromDeptId}. Senior alert ${alertId} assigned to ${senior.fullName} (${senior.userId}).`,
        evidence: [`Alert ID: ${alertId}`, `Cycle: ${cyclePath}`, `Semantic Fingerprint: ${semanticFp}`],
        policyRationale: "Extension 03 loop protection: repeated unchanged department hand-offs halted pending senior officer review.",
        nowIso: now,
      });

      await emitInternalTaskNotification(tx, {
        grievanceId,
        channel: "SENIOR_ALERT",
        recipient: senior.userId,
        message: `Senior Hand-off Loop Alert ${alertId} on ${grievanceId} (${String(taskRow.task_code)}): ${cyclePath}. Accountable dept preserved: ${fromDeptId}.`,
        idempotencyKey: `alert-created:${alertId}`,
        nowIso: now,
      });

      if (existingOwnerId) {
        await emitInternalTaskNotification(tx, {
          grievanceId,
          channel: "DEPT_PORTAL",
          recipient: existingOwnerId,
          message: `Transfer loop detected (${cyclePath}) on task ${String(taskRow.task_code)}. Task marked NEEDS_SENIOR_REVIEW; ${fromDeptId} remains accountable until Senior Officer decides.`,
          idempotencyKey: `loop-dept-notify:${alertId}:${existingOwnerId}`,
          nowIso: now,
        });
      }

      return {
        ok: false as const,
        loopDetected: true as const,
        httpStatus: 409 as const,
        alertId,
        transferId,
        cyclePath,
        accountableDepartmentId: fromDeptId,
        seniorOwner: senior,
        error: `Hand-off loop detected (${cyclePath}) without material progress. Transfer stopped, task set to NEEDS_SENIOR_REVIEW, and senior alert ${alertId} assigned to ${senior.fullName}.`,
      };
    }

    const nextOwner = await resolveDefaultDepartmentOwner(tx, toDeptId);
    const updatedSemanticFp = computeSemanticWorkFingerprint({
      title: nextTitle,
      description: nextDescription,
      progressNote: currentNote,
      completionRemarks: currentRemarks,
      evidenceCount: currentEvidence,
      completionState: normalizedStatus,
    });

    await tx
      .prepare(
        `INSERT INTO task_transfer_history (
           transfer_id, grievance_id, task_id, from_department_id, to_department_id,
           from_user_id, to_user_id, transferred_by_user_id, transferred_by_name,
           reason, state_fingerprint, progress_detected, blocked_as_loop,
           transfer_status, material_change_details, idempotency_key, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'ALLOWED', ?, ?, ?)`
      )
      .run(
        transferId,
        grievanceId,
        taskId,
        fromDeptId,
        toDeptId,
        taskRow.assigned_owner_user_id ? String(taskRow.assigned_owner_user_id) : session.userId,
        nextOwner.userId,
        session.userId,
        session.actorName,
        reason,
        updatedSemanticFp,
        progressMade ? 1 : 0,
        materialChangeReasons.length > 0 ? materialChangeReasons.join("; ") : "Initial / non-cyclic transfer",
        input.idempotencyKey?.trim() || null,
        now
      );

    await tx
      .prepare(
        `UPDATE grievance_tasks
         SET department_id = ?, assigned_owner_user_id = ?, assigned_owner_name = ?,
             assigned_staff_id = NULL, assigned_staff_name = NULL,
             title = ?, description = ?, state_fingerprint = ?, updated_at = ?
         WHERE task_id = ?`
      )
      .run(
        toDeptId,
        nextOwner.userId,
        nextOwner.fullName,
        nextTitle,
        nextDescription,
        fullFp,
        now,
        taskId
      );

    await writeTaskAuditEvent(tx, {
      grievanceId,
      actorType: "HUMAN",
      actorRole: session.role,
      actorName: session.actorName,
      action: "LINKED_TASK_TRANSFERRED",
      explanation: `Transferred ${String(taskRow.task_code)} from ${fromDeptId} to ${toDeptId} (${targetDept.department_name}). Reason: ${reason}`,
      evidence: [`Transfer ID: ${transferId}`, `Semantic Fingerprint: ${updatedSemanticFp}`],
      policyRationale: "Cross-department task hand-off logged in immutable transfer history.",
      nowIso: now,
    });

    if (nextOwner.userId) {
      await emitInternalTaskNotification(tx, {
        grievanceId,
        channel: "DEPT_PORTAL",
        recipient: nextOwner.userId,
        message: `Task ${String(taskRow.task_code)} (${nextTitle}) transferred from ${fromDeptId} to ${toDeptId}. Reason: ${reason}`,
        idempotencyKey: `transfer-in:${transferId}`,
        nowIso: now,
      });
    }

    return {
      ok: true as const,
      transferId,
      fromDepartmentId: fromDeptId,
      toDepartmentId: toDeptId,
      assignedOwner: nextOwner,
      progressDetected: progressMade,
    };
  });

  invalidateAllOperationalCaches();
  return result;
}

export async function getTaskTransferHistory(session: SessionContext, taskId: string) {
  if (!session.isAuthenticated || !session.userId || session.role === "CITIZEN") {
    return {
      ok: false as const,
      error: "Forbidden: internal transfer history is restricted to authorized staff and officers.",
      httpStatus: 403 as const,
    };
  }

  const db = await getDb();
  const taskRow = await db
    .prepare("SELECT task_id, grievance_id, department_id FROM grievance_tasks WHERE task_id = ?")
    .get<{ task_id: string; grievance_id: string; department_id: string }>(taskId);
  if (!taskRow) {
    return { ok: false as const, error: "Linked task not found.", httpStatus: 404 as const };
  }

  if (session.role === "DEPT_OFFICER" || session.role === "DEPT_STAFF") {
    const depts = getEffectiveDeptScope(session);
    const hasDeptMatch = depts.includes(taskRow.department_id);
    if (!hasDeptMatch) {
      const involved = await db
        .prepare(
          `SELECT 1 FROM task_transfer_history
           WHERE task_id = ? AND (from_department_id IN (${depts.map(() => "?").join(",")})
                 OR to_department_id IN (${depts.map(() => "?").join(",")}))
           LIMIT 1`
        )
        .get(taskId, ...depts, ...depts);
      if (!involved && !depts.includes("D020")) {
        return { ok: false as const, error: "Forbidden: task outside your department scope.", httpStatus: 403 as const };
      }
    }
  }

  const rows = await db
    .prepare(
      `SELECT th.*, gt.task_code, gt.title AS task_title,
              fd.department_name AS from_department_name,
              td.department_name AS to_department_name
       FROM task_transfer_history th
       LEFT JOIN grievance_tasks gt ON gt.task_id = th.task_id
       LEFT JOIN departments fd ON fd.department_id = th.from_department_id
       LEFT JOIN departments td ON td.department_id = th.to_department_id
       WHERE th.task_id = ?
       ORDER BY th.created_at ASC`
    )
    .all<Record<string, unknown>>(taskId);

  const transfers: TaskTransferRecord[] = rows.map((r) => ({
    transfer_id: String(r.transfer_id),
    grievance_id: String(r.grievance_id),
    task_id: String(r.task_id),
    task_code: r.task_code ? String(r.task_code) : undefined,
    task_title: r.task_title ? String(r.task_title) : undefined,
    from_department_id: String(r.from_department_id),
    from_department_name: r.from_department_name ? String(r.from_department_name) : undefined,
    to_department_id: String(r.to_department_id),
    to_department_name: r.to_department_name ? String(r.to_department_name) : undefined,
    from_user_id: r.from_user_id ? String(r.from_user_id) : null,
    to_user_id: r.to_user_id ? String(r.to_user_id) : null,
    transferred_by_user_id: r.transferred_by_user_id ? String(r.transferred_by_user_id) : null,
    transferred_by_name: r.transferred_by_name ? String(r.transferred_by_name) : null,
    reason: String(r.reason),
    state_fingerprint: String(r.state_fingerprint),
    progress_detected: Boolean(r.progress_detected),
    blocked_as_loop: Boolean(r.blocked_as_loop),
    transfer_status: String(r.transfer_status || "ALLOWED") as TaskTransferRecord["transfer_status"],
    material_change_details: r.material_change_details ? String(r.material_change_details) : null,
    created_at: String(r.created_at),
  }));

  return { ok: true as const, taskId, grievanceId: taskRow.grievance_id, transfers };
}

export async function listHandoffAlerts(
  session: SessionContext,
  filters?: { status?: string; grievanceId?: string; includeHistory?: boolean }
) {
  if (!isSeniorAuthoritySession(session)) {
    return {
      ok: false as const,
      error: "Forbidden: Senior Officer (D020 / Category Officer / Admin) access required.",
      httpStatus: 403 as const,
    };
  }

  const cacheKey = `dept:handoff_alerts:${filters?.status ?? "ALL"}:${filters?.grievanceId ?? "*"}:${filters?.includeHistory !== false}`;
  return getCachedAsync(cacheKey, 20_000, async () => {
  const db = await getDb();
  const conds: string[] = [];
  const params: unknown[] = [];
  if (filters?.status && filters.status !== "ALL") {
    conds.push("ha.status = ?");
    params.push(filters.status);
  }
  if (filters?.grievanceId) {
    conds.push("ha.grievance_id = ?");
    params.push(filters.grievanceId);
  }
  const where = conds.length > 0 ? `WHERE ${conds.join(" AND ")}` : "";

  const [alertRows, rule] = await Promise.all([
    db
      .prepare(
        `SELECT ha.*, gt.task_code, gt.title AS task_title, gt.description AS task_description,
                gt.status AS task_status, gt.department_id AS current_department_id,
                gt.progress_note, gt.completion_remarks, gt.reviewer_comment,
                g.category_id, g.broad_location_taluka, g.broad_location_locality
         FROM task_handoff_alerts ha
         LEFT JOIN grievance_tasks gt ON gt.task_id = ha.task_id
         LEFT JOIN grievances g ON g.grievance_id = ha.grievance_id
         ${where}
         ORDER BY CASE ha.status WHEN 'OPEN' THEN 0 WHEN 'UNDER_REVIEW' THEN 1 ELSE 2 END, ha.created_at DESC
         LIMIT 100`
      )
      .all<Record<string, unknown>>(...params),
    loadActiveLoopRule(db),
  ]);

  const taskIds = Array.from(new Set(alertRows.map((a) => String(a.task_id))));
  const transfersByTask = new Map<string, TaskTransferRecord[]>();
  const evidenceByTask = new Map<string, GrievanceTaskEvidenceView[]>();

  if (taskIds.length > 0 && filters?.includeHistory !== false) {
    const ph = taskIds.map(() => "?").join(",");
    const [trRows, evRows] = await Promise.all([
      db
        .prepare(
          `SELECT th.*, gt.task_code, gt.title AS task_title,
                  fd.department_name AS from_department_name,
                  td.department_name AS to_department_name
           FROM task_transfer_history th
           LEFT JOIN grievance_tasks gt ON gt.task_id = th.task_id
           LEFT JOIN departments fd ON fd.department_id = th.from_department_id
           LEFT JOIN departments td ON td.department_id = th.to_department_id
           WHERE th.task_id IN (${ph})
           ORDER BY th.created_at ASC`
        )
        .all<Record<string, unknown>>(...taskIds),
      db
        .prepare(`SELECT * FROM grievance_task_evidence WHERE task_id IN (${ph}) ORDER BY created_at DESC`)
        .all<Record<string, unknown>>(...taskIds),
    ]);

    for (const r of trRows) {
      const tid = String(r.task_id);
      const list = transfersByTask.get(tid) ?? [];
      list.push({
        transfer_id: String(r.transfer_id),
        grievance_id: String(r.grievance_id),
        task_id: tid,
        task_code: r.task_code ? String(r.task_code) : undefined,
        task_title: r.task_title ? String(r.task_title) : undefined,
        from_department_id: String(r.from_department_id),
        from_department_name: r.from_department_name ? String(r.from_department_name) : undefined,
        to_department_id: String(r.to_department_id),
        to_department_name: r.to_department_name ? String(r.to_department_name) : undefined,
        from_user_id: r.from_user_id ? String(r.from_user_id) : null,
        to_user_id: r.to_user_id ? String(r.to_user_id) : null,
        transferred_by_user_id: r.transferred_by_user_id ? String(r.transferred_by_user_id) : null,
        transferred_by_name: r.transferred_by_name ? String(r.transferred_by_name) : null,
        reason: String(r.reason),
        state_fingerprint: String(r.state_fingerprint),
        progress_detected: Boolean(r.progress_detected),
        blocked_as_loop: Boolean(r.blocked_as_loop),
        transfer_status: String(r.transfer_status || "ALLOWED") as TaskTransferRecord["transfer_status"],
        material_change_details: r.material_change_details ? String(r.material_change_details) : null,
        created_at: String(r.created_at),
      });
      transfersByTask.set(tid, list);
    }

    for (const ev of evRows) {
      const mapped = mapEvidenceRow(ev);
      const list = evidenceByTask.get(mapped.task_id) ?? [];
      list.push(mapped);
      evidenceByTask.set(mapped.task_id, list);
    }
  }

  const alerts = alertRows.map((a) => {
    let involved: string[] = [];
    try {
      const parsed = JSON.parse(String(a.involved_departments_json ?? "[]"));
      if (Array.isArray(parsed)) involved = parsed.map(String);
    } catch {
      involved = [];
    }
    const tid = String(a.task_id);
    return {
      alert_id: String(a.alert_id),
      grievance_id: String(a.grievance_id),
      task_id: tid,
      task_code: a.task_code ? String(a.task_code) : undefined,
      task_title: a.task_title ? String(a.task_title) : undefined,
      task_description: a.task_description ? String(a.task_description) : undefined,
      task_status: a.task_status ? normalizeTaskStatus(String(a.task_status)) : undefined,
      current_department_id: a.current_department_id ? String(a.current_department_id) : undefined,
      progress_note: a.progress_note ? String(a.progress_note) : "",
      cycle_path: String(a.cycle_path),
      involved_departments: involved,
      original_department_id: a.original_department_id ? String(a.original_department_id) : involved[0] ?? null,
      transfer_count: Number(a.transfer_count ?? (transfersByTask.get(tid)?.length ?? 0)),
      accountable_department_id: a.accountable_department_id ? String(a.accountable_department_id) : null,
      accountable_officer_id: a.accountable_officer_id ? String(a.accountable_officer_id) : null,
      assigned_senior_user_id: String(a.assigned_senior_user_id),
      assigned_senior_name: String(a.assigned_senior_name),
      reason: String(a.reason),
      status: String(a.status) as TaskHandoffAlertRecord["status"],
      reviewer_user_id: a.reviewer_user_id ? String(a.reviewer_user_id) : null,
      reviewer_name: a.reviewer_name ? String(a.reviewer_name) : null,
      resolution_action: a.resolution_action ? (String(a.resolution_action) as TaskHandoffAlertRecord["resolution_action"]) : null,
      resolution_remarks: a.resolution_remarks ? String(a.resolution_remarks) : null,
      reviewed_at: a.reviewed_at ? String(a.reviewed_at) : null,
      created_at: String(a.created_at),
      resolved_at: a.resolved_at ? String(a.resolved_at) : null,
      transferHistory: transfersByTask.get(tid) ?? [],
      evidence: evidenceByTask.get(tid) ?? [],
    };
  });

  return { ok: true as const, alerts, rule };
  });
}

export async function reviewHandoffAlert(
  session: SessionContext,
  alertId: string,
  input: { remarks: string }
) {
  const db = await getDb();
  const alertRow = await db
    .prepare("SELECT * FROM task_handoff_alerts WHERE alert_id = ?")
    .get<Record<string, unknown>>(alertId);
  if (!alertRow) {
    return { ok: false as const, error: "Hand-off alert not found.", httpStatus: 404 as const };
  }
  if (!isSeniorAuthoritySession(session, String(alertRow.assigned_senior_user_id))) {
    return {
      ok: false as const,
      error: "Forbidden: only authorized Senior Officers can review hand-off alerts.",
      httpStatus: 403 as const,
    };
  }
  if (!input.remarks?.trim()) {
    return { ok: false as const, error: "Mandatory review remarks are required.", httpStatus: 400 as const };
  }
  if (String(alertRow.status) === "RESOLVED") {
    return { ok: false as const, error: "Alert is already resolved.", httpStatus: 409 as const };
  }

  const now = new Date().toISOString();
  await db.transaction(async (tx) => {
    await tx
      .prepare(
        `UPDATE task_handoff_alerts
         SET status = 'UNDER_REVIEW', reviewer_user_id = ?, reviewer_name = ?,
             resolution_remarks = ?, reviewed_at = ?
         WHERE alert_id = ?`
      )
      .run(session.userId ?? session.role, session.actorName, input.remarks.trim(), now, alertId);

    await writeTaskAuditEvent(tx, {
      grievanceId: String(alertRow.grievance_id),
      actorType: "HUMAN",
      actorRole: session.role,
      actorName: session.actorName,
      action: "HANDOFF_ALERT_REVIEWED",
      explanation: `Senior Officer reviewed alert ${alertId}: ${input.remarks.trim()}`,
      evidence: [`Alert ID: ${alertId}`, `Task ID: ${String(alertRow.task_id)}`],
      policyRationale: "Senior review recorded prior to binding department assignment.",
      nowIso: now,
    });
  });

  invalidateAllOperationalCaches();
  return { ok: true as const, alertId, status: "UNDER_REVIEW" as const };
}

export async function resolveHandoffAlert(
  session: SessionContext,
  alertId: string,
  input: {
    action?: "ASSIGN_DEPARTMENT" | "APPROVE_TRANSFER" | "RETURN_FOR_CLARIFICATION";
    targetDepartmentId?: string;
    remarks: string;
  }
) {
  const db = await getDb();
  const alertRow = await db
    .prepare("SELECT * FROM task_handoff_alerts WHERE alert_id = ?")
    .get<Record<string, unknown>>(alertId);
  if (!alertRow) {
    return { ok: false as const, error: "Hand-off alert not found.", httpStatus: 404 as const };
  }

  const taskId = String(alertRow.task_id);
  const taskRow = await db
    .prepare("SELECT * FROM grievance_tasks WHERE task_id = ?")
    .get<Record<string, unknown>>(taskId);
  if (!taskRow) {
    return { ok: false as const, error: "Linked task not found.", httpStatus: 404 as const };
  }

  const seniorId = taskRow.senior_owner_user_id ? String(taskRow.senior_owner_user_id) : String(alertRow.assigned_senior_user_id);
  if (!isSeniorAuthoritySession(session, seniorId)) {
    return {
      ok: false as const,
      error: "Forbidden: only a Senior Officer (D020 Coordination / Category Officer / Admin) can resolve hand-off alerts.",
      httpStatus: 403 as const,
    };
  }
  const remarks = input.remarks?.trim();
  if (!remarks) {
    return { ok: false as const, error: "Mandatory remarks are required to resolve a hand-off alert.", httpStatus: 400 as const };
  }
  if (String(alertRow.status) === "RESOLVED") {
    return { ok: false as const, error: "Alert is already resolved.", httpStatus: 409 as const };
  }

  const action = input.action ?? "ASSIGN_DEPARTMENT";
  const targetDeptId =
    action === "RETURN_FOR_CLARIFICATION"
      ? (input.targetDepartmentId?.trim() || String(alertRow.accountable_department_id || taskRow.department_id))
      : input.targetDepartmentId?.trim();

  if (!targetDeptId) {
    return { ok: false as const, error: "targetDepartmentId is required.", httpStatus: 400 as const };
  }

  const dept = await db
    .prepare("SELECT department_id, department_name FROM departments WHERE department_id = ?")
    .get<{ department_id: string; department_name: string }>(targetDeptId);
  if (!dept) {
    return { ok: false as const, error: "Target department not found.", httpStatus: 404 as const };
  }

  const grievanceId = String(taskRow.grievance_id);
  const now = new Date().toISOString();

  const res = await db.transaction(async (tx) => {
    const lockedTask = await tx
      .prepare("SELECT * FROM grievance_tasks WHERE task_id = ? FOR UPDATE")
      .get<Record<string, unknown>>(taskId);
    if (!lockedTask) {
      return { ok: false as const, error: "Linked task not found.", httpStatus: 404 as const };
    }

    const blocking = await tx
      .prepare(
        `SELECT 1 FROM task_dependencies td
         JOIN grievance_tasks up ON up.task_id = td.depends_on_task_id
         WHERE td.task_id = ? AND up.status != 'COMPLETED'
         LIMIT 1`
      )
      .get(taskId);

    const restoredStatus: GrievanceTaskStatus =
      action === "RETURN_FOR_CLARIFICATION"
        ? "RETURNED_FOR_CORRECTION"
        : blocking
          ? "BLOCKED"
          : "AVAILABLE";

    const owner = await resolveDefaultDepartmentOwner(tx, dept.department_id);
    const nextNote = `[Senior Directive (${action}) by ${session.actorName}] ${remarks}`;
    const nextFp = computeTaskStateFingerprint({
      status: restoredStatus,
      title: String(lockedTask.title ?? ""),
      description: String(lockedTask.description ?? ""),
      progressNote: nextNote,
      completionRemarks: lockedTask.completion_remarks ? String(lockedTask.completion_remarks) : "",
      evidenceCount: Number(lockedTask.evidence_count ?? 0),
    });
    const semanticFp = computeSemanticWorkFingerprint({
      title: String(lockedTask.title ?? ""),
      description: String(lockedTask.description ?? ""),
      progressNote: nextNote,
      completionRemarks: lockedTask.completion_remarks ? String(lockedTask.completion_remarks) : "",
      evidenceCount: Number(lockedTask.evidence_count ?? 0),
      completionState: restoredStatus,
    });

    await tx
      .prepare(
        `UPDATE grievance_tasks
         SET department_id = ?, assigned_owner_user_id = ?, assigned_owner_name = ?,
             assigned_staff_id = NULL, assigned_staff_name = NULL,
             status = ?, loop_frozen = 0, needs_senior_review = 0,
             progress_note = ?, reviewer_user_id = ?, reviewer_name = ?,
             reviewer_comment = ?, reviewed_at = ?, state_fingerprint = ?, updated_at = ?
         WHERE task_id = ?`
      )
      .run(
        dept.department_id,
        owner.userId,
        owner.fullName,
        restoredStatus,
        nextNote,
        session.userId ?? session.role,
        session.actorName,
        remarks,
        now,
        nextFp,
        now,
        taskId
      );

    await tx
      .prepare(
        `UPDATE task_handoff_alerts
         SET status = 'RESOLVED', reviewer_user_id = ?, reviewer_name = ?,
             resolution_action = ?, resolution_remarks = ?,
             reviewed_at = COALESCE(reviewed_at, ?), resolved_at = ?
         WHERE alert_id = ?`
      )
      .run(
        session.userId ?? session.role,
        session.actorName,
        action,
        remarks,
        now,
        now,
        alertId
      );

    // Log senior resolution in transfer history so subsequent legitimate hand-offs aren't falsely flagged
    await tx
      .prepare(
        `INSERT INTO task_transfer_history (
           transfer_id, grievance_id, task_id, from_department_id, to_department_id,
           from_user_id, to_user_id, transferred_by_user_id, transferred_by_name,
           reason, state_fingerprint, progress_detected, blocked_as_loop,
           transfer_status, material_change_details, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0, ?, ?, ?)`
      )
      .run(
        `TRF-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
        grievanceId,
        taskId,
        String(lockedTask.department_id),
        dept.department_id,
        seniorId,
        owner.userId,
        session.userId ?? session.role,
        session.actorName,
        `[${action}] ${remarks}`,
        semanticFp,
        action === "RETURN_FOR_CLARIFICATION" ? "RETURNED_FOR_CLARIFICATION" : "SENIOR_APPROVED",
        `Senior Officer (${session.actorName}) resolved alert ${alertId} via ${action}`,
        now
      );

    await writeTaskAuditEvent(tx, {
      grievanceId,
      actorType: "HUMAN",
      actorRole: session.role,
      actorName: session.actorName,
      action: "TASK_LOOP_RESOLVED_BY_SENIOR",
      explanation: `Senior officer resolved hand-off alert ${alertId} (${action}) on ${String(lockedTask.task_code)}, assigning ${dept.department_id} (${dept.department_name}): ${remarks}`,
      evidence: [`Alert ID: ${alertId}`, `Task ID: ${taskId}`, `Action: ${action}`, `Assigned Dept: ${dept.department_id}`],
      policyRationale: "Senior intervention assigned binding departmental ownership and resolved hand-off loop.",
      nowIso: now,
    });

    if (owner.userId) {
      await emitInternalTaskNotification(tx, {
        grievanceId,
        channel: "DEPT_PORTAL",
        recipient: owner.userId,
        message: `Senior Officer resolved loop alert ${alertId} (${action}) on ${String(lockedTask.task_code)}. Assigned to ${dept.department_id} (${restoredStatus}): ${remarks}`,
        idempotencyKey: `alert-resolved:${alertId}:${owner.userId}`,
        nowIso: now,
      });
    }

    return {
      ok: true as const,
      alertId,
      taskId,
      action,
      status: restoredStatus,
      assignedDepartmentId: dept.department_id,
      assignedOwner: owner,
    };
  });

  invalidateAllOperationalCaches();
  return res;
}

export async function resolveTaskHandoffLoop(
  session: SessionContext,
  taskId: string,
  input: {
    targetDepartmentId: string;
    resolutionNote: string;
    action?: "ASSIGN_DEPARTMENT" | "APPROVE_TRANSFER" | "RETURN_FOR_CLARIFICATION";
  }
) {
  const db = await getDb();
  const openAlert = await db
    .prepare(
      `SELECT alert_id FROM task_handoff_alerts
       WHERE task_id = ? AND status IN ('OPEN', 'UNDER_REVIEW')
       ORDER BY created_at DESC LIMIT 1`
    )
    .get<{ alert_id: string }>(taskId);

  if (!openAlert) {
    return { ok: false as const, error: "No active hand-off alert found for this task.", httpStatus: 404 as const };
  }
  return resolveHandoffAlert(session, openAlert.alert_id, {
    action: input.action ?? "ASSIGN_DEPARTMENT",
    targetDepartmentId: input.targetDepartmentId,
    remarks: input.resolutionNote,
  });
}

export async function uploadGrievanceTaskEvidence(
  session: SessionContext,
  taskId: string,
  input: {
    workPerformed: string;
    completionRemarks: string;
    submitForApproval?: boolean;
    files: File[];
  }
) {
  if (!session.isAuthenticated || !session.userId || session.role === "CITIZEN") {
    return { ok: false as const, error: "Forbidden: authorized staff or officer required.", httpStatus: 403 as const };
  }

  const db = await getDb();
  const taskRow = await db
    .prepare("SELECT * FROM grievance_tasks WHERE task_id = ?")
    .get<Record<string, unknown>>(taskId);
  if (!taskRow) {
    return { ok: false as const, error: "Linked task not found.", httpStatus: 404 as const };
  }

  const taskDeptId = String(taskRow.department_id);
  const assignedStaffId = taskRow.assigned_staff_id ? String(taskRow.assigned_staff_id) : null;
  if (!canDepartmentMutateTask(session, taskDeptId, assignedStaffId)) {
    return {
      ok: false as const,
      error: `Forbidden: task belongs to ${taskDeptId} or another staff member.`,
      httpStatus: 403 as const,
    };
  }

  const currentStatus = normalizeTaskStatus(String(taskRow.status));
  if (currentStatus === "BLOCKED") {
    return {
      ok: false as const,
      error: "Task is BLOCKED by incomplete prerequisites; cannot upload completion evidence yet.",
      httpStatus: 409 as const,
    };
  }
  if (currentStatus === "NEEDS_SENIOR_REVIEW" || Boolean(taskRow.loop_frozen)) {
    return {
      ok: false as const,
      error: "Task requires Senior Officer review before submitting evidence.",
      httpStatus: 409 as const,
    };
  }
  if (currentStatus === "COMPLETED" || currentStatus === "CANCELLED") {
    return { ok: false as const, error: `Cannot submit evidence on a ${currentStatus} task.`, httpStatus: 400 as const };
  }

  if (!input.workPerformed.trim() && !input.completionRemarks.trim()) {
    return { ok: false as const, error: "workPerformed or completionRemarks is required.", httpStatus: 400 as const };
  }

  for (const file of input.files) {
    if (file.size > MAX_EVIDENCE_BYTES) {
      return { ok: false as const, error: `File ${file.name} exceeds the 5 MB limit.`, httpStatus: 400 as const };
    }
    if (!ALLOWED_EVIDENCE_MIME.has(file.type)) {
      return {
        ok: false as const,
        error: `Unsupported file type (${file.type || "unknown"}). Allowed: JPEG, PNG, WebP, PDF.`,
        httpStatus: 400 as const,
      };
    }
  }

  const now = new Date().toISOString();
  const savedIds: string[] = [];
  const filesToSave: Array<File | null> = input.files.length > 0 ? input.files : [null];
  const grievanceId = String(taskRow.grievance_id);

  for (const file of filesToSave) {
    const evidenceId = `GTE-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    let storagePath: string | null = null;
    let safeName: string | null = null;
    if (file) {
      safeName = path.basename(file.name).replace(/[^a-zA-Z0-9._-]/g, "_") || `evidence-${evidenceId}`;
      const bytes = Buffer.from(await file.arrayBuffer());
      const objectKey = `grievance-task-evidence/${taskId}/${evidenceId}-${safeName}`;
      try {
        await uploadStorageObject(
          GRIEVANCE_UPLOADS_BUCKET,
          objectKey,
          bytes,
          file.type || "application/octet-stream"
        );
        storagePath = `supabase://${GRIEVANCE_UPLOADS_BUCKET}/${objectKey}`;
      } catch {
        const dir = path.join(UPLOADS_DIR, "grievance-task-evidence", taskId);
        fs.mkdirSync(dir, { recursive: true });
        const localPath = path.join(dir, `${evidenceId}-${safeName}`);
        fs.writeFileSync(localPath, bytes);
        storagePath = localPath;
      }
    }

    await db
      .prepare(
        `INSERT INTO grievance_task_evidence (
           evidence_id, task_id, grievance_id, submitted_by_user_id, submitted_by_name,
           work_performed, completion_remarks, file_name, mime_type, size_bytes, storage_path,
           review_status, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?)`
      )
      .run(
        evidenceId,
        taskId,
        grievanceId,
        session.userId,
        session.actorName,
        input.workPerformed.trim(),
        input.completionRemarks.trim(),
        safeName,
        file?.type ?? null,
        file?.size ?? 0,
        storagePath,
        now
      );
    savedIds.push(evidenceId);
  }

  const nextStatus: GrievanceTaskStatus =
    input.submitForApproval === false ? "IN_PROGRESS" : "SUBMITTED_FOR_APPROVAL";
  const nextEvidenceCount = Number(taskRow.evidence_count ?? 0) + savedIds.length;
  const nextNote = input.workPerformed.trim() || String(taskRow.progress_note ?? "");
  const nextRemarks = input.completionRemarks.trim() || (taskRow.completion_remarks ? String(taskRow.completion_remarks) : "");
  const nextFp = computeTaskStateFingerprint({
    status: nextStatus,
    title: String(taskRow.title ?? ""),
    description: String(taskRow.description ?? ""),
    progressNote: nextNote,
    completionRemarks: nextRemarks,
    evidenceCount: nextEvidenceCount,
  });

  await db.transaction(async (tx) => {
    await tx
      .prepare(
        `UPDATE grievance_tasks
         SET status = ?, started_at = COALESCE(started_at, ?),
             progress_note = ?, completion_remarks = ?, evidence_count = ?,
             state_fingerprint = ?, updated_at = ?
         WHERE task_id = ?`
      )
      .run(nextStatus, now, nextNote, nextRemarks, nextEvidenceCount, nextFp, now, taskId);

    await writeTaskAuditEvent(tx, {
      grievanceId,
      actorType: "HUMAN",
      actorRole: session.role,
      actorName: session.actorName,
      action: nextStatus === "SUBMITTED_FOR_APPROVAL" ? "TASK_SUBMITTED_FOR_APPROVAL" : "TASK_EVIDENCE_UPLOADED",
      explanation: `${String(taskRow.task_code)} (${taskDeptId}): ${input.workPerformed.trim()}`,
      evidence: savedIds.map((id) => `Evidence ID: ${id}`),
      policyRationale: "Department task evidence recorded and queued for Departmental Officer verification.",
      nowIso: now,
    });

    if (nextStatus === "SUBMITTED_FOR_APPROVAL" && taskRow.assigned_owner_user_id) {
      await emitInternalTaskNotification(tx, {
        grievanceId,
        channel: "DEPT_PORTAL",
        recipient: String(taskRow.assigned_owner_user_id),
        message: `Task ${String(taskRow.task_code)} (${String(taskRow.title)}) submitted for approval by ${session.actorName}.`,
        idempotencyKey: `task-submit-approval:${taskId}:${savedIds[0]}`,
        nowIso: now,
      });
    }
  });

  invalidateAllOperationalCaches();
  return { ok: true as const, evidenceIds: savedIds, status: nextStatus, evidenceCount: nextEvidenceCount };
}

export async function getGrievanceTaskEvidenceList(session: SessionContext, taskId: string) {
  if (!session.isAuthenticated || !session.userId || session.role === "CITIZEN") {
    return { ok: false as const, error: "Forbidden.", httpStatus: 403 as const };
  }
  const db = await getDb();
  const taskRow = await db
    .prepare("SELECT task_id, department_id, assigned_staff_id FROM grievance_tasks WHERE task_id = ?")
    .get<{ task_id: string; department_id: string; assigned_staff_id: string | null }>(taskId);
  if (!taskRow) {
    return { ok: false as const, error: "Task not found.", httpStatus: 404 as const };
  }
  if (!canDepartmentMutateTask(session, taskRow.department_id, taskRow.assigned_staff_id) && !isSeniorAuthoritySession(session)) {
    return { ok: false as const, error: "Forbidden: task outside your scope.", httpStatus: 403 as const };
  }
  const rows = await db
    .prepare("SELECT * FROM grievance_task_evidence WHERE task_id = ? ORDER BY created_at DESC")
    .all<Record<string, unknown>>(taskId);
  return { ok: true as const, evidence: rows.map(mapEvidenceRow) };
}

export async function getGrievanceTaskEvidenceFile(session: SessionContext, evidenceId: string) {
  if (!session.isAuthenticated || !session.userId || session.role === "CITIZEN") {
    return { ok: false as const, error: "Forbidden.", httpStatus: 403 as const };
  }
  const db = await getDb();
  const row = await db
    .prepare(
      `SELECT e.*, t.department_id, t.assigned_staff_id
       FROM grievance_task_evidence e
       JOIN grievance_tasks t ON t.task_id = e.task_id
       WHERE e.evidence_id = ?`
    )
    .get<Record<string, unknown>>(evidenceId);
  if (!row) {
    return { ok: false as const, error: "Evidence record not found.", httpStatus: 404 as const };
  }
  const deptId = String(row.department_id);
  const staffId = row.assigned_staff_id ? String(row.assigned_staff_id) : null;
  if (!canDepartmentMutateTask(session, deptId, staffId) && !isSeniorAuthoritySession(session)) {
    return { ok: false as const, error: "Forbidden.", httpStatus: 403 as const };
  }

  const rawPath = String(row.storage_path || "");
  if (!rawPath) {
    return { ok: false as const, error: "No file attached to this evidence record.", httpStatus: 404 as const };
  }

  let data: Buffer | null = null;
  const supabasePrefix = `supabase://${GRIEVANCE_UPLOADS_BUCKET}/`;
  if (rawPath.startsWith(supabasePrefix)) {
    data = await downloadStorageObject(GRIEVANCE_UPLOADS_BUCKET, rawPath.slice(supabasePrefix.length));
  } else {
    const resolvedBase = path.resolve(UPLOADS_DIR);
    const fullPath = path.resolve(rawPath);
    if (fullPath.startsWith(resolvedBase + path.sep) && fs.existsSync(fullPath)) {
      data = fs.readFileSync(fullPath);
    }
  }

  if (!data) {
    return { ok: false as const, error: "Evidence file unavailable.", httpStatus: 404 as const };
  }

  return {
    ok: true as const,
    data,
    mimeType: String(row.mime_type || "application/octet-stream"),
    fileName: String(row.file_name || evidenceId).replace(/[^\w.\- ]/g, "_"),
  };
}
