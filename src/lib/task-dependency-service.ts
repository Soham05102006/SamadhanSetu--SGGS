import crypto from "node:crypto";
import { canAccessGrievance, getEffectiveDeptScope, isStaffRole } from "./auth";
import type { DbClient } from "./db";
import { getDb } from "./db";
import { enqueueCitizenStatusNotification } from "./notification-service";
import { invalidateAllOperationalCaches, getCachedAsync } from "./server-cache";
import {
  canDepartmentMutateTask,
  canOfficerManageDepartmentTask,
  canSessionViewGrievanceWorkflow,
  computeSemanticWorkFingerprint,
  computeTaskStateFingerprint,
  emitInternalTaskNotification,
  isSeniorAuthoritySession,
  normalizeTaskStatus,
  resolveDefaultDepartmentOwner,
  writeTaskAuditEvent,
  type GrievanceTaskEvidenceView,
  type GrievanceTaskStatus,
  type GrievanceTaskView,
  type TaskHandoffAlertRecord,
  type TaskTransferRecord,
} from "./task-dependency-shared";
import type { PriorityLevel, SessionContext } from "./types";

export * from "./task-dependency-shared";
export * from "./task-handoff-service";

async function hasDependencyCycle(
  dbClient: DbClient,
  grievanceId: string,
  taskId: string,
  dependsOnTaskId: string
): Promise<boolean> {
  if (taskId === dependsOnTaskId) return true;
  const edges = await dbClient
    .prepare("SELECT task_id, depends_on_task_id FROM task_dependencies WHERE grievance_id = ?")
    .all<{ task_id: string; depends_on_task_id: string }>(grievanceId);

  const upstreamMap = new Map<string, string[]>();
  for (const e of edges) {
    const arr = upstreamMap.get(e.task_id) ?? [];
    arr.push(e.depends_on_task_id);
    upstreamMap.set(e.task_id, arr);
  }
  const existing = upstreamMap.get(taskId) ?? [];
  existing.push(dependsOnTaskId);
  upstreamMap.set(taskId, existing);

  const visited = new Set<string>();
  const stack = [dependsOnTaskId];
  while (stack.length > 0) {
    const curr = stack.pop()!;
    if (curr === taskId) return true;
    if (visited.has(curr)) continue;
    visited.add(curr);
    for (const next of upstreamMap.get(curr) ?? []) {
      stack.push(next);
    }
  }
  return false;
}

export async function checkIncompleteRequiredTasks(dbClient: DbClient, grievanceId: string) {
  const rows = await dbClient
    .prepare(
      `SELECT gt.task_id, gt.task_code, gt.title, gt.department_id, d.department_name, gt.status
       FROM grievance_tasks gt
       LEFT JOIN departments d ON d.department_id = gt.department_id
       WHERE gt.grievance_id = ? AND gt.is_required = 1 AND gt.status != 'COMPLETED'
       ORDER BY gt.task_code ASC`
    )
    .all<{
      task_id: string;
      task_code: string;
      title: string;
      department_id: string;
      department_name: string | null;
      status: string;
    }>(grievanceId);
  return rows.map((r) => ({ ...r, status: normalizeTaskStatus(r.status) }));
}

function buildTaskView(
  t: Record<string, unknown>,
  depRows: Array<{ dependency_id: string; task_id: string; depends_on_task_id: string }>,
  taskById: Map<string, Record<string, unknown>>,
  evidenceByTask: Map<string, GrievanceTaskEvidenceView[]>
): GrievanceTaskView {
  const tid = String(t.task_id);
  const blockedBy = depRows
    .filter((d) => d.task_id === tid)
    .map((d) => {
      const up = taskById.get(d.depends_on_task_id);
      return up
        ? {
            task_id: String(up.task_id),
            task_code: String(up.task_code),
            title: String(up.title),
            department_id: String(up.department_id),
            status: normalizeTaskStatus(String(up.status)),
          }
        : null;
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x));

  const unlocks = depRows
    .filter((d) => d.depends_on_task_id === tid)
    .map((d) => {
      const down = taskById.get(d.task_id);
      return down
        ? {
            task_id: String(down.task_id),
            task_code: String(down.task_code),
            title: String(down.title),
            department_id: String(down.department_id),
            status: normalizeTaskStatus(String(down.status)),
          }
        : null;
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x));

  return {
    task_id: tid,
    grievance_id: String(t.grievance_id),
    task_code: String(t.task_code),
    department_id: String(t.department_id),
    department_name: String(t.department_name ?? t.department_id),
    assigned_owner_user_id: t.assigned_owner_user_id ? String(t.assigned_owner_user_id) : null,
    assigned_owner_name: t.assigned_owner_name ? String(t.assigned_owner_name) : null,
    assigned_staff_id: t.assigned_staff_id ? String(t.assigned_staff_id) : null,
    assigned_staff_name: t.assigned_staff_name ? String(t.assigned_staff_name) : null,
    linked_staff_task_id: t.linked_staff_task_id ? String(t.linked_staff_task_id) : null,
    title: String(t.title),
    description: String(t.description ?? ""),
    priority: (String(t.priority || "MEDIUM") as PriorityLevel),
    status: normalizeTaskStatus(String(t.status)),
    is_required: Boolean(t.is_required),
    due_date: t.due_date ? String(t.due_date) : null,
    started_at: t.started_at ? String(t.started_at) : null,
    completed_at: t.completed_at ? String(t.completed_at) : null,
    completion_remarks: t.completion_remarks ? String(t.completion_remarks) : null,
    progress_note: String(t.progress_note ?? ""),
    evidence_count: Number(t.evidence_count ?? 0),
    evidence: evidenceByTask.get(tid) ?? [],
    state_fingerprint: String(t.state_fingerprint),
    loop_frozen: Boolean(t.loop_frozen),
    needs_senior_review: Boolean(t.needs_senior_review),
    senior_owner_user_id: t.senior_owner_user_id ? String(t.senior_owner_user_id) : null,
    senior_owner_name: t.senior_owner_name ? String(t.senior_owner_name) : null,
    created_by_user_id: t.created_by_user_id ? String(t.created_by_user_id) : null,
    created_by_name: t.created_by_name ? String(t.created_by_name) : null,
    assigned_by_user_id: t.assigned_by_user_id ? String(t.assigned_by_user_id) : null,
    assigned_by_name: t.assigned_by_name ? String(t.assigned_by_name) : null,
    reviewer_user_id: t.reviewer_user_id ? String(t.reviewer_user_id) : null,
    reviewer_name: t.reviewer_name ? String(t.reviewer_name) : null,
    reviewer_comment: t.reviewer_comment ? String(t.reviewer_comment) : null,
    reviewed_at: t.reviewed_at ? String(t.reviewed_at) : null,
    blockedBy,
    unlocks,
    created_at: String(t.created_at),
    updated_at: String(t.updated_at),
  };
}

export async function getCitizenGrievanceTasksSummary(
  dbClient: DbClient,
  grievanceId: string
) {
  const [taskRows, depRows] = await Promise.all([
    dbClient
      .prepare(
        `SELECT gt.task_id, gt.task_code, gt.title, gt.department_id, d.department_name,
                gt.status, gt.is_required, gt.due_date, gt.completed_at
         FROM grievance_tasks gt
         LEFT JOIN departments d ON d.department_id = gt.department_id
         WHERE gt.grievance_id = ?
         ORDER BY gt.task_code ASC, gt.created_at ASC`
      )
      .all<Record<string, unknown>>(grievanceId),
    dbClient
      .prepare("SELECT task_id, depends_on_task_id FROM task_dependencies WHERE grievance_id = ?")
      .all<{ task_id: string; depends_on_task_id: string }>(grievanceId),
  ]);

  const codeById = new Map(taskRows.map((r) => [String(r.task_id), String(r.task_code)]));
  const tasks = taskRows.map((r) => {
    const rawStatus = normalizeTaskStatus(String(r.status));
    // Never expose internal NEEDS_SENIOR_REVIEW loop details to citizens
    const publicStatus =
      rawStatus === "NEEDS_SENIOR_REVIEW"
        ? "IN_PROGRESS"
        : rawStatus === "SUBMITTED_FOR_APPROVAL"
          ? "IN_PROGRESS"
          : rawStatus;
    return {
      task_id: String(r.task_id),
      task_code: String(r.task_code),
      title: String(r.title),
      department_name: String(r.department_name ?? r.department_id),
      status: publicStatus,
      is_required: Boolean(r.is_required),
      due_date: r.due_date ? String(r.due_date) : null,
      completed_at: r.completed_at ? String(r.completed_at) : null,
      dependsOnCodes: depRows
        .filter((d) => d.task_id === String(r.task_id))
        .map((d) => codeById.get(d.depends_on_task_id))
        .filter((x): x is string => Boolean(x)),
    };
  });

  const reqTasks = tasks.filter((t) => t.is_required);
  const reqDone = reqTasks.filter((t) => t.status === "COMPLETED").length;
  const progressPercent = reqTasks.length > 0 ? Math.round((reqDone / reqTasks.length) * 100) : 0;

  return {
    tasks,
    requiredTotal: reqTasks.length,
    requiredCompleted: reqDone,
    progressPercent,
  };
}

export async function getGrievanceWorkflowOverview(session: SessionContext, grievanceId: string) {
  if (!session.isAuthenticated || !session.userId || session.role === "CITIZEN") {
    return {
      ok: false as const,
      error: "Forbidden: internal multi-department workflow details require staff or officer access.",
      httpStatus: 403 as const,
    };
  }
  const db = await getDb();
  const access = await canSessionViewGrievanceWorkflow(db, session, grievanceId);
  if (!access.grievance) {
    return { ok: false as const, error: "Grievance not found.", httpStatus: 404 as const };
  }
  if (!access.allowed) {
    return { ok: false as const, error: "Forbidden: grievance outside your scope.", httpStatus: 403 as const };
  }

  const [taskRows, depRows, evidenceRows, transferRows, alertRows] = await Promise.all([
    db
      .prepare(
        `SELECT gt.*, d.department_name
         FROM grievance_tasks gt
         LEFT JOIN departments d ON d.department_id = gt.department_id
         WHERE gt.grievance_id = ?
         ORDER BY gt.task_code ASC, gt.created_at ASC`
      )
      .all<Record<string, unknown>>(grievanceId),
    db
      .prepare("SELECT dependency_id, task_id, depends_on_task_id FROM task_dependencies WHERE grievance_id = ?")
      .all<{ dependency_id: string; task_id: string; depends_on_task_id: string }>(grievanceId),
    db
      .prepare("SELECT * FROM grievance_task_evidence WHERE grievance_id = ? ORDER BY created_at DESC")
      .all<Record<string, unknown>>(grievanceId),
    db
      .prepare(
        `SELECT th.*, gt.task_code, gt.title AS task_title,
                fd.department_name AS from_department_name,
                td.department_name AS to_department_name
         FROM task_transfer_history th
         LEFT JOIN grievance_tasks gt ON gt.task_id = th.task_id
         LEFT JOIN departments fd ON fd.department_id = th.from_department_id
         LEFT JOIN departments td ON td.department_id = th.to_department_id
         WHERE th.grievance_id = ?
         ORDER BY th.created_at ASC`
      )
      .all<Record<string, unknown>>(grievanceId),
    db
      .prepare(
        `SELECT ha.*, gt.task_code, gt.title AS task_title, gt.status AS task_status
         FROM task_handoff_alerts ha
         LEFT JOIN grievance_tasks gt ON gt.task_id = ha.task_id
         WHERE ha.grievance_id = ?
         ORDER BY ha.created_at DESC`
      )
      .all<Record<string, unknown>>(grievanceId),
  ]);

  const evidenceByTask = new Map<string, GrievanceTaskEvidenceView[]>();
  for (const ev of evidenceRows) {
    const tid = String(ev.task_id);
    const list = evidenceByTask.get(tid) ?? [];
    list.push({
      evidence_id: String(ev.evidence_id),
      task_id: tid,
      grievance_id: String(ev.grievance_id),
      submitted_by_user_id: String(ev.submitted_by_user_id),
      submitted_by_name: String(ev.submitted_by_name),
      work_performed: String(ev.work_performed ?? ""),
      completion_remarks: String(ev.completion_remarks ?? ""),
      file_name: ev.file_name ? String(ev.file_name) : null,
      mime_type: ev.mime_type ? String(ev.mime_type) : null,
      size_bytes: Number(ev.size_bytes ?? 0),
      storage_path: ev.storage_path ? String(ev.storage_path) : null,
      review_status: String(ev.review_status || "PENDING") as GrievanceTaskEvidenceView["review_status"],
      reviewer_user_id: ev.reviewer_user_id ? String(ev.reviewer_user_id) : null,
      reviewer_comment: ev.reviewer_comment ? String(ev.reviewer_comment) : null,
      created_at: String(ev.created_at),
      reviewed_at: ev.reviewed_at ? String(ev.reviewed_at) : null,
    });
    evidenceByTask.set(tid, list);
  }

  const taskById = new Map(taskRows.map((t) => [String(t.task_id), t]));
  const tasks = taskRows.map((t) => buildTaskView(t, depRows, taskById, evidenceByTask));

  const transfers: TaskTransferRecord[] = transferRows.map((r) => ({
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

  const alerts: TaskHandoffAlertRecord[] = alertRows.map((a) => {
    let involved: string[] = [];
    try {
      const parsed = JSON.parse(String(a.involved_departments_json ?? "[]"));
      if (Array.isArray(parsed)) involved = parsed.map(String);
    } catch {
      involved = [];
    }
    return {
      alert_id: String(a.alert_id),
      grievance_id: String(a.grievance_id),
      task_id: String(a.task_id),
      task_code: a.task_code ? String(a.task_code) : undefined,
      task_title: a.task_title ? String(a.task_title) : undefined,
      task_status: a.task_status ? normalizeTaskStatus(String(a.task_status)) : undefined,
      cycle_path: String(a.cycle_path),
      involved_departments: involved,
      original_department_id: a.original_department_id ? String(a.original_department_id) : involved[0] ?? null,
      transfer_count: Number(a.transfer_count ?? 0),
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
    };
  });

  const requiredTasks = tasks.filter((t) => t.is_required);
  const completedRequired = requiredTasks.filter((t) => t.status === "COMPLETED").length;
  const progressPercent =
    requiredTasks.length > 0
      ? Math.round((completedRequired / requiredTasks.length) * 100)
      : tasks.length > 0
        ? Math.round((tasks.filter((t) => t.status === "COMPLETED").length / tasks.length) * 100)
        : 0;

  return {
    ok: true as const,
    grievanceId,
    grievanceStatus: String(access.grievance.status),
    tasks,
    dependencies: depRows,
    transfers,
    alerts,
    summary: {
      totalTasks: tasks.length,
      requiredTotal: requiredTasks.length,
      requiredCompleted: completedRequired,
      progressPercent,
      canCloseGrievance: requiredTasks.length === 0 || completedRequired === requiredTasks.length,
      openLoopAlerts: alerts.filter((a) => a.status !== "RESOLVED").length,
    },
  };
}

export async function getTaskDetail(session: SessionContext, taskId: string) {
  if (!session.isAuthenticated || !session.userId || session.role === "CITIZEN") {
    return { ok: false as const, error: "Forbidden.", httpStatus: 403 as const };
  }
  const db = await getDb();
  const row = await db
    .prepare("SELECT grievance_id, department_id, assigned_staff_id FROM grievance_tasks WHERE task_id = ?")
    .get<{ grievance_id: string; department_id: string; assigned_staff_id: string | null }>(taskId);
  if (!row) {
    return { ok: false as const, error: "Task not found.", httpStatus: 404 as const };
  }

  const overview = await getGrievanceWorkflowOverview(session, row.grievance_id);
  if (!overview.ok) return overview;

  const task = overview.tasks.find((t) => t.task_id === taskId);
  if (!task) {
    return { ok: false as const, error: "Task not found.", httpStatus: 404 as const };
  }
  return {
    ok: true as const,
    task,
    transfers: overview.transfers.filter((tr) => tr.task_id === taskId),
    alerts: overview.alerts.filter((al) => al.task_id === taskId),
  };
}

export async function createLinkedGrievanceTask(
  session: SessionContext,
  grievanceId: string,
  input: {
    taskCode?: string;
    departmentId: string;
    title: string;
    description?: string;
    priority?: PriorityLevel;
    dueDate?: string;
    isRequired?: boolean;
    dependsOnTaskIds?: string[];
    idempotencyKey?: string;
  }
) {
  if (!session.isAuthenticated || !session.userId || !isStaffRole(session.role)) {
    return { ok: false as const, error: "Forbidden: officer or Admin role required.", httpStatus: 403 as const };
  }
  if (!input.departmentId?.trim() || !input.title?.trim()) {
    return { ok: false as const, error: "departmentId and title are required.", httpStatus: 400 as const };
  }

  const db = await getDb();
  const access = await canSessionViewGrievanceWorkflow(db, session, grievanceId);
  if (!access.grievance) {
    return { ok: false as const, error: "Grievance not found.", httpStatus: 404 as const };
  }
  if (!access.allowed) {
    return { ok: false as const, error: "Forbidden: outside your grievance scope.", httpStatus: 403 as const };
  }

  if (input.idempotencyKey?.trim()) {
    const existing = await db
      .prepare("SELECT task_id, task_code, status FROM grievance_tasks WHERE grievance_id = ? AND idempotency_key = ? LIMIT 1")
      .get<{ task_id: string; task_code: string; status: string }>(grievanceId, input.idempotencyKey.trim());
    if (existing) {
      return {
        ok: true as const,
        deduplicated: true as const,
        taskId: existing.task_id,
        taskCode: existing.task_code,
        status: normalizeTaskStatus(existing.status),
      };
    }
  }

  const dept = await db
    .prepare("SELECT department_id, department_name FROM departments WHERE department_id = ?")
    .get<{ department_id: string; department_name: string }>(input.departmentId.trim());
  if (!dept) {
    return { ok: false as const, error: "Target department not found.", httpStatus: 404 as const };
  }

  const deps = Array.from(new Set((input.dependsOnTaskIds ?? []).map((s) => s.trim()).filter(Boolean)));
  const taskId = `TSK-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
  const now = new Date().toISOString();
  const priority = (input.priority || (String(access.grievance.priority || "MEDIUM") as PriorityLevel));

  const createdResult = await db.transaction(async (tx) => {
    const existingCountRow = (await tx
      .prepare("SELECT COUNT(*) as cnt FROM grievance_tasks WHERE grievance_id = ?")
      .get<{ cnt: number }>(grievanceId)) ?? { cnt: 0 };
    const nextLetter = String.fromCharCode(65 + Math.min(25, Number(existingCountRow.cnt ?? 0)));
    const taskCode = input.taskCode?.trim() || `TASK-${nextLetter}`;

    let blocked = false;
    for (const upId of deps) {
      const upRow = await tx
        .prepare("SELECT task_id, status FROM grievance_tasks WHERE task_id = ? AND grievance_id = ? FOR UPDATE")
        .get<{ task_id: string; status: string }>(upId, grievanceId);
      if (!upRow) {
        return { ok: false as const, error: `Prerequisite task ${upId} not found on ${grievanceId}.`, httpStatus: 404 as const };
      }
      if (await hasDependencyCycle(tx, grievanceId, taskId, upId)) {
        return { ok: false as const, error: "Circular dependency is not allowed.", httpStatus: 400 as const };
      }
      if (normalizeTaskStatus(upRow.status) !== "COMPLETED") {
        blocked = true;
      }
    }

    const owner = await resolveDefaultDepartmentOwner(tx, dept.department_id);
    const initialStatus: GrievanceTaskStatus = blocked ? "BLOCKED" : "AVAILABLE";
    const fingerprint = computeTaskStateFingerprint({
      status: initialStatus,
      title: input.title.trim(),
      description: input.description?.trim() ?? "",
      progressNote: "",
      completionRemarks: "",
      evidenceCount: 0,
    });
    const defaultDue = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);

    const cleanIdem = input.idempotencyKey?.trim() || null;
    const inserted = await tx
      .prepare(
        `INSERT INTO grievance_tasks (
           task_id, grievance_id, task_code, department_id, assigned_owner_user_id, assigned_owner_name,
           title, description, priority, status, is_required, due_date, progress_note, evidence_count,
           state_fingerprint, loop_frozen, needs_senior_review, created_by_user_id, created_by_name,
           idempotency_key, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', 0, ?, 0, 0, ?, ?, ?, ?, ?)
         ON CONFLICT (grievance_id, idempotency_key) WHERE idempotency_key IS NOT NULL DO NOTHING
         RETURNING task_id`
      )
      .get<{ task_id: string }>(
        taskId,
        grievanceId,
        taskCode,
        dept.department_id,
        owner.userId,
        owner.fullName,
        input.title.trim(),
        input.description?.trim() ?? "",
        priority,
        initialStatus,
        input.isRequired === false ? 0 : 1,
        input.dueDate?.trim() || defaultDue,
        fingerprint,
        session.userId,
        session.actorName,
        cleanIdem,
        now,
        now
      );

    if (!inserted && cleanIdem) {
      const existing = await tx
        .prepare(
          "SELECT task_id, task_code, status, department_id FROM grievance_tasks WHERE grievance_id = ? AND idempotency_key = ? LIMIT 1"
        )
        .get<{ task_id: string; task_code: string; status: string; department_id: string }>(grievanceId, cleanIdem);
      if (existing) {
        return {
          ok: true as const,
          deduplicated: true as const,
          taskId: existing.task_id,
          taskCode: existing.task_code,
          status: normalizeTaskStatus(existing.status),
          departmentId: existing.department_id,
        };
      }
    }

    for (const upId of deps) {
      await tx
        .prepare(
          `INSERT INTO task_dependencies (dependency_id, grievance_id, task_id, depends_on_task_id, created_by_user_id, created_at)
           VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT (task_id, depends_on_task_id) DO NOTHING`
        )
        .run(`DEP-${crypto.randomUUID().slice(0, 8).toUpperCase()}`, grievanceId, taskId, upId, session.userId, now);
    }

    await writeTaskAuditEvent(tx, {
      grievanceId,
      actorType: "HUMAN",
      actorRole: session.role,
      actorName: session.actorName,
      action: "LINKED_TASK_CREATED",
      explanation: `Created ${taskCode} (${input.title.trim()}) for ${dept.department_id} • ${dept.department_name} with status ${initialStatus}.`,
      evidence: [`Task ID: ${taskId}`, `Prerequisites: ${deps.length}`, `Priority: ${priority}`],
      policyRationale: "Extension 03 multi-department dependency task registered.",
      nowIso: now,
    });

    if (owner.userId) {
      await emitInternalTaskNotification(tx, {
        grievanceId,
        channel: "DEPT_PORTAL",
        recipient: owner.userId,
        message:
          initialStatus === "BLOCKED"
            ? `Task ${taskCode} (${input.title.trim()}) created for ${dept.department_id} as BLOCKED pending ${deps.length} prerequisite task(s).`
            : `Task ${taskCode} (${input.title.trim()}) is now AVAILABLE for ${dept.department_id}.`,
        idempotencyKey: `task-created:${taskId}:${initialStatus}`,
        nowIso: now,
      });
    }

    return { ok: true as const, taskId, taskCode, status: initialStatus, departmentId: dept.department_id };
  });

  if (createdResult.ok) {
    invalidateAllOperationalCaches();
  }
  return createdResult;
}

export async function createBatchLinkedGrievanceTasks(
  session: SessionContext,
  grievanceId: string,
  tasksInput: Array<{
    taskCode?: string;
    departmentId: string;
    title: string;
    description?: string;
    priority?: PriorityLevel;
    dueDate?: string;
    isRequired?: boolean;
    dependsOnTaskIds?: string[];
    dependsOnCodes?: string[];
  }>
) {
  if (!session.isAuthenticated || !session.userId || !isStaffRole(session.role)) {
    return { ok: false as const, error: "Forbidden: officer or Admin role required.", httpStatus: 403 as const };
  }
  if (!Array.isArray(tasksInput) || tasksInput.length === 0) {
    return { ok: false as const, error: "tasks array must contain at least one task.", httpStatus: 400 as const };
  }

  const db = await getDb();
  const access = await canSessionViewGrievanceWorkflow(db, session, grievanceId);
  if (!access.grievance) {
    return { ok: false as const, error: "Grievance not found.", httpStatus: 404 as const };
  }
  if (!access.allowed) {
    return { ok: false as const, error: "Forbidden: outside your grievance scope.", httpStatus: 403 as const };
  }

  const created: Array<{ taskId: string; taskCode: string; status: GrievanceTaskStatus; departmentId: string }> = [];
  const codeToTaskId = new Map<string, string>();

  const existingRows = await db
    .prepare("SELECT task_id, task_code FROM grievance_tasks WHERE grievance_id = ?")
    .all<{ task_id: string; task_code: string }>(grievanceId);
  for (const r of existingRows) {
    codeToTaskId.set(r.task_code.toUpperCase(), r.task_id);
  }

  for (let idx = 0; idx < tasksInput.length; idx += 1) {
    const item = tasksInput[idx];
    const resolvedDepIds = [...(item.dependsOnTaskIds ?? [])];
    for (const code of item.dependsOnCodes ?? []) {
      const mapped = codeToTaskId.get(code.trim().toUpperCase());
      if (!mapped) {
        return {
          ok: false as const,
          error: `Prerequisite task code '${code}' not found (ensure prerequisites appear before dependent tasks in batch).`,
          httpStatus: 400 as const,
        };
      }
      resolvedDepIds.push(mapped);
    }

    const res = await createLinkedGrievanceTask(session, grievanceId, {
      ...item,
      dependsOnTaskIds: resolvedDepIds,
    });
    if (!res.ok) return res;
    codeToTaskId.set(res.taskCode.toUpperCase(), res.taskId);
    created.push({
      taskId: res.taskId,
      taskCode: res.taskCode,
      status: res.status,
      departmentId: ("departmentId" in res ? res.departmentId : undefined) ?? item.departmentId,
    });
  }

  return { ok: true as const, created };
}

export async function addTaskDependency(
  session: SessionContext,
  taskId: string,
  input: {
    dependsOnTaskId: string;
    dependencyType?: string;
  }
) {
  if (!session.isAuthenticated || !session.userId || !isStaffRole(session.role)) {
    return { ok: false as const, error: "Forbidden: officer or Admin role required.", httpStatus: 403 as const };
  }
  const dependsOnTaskId = input.dependsOnTaskId?.trim();
  if (!dependsOnTaskId) {
    return { ok: false as const, error: "dependsOnTaskId is required.", httpStatus: 400 as const };
  }
  if (taskId === dependsOnTaskId) {
    return { ok: false as const, error: "A task cannot depend on itself (circular dependency).", httpStatus: 400 as const };
  }

  const db = await getDb();
  const res = await db.transaction(async (tx) => {
    // Deterministic lock ordering to avoid deadlocks
    const lockOrder = [taskId, dependsOnTaskId].sort();
    for (const id of lockOrder) {
      await tx.prepare("SELECT task_id FROM grievance_tasks WHERE task_id = ? FOR UPDATE").get(id);
    }

    const taskRow = await tx
      .prepare("SELECT * FROM grievance_tasks WHERE task_id = ?")
      .get<Record<string, unknown>>(taskId);
    const upRow = await tx
      .prepare("SELECT * FROM grievance_tasks WHERE task_id = ?")
      .get<Record<string, unknown>>(dependsOnTaskId);

    if (!taskRow || !upRow) {
      return { ok: false as const, error: "Task or prerequisite task not found.", httpStatus: 404 as const };
    }
    const grievanceId = String(taskRow.grievance_id);
    if (String(upRow.grievance_id) !== grievanceId) {
      return {
        ok: false as const,
        error: "Cross-grievance dependencies are not allowed; both tasks must share the same parent grievance.",
        httpStatus: 400 as const,
      };
    }

    const access = await canSessionViewGrievanceWorkflow(tx, session, grievanceId);
    if (!access.allowed) {
      return { ok: false as const, error: "Forbidden: grievance outside your scope.", httpStatus: 403 as const };
    }

    const existingDep = await tx
      .prepare("SELECT dependency_id FROM task_dependencies WHERE task_id = ? AND depends_on_task_id = ?")
      .get<{ dependency_id: string }>(taskId, dependsOnTaskId);
    if (existingDep) {
      return {
        ok: false as const,
        error: "Duplicate dependency: this prerequisite relationship already exists.",
        httpStatus: 409 as const,
      };
    }

    if (await hasDependencyCycle(tx, grievanceId, taskId, dependsOnTaskId)) {
      return {
        ok: false as const,
        error: `Circular dependency rejected: ${String(taskRow.task_code)} cannot depend on ${String(upRow.task_code)}.`,
        httpStatus: 400 as const,
      };
    }

    const now = new Date().toISOString();
    const depId = `DEP-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    await tx
      .prepare(
        `INSERT INTO task_dependencies (dependency_id, grievance_id, task_id, depends_on_task_id, dependency_type, created_by_user_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(depId, grievanceId, taskId, dependsOnTaskId, input.dependencyType?.trim() || "FINISH_TO_START", session.userId, now);

    const upStatus = normalizeTaskStatus(String(upRow.status));
    let currentStatus = normalizeTaskStatus(String(taskRow.status));
    if (upStatus !== "COMPLETED" && currentStatus !== "COMPLETED" && currentStatus !== "CANCELLED") {
      currentStatus = "BLOCKED";
      const fp = computeTaskStateFingerprint({
        status: currentStatus,
        title: String(taskRow.title ?? ""),
        description: String(taskRow.description ?? ""),
        progressNote: String(taskRow.progress_note ?? ""),
        completionRemarks: taskRow.completion_remarks ? String(taskRow.completion_remarks) : "",
        evidenceCount: Number(taskRow.evidence_count ?? 0),
      });
      await tx
        .prepare("UPDATE grievance_tasks SET status = 'BLOCKED', state_fingerprint = ?, updated_at = ? WHERE task_id = ?")
        .run(fp, now, taskId);

      if (taskRow.assigned_owner_user_id) {
        await emitInternalTaskNotification(tx, {
          grievanceId,
          channel: "DEPT_PORTAL",
          recipient: String(taskRow.assigned_owner_user_id),
          message: `Task ${String(taskRow.task_code)} is now BLOCKED until ${String(upRow.task_code)} (${String(upRow.title)}) is completed and approved.`,
          idempotencyKey: `task-blocked:${depId}`,
          nowIso: now,
        });
      }
    }

    await writeTaskAuditEvent(tx, {
      grievanceId,
      actorType: "HUMAN",
      actorRole: session.role,
      actorName: session.actorName,
      action: "TASK_DEPENDENCY_ADDED",
      explanation: `${String(taskRow.task_code)} now depends on ${String(upRow.task_code)} (task status: ${currentStatus}).`,
      evidence: [`Dependency ID: ${depId}`, `Upstream: ${dependsOnTaskId}`, `Downstream: ${taskId}`],
      policyRationale: "Finish-to-start dependency graph validated (cycle-free).",
      nowIso: now,
    });

    return { ok: true as const, dependencyId: depId, status: currentStatus };
  });

  if (res.ok) invalidateAllOperationalCaches();
  return res;
}

export async function assignLinkedTaskToStaff(
  session: SessionContext,
  taskId: string,
  input: {
    assignedStaffUserId: string;
    dueDate?: string;
    instructions?: string;
  }
) {
  if (!session.isAuthenticated || !session.userId || !isStaffRole(session.role)) {
    return { ok: false as const, error: "Forbidden: officer or Admin required.", httpStatus: 403 as const };
  }
  if (!input.assignedStaffUserId?.trim()) {
    return { ok: false as const, error: "assignedStaffUserId is required.", httpStatus: 400 as const };
  }

  const db = await getDb();
  const res = await db.transaction(async (tx) => {
    const taskRow = await tx
      .prepare("SELECT * FROM grievance_tasks WHERE task_id = ? FOR UPDATE")
      .get<Record<string, unknown>>(taskId);
    if (!taskRow) {
      return { ok: false as const, error: "Linked task not found.", httpStatus: 404 as const };
    }
    const taskDeptId = String(taskRow.department_id);
    if (!canOfficerManageDepartmentTask(session, taskDeptId)) {
      return {
        ok: false as const,
        error: `Forbidden: only ${taskDeptId} officer or Admin can assign staff to this task.`,
        httpStatus: 403 as const,
      };
    }

    const currentStatus = normalizeTaskStatus(String(taskRow.status));
    if (currentStatus === "BLOCKED") {
      return {
        ok: false as const,
        error: "Cannot assign or start a BLOCKED task until all prerequisites are completed and approved.",
        httpStatus: 409 as const,
      };
    }
    if (currentStatus === "NEEDS_SENIOR_REVIEW" || Boolean(taskRow.loop_frozen)) {
      return {
        ok: false as const,
        error: "Task is awaiting Senior Officer review and cannot be assigned to field staff yet.",
        httpStatus: 409 as const,
      };
    }
    if (currentStatus === "COMPLETED" || currentStatus === "CANCELLED") {
      return {
        ok: false as const,
        error: `Cannot assign staff to a ${currentStatus} task.`,
        httpStatus: 400 as const,
      };
    }

    const staffUser = await tx
      .prepare(
        `SELECT u.user_id, u.full_name, u.is_active
         FROM users u
         JOIN staff_assignments sa ON sa.user_id = u.user_id
         WHERE u.user_id = ? AND sa.department_id = ? AND u.role = 'DEPT_STAFF'
         LIMIT 1`
      )
      .get<{ user_id: string; full_name: string; is_active: number }>(
        input.assignedStaffUserId.trim(),
        taskDeptId
      );
    if (!staffUser || !staffUser.is_active) {
      return {
        ok: false as const,
        error: `Selected staff user is not active in department ${taskDeptId}.`,
        httpStatus: 400 as const,
      };
    }

    const grievanceId = String(taskRow.grievance_id);
    const grievance = await tx
      .prepare("SELECT broad_location_taluka, broad_location_locality FROM grievances WHERE grievance_id = ?")
      .get<{ broad_location_taluka: string; broad_location_locality: string }>(grievanceId);

    const now = new Date().toISOString();
    const taluka = grievance?.broad_location_taluka ?? "Nanded";
    const locality = grievance?.broad_location_locality ?? "";
    const locationText = [locality, taluka].filter(Boolean).join(", ");
    const dueDate = input.dueDate?.trim() || (taskRow.due_date ? String(taskRow.due_date) : null);
    const instructions = input.instructions?.trim() || String(taskRow.description ?? "");

    let linkedStaffTaskId = taskRow.linked_staff_task_id ? String(taskRow.linked_staff_task_id) : null;
    if (!linkedStaffTaskId) {
      linkedStaffTaskId = `TSK-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
      await tx
        .prepare(
          `INSERT INTO staff_tasks (
             task_id, grievance_id, department_id, assigned_staff_id, assigned_user_id,
             assigned_by_user_id, title, instructions, priority, location_text, taluka, locality,
             due_date, status, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Assigned', ?, ?)`
        )
        .run(
          linkedStaffTaskId,
          grievanceId,
          taskDeptId,
          staffUser.user_id,
          staffUser.user_id,
          session.userId,
          `${String(taskRow.task_code)}: ${String(taskRow.title)}`.slice(0, 200),
          instructions.slice(0, 1500),
          String(taskRow.priority || "MEDIUM"),
          locationText,
          taluka,
          locality,
          dueDate,
          now,
          now
        );
    } else {
      await tx
        .prepare(
          `UPDATE staff_tasks
           SET assigned_staff_id = ?, assigned_user_id = ?, assigned_by_user_id = ?,
               instructions = ?, due_date = ?, status = 'Assigned', updated_at = ?
           WHERE task_id = ?`
        )
        .run(staffUser.user_id, staffUser.user_id, session.userId, instructions.slice(0, 1500), dueDate, now, linkedStaffTaskId);
    }

    const nextFp = computeTaskStateFingerprint({
      status: "ASSIGNED",
      title: String(taskRow.title ?? ""),
      description: String(taskRow.description ?? ""),
      progressNote: String(taskRow.progress_note ?? ""),
      completionRemarks: taskRow.completion_remarks ? String(taskRow.completion_remarks) : "",
      evidenceCount: Number(taskRow.evidence_count ?? 0),
    });

    await tx
      .prepare(
        `UPDATE grievance_tasks
         SET status = 'ASSIGNED', assigned_staff_id = ?, assigned_staff_name = ?,
             assigned_by_user_id = ?, assigned_by_name = ?, linked_staff_task_id = ?,
             due_date = COALESCE(?, due_date), state_fingerprint = ?, updated_at = ?
         WHERE task_id = ?`
      )
      .run(
        staffUser.user_id,
        staffUser.full_name,
        session.userId,
        session.actorName,
        linkedStaffTaskId,
        dueDate,
        nextFp,
        now,
        taskId
      );

    await writeTaskAuditEvent(tx, {
      grievanceId,
      actorType: "HUMAN",
      actorRole: session.role,
      actorName: session.actorName,
      action: "LINKED_TASK_ASSIGNED_TO_STAFF",
      explanation: `Assigned ${String(taskRow.task_code)} (${taskDeptId}) to ${staffUser.full_name}.`,
      evidence: [`Task ID: ${taskId}`, `Field Task ID: ${linkedStaffTaskId}`, `Staff: ${staffUser.user_id}`],
      policyRationale: "Departmental Officer assigned available multi-department task to field staff.",
      nowIso: now,
    });

    await emitInternalTaskNotification(tx, {
      grievanceId,
      channel: "STAFF_PORTAL",
      recipient: staffUser.user_id,
      message: `Task ${String(taskRow.task_code)} (${String(taskRow.title)}) assigned to you (${locationText}).`,
      idempotencyKey: `grv-task-assign:${taskId}:${staffUser.user_id}:${now.slice(0, 16)}`,
      nowIso: now,
    });

    return {
      ok: true as const,
      taskId,
      linkedStaffTaskId,
      assignedStaffId: staffUser.user_id,
      assignedStaffName: staffUser.full_name,
      status: "ASSIGNED" as const,
    };
  });

  if (res.ok) invalidateAllOperationalCaches();
  return res;
}

async function evaluateAndUnlockDownstreamTx(
  tx: DbClient,
  grievanceId: string,
  completedTaskId: string,
  completedTaskCode: string,
  now: string
) {
  const unlockedTasks: Array<{ task_id: string; task_code: string; title: string; department_id: string }> = [];

  const downstreamRows = await tx
    .prepare(
      `SELECT down.*
       FROM task_dependencies td
       JOIN grievance_tasks down ON down.task_id = td.task_id
       WHERE td.depends_on_task_id = ?
       ORDER BY down.task_id ASC
       FOR UPDATE OF down`
    )
    .all<Record<string, unknown>>(completedTaskId);

  for (const down of downstreamRows) {
    if (normalizeTaskStatus(String(down.status)) !== "BLOCKED") continue;
    const downId = String(down.task_id);

    // Check ALL prerequisites for this downstream task inside the same transaction
    const blockingRows = await tx
      .prepare(
        `SELECT up.task_id, up.status
         FROM task_dependencies td
         JOIN grievance_tasks up ON up.task_id = td.depends_on_task_id
         WHERE td.task_id = ?
         FOR UPDATE OF up`
      )
      .all<{ task_id: string; status: string }>(downId);

    const anyIncomplete = blockingRows.some((b) => normalizeTaskStatus(b.status) !== "COMPLETED");
    if (anyIncomplete) continue;

    const unlockedFp = computeTaskStateFingerprint({
      status: "AVAILABLE",
      title: String(down.title ?? ""),
      description: String(down.description ?? ""),
      progressNote: String(down.progress_note ?? ""),
      completionRemarks: down.completion_remarks ? String(down.completion_remarks) : "",
      evidenceCount: Number(down.evidence_count ?? 0),
    });

    await tx
      .prepare(
        `UPDATE grievance_tasks
         SET status = 'AVAILABLE', state_fingerprint = ?, updated_at = ?
         WHERE task_id = ?`
      )
      .run(unlockedFp, now, downId);

    const downCode = String(down.task_code);
    const downTitle = String(down.title);
    const downDept = String(down.department_id);
    unlockedTasks.push({
      task_id: downId,
      task_code: downCode,
      title: downTitle,
      department_id: downDept,
    });

    await writeTaskAuditEvent(tx, {
      grievanceId,
      actorType: "SYSTEM",
      actorRole: "WORKFLOW_ENGINE",
      actorName: "Dependency Engine",
      action: "DEPENDENCY_AUTO_UNLOCKED",
      explanation: `${downCode} (${downTitle}, ${downDept}) automatically unlocked from BLOCKED to AVAILABLE after prerequisite ${completedTaskCode} was approved as COMPLETED.`,
      evidence: [`Completed: ${completedTaskId}`, `Unlocked: ${downId}`],
      policyRationale: "All finish-to-start cross-department prerequisites satisfied and approved.",
      nowIso: now,
    });

    const downOwnerId = down.assigned_owner_user_id ? String(down.assigned_owner_user_id) : null;
    if (downOwnerId) {
      await emitInternalTaskNotification(tx, {
        grievanceId,
        channel: "DEPT_PORTAL",
        recipient: downOwnerId,
        message: `Task ${downCode} (${downTitle}) for ${downDept} is now AVAILABLE — prerequisite ${completedTaskCode} has been completed & approved.`,
        idempotencyKey: `task-unlocked:${downId}:${completedTaskId}`,
        nowIso: now,
      });
    }
  }

  return unlockedTasks;
}

export async function unlockEligibleDependentTasks(session: SessionContext, taskId: string) {
  if (!session.isAuthenticated || !session.userId || !isStaffRole(session.role)) {
    return { ok: false as const, error: "Forbidden: officer or Admin role required.", httpStatus: 403 as const };
  }
  const db = await getDb();
  const res = await db.transaction(async (tx) => {
    const taskRow = await tx
      .prepare("SELECT * FROM grievance_tasks WHERE task_id = ? FOR UPDATE")
      .get<Record<string, unknown>>(taskId);
    if (!taskRow) {
      return { ok: false as const, error: "Task not found.", httpStatus: 404 as const };
    }
    const taskDeptId = String(taskRow.department_id);
    if (!canOfficerManageDepartmentTask(session, taskDeptId) && !isSeniorAuthoritySession(session)) {
      return { ok: false as const, error: "Forbidden: task outside your scope.", httpStatus: 403 as const };
    }
    const currentStatus = normalizeTaskStatus(String(taskRow.status));
    if (currentStatus !== "COMPLETED") {
      return {
        ok: false as const,
        error: `Task ${String(taskRow.task_code)} is ${currentStatus}; only COMPLETED and approved tasks can unlock downstream tasks.`,
        httpStatus: 409 as const,
      };
    }
    const now = new Date().toISOString();
    const unlockedTasks = await evaluateAndUnlockDownstreamTx(
      tx,
      String(taskRow.grievance_id),
      taskId,
      String(taskRow.task_code),
      now
    );
    return { ok: true as const, taskId, unlockedTasks };
  });
  if (res.ok) invalidateAllOperationalCaches();
  return res;
}

export type TaskProgressAction =
  | "START"
  | "PROGRESS"
  | "SUBMIT_FOR_APPROVAL"
  | "APPROVE_COMPLETION"
  | "RETURN_FOR_CORRECTION"
  | "CANCEL"
  | "OVERRIDE_UNBLOCK"
  | "COMPLETE";

export async function updateGrievanceTaskProgress(
  session: SessionContext,
  taskId: string,
  input: {
    action: TaskProgressAction;
    progressNote?: string;
    completionRemarks?: string;
    reason?: string;
    evidenceCountIncrement?: number;
  }
) {
  if (!session.isAuthenticated || !session.userId || session.role === "CITIZEN") {
    return { ok: false as const, error: "Forbidden: authenticated staff or officer required.", httpStatus: 403 as const };
  }

  const db = await getDb();
  const result = await db.transaction(async (tx) => {
    const taskRow = await tx
      .prepare("SELECT * FROM grievance_tasks WHERE task_id = ? FOR UPDATE")
      .get<Record<string, unknown>>(taskId);
    if (!taskRow) {
      return { ok: false as const, error: "Linked task not found.", httpStatus: 404 as const };
    }

    const grievanceId = String(taskRow.grievance_id);
    const taskDeptId = String(taskRow.department_id);
    const assignedStaffId = taskRow.assigned_staff_id ? String(taskRow.assigned_staff_id) : null;

    const isApprovalAction =
      input.action === "APPROVE_COMPLETION" ||
      input.action === "RETURN_FOR_CORRECTION" ||
      input.action === "CANCEL" ||
      input.action === "COMPLETE";
    const isOverrideAction = input.action === "OVERRIDE_UNBLOCK";

    if (isOverrideAction) {
      if (!isSeniorAuthoritySession(session)) {
        return {
          ok: false as const,
          error: "Forbidden: only Admin or Senior Officer can override a BLOCKED task.",
          httpStatus: 403 as const,
        };
      }
      if (!input.reason?.trim()) {
        return {
          ok: false as const,
          error: "Mandatory reason is required to override a BLOCKED task.",
          httpStatus: 400 as const,
        };
      }
    } else if (isApprovalAction) {
      if (!canOfficerManageDepartmentTask(session, taskDeptId)) {
        return {
          ok: false as const,
          error: `Forbidden: only ${taskDeptId} Departmental Officer, Category Officer, or Admin can approve, return, or cancel this task.`,
          httpStatus: 403 as const,
        };
      }
    } else {
      if (!canDepartmentMutateTask(session, taskDeptId, assignedStaffId)) {
        return {
          ok: false as const,
          error: `Forbidden: only ${taskDeptId} authorized officer or assigned staff can update this task.`,
          httpStatus: 403 as const,
        };
      }
    }

    const currentStatus = normalizeTaskStatus(String(taskRow.status));
    if (
      !isOverrideAction &&
      (Boolean(taskRow.loop_frozen) || Boolean(taskRow.needs_senior_review) || currentStatus === "NEEDS_SENIOR_REVIEW")
    ) {
      return {
        ok: false as const,
        error: "Task requires Senior Officer review due to a hand-off loop alert before updates can resume.",
        httpStatus: 409 as const,
      };
    }

    // Re-check upstream prerequisites cleanly inside transaction
    const blocking = await tx
      .prepare(
        `SELECT up.task_id, up.task_code, up.title, up.status
         FROM task_dependencies td
         JOIN grievance_tasks up ON up.task_id = td.depends_on_task_id
         WHERE td.task_id = ?`
      )
      .all<{ task_id: string; task_code: string; title: string; status: string }>(taskId);

    const incompleteBlocking = blocking
      .map((b) => ({ ...b, status: normalizeTaskStatus(b.status) }))
      .filter((b) => b.status !== "COMPLETED");

    if (!isOverrideAction && input.action !== "CANCEL" && (currentStatus === "BLOCKED" || incompleteBlocking.length > 0)) {
      const names = incompleteBlocking.map((b) => `${b.task_code} (${b.title}: ${b.status})`).join(", ");
      return {
        ok: false as const,
        error: `Task ${String(taskRow.task_code)} is BLOCKED waiting on prerequisite approval: ${names || "upstream task"}.`,
        httpStatus: 409 as const,
        blockingTasks: incompleteBlocking,
      };
    }

    if (currentStatus === "COMPLETED" && input.action !== "PROGRESS") {
      return {
        ok: false as const,
        error: `Task ${String(taskRow.task_code)} is already COMPLETED.`,
        httpStatus: 409 as const,
      };
    }

    if (input.action === "RETURN_FOR_CORRECTION" && !input.reason?.trim() && !input.progressNote?.trim()) {
      return {
        ok: false as const,
        error: "Reason is required when returning a task for correction.",
        httpStatus: 400 as const,
      };
    }

    const now = new Date().toISOString();
    const prevNote = String(taskRow.progress_note ?? "");
    const nextNote = input.progressNote?.trim() || input.reason?.trim() || prevNote;
    const prevRemarks = taskRow.completion_remarks ? String(taskRow.completion_remarks) : "";
    const nextRemarks = input.completionRemarks?.trim() || prevRemarks;
    const nextEvidence =
      Number(taskRow.evidence_count ?? 0) + Math.max(0, Number(input.evidenceCountIncrement ?? 0));

    let nextStatus: GrievanceTaskStatus = currentStatus;
    let startedAt = taskRow.started_at ? String(taskRow.started_at) : null;
    let completedAt = taskRow.completed_at ? String(taskRow.completed_at) : null;
    let reviewerUserId = taskRow.reviewer_user_id ? String(taskRow.reviewer_user_id) : null;
    let reviewerName = taskRow.reviewer_name ? String(taskRow.reviewer_name) : null;
    let reviewerComment = taskRow.reviewer_comment ? String(taskRow.reviewer_comment) : null;
    let reviewedAt = taskRow.reviewed_at ? String(taskRow.reviewed_at) : null;
    let newStaffId = assignedStaffId;
    let newStaffName = taskRow.assigned_staff_name ? String(taskRow.assigned_staff_name) : null;

    if (input.action === "START") {
      nextStatus = "IN_PROGRESS";
      if (!startedAt) startedAt = now;
      if (session.role === "DEPT_STAFF" && !newStaffId) {
        newStaffId = session.userId ?? null;
        newStaffName = session.actorName;
      }
    } else if (input.action === "PROGRESS") {
      if (currentStatus === "AVAILABLE" || currentStatus === "ASSIGNED" || currentStatus === "RETURNED_FOR_CORRECTION") {
        nextStatus = "IN_PROGRESS";
      }
      if (!startedAt) startedAt = now;
    } else if (input.action === "SUBMIT_FOR_APPROVAL") {
      nextStatus = "SUBMITTED_FOR_APPROVAL";
      if (!startedAt) startedAt = now;
    } else if (input.action === "APPROVE_COMPLETION" || input.action === "COMPLETE") {
      nextStatus = "COMPLETED";
      if (!startedAt) startedAt = now;
      completedAt = now;
      reviewerUserId = session.userId ?? null;
      reviewerName = session.actorName;
      reviewerComment = input.completionRemarks?.trim() || input.progressNote?.trim() || "Verified and approved.";
      reviewedAt = now;
      await tx
        .prepare(
          `UPDATE grievance_task_evidence
           SET review_status = 'APPROVED', reviewer_user_id = ?, reviewer_comment = ?, reviewed_at = ?
           WHERE task_id = ? AND review_status = 'PENDING'`
        )
        .run(session.userId, reviewerComment, now, taskId);
    } else if (input.action === "RETURN_FOR_CORRECTION") {
      nextStatus = "RETURNED_FOR_CORRECTION";
      reviewerUserId = session.userId ?? null;
      reviewerName = session.actorName;
      reviewerComment = input.reason?.trim() || input.progressNote?.trim() || "Returned for correction.";
      reviewedAt = now;
      await tx
        .prepare(
          `UPDATE grievance_task_evidence
           SET review_status = 'RETURNED', reviewer_user_id = ?, reviewer_comment = ?, reviewed_at = ?
           WHERE task_id = ? AND review_status = 'PENDING'`
        )
        .run(session.userId, reviewerComment, now, taskId);
    } else if (input.action === "CANCEL") {
      nextStatus = "CANCELLED";
      reviewerUserId = session.userId ?? null;
      reviewerName = session.actorName;
      reviewerComment = input.reason?.trim() || "Cancelled by officer.";
      reviewedAt = now;
    } else if (input.action === "OVERRIDE_UNBLOCK") {
      nextStatus = "AVAILABLE";
      reviewerUserId = session.userId ?? null;
      reviewerName = session.actorName;
      reviewerComment = `[Admin/Senior Unblock Override] ${input.reason!.trim()}`;
      reviewedAt = now;
    }

    const nextFingerprint = computeTaskStateFingerprint({
      status: nextStatus,
      title: String(taskRow.title ?? ""),
      description: String(taskRow.description ?? ""),
      progressNote: nextNote,
      completionRemarks: nextRemarks,
      evidenceCount: nextEvidence,
    });

    await tx
      .prepare(
        `UPDATE grievance_tasks
         SET status = ?, started_at = ?, completed_at = ?, completion_remarks = ?,
             progress_note = ?, evidence_count = ?, state_fingerprint = ?,
             assigned_staff_id = ?, assigned_staff_name = ?,
             reviewer_user_id = ?, reviewer_name = ?, reviewer_comment = ?, reviewed_at = ?,
             updated_at = ?
         WHERE task_id = ?`
      )
      .run(
        nextStatus,
        startedAt,
        completedAt,
        nextRemarks || null,
        nextNote,
        nextEvidence,
        nextFingerprint,
        newStaffId,
        newStaffName,
        reviewerUserId,
        reviewerName,
        reviewerComment,
        reviewedAt,
        now,
        taskId
      );

    // Keep linked staff_tasks row synchronized if present
    if (taskRow.linked_staff_task_id) {
      const staffTaskId = String(taskRow.linked_staff_task_id);
      const mappedStaffStatus =
        nextStatus === "COMPLETED"
          ? "Completed"
          : nextStatus === "RETURNED_FOR_CORRECTION"
            ? "Returned for Correction"
            : nextStatus === "CANCELLED"
              ? "Cancelled"
              : nextStatus === "SUBMITTED_FOR_APPROVAL"
                ? "Evidence Submitted"
                : nextStatus === "IN_PROGRESS"
                  ? "In Progress"
                  : null;
      if (mappedStaffStatus) {
        await tx
          .prepare(
            `UPDATE staff_tasks
             SET status = ?, progress_note = ?, reviewer_user_id = ?, reviewer_comment = ?, reviewed_at = ?, updated_at = ?
             WHERE task_id = ?`
          )
          .run(mappedStaffStatus, nextNote, reviewerUserId, reviewerComment, reviewedAt, now, staffTaskId);
      }
    }

    let unlockedTasks: Array<{ task_id: string; task_code: string; title: string; department_id: string }> = [];
    if (nextStatus === "COMPLETED") {
      unlockedTasks = await evaluateAndUnlockDownstreamTx(
        tx,
        grievanceId,
        taskId,
        String(taskRow.task_code),
        now
      );
    }

    await writeTaskAuditEvent(tx, {
      grievanceId,
      actorType: "HUMAN",
      actorRole: session.role,
      actorName: session.actorName,
      action:
        nextStatus === "COMPLETED"
          ? "LINKED_TASK_COMPLETED"
          : nextStatus === "SUBMITTED_FOR_APPROVAL"
            ? "TASK_SUBMITTED_FOR_APPROVAL"
            : nextStatus === "RETURNED_FOR_CORRECTION"
              ? "TASK_RETURNED_FOR_CORRECTION"
              : isOverrideAction
                ? "TASK_BLOCK_OVERRIDDEN"
                : "LINKED_TASK_UPDATED",
      explanation: `${String(taskRow.task_code)} (${taskDeptId}) -> ${nextStatus}${reviewerComment ? `: ${reviewerComment}` : nextNote ? `: ${nextNote}` : ""}`,
      evidence: [`Task ID: ${taskId}`, `Unlocked count: ${unlockedTasks.length}`],
      policyRationale: "Department task execution & approval tracked under parent grievance.",
      nowIso: now,
    });

    // Emit targeted notifications
    if (nextStatus === "SUBMITTED_FOR_APPROVAL" && taskRow.assigned_owner_user_id) {
      await emitInternalTaskNotification(tx, {
        grievanceId,
        channel: "DEPT_PORTAL",
        recipient: String(taskRow.assigned_owner_user_id),
        message: `Task ${String(taskRow.task_code)} (${String(taskRow.title)}) submitted for approval.`,
        idempotencyKey: `task-submit:${taskId}:${now.slice(0, 16)}`,
        nowIso: now,
      });
    } else if (nextStatus === "RETURNED_FOR_CORRECTION" && newStaffId) {
      await emitInternalTaskNotification(tx, {
        grievanceId,
        channel: "STAFF_PORTAL",
        recipient: newStaffId,
        message: `Task ${String(taskRow.task_code)} returned for correction: ${reviewerComment ?? ""}`,
        idempotencyKey: `task-return:${taskId}:${now.slice(0, 16)}`,
        nowIso: now,
      });
    }

    // Check if ALL required tasks on this grievance are now COMPLETED
    let allRequiredCompleted = false;
    if (nextStatus === "COMPLETED") {
      const rem = await tx
        .prepare("SELECT COUNT(*) AS cnt FROM grievance_tasks WHERE grievance_id = ? AND is_required = 1 AND status != 'COMPLETED'")
        .get<{ cnt: number }>(grievanceId);
      allRequiredCompleted = Number(rem?.cnt ?? 0) === 0;
      if (allRequiredCompleted) {
        const grvRow = await tx
          .prepare("SELECT assigned_to_user_id, department_id, status FROM grievances WHERE grievance_id = ?")
          .get<{ assigned_to_user_id: string | null; department_id: string; status: string }>(grievanceId);
        if (grvRow?.assigned_to_user_id) {
          await emitInternalTaskNotification(tx, {
            grievanceId,
            channel: "DEPT_PORTAL",
            recipient: grvRow.assigned_to_user_id,
            message: `All required multi-department tasks on ${grievanceId} are now COMPLETED. Ready for final grievance closure.`,
            idempotencyKey: `all-tasks-complete:${grievanceId}:${now.slice(0, 16)}`,
            nowIso: now,
          });
        }
      }
    }

    return {
      ok: true as const,
      taskId,
      grievanceId,
      status: nextStatus,
      unlockedTasks,
      allRequiredCompleted,
    };
  });

  if (result.ok) {
    invalidateAllOperationalCaches();
    if (result.status === "COMPLETED") {
      void enqueueCitizenStatusNotification({
        grievanceId: result.grievanceId,
        eventType: "IN_PROGRESS",
        currentStatus: "In Progress",
        category: "Multi-Department Repair",
        summaryMessage: result.allRequiredCompleted
          ? "All required department tasks for your grievance are complete and awaiting final grievance closure."
          : "A required department task for your grievance has been completed.",
        nextExpectedStep: result.allRequiredCompleted
          ? "Final grievance closure & citizen confirmation."
          : "Remaining dependent department work is proceeding.",
        idempotencyBucket: `grv-task-complete:${taskId}`,
      });
    }
  }
  return result;
}

export async function syncLinkedGrievanceTaskFromStaffTask(
  tx: DbClient,
  staffTaskId: string,
  event: "STARTED" | "EVIDENCE_SUBMITTED" | "APPROVED" | "RETURNED" | "CANCELLED",
  session: SessionContext,
  extra?: { note?: string; reason?: string }
) {
  const linked = await tx
    .prepare("SELECT * FROM grievance_tasks WHERE linked_staff_task_id = ? FOR UPDATE")
    .get<Record<string, unknown>>(staffTaskId);
  if (!linked) return { synced: false as const, unlockedTasks: [] };

  const taskId = String(linked.task_id);
  const grievanceId = String(linked.grievance_id);
  const now = new Date().toISOString();
  const nextStatus: GrievanceTaskStatus =
    event === "STARTED"
      ? "IN_PROGRESS"
      : event === "EVIDENCE_SUBMITTED"
        ? "SUBMITTED_FOR_APPROVAL"
        : event === "APPROVED"
          ? "COMPLETED"
          : event === "RETURNED"
            ? "RETURNED_FOR_CORRECTION"
            : "CANCELLED";

  const nextNote = extra?.note?.trim() || String(linked.progress_note ?? "");
  const nextEvidence =
    event === "EVIDENCE_SUBMITTED"
      ? Number(linked.evidence_count ?? 0) + 1
      : Number(linked.evidence_count ?? 0);
  const nextFp = computeTaskStateFingerprint({
    status: nextStatus,
    title: String(linked.title ?? ""),
    description: String(linked.description ?? ""),
    progressNote: nextNote,
    completionRemarks: linked.completion_remarks ? String(linked.completion_remarks) : "",
    evidenceCount: nextEvidence,
  });

  await tx
    .prepare(
      `UPDATE grievance_tasks
       SET status = ?,
           started_at = CASE WHEN ? IN ('IN_PROGRESS','SUBMITTED_FOR_APPROVAL','COMPLETED') THEN COALESCE(started_at, ?) ELSE started_at END,
           completed_at = CASE WHEN ? = 'COMPLETED' THEN ? ELSE completed_at END,
           progress_note = ?, evidence_count = ?, state_fingerprint = ?,
           reviewer_user_id = CASE WHEN ? IN ('COMPLETED','RETURNED_FOR_CORRECTION','CANCELLED') THEN ? ELSE reviewer_user_id END,
           reviewer_name = CASE WHEN ? IN ('COMPLETED','RETURNED_FOR_CORRECTION','CANCELLED') THEN ? ELSE reviewer_name END,
           reviewer_comment = CASE WHEN ? IS NOT NULL THEN ? ELSE reviewer_comment END,
           reviewed_at = CASE WHEN ? IN ('COMPLETED','RETURNED_FOR_CORRECTION','CANCELLED') THEN ? ELSE reviewed_at END,
           updated_at = ?
       WHERE task_id = ?`
    )
    .run(
      nextStatus,
      nextStatus,
      now,
      nextStatus,
      now,
      nextNote,
      nextEvidence,
      nextFp,
      nextStatus,
      session.userId ?? null,
      nextStatus,
      session.actorName,
      extra?.reason ?? null,
      extra?.reason ?? null,
      nextStatus,
      now,
      now,
      taskId
    );

  let unlockedTasks: Array<{ task_id: string; task_code: string; title: string; department_id: string }> = [];
  if (nextStatus === "COMPLETED") {
    unlockedTasks = await evaluateAndUnlockDownstreamTx(
      tx,
      grievanceId,
      taskId,
      String(linked.task_code),
      now
    );
  }

  return { synced: true as const, taskId, unlockedTasks };
}

export async function listDepartmentMultiTasks(
  session: SessionContext,
  filters?: { status?: string; departmentId?: string; limit?: number }
) {
  if (!session.isAuthenticated || !session.userId || session.role === "CITIZEN") {
    return { ok: false as const, error: "Forbidden.", httpStatus: 403 as const };
  }

  const scopeKey =
    session.role === "DEPT_OFFICER" || session.role === "DEPT_STAFF"
      ? getEffectiveDeptScope(session).join(",")
      : filters?.departmentId ?? "*";
  const cacheKey = `dept:multi_tasks:${session.role}:${session.userId}:${scopeKey}:${filters?.status ?? "ALL"}:${filters?.limit ?? 100}`;

  return getCachedAsync(cacheKey, 20_000, async () => {
  const db = await getDb();
  const conds: string[] = [];
  const params: unknown[] = [];

  if (session.role === "DEPT_OFFICER") {
    const depts = getEffectiveDeptScope(session);
    if (depts.length === 0) {
      return { ok: false as const, error: "No department assigned to officer.", httpStatus: 403 as const };
    }
    conds.push(`gt.department_id IN (${depts.map(() => "?").join(",")})`);
    params.push(...depts);
  } else if (session.role === "DEPT_STAFF") {
    const depts = getEffectiveDeptScope(session);
    if (depts.length > 0) {
      conds.push(
        `(gt.assigned_staff_id = ? OR (gt.department_id IN (${depts.map(() => "?").join(",")}) AND gt.assigned_staff_id IS NULL))`
      );
      params.push(session.userId, ...depts);
    } else {
      conds.push("gt.assigned_staff_id = ?");
      params.push(session.userId);
    }
  } else if (filters?.departmentId) {
    conds.push("gt.department_id = ?");
    params.push(filters.departmentId);
  }

  if (filters?.status && filters.status !== "ALL") {
    conds.push("gt.status = ?");
    params.push(normalizeTaskStatus(filters.status));
  }

  const where = conds.length > 0 ? `WHERE ${conds.join(" AND ")}` : "";
  const limit = Math.min(200, Math.max(1, filters?.limit ?? 100));

  const [taskRows, notifications] = await Promise.all([
    db
      .prepare(
        `SELECT gt.*, d.department_name, g.broad_location_taluka, g.broad_location_locality, g.status AS grievance_status
         FROM grievance_tasks gt
         LEFT JOIN departments d ON d.department_id = gt.department_id
         LEFT JOIN grievances g ON g.grievance_id = gt.grievance_id
         ${where}
         ORDER BY CASE gt.status
                    WHEN 'NEEDS_SENIOR_REVIEW' THEN 0
                    WHEN 'SUBMITTED_FOR_APPROVAL' THEN 1
                    WHEN 'RETURNED_FOR_CORRECTION' THEN 2
                    WHEN 'AVAILABLE' THEN 3
                    WHEN 'ASSIGNED' THEN 4
                    WHEN 'IN_PROGRESS' THEN 5
                    WHEN 'BLOCKED' THEN 6
                    ELSE 7
                  END, gt.updated_at DESC
         LIMIT ?`
      )
      .all<Record<string, unknown>>(...params, limit),
    db
      .prepare(
        `SELECT notification_id, grievance_id, channel, message, created_at
         FROM mock_notifications
         WHERE recipient_demo = ? AND channel IN ('DEPT_PORTAL', 'STAFF_PORTAL', 'SENIOR_ALERT')
         ORDER BY created_at DESC
         LIMIT 15`
      )
      .all<{ notification_id: string; grievance_id: string; channel: string; message: string; created_at: string }>(
        session.userId
      ),
  ]);

  const grvIds = Array.from(new Set(taskRows.map((r) => String(r.grievance_id))));
  const taskIds = taskRows.map((r) => String(r.task_id));

  let allDepRows: Array<{ dependency_id: string; task_id: string; depends_on_task_id: string }> = [];
  let peerTasksMap = new Map<string, Record<string, unknown>>();
  let evidenceByTask = new Map<string, GrievanceTaskEvidenceView[]>();
  let transfers: TaskTransferRecord[] = [];

  if (grvIds.length > 0) {
    const grvPh = grvIds.map(() => "?").join(",");
    const tPh = taskIds.map(() => "?").join(",");
    const [deps, peers, evRows, trRows] = await Promise.all([
      db
        .prepare(`SELECT dependency_id, task_id, depends_on_task_id FROM task_dependencies WHERE grievance_id IN (${grvPh})`)
        .all<{ dependency_id: string; task_id: string; depends_on_task_id: string }>(...grvIds),
      db
        .prepare(`SELECT * FROM grievance_tasks WHERE grievance_id IN (${grvPh})`)
        .all<Record<string, unknown>>(...grvIds),
      db
        .prepare(`SELECT * FROM grievance_task_evidence WHERE task_id IN (${tPh}) ORDER BY created_at DESC`)
        .all<Record<string, unknown>>(...taskIds),
      db
        .prepare(
          `SELECT th.*, gt.task_code, gt.title AS task_title
           FROM task_transfer_history th
           LEFT JOIN grievance_tasks gt ON gt.task_id = th.task_id
           WHERE th.task_id IN (${tPh})
           ORDER BY th.created_at DESC
           LIMIT 30`
        )
        .all<Record<string, unknown>>(...taskIds),
    ]);

    allDepRows = deps;
    peerTasksMap = new Map(peers.map((p) => [String(p.task_id), p]));
    for (const ev of evRows) {
      const tid = String(ev.task_id);
      const list = evidenceByTask.get(tid) ?? [];
      list.push({
        evidence_id: String(ev.evidence_id),
        task_id: tid,
        grievance_id: String(ev.grievance_id),
        submitted_by_user_id: String(ev.submitted_by_user_id),
        submitted_by_name: String(ev.submitted_by_name),
        work_performed: String(ev.work_performed ?? ""),
        completion_remarks: String(ev.completion_remarks ?? ""),
        file_name: ev.file_name ? String(ev.file_name) : null,
        mime_type: ev.mime_type ? String(ev.mime_type) : null,
        size_bytes: Number(ev.size_bytes ?? 0),
        storage_path: ev.storage_path ? String(ev.storage_path) : null,
        review_status: String(ev.review_status || "PENDING") as GrievanceTaskEvidenceView["review_status"],
        reviewer_user_id: ev.reviewer_user_id ? String(ev.reviewer_user_id) : null,
        reviewer_comment: ev.reviewer_comment ? String(ev.reviewer_comment) : null,
        created_at: String(ev.created_at),
        reviewed_at: ev.reviewed_at ? String(ev.reviewed_at) : null,
      });
      evidenceByTask.set(tid, list);
    }

    transfers = trRows.map((r) => ({
      transfer_id: String(r.transfer_id),
      grievance_id: String(r.grievance_id),
      task_id: String(r.task_id),
      task_code: r.task_code ? String(r.task_code) : undefined,
      task_title: r.task_title ? String(r.task_title) : undefined,
      from_department_id: String(r.from_department_id),
      to_department_id: String(r.to_department_id),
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
  }

  const tasks = taskRows.map((r) => ({
    ...buildTaskView(r, allDepRows, peerTasksMap, evidenceByTask),
    taluka: r.broad_location_taluka ? String(r.broad_location_taluka) : undefined,
    locality: r.broad_location_locality ? String(r.broad_location_locality) : undefined,
  }));

  const counts = {
    total: tasks.length,
    available: tasks.filter((t) => t.status === "AVAILABLE").length,
    assigned: tasks.filter((t) => t.status === "ASSIGNED").length,
    inProgress: tasks.filter((t) => t.status === "IN_PROGRESS").length,
    blocked: tasks.filter((t) => t.status === "BLOCKED").length,
    submittedForApproval: tasks.filter((t) => t.status === "SUBMITTED_FOR_APPROVAL").length,
    returnedForCorrection: tasks.filter((t) => t.status === "RETURNED_FOR_CORRECTION").length,
    needsSeniorReview: tasks.filter((t) => t.status === "NEEDS_SENIOR_REVIEW").length,
    completed: tasks.filter((t) => t.status === "COMPLETED").length,
  };

  return { ok: true as const, tasks, counts, transfers, notifications };
  });
}

export async function seedE3DemoScenario(
  session: SessionContext,
  grievanceId: string,
  scenario: "BURST_PIPE" | "LOOP_TEST"
) {
  if (!session.isAuthenticated || !session.userId || !isStaffRole(session.role)) {
    return { ok: false as const, error: "Forbidden: officer or Admin role required.", httpStatus: 403 as const };
  }
  const db = await getDb();
  const access = await canSessionViewGrievanceWorkflow(db, session, grievanceId);
  if (!access.grievance) {
    return { ok: false as const, error: "Grievance not found.", httpStatus: 404 as const };
  }
  if (!access.allowed) {
    return { ok: false as const, error: "Forbidden.", httpStatus: 403 as const };
  }

  if (scenario === "BURST_PIPE") {
    await db.transaction(async (tx) => {
      await tx.prepare("DELETE FROM task_handoff_alerts WHERE grievance_id = ?").run(grievanceId);
      await tx.prepare("DELETE FROM task_transfer_history WHERE grievance_id = ?").run(grievanceId);
      await tx.prepare("DELETE FROM task_dependencies WHERE grievance_id = ?").run(grievanceId);
      await tx.prepare("DELETE FROM grievance_task_evidence WHERE grievance_id = ?").run(grievanceId);
      await tx.prepare("DELETE FROM grievance_tasks WHERE grievance_id = ?").run(grievanceId);
    });

    const taskA = await createLinkedGrievanceTask(session, grievanceId, {
      taskCode: "TASK-A",
      departmentId: "D002",
      title: "Repair Burst Water Pipeline",
      description: "Inspect the damaged pipeline and stop the water leakage.",
      priority: "HIGH",
      isRequired: true,
    });
    if (!taskA.ok) return taskA;

    const taskB = await createLinkedGrievanceTask(session, grievanceId, {
      taskCode: "TASK-B",
      departmentId: "D005",
      title: "Inspect and Repair Damaged Streetlight",
      description: "Inspect electrical safety and repair the damaged streetlight.",
      priority: "HIGH",
      isRequired: true,
    });
    if (!taskB.ok) return taskB;

    const taskC = await createLinkedGrievanceTask(session, grievanceId, {
      taskCode: "TASK-C",
      departmentId: "D001",
      title: "Repair Damaged Road",
      description: "Repair the road after the water pipeline leakage has been fixed.",
      priority: "HIGH",
      isRequired: true,
      dependsOnTaskIds: [taskA.taskId],
    });
    if (!taskC.ok) return taskC;

    invalidateAllOperationalCaches();
    return { ok: true as const, scenario, tasks: [taskA, taskB, taskC] };
  }

  // LOOP_TEST: Demonstrate A (D002) -> B (D001) -> A (D002) unchanged loop detection
  const { transferGrievanceTask } = await import("./task-handoff-service");
  const loopTask = await createLinkedGrievanceTask(session, grievanceId, {
    taskCode: "TASK-LOOP",
    departmentId: "D002",
    title: "Cross-dept drainage boundary check (Loop Demo)",
    description: "Demo task verifying A -> B -> A unchanged transfer loop prevention.",
    isRequired: false,
  });
  if (!loopTask.ok) return loopTask;

  const hop1 = await transferGrievanceTask(
    {
      ...session,
      role: "ADMIN",
      actorName: session.actorName || "Water Supply Officer (Demo)",
    },
    loopTask.taskId,
    {
      toDepartmentId: "D001",
      reason: "Hop 1 (D002 -> D001): Claims road sub-base ownership without inspecting.",
    }
  );
  const hop2 = await transferGrievanceTask(
    {
      ...session,
      role: "DEPT_OFFICER",
      userId: "USR-OFF-D001",
      departmentId: "D001",
      departmentIds: ["D001"],
      actorName: "PWD Officer (Loop Test)",
    },
    loopTask.taskId,
    {
      toDepartmentId: "D002",
      reason: "Hop 2 (D001 -> D002): Returned unchanged back to Water Supply.",
    }
  );

  return {
    ok: true as const,
    scenario,
    taskId: loopTask.taskId,
    hop1,
    hop2,
  };
}
