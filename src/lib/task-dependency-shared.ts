import crypto from "node:crypto";
import { canAccessGrievance, getEffectiveDeptScope, isStaffRole } from "./auth";
import type { DbClient } from "./db";
import type { PriorityLevel, SessionContext } from "./types";

export type GrievanceTaskStatus =
  | "BLOCKED"
  | "AVAILABLE"
  | "ASSIGNED"
  | "IN_PROGRESS"
  | "SUBMITTED_FOR_APPROVAL"
  | "RETURNED_FOR_CORRECTION"
  | "COMPLETED"
  | "CANCELLED"
  | "NEEDS_SENIOR_REVIEW";

export interface GrievanceTaskEvidenceView {
  evidence_id: string;
  task_id: string;
  grievance_id: string;
  submitted_by_user_id: string;
  submitted_by_name: string;
  work_performed: string;
  completion_remarks: string;
  file_name: string | null;
  mime_type: string | null;
  size_bytes: number;
  storage_path: string | null;
  review_status: "PENDING" | "APPROVED" | "RETURNED";
  reviewer_user_id: string | null;
  reviewer_comment: string | null;
  created_at: string;
  reviewed_at: string | null;
}

export interface GrievanceTaskView {
  task_id: string;
  grievance_id: string;
  task_code: string;
  department_id: string;
  department_name: string;
  assigned_owner_user_id: string | null;
  assigned_owner_name: string | null;
  assigned_staff_id: string | null;
  assigned_staff_name: string | null;
  linked_staff_task_id: string | null;
  title: string;
  description: string;
  priority: PriorityLevel;
  status: GrievanceTaskStatus;
  is_required: boolean;
  due_date: string | null;
  started_at: string | null;
  completed_at: string | null;
  completion_remarks: string | null;
  progress_note: string;
  evidence_count: number;
  evidence?: GrievanceTaskEvidenceView[];
  state_fingerprint: string;
  loop_frozen: boolean;
  needs_senior_review: boolean;
  senior_owner_user_id: string | null;
  senior_owner_name: string | null;
  created_by_user_id: string | null;
  created_by_name: string | null;
  assigned_by_user_id: string | null;
  assigned_by_name: string | null;
  reviewer_user_id: string | null;
  reviewer_name: string | null;
  reviewer_comment: string | null;
  reviewed_at: string | null;
  blockedBy: Array<{ task_id: string; task_code: string; title: string; department_id: string; status: string }>;
  unlocks: Array<{ task_id: string; task_code: string; title: string; department_id: string; status: string }>;
  created_at: string;
  updated_at: string;
}

export interface TaskTransferRecord {
  transfer_id: string;
  grievance_id: string;
  task_id: string;
  task_code?: string;
  task_title?: string;
  from_department_id: string;
  from_department_name?: string;
  to_department_id: string;
  to_department_name?: string;
  from_user_id: string | null;
  to_user_id: string | null;
  transferred_by_user_id: string | null;
  transferred_by_name: string | null;
  reason: string;
  state_fingerprint: string;
  progress_detected: boolean;
  blocked_as_loop: boolean;
  transfer_status: "ALLOWED" | "BLOCKED_LOOP" | "SENIOR_APPROVED" | "RETURNED_FOR_CLARIFICATION";
  material_change_details: string | null;
  created_at: string;
}

export interface TaskHandoffAlertRecord {
  alert_id: string;
  grievance_id: string;
  task_id: string;
  task_code?: string;
  task_title?: string;
  task_status?: string;
  cycle_path: string;
  involved_departments: string[];
  original_department_id: string | null;
  transfer_count: number;
  accountable_department_id: string | null;
  accountable_officer_id: string | null;
  assigned_senior_user_id: string;
  assigned_senior_name: string;
  reason: string;
  status: "OPEN" | "UNDER_REVIEW" | "RESOLVED";
  reviewer_user_id: string | null;
  reviewer_name: string | null;
  resolution_action: "ASSIGN_DEPARTMENT" | "APPROVE_TRANSFER" | "RETURN_FOR_CLARIFICATION" | null;
  resolution_remarks: string | null;
  reviewed_at: string | null;
  created_at: string;
  resolved_at: string | null;
}

export interface LoopDetectionRuleRecord {
  rule_id: string;
  rule_name: string;
  max_unchanged_revisits: number;
  min_transfers_before_loop: number;
  require_material_change: boolean;
  freeze_on_loop: boolean;
  auto_escalate_to_senior: boolean;
  is_active: boolean;
  updated_by: string | null;
  updated_at: string;
}

export function normalizeTaskStatus(raw: string): GrievanceTaskStatus {
  const up = raw.trim().toUpperCase();
  if (up === "READY") return "AVAILABLE";
  if (up === "FROZEN_LOOP") return "NEEDS_SENIOR_REVIEW";
  const allowed: GrievanceTaskStatus[] = [
    "BLOCKED",
    "AVAILABLE",
    "ASSIGNED",
    "IN_PROGRESS",
    "SUBMITTED_FOR_APPROVAL",
    "RETURNED_FOR_CORRECTION",
    "COMPLETED",
    "CANCELLED",
    "NEEDS_SENIOR_REVIEW",
  ];
  return allowed.includes(up as GrievanceTaskStatus)
    ? (up as GrievanceTaskStatus)
    : "AVAILABLE";
}

export function computeTaskStateFingerprint(
  statusOrInput:
    | string
    | {
        status?: string;
        title?: string;
        description?: string;
        progressNote?: string;
        completionRemarks?: string | null;
        evidenceCount?: number;
      },
  progressNote = "",
  evidenceCount = 0
): string {
  if (typeof statusOrInput === "string") {
    const normalized = `${normalizeTaskStatus(statusOrInput)}|${progressNote.trim()}|${Math.max(0, Number(evidenceCount || 0))}`;
    return crypto.createHash("sha256").update(normalized).digest("hex").slice(0, 16);
  }
  const normalized = [
    (statusOrInput.title ?? "").trim().toLowerCase(),
    (statusOrInput.description ?? "").trim().toLowerCase(),
    normalizeTaskStatus(statusOrInput.status ?? "AVAILABLE"),
    (statusOrInput.progressNote ?? "").trim(),
    (statusOrInput.completionRemarks ?? "").trim(),
    String(Math.max(0, Number(statusOrInput.evidenceCount ?? 0))),
  ].join("|");
  return crypto.createHash("sha256").update(normalized).digest("hex").slice(0, 16);
}

/**
 * Semantic fingerprint excluding transient assignment/status labels so transferring an
 * untouched AVAILABLE/ASSIGNED task with identical scope, notes, remarks, and evidence
 * is recognized as unchanged work.
 */
export function computeSemanticWorkFingerprint(input: {
  title?: string;
  description?: string;
  progressNote?: string;
  completionRemarks?: string | null;
  evidenceCount?: number;
  completionState?: string;
}): string {
  const raw = [
    (input.title ?? "").trim().toLowerCase(),
    (input.description ?? "").trim().toLowerCase(),
    (input.progressNote ?? "").trim(),
    (input.completionRemarks ?? "").trim(),
    String(Math.max(0, Number(input.evidenceCount ?? 0))),
    (input.completionState ?? "INCOMPLETE").trim().toUpperCase(),
  ].join("|");
  return crypto.createHash("sha256").update(raw).digest("hex").slice(0, 16);
}

export async function resolveDefaultDepartmentOwner(
  dbClient: DbClient,
  departmentId: string
): Promise<{ userId: string | null; fullName: string | null }> {
  const officer = await dbClient
    .prepare(
      `SELECT u.user_id, u.full_name
       FROM staff_assignments sa
       JOIN users u ON u.user_id = sa.user_id
       WHERE sa.department_id = ? AND u.is_active = 1 AND u.role = 'DEPT_OFFICER'
       ORDER BY u.user_id ASC
       LIMIT 1`
    )
    .get<{ user_id: string; full_name: string }>(departmentId);
  if (officer) return { userId: officer.user_id, fullName: officer.full_name };

  const dept = await dbClient
    .prepare("SELECT department_name FROM departments WHERE department_id = ?")
    .get<{ department_name: string }>(departmentId);
  return { userId: null, fullName: dept ? `${dept.department_name} Desk` : null };
}

export async function resolveSeniorAuthority(
  dbClient: DbClient,
  grievanceCategoryId?: string | null
): Promise<{ userId: string; fullName: string }> {
  const coord = await dbClient
    .prepare(
      `SELECT u.user_id, u.full_name
       FROM staff_assignments sa
       JOIN users u ON u.user_id = sa.user_id
       WHERE sa.department_id = 'D020' AND u.is_active = 1 AND u.role = 'DEPT_OFFICER'
       ORDER BY u.user_id ASC
       LIMIT 1`
    )
    .get<{ user_id: string; full_name: string }>();
  if (coord) return { userId: coord.user_id, fullName: coord.full_name };

  if (grievanceCategoryId) {
    const catOff = await dbClient
      .prepare(
        `SELECT u.user_id, u.full_name
         FROM staff_assignments sa
         JOIN users u ON u.user_id = sa.user_id
         WHERE sa.category_id = ? AND u.is_active = 1 AND u.role = 'CATEGORY_OFFICER'
         ORDER BY u.user_id ASC
         LIMIT 1`
      )
      .get<{ user_id: string; full_name: string }>(grievanceCategoryId);
    if (catOff) return { userId: catOff.user_id, fullName: catOff.full_name };
  }

  const admin = await dbClient
    .prepare(
      `SELECT user_id, full_name FROM users WHERE role = 'ADMIN' AND is_active = 1 ORDER BY user_id ASC LIMIT 1`
    )
    .get<{ user_id: string; full_name: string }>();
  return {
    userId: admin?.user_id ?? "USR-ADMIN-01",
    fullName: admin?.full_name ?? "System Administrator",
  };
}

export async function canSessionViewGrievanceWorkflow(
  dbClient: DbClient,
  session: SessionContext,
  grievanceId: string
): Promise<{ allowed: boolean; grievance?: Record<string, unknown> }> {
  const row = await dbClient
    .prepare("SELECT * FROM grievances WHERE grievance_id = ?")
    .get<Record<string, unknown>>(grievanceId);
  if (!row) return { allowed: false };

  if (
    canAccessGrievance(session, {
      department_id: String(row.department_id),
      category_id: String(row.category_id),
      subcategory: row.subcategory ? String(row.subcategory) : undefined,
      routing_mode: row.routing_mode ? String(row.routing_mode) : undefined,
      ai_confidence: row.ai_confidence !== undefined ? Number(row.ai_confidence) : undefined,
      sensitive: Boolean(row.sensitive),
      citizen_user_id: row.citizen_user_id ? String(row.citizen_user_id) : null,
      assigned_to_user_id: row.assigned_to_user_id ? String(row.assigned_to_user_id) : null,
      escalation_owner_user_id: row.escalation_owner_user_id ? String(row.escalation_owner_user_id) : null,
    })
  ) {
    return { allowed: true, grievance: row };
  }

  if (session.role === "DEPT_OFFICER" || session.role === "DEPT_STAFF") {
    const deptScope = getEffectiveDeptScope(session);
    if (deptScope.length > 0) {
      const match = await dbClient
        .prepare(
          `SELECT 1 FROM grievance_tasks
           WHERE grievance_id = ? AND department_id IN (${deptScope.map(() => "?").join(",")})
           LIMIT 1`
        )
        .get(grievanceId, ...deptScope);
      if (match) return { allowed: true, grievance: row };
    }
    if (session.role === "DEPT_STAFF" && session.userId) {
      const assigned = await dbClient
        .prepare(
          `SELECT 1 FROM grievance_tasks
           WHERE grievance_id = ? AND assigned_staff_id = ?
           LIMIT 1`
        )
        .get(grievanceId, session.userId);
      if (assigned) return { allowed: true, grievance: row };
    }
  }

  return { allowed: false, grievance: row };
}

export function isSeniorAuthoritySession(
  session: SessionContext,
  seniorOwnerUserId?: string | null
): boolean {
  if (!session.isAuthenticated || !session.userId) return false;
  if (session.role === "ADMIN") return true;
  if (session.role === "CATEGORY_OFFICER") return true;
  const deptScope = getEffectiveDeptScope(session);
  if (session.role === "DEPT_OFFICER" && deptScope.includes("D020")) return true;
  if (seniorOwnerUserId && session.userId === seniorOwnerUserId) return true;
  return false;
}

export function canDepartmentMutateTask(
  session: SessionContext,
  taskDeptId: string,
  assignedStaffId?: string | null
): boolean {
  if (!session.isAuthenticated || !session.userId) return false;
  if (session.role === "ADMIN") return true;
  if (session.role === "CATEGORY_OFFICER") return true;
  if (session.role === "DEPT_OFFICER") {
    const depts = getEffectiveDeptScope(session);
    return depts.length > 0 && depts.includes(taskDeptId);
  }
  if (session.role === "DEPT_STAFF") {
    const depts = getEffectiveDeptScope(session);
    const deptOk = depts.length > 0 && depts.includes(taskDeptId);
    if (!deptOk) return false;
    // Staff can mutate if task is personally assigned to them OR unassigned/available in their department
    return !assignedStaffId || assignedStaffId === session.userId;
  }
  return false;
}

export function canOfficerManageDepartmentTask(session: SessionContext, taskDeptId: string): boolean {
  if (!session.isAuthenticated || !session.userId) return false;
  if (!isStaffRole(session.role)) return false;
  if (session.role === "ADMIN" || session.role === "CATEGORY_OFFICER") return true;
  const depts = getEffectiveDeptScope(session);
  return depts.length > 0 && depts.includes(taskDeptId);
}

export async function emitInternalTaskNotification(
  tx: DbClient,
  params: {
    grievanceId: string;
    channel: "DEPT_PORTAL" | "STAFF_PORTAL" | "SENIOR_ALERT";
    recipient: string;
    message: string;
    idempotencyKey: string;
    nowIso?: string;
  }
) {
  const now = params.nowIso ?? new Date().toISOString();
  await tx
    .prepare(
      `INSERT INTO mock_notifications (
         notification_id, grievance_id, channel, recipient_demo, message, idempotency_key, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (idempotency_key) DO NOTHING`
    )
    .run(
      `NTF-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
      params.grievanceId,
      params.channel,
      params.recipient,
      params.message,
      params.idempotencyKey,
      now
    );
}

export async function writeTaskAuditEvent(
  tx: DbClient,
  params: {
    grievanceId: string;
    actorType: "HUMAN" | "SYSTEM";
    actorRole: string;
    actorName: string;
    action: string;
    explanation: string;
    evidence?: string[];
    policyRationale: string;
    nowIso?: string;
  }
) {
  const now = params.nowIso ?? new Date().toISOString();
  await tx
    .prepare(
      `INSERT INTO audit_events (
         event_id, grievance_id, actor_type, actor_role, actor_name,
         action, explanation, evidence_json, policy_rationale, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      `EVT-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
      params.grievanceId,
      params.actorType,
      params.actorRole,
      params.actorName,
      params.action,
      params.explanation,
      JSON.stringify(params.evidence ?? []),
      params.policyRationale,
      now
    );
}
