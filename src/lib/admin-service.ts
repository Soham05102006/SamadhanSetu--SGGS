import { parseOfficerPermissions } from "./auth";
import { getDb } from "./db";
import { getCached } from "./server-cache";
import type { OfficerPermissions, PriorityLevel, SessionContext } from "./types";

export interface AdminAnalyticsPayload {
  ok: true;
  summary: {
    totalGrievances: number;
    openGrievances: number;
    resolvedGrievances: number;
    receivedToday: number;
    resolvedToday: number;
    inProgress: number;
    criticalCount: number;
    slaBreached: number;
    avgResolutionDays: number;
    resolutionRatePct: number;
    pendingWorkOrders: number;
    humanReviewHolds: number;
    highSlaRisk: number;
    quarantinedCount: number;
    possibleMatches: number;
    activeIncidents: number;
    workOrdersCount: number;
    notificationsCount: number;
    minDate: string;
    maxDate: string;
    activeOfficers?: number;
    activeGrievanceOfficers?: number;
    activeDeptOfficers?: number;
    slaCompliancePct?: number;
    pendingLeaveRequests?: number;
    pendingReassignments?: number;
  };
  byPriority: Array<{ priority: string; count: number }>;
  byDept: Array<{
    department_id: string;
    department_name: string;
    total: number;
    open_count: number;
    resolved_count: number;
    high_sla_risk: number;
    sla_breached?: number;
    avg_resolution_days?: number;
    sla_compliance_pct?: number;
  }>;
  byStatus: Array<{ status: string; count: number }>;
  byTaluka: Array<{
    taluka: string;
    total: number;
    open_count: number;
    resolved_count?: number;
    sla_breached?: number;
    sla_compliance_pct?: number;
  }>;
  trends: Array<{ month: string; intake: number; resolved: number }>;
  routingBreakdown: Array<{ routing_mode: string; count: number }>;
  urgentReview: Array<{
    grievance_id: string;
    subcategory: string;
    department_id: string;
    department_name: string;
    status: string;
    priority: PriorityLevel;
    sla_risk_level: string;
    sensitive: boolean;
    identity_hiding: boolean;
    incident_match_status: string;
    submission_date: string;
    broad_location_taluka: string;
  }>;
  aiStats: {
    totalRuns: number;
    totalTraces: number;
    autoActions: number;
    humanHolds: number;
    spamQuarantines: number;
  };
  recentAudit: Array<{
    event_id: string;
    grievance_id: string;
    actor_type: string;
    actor_role: string;
    actor_name: string;
    action: string;
    explanation: string;
    created_at: string;
  }>;
}

export function getAdminAnalytics(
  session: SessionContext,
  rangeMonths: number | "all" = 12
): AdminAnalyticsPayload | { ok: false; error: string; httpStatus: 403 } {
  if (session.role !== "ADMIN") {
    return {
      ok: false,
      error: "Forbidden: explicit Admin role required.",
      httpStatus: 403,
    };
  }

  return getCached(`admin:analytics:${rangeMonths}`, 10_000, () =>
    computeAdminAnalytics(rangeMonths)
  );
}

function computeAdminAnalytics(rangeMonths: number | "all"): AdminAnalyticsPayload {
  const db = getDb();

  const todayIso = new Date().toISOString().slice(0, 10);
  const summaryRow = db
    .prepare(
      `SELECT
         COUNT(*) as total_grievances,
         SUM(CASE WHEN status NOT IN ('Resolved','Closed') AND is_quarantined = 0 THEN 1 ELSE 0 END) as open_grievances,
         SUM(CASE WHEN status IN ('Resolved','Closed') THEN 1 ELSE 0 END) as resolved_grievances,
         SUM(CASE WHEN submission_date = ? THEN 1 ELSE 0 END) as received_today,
         SUM(CASE WHEN resolution_date = ? AND status IN ('Resolved','Closed') THEN 1 ELSE 0 END) as resolved_today,
         SUM(CASE WHEN status = 'In Progress' AND is_quarantined = 0 THEN 1 ELSE 0 END) as in_progress,
         SUM(CASE WHEN priority = 'CRITICAL' AND status NOT IN ('Resolved','Closed') AND is_quarantined = 0 THEN 1 ELSE 0 END) as critical_count,
         SUM(CASE WHEN status NOT IN ('Resolved','Closed') AND is_quarantined = 0 AND julianday('now') - julianday(submission_date) > sla_days THEN 1 ELSE 0 END) as sla_breached,
         AVG(CASE WHEN status IN ('Resolved','Closed') AND resolution_date IS NOT NULL AND resolution_date != '' THEN MAX(0, julianday(resolution_date) - julianday(submission_date)) ELSE NULL END) as avg_res_days,
         SUM(CASE WHEN (sensitive = 1 OR identity_hiding = 1 OR routing_mode = 'HUMAN_REVIEW' OR status = 'Grievance Officer Review' OR status = 'Disputed') AND status NOT IN ('Resolved','Closed') THEN 1 ELSE 0 END) as human_review_holds,
         SUM(CASE WHEN sla_risk_level = 'HIGH' AND status NOT IN ('Resolved','Closed') AND is_quarantined = 0 THEN 1 ELSE 0 END) as high_sla_risk,
         SUM(CASE WHEN is_quarantined = 1 THEN 1 ELSE 0 END) as quarantined_count,
         SUM(CASE WHEN incident_match_status = 'POSSIBLE_MATCH' THEN 1 ELSE 0 END) as possible_matches,
         SUM(CASE WHEN is_quarantined = 0 THEN 1 ELSE 0 END) as sla_eval_cnt,
         SUM(CASE WHEN is_quarantined = 0 AND ((status IN ('Resolved','Closed') AND (resolution_date IS NULL OR julianday(resolution_date) - julianday(submission_date) <= sla_days)) OR (status NOT IN ('Resolved','Closed') AND julianday('now') - julianday(submission_date) <= sla_days)) THEN 1 ELSE 0 END) as within_sla,
         MIN(submission_date) as min_date,
         MAX(submission_date) as max_date
       FROM grievances`
    )
    .get(todayIso, todayIso) as Record<string, number | string | null>;

  const incCountRow = db.prepare("SELECT COUNT(*) as cnt FROM incidents").get() as { cnt: number };

  const byDept = db
    .prepare(
      `SELECT d.department_id, d.department_name,
              COUNT(g.grievance_id) as total,
              SUM(CASE WHEN g.status NOT IN ('Resolved','Closed') AND g.is_quarantined = 0 THEN 1 ELSE 0 END) as open_count,
              SUM(CASE WHEN g.status IN ('Resolved','Closed') THEN 1 ELSE 0 END) as resolved_count,
              SUM(CASE WHEN g.sla_risk_level = 'HIGH' AND g.status NOT IN ('Resolved','Closed') AND g.is_quarantined = 0 THEN 1 ELSE 0 END) as high_sla_risk,
              SUM(CASE WHEN g.status NOT IN ('Resolved','Closed') AND g.is_quarantined = 0 AND julianday('now') - julianday(g.submission_date) > g.sla_days THEN 1 ELSE 0 END) as sla_breached,
              ROUND(COALESCE(AVG(CASE WHEN g.status IN ('Resolved','Closed') AND g.resolution_date IS NOT NULL AND g.resolution_date != '' THEN MAX(0, julianday(g.resolution_date) - julianday(g.submission_date)) ELSE NULL END), 0), 1) as avg_resolution_days,
              ROUND(CASE WHEN COUNT(g.grievance_id) > 0 THEN 100.0 * SUM(CASE WHEN (g.status IN ('Resolved','Closed') AND (g.resolution_date IS NULL OR julianday(g.resolution_date) - julianday(g.submission_date) <= g.sla_days)) OR (g.status NOT IN ('Resolved','Closed') AND julianday('now') - julianday(g.submission_date) <= g.sla_days) THEN 1 ELSE 0 END) / COUNT(g.grievance_id) ELSE 100 END, 1) as sla_compliance_pct
       FROM departments d
       LEFT JOIN grievances g ON d.department_id = g.department_id
       GROUP BY d.department_id, d.department_name
       ORDER BY open_count DESC, d.department_id ASC`
    )
    .all() as AdminAnalyticsPayload["byDept"];

  const byStatus = db
    .prepare("SELECT status, COUNT(*) as count FROM grievances GROUP BY status ORDER BY count DESC")
    .all() as AdminAnalyticsPayload["byStatus"];

  const byTaluka = db
    .prepare(
      `SELECT broad_location_taluka as taluka,
              COUNT(*) as total,
              SUM(CASE WHEN status NOT IN ('Resolved','Closed') AND is_quarantined = 0 THEN 1 ELSE 0 END) as open_count,
              SUM(CASE WHEN status IN ('Resolved','Closed') THEN 1 ELSE 0 END) as resolved_count,
              SUM(CASE WHEN status NOT IN ('Resolved','Closed') AND is_quarantined = 0 AND julianday('now') - julianday(submission_date) > sla_days THEN 1 ELSE 0 END) as sla_breached,
              ROUND(CASE WHEN COUNT(*) > 0 THEN 100.0 * SUM(CASE WHEN (status IN ('Resolved','Closed') AND (resolution_date IS NULL OR julianday(resolution_date) - julianday(submission_date) <= sla_days)) OR (status NOT IN ('Resolved','Closed') AND julianday('now') - julianday(submission_date) <= sla_days) THEN 1 ELSE 0 END) / COUNT(*) ELSE 100 END, 1) as sla_compliance_pct
       FROM grievances
       WHERE broad_location_taluka != ''
       GROUP BY broad_location_taluka
       ORDER BY total DESC
       LIMIT 10`
    )
    .all() as AdminAnalyticsPayload["byTaluka"];

  const aiStats = db
    .prepare(
      `SELECT
         COUNT(*) as total_runs,
         COUNT(DISTINCT trace_id) as total_traces,
         SUM(CASE WHEN outcome = 'AUTO_ACTION' THEN 1 ELSE 0 END) as auto_actions,
         SUM(CASE WHEN outcome = 'HUMAN_REVIEW' THEN 1 ELSE 0 END) as human_holds,
         SUM(CASE WHEN outcome = 'QUARANTINED' THEN 1 ELSE 0 END) as spam_quarantines
       FROM agent_runs`
    )
    .get() as Record<string, number>;

  const routingBreakdown = db
    .prepare(
      `SELECT routing_mode, COUNT(*) as count
       FROM grievances
       GROUP BY routing_mode
       ORDER BY count DESC`
    )
    .all() as AdminAnalyticsPayload["routingBreakdown"];

  const intakeRows = db
    .prepare(
      `SELECT substr(submission_date, 1, 7) as month, COUNT(*) as intake_count
       FROM grievances
       WHERE length(submission_date) >= 7
       GROUP BY substr(submission_date, 1, 7)
       ORDER BY month ASC`
    )
    .all() as Array<{ month: string; intake_count: number }>;

  const resolvedRows = db
    .prepare(
      `SELECT substr(resolution_date, 1, 7) as month, COUNT(*) as resolved_count
       FROM grievances
       WHERE resolution_date IS NOT NULL AND length(resolution_date) >= 7
       GROUP BY substr(resolution_date, 1, 7)
       ORDER BY month ASC`
    )
    .all() as Array<{ month: string; resolved_count: number }>;

  const monthMap = new Map<string, { month: string; intake: number; resolved: number }>();
  for (const r of intakeRows) {
    monthMap.set(r.month, { month: r.month, intake: Number(r.intake_count), resolved: 0 });
  }
  for (const r of resolvedRows) {
    const existing = monthMap.get(r.month) ?? { month: r.month, intake: 0, resolved: 0 };
    existing.resolved = Number(r.resolved_count);
    monthMap.set(r.month, existing);
  }
  const allTrends = Array.from(monthMap.values()).sort((a, b) => a.month.localeCompare(b.month));
  const trends =
    rangeMonths === "all" ? allTrends : allTrends.slice(-Math.max(1, Number(rangeMonths) || 12));

  const urgentRows = db
    .prepare(
      `SELECT g.grievance_id, g.subcategory, g.department_id, d.department_name,
              g.status, g.priority, g.sla_risk_level, g.sensitive, g.identity_hiding,
              g.incident_match_status, g.submission_date, g.broad_location_taluka
       FROM grievances g
       LEFT JOIN departments d ON g.department_id = d.department_id
       WHERE g.status NOT IN ('Resolved','Closed')
         AND g.is_quarantined = 0
         AND (g.sla_risk_level = 'HIGH' OR g.sensitive = 1 OR g.status = 'Disputed' OR g.incident_match_status = 'POSSIBLE_MATCH')
       ORDER BY
         CASE g.priority WHEN 'CRITICAL' THEN 1 WHEN 'HIGH' THEN 2 WHEN 'MEDIUM' THEN 3 ELSE 4 END,
         g.submission_date DESC
       LIMIT 8`
    )
    .all() as Record<string, unknown>[];

  const urgentReview: AdminAnalyticsPayload["urgentReview"] = urgentRows.map((r) => ({
    grievance_id: String(r.grievance_id),
    subcategory: String(r.subcategory),
    department_id: String(r.department_id),
    department_name: String(r.department_name ?? r.department_id),
    status: String(r.status),
    priority: String(r.priority) as PriorityLevel,
    sla_risk_level: String(r.sla_risk_level ?? "LOW"),
    sensitive: Boolean(r.sensitive),
    identity_hiding: Boolean(r.identity_hiding),
    incident_match_status: String(r.incident_match_status ?? "NONE"),
    submission_date: String(r.submission_date),
    broad_location_taluka: String(r.broad_location_taluka ?? ""),
  }));

  const woRow = db
    .prepare(
      `SELECT COUNT(*) as cnt,
              SUM(CASE WHEN status != 'COMPLETED' THEN 1 ELSE 0 END) as pending_cnt
       FROM mock_work_orders`
    )
    .get() as { cnt: number; pending_cnt: number | null };
  const notifRow = db.prepare("SELECT COUNT(*) as cnt FROM mock_notifications").get() as { cnt: number };
  const byPriority = db
    .prepare(
      "SELECT priority, COUNT(*) as count FROM grievances GROUP BY priority ORDER BY CASE priority WHEN 'CRITICAL' THEN 1 WHEN 'HIGH' THEN 2 WHEN 'MEDIUM' THEN 3 ELSE 4 END"
    )
    .all() as AdminAnalyticsPayload["byPriority"];

  const recentAudit = db
    .prepare(
      `SELECT event_id, grievance_id, actor_type, actor_role, actor_name, action, explanation, created_at
       FROM audit_events
       ORDER BY created_at DESC
       LIMIT 20`
    )
    .all() as AdminAnalyticsPayload["recentAudit"];

  const officerCountsRow = db
    .prepare(
      `SELECT
         SUM(CASE WHEN is_active = 1 AND role IN ('DEPT_OFFICER','CATEGORY_OFFICER') THEN 1 ELSE 0 END) as active_officers,
         SUM(CASE WHEN is_active = 1 AND role = 'CATEGORY_OFFICER' THEN 1 ELSE 0 END) as active_cat_officers,
         SUM(CASE WHEN is_active = 1 AND role = 'DEPT_OFFICER' THEN 1 ELSE 0 END) as active_dept_officers
       FROM users`
    )
    .get() as Record<string, number | null>;
  const pendingLeavesRow = db
    .prepare("SELECT COUNT(*) as cnt FROM officer_leave_requests WHERE status = 'Pending'")
    .get() as { cnt: number };
  const pendingReassignRow = db
    .prepare(
      `SELECT
         (SELECT COUNT(*) FROM complaint_reassignments WHERE status = 'Pending') +
         (SELECT COUNT(*) FROM internal_requests WHERE category = 'Complaint Reassignment' AND status IN ('Pending','In Progress')) as cnt`
    )
    .get() as { cnt: number };

  const totalG = Number(summaryRow?.total_grievances ?? 0);
  const resolvedG = Number(summaryRow?.resolved_grievances ?? 0);
  const slaEvalCnt = Number(summaryRow?.sla_eval_cnt ?? 0);
  const withinSlaCnt = Number(summaryRow?.within_sla ?? 0);
  const computedSlaPct = slaEvalCnt > 0 ? Math.round((withinSlaCnt / slaEvalCnt) * 1000) / 10 : 100;

  return {
    ok: true,
    summary: {
      totalGrievances: totalG,
      openGrievances: Number(summaryRow?.open_grievances ?? 0),
      resolvedGrievances: resolvedG,
      receivedToday: Number(summaryRow?.received_today ?? 0),
      resolvedToday: Number(summaryRow?.resolved_today ?? 0),
      inProgress: Number(summaryRow?.in_progress ?? 0),
      criticalCount: Number(summaryRow?.critical_count ?? 0),
      slaBreached: Number(summaryRow?.sla_breached ?? 0),
      avgResolutionDays: Math.round(Number(summaryRow?.avg_res_days ?? 0) * 10) / 10,
      resolutionRatePct: totalG > 0 ? Math.round((resolvedG / totalG) * 100) : 0,
      pendingWorkOrders: Number(woRow?.pending_cnt ?? 0),
      humanReviewHolds: Number(summaryRow?.human_review_holds ?? 0),
      highSlaRisk: Number(summaryRow?.high_sla_risk ?? 0),
      quarantinedCount: Number(summaryRow?.quarantined_count ?? 0),
      possibleMatches: Number(summaryRow?.possible_matches ?? 0),
      activeIncidents: Number(incCountRow?.cnt ?? 0),
      workOrdersCount: Number(woRow?.cnt ?? 0),
      notificationsCount: Number(notifRow?.cnt ?? 0),
      minDate: String(summaryRow?.min_date ?? ""),
      maxDate: String(summaryRow?.max_date ?? ""),
      activeOfficers: Number(officerCountsRow?.active_officers ?? 0),
      activeGrievanceOfficers: Number(officerCountsRow?.active_cat_officers ?? 0),
      activeDeptOfficers: Number(officerCountsRow?.active_dept_officers ?? 0),
      slaCompliancePct: computedSlaPct,
      pendingLeaveRequests: Number(pendingLeavesRow?.cnt ?? 0),
      pendingReassignments: Number(pendingReassignRow?.cnt ?? 0),
    },
    byPriority,
    byDept,
    byStatus,
    byTaluka,
    trends,
    routingBreakdown,
    urgentReview,
    aiStats: {
      totalRuns: Number(aiStats?.total_runs ?? 0),
      totalTraces: Number(aiStats?.total_traces ?? 0),
      autoActions: Number(aiStats?.auto_actions ?? 0),
      humanHolds: Number(aiStats?.human_holds ?? 0),
      spamQuarantines: Number(aiStats?.spam_quarantines ?? 0),
    },
    recentAudit,
  };
}

export function getAdminOperationsData(
  session: SessionContext,
  kind: "work_orders" | "notifications" | "traces" | "audit" | "system_audit" | "security",
  page = 1,
  pageSize = 15,
  filters?: { q?: string; action?: string; actorRole?: string; module?: string; actor?: string; dateFrom?: string; dateTo?: string }
) {
  if (session.role !== "ADMIN") {
    return {
      ok: false as const,
      error: "Forbidden: explicit Admin role required.",
      httpStatus: 403 as const,
    };
  }

  const db = getDb();
  const safePage = Math.max(1, page);
  const safeSize = Math.min(50, Math.max(1, pageSize));
  const offset = (safePage - 1) * safeSize;

  if (kind === "work_orders") {
    const total = Number(
      (db.prepare("SELECT COUNT(*) as cnt FROM mock_work_orders").get() as { cnt: number }).cnt
    );
    const items = db
      .prepare(
        `SELECT w.work_order_id, w.grievance_id, w.department_id, d.department_name,
                w.title, w.status, w.actor, w.created_at
         FROM mock_work_orders w
         LEFT JOIN departments d ON w.department_id = d.department_id
         ORDER BY w.created_at DESC
         LIMIT ? OFFSET ?`
      )
      .all(safeSize, offset) as Record<string, unknown>[];
    return { ok: true as const, kind, items, total, page: safePage, pageSize: safeSize };
  }

  if (kind === "notifications") {
    const total = Number(
      (db.prepare("SELECT COUNT(*) as cnt FROM mock_notifications").get() as { cnt: number }).cnt
    );
    const items = db
      .prepare(
        `SELECT notification_id, grievance_id, channel, recipient_demo, message, created_at
         FROM mock_notifications
         ORDER BY created_at DESC
         LIMIT ? OFFSET ?`
      )
      .all(safeSize, offset) as Record<string, unknown>[];
    return { ok: true as const, kind, items, total, page: safePage, pageSize: safeSize };
  }

  if (kind === "audit") {
    const conds: string[] = [];
    const params: (string | number)[] = [];
    if (filters?.q?.trim()) {
      const term = `%${filters.q.trim()}%`;
      conds.push("(grievance_id LIKE ? OR actor_name LIKE ? OR action LIKE ? OR explanation LIKE ?)");
      params.push(term, term, term, term);
    }
    if (filters?.action && filters.action !== "ALL") {
      conds.push("action = ?");
      params.push(filters.action);
    }
    if (filters?.actor?.trim()) {
      conds.push("actor_name LIKE ?");
      params.push(`%${filters.actor.trim()}%`);
    }
    if (filters?.dateFrom) {
      conds.push("substr(created_at, 1, 10) >= ?");
      params.push(filters.dateFrom);
    }
    if (filters?.dateTo) {
      conds.push("substr(created_at, 1, 10) <= ?");
      params.push(filters.dateTo);
    }
    if (filters?.actorRole && filters.actorRole !== "ALL") {
      conds.push("actor_role = ?");
      params.push(filters.actorRole);
    }
    const where = conds.length > 0 ? `WHERE ${conds.join(" AND ")}` : "";
    const total = Number(
      (db.prepare(`SELECT COUNT(*) as cnt FROM audit_events ${where}`).get(...params) as { cnt: number }).cnt
    );
    const items = db
      .prepare(
        `SELECT event_id, grievance_id, actor_type, actor_role, actor_name, action, explanation, policy_rationale, created_at
         FROM audit_events
         ${where}
         ORDER BY created_at DESC
         LIMIT ? OFFSET ?`
      )
      .all(...params, safeSize, offset) as Record<string, unknown>[];
    return { ok: true as const, kind, items, total, page: safePage, pageSize: safeSize };
  }

  if (kind === "system_audit" || kind === "security") {
    const conds: string[] = [];
    const params: (string | number)[] = [];
    if (filters?.q?.trim()) {
      const term = `%${filters.q.trim()}%`;
      conds.push("(target_id LIKE ? OR actor_name LIKE ? OR action LIKE ? OR reason LIKE ? OR module LIKE ?)");
      params.push(term, term, term, term, term);
    }
    if (kind === "security") {
      conds.push(
        "module IN ('SECURITY_AUTH', 'PORTAL_SUPERVISION', 'OFFICER_ACCOUNTS', 'USER_MODERATION', 'USER_VERIFICATION')"
      );
    }
    if (filters?.module && filters.module !== "ALL") {
      conds.push("module = ?");
      params.push(filters.module);
    }
    if (filters?.action && filters.action !== "ALL") {
      conds.push("action = ?");
      params.push(filters.action);
    }
    if (filters?.actor?.trim()) {
      conds.push("(actor_name LIKE ? OR actor_user_id LIKE ?)");
      params.push(`%${filters.actor.trim()}%`, `%${filters.actor.trim()}%`);
    }
    if (filters?.dateFrom) {
      conds.push("substr(created_at, 1, 10) >= ?");
      params.push(filters.dateFrom);
    }
    if (filters?.dateTo) {
      conds.push("substr(created_at, 1, 10) <= ?");
      params.push(filters.dateTo);
    }
    const where = conds.length > 0 ? `WHERE ${conds.join(" AND ")}` : "";
    const total = Number(
      (db.prepare(`SELECT COUNT(*) as cnt FROM system_audit_events ${where}`).get(...params) as { cnt: number }).cnt
    );
    const items = db
      .prepare(
        `SELECT event_id, module, target_id, actor_user_id, actor_role, actor_name, action, reason, details_json, created_at
         FROM system_audit_events
         ${where}
         ORDER BY created_at DESC
         LIMIT ? OFFSET ?`
      )
      .all(...params, safeSize, offset) as Record<string, unknown>[];
    return { ok: true as const, kind, items, total, page: safePage, pageSize: safeSize };
  }

  const total = Number(
    (db.prepare("SELECT COUNT(DISTINCT trace_id) as cnt FROM agent_runs").get() as { cnt: number }).cnt
  );
  const items = db
    .prepare(
      `SELECT trace_id, grievance_id, COUNT(*) as steps, SUM(duration_ms) as total_duration_ms,
              MAX(created_at) as created_at,
              MAX(CASE WHEN agent_name = 'POLICY_GATE_AGENT' THEN routing_decision ELSE NULL END) as routing_decision
       FROM agent_runs
       GROUP BY trace_id, grievance_id
       ORDER BY MAX(created_at) DESC
       LIMIT ? OFFSET ?`
    )
    .all(safeSize, offset) as Record<string, unknown>[];
  return { ok: true as const, kind, items, total, page: safePage, pageSize: safeSize };
}

export function searchAdminPortal(session: SessionContext, rawQuery: string) {
  if (session.role !== "ADMIN") {
    return {
      ok: false as const,
      error: "Forbidden: explicit Admin role required.",
      httpStatus: 403 as const,
    };
  }
  const q = rawQuery.trim();
  if (!q) {
    return {
      ok: true as const,
      query: "",
      grievances: [],
      departments: [],
      categories: [],
      staff: [],
      incidents: [],
    };
  }
  const db = getDb();
  const term = `%${q}%`;

  const grievances = (
    db
      .prepare(
        `SELECT grievance_id, category_id, subcategory, department_id, status, priority,
                broad_location_taluka, broad_location_locality, sensitive, identity_hiding, submission_date
         FROM grievances
         WHERE grievance_id LIKE ? OR subcategory LIKE ? OR complaint_text LIKE ? OR broad_location_locality LIKE ? OR broad_location_taluka LIKE ?
         ORDER BY submission_date DESC
         LIMIT 6`
      )
      .all(term, term, term, term, term) as Record<string, unknown>[]
  ).map((g) => ({
    grievance_id: String(g.grievance_id),
    subcategory: String(g.subcategory),
    department_id: String(g.department_id),
    status: String(g.status),
    priority: String(g.priority),
    location:
      Boolean(g.sensitive) || Boolean(g.identity_hiding)
        ? `${String(g.broad_location_taluka)} (Protected Locality)`
        : `${String(g.broad_location_locality)}, ${String(g.broad_location_taluka)}`,
    submission_date: String(g.submission_date),
  }));

  const departments = db
    .prepare(
      `SELECT department_id, department_name, service_scope
       FROM departments
       WHERE department_id LIKE ? OR department_name LIKE ? OR service_scope LIKE ?
       ORDER BY department_id ASC
       LIMIT 6`
    )
    .all(term, term, term) as Array<{ department_id: string; department_name: string; service_scope: string }>;

  const categories = db
    .prepare(
      `SELECT category_id, category, subcategory, responsible_department_id
       FROM categories
       WHERE category_id LIKE ? OR category LIKE ? OR subcategory LIKE ?
       ORDER BY category_id ASC
       LIMIT 6`
    )
    .all(term, term, term) as Array<{
    category_id: string;
    category: string;
    subcategory: string;
    responsible_department_id: string;
  }>;

  const staff = db
    .prepare(
      `SELECT user_id, full_name, role, is_active
       FROM users
       WHERE (user_id LIKE ? OR full_name LIKE ? OR role LIKE ?) AND role != 'CITIZEN'
       ORDER BY user_id ASC
       LIMIT 6`
    )
    .all(term, term, term) as Array<{ user_id: string; full_name: string; role: string; is_active: number }>;

  const incidents = db
    .prepare(
      `SELECT incident_id, title, department_id, taluka, complaint_count, status
       FROM incidents
       WHERE incident_id LIKE ? OR title LIKE ? OR taluka LIKE ? OR locality LIKE ?
       ORDER BY updated_at DESC
       LIMIT 6`
    )
    .all(term, term, term, term) as Array<{
    incident_id: string;
    title: string;
    department_id: string;
    taluka: string;
    complaint_count: number;
    status: string;
  }>;

  return {
    ok: true as const,
    query: q,
    grievances,
    departments,
    categories,
    staff,
    incidents,
  };
}

export interface SupervisedOfficerSummary {
  user_id: string;
  full_name: string;
  email_demo: string;
  role: string;
  is_active: boolean;
  accountStatus?: string;
  createdAt?: string | null;
  departmentIds: string[];
  categoryIds: string[];
  assignedCount: number;
  pendingCount: number;
  resolvedCount: number;
  highSlaRiskCount: number;
  assignedRegion?: string | null;
  designation?: string | null;
  permissions?: OfficerPermissions;
  resolutionRatePct?: number;
  avgResolutionDays?: number;
  slaCompliancePct?: number;
  onLeaveToday?: boolean;
}

interface AggBucket {
  total: number;
  pending: number;
  resolved: number;
  high_sla: number;
  res_days_sum: number;
  res_days_cnt: number;
  within_sla: number;
}

function getOfficerScopeSql(role: string, departmentIds: string[], categoryIds: string[]) {
  if (role === "CATEGORY_OFFICER" && categoryIds.length > 0) {
    return {
      clause: `category_id IN (${categoryIds.map(() => "?").join(",")})`,
      params: categoryIds,
    };
  }
  if (role === "DEPT_OFFICER" && departmentIds.length > 0) {
    return {
      clause: `department_id IN (${departmentIds.map(() => "?").join(",")})`,
      params: departmentIds,
    };
  }
  return { clause: "1=0", params: [] as string[] };
}

export function listSupervisedOfficers(
  session: SessionContext,
  filters?: { q?: string; role?: string; status?: string; departmentId?: string; region?: string }
) {
  if (session.role !== "ADMIN") {
    return { ok: false as const, error: "Forbidden: explicit Admin role required.", httpStatus: 403 as const };
  }
  const db = getDb();
  const users = db
    .prepare(
      `SELECT user_id, full_name, email_demo, role, is_active, account_status, assigned_region, designation, permissions_json, created_at
       FROM users
       WHERE role IN ('DEPT_OFFICER', 'CATEGORY_OFFICER')
       ORDER BY is_active DESC, role ASC, user_id ASC`
    )
    .all() as Array<Record<string, unknown>>;

  const assignments = db
    .prepare("SELECT user_id, department_id, category_id FROM staff_assignments")
    .all() as Array<{ user_id: string; department_id: string | null; category_id: string | null }>;

  const todayIso = new Date().toISOString().slice(0, 10);
  const activeLeaves = db
    .prepare(
      "SELECT officer_user_id FROM officer_leave_requests WHERE status = 'Approved' AND start_date <= ? AND end_date >= ?"
    )
    .all(todayIso, todayIso) as Array<{ officer_user_id: string }>;
  const onLeaveSet = new Set(activeLeaves.map((l) => l.officer_user_id));

  // Single-pass group aggregations by department and by category (eliminates N+1 per-officer table scans)
  const deptAggRows = db
    .prepare(
      `SELECT department_id as k,
              COUNT(*) as total,
              SUM(CASE WHEN status NOT IN ('Resolved','Closed') AND is_quarantined = 0 THEN 1 ELSE 0 END) as pending,
              SUM(CASE WHEN status IN ('Resolved','Closed') THEN 1 ELSE 0 END) as resolved,
              SUM(CASE WHEN sla_risk_level = 'HIGH' AND status NOT IN ('Resolved','Closed') AND is_quarantined = 0 THEN 1 ELSE 0 END) as high_sla,
              SUM(CASE WHEN status IN ('Resolved','Closed') AND resolution_date IS NOT NULL AND resolution_date != '' THEN MAX(0, julianday(resolution_date) - julianday(submission_date)) ELSE 0 END) as res_days_sum,
              SUM(CASE WHEN status IN ('Resolved','Closed') AND resolution_date IS NOT NULL AND resolution_date != '' THEN 1 ELSE 0 END) as res_days_cnt,
              SUM(CASE WHEN (status IN ('Resolved','Closed') AND (resolution_date IS NULL OR julianday(resolution_date) - julianday(submission_date) <= sla_days)) OR (status NOT IN ('Resolved','Closed') AND julianday('now') - julianday(submission_date) <= sla_days) THEN 1 ELSE 0 END) as within_sla
       FROM grievances
       GROUP BY department_id`
    )
    .all() as unknown as Array<{ k: string } & AggBucket>;

  const catAggRows = db
    .prepare(
      `SELECT category_id as k,
              COUNT(*) as total,
              SUM(CASE WHEN status NOT IN ('Resolved','Closed') AND is_quarantined = 0 THEN 1 ELSE 0 END) as pending,
              SUM(CASE WHEN status IN ('Resolved','Closed') THEN 1 ELSE 0 END) as resolved,
              SUM(CASE WHEN sla_risk_level = 'HIGH' AND status NOT IN ('Resolved','Closed') AND is_quarantined = 0 THEN 1 ELSE 0 END) as high_sla,
              SUM(CASE WHEN status IN ('Resolved','Closed') AND resolution_date IS NOT NULL AND resolution_date != '' THEN MAX(0, julianday(resolution_date) - julianday(submission_date)) ELSE 0 END) as res_days_sum,
              SUM(CASE WHEN status IN ('Resolved','Closed') AND resolution_date IS NOT NULL AND resolution_date != '' THEN 1 ELSE 0 END) as res_days_cnt,
              SUM(CASE WHEN (status IN ('Resolved','Closed') AND (resolution_date IS NULL OR julianday(resolution_date) - julianday(submission_date) <= sla_days)) OR (status NOT IN ('Resolved','Closed') AND julianday('now') - julianday(submission_date) <= sla_days) THEN 1 ELSE 0 END) as within_sla
       FROM grievances
       GROUP BY category_id`
    )
    .all() as unknown as Array<{ k: string } & AggBucket>;

  const deptMap = new Map(deptAggRows.map((r) => [String(r.k), r]));
  const catMap = new Map(catAggRows.map((r) => [String(r.k), r]));
  const assignsByUser = new Map<string, { deptIds: string[]; catIds: string[] }>();
  for (const a of assignments) {
    const entry = assignsByUser.get(a.user_id) ?? { deptIds: [], catIds: [] };
    if (a.department_id) entry.deptIds.push(a.department_id);
    if (a.category_id) entry.catIds.push(a.category_id);
    assignsByUser.set(a.user_id, entry);
  }

  const officers: SupervisedOfficerSummary[] = users.map((u) => {
    const uid = String(u.user_id);
    const role = String(u.role);
    const asn = assignsByUser.get(uid) ?? { deptIds: [], catIds: [] };
    const keys = role === "CATEGORY_OFFICER" ? asn.catIds : asn.deptIds;
    const srcMap = role === "CATEGORY_OFFICER" ? catMap : deptMap;

    let total = 0;
    let pending = 0;
    let resolved = 0;
    let highSla = 0;
    let resDaysSum = 0;
    let resDaysCnt = 0;
    let withinSla = 0;
    for (const k of keys) {
      const b = srcMap.get(k);
      if (!b) continue;
      total += Number(b.total ?? 0);
      pending += Number(b.pending ?? 0);
      resolved += Number(b.resolved ?? 0);
      highSla += Number(b.high_sla ?? 0);
      resDaysSum += Number(b.res_days_sum ?? 0);
      resDaysCnt += Number(b.res_days_cnt ?? 0);
      withinSla += Number(b.within_sla ?? 0);
    }

    return {
      assignedRegion: u.assigned_region ? String(u.assigned_region) : null,
      designation: u.designation ? String(u.designation) : null,
      permissions: parseOfficerPermissions(u.permissions_json),
      resolutionRatePct: total > 0 ? Math.round((resolved / total) * 100) : 0,
      avgResolutionDays: resDaysCnt > 0 ? Math.round((resDaysSum / resDaysCnt) * 10) / 10 : 0,
      slaCompliancePct: total > 0 ? Math.round((withinSla / total) * 1000) / 10 : 100,
      onLeaveToday: onLeaveSet.has(uid),
      user_id: uid,
      full_name: String(u.full_name),
      email_demo: String(u.email_demo),
      role,
      is_active: Boolean(u.is_active),
      accountStatus: String(u.account_status ?? (u.is_active ? "Active" : "Inactive")),
      createdAt: u.created_at ? String(u.created_at) : null,
      departmentIds: asn.deptIds,
      categoryIds: asn.catIds,
      assignedCount: total,
      pendingCount: pending,
      resolvedCount: resolved,
      highSlaRiskCount: highSla,
    };
  });

  const filtered = officers.filter((o) => {
    if (filters?.role && filters.role !== "ALL" && o.role !== filters.role) return false;
    if (filters?.status === "ACTIVE" && !o.is_active) return false;
    if (filters?.status === "INACTIVE" && o.is_active) return false;
    if (filters?.departmentId && filters.departmentId !== "ALL" && !o.departmentIds.includes(filters.departmentId)) {
      return false;
    }
    if (filters?.region && filters.region !== "ALL") {
      const reg = (o.assignedRegion ?? "All Talukas").toLowerCase();
      if (!reg.includes("all") && !reg.includes(filters.region.toLowerCase())) return false;
    }
    if (filters?.q?.trim()) {
      const q = filters.q.trim().toLowerCase();
      const match =
        o.full_name.toLowerCase().includes(q) ||
        o.user_id.toLowerCase().includes(q) ||
        o.departmentIds.some((d) => d.toLowerCase().includes(q)) ||
        o.categoryIds.some((c) => c.toLowerCase().includes(q));
      if (!match) return false;
    }
    return true;
  });

  return { ok: true as const, officers: filtered };
}

export function getSupervisedOfficerDetail(session: SessionContext, officerId: string) {
  if (session.role !== "ADMIN") {
    return { ok: false as const, error: "Forbidden: explicit Admin role required.", httpStatus: 403 as const };
  }
  const db = getDb();
  const u = db
    .prepare("SELECT user_id, full_name, email_demo, role, is_active FROM users WHERE user_id = ?")
    .get(officerId) as
    | { user_id: string; full_name: string; email_demo: string; role: string; is_active: number }
    | undefined;

  if (!u || (u.role !== "DEPT_OFFICER" && u.role !== "CATEGORY_OFFICER")) {
    return { ok: false as const, error: "Officer account not found.", httpStatus: 404 as const };
  }

  const userAsns = db
    .prepare("SELECT department_id, category_id FROM staff_assignments WHERE user_id = ?")
    .all(officerId) as Array<{ department_id: string | null; category_id: string | null }>;
  const departmentIds = userAsns.map((a) => a.department_id).filter(Boolean) as string[];
  const categoryIds = userAsns.map((a) => a.category_id).filter(Boolean) as string[];
  const scope = getOfficerScopeSql(u.role, departmentIds, categoryIds);

  const stats = db
    .prepare(
      `SELECT
         COUNT(*) as total,
         SUM(CASE WHEN status NOT IN ('Resolved','Closed') AND is_quarantined = 0 THEN 1 ELSE 0 END) as pending,
         SUM(CASE WHEN status IN ('Resolved','Closed') THEN 1 ELSE 0 END) as resolved,
         SUM(CASE WHEN sla_risk_level = 'HIGH' AND status NOT IN ('Resolved','Closed') AND is_quarantined = 0 THEN 1 ELSE 0 END) as high_sla
       FROM grievances
       WHERE ${scope.clause}`
    )
    .get(...scope.params) as Record<string, number | null>;

  const cases = (
    db
      .prepare(
        `SELECT grievance_id, category_id, subcategory, department_id, status, priority,
                sla_risk_level, broad_location_taluka, broad_location_locality,
                sensitive, identity_hiding, submission_date
         FROM grievances
         WHERE ${scope.clause}
         ORDER BY CASE priority WHEN 'CRITICAL' THEN 1 WHEN 'HIGH' THEN 2 WHEN 'MEDIUM' THEN 3 ELSE 4 END, submission_date DESC
         LIMIT 20`
      )
      .all(...scope.params) as Record<string, unknown>[]
  ).map((g) => ({
    grievance_id: String(g.grievance_id),
    category_id: String(g.category_id),
    subcategory: String(g.subcategory),
    department_id: String(g.department_id),
    status: String(g.status),
    priority: String(g.priority),
    sla_risk_level: String(g.sla_risk_level),
    locality:
      Boolean(g.sensitive) || Boolean(g.identity_hiding)
        ? `${String(g.broad_location_taluka)} (Protected Locality)`
        : `${String(g.broad_location_locality)}, ${String(g.broad_location_taluka)}`,
    sensitive: Boolean(g.sensitive),
    identity_hiding: Boolean(g.identity_hiding),
    submission_date: String(g.submission_date),
  }));

  const recentActivity = db
    .prepare(
      `SELECT event_id, grievance_id, action, explanation, created_at
       FROM audit_events
       WHERE actor_name = ?
       ORDER BY created_at DESC
       LIMIT 10`
    )
    .all(u.full_name) as Array<{
    event_id: string;
    grievance_id: string;
    action: string;
    explanation: string;
    created_at: string;
  }>;

  const statusHistory = (
    db
      .prepare(
        `SELECT event_id, action, actor_name, reason, details_json, created_at
         FROM system_audit_events
         WHERE target_id = ? AND module = 'OFFICER_ACCOUNTS'
         ORDER BY created_at DESC
         LIMIT 15`
      )
      .all(officerId) as Array<Record<string, unknown>>
  ).map((ev) => {
    let details: Record<string, unknown> = {};
    try {
      details = JSON.parse(String(ev.details_json ?? "{}"));
    } catch {
      details = {};
    }
    return {
      event_id: String(ev.event_id),
      action: String(ev.action),
      actor_name: String(ev.actor_name),
      reason: String(ev.reason ?? ""),
      previousStatus: details.previousStatus ? String(details.previousStatus) : null,
      newStatus: details.newStatus ? String(details.newStatus) : null,
      lastWorkingDay: details.lastWorkingDay ? String(details.lastWorkingDay) : null,
      created_at: String(ev.created_at),
    };
  });

  return {
    ok: true as const,
    supervisoryMode: "READ_ONLY" as const,
    officer: {
      user_id: u.user_id,
      full_name: u.full_name,
      email_demo: u.email_demo,
      role: u.role,
      is_active: Boolean(u.is_active),
      departmentIds,
      categoryIds,
      assignedCount: Number(stats?.total ?? 0),
      pendingCount: Number(stats?.pending ?? 0),
      resolvedCount: Number(stats?.resolved ?? 0),
      highSlaRiskCount: Number(stats?.high_sla ?? 0),
    },
    cases,
    recentActivity,
    statusHistory,
  };
}

export function getAdminSlaOverview(session: SessionContext) {
  if (session.role !== "ADMIN") {
    return { ok: false as const, error: "Forbidden: explicit Admin role required.", httpStatus: 403 as const };
  }
  const db = getDb();
  const breached = db
    .prepare(
      `SELECT g.grievance_id, g.subcategory, g.department_id, g.status, g.priority, g.sla_days, g.submission_date,
              ROUND(julianday('now') - julianday(g.submission_date), 1) as age_days
       FROM grievances g
       WHERE g.status NOT IN ('Resolved','Closed') AND g.is_quarantined = 0
         AND julianday('now') - julianday(g.submission_date) > g.sla_days
       ORDER BY age_days DESC
       LIMIT 20`
    )
    .all() as Record<string, unknown>[];

  const atRisk = db
    .prepare(
      `SELECT g.grievance_id, g.subcategory, g.department_id, g.status, g.priority, g.sla_days, g.sla_risk_score, g.submission_date
       FROM grievances g
       WHERE g.sla_risk_level = 'HIGH' AND g.status NOT IN ('Resolved','Closed') AND g.is_quarantined = 0
       ORDER BY g.sla_risk_score DESC, g.submission_date ASC
       LIMIT 20`
    )
    .all() as Record<string, unknown>[];

  const escalations = db
    .prepare(
      `SELECT grievance_id, subcategory, department_id, status, priority, submission_date
       FROM grievances
       WHERE status IN ('Grievance Officer Review', 'Disputed', 'Reopened')
       ORDER BY submission_date DESC
       LIMIT 15`
    )
    .all() as Record<string, unknown>[];

  const deptCompliance = db
    .prepare(
      `SELECT d.department_id, d.department_name,
              COUNT(g.grievance_id) as total,
              SUM(CASE WHEN g.status NOT IN ('Resolved','Closed') AND g.is_quarantined = 0 AND julianday('now') - julianday(g.submission_date) > g.sla_days THEN 1 ELSE 0 END) as breached,
              SUM(CASE WHEN g.sla_risk_level = 'HIGH' AND g.status NOT IN ('Resolved','Closed') AND g.is_quarantined = 0 THEN 1 ELSE 0 END) as high_risk,
              SUM(CASE WHEN g.status IN ('Resolved','Closed') THEN 1 ELSE 0 END) as resolved
       FROM departments d
       LEFT JOIN grievances g ON d.department_id = g.department_id
       GROUP BY d.department_id, d.department_name
       ORDER BY breached DESC, high_risk DESC`
    )
    .all() as Record<string, unknown>[];

  return {
    ok: true as const,
    breached,
    atRisk,
    escalations,
    deptCompliance,
  };
}
