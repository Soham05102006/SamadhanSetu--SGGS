import crypto from "node:crypto";
import { getDb, type DbClient } from "@/lib/db";
import { enqueueCitizenStatusNotification } from "@/lib/notification-service";
import type { SessionContext } from "@/lib/types";

export interface OfficerWorkloadRow {
  user_id: string;
  full_name: string;
  role: string;
  department_id: string;
  department_name: string;
  account_status: string;
  pending_count: number;
  in_progress_count: number;
  resolved_count: number;
  overdue_count: number;
  last_assigned_at: string | null;
}

export interface DepartmentWorkloadRow {
  department_id: string;
  department_name: string;
  total_cases: number;
  assigned_cases: number;
  unassigned_cases: number;
  overdue_cases: number;
  active_officers: number;
}

export interface AssignmentResult {
  ok: boolean;
  grievanceId: string;
  departmentId: string;
  assignedOfficerId?: string;
  assignedOfficerName?: string;
  previousOfficerId?: string | null;
  reason?: string;
  error?: string;
}

const RESOLVED_STATUSES = ["RESOLVED", "CLOSED", "REJECTED"];

/**
 * Concurrency-safe workload + round-robin officer assignment inside a PostgreSQL transaction.
 * Uses pg_advisory_xact_lock per department so simultaneous submissions never double-assign.
 */
export async function autoAssignGrievanceOfficer(
  grievanceId: string,
  departmentId: string,
  options?: { priority?: string; tx?: DbClient; reason?: string; actorId?: string }
): Promise<AssignmentResult> {
  const db = await getDb();

  const runInside = async (client: DbClient): Promise<AssignmentResult> => {
    let lockKey = 0;
    for (let i = 0; i < departmentId.length; i++) {
      lockKey = (lockKey * 31 + departmentId.charCodeAt(i)) | 0;
    }
    await client.query("SELECT pg_advisory_xact_lock($1)", [Math.abs(lockKey) + 7000]);

    const grievance = await client.get<{
      grievance_id: string;
      department_id: string;
      assigned_to_user_id: string | null;
      status: string;
      priority: string;
      category: string;
    }>(
      `SELECT grievance_id, department_id, assigned_to_user_id, status, priority, category
       FROM grievances WHERE grievance_id = ? FOR UPDATE`,
      grievanceId
    );

    if (!grievance) {
      return { ok: false, grievanceId, departmentId, error: "Grievance not found." };
    }

    const effectiveDeptId = departmentId || grievance.department_id;
    const officers = await client.all<{
      user_id: string;
      full_name: string;
      role: string;
      account_status: string;
      pending_count: number;
      last_assigned_at: string | null;
    }>(
      `SELECT u.user_id, u.full_name, u.role, COALESCE(u.account_status, 'ACTIVE') AS account_status,
              COUNT(g.grievance_id) FILTER (
                WHERE UPPER(COALESCE(g.status, '')) NOT IN ('RESOLVED', 'CLOSED', 'REJECTED')
              ) AS pending_count,
              MAX(g.updated_at) AS last_assigned_at
       FROM users u
       INNER JOIN staff_assignments sa ON sa.user_id = u.user_id
       LEFT JOIN grievances g ON g.assigned_to_user_id = u.user_id AND COALESCE(g.is_quarantined, 0) = 0
       WHERE sa.department_id = ?
         AND u.role IN ('DEPT_OFFICER', 'CATEGORY_OFFICER')
         AND UPPER(COALESCE(u.account_status, 'ACTIVE')) = 'ACTIVE'
       GROUP BY u.user_id, u.full_name, u.role, u.account_status
       ORDER BY pending_count ASC, last_assigned_at ASC NULLS FIRST, u.user_id ASC`,
      effectiveDeptId
    );

    if (officers.length === 0) {
      return {
        ok: false,
        grievanceId,
        departmentId: effectiveDeptId,
        error: "No active officers available in this department.",
      };
    }

    const selected = officers[0];
    const nowIso = new Date().toISOString();
    const prevOfficerId = grievance.assigned_to_user_id;
    const isCritical = (options?.priority || grievance.priority || "").toUpperCase() === "CRITICAL";
    const reason =
      options?.reason ||
      `Auto-assigned (${isCritical ? "Critical priority • " : ""}lowest workload: ${selected.pending_count} pending, round-robin tie-break)`;

    await client.run(
      `UPDATE grievances
       SET department_id = ?,
           assigned_to_user_id = ?,
           status = CASE WHEN UPPER(COALESCE(status, '')) IN ('SUBMITTED', 'NEW', 'PENDING', '') THEN 'Assigned' ELSE status END,
           updated_at = ?
       WHERE grievance_id = ?`,
      effectiveDeptId,
      selected.user_id,
      nowIso,
      grievanceId
    );

    await client.run(
      `INSERT INTO complaint_reassignments (
         reassignment_id, grievance_id, from_user_id, to_user_id, to_user_name,
         from_department_id, to_department_id, reason, status,
         acted_by_user_id, acted_by_name, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Completed', ?, ?, ?)`,
      `ASG-${crypto.randomBytes(5).toString("hex").toUpperCase()}`,
      grievanceId,
      prevOfficerId ?? null,
      selected.user_id,
      selected.full_name,
      grievance.department_id,
      effectiveDeptId,
      reason,
      options?.actorId || "SYSTEM_DISTRIBUTOR",
      "Intelligent Distributor",
      nowIso
    );

    await client.run(
      `INSERT INTO audit_events (
         event_id, grievance_id, actor_type, actor_role, actor_name, action, explanation, created_at
       ) VALUES (?, ?, 'SYSTEM', 'SYSTEM', 'Intelligent Distributor', 'AUTO_ASSIGNED', ?, ?)`,
      `AUD-${crypto.randomBytes(5).toString("hex").toUpperCase()}`,
      grievanceId,
      `${grievanceId} assigned to ${selected.full_name} (${selected.user_id}) — ${reason}`,
      nowIso
    );

    return {
      ok: true,
      grievanceId,
      departmentId: effectiveDeptId,
      assignedOfficerId: selected.user_id,
      assignedOfficerName: selected.full_name,
      previousOfficerId: prevOfficerId,
      reason,
    };
  };

  const result = options?.tx ? await runInside(options.tx) : await db.transaction(runInside);

  if (result.ok && result.assignedOfficerName) {
    void enqueueCitizenStatusNotification({
      grievanceId: result.grievanceId,
      eventType: "DEPT_OFFICER_ASSIGNED",
      currentStatus: "Assigned",
      category: departmentId,
      assignedAuthority: result.assignedOfficerName,
      summaryMessage: `Your grievance ${result.grievanceId} has been assigned to ${result.assignedOfficerName}.`,
      nextExpectedStep: "The assigned officer will review and initiate action within SLA timelines.",
      idempotencyBucket: `autoassign-${result.assignedOfficerId}`,
    }).catch(() => {});
  }

  return result;
}

/**
 * Escalates open grievances whose submission_date + sla_days has elapsed.
 */
export async function runSlaEscalations(actorName = "SLA Escalation Engine"): Promise<{
  ok: boolean;
  scanned: number;
  escalatedCount: number;
  escalatedIds: string[];
}> {
  const db = await getDb();
  const nowIso = new Date().toISOString();
  const nowMs = Date.now();

  const openCases = await db.all<{
    grievance_id: string;
    department_id: string;
    department_name: string | null;
    category: string;
    status: string;
    submission_date: string;
    sla_days: number;
    sla_risk_level: string;
    citizen_name: string | null;
    citizen_contact: string | null;
    citizen_user_id: string | null;
    language: string | null;
  }>(
    `SELECT g.grievance_id, g.department_id, d.department_name, g.category, g.status,
            g.submission_date, g.sla_days, g.sla_risk_level,
            g.citizen_name, g.citizen_contact, g.citizen_user_id, g.language
     FROM grievances g
     LEFT JOIN departments d ON d.department_id = g.department_id
     WHERE COALESCE(g.is_quarantined, 0) = 0
       AND UPPER(COALESCE(g.status, '')) NOT IN (${RESOLVED_STATUSES.map(() => "?").join(", ")})
       AND UPPER(COALESCE(g.sla_risk_level, '')) <> 'CRITICAL'
     ORDER BY g.submission_date ASC
     LIMIT 200`,
    ...RESOLVED_STATUSES
  );

  const overdue = openCases.filter((row) => {
    const subMs = new Date(row.submission_date).getTime();
    if (!Number.isFinite(subMs)) return false;
    const dueMs = subMs + Math.max(1, Number(row.sla_days || 7)) * 86400 * 1000;
    return nowMs > dueMs;
  });

  const escalatedIds: string[] = [];
  for (const row of overdue.slice(0, 100)) {
    await db.run(
      `UPDATE grievances SET sla_risk_level = 'CRITICAL', updated_at = ? WHERE grievance_id = ?`,
      nowIso,
      row.grievance_id
    );
    await db.run(
      `INSERT INTO audit_events (
         event_id, grievance_id, actor_type, actor_role, actor_name, action, explanation, created_at
       ) VALUES (?, ?, 'SYSTEM', 'SYSTEM', ?, 'SLA_ESCALATED', ?, ?)`,
      `AUD-${crypto.randomBytes(5).toString("hex").toUpperCase()}`,
      row.grievance_id,
      actorName,
      `Grievance exceeded SLA (${row.sla_days}d from ${row.submission_date}). Escalated to CRITICAL priority for senior review.`,
      nowIso
    );
    const citizenEmail = row.citizen_contact?.includes("@") ? row.citizen_contact : null;
    void enqueueCitizenStatusNotification({
      grievanceId: row.grievance_id,
      eventType: "ESCALATED",
      previousStatus: row.status,
      currentStatus: row.status,
      category: row.category,
      departmentName: row.department_name || row.department_id,
      assignedAuthority: "Senior Authority",
      summaryMessage: `SLA deadline (${row.sla_days} days from ${row.submission_date}) was missed; grievance escalated for priority review.`,
      nextExpectedStep: "Senior department administrator is reviewing this case with priority.",
      citizenEmail,
      citizenName: row.citizen_name,
      citizenUserId: row.citizen_user_id,
      language: row.language,
      idempotencyBucket: `sla-esc-${nowIso.slice(0, 10)}`,
    }).catch(() => {});
    escalatedIds.push(row.grievance_id);
  }

  return { ok: true, scanned: openCases.length, escalatedCount: escalatedIds.length, escalatedIds };
}

/**
 * Real PostgreSQL metrics for the Assignment & Distribution Monitoring Dashboard.
 */
export async function getDistributionDashboardMetrics(session: SessionContext) {
  if (session.role !== "ADMIN" && session.role !== "DEPT_OFFICER" && session.role !== "CATEGORY_OFFICER") {
    return { ok: false as const, httpStatus: 403, error: "Forbidden: staff role required." };
  }

  const db = await getDb();

  const summary = await db.get<{
    total_assigned: number;
    unassigned: number;
    overdue: number;
    escalated: number;
  }>(
    `SELECT
       COUNT(*) FILTER (WHERE assigned_to_user_id IS NOT NULL AND assigned_to_user_id <> '') AS total_assigned,
       COUNT(*) FILTER (
         WHERE (assigned_to_user_id IS NULL OR assigned_to_user_id = '')
           AND UPPER(COALESCE(status, '')) NOT IN ('RESOLVED', 'CLOSED', 'REJECTED')
       ) AS unassigned,
       COUNT(*) FILTER (
         WHERE UPPER(COALESCE(status, '')) NOT IN ('RESOLVED', 'CLOSED', 'REJECTED')
           AND (CURRENT_DATE - submission_date::date) > GREATEST(1, COALESCE(sla_days, 7))
       ) AS overdue,
       COUNT(*) FILTER (WHERE UPPER(COALESCE(sla_risk_level, '')) = 'CRITICAL') AS escalated
     FROM grievances
     WHERE COALESCE(is_quarantined, 0) = 0`
  );

  const officerWorkload = await db.all<OfficerWorkloadRow>(
    `SELECT u.user_id, u.full_name, u.role,
            sa.department_id,
            COALESCE(d.department_name, sa.department_id) AS department_name,
            COALESCE(u.account_status, 'ACTIVE') AS account_status,
            COUNT(g.grievance_id) FILTER (
              WHERE UPPER(COALESCE(g.status, '')) NOT IN ('RESOLVED', 'CLOSED', 'REJECTED', 'IN PROGRESS', 'IN_PROGRESS')
            ) AS pending_count,
            COUNT(g.grievance_id) FILTER (WHERE UPPER(COALESCE(g.status, '')) IN ('IN PROGRESS', 'IN_PROGRESS')) AS in_progress_count,
            COUNT(g.grievance_id) FILTER (WHERE UPPER(COALESCE(g.status, '')) IN ('RESOLVED', 'CLOSED')) AS resolved_count,
            COUNT(g.grievance_id) FILTER (
              WHERE UPPER(COALESCE(g.status, '')) NOT IN ('RESOLVED', 'CLOSED', 'REJECTED')
                AND (CURRENT_DATE - g.submission_date::date) > GREATEST(1, COALESCE(g.sla_days, 7))
            ) AS overdue_count,
            MAX(g.updated_at) AS last_assigned_at
     FROM users u
     INNER JOIN staff_assignments sa ON sa.user_id = u.user_id AND sa.department_id IS NOT NULL
     LEFT JOIN departments d ON d.department_id = sa.department_id
     LEFT JOIN grievances g ON g.assigned_to_user_id = u.user_id AND COALESCE(g.is_quarantined, 0) = 0
     WHERE u.role IN ('DEPT_OFFICER', 'CATEGORY_OFFICER')
     GROUP BY u.user_id, u.full_name, u.role, sa.department_id, d.department_name, u.account_status
     ORDER BY pending_count DESC, u.full_name ASC`
  );

  const departmentWorkload = await db.all<DepartmentWorkloadRow>(
    `SELECT d.department_id, d.department_name,
            COUNT(g.grievance_id) AS total_cases,
            COUNT(g.grievance_id) FILTER (WHERE g.assigned_to_user_id IS NOT NULL AND g.assigned_to_user_id <> '') AS assigned_cases,
            COUNT(g.grievance_id) FILTER (
              WHERE (g.assigned_to_user_id IS NULL OR g.assigned_to_user_id = '')
                AND UPPER(COALESCE(g.status, '')) NOT IN ('RESOLVED', 'CLOSED', 'REJECTED')
            ) AS unassigned_cases,
            COUNT(g.grievance_id) FILTER (
              WHERE UPPER(COALESCE(g.status, '')) NOT IN ('RESOLVED', 'CLOSED', 'REJECTED')
                AND (CURRENT_DATE - g.submission_date::date) > GREATEST(1, COALESCE(g.sla_days, 7))
            ) AS overdue_cases,
            (SELECT COUNT(DISTINCT sa.user_id)
               FROM staff_assignments sa
               INNER JOIN users u ON u.user_id = sa.user_id
               WHERE sa.department_id = d.department_id
                 AND UPPER(COALESCE(u.account_status, 'ACTIVE')) = 'ACTIVE'
            ) AS active_officers
     FROM departments d
     LEFT JOIN grievances g ON g.department_id = d.department_id AND COALESCE(g.is_quarantined, 0) = 0
     GROUP BY d.department_id, d.department_name
     ORDER BY unassigned_cases DESC, total_cases DESC`
  );

  const recentReassignments = await db.all<{
    reassignment_id: string;
    grievance_id: string;
    from_user_id: string | null;
    to_user_id: string;
    reason: string | null;
    assigned_by: string | null;
    created_at: string;
  }>(
    `SELECT reassignment_id, grievance_id, from_user_id, to_user_id, reason,
            acted_by_name AS assigned_by, created_at
     FROM complaint_reassignments
     ORDER BY created_at DESC
     LIMIT 30`
  );

  return {
    ok: true as const,
    summary: {
      totalAssigned: summary?.total_assigned ?? 0,
      unassigned: summary?.unassigned ?? 0,
      overdue: summary?.overdue ?? 0,
      escalated: summary?.escalated ?? 0,
    },
    officerWorkload,
    departmentWorkload,
    recentReassignments,
  };
}
