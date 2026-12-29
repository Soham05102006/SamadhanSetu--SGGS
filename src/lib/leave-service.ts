import crypto from "node:crypto";
import { getDb } from "./db";
import { recordSystemAuditEvent } from "./grievance-service";
import { getCachedAsync, invalidateAllOperationalCaches } from "./server-cache";
import { rebalanceCategoryOfficerComplaints } from "./category-assignment";
import type {
  ComplaintReassignmentRecord,
  OfficerLeaveRequestRecord,
  SessionContext,
} from "./types";

function mapLeaveRow(r: Record<string, unknown>): OfficerLeaveRequestRecord {
  return {
    leave_id: String(r.leave_id),
    officer_user_id: String(r.officer_user_id),
    officer_name: String(r.officer_name),
    officer_role: String(r.officer_role),
    leave_type: String(r.leave_type),
    start_date: String(r.start_date),
    end_date: String(r.end_date),
    reason: String(r.reason),
    status: String(r.status) as OfficerLeaveRequestRecord["status"],
    replacement_user_id: r.replacement_user_id ? String(r.replacement_user_id) : null,
    replacement_name: r.replacement_name ? String(r.replacement_name) : null,
    admin_remarks: r.admin_remarks ? String(r.admin_remarks) : null,
    reviewed_by_user_id: r.reviewed_by_user_id ? String(r.reviewed_by_user_id) : null,
    reviewed_by_name: r.reviewed_by_name ? String(r.reviewed_by_name) : null,
    reviewed_at: r.reviewed_at ? String(r.reviewed_at) : null,
    created_at: String(r.created_at),
    updated_at: String(r.updated_at),
  };
}

function mapReassignRow(r: Record<string, unknown>): ComplaintReassignmentRecord {
  return {
    reassignment_id: String(r.reassignment_id),
    grievance_id: String(r.grievance_id),
    from_user_id: r.from_user_id ? String(r.from_user_id) : null,
    from_user_name: r.from_user_name ? String(r.from_user_name) : null,
    to_user_id: String(r.to_user_id),
    to_user_name: String(r.to_user_name),
    from_department_id: r.from_department_id ? String(r.from_department_id) : null,
    to_department_id: r.to_department_id ? String(r.to_department_id) : null,
    leave_id: r.leave_id ? String(r.leave_id) : null,
    reason: String(r.reason),
    status: String(r.status) as ComplaintReassignmentRecord["status"],
    acted_by_user_id: String(r.acted_by_user_id),
    acted_by_name: String(r.acted_by_name),
    created_at: String(r.created_at),
  };
}

export interface EligibleReplacementSuggestion {
  user_id: string;
  full_name: string;
  role: string;
  departmentIds: string[];
  categoryIds: string[];
  pendingCount: number;
  scopeMatchScore: number;
  matchReason: string;
}

export async function suggestEligibleReplacements(
  session: SessionContext,
  targetOfficerUserId: string
): Promise<
  | { ok: true; suggestions: EligibleReplacementSuggestion[] }
  | { ok: false; error: string; httpStatus: 403 | 404 }
> {
  if (session.role !== "ADMIN") {
    return { ok: false, error: "Forbidden: explicit Admin role required.", httpStatus: 403 };
  }
  const db = await getDb();
  const target = await db
    .prepare("SELECT user_id, role FROM users WHERE user_id = ?")
    .get<{ user_id: string; role: string }>(targetOfficerUserId);
  if (!target) {
    return { ok: false, error: "Target officer not found.", httpStatus: 404 };
  }

  const allAssigns = await db
    .prepare("SELECT user_id, department_id, category_id FROM staff_assignments")
    .all<{ user_id: string; department_id: string | null; category_id: string | null }>();

  const targetDepts = new Set(
    allAssigns.filter((a) => a.user_id === targetOfficerUserId && a.department_id).map((a) => a.department_id!)
  );
  const targetCats = new Set(
    allAssigns.filter((a) => a.user_id === targetOfficerUserId && a.category_id).map((a) => a.category_id!)
  );

  const todayIso = new Date().toISOString().slice(0, 10);
  const onLeaveRows = await db
    .prepare(
      "SELECT officer_user_id FROM officer_leave_requests WHERE status = 'Approved' AND start_date <= ? AND end_date >= ?"
    )
    .all<{ officer_user_id: string }>(todayIso, todayIso);
  const onLeaveIds = new Set(onLeaveRows.map((r) => r.officer_user_id));

  const candidates = await db
    .prepare(
      `SELECT user_id, full_name, role
       FROM users
       WHERE is_active = 1 AND role IN ('DEPT_OFFICER', 'CATEGORY_OFFICER') AND user_id != ?
       ORDER BY role ASC, full_name ASC`
    )
    .all<{ user_id: string; full_name: string; role: string }>(targetOfficerUserId);

  const suggestions: EligibleReplacementSuggestion[] = [];
  for (const c of candidates) {
    if (onLeaveIds.has(c.user_id)) continue;

    const cAssigns = allAssigns.filter((a) => a.user_id === c.user_id);
    const deptIds = cAssigns.map((a) => a.department_id).filter(Boolean) as string[];
    const catIds = cAssigns.map((a) => a.category_id).filter(Boolean) as string[];

    let scopeWhere = "assigned_to_user_id = ?";
    const scopeParams: string[] = [c.user_id];
    if (c.role === "DEPT_OFFICER" && deptIds.length > 0) {
      scopeWhere = `department_id IN (${deptIds.map(() => "?").join(",")})`;
      scopeParams.splice(0, 1, ...deptIds);
    } else if (c.role === "CATEGORY_OFFICER" && catIds.length > 0) {
      scopeWhere = `category_id IN (${catIds.map(() => "?").join(",")})`;
      scopeParams.splice(0, 1, ...catIds);
    }

    const pendingRow = await db
      .prepare(
        `SELECT COUNT(*) as cnt FROM grievances
         WHERE (${scopeWhere}) AND status NOT IN ('Resolved', 'Closed') AND is_quarantined = 0`
      )
      .get<{ cnt: number }>(...scopeParams);

    const deptOverlap = deptIds.filter((d) => targetDepts.has(d)).length;
    const catOverlap = catIds.filter((cat) => targetCats.has(cat)).length;
    const sameRole = c.role === target.role ? 1 : 0;
    const score = deptOverlap * 30 + catOverlap * 20 + sameRole * 15;

    const reasons: string[] = [];
    if (deptOverlap > 0) reasons.push(`${deptOverlap} shared dept(s)`);
    if (catOverlap > 0) reasons.push(`${catOverlap} shared category(s)`);
    if (sameRole) reasons.push(`Same role (${c.role})`);
    reasons.push(`${Number(pendingRow?.cnt ?? 0)} open in scope`);

    suggestions.push({
      user_id: c.user_id,
      full_name: c.full_name,
      role: c.role,
      departmentIds: deptIds,
      categoryIds: catIds,
      pendingCount: Number(pendingRow?.cnt ?? 0),
      scopeMatchScore: score,
      matchReason: reasons.join(" • "),
    });
  }

  suggestions.sort((a, b) => b.scopeMatchScore - a.scopeMatchScore || a.pendingCount - b.pendingCount);
  return { ok: true, suggestions };
}

export async function listLeaveAndReassignments(
  session: SessionContext,
  filters?: {
    status?: string;
    officerId?: string;
    departmentId?: string;
    leaveType?: string;
    dateFrom?: string;
    dateTo?: string;
  }
) {
  if (session.role === "CITIZEN" || !session.userId) {
    return { ok: false as const, error: "Forbidden: staff or Admin role required.", httpStatus: 403 as const };
  }

  const actorUserId = session.userId;
  const cacheKey = `leave:${actorUserId}:${session.role}:${JSON.stringify(filters ?? {})}`;
  return getCachedAsync(cacheKey, 20_000, async () => {
  const db = await getDb();
  const isAdmin = session.role === "ADMIN";
  const conds: string[] = [];
  const params: string[] = [];

  if (!isAdmin) {
    conds.push("l.officer_user_id = ?");
    params.push(actorUserId);
  } else if (filters?.officerId && filters.officerId !== "ALL") {
    conds.push("l.officer_user_id = ?");
    params.push(filters.officerId);
  }
  if (filters?.status && filters.status !== "ALL") {
    conds.push("l.status = ?");
    params.push(filters.status);
  }
  if (filters?.leaveType && filters.leaveType !== "ALL") {
    conds.push("l.leave_type = ?");
    params.push(filters.leaveType);
  }
  if (filters?.departmentId && filters.departmentId !== "ALL") {
    conds.push(
      "EXISTS (SELECT 1 FROM staff_assignments sa WHERE sa.user_id = l.officer_user_id AND sa.department_id = ?)"
    );
    params.push(filters.departmentId);
  }
  if (filters?.dateFrom) {
    conds.push("l.end_date >= ?");
    params.push(filters.dateFrom);
  }
  if (filters?.dateTo) {
    conds.push("l.start_date <= ?");
    params.push(filters.dateTo);
  }

  const where = conds.length > 0 ? `WHERE ${conds.join(" AND ")}` : "";
  const [leaveRows, summaryRow, leaveTypeRows, reassignHistoryRows] = await Promise.all([
    db
      .prepare(
        `SELECT l.*, u_rep.full_name as replacement_name
         FROM officer_leave_requests l
         LEFT JOIN users u_rep ON l.replacement_user_id = u_rep.user_id
         ${where}
         ORDER BY CASE l.status WHEN 'Pending' THEN 0 WHEN 'Approved' THEN 1 ELSE 2 END, l.created_at DESC
         LIMIT 100`
      )
      .all<Record<string, unknown>>(...params),
    // Unfiltered database status totals for accurate KPI cards regardless of active table filters
    db
      .prepare(
        `SELECT
           COUNT(*) AS total,
           SUM(CASE WHEN status = 'Pending' THEN 1 ELSE 0 END) AS pending,
           SUM(CASE WHEN status = 'Approved' THEN 1 ELSE 0 END) AS approved,
           SUM(CASE WHEN status = 'Rejected' THEN 1 ELSE 0 END) AS rejected
         FROM officer_leave_requests
         ${isAdmin ? "" : "WHERE officer_user_id = ?"}`
      )
      .get<Record<string, unknown>>(...(isAdmin ? [] : [actorUserId])),
    db
      .prepare(
        `SELECT DISTINCT leave_type
         FROM officer_leave_requests
         ${isAdmin ? "" : "WHERE officer_user_id = ?"}
         ORDER BY leave_type ASC`
      )
      .all<{ leave_type: string }>(...(isAdmin ? [] : [actorUserId])),
    isAdmin
      ? db
          .prepare("SELECT * FROM complaint_reassignments ORDER BY created_at DESC LIMIT 100")
          .all<Record<string, unknown>>()
      : db
          .prepare(
            "SELECT * FROM complaint_reassignments WHERE from_user_id = ? OR to_user_id = ? ORDER BY created_at DESC LIMIT 50"
          )
          .all<Record<string, unknown>>(actorUserId, actorUserId),
  ]);

  // Batch enrich officer department assignments
  const officerIds = Array.from(new Set(leaveRows.map((r) => String(r.officer_user_id))));
  const deptIdsByOfficer = new Map<string, string[]>();
  const deptNamesByOfficer = new Map<string, string[]>();
  if (officerIds.length > 0) {
    const assignRows = await db
      .prepare(
        `SELECT DISTINCT sa.user_id, sa.department_id, d.department_name
         FROM staff_assignments sa
         LEFT JOIN departments d ON sa.department_id = d.department_id
         WHERE sa.user_id IN (${officerIds.map(() => "?").join(",")})
           AND sa.department_id IS NOT NULL
         ORDER BY sa.department_id ASC`
      )
      .all<{ user_id: string; department_id: string; department_name: string | null }>(...officerIds);

    for (const a of assignRows) {
      const ids = deptIdsByOfficer.get(a.user_id) ?? [];
      if (!ids.includes(a.department_id)) ids.push(a.department_id);
      deptIdsByOfficer.set(a.user_id, ids);

      const names = deptNamesByOfficer.get(a.user_id) ?? [];
      const dLabel = a.department_name ? String(a.department_name) : a.department_id;
      if (!names.includes(dLabel)) names.push(dLabel);
      deptNamesByOfficer.set(a.user_id, names);
    }
  }

  let openCasesOfOfficersOnLeave: Array<Record<string, unknown>> = [];
  let pendingInternalReassignments: Array<Record<string, unknown>> = [];

  if (isAdmin) {
    const todayIso = new Date().toISOString().slice(0, 10);
    const leaveOfficers = await db
      .prepare(
        `SELECT DISTINCT officer_user_id, officer_name, leave_id, start_date, end_date
         FROM officer_leave_requests
         WHERE status = 'Approved' AND end_date >= ?`
      )
      .all<{
        officer_user_id: string;
        officer_name: string;
        leave_id: string;
        start_date: string;
        end_date: string;
      }>(todayIso);

    if (leaveOfficers.length > 0) {
      const ids = leaveOfficers.map((o) => o.officer_user_id);
      const leaveByOfficer = new Map(leaveOfficers.map((o) => [o.officer_user_id, o]));
      const cases = await db
        .prepare(
          `SELECT g.grievance_id, g.subcategory, g.department_id, g.category_id, g.status, g.priority,
                  g.assigned_to_user_id, g.broad_location_taluka, g.submission_date
           FROM grievances g
           WHERE g.assigned_to_user_id IN (${ids.map(() => "?").join(",")})
             AND g.status NOT IN ('Resolved', 'Closed')
             AND g.is_quarantined = 0
           ORDER BY CASE g.priority WHEN 'CRITICAL' THEN 1 WHEN 'HIGH' THEN 2 ELSE 3 END, g.submission_date ASC
           LIMIT 50`
        )
        .all<Record<string, unknown>>(...ids);

      openCasesOfOfficersOnLeave = cases.map((c) => {
        const meta = leaveByOfficer.get(String(c.assigned_to_user_id));
        return {
          ...c,
          officer_name: meta?.officer_name ?? String(c.assigned_to_user_id),
          leave_id: meta?.leave_id ?? null,
          leave_dates: meta ? `${meta.start_date} to ${meta.end_date}` : "",
        };
      });
    }

    pendingInternalReassignments = await db
      .prepare(
        `SELECT request_id, subject, description, sender_user_id, sender_name, related_grievance_id, status, priority, created_at
         FROM internal_requests
         WHERE category = 'Complaint Reassignment' AND status IN ('Pending', 'In Progress', 'Responded')
         ORDER BY created_at DESC
         LIMIT 50`
      )
      .all<Record<string, unknown>>();
  }

  const mappedLeaveRequests = leaveRows.map((row) => {
    const base = mapLeaveRow(row);
    const parsedPart = base.officer_name.includes("—")
      ? base.officer_name.split("—")[1]?.replace(/\(Demo\)/gi, "").trim()
      : "";
    const fallbackRoleLabel =
      base.officer_role === "CATEGORY_OFFICER"
        ? "Category Grievance Officer"
        : base.officer_role === "DEPT_OFFICER"
          ? "Department Officer"
          : base.officer_role;
    return {
      ...base,
      officer_designation: parsedPart || fallbackRoleLabel,
      department_ids: deptIdsByOfficer.get(base.officer_user_id) ?? [],
      department_names: deptNamesByOfficer.get(base.officer_user_id) ?? [],
    };
  });

  return {
    ok: true as const,
    scope: isAdmin ? ("ADMIN" as const) : ("SELF_ONLY" as const),
    summary: {
      total: Number(summaryRow?.total ?? 0),
      pending: Number(summaryRow?.pending ?? 0),
      approved: Number(summaryRow?.approved ?? 0),
      rejected: Number(summaryRow?.rejected ?? 0),
    },
    leaveTypes: leaveTypeRows.map((r) => String(r.leave_type)),
    leaveRequests: mappedLeaveRequests,
    reassignmentHistory: reassignHistoryRows.map(mapReassignRow),
    pendingLeaveCases: openCasesOfOfficersOnLeave,
    pendingReassignmentRequests: pendingInternalReassignments,
  };
  });
}

export async function submitLeaveRequest(
  session: SessionContext,
  input: {
    officerUserId?: string;
    leaveType: string;
    startDate: string;
    endDate: string;
    reason: string;
  }
) {
  if (session.role === "CITIZEN" || !session.userId) {
    return { ok: false as const, error: "Forbidden: staff or Admin role required.", httpStatus: 403 as const };
  }
  if (session.isSupervisory && session.readOnly) {
    return { ok: false as const, error: "Read-only supervisory mode: cannot submit leave.", httpStatus: 403 as const };
  }

  const targetUserId =
    session.role === "ADMIN" && input.officerUserId?.trim()
      ? input.officerUserId.trim()
      : session.userId;

  const startDate = (input.startDate ?? "").trim();
  const endDate = (input.endDate ?? "").trim();
  const reason = (input.reason ?? "").trim();
  const leaveType = (input.leaveType ?? "Annual").trim() || "Annual";

  if (!startDate || !endDate || !reason) {
    return { ok: false as const, error: "Start date, end date, and reason are required.", httpStatus: 400 as const };
  }
  if (startDate > endDate) {
    return { ok: false as const, error: "End date must be on or after start date.", httpStatus: 400 as const };
  }

  const db = await getDb();
  const officer = await db
    .prepare("SELECT user_id, full_name, role, is_active FROM users WHERE user_id = ?")
    .get<{ user_id: string; full_name: string; role: string; is_active: number }>(targetUserId);
  if (
    !officer ||
    !officer.is_active ||
    (officer.role !== "DEPT_OFFICER" && officer.role !== "CATEGORY_OFFICER" && officer.role !== "DEPT_STAFF")
  ) {
    return { ok: false as const, error: "Active officer account not found.", httpStatus: 404 as const };
  }

  const leaveId = `LVE-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
  const now = new Date().toISOString();
  await db.prepare(
    `INSERT INTO officer_leave_requests (
      leave_id, officer_user_id, officer_name, officer_role, leave_type,
      start_date, end_date, reason, status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Pending', ?, ?)`
  ).run(
    leaveId,
    officer.user_id,
    officer.full_name,
    officer.role,
    leaveType,
    startDate,
    endDate,
    reason,
    now,
    now
  );

  invalidateAllOperationalCaches();
  await recordSystemAuditEvent({
    module: "LEAVE_MANAGEMENT",
    targetId: leaveId,
    session,
    action: "SUBMIT_LEAVE_REQUEST",
    reason: `${officer.full_name} requested ${leaveType} leave (${startDate} to ${endDate})`,
  });

  return { ok: true as const, leaveId };
}

export async function reviewLeaveRequest(
  session: SessionContext,
  input: {
    leaveId: string;
    decision: "Approved" | "Rejected";
    adminRemarks?: string;
    replacementUserId?: string;
    reassignOpenCases?: boolean;
  }
) {
  if (session.role !== "ADMIN") {
    return { ok: false as const, error: "Forbidden: explicit Admin role required.", httpStatus: 403 as const };
  }
  const db = await getDb();
  const leave = await db
    .prepare("SELECT * FROM officer_leave_requests WHERE leave_id = ?")
    .get<Record<string, unknown>>(input.leaveId);
  if (!leave) {
    return { ok: false as const, error: "Leave request not found.", httpStatus: 404 as const };
  }
  if (input.decision !== "Approved" && input.decision !== "Rejected") {
    return { ok: false as const, error: "Decision must be Approved or Rejected.", httpStatus: 400 as const };
  }

  let replacementId: string | null = null;
  let replacementName: string | null = null;
  if (input.replacementUserId?.trim()) {
    const rep = await db
      .prepare("SELECT user_id, full_name, is_active FROM users WHERE user_id = ?")
      .get<{ user_id: string; full_name: string; is_active: number }>(input.replacementUserId.trim());
    if (!rep || !rep.is_active) {
      return { ok: false as const, error: "Active replacement officer not found.", httpStatus: 404 as const };
    }
    replacementId = rep.user_id;
    replacementName = rep.full_name;
  }

  const now = new Date().toISOString();
  await db.prepare(
    `UPDATE officer_leave_requests
     SET status = ?, replacement_user_id = COALESCE(?, replacement_user_id),
         admin_remarks = ?, reviewed_by_user_id = ?, reviewed_by_name = ?, reviewed_at = ?, updated_at = ?
     WHERE leave_id = ?`
  ).run(
    input.decision,
    replacementId,
    input.adminRemarks?.trim() || null,
    session.userId ?? session.role,
    session.actorName,
    now,
    now,
    input.leaveId
  );

  let reassignedCount = 0;
  if (input.decision === "Approved" && input.reassignOpenCases && replacementId && replacementName) {
    const officerId = String(leave.officer_user_id);
    const officerName = String(leave.officer_name);
    const openAssigned = await db
      .prepare(
        `SELECT grievance_id, department_id FROM grievances
         WHERE assigned_to_user_id = ? AND status NOT IN ('Resolved','Closed') AND is_quarantined = 0`
      )
      .all<{ grievance_id: string; department_id: string }>(officerId);

    if (openAssigned.length > 0) {
      await db.transaction(async (tx) => {
        for (const g of openAssigned) {
          await tx.prepare("UPDATE grievances SET assigned_to_user_id = ?, updated_at = ? WHERE grievance_id = ?").run(
            replacementId,
            now,
            g.grievance_id
          );
          await tx.prepare(
            `INSERT INTO complaint_reassignments (
              reassignment_id, grievance_id, from_user_id, from_user_name,
              to_user_id, to_user_name, from_department_id, to_department_id,
              leave_id, reason, status, acted_by_user_id, acted_by_name, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Completed', ?, ?, ?)`
          ).run(
            `RAS-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
            g.grievance_id,
            officerId,
            officerName,
            replacementId,
            replacementName,
            g.department_id,
            g.department_id,
            input.leaveId,
            `Auto-reassigned on leave approval (${input.leaveId})`,
            session.userId ?? session.role,
            session.actorName,
            now
          );
          await tx.prepare(
            `INSERT INTO audit_events (
              event_id, grievance_id, actor_type, actor_role, actor_name,
              action, explanation, evidence_json, policy_rationale, created_at
            ) VALUES (?, ?, 'HUMAN', ?, ?, 'LEAVE_REASSIGNMENT', ?, '[]', 'Officer unavailable on approved leave', ?)`
          ).run(
            `EVT-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
            g.grievance_id,
            session.role,
            session.actorName,
            `Reassigned from ${officerName} to ${replacementName} due to leave ${input.leaveId}.`,
            now
          );
          reassignedCount += 1;
        }
      });
    }
  }

  let rebalancedCount = 0;
  if (input.decision === "Approved" && String(leave.officer_role) === "CATEGORY_OFFICER" && !input.reassignOpenCases) {
    const officerCatRows = await db
      .prepare("SELECT category_id FROM staff_assignments WHERE user_id = ? AND category_id IS NOT NULL")
      .all<{ category_id: string }>(String(leave.officer_user_id));
    const catIds = officerCatRows.map((r) => r.category_id);
    if (catIds.length > 0) {
      const res = await rebalanceCategoryOfficerComplaints(db, catIds);
      rebalancedCount = res.updatedCount;
    }
  }

  invalidateAllOperationalCaches();
  await recordSystemAuditEvent({
    module: "LEAVE_MANAGEMENT",
    targetId: input.leaveId,
    session,
    action: `LEAVE_${input.decision.toUpperCase()}`,
    reason: `${input.decision} leave ${input.leaveId}${replacementName ? ` (replacement: ${replacementName})` : ""}`,
    details: { reassignedCount, rebalancedCount, adminRemarks: input.adminRemarks ?? null },
  });

  // Notify the requesting officer in their portal inbox via official_communications (non-E2EE system notice)
  try {
    const noticeId = `COM-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    const subject = `Leave Request ${input.leaveId} ${input.decision}`;
    const remarksLine = input.adminRemarks?.trim() ? `\nAdmin Remarks: ${input.adminRemarks.trim()}` : "";
    const repLine = replacementName ? `\nAssigned Replacement: ${replacementName}` : "";
    const noticeBody = `Your ${String(leave.leave_type)} leave request (${String(leave.start_date)} to ${String(leave.end_date)}) has been ${input.decision} by ${session.actorName}.${repLine}${remarksLine}`;
    await db.prepare(
      `INSERT INTO official_communications (
        comm_id, comm_type, subject, body,
        sender_user_id, sender_role, sender_name,
        recipient_user_id, recipient_role, department_id,
        is_read, is_archived, parent_comm_id, is_e2ee, created_at
      ) VALUES (?, 'DIRECT', ?, ?, ?, ?, ?, ?, ?, NULL, 0, 0, NULL, 0, ?)`
    ).run(
      noticeId,
      subject,
      noticeBody,
      session.userId ?? session.role,
      session.role,
      session.actorName,
      String(leave.officer_user_id),
      String(leave.officer_role),
      now
    );
  } catch {
    // Non-fatal if notification insert fails
  }

  return { ok: true as const, reassignedCount };
}

export async function cancelLeaveRequest(session: SessionContext, leaveId: string) {
  if (session.role === "CITIZEN" || !session.userId) {
    return { ok: false as const, error: "Forbidden: staff or Admin role required.", httpStatus: 403 as const };
  }
  if (session.isSupervisory && session.readOnly) {
    return { ok: false as const, error: "Read-only supervisory mode: cannot cancel leave.", httpStatus: 403 as const };
  }
  const db = await getDb();
  const leave = await db
    .prepare("SELECT * FROM officer_leave_requests WHERE leave_id = ?")
    .get<Record<string, unknown>>(leaveId);
  if (!leave) {
    return { ok: false as const, error: "Leave request not found.", httpStatus: 404 as const };
  }
  if (session.role !== "ADMIN" && String(leave.officer_user_id) !== session.userId) {
    return { ok: false as const, error: "Forbidden: you can only cancel your own leave requests.", httpStatus: 403 as const };
  }
  if (String(leave.status) !== "Pending") {
    return { ok: false as const, error: "Only Pending leave requests can be cancelled.", httpStatus: 409 as const };
  }

  const now = new Date().toISOString();
  await db.prepare(
    `UPDATE officer_leave_requests
     SET status = 'Cancelled', updated_at = ?
     WHERE leave_id = ?`
  ).run(now, leaveId);

  invalidateAllOperationalCaches();
  await recordSystemAuditEvent({
    module: "LEAVE_MANAGEMENT",
    targetId: leaveId,
    session,
    action: "CANCEL_LEAVE_REQUEST",
    reason: `Officer cancelled pending leave request ${leaveId}`,
  });

  return { ok: true as const, leaveId };
}

export async function reassignComplaintsBulk(
  session: SessionContext,
  input: {
    grievanceIds: string[];
    toUserId: string;
    toDepartmentId?: string;
    leaveId?: string;
    requestId?: string;
    reason: string;
  }
) {
  if (session.role !== "ADMIN") {
    return { ok: false as const, error: "Forbidden: explicit Admin role required.", httpStatus: 403 as const };
  }
  const ids = Array.from(new Set((input.grievanceIds ?? []).map((s) => s.trim()).filter(Boolean))).slice(0, 50);
  const reason = (input.reason ?? "").trim();
  if (ids.length === 0 || !input.toUserId?.trim() || !reason) {
    return { ok: false as const, error: "grievanceIds, toUserId, and reason are required.", httpStatus: 400 as const };
  }

  const db = await getDb();
  const targetUser = await db
    .prepare("SELECT user_id, full_name, is_active FROM users WHERE user_id = ?")
    .get<{ user_id: string; full_name: string; is_active: number }>(input.toUserId.trim());
  if (!targetUser || !targetUser.is_active) {
    return { ok: false as const, error: "Active replacement officer not found.", httpStatus: 404 as const };
  }

  if (input.toDepartmentId) {
    const dept = await db
      .prepare("SELECT department_id FROM departments WHERE department_id = ?")
      .get(input.toDepartmentId);
    if (!dept) {
      return { ok: false as const, error: "Invalid target departmentId.", httpStatus: 400 as const };
    }
  }

  const now = new Date().toISOString();
  let updated = 0;

  await db.transaction(async (tx) => {
    for (const gid of ids) {
      const gRow = await tx
        .prepare(
          `SELECT g.grievance_id, g.department_id, g.assigned_to_user_id, u.full_name as assigned_name
           FROM grievances g
           LEFT JOIN users u ON g.assigned_to_user_id = u.user_id
           WHERE g.grievance_id = ?`
        )
        .get<{
          grievance_id: string;
          department_id: string;
          assigned_to_user_id: string | null;
          assigned_name: string | null;
        }>(gid);
      if (!gRow) continue;

      const nextDept = input.toDepartmentId || gRow.department_id;
      await tx.prepare(
        "UPDATE grievances SET assigned_to_user_id = ?, department_id = ?, assigned_team = ?, updated_at = ? WHERE grievance_id = ?"
      ).run(targetUser.user_id, nextDept, targetUser.full_name, now, gid);

      await tx.prepare(
        `INSERT INTO complaint_reassignments (
          reassignment_id, grievance_id, from_user_id, from_user_name,
          to_user_id, to_user_name, from_department_id, to_department_id,
          leave_id, reason, status, acted_by_user_id, acted_by_name, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Completed', ?, ?, ?)`
      ).run(
        `RAS-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
        gid,
        gRow.assigned_to_user_id,
        gRow.assigned_name,
        targetUser.user_id,
        targetUser.full_name,
        gRow.department_id,
        nextDept,
        input.leaveId ?? null,
        reason,
        session.userId ?? session.role,
        session.actorName,
        now
      );

      await tx.prepare(
        `INSERT INTO audit_events (
          event_id, grievance_id, actor_type, actor_role, actor_name,
          action, explanation, evidence_json, policy_rationale, created_at
        ) VALUES (?, ?, 'HUMAN', ?, ?, 'REASSIGN_COMPLAINT', ?, '[]', 'Super Admin reassignment', ?)`
      ).run(
        `EVT-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
        gid,
        session.role,
        session.actorName,
        `Reassigned to ${targetUser.full_name} (${nextDept}): ${reason}`,
        now
      );
      updated += 1;
    }

    if (input.requestId) {
      await tx.prepare("UPDATE internal_requests SET status = 'Accepted', updated_at = ? WHERE request_id = ?").run(
        now,
        input.requestId
      );
    }
  });

  invalidateAllOperationalCaches();
  await recordSystemAuditEvent({
    module: "COMPLAINT_REASSIGNMENT",
    targetId: targetUser.user_id,
    session,
    action: "REASSIGN_COMPLAINTS",
    reason,
    details: { grievanceIds: ids, updated, toUserId: targetUser.user_id, toDepartmentId: input.toDepartmentId ?? null },
  });

  return { ok: true as const, updatedCount: updated };
}
