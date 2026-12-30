import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { getEffectiveCatScope, getEffectiveDeptScope } from "./auth";
import { getDb, UPLOADS_DIR } from "./db";
import { enqueueCitizenStatusNotification } from "./notification-service";
import { getCachedAsync, invalidateAllOperationalCaches } from "./server-cache";
import { buildCategoryOfficerOwnershipClause } from "./category-assignment";
import { GRIEVANCE_UPLOADS_BUCKET, uploadStorageObject } from "./supabase";
import { syncLinkedGrievanceTaskFromStaffTask } from "./task-dependency-service";
import {
  recordGoogleCalendarAudit,
  removeTaskFromGoogleCalendar,
  syncTaskToGoogleCalendar,
  type GoogleSyncResult,
} from "./google-calendar/google-calendar-service";
import type {
  GoogleCalendarSyncStatus,
  PriorityLevel,
  SessionContext,
  StaffTaskEvidenceRecord,
  StaffTaskRecord,
  StaffTaskStatus,
} from "./types";

const MAX_EVIDENCE_BYTES = 5 * 1024 * 1024; // 5 MB
const ALLOWED_EVIDENCE_MIME = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
]);

function mapTaskRow(r: Record<string, unknown>): StaffTaskRecord {
  return {
    task_id: String(r.task_id),
    grievance_id: String(r.grievance_id),
    department_id: String(r.department_id),
    department_name: r.department_name ? String(r.department_name) : undefined,
    assigned_staff_id: String(r.assigned_staff_id),
    assigned_user_id: r.assigned_user_id ? String(r.assigned_user_id) : null,
    assigned_staff_name: r.assigned_staff_name ? String(r.assigned_staff_name) : undefined,
    assigned_by_user_id: String(r.assigned_by_user_id),
    assigned_by_name: r.assigned_by_name ? String(r.assigned_by_name) : undefined,
    title: String(r.title),
    instructions: String(r.instructions ?? ""),
    priority: (String(r.priority || "MEDIUM") as PriorityLevel),
    location_text: String(r.location_text ?? ""),
    taluka: String(r.taluka ?? ""),
    locality: String(r.locality ?? ""),
    task_date: r.task_date ? String(r.task_date) : null,
    due_date: r.due_date ? String(r.due_date) : null,
    due_time: r.due_time ? String(r.due_time) : null,
    submission_date: r.submission_date ? String(r.submission_date) : null,
    completed_at: r.completed_at ? String(r.completed_at) : null,
    status: String(r.status) as StaffTaskStatus,
    progress_note: r.progress_note ? String(r.progress_note) : null,
    incomplete_reason: r.incomplete_reason ? String(r.incomplete_reason) : null,
    is_incomplete_report: Boolean(r.is_incomplete_report),
    reviewer_user_id: r.reviewer_user_id ? String(r.reviewer_user_id) : null,
    reviewer_comment: r.reviewer_comment ? String(r.reviewer_comment) : null,
    reviewed_at: r.reviewed_at ? String(r.reviewed_at) : null,
    google_event_id: r.google_event_id ? String(r.google_event_id) : null,
    google_calendar_id: r.google_calendar_id ? String(r.google_calendar_id) : null,
    google_event_link: r.google_event_link ? String(r.google_event_link) : null,
    google_sync_status: (r.google_sync_status
      ? String(r.google_sync_status)
      : "NOT_CONNECTED") as GoogleCalendarSyncStatus,
    google_sync_error: r.google_sync_error ? String(r.google_sync_error) : null,
    google_last_synced_at: r.google_last_synced_at ? String(r.google_last_synced_at) : null,
    created_at: String(r.created_at),
    updated_at: String(r.updated_at),
  };
}

function mapEvidenceRow(r: Record<string, unknown>): StaffTaskEvidenceRecord {
  return {
    evidence_id: String(r.evidence_id),
    task_id: String(r.task_id),
    grievance_id: String(r.grievance_id),
    submitted_by_user_id: String(r.submitted_by_user_id),
    completion_status:
      String(r.completion_status) === "INCOMPLETE" ? "INCOMPLETE" : "COMPLETED",
    work_performed: String(r.work_performed ?? ""),
    completion_notes: String(r.completion_notes ?? ""),
    incomplete_reason: r.incomplete_reason ? String(r.incomplete_reason) : null,
    work_completed_date: r.work_completed_date ? String(r.work_completed_date) : null,
    file_name: r.file_name ? String(r.file_name) : null,
    mime_type: r.mime_type ? String(r.mime_type) : null,
    size_bytes: Number(r.size_bytes ?? 0),
    storage_path: r.storage_path ? String(r.storage_path) : null,
    review_status: (String(r.review_status || "PENDING") as StaffTaskEvidenceRecord["review_status"]),
    reviewer_comment: r.reviewer_comment ? String(r.reviewer_comment) : null,
    created_at: String(r.created_at),
  };
}

export async function listAssignableDepartmentStaff(
  session: SessionContext,
  departmentId: string,
  dueDate?: string
) {
  if (session.role !== "DEPT_OFFICER" && session.role !== "ADMIN") {
    return { ok: false as const, error: "Forbidden: Departmental Officer or Admin required.", httpStatus: 403 as const };
  }
  const deptScope = getEffectiveDeptScope(session);
  if (session.role === "DEPT_OFFICER" && deptScope.length > 0 && !deptScope.includes(departmentId)) {
    return { ok: false as const, error: "Forbidden: outside your authorized department.", httpStatus: 403 as const };
  }

  const checkDate = dueDate?.trim() || new Date().toISOString().slice(0, 10);
  return getCachedAsync(`dept:assignable:${departmentId}:${checkDate}`, 30_000, async () => {
    const db = await getDb();
    const [userStaff, leaveRows, taskLoadRows, gcalRows] = await Promise.all([
      db
        .prepare(
          `SELECT u.user_id AS staff_id, u.user_id AS user_id, u.full_name,
                  COALESCE(u.designation, 'Field Staff') AS designation,
                  sa.department_id, COALESCE(u.assigned_region, 'All Talukas') AS assigned_taluka,
                  'Active' AS status
           FROM users u
           JOIN staff_assignments sa ON sa.user_id = u.user_id
           WHERE sa.department_id = ? AND u.role = 'DEPT_STAFF' AND u.is_active = 1
           ORDER BY u.full_name ASC`
        )
        .all(departmentId) as Promise<Array<Record<string, unknown>>>,
      db
        .prepare(
          `SELECT officer_user_id, start_date, end_date
           FROM officer_leave_requests
           WHERE status = 'Approved' AND start_date <= ? AND end_date >= ?`
        )
        .all(checkDate, checkDate) as Promise<Array<{ officer_user_id: string; start_date: string; end_date: string }>>,
      db
        .prepare(
          `SELECT assigned_user_id, COUNT(*) AS active_tasks
           FROM staff_tasks
           WHERE department_id = ? AND status NOT IN ('Completed', 'Cancelled')
           GROUP BY assigned_user_id`
        )
        .all(departmentId) as Promise<Array<{ assigned_user_id: string; active_tasks: number }>>,
      db
        .prepare(
          `SELECT user_id, google_account_email, connection_status
           FROM google_calendar_connections`
        )
        .all() as Promise<Array<{ user_id: string; google_account_email: string; connection_status: string }>>,
    ]);
    const leaveMap = new Map(leaveRows.map((l) => [l.officer_user_id, `${l.start_date} to ${l.end_date}`]));
    const loadMap = new Map(taskLoadRows.map((r) => [r.assigned_user_id, Number(r.active_tasks ?? 0)]));
    const gcalMap = new Map(gcalRows.map((g) => [g.user_id, g]));

    const staff = userStaff
      .map((s) => {
        const uid = String(s.user_id);
        const gcal = gcalMap.get(uid);
        return {
          staff_id: String(s.staff_id),
          user_id: uid,
          full_name: String(s.full_name),
          designation: String(s.designation),
          department_id: String(s.department_id),
          assigned_taluka: String(s.assigned_taluka),
          activeTasks: loadMap.get(uid) ?? 0,
          onApprovedLeave: leaveMap.get(uid) ?? null,
          googleCalendarConnected: gcal?.connection_status === "CONNECTED",
          googleCalendarStatus: gcal?.connection_status ?? "NOT_CONNECTED",
          googleAccountEmail: gcal?.connection_status === "CONNECTED" ? gcal.google_account_email : null,
        };
      })
      .sort((a, b) => (a.onApprovedLeave ? 1 : 0) - (b.onApprovedLeave ? 1 : 0) || a.activeTasks - b.activeTasks);

    return { ok: true as const, staff };
  });
}

export async function assignTaskToDepartmentStaff(
  session: SessionContext,
  input: {
    grievanceId: string;
    assignedStaffUserId: string;
    title?: string;
    instructions?: string;
    priority?: PriorityLevel;
    taskDate?: string;
    dueDate?: string;
    dueTime?: string;
    requestOrigin?: string;
  }
) {
  if (session.role !== "DEPT_OFFICER" && session.role !== "ADMIN") {
    return { ok: false as const, error: "Forbidden: Departmental Officer or Admin role required.", httpStatus: 403 as const };
  }
  if (!session.userId) {
    return { ok: false as const, error: "Unauthorized.", httpStatus: 401 as const };
  }

  const db = await getDb();
  const grievance = (await db
    .prepare("SELECT * FROM grievances WHERE grievance_id = ?")
    .get(input.grievanceId)) as Record<string, unknown> | undefined;
  if (!grievance) {
    return { ok: false as const, error: "Complaint not found.", httpStatus: 404 as const };
  }
  if (String(grievance.status) === "Closed") {
    return {
      ok: false as const,
      error: "Cannot assign a task to a Closed complaint.",
      httpStatus: 400 as const,
    };
  }

  const deptId = String(grievance.department_id);
  const deptScope = getEffectiveDeptScope(session);
  if (session.role === "DEPT_OFFICER" && deptScope.length > 0 && !deptScope.includes(deptId)) {
    return { ok: false as const, error: "Forbidden: complaint is outside your department.", httpStatus: 403 as const };
  }

  const staffUser = (await db
    .prepare(
      `SELECT u.user_id, u.full_name, u.is_active, u.role
       FROM users u
       JOIN staff_assignments sa ON sa.user_id = u.user_id
       WHERE u.user_id = ? AND sa.department_id = ? AND u.role = 'DEPT_STAFF'
       LIMIT 1`
    )
    .get(input.assignedStaffUserId, deptId)) as
    | { user_id: string; full_name: string; is_active: number; role: string }
    | undefined;

  if (!staffUser) {
    return {
      ok: false as const,
      error: "Selected staff member does not belong to this department.",
      httpStatus: 400 as const,
    };
  }
  if (!staffUser.is_active) {
    return {
      ok: false as const,
      error: "Cannot assign task to an inactive staff member.",
      httpStatus: 400 as const,
    };
  }

  if (input.dueDate) {
    const today = new Date().toISOString().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.dueDate) || input.dueDate < today) {
      return {
        ok: false as const,
        error: "Invalid due date. Due date must be today or a future date (YYYY-MM-DD).",
        httpStatus: 400 as const,
      };
    }
  }

  // Prevent duplicate task creation from rapid double-clicks
  const recentDup = (await db
    .prepare(
      `SELECT task_id FROM staff_tasks
       WHERE grievance_id = ? AND assigned_user_id = ? AND status NOT IN ('Completed', 'Cancelled')
       LIMIT 1`
    )
    .get(input.grievanceId, staffUser.user_id)) as { task_id: string } | undefined;
  if (recentDup) {
    return {
      ok: false as const,
      error: `An active task (${recentDup.task_id}) is already assigned to ${staffUser.full_name} for this complaint.`,
      httpStatus: 409 as const,
    };
  }

  const now = new Date().toISOString();
  const taskId = `TSK-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
  const title =
    input.title?.trim() ||
    `${String(grievance.subcategory || "Field Inspection")} — ${String(grievance.broad_location_locality || grievance.broad_location_taluka || "Nanded")}`;
  const taluka = String(grievance.broad_location_taluka || "Nanded");
  const locality = String(grievance.broad_location_locality || "");
  const locationText = [locality, taluka].filter(Boolean).join(", ");
  const priority = (input.priority || String(grievance.priority || "MEDIUM")) as PriorityLevel;
  const taskDate = input.taskDate?.trim() || now.slice(0, 10);
  const dueDate = input.dueDate?.trim() || null;
  const dueTime = input.dueTime?.trim() || null;

  await db
    .prepare(
      `INSERT INTO staff_tasks (
        task_id, grievance_id, department_id, assigned_staff_id, assigned_user_id,
        assigned_by_user_id, title, instructions, priority, location_text, taluka, locality,
        task_date, due_date, due_time, status, google_sync_status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Assigned', 'PENDING', ?, ?)`
    )
    .run(
      taskId,
      input.grievanceId,
      deptId,
      staffUser.user_id,
      staffUser.user_id,
      session.userId,
      title.slice(0, 200),
      (input.instructions?.trim() || String(grievance.complaint_text || "")).slice(0, 1500),
      priority,
      locationText,
      taluka,
      locality,
      taskDate,
      dueDate,
      dueTime,
      now,
      now
    );

  // Sync complaint assignment & audit history
  await db
    .prepare(
      `UPDATE grievances
       SET assigned_team = ?,
           status = CASE WHEN status IN ('Submitted', 'Under Operator Review', 'Forwarded to Officer') THEN 'In Progress' ELSE status END,
           updated_at = ?
       WHERE grievance_id = ?`
    )
    .run(staffUser.full_name, now, input.grievanceId);

  await db
    .prepare(
      `INSERT INTO audit_events (
        event_id, grievance_id, actor_type, actor_role, actor_name,
        action, explanation, created_at
      ) VALUES (?, ?, 'STAFF', ?, ?, 'ASSIGN_FIELD_TASK', ?, ?)`
    )
    .run(
      `AUD-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
      input.grievanceId,
      session.role,
      session.actorName,
      `Assigned field task ${taskId} to ${staffUser.full_name}`,
      now
    );

  await db
    .prepare(
      `INSERT INTO mock_notifications (
        notification_id, grievance_id, channel, recipient_demo, message, idempotency_key, created_at
      ) VALUES (?, ?, 'STAFF_PORTAL', ?, ?, ?, ?)`
    )
    .run(
      `NTF-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
      input.grievanceId,
      staffUser.user_id,
      `New task ${taskId} assigned: ${title} (${locationText})`,
      `staff-task-assign:${taskId}`,
      now
    );

  await recordGoogleCalendarAudit(db, {
    taskId,
    grievanceId: input.grievanceId,
    userId: staffUser.user_id,
    actorUserId: session.userId,
    eventType: "TASK_ASSIGNED",
    status: "SUCCESS",
    details: `Assigned task ${taskId} to ${staffUser.full_name}`,
  });

  let calendarSync: GoogleSyncResult = { ok: false, syncStatus: "NOT_CONNECTED" };
  try {
    calendarSync = await syncTaskToGoogleCalendar(taskId, session.userId, {
      requestOrigin: input.requestOrigin,
      dbClient: db,
    });
  } catch (err) {
    calendarSync = {
      ok: false,
      syncStatus: "FAILED",
      error: err instanceof Error ? err.message : "Google Calendar sync failed.",
    };
  }

  invalidateAllOperationalCaches();
  void enqueueCitizenStatusNotification({
    grievanceId: input.grievanceId,
    eventType: "FIELD_TASK_ASSIGNED",
    currentStatus: "In Progress",
    category: title,
    departmentName: session.departmentIds?.[0] ?? undefined,
    assignedAuthority: staffUser.full_name,
    summaryMessage: `Field inspection/task (${taskId}) has been assigned to ${staffUser.full_name} for ${locationText}.`,
    nextExpectedStep: "Field team will visit the site and submit inspection evidence.",
    idempotencyBucket: `field-task-assign:${taskId}`,
  });
  return { ok: true as const, taskId, status: "Assigned" as const, calendarSync };
}

export async function listStaffTasks(
  session: SessionContext,
  filters?: {
    status?: string;
    priority?: string;
    grievanceId?: string;
    search?: string;
    dateFrom?: string;
    dateTo?: string;
    includeEvidence?: boolean;
    page?: number;
    pageSize?: number;
  }
) {
  if (session.role === "CITIZEN" || !session.userId) {
    return { ok: false as const, error: "Forbidden.", httpStatus: 403 as const };
  }
  const deptScopeList = session.role === "DEPT_OFFICER" ? getEffectiveDeptScope(session) : [];
  const catScopeList = session.role === "CATEGORY_OFFICER" ? getEffectiveCatScope(session) : [];
  const cacheKey = `staff_tasks:${session.role}:${session.userId}:${deptScopeList.join(",")}:${catScopeList.join(",")}:${JSON.stringify(filters ?? {})}`;

  return getCachedAsync(cacheKey, 25_000, async () => {
    const db = await getDb();
    const conds: string[] = [];
    const params: (string | number)[] = [];

    if (session.role === "DEPT_STAFF") {
      conds.push("t.assigned_user_id = ?");
      params.push(session.userId!);
    } else if (session.role === "DEPT_OFFICER" && deptScopeList.length > 0) {
      conds.push(`t.department_id IN (${deptScopeList.map(() => "?").join(",")})`);
      params.push(...deptScopeList);
    } else if (session.role === "CATEGORY_OFFICER" && catScopeList.length > 0) {
      conds.push(`g.category_id IN (${catScopeList.map(() => "?").join(",")})`);
      params.push(...catScopeList);
      const owner = buildCategoryOfficerOwnershipClause(session.userId, "g");
      conds.push(owner.clause);
      params.push(...owner.params);
    }

    const scopeWhere = conds.length > 0 ? `WHERE ${conds.join(" AND ")}` : "";
    const scopeParams = [...params];
    const todayIso = new Date().toISOString().slice(0, 10);

    if (filters?.status && filters.status !== "ALL") {
      if (filters.status === "ACTIVE") {
        conds.push("t.status NOT IN ('Completed', 'Cancelled')");
      } else if (filters.status === "OVERDUE") {
        conds.push("t.status NOT IN ('Completed', 'Cancelled') AND t.due_date IS NOT NULL AND t.due_date < ?");
        params.push(todayIso);
      } else if (filters.status === "AWAITING_VERIFICATION") {
        conds.push("t.status IN ('Evidence Submitted', 'Under Review')");
      } else {
        conds.push("t.status = ?");
        params.push(filters.status);
      }
    }
    if (filters?.priority && filters.priority !== "ALL") {
      conds.push("t.priority = ?");
      params.push(filters.priority);
    }
    if (filters?.grievanceId) {
      conds.push("t.grievance_id = ?");
      params.push(filters.grievanceId);
    }
    if (filters?.dateFrom) {
      conds.push("t.created_at >= ?");
      params.push(filters.dateFrom);
    }
    if (filters?.dateTo) {
      conds.push("t.created_at <= ?");
      params.push(`${filters.dateTo}T23:59:59Z`);
    }
    if (filters?.search?.trim()) {
      const term = `%${filters.search.trim()}%`;
      conds.push("(t.task_id LIKE ? OR t.grievance_id LIKE ? OR t.title LIKE ? OR t.location_text LIKE ?)");
      params.push(term, term, term, term);
    }

    const where = conds.length > 0 ? `WHERE ${conds.join(" AND ")}` : "";
    const page = Math.max(1, filters?.page ?? 1);
    const pageSize = Math.min(100, Math.max(1, filters?.pageSize ?? 25));
    const offset = (page - 1) * pageSize;

    const [kpiRow, rows] = await Promise.all([
      db
        .prepare(
          `SELECT
             COUNT(*) AS total,
             SUM(CASE WHEN t.status = 'Assigned' THEN 1 ELSE 0 END) AS pending,
             SUM(CASE WHEN t.status = 'In Progress' THEN 1 ELSE 0 END) AS in_progress,
             SUM(CASE WHEN t.status IN ('Evidence Submitted', 'Under Review') THEN 1 ELSE 0 END) AS awaiting_verification,
             SUM(CASE WHEN t.status = 'Completed' THEN 1 ELSE 0 END) AS completed,
             SUM(CASE WHEN t.status = 'Returned for Correction' THEN 1 ELSE 0 END) AS returned,
             SUM(CASE WHEN t.status NOT IN ('Completed', 'Cancelled') AND t.due_date IS NOT NULL AND t.due_date < ? THEN 1 ELSE 0 END) AS overdue
           FROM staff_tasks t
           LEFT JOIN grievances g ON g.grievance_id = t.grievance_id
           ${scopeWhere}`
        )
        .get(todayIso, ...scopeParams) as Promise<Record<string, number | null> | undefined>,
      db
        .prepare(
          `SELECT t.*, d.department_name, u_stf.full_name AS assigned_staff_name, u_by.full_name AS assigned_by_name,
                  COUNT(*) OVER()::int AS __total_count
           FROM staff_tasks t
           LEFT JOIN grievances g ON g.grievance_id = t.grievance_id
           LEFT JOIN departments d ON d.department_id = t.department_id
           LEFT JOIN users u_stf ON u_stf.user_id = t.assigned_user_id
           LEFT JOIN users u_by ON u_by.user_id = t.assigned_by_user_id
           ${where}
           ORDER BY CASE t.priority WHEN 'CRITICAL' THEN 1 WHEN 'HIGH' THEN 2 WHEN 'MEDIUM' THEN 3 ELSE 4 END, t.created_at DESC
           LIMIT ? OFFSET ?`
        )
        .all(...params, pageSize, offset) as Promise<Record<string, unknown>[]>,
    ]);

    let totalCount = rows.length > 0 ? Number(rows[0].__total_count ?? rows.length) : 0;
    if (rows.length === 0 && page > 1) {
      const countRow = (await db
        .prepare(
          `SELECT COUNT(*) AS total
           FROM staff_tasks t
           LEFT JOIN grievances g ON g.grievance_id = t.grievance_id
           ${where}`
        )
        .get(...params)) as { total: number } | undefined;
      totalCount = Number(countRow?.total ?? 0);
    }

    const taskIds = rows.map((r) => String(r.task_id));
    const evidenceByTask = new Map<string, StaffTaskEvidenceRecord[]>();
    if (taskIds.length > 0 && (filters?.grievanceId || filters?.includeEvidence)) {
      const evRows = (await db
        .prepare(
          `SELECT * FROM staff_task_evidence
           WHERE task_id IN (${taskIds.map(() => "?").join(",")})
           ORDER BY created_at DESC`
        )
        .all(...taskIds)) as Record<string, unknown>[];
      for (const ev of evRows) {
        const mapped = mapEvidenceRow(ev);
        const list = evidenceByTask.get(mapped.task_id) ?? [];
        list.push(mapped);
        evidenceByTask.set(mapped.task_id, list);
      }
    }

    return {
      ok: true as const,
      tasks: rows.map((r) => {
        const mapped = mapTaskRow(r);
        return {
          ...mapped,
          evidence: evidenceByTask.get(mapped.task_id) ?? [],
        };
      }),
      total: totalCount,
      page,
      pageSize,
      kpi: {
        total: Number(kpiRow?.total ?? 0),
        pending: Number(kpiRow?.pending ?? 0),
        inProgress: Number(kpiRow?.in_progress ?? 0),
        awaitingVerification: Number(kpiRow?.awaiting_verification ?? 0),
        completed: Number(kpiRow?.completed ?? 0),
        returned: Number(kpiRow?.returned ?? 0),
        overdue: Number(kpiRow?.overdue ?? 0),
      },
    };
  });
}

export async function getStaffTaskDetail(session: SessionContext, taskId: string) {
  if (session.role === "CITIZEN" || !session.userId) {
    return { ok: false as const, error: "Forbidden.", httpStatus: 403 as const };
  }
  const db = await getDb();
  const row = (await db
    .prepare(
      `SELECT t.*, d.department_name, u_stf.full_name AS assigned_staff_name, u_by.full_name AS assigned_by_name
       FROM staff_tasks t
       LEFT JOIN departments d ON d.department_id = t.department_id
       LEFT JOIN users u_stf ON u_stf.user_id = t.assigned_user_id
       LEFT JOIN users u_by ON u_by.user_id = t.assigned_by_user_id
       WHERE t.task_id = ?`
    )
    .get(taskId)) as Record<string, unknown> | undefined;
  if (!row) {
    return { ok: false as const, error: "Task not found.", httpStatus: 404 as const };
  }

  const task = mapTaskRow(row);
  if (session.role === "DEPT_STAFF" && task.assigned_user_id !== session.userId) {
    return { ok: false as const, error: "Forbidden: you can only view your own assigned tasks.", httpStatus: 403 as const };
  }
  const depts = getEffectiveDeptScope(session);
  if (session.role === "DEPT_OFFICER" && depts.length > 0 && !depts.includes(task.department_id)) {
    return { ok: false as const, error: "Forbidden: task belongs to another department.", httpStatus: 403 as const };
  }

  const grievanceRow = (await db
    .prepare(
      `SELECT grievance_id, category, subcategory, complaint_text, broad_location_taluka,
              broad_location_locality, status, priority, submission_date, sla_days
       FROM grievances WHERE grievance_id = ?`
    )
    .get(task.grievance_id)) as Record<string, unknown> | undefined;

  const evidenceRows = (await db
    .prepare("SELECT * FROM staff_task_evidence WHERE task_id = ? ORDER BY created_at DESC")
    .all(taskId)) as Record<string, unknown>[];

  return {
    ok: true as const,
    task,
    complaint: grievanceRow ?? null,
    evidence: evidenceRows.map(mapEvidenceRow),
  };
}

export async function performStaffTaskAction(
  session: SessionContext,
  taskId: string,
  action:
    | "START_WORK"
    | "UPDATE_PROGRESS"
    | "REPORT_INCOMPLETE"
    | "APPROVE_COMPLETION"
    | "RETURN_FOR_CORRECTION"
    | "CANCEL_TASK"
    | "RESCHEDULE_TASK"
    | "REASSIGN_TASK",
  payload: {
    note?: string;
    reason?: string;
    taskDate?: string;
    dueDate?: string;
    dueTime?: string;
    priority?: PriorityLevel;
    title?: string;
    instructions?: string;
    assignedStaffUserId?: string;
    requestOrigin?: string;
  }
) {
  const detail = await getStaffTaskDetail(session, taskId);
  if (!detail.ok) return detail;
  const { task } = detail;
  const db = await getDb();
  const now = new Date().toISOString();

  const isStaffAction =
    action === "START_WORK" || action === "UPDATE_PROGRESS" || action === "REPORT_INCOMPLETE";
  const isOfficerAction =
    action === "APPROVE_COMPLETION" ||
    action === "RETURN_FOR_CORRECTION" ||
    action === "CANCEL_TASK" ||
    action === "RESCHEDULE_TASK" ||
    action === "REASSIGN_TASK";

  if (isStaffAction && session.role !== "DEPT_STAFF") {
    return { ok: false as const, error: "Only assigned Department Staff can perform this action.", httpStatus: 403 as const };
  }
  if (isOfficerAction && session.role !== "DEPT_OFFICER" && session.role !== "ADMIN") {
    return { ok: false as const, error: "Only Departmental Officers or Admin can review/modify tasks.", httpStatus: 403 as const };
  }
  if (task.status === "Completed" || task.status === "Cancelled") {
    return { ok: false as const, error: `Task is already ${task.status} and cannot be modified.`, httpStatus: 400 as const };
  }

  let nextStatus: StaffTaskStatus = task.status;
  let progressNote = task.progress_note;
  let incompleteReason = task.incomplete_reason;
  let isIncomplete = task.is_incomplete_report ? 1 : 0;
  let reviewerComment = task.reviewer_comment;
  let reviewedAt = task.reviewed_at;
  let reviewerId = task.reviewer_user_id;
  let completedAt = task.completed_at ?? null;
  let nextTaskDate = task.task_date ?? null;
  let nextDueDate = task.due_date ?? null;
  let nextDueTime = task.due_time ?? null;
  let nextPriority = task.priority;
  let nextTitle = task.title;
  let nextInstructions = task.instructions;
  let nextAssignedUserId = task.assigned_user_id;
  let nextAssignedStaffId = task.assigned_staff_id;
  const prevAssignedUserId = task.assigned_user_id;
  const prevGoogleEventId = task.google_event_id ?? null;
  const prevGoogleCalendarId = task.google_calendar_id ?? "primary";

  if (action === "START_WORK") {
    nextStatus = "In Progress";
    progressNote = payload.note?.trim() || "Field work started.";
  } else if (action === "UPDATE_PROGRESS") {
    nextStatus = "In Progress";
    if (!payload.note?.trim()) {
      return { ok: false as const, error: "Progress note is required.", httpStatus: 400 as const };
    }
    progressNote = payload.note.trim();
  } else if (action === "REPORT_INCOMPLETE") {
    if (!payload.reason?.trim()) {
      return { ok: false as const, error: "Reason for incomplete work is required.", httpStatus: 400 as const };
    }
    nextStatus = "Evidence Submitted";
    incompleteReason = payload.reason.trim();
    progressNote = payload.note?.trim() || incompleteReason;
    isIncomplete = 1;
  } else if (action === "APPROVE_COMPLETION") {
    nextStatus = "Completed";
    completedAt = now;
    reviewerComment = payload.note?.trim() || "Completion verified and approved by Departmental Officer.";
    reviewedAt = now;
    reviewerId = session.userId ?? null;
    await db
      .prepare("UPDATE staff_task_evidence SET review_status = 'APPROVED', reviewer_comment = ? WHERE task_id = ? AND review_status = 'PENDING'")
      .run(reviewerComment, taskId);
    await recordGoogleCalendarAudit(db, {
      taskId,
      grievanceId: task.grievance_id,
      userId: task.assigned_user_id,
      actorUserId: session.userId,
      eventType: "TASK_APPROVED",
      status: "SUCCESS",
      details: reviewerComment,
    });
  } else if (action === "RETURN_FOR_CORRECTION") {
    if (!payload.reason?.trim()) {
      return { ok: false as const, error: "A clear reason is required when returning work for correction.", httpStatus: 400 as const };
    }
    nextStatus = "Returned for Correction";
    reviewerComment = payload.reason.trim();
    reviewedAt = now;
    reviewerId = session.userId ?? null;
    await db
      .prepare("UPDATE staff_task_evidence SET review_status = 'RETURNED', reviewer_comment = ? WHERE task_id = ? AND review_status = 'PENDING'")
      .run(reviewerComment, taskId);
    await recordGoogleCalendarAudit(db, {
      taskId,
      grievanceId: task.grievance_id,
      userId: task.assigned_user_id,
      actorUserId: session.userId,
      eventType: "TASK_REJECTED",
      status: "SUCCESS",
      details: reviewerComment,
    });
  } else if (action === "CANCEL_TASK") {
    nextStatus = "Cancelled";
    reviewerComment = payload.reason?.trim() || "Task cancelled by officer.";
    reviewedAt = now;
    reviewerId = session.userId ?? null;
  } else if (action === "RESCHEDULE_TASK") {
    if (payload.dueDate) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(payload.dueDate.trim())) {
        return { ok: false as const, error: "Invalid due date format (YYYY-MM-DD).", httpStatus: 400 as const };
      }
      nextDueDate = payload.dueDate.trim();
    }
    if (payload.taskDate !== undefined) nextTaskDate = payload.taskDate?.trim() || null;
    if (payload.dueTime !== undefined) nextDueTime = payload.dueTime?.trim() || null;
    if (payload.priority) nextPriority = payload.priority;
    if (payload.title?.trim()) nextTitle = payload.title.trim().slice(0, 200);
    if (payload.instructions !== undefined) nextInstructions = payload.instructions.trim().slice(0, 1500);
  } else if (action === "REASSIGN_TASK") {
    if (!payload.assignedStaffUserId?.trim()) {
      return { ok: false as const, error: "assignedStaffUserId is required for reassignment.", httpStatus: 400 as const };
    }
    const newStaff = (await db
      .prepare(
        `SELECT u.user_id, u.full_name, u.is_active
         FROM users u
         JOIN staff_assignments sa ON sa.user_id = u.user_id
         WHERE u.user_id = ? AND sa.department_id = ? AND u.role = 'DEPT_STAFF'
         LIMIT 1`
      )
      .get(payload.assignedStaffUserId.trim(), task.department_id)) as
      | { user_id: string; full_name: string; is_active: number }
      | undefined;
    if (!newStaff || !newStaff.is_active) {
      return { ok: false as const, error: "Selected staff member is not active in this department.", httpStatus: 400 as const };
    }
    nextAssignedUserId = newStaff.user_id;
    nextAssignedStaffId = newStaff.user_id;
    reviewerComment = payload.reason?.trim() || `Reassigned to ${newStaff.full_name}`;
  }

  await db
    .prepare(
      `UPDATE staff_tasks
       SET status = ?, progress_note = ?, incomplete_reason = ?, is_incomplete_report = ?,
           reviewer_user_id = ?, reviewer_comment = ?, reviewed_at = ?, completed_at = ?,
           task_date = ?, due_date = ?, due_time = ?, priority = ?, title = ?, instructions = ?,
           assigned_user_id = ?, assigned_staff_id = ?,
           google_event_id = CASE WHEN ? = 'REASSIGN_TASK' THEN NULL ELSE google_event_id END,
           google_event_link = CASE WHEN ? = 'REASSIGN_TASK' THEN NULL ELSE google_event_link END,
           updated_at = ?
       WHERE task_id = ?`
    )
    .run(
      nextStatus,
      progressNote,
      incompleteReason,
      isIncomplete,
      reviewerId,
      reviewerComment,
      reviewedAt,
      completedAt,
      nextTaskDate,
      nextDueDate,
      nextDueTime,
      nextPriority,
      nextTitle,
      nextInstructions,
      nextAssignedUserId,
      nextAssignedStaffId,
      action,
      action,
      now,
      taskId
    );

  await db
    .prepare(
      `INSERT INTO audit_events (
        event_id, grievance_id, actor_type, actor_role, actor_name,
        action, explanation, created_at
      ) VALUES (?, ?, 'STAFF', ?, ?, ?, ?, ?)`
    )
    .run(
      `AUD-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
      task.grievance_id,
      session.role,
      session.actorName,
      `STAFF_TASK_${action}`,
      reviewerComment || incompleteReason || progressNote || action,
      now
    );

  // Notify staff on officer verification/return
  if (isOfficerAction && task.assigned_user_id) {
    await db
      .prepare(
        `INSERT INTO mock_notifications (
          notification_id, grievance_id, channel, recipient_demo, message, idempotency_key, created_at
        ) VALUES (?, ?, 'STAFF_PORTAL', ?, ?, ?, ?)`
      )
      .run(
        `NTF-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
        task.grievance_id,
        task.assigned_user_id,
        `Task ${taskId}: ${nextStatus} — ${reviewerComment ?? ""}`,
        `staff-task-${action.toLowerCase()}:${taskId}:${now}`,
        now
      );
  }

  const unlockedTasks: Array<{ task_id: string; task_code: string; title: string; department_id: string }> = [];
  if (
    action === "START_WORK" ||
    action === "APPROVE_COMPLETION" ||
    action === "RETURN_FOR_CORRECTION" ||
    action === "CANCEL_TASK"
  ) {
    const syncEvent =
      action === "START_WORK"
        ? "STARTED"
        : action === "APPROVE_COMPLETION"
          ? "APPROVED"
          : action === "RETURN_FOR_CORRECTION"
            ? "RETURNED"
            : "CANCELLED";
    const syncRes = await db.transaction((tx) =>
      syncLinkedGrievanceTaskFromStaffTask(tx, taskId, syncEvent, session, {
        note: progressNote ?? undefined,
        reason: reviewerComment ?? undefined,
      })
    );
    if (syncRes.unlockedTasks.length > 0) {
      unlockedTasks.push(...syncRes.unlockedTasks);
    }
  }

  // Sync Google Calendar after task changes
  let calendarSync: GoogleSyncResult | null = null;
  try {
    if (
      action === "REASSIGN_TASK" &&
      prevAssignedUserId &&
      prevAssignedUserId !== nextAssignedUserId &&
      prevGoogleEventId
    ) {
      await removeTaskFromGoogleCalendar(
        taskId,
        prevAssignedUserId,
        prevGoogleEventId,
        prevGoogleCalendarId,
        session.userId,
        { dbClient: db, markCancelled: false, grievanceId: task.grievance_id }
      );
      calendarSync = await syncTaskToGoogleCalendar(taskId, session.userId, {
        requestOrigin: payload.requestOrigin,
        dbClient: db,
      });
    } else if (
      action === "CANCEL_TASK" ||
      action === "APPROVE_COMPLETION" ||
      action === "RETURN_FOR_CORRECTION" ||
      action === "RESCHEDULE_TASK" ||
      action === "REASSIGN_TASK" ||
      action === "START_WORK"
    ) {
      calendarSync = await syncTaskToGoogleCalendar(taskId, session.userId, {
        requestOrigin: payload.requestOrigin,
        dbClient: db,
      });
    }
  } catch (err) {
    calendarSync = {
      ok: false,
      syncStatus: "FAILED",
      error: err instanceof Error ? err.message : "Google Calendar sync error.",
    };
  }

  invalidateAllOperationalCaches();
  if (nextStatus === "Completed" || nextStatus === "Evidence Submitted") {
    void enqueueCitizenStatusNotification({
      grievanceId: String(task.grievance_id),
      eventType: "FIELD_INSPECTION_COMPLETED",
      currentStatus: nextStatus === "Completed" ? "In Progress" : nextStatus,
      category: String(task.title ?? "Field Inspection"),
      departmentName: String(task.department_id ?? ""),
      summaryMessage: `Field inspection update (${taskId}): ${nextStatus}. ${reviewerComment || progressNote || ""}`.trim(),
      nextExpectedStep:
        nextStatus === "Completed"
          ? "Departmental Officer final review & resolution."
          : "Officer verification of field inspection evidence.",
      idempotencyBucket: `field-task-${action}:${taskId}:${now.slice(0, 16)}`,
    });
  }
  return { ok: true as const, status: nextStatus, unlockedTasks, calendarSync };
}

export async function submitStaffTaskEvidence(
  session: SessionContext,
  taskId: string,
  input: {
    completionStatus: "COMPLETED" | "INCOMPLETE";
    workPerformed: string;
    completionNotes: string;
    incompleteReason?: string;
    workCompletedDate?: string;
    submittedLat?: number | null;
    submittedLng?: number | null;
    submittedAccuracyM?: number | null;
    files: File[];
    requestOrigin?: string;
  }
) {
  if (session.role !== "DEPT_STAFF" || !session.userId) {
    return { ok: false as const, error: "Only assigned Department Staff can submit evidence.", httpStatus: 403 as const };
  }
  const detail = await getStaffTaskDetail(session, taskId);
  if (!detail.ok) return detail;
  const { task } = detail;

  if (task.status === "Completed" || task.status === "Cancelled") {
    return { ok: false as const, error: `Cannot submit evidence for a ${task.status} task.`, httpStatus: 400 as const };
  }
  if (!input.workPerformed.trim() && !input.completionNotes.trim()) {
    return { ok: false as const, error: "Please describe the work performed or completion notes.", httpStatus: 400 as const };
  }
  if (input.completionStatus === "INCOMPLETE" && !input.incompleteReason?.trim()) {
    return { ok: false as const, error: "Please provide a reason for incomplete work.", httpStatus: 400 as const };
  }

  for (const file of input.files) {
    if (file.size > MAX_EVIDENCE_BYTES) {
      return { ok: false as const, error: `File ${file.name} exceeds the 5 MB limit.`, httpStatus: 400 as const };
    }
    if (file.type && !ALLOWED_EVIDENCE_MIME.has(file.type)) {
      return { ok: false as const, error: `Unsupported file type (${file.type}). Use JPEG, PNG, WebP, or PDF.`, httpStatus: 400 as const };
    }
  }

  const db = await getDb();
  const now = new Date().toISOString();
  const savedIds: string[] = [];
  const uploadedBuffers: Array<{ evidenceId: string; buffer: Buffer | null }> = [];

  const filesToSave: Array<File | null> = input.files.length > 0 ? input.files : [null];
  for (const file of filesToSave) {
    const evidenceId = `STE-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    let storagePath: string | null = null;
    let fileBytes: Buffer | null = null;
    if (file) {
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
      const bytes = Buffer.from(await file.arrayBuffer());
      fileBytes = bytes;
      const objectKey = `task-evidence/${taskId}/${evidenceId}-${safeName}`;
      try {
        await uploadStorageObject(
          GRIEVANCE_UPLOADS_BUCKET,
          objectKey,
          bytes,
          file.type || "application/octet-stream"
        );
        storagePath = `supabase://${GRIEVANCE_UPLOADS_BUCKET}/${objectKey}`;
      } catch {
        const dir = path.join(UPLOADS_DIR, "task-evidence", taskId);
        fs.mkdirSync(dir, { recursive: true });
        const localPath = path.join(dir, `${evidenceId}-${safeName}`);
        fs.writeFileSync(localPath, bytes);
        storagePath = localPath;
      }
    }

    await db
      .prepare(
        `INSERT INTO staff_task_evidence (
          evidence_id, task_id, grievance_id, submitted_by_user_id,
          completion_status, work_performed, completion_notes, incomplete_reason,
          work_completed_date, file_name, mime_type, size_bytes, storage_path,
          submitted_lat, submitted_lng, submitted_accuracy_m,
          review_status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?)`
      )
      .run(
        evidenceId,
        taskId,
        task.grievance_id,
        session.userId,
        input.completionStatus,
        input.workPerformed.trim(),
        input.completionNotes.trim(),
        input.incompleteReason?.trim() || null,
        input.workCompletedDate?.trim() || now.slice(0, 10),
        file?.name ?? null,
        file?.type ?? null,
        file?.size ?? 0,
        storagePath,
        input.submittedLat ?? null,
        input.submittedLng ?? null,
        input.submittedAccuracyM ?? null,
        now
      );
    savedIds.push(evidenceId);
    uploadedBuffers.push({ evidenceId, buffer: fileBytes });
  }

  await db
    .prepare(
      `UPDATE staff_tasks
       SET status = 'Evidence Submitted',
           submission_date = ?,
           progress_note = ?,
           incomplete_reason = ?,
           is_incomplete_report = ?,
           updated_at = ?
       WHERE task_id = ?`
    )
    .run(
      now,
      input.completionNotes.trim() || input.workPerformed.trim(),
      input.incompleteReason?.trim() || null,
      input.completionStatus === "INCOMPLETE" ? 1 : 0,
      now,
      taskId
    );

  // Notify assigning officer
  if (task.assigned_by_user_id) {
    await db
      .prepare(
        `INSERT INTO mock_notifications (
          notification_id, grievance_id, channel, recipient_demo, message, idempotency_key, created_at
        ) VALUES (?, ?, 'STAFF_PORTAL', ?, ?, ?, ?)`
      )
      .run(
        `NTF-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
        task.grievance_id,
        task.assigned_by_user_id,
        `Task ${taskId} submitted for review by ${session.actorName}: ${input.workPerformed.trim().slice(0, 120)}`,
        `staff-task-submit:${taskId}:${now}`,
        now
      );
  }

  await recordGoogleCalendarAudit(db, {
    taskId,
    grievanceId: task.grievance_id,
    userId: session.userId,
    actorUserId: session.userId,
    eventType: "TASK_SUBMITTED",
    status: "SUCCESS",
    details: `Submitted at ${now} (${input.completionStatus})`,
  });

  await db.transaction((tx) =>
    syncLinkedGrievanceTaskFromStaffTask(tx, taskId, "EVIDENCE_SUBMITTED", session, {
      note: input.workPerformed.trim() || input.completionNotes.trim(),
    })
  );

  let calendarSync: GoogleSyncResult | null = null;
  try {
    calendarSync = await syncTaskToGoogleCalendar(taskId, session.userId, {
      requestOrigin: input.requestOrigin,
      dbClient: db,
    });
  } catch (err) {
    calendarSync = {
      ok: false,
      syncStatus: "FAILED",
      error: err instanceof Error ? err.message : "Calendar sync failed after submission.",
    };
  }

  invalidateAllOperationalCaches();
<<<<<<< HEAD

  // Trigger E4 automated evidence verification asynchronously (non-blocking)
  const verificationIds: string[] = [];
  for (const item of uploadedBuffers) {
    if (!item.buffer) continue;
    try {
      const { runEvidenceVerification } = await import("@/lib/evidence-verification/verification-service");
      const vRes = await runEvidenceVerification({
        grievanceId: task.grievance_id,
        taskId,
        evidenceId: item.evidenceId,
        preloadedBuffer: item.buffer,
      });
      if (vRes.ok && vRes.verification) {
        verificationIds.push(vRes.verification.verification_id);
      }
    } catch {
      // Never block normal field-staff evidence submission if automated checks fail
    }
  }

  return { ok: true as const, evidenceIds: savedIds, verificationIds };
=======
  return { ok: true as const, evidenceIds: savedIds, submissionDate: now, calendarSync };
>>>>>>> origin/main
}

export async function exportStaffTasksCsv(
  session: SessionContext,
  filters?: { status?: string; priority?: string; dateFrom?: string; dateTo?: string }
) {
  const res = await listStaffTasks(session, { ...filters, page: 1, pageSize: 100 });
  if (!res.ok) return res;

  const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const headers = [
    "Task ID",
    "Complaint ID",
    "Title",
    "Department",
    "Priority",
    "Location",
    "Status",
    "Assigned Staff",
    "Assigned Date",
    "Due Date",
    "Progress / Reviewer Note",
  ];
  const lines = [headers.map(esc).join(",")];
  for (const t of res.tasks) {
    lines.push(
      [
        t.task_id,
        t.grievance_id,
        t.title,
        t.department_name || t.department_id,
        t.priority,
        t.location_text,
        t.status,
        t.assigned_staff_name || t.assigned_staff_id,
        t.created_at.slice(0, 10),
        t.due_date || "",
        t.reviewer_comment || t.incomplete_reason || t.progress_note || "",
      ]
        .map(esc)
        .join(",")
    );
  }
  return { ok: true as const, csv: lines.join("\n"), count: res.tasks.length };
}

export async function getFieldStaffNotifications(session: SessionContext) {
  if (session.role === "CITIZEN" || !session.userId) {
    return { ok: false as const, error: "Forbidden.", httpStatus: 403 as const };
  }
  const db = await getDb();
  const rows = (await db
    .prepare(
      `SELECT notification_id, grievance_id, message, created_at
       FROM mock_notifications
       WHERE recipient_demo = ?
       ORDER BY created_at DESC
       LIMIT 12`
    )
    .all(session.userId)) as Array<{
    notification_id: string;
    grievance_id: string;
    message: string;
    created_at: string;
  }>;

  return {
    ok: true as const,
    notifications: rows,
  };
}
