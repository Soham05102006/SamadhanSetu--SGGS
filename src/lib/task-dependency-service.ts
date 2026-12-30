import crypto from "node:crypto";
import { canAccessGrievance, getEffectiveDeptScope, isStaffRole } from "./auth";
import type { DbClient } from "./db";
import { getDb } from "./db";
import { invalidateAllOperationalCaches } from "./server-cache";
import type { SessionContext } from "./types";

export type GrievanceTaskStatus =
  | "READY"
  | "IN_PROGRESS"
  | "BLOCKED"
  | "COMPLETED"
  | "FROZEN_LOOP";

export interface GrievanceTaskView {
  task_id: string;
  grievance_id: string;
  task_code: string;
  department_id: string;
  department_name: string;
  assigned_owner_user_id: string | null;
  assigned_owner_name: string | null;
  linked_staff_task_id: string | null;
  title: string;
  description: string;
  status: GrievanceTaskStatus;
  is_required: boolean;
  due_date: string | null;
  progress_note: string;
  evidence_count: number;
  state_fingerprint: string;
  loop_frozen: boolean;
  senior_owner_user_id: string | null;
  senior_owner_name: string | null;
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
  reason: string;
  state_fingerprint: string;
  progress_detected: boolean;
  blocked_as_loop: boolean;
  created_at: string;
}

export interface TaskHandoffAlertRecord {
  alert_id: string;
  grievance_id: string;
  task_id: string;
  task_code?: string;
  task_title?: string;
  cycle_path: string;
  involved_departments: string[];
  assigned_senior_user_id: string;
  assigned_senior_name: string;
  reason: string;
  status: "OPEN" | "RESOLVED";
  created_at: string;
  resolved_at: string | null;
}

export function computeTaskStateFingerprint(
  status: string,
  progressNote: string,
  evidenceCount: number
): string {
  const normalized = `${status.trim().toUpperCase()}|${progressNote.trim()}|${Math.max(0, Number(evidenceCount || 0))}`;
  return crypto.createHash("sha256").update(normalized).digest("hex").slice(0, 16);
}

async function resolveDefaultDepartmentOwner(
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

async function resolveSeniorAuthority(
  dbClient: DbClient,
  grievanceCategoryId?: string | null
): Promise<{ userId: string; fullName: string }> {
  // Prefer District Grievance Coordination Cell Officer (D020)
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
  }

  return { allowed: false, grievance: row };
}

function isSeniorAuthoritySession(session: SessionContext, seniorOwnerUserId?: string | null): boolean {
  if (session.role === "ADMIN") return true;
  if (session.role === "CATEGORY_OFFICER") return true;
  const deptScope = getEffectiveDeptScope(session);
  if (session.role === "DEPT_OFFICER" && deptScope.includes("D020")) return true;
  if (seniorOwnerUserId && session.userId && session.userId === seniorOwnerUserId) return true;
  return false;
}

function canDepartmentMutateTask(session: SessionContext, taskDeptId: string): boolean {
  if (session.role === "ADMIN" || session.role === "CATEGORY_OFFICER") return true;
  if (session.role === "DEPT_OFFICER" || session.role === "DEPT_STAFF") {
    return getEffectiveDeptScope(session).includes(taskDeptId);
  }
  return false;
}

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

  // Check if following upstream edges from dependsOnTaskId ever reaches taskId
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
  return rows;
}

export async function getGrievanceWorkflowOverview(session: SessionContext, grievanceId: string) {
  if (!isStaffRole(session.role)) {
    return { ok: false as const, error: "Forbidden: staff role required.", httpStatus: 403 as const };
  }
  const db = await getDb();
  const access = await canSessionViewGrievanceWorkflow(db, session, grievanceId);
  if (!access.grievance) {
    return { ok: false as const, error: "Grievance not found.", httpStatus: 404 as const };
  }
  if (!access.allowed) {
    return { ok: false as const, error: "Forbidden: grievance outside your scope.", httpStatus: 403 as const };
  }

  const [taskRows, depRows, transferRows, alertRows] = await Promise.all([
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
        `SELECT ha.*, gt.task_code, gt.title AS task_title
         FROM task_handoff_alerts ha
         LEFT JOIN grievance_tasks gt ON gt.task_id = ha.task_id
         WHERE ha.grievance_id = ?
         ORDER BY ha.created_at DESC`
      )
      .all<Record<string, unknown>>(grievanceId),
  ]);

  const taskById = new Map(taskRows.map((t) => [String(t.task_id), t]));

  const tasks: GrievanceTaskView[] = taskRows.map((t) => {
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
              status: String(up.status),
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
              status: String(down.status),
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
      linked_staff_task_id: t.linked_staff_task_id ? String(t.linked_staff_task_id) : null,
      title: String(t.title),
      description: String(t.description ?? ""),
      status: String(t.status) as GrievanceTaskStatus,
      is_required: Boolean(t.is_required),
      due_date: t.due_date ? String(t.due_date) : null,
      progress_note: String(t.progress_note ?? ""),
      evidence_count: Number(t.evidence_count ?? 0),
      state_fingerprint: String(t.state_fingerprint),
      loop_frozen: Boolean(t.loop_frozen),
      senior_owner_user_id: t.senior_owner_user_id ? String(t.senior_owner_user_id) : null,
      senior_owner_name: t.senior_owner_name ? String(t.senior_owner_name) : null,
      blockedBy,
      unlocks,
      created_at: String(t.created_at),
      updated_at: String(t.updated_at),
    };
  });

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
    reason: String(r.reason),
    state_fingerprint: String(r.state_fingerprint),
    progress_detected: Boolean(r.progress_detected),
    blocked_as_loop: Boolean(r.blocked_as_loop),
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
      cycle_path: String(a.cycle_path),
      involved_departments: involved,
      assigned_senior_user_id: String(a.assigned_senior_user_id),
      assigned_senior_name: String(a.assigned_senior_name),
      reason: String(a.reason),
      status: String(a.status) as "OPEN" | "RESOLVED",
      created_at: String(a.created_at),
      resolved_at: a.resolved_at ? String(a.resolved_at) : null,
    };
  });

  const requiredTasks = tasks.filter((t) => t.is_required);
  const completedRequired = requiredTasks.filter((t) => t.status === "COMPLETED").length;

  return {
    ok: true as const,
    grievanceId,
    tasks,
    transfers,
    alerts,
    summary: {
      totalTasks: tasks.length,
      requiredTotal: requiredTasks.length,
      requiredCompleted: completedRequired,
      canCloseGrievance: requiredTasks.length === 0 || completedRequired === requiredTasks.length,
      openLoopAlerts: alerts.filter((a) => a.status === "OPEN").length,
    },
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
    dueDate?: string;
    isRequired?: boolean;
    dependsOnTaskIds?: string[];
  }
) {
  if (!isStaffRole(session.role) || session.role === "DEPT_STAFF") {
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

  const dept = await db
    .prepare("SELECT department_id, department_name FROM departments WHERE department_id = ?")
    .get<{ department_id: string; department_name: string }>(input.departmentId.trim());
  if (!dept) {
    return { ok: false as const, error: "Target department not found.", httpStatus: 404 as const };
  }

  const deps = Array.from(new Set((input.dependsOnTaskIds ?? []).map((s) => s.trim()).filter(Boolean)));
  const taskId = `TSK-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
  const now = new Date().toISOString();

  const existingCountRow = (await db
    .prepare("SELECT COUNT(*) as cnt FROM grievance_tasks WHERE grievance_id = ?")
    .get<{ cnt: number }>(grievanceId)) ?? { cnt: 0 };
  const nextLetter = String.fromCharCode(65 + Math.min(25, Number(existingCountRow.cnt ?? 0)));
  const taskCode = input.taskCode?.trim() || `TASK-${nextLetter}`;

  const createdResult = await db.transaction(async (tx) => {
    let blocked = false;
    for (const upId of deps) {
      const upRow = await tx
        .prepare("SELECT task_id, status FROM grievance_tasks WHERE task_id = ? AND grievance_id = ?")
        .get<{ task_id: string; status: string }>(upId, grievanceId);
      if (!upRow) {
        return { ok: false as const, error: `Prerequisite task ${upId} not found on ${grievanceId}.`, httpStatus: 404 as const };
      }
      if (await hasDependencyCycle(tx, grievanceId, taskId, upId)) {
        return { ok: false as const, error: "Circular dependency is not allowed.", httpStatus: 400 as const };
      }
      if (upRow.status !== "COMPLETED") {
        blocked = true;
      }
    }

    const owner = await resolveDefaultDepartmentOwner(tx, dept.department_id);
    const initialStatus: GrievanceTaskStatus = blocked ? "BLOCKED" : "READY";
    const fingerprint = computeTaskStateFingerprint(initialStatus, "", 0);
    const defaultDue = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);

    await tx
      .prepare(
        `INSERT INTO grievance_tasks (
           task_id, grievance_id, task_code, department_id, assigned_owner_user_id, assigned_owner_name,
           title, description, status, is_required, due_date, progress_note, evidence_count,
           state_fingerprint, loop_frozen, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', 0, ?, 0, ?, ?)`
      )
      .run(
        taskId,
        grievanceId,
        taskCode,
        dept.department_id,
        owner.userId,
        owner.fullName,
        input.title.trim(),
        input.description?.trim() ?? "",
        initialStatus,
        input.isRequired === false ? 0 : 1,
        input.dueDate?.trim() || defaultDue,
        fingerprint,
        now,
        now
      );

    for (const upId of deps) {
      await tx
        .prepare(
          `INSERT INTO task_dependencies (dependency_id, grievance_id, task_id, depends_on_task_id, created_at)
           VALUES (?, ?, ?, ?, ?)
           ON CONFLICT (task_id, depends_on_task_id) DO NOTHING`
        )
        .run(`DEP-${crypto.randomUUID().slice(0, 8).toUpperCase()}`, grievanceId, taskId, upId, now);
    }

    await tx
      .prepare(
        `INSERT INTO audit_events (
           event_id, grievance_id, actor_type, actor_role, actor_name,
           action, explanation, evidence_json, policy_rationale, created_at
         ) VALUES (?, ?, 'HUMAN', ?, ?, 'LINKED_TASK_CREATED', ?, ?, ?, ?)`
      )
      .run(
        `EVT-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
        grievanceId,
        session.role,
        session.actorName,
        `Created ${taskCode} (${input.title.trim()}) for ${dept.department_id} • ${dept.department_name} with status ${initialStatus}.`,
        JSON.stringify([`Task ID: ${taskId}`, `Prerequisites: ${deps.length}`]),
        "E3 multi-department dependency workflow task registered.",
        now
      );

    return { ok: true as const, taskId, taskCode, status: initialStatus };
  });

  if (createdResult.ok) {
    invalidateAllOperationalCaches();
  }
  return createdResult;
}

export async function updateGrievanceTaskProgress(
  session: SessionContext,
  taskId: string,
  input: {
    action: "START" | "PROGRESS" | "COMPLETE";
    progressNote?: string;
    evidenceCountIncrement?: number;
  }
) {
  if (!isStaffRole(session.role)) {
    return { ok: false as const, error: "Forbidden: staff role required.", httpStatus: 403 as const };
  }
  const db = await getDb();
  const taskRow = await db
    .prepare("SELECT * FROM grievance_tasks WHERE task_id = ?")
    .get<Record<string, unknown>>(taskId);
  if (!taskRow) {
    return { ok: false as const, error: "Linked task not found.", httpStatus: 404 as const };
  }

  const grievanceId = String(taskRow.grievance_id);
  const taskDeptId = String(taskRow.department_id);
  if (!canDepartmentMutateTask(session, taskDeptId)) {
    return {
      ok: false as const,
      error: `Forbidden: only ${taskDeptId} officers/staff or Admin can update this task.`,
      httpStatus: 403 as const,
    };
  }

  const currentStatus = String(taskRow.status) as GrievanceTaskStatus;
  if (Boolean(taskRow.loop_frozen) || currentStatus === "FROZEN_LOOP") {
    return {
      ok: false as const,
      error: "Task is frozen due to a department hand-off loop alert. A senior officer must resolve the loop first.",
      httpStatus: 409 as const,
    };
  }

  const result = await db.transaction(async (tx) => {
    // Re-check upstream prerequisites cleanly inside transaction
    const blocking = await tx
      .prepare(
        `SELECT up.task_id, up.task_code, up.title, up.status
         FROM task_dependencies td
         JOIN grievance_tasks up ON up.task_id = td.depends_on_task_id
         WHERE td.task_id = ? AND up.status != 'COMPLETED'`
      )
      .all<{ task_id: string; task_code: string; title: string; status: string }>(taskId);

    if (currentStatus === "BLOCKED" || blocking.length > 0) {
      const names = blocking.map((b) => `${b.task_code} (${b.title})`).join(", ");
      return {
        ok: false as const,
        error: `Task ${String(taskRow.task_code)} is BLOCKED waiting on prerequisite completion: ${names || "upstream task"}.`,
        httpStatus: 409 as const,
        blockingTasks: blocking,
      };
    }

    if (currentStatus === "COMPLETED" && input.action !== "PROGRESS") {
      return {
        ok: false as const,
        error: `Task ${String(taskRow.task_code)} is already COMPLETED.`,
        httpStatus: 409 as const,
      };
    }

    const now = new Date().toISOString();
    const prevNote = String(taskRow.progress_note ?? "");
    const nextNote = input.progressNote?.trim() ? input.progressNote.trim() : prevNote;
    const nextEvidence =
      Number(taskRow.evidence_count ?? 0) + Math.max(0, Number(input.evidenceCountIncrement ?? 0));

    let nextStatus: GrievanceTaskStatus = currentStatus;
    if (input.action === "START") nextStatus = "IN_PROGRESS";
    else if (input.action === "PROGRESS" && currentStatus === "READY") nextStatus = "IN_PROGRESS";
    else if (input.action === "COMPLETE") nextStatus = "COMPLETED";

    const nextFingerprint = computeTaskStateFingerprint(nextStatus, nextNote, nextEvidence);

    await tx
      .prepare(
        `UPDATE grievance_tasks
         SET status = ?, progress_note = ?, evidence_count = ?, state_fingerprint = ?, updated_at = ?
         WHERE task_id = ?`
      )
      .run(nextStatus, nextNote, nextEvidence, nextFingerprint, now, taskId);

    const unlockedTasks: Array<{ task_id: string; task_code: string; title: string; department_id: string }> = [];

    if (nextStatus === "COMPLETED") {
      const downstreamRows = await tx
        .prepare(
          `SELECT down.task_id, down.task_code, down.title, down.department_id, down.status, down.progress_note, down.evidence_count
           FROM task_dependencies td
           JOIN grievance_tasks down ON down.task_id = td.task_id
           WHERE td.depends_on_task_id = ?`
        )
        .all<Record<string, unknown>>(taskId);

      for (const down of downstreamRows) {
        if (String(down.status) !== "BLOCKED") continue;
        const downId = String(down.task_id);
        const stillBlocked = await tx
          .prepare(
            `SELECT 1 FROM task_dependencies td
             JOIN grievance_tasks up ON up.task_id = td.depends_on_task_id
             WHERE td.task_id = ? AND up.status != 'COMPLETED'
             LIMIT 1`
          )
          .get(downId);
        if (!stillBlocked) {
          const unlockedFp = computeTaskStateFingerprint(
            "READY",
            String(down.progress_note ?? ""),
            Number(down.evidence_count ?? 0)
          );
          await tx
            .prepare(
              `UPDATE grievance_tasks
               SET status = 'READY', state_fingerprint = ?, updated_at = ?
               WHERE task_id = ?`
            )
            .run(unlockedFp, now, downId);

          unlockedTasks.push({
            task_id: downId,
            task_code: String(down.task_code),
            title: String(down.title),
            department_id: String(down.department_id),
          });

          await tx
            .prepare(
              `INSERT INTO audit_events (
                 event_id, grievance_id, actor_type, actor_role, actor_name,
                 action, explanation, evidence_json, policy_rationale, created_at
               ) VALUES (?, ?, 'SYSTEM', 'WORKFLOW_ENGINE', 'Dependency Engine', 'DEPENDENCY_AUTO_UNLOCKED', ?, ?, ?, ?)`
            )
            .run(
              `EVT-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
              grievanceId,
              `${String(down.task_code)} (${String(down.title)}, ${String(down.department_id)}) automatically unlocked from BLOCKED to READY because ${String(taskRow.task_code)} was completed.`,
              JSON.stringify([`Completed: ${taskId}`, `Unlocked: ${downId}`]),
              "Finish-to-start cross-department dependency satisfied.",
              now
            );
        }
      }
    }

    await tx
      .prepare(
        `INSERT INTO audit_events (
           event_id, grievance_id, actor_type, actor_role, actor_name,
           action, explanation, evidence_json, policy_rationale, created_at
         ) VALUES (?, ?, 'HUMAN', ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        `EVT-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
        grievanceId,
        session.role,
        session.actorName,
        nextStatus === "COMPLETED" ? "LINKED_TASK_COMPLETED" : "LINKED_TASK_UPDATED",
        `${String(taskRow.task_code)} (${taskDeptId}) -> ${nextStatus}${nextNote ? `: ${nextNote}` : ""}`,
        JSON.stringify([`Task ID: ${taskId}`, `Unlocked count: ${unlockedTasks.length}`]),
        "Department task execution tracked under parent grievance.",
        now
      );

    return { ok: true as const, taskId, status: nextStatus, unlockedTasks };
  });

  if (result.ok) {
    invalidateAllOperationalCaches();
  }
  return result;
}

export async function transferGrievanceTask(
  session: SessionContext,
  taskId: string,
  input: {
    toDepartmentId: string;
    reason: string;
  }
) {
  if (!isStaffRole(session.role) || session.role === "DEPT_STAFF") {
    return { ok: false as const, error: "Forbidden: officer or Admin role required.", httpStatus: 403 as const };
  }
  const toDeptId = input.toDepartmentId?.trim();
  const reason = input.reason?.trim();
  if (!toDeptId || !reason) {
    return { ok: false as const, error: "toDepartmentId and reason are required.", httpStatus: 400 as const };
  }

  const db = await getDb();
  const taskRow = await db
    .prepare("SELECT * FROM grievance_tasks WHERE task_id = ?")
    .get<Record<string, unknown>>(taskId);
  if (!taskRow) {
    return { ok: false as const, error: "Linked task not found.", httpStatus: 404 as const };
  }

  const fromDeptId = String(taskRow.department_id);
  if (!canDepartmentMutateTask(session, fromDeptId)) {
    return {
      ok: false as const,
      error: `Forbidden: only ${fromDeptId} officer or Admin can transfer this task.`,
      httpStatus: 403 as const,
    };
  }
  if (fromDeptId === toDeptId) {
    return { ok: false as const, error: "Target department must differ from current owning department.", httpStatus: 400 as const };
  }
  if (Boolean(taskRow.loop_frozen) || String(taskRow.status) === "FROZEN_LOOP") {
    return {
      ok: false as const,
      error: "Transfers are locked because this task already triggered a hand-off loop alert.",
      httpStatus: 409 as const,
    };
  }
  if (String(taskRow.status) === "COMPLETED") {
    return { ok: false as const, error: "Completed tasks cannot be transferred.", httpStatus: 409 as const };
  }

  const targetDept = await db
    .prepare("SELECT department_id, department_name FROM departments WHERE department_id = ?")
    .get<{ department_id: string; department_name: string }>(toDeptId);
  if (!targetDept) {
    return { ok: false as const, error: "Target department not found.", httpStatus: 404 as const };
  }

  const grievanceId = String(taskRow.grievance_id);
  const grv = await db
    .prepare("SELECT category_id FROM grievances WHERE grievance_id = ?")
    .get<{ category_id: string }>(grievanceId);

  const result = await db.transaction(async (tx) => {
    const now = new Date().toISOString();
    const currentStatus = String(taskRow.status);
    const currentNote = String(taskRow.progress_note ?? "");
    const currentEvidence = Number(taskRow.evidence_count ?? 0);
    const currentFp = computeTaskStateFingerprint(currentStatus, currentNote, currentEvidence);

    const history = await tx
      .prepare(
        `SELECT transfer_id, from_department_id, to_department_id, state_fingerprint, progress_detected, blocked_as_loop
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
      }>(taskId);

    const lastTransfer = history[history.length - 1];
    const progressMade =
      lastTransfer !== undefined ? currentFp !== lastTransfer.state_fingerprint : currentStatus === "IN_PROGRESS" || currentEvidence > 0 || currentNote.trim().length > 0;

    // Gather uninterrupted no-progress chain of departments from history
    const noProgressChain: string[] = [];
    if (!progressMade && history.length > 0) {
      const chainDepts: string[] = [];
      for (let i = history.length - 1; i >= 0; i -= 1) {
        const h = history[i];
        if (h.blocked_as_loop || h.progress_detected) break;
        if (h.state_fingerprint !== currentFp) break;
        chainDepts.unshift(h.to_department_id);
        if (i === 0 || history[i - 1].progress_detected || history[i - 1].state_fingerprint !== currentFp) {
          chainDepts.unshift(h.from_department_id);
        }
      }
      noProgressChain.push(...chainDepts);
    }

    const isLoop = !progressMade && noProgressChain.includes(toDeptId);
    const transferId = `TRF-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;

    if (isLoop) {
      const cycleNodes = [...noProgressChain, toDeptId];
      const cyclePath = cycleNodes.join(" → ");
      const involvedDepts = Array.from(new Set(cycleNodes));
      const senior = await resolveSeniorAuthority(tx, grv?.category_id);
      const alertId = `HAL-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;

      await tx
        .prepare(
          `INSERT INTO task_transfer_history (
             transfer_id, grievance_id, task_id, from_department_id, to_department_id,
             from_user_id, to_user_id, reason, state_fingerprint, progress_detected, blocked_as_loop, created_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 1, ?)`
        )
        .run(
          transferId,
          grievanceId,
          taskId,
          fromDeptId,
          toDeptId,
          session.userId ?? session.role,
          senior.userId,
          `[STOPPED LOOP] ${reason}`,
          currentFp,
          now
        );

      await tx
        .prepare(
          `UPDATE grievance_tasks
           SET status = 'FROZEN_LOOP',
               loop_frozen = 1,
               senior_owner_user_id = ?,
               senior_owner_name = ?,
               updated_at = ?
           WHERE task_id = ?`
        )
        .run(senior.userId, senior.fullName, now, taskId);

      await tx
        .prepare(
          `INSERT INTO task_handoff_alerts (
             alert_id, grievance_id, task_id, cycle_path, involved_departments_json,
             assigned_senior_user_id, assigned_senior_name, reason, status, created_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'OPEN', ?)`
        )
        .run(
          alertId,
          grievanceId,
          taskId,
          cyclePath,
          JSON.stringify(involvedDepts),
          senior.userId,
          senior.fullName,
          `Repeated unchanged hand-off loop detected (${cyclePath}) with zero task progress or evidence.`,
          now
        );

      await tx
        .prepare(
          `INSERT INTO audit_events (
             event_id, grievance_id, actor_type, actor_role, actor_name,
             action, explanation, evidence_json, policy_rationale, created_at
           ) VALUES (?, ?, 'SYSTEM', 'WORKFLOW_ENGINE', 'Loop Guard Engine', 'TASK_HANDOFF_LOOP_STOPPED', ?, ?, ?, ?)`
        )
        .run(
          `EVT-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
          grievanceId,
          `Stopped repeated unchanged transfer (${cyclePath}) on ${String(taskRow.task_code)}. Senior responsibility assigned to ${senior.fullName} (${senior.userId}).`,
          JSON.stringify([`Alert ID: ${alertId}`, `Cycle: ${cyclePath}`, `Fingerprint: ${currentFp}`]),
          "E3 loop protection: repeated unchanged department hand-offs frozen and escalated to senior officer.",
          now
        );

      return {
        ok: false as const,
        loopDetected: true as const,
        httpStatus: 409 as const,
        alertId,
        cyclePath,
        seniorOwner: senior,
        error: `Hand-off loop detected (${cyclePath}) without progress. Transfers stopped and senior responsibility assigned to ${senior.fullName}.`,
      };
    }

    const nextOwner = await resolveDefaultDepartmentOwner(tx, toDeptId);

    await tx
      .prepare(
        `INSERT INTO task_transfer_history (
           transfer_id, grievance_id, task_id, from_department_id, to_department_id,
           from_user_id, to_user_id, reason, state_fingerprint, progress_detected, blocked_as_loop, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
      )
      .run(
        transferId,
        grievanceId,
        taskId,
        fromDeptId,
        toDeptId,
        session.userId ?? session.role,
        nextOwner.userId,
        reason,
        currentFp,
        progressMade ? 1 : 0,
        now
      );

    await tx
      .prepare(
        `UPDATE grievance_tasks
         SET department_id = ?, assigned_owner_user_id = ?, assigned_owner_name = ?, updated_at = ?
         WHERE task_id = ?`
      )
      .run(toDeptId, nextOwner.userId, nextOwner.fullName, now, taskId);

    await tx
      .prepare(
        `INSERT INTO audit_events (
           event_id, grievance_id, actor_type, actor_role, actor_name,
           action, explanation, evidence_json, policy_rationale, created_at
         ) VALUES (?, ?, 'HUMAN', ?, ?, 'LINKED_TASK_TRANSFERRED', ?, ?, ?, ?)`
      )
      .run(
        `EVT-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
        grievanceId,
        session.role,
        session.actorName,
        `Transferred ${String(taskRow.task_code)} from ${fromDeptId} to ${toDeptId} (${targetDept.department_name}). Reason: ${reason}`,
        JSON.stringify([`Transfer ID: ${transferId}`, `Fingerprint: ${currentFp}`]),
        "Cross-department task hand-off logged in transfer history.",
        now
      );

    return {
      ok: true as const,
      transferId,
      fromDepartmentId: fromDeptId,
      toDepartmentId: toDeptId,
      assignedOwner: nextOwner,
    };
  });

  invalidateAllOperationalCaches();
  return result;
}

export async function resolveTaskHandoffLoop(
  session: SessionContext,
  taskId: string,
  input: {
    targetDepartmentId: string;
    resolutionNote: string;
  }
) {
  const db = await getDb();
  const taskRow = await db
    .prepare("SELECT * FROM grievance_tasks WHERE task_id = ?")
    .get<Record<string, unknown>>(taskId);
  if (!taskRow) {
    return { ok: false as const, error: "Linked task not found.", httpStatus: 404 as const };
  }

  const seniorId = taskRow.senior_owner_user_id ? String(taskRow.senior_owner_user_id) : null;
  if (!isSeniorAuthoritySession(session, seniorId)) {
    return {
      ok: false as const,
      error: "Forbidden: only a Senior Officer (D020 Coordination / Category Officer / Admin) can resolve a hand-off loop.",
      httpStatus: 403 as const,
    };
  }
  if (!input.targetDepartmentId?.trim() || !input.resolutionNote?.trim()) {
    return { ok: false as const, error: "targetDepartmentId and resolutionNote are required.", httpStatus: 400 as const };
  }

  const dept = await db
    .prepare("SELECT department_id, department_name FROM departments WHERE department_id = ?")
    .get<{ department_id: string; department_name: string }>(input.targetDepartmentId.trim());
  if (!dept) {
    return { ok: false as const, error: "Target department not found.", httpStatus: 404 as const };
  }

  const grievanceId = String(taskRow.grievance_id);
  const now = new Date().toISOString();

  await db.transaction(async (tx) => {
    const blocking = await tx
      .prepare(
        `SELECT 1 FROM task_dependencies td
         JOIN grievance_tasks up ON up.task_id = td.depends_on_task_id
         WHERE td.task_id = ? AND up.status != 'COMPLETED'
         LIMIT 1`
      )
      .get(taskId);
    const restoredStatus: GrievanceTaskStatus = blocking ? "BLOCKED" : "READY";
    const owner = await resolveDefaultDepartmentOwner(tx, dept.department_id);
    const nextNote = `[Senior Directive by ${session.actorName}] ${input.resolutionNote.trim()}`;
    const nextFp = computeTaskStateFingerprint(
      restoredStatus,
      nextNote,
      Number(taskRow.evidence_count ?? 0)
    );

    await tx
      .prepare(
        `UPDATE grievance_tasks
         SET department_id = ?, assigned_owner_user_id = ?, assigned_owner_name = ?,
             status = ?, loop_frozen = 0, progress_note = ?, state_fingerprint = ?, updated_at = ?
         WHERE task_id = ?`
      )
      .run(
        dept.department_id,
        owner.userId,
        owner.fullName,
        restoredStatus,
        nextNote,
        nextFp,
        now,
        taskId
      );

    await tx
      .prepare(
        `UPDATE task_handoff_alerts
         SET status = 'RESOLVED', resolved_at = ?
         WHERE task_id = ? AND status = 'OPEN'`
      )
      .run(now, taskId);

    await tx
      .prepare(
        `INSERT INTO audit_events (
           event_id, grievance_id, actor_type, actor_role, actor_name,
           action, explanation, evidence_json, policy_rationale, created_at
         ) VALUES (?, ?, 'HUMAN', ?, ?, 'TASK_LOOP_RESOLVED_BY_SENIOR', ?, ?, ?, ?)`
      )
      .run(
        `EVT-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
        grievanceId,
        session.role,
        session.actorName,
        `Senior officer resolved hand-off loop on ${String(taskRow.task_code)} and bound responsibility to ${dept.department_id} (${dept.department_name}): ${input.resolutionNote.trim()}`,
        JSON.stringify([`Task ID: ${taskId}`, `Assigned Dept: ${dept.department_id}`]),
        "Senior intervention assigned binding departmental ownership.",
        now
      );
  });

  invalidateAllOperationalCaches();
  return { ok: true as const };
}

export async function seedE3DemoScenario(
  session: SessionContext,
  grievanceId: string,
  scenario: "BURST_PIPE" | "LOOP_TEST"
) {
  if (!isStaffRole(session.role) || session.role === "DEPT_STAFF") {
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
      await tx.prepare("DELETE FROM grievance_tasks WHERE grievance_id = ?").run(grievanceId);
    });

    const taskA = await createLinkedGrievanceTask(session, grievanceId, {
      taskCode: "TASK-A",
      departmentId: "D002",
      title: "Repair burst water pipeline",
      description: "Stop pressurized leak and replace damaged main pipeline segment.",
      isRequired: true,
    });
    if (!taskA.ok) return taskA;

    const taskB = await createLinkedGrievanceTask(session, grievanceId, {
      taskCode: "TASK-B",
      departmentId: "D005",
      title: "Inspect damaged streetlight",
      description: "Check electrical pole earthing & streetlight fixture safety (parallel with pipeline repair).",
      isRequired: true,
    });
    if (!taskB.ok) return taskB;

    const taskC = await createLinkedGrievanceTask(session, grievanceId, {
      taskCode: "TASK-C",
      departmentId: "D001",
      title: "Repair damaged road",
      description: "Restore road surface & sub-base once water pipeline repair (Task A) is completed.",
      isRequired: true,
      dependsOnTaskIds: [taskA.taskId],
    });
    if (!taskC.ok) return taskC;

    invalidateAllOperationalCaches();
    return { ok: true as const, scenario, tasks: [taskA, taskB, taskC] };
  }

  // LOOP_TEST: Create or reuse a task under D002 -> transfer to D001 -> attempt transfer back to D002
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
