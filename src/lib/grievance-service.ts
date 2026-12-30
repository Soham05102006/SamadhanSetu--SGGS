import path from "node:path";
import crypto from "node:crypto";
import {
  canAccessGrievance,
  canPerformAction,
  getEffectiveCatScope,
  getEffectiveDeptScope,
  getEffectiveOfficerPermissions,
  isStaffRole,
  type WorkflowAction,
} from "./auth";
import type { DbClient } from "./db";
import { getDb } from "./db";
import { getSupportedCities, isWithinSupportedCityBounds } from "./city-service";
import { detectNandedWard } from "./nanded-gis";
import {
  enqueueCitizenStatusNotification,
  type NotificationEventType,
} from "./notification-service";
import { getCachedAsync, getCachedSWR, invalidateAllOperationalCaches } from "./server-cache";
import {
  buildCategoryOfficerOwnershipClause,
  pickBalancedCategoryOfficer,
  rebalanceCategoryOfficerComplaints,
} from "./category-assignment";
import { checkIncompleteRequiredTasks, getCitizenGrievanceTasksSummary } from "./task-dependency-service";
import { handleDisputeOrReopenEscalation } from "./escalation-service";
import { triggerLightweightCivicDetection } from "./ai-civic-updates-service";
import { GRIEVANCE_UPLOADS_BUCKET, uploadStorageObject } from "./supabase";
import { runSixAgentPipeline } from "./agents";
import { refreshHotspotsForGrievance } from "./hotspots/hotspot-engine";
import { ensureWorkPhotosTable } from "./work-photo-service";
import { buildTraceLinks } from "./observability";
import { previewTriage, SAMPLE_TALUKAS } from "./triage";
import { recordWorkflowDecisionForLearning } from "./ai-decision-service";
import type {
  AgentRunRecord,
  AttachmentRecord,
  AuditEventRecord,
  CategoryRecord,
  DepartmentRecord,
  GrievanceRecord,
  IncidentRecord,
  InfoRequestRecord,
  MockNotificationRecord,
  MockWorkOrderRecord,
  PriorityLevel,
  SessionContext,
} from "./types";

function parseJsonArray(val: unknown): string[] {
  if (typeof val !== "string") return [];
  try {
    const parsed = JSON.parse(val);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

const IST_DATE_FORMATTER = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Kolkata",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function computeSlaDueDate(submissionDate: string, slaDays: number): string {
  const baseMs = Date.parse(submissionDate);
  if (Number.isNaN(baseMs)) return submissionDate;
  const dueMs = baseMs + Math.max(1, slaDays) * 86400000;
  return IST_DATE_FORMATTER.format(new Date(dueMs));
}

export async function allocateNextGrievanceId(
  db: Pick<Awaited<ReturnType<typeof getDb>>, "prepare">
): Promise<string> {
  try {
    const seqRow = await db
      .prepare("SELECT nextval('grievance_id_seq') AS seq_val")
      .get<{ seq_val: number | string }>();
    const seqNum = Number(seqRow?.seq_val);
    if (!Number.isSafeInteger(seqNum) || seqNum <= 0) {
      throw new Error("Invalid sequence value returned from 'grievance_id_seq'.");
    }
    return `GRV-${String(seqNum).padStart(5, "0")}`;
  } catch (err) {
    const pgCode =
      typeof err === "object" && err !== null && "code" in err
        ? String((err as { code?: unknown }).code)
        : "";
    const msg = err instanceof Error ? err.message : String(err);
    if (pgCode === "42P01" || /grievance_id_seq|does not exist/i.test(msg)) {
      throw new Error(
        "Missing database sequence 'grievance_id_seq'. Apply migration supabase/migrations/20261227_atomic_sequences.sql before creating grievances."
      );
    }
    throw err;
  }
}

function mapGrievance(row: Record<string, unknown>, _maskIdentity = false): GrievanceRecord {
  const identityHiding = Boolean(row.identity_hiding);
  // Enforce identity masking across all views/responses whenever Category Master requires identity_hiding
  const shouldMask = identityHiding;
  return {
    grievance_id: String(row.grievance_id),
    complaint_text: String(row.complaint_text),
    language: String(row.language ?? "en"),
    category_id: String(row.category_id),
    category: String(row.category),
    subcategory: String(row.subcategory),
    department_id: String(row.department_id),
    department_name: row.department_name ? String(row.department_name) : undefined,
    broad_location_taluka: String(row.broad_location_taluka),
    broad_location_locality: String(row.broad_location_locality),
    latitude: typeof row.latitude === "number" ? row.latitude : row.latitude != null ? Number(row.latitude) : null,
    longitude: typeof row.longitude === "number" ? row.longitude : row.longitude != null ? Number(row.longitude) : null,
    resolved_address: row.resolved_address ? String(row.resolved_address) : null,
    ward_name: row.ward_name ? String(row.ward_name) : null,
    location_method: row.location_method ? String(row.location_method) : null,
    location_selected_at: row.location_selected_at ? String(row.location_selected_at) : null,
    submission_date: String(row.submission_date),
    resolution_date: row.resolution_date ? String(row.resolution_date) : null,
    status: String(row.status),
    resolution_text: row.resolution_text ? String(row.resolution_text) : null,
    citizen_feedback: String(row.citizen_feedback ?? "Not yet provided"),
    priority: String(row.priority) as PriorityLevel,
    sla_days: Number(row.sla_days),
    sensitive: Boolean(row.sensitive),
    identity_hiding: identityHiding,
    resolution_actor: String(row.resolution_actor ?? "NOT_RESOLVED"),
    ai_auto_closed: Boolean(row.ai_auto_closed),
    data_origin: String(row.data_origin ?? "CITIZEN_SUBMISSION"),
    incident_id: row.incident_id ? String(row.incident_id) : null,
    incident_match_status:
      row.incident_match_status === "CONFIRMED_GROUP" || row.incident_match_status === "POSSIBLE_MATCH"
        ? row.incident_match_status
        : "NONE",
    incident_match_evidence: parseJsonArray(row.incident_match_evidence_json),
    possible_incident_id: row.possible_incident_id ? String(row.possible_incident_id) : null,
    ai_summary: String(row.ai_summary ?? ""),
    ai_confidence: Number(row.ai_confidence ?? 0.85),
    policy_flags: parseJsonArray(row.policy_flags_json),
    completeness_status: (row.completeness_status === "NEEDS_INFO" ? "NEEDS_INFO" : "COMPLETE"),
    missing_fields: parseJsonArray(row.missing_fields_json),
    citizen_name: shouldMask ? "Protected Identity" : row.citizen_name ? String(row.citizen_name) : null,
    citizen_contact: shouldMask ? "Protected Channel Only" : row.citizen_contact ? String(row.citizen_contact) : null,
    citizen_user_id: row.citizen_user_id ? String(row.citizen_user_id) : null,
    is_quarantined: Boolean(row.is_quarantined),
    trace_id: row.trace_id ? String(row.trace_id) : null,
    sla_risk_level: (row.sla_risk_level === "HIGH" || row.sla_risk_level === "MEDIUM" ? row.sla_risk_level : "LOW"),
    sla_risk_score: Number(row.sla_risk_score ?? 0.1),
    sla_risk_factors: parseJsonArray(row.sla_risk_factors_json),
    routing_mode: String(row.routing_mode ?? "HUMAN_REVIEW"),
    assigned_to_user_id: row.assigned_to_user_id ? String(row.assigned_to_user_id) : null,
    assigned_officer_name: row.assigned_officer_name ? String(row.assigned_officer_name) : null,
    sla_due_date: computeSlaDueDate(String(row.submission_date), Number(row.sla_days) || 5),
    assigned_team: row.assigned_team ? String(row.assigned_team) : null,
    dispute_reason: row.dispute_reason ? String(row.dispute_reason) : null,
    reopen_count: Number(row.reopen_count ?? 0),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

export async function listDepartments(): Promise<DepartmentRecord[]> {
  return getCachedAsync("meta:departments", 300_000, async () => {
    const db = await getDb();
    const rows = await db.prepare("SELECT * FROM departments ORDER BY department_id").all<Record<string, unknown>>();
    return rows.map((r) => ({
      department_id: String(r.department_id),
      department_name: String(r.department_name),
      service_scope: String(r.service_scope),
      jurisdiction_type: String(r.jurisdiction_type),
      jurisdiction_mapping: String(r.jurisdiction_mapping),
      contact_email_demo: String(r.contact_email_demo),
      contact_channel: String(r.contact_channel),
      mock_webhook_id: String(r.mock_webhook_id),
      is_real_contact: Boolean(r.is_real_contact),
      notes: String(r.notes),
      assignment_rule: String(r.assignment_rule ?? "LOAD_BALANCED"),
      escalation_hours: Number(r.escalation_hours ?? 24),
    }));
  });
}

export async function listCategories(): Promise<CategoryRecord[]> {
  return getCachedAsync("meta:categories", 300_000, async () => {
    const db = await getDb();
    const rows = await db.prepare("SELECT * FROM categories ORDER BY category_id").all<Record<string, unknown>>();
    return rows.map((r) => ({
      category_id: String(r.category_id),
      category: String(r.category),
      subcategory: String(r.subcategory),
      responsible_department_id: String(r.responsible_department_id),
      responsible_department: String(r.responsible_department),
      default_assignee: String(r.default_assignee),
      sla_days: Number(r.sla_days),
      sensitive: Boolean(r.sensitive),
      identity_hiding: Boolean(r.identity_hiding),
      default_priority: String(r.default_priority) as PriorityLevel,
      auto_resolution_allowed: Boolean(r.auto_resolution_allowed),
      policy_note: String(r.policy_note),
    }));
  });
}

/**
 * Return strictly aggregate public counts for the homepage statistics band.
 */
export async function getPublicPortalStats(): Promise<{
  totalDepartments: number;
  totalCategories: number;
  totalComplaints: number;
  resolvedComplaints: number;
  processingComplaints: number;
}> {
  return getCachedSWR("meta:public_stats", 120_000, 600_000, async () => {
    const db = await getDb();
    const row = await db
      .prepare(
        `SELECT
           (SELECT COUNT(*) FROM departments) as dept_cnt,
           (SELECT COUNT(*) FROM categories) as cat_cnt,
           COUNT(*) as total,
           SUM(CASE WHEN status IN ('Resolved', 'Closed') THEN 1 ELSE 0 END) as resolved,
           SUM(CASE WHEN status NOT IN ('Resolved', 'Closed') AND is_quarantined = 0 THEN 1 ELSE 0 END) as processing
         FROM grievances`
      )
      .get<{
        dept_cnt: number;
        cat_cnt: number;
        total: number;
        resolved: number | null;
        processing: number | null;
      }>();

    return {
      totalDepartments: Number(row?.dept_cnt ?? 0),
      totalCategories: Number(row?.cat_cnt ?? 0),
      totalComplaints: Number(row?.total ?? 0),
      resolvedComplaints: Number(row?.resolved ?? 0),
      processingComplaints: Number(row?.processing ?? 0),
    };
  });
}

export interface PublicLatestUpdateItem {
  grievance_id: string;
  subcategory: string;
  department_id: string;
  department_name: string;
  taluka: string;
  status: string;
  priority: string;
  submission_date: string;
  sla_days: number;
  sensitive: boolean;
}

/**
 * Return privacy-safe recent grievance status snapshots for the public homepage.
 * Excludes quarantined items and omits citizen PII and sensitive localities.
 */
export async function getPublicLatestUpdates(limit = 5): Promise<PublicLatestUpdateItem[]> {
  return getCachedAsync(`meta:public_latest:${limit}`, 120_000, async () => {
    const db = await getDb();
    const rows = await db
      .prepare(
        `SELECT g.grievance_id, g.subcategory, g.department_id,
                COALESCE(d.department_name, g.department_id) as department_name,
                g.broad_location_taluka, g.status, g.priority,
                g.submission_date, g.sla_days, g.sensitive, g.identity_hiding
         FROM grievances g
         LEFT JOIN departments d ON d.department_id = g.department_id
         WHERE g.is_quarantined = 0
         ORDER BY g.submission_date DESC, g.grievance_id DESC
         LIMIT ?`
      )
      .all<Record<string, unknown>>(limit);

    return rows.map((r) => ({
      grievance_id: String(r.grievance_id),
      subcategory: String(r.subcategory),
      department_id: String(r.department_id),
      department_name: String(r.department_name),
      taluka: String(r.broad_location_taluka),
      status: String(r.status),
      priority: String(r.priority),
      submission_date: String(r.submission_date),
      sla_days: Number(r.sla_days ?? 7),
      sensitive: Boolean(r.sensitive) || Boolean(r.identity_hiding),
    }));
  });
}

export async function listGrievances(
  session: SessionContext,
  filters: {
    status?: string;
    departmentId?: string;
    categoryId?: string;
    priority?: string;
    slaRisk?: string;
    taluka?: string;
    language?: string;
    groupingFilter?: "ALL" | "INDIVIDUAL" | "CONFIRMED_GROUPS" | "POSSIBLE_MATCHES";
    quarantined?: boolean;
    incidentId?: string;
    dateFrom?: string;
    dateTo?: string;
    humanReviewOnly?: boolean;
    search?: string;
    overdueOnly?: boolean;
    wrongRoutedOnly?: boolean;
    sort?: "priority_desc" | "newest" | "oldest" | "longest_pending" | "overdue_first";
    page?: number;
    pageSize?: number;
  }
) {
  // Role scoping (assignment-based)
  const catScope = getEffectiveCatScope(session);
  const deptScope = getEffectiveDeptScope(session);
  const listCacheKey = `queue:list:${session.role}:${session.userId ?? "anon"}:${catScope.join(",")}:${deptScope.join(",")}:${JSON.stringify(filters)}`;

  return getCachedAsync(listCacheKey, 45_000, async () => {
  const db = await getDb();
  const conditions: string[] = [];
  const params: (string | number)[] = [];
  if (session.role === "CATEGORY_OFFICER" && catScope.length > 0 && !filters.wrongRoutedOnly) {
    const owner = buildCategoryOfficerOwnershipClause(session.userId, "g");
    if (session.userId) {
      conditions.push(
        `((g.category_id IN (${catScope.map(() => "?").join(",")}) AND ${owner.clause}) OR g.escalation_owner_user_id = ? OR g.assigned_to_user_id = ?)`
      );
      params.push(...catScope, ...owner.params, session.userId, session.userId);
    } else {
      conditions.push(`g.category_id IN (${catScope.map(() => "?").join(",")})`);
      params.push(...catScope);
      conditions.push(owner.clause);
      params.push(...owner.params);
    }
  } else if (
    (session.role === String.fromCharCode(68, 69, 80, 84, 95, 79, 70, 70, 73, 67, 69, 82)) &&
    deptScope.length > 0 &&
    !filters.wrongRoutedOnly
  ) {
    const ph = deptScope.map(() => "?").join(",");
    if (session.userId) {
      conditions.push(
        `(g.department_id IN (${ph}) OR g.escalation_owner_user_id = ? OR g.assigned_to_user_id = ? OR EXISTS (SELECT 1 FROM grievance_tasks gt_scope WHERE gt_scope.grievance_id = g.grievance_id AND gt_scope.department_id IN (${ph})))`
      );
      params.push(...deptScope, session.userId, session.userId, ...deptScope);
    } else {
      conditions.push(
        `(g.department_id IN (${ph}) OR EXISTS (SELECT 1 FROM grievance_tasks gt_scope WHERE gt_scope.grievance_id = g.grievance_id AND gt_scope.department_id IN (${ph})))`
      );
      params.push(...deptScope, ...deptScope);
    }
  }

  if (filters.wrongRoutedOnly) {
    conditions.push(
      "(g.category_id = 'C028' OR g.subcategory ILIKE '%wrong department%' OR (g.routing_mode = 'HUMAN_REVIEW' AND g.ai_confidence < 0.65))"
    );
  }

  if (filters.quarantined !== undefined) {
    conditions.push("g.is_quarantined = ?");
    params.push(filters.quarantined ? 1 : 0);
  }
  if (filters.status && filters.status !== "ALL") {
    conditions.push("g.status = ?");
    params.push(filters.status);
  }
  if (filters.departmentId && filters.departmentId !== "ALL") {
    conditions.push(
      `(g.department_id = ? OR EXISTS (SELECT 1 FROM grievance_tasks gt_f WHERE gt_f.grievance_id = g.grievance_id AND gt_f.department_id = ?) OR EXISTS (SELECT 1 FROM staff_assignments sa_f WHERE sa_f.department_id = ? AND (sa_f.user_id = g.escalation_owner_user_id OR sa_f.user_id = g.assigned_to_user_id)))`
    );
    params.push(filters.departmentId, filters.departmentId, filters.departmentId);
  }
  if (filters.categoryId && filters.categoryId !== "ALL") {
    conditions.push("g.category_id = ?");
    params.push(filters.categoryId);
  }
  if (filters.priority && filters.priority !== "ALL") {
    conditions.push("g.priority = ?");
    params.push(filters.priority);
  }
  if (filters.slaRisk && filters.slaRisk !== "ALL") {
    conditions.push("g.sla_risk_level = ?");
    params.push(filters.slaRisk);
  }
  if (filters.taluka && filters.taluka !== "ALL") {
    conditions.push("g.broad_location_taluka = ?");
    params.push(filters.taluka);
  }
  if (filters.language && filters.language !== "ALL") {
    conditions.push("g.language = ?");
    params.push(filters.language);
  }
  if (filters.groupingFilter === "INDIVIDUAL") {
    conditions.push("g.incident_id IS NULL AND (g.incident_match_status IS NULL OR g.incident_match_status != 'POSSIBLE_MATCH')");
  } else if (filters.groupingFilter === "CONFIRMED_GROUPS") {
    conditions.push("g.incident_id IS NOT NULL");
  } else if (filters.groupingFilter === "POSSIBLE_MATCHES") {
    conditions.push("g.incident_match_status = 'POSSIBLE_MATCH'");
  }
  if (filters.incidentId) {
    conditions.push("g.incident_id = ?");
    params.push(filters.incidentId);
  }
  if (filters.dateFrom) {
    conditions.push("g.submission_date >= ?");
    params.push(filters.dateFrom);
  }
  if (filters.dateTo) {
    conditions.push("g.submission_date <= ?");
    params.push(filters.dateTo);
  }
  if (filters.humanReviewOnly) {
    conditions.push(
      "(g.sensitive = 1 OR g.identity_hiding = 1 OR g.routing_mode = 'HUMAN_REVIEW' OR g.status IN ('Grievance Officer Review','Disputed'))"
    );
  }
  if (filters.search) {
    conditions.push(
      "(g.grievance_id ILIKE ? OR g.complaint_text ILIKE ? OR g.broad_location_locality ILIKE ? OR g.subcategory ILIKE ?)"
    );
    const term = `%${filters.search}%`;
    params.push(term, term, term, term);
  }

  if (filters.overdueOnly) {
    conditions.push(
      "g.status NOT IN ('Resolved', 'Closed') AND g.is_quarantined = 0 AND (EXTRACT(EPOCH FROM (NOW() - NULLIF(g.submission_date, '')::timestamptz)) / 86400.0) > g.sla_days"
    );
  }
  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
  const page = Math.max(1, filters.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, filters.pageSize ?? 20));
  const offset = (page - 1) * pageSize;

  const orderByClause =
    filters.sort === "newest"
      ? "g.submission_date DESC, g.grievance_id DESC"
      : filters.sort === "oldest" || filters.sort === "longest_pending"
        ? "g.submission_date ASC, g.grievance_id ASC"
        : filters.sort === "overdue_first"
          ? "CASE WHEN g.status NOT IN ('Resolved', 'Closed') AND g.is_quarantined = 0 AND (EXTRACT(EPOCH FROM (NOW() - NULLIF(g.submission_date, '')::timestamptz)) / 86400.0) > g.sla_days THEN 0 ELSE 1 END, ((EXTRACT(EPOCH FROM (NOW() - NULLIF(g.submission_date, '')::timestamptz)) / 86400.0) - g.sla_days) DESC, g.grievance_id DESC"
          : "CASE g.priority WHEN 'CRITICAL' THEN 1 WHEN 'HIGH' THEN 2 WHEN 'MEDIUM' THEN 3 ELSE 4 END, g.submission_date DESC, g.grievance_id DESC";

  const maskIdentity = session.role === String.fromCharCode(67, 73, 84, 73, 90, 69, 78);

  // KPI stats & critical queue scoped to role (without status/search filter so KPIs reflect queue health)
  const scopeConds: string[] = [];
  const scopeParams: (string | number)[] = [];
  let scopeKey = "all";
  let catOwnerFilter: { clause: string; params: string[] } | null = null;
  if (session.role === "CATEGORY_OFFICER" && catScope.length > 0) {
    catOwnerFilter = buildCategoryOfficerOwnershipClause(session.userId, "g");
    scopeConds.push(`g.category_id IN (${catScope.map(() => "?").join(",")})`);
    scopeParams.push(...catScope);
    scopeConds.push(catOwnerFilter.clause);
    scopeParams.push(...catOwnerFilter.params);
    scopeKey = `cat:${session.userId ?? "anon"}:${catScope.join(",")}`;
  } else if (
    (session.role === String.fromCharCode(68, 69, 80, 84, 95, 79, 70, 70, 73, 67, 69, 82)) &&
    deptScope.length > 0
  ) {
    const ph = deptScope.map(() => "?").join(",");
    scopeConds.push(
      `(g.department_id IN (${ph}) OR EXISTS (SELECT 1 FROM grievance_tasks gt_kpi WHERE gt_kpi.grievance_id = g.grievance_id AND gt_kpi.department_id IN (${ph})))`
    );
    scopeParams.push(...deptScope, ...deptScope);
    scopeKey = `dept:${deptScope.join(",")}`;
  } else if (session.role === "CITIZEN" && session.userId) {
    scopeKey = `cit:${session.userId}`;
  }
  const scopeWhere = scopeConds.length > 0 ? `WHERE ${scopeConds.join(" AND ")}` : "";
  const criticalScopeConds = [
    ...(session.role === "CATEGORY_OFFICER" && catScope.length > 0
      ? [
          `g.category_id IN (${catScope.map(() => "?").join(",")})`,
          ...(catOwnerFilter ? [catOwnerFilter.clause] : []),
        ]
      : session.role === "DEPT_OFFICER" && deptScope.length > 0
        ? [
            `(g.department_id IN (${deptScope.map(() => "?").join(",")}) OR EXISTS (SELECT 1 FROM grievance_tasks gt_crit WHERE gt_crit.grievance_id = g.grievance_id AND gt_crit.department_id IN (${deptScope.map(() => "?").join(",")})))`,
          ]
        : []),
    "g.is_quarantined = 0",
    "g.status NOT IN ('Resolved', 'Closed')",
    "(g.priority = 'CRITICAL' OR g.sensitive = 1 OR g.status = 'Disputed' OR (g.sla_risk_level = 'HIGH' AND (g.reopen_count > 0 OR g.priority = 'HIGH')))",
  ];

  // Run COUNT, paginated rows, and cached role-scoped KPI/critical queries concurrently
  const [totalRowRes, rows, scopeSummary] = await Promise.all([
    db
      .prepare(`SELECT COUNT(*) as total FROM grievances g ${whereClause}`)
      .get<{ total: number }>(...params),
    db
      .prepare(
        `SELECT g.*, d.department_name, u_assign.full_name as assigned_officer_name
         FROM grievances g
         LEFT JOIN departments d ON g.department_id = d.department_id
         LEFT JOIN users u_assign ON g.assigned_to_user_id = u_assign.user_id
         ${whereClause}
         ORDER BY ${orderByClause}
         LIMIT ? OFFSET ?`
      )
      .all<Record<string, unknown>>(...params, pageSize, offset),
    getCachedAsync(`queue:kpi:${scopeKey}:${maskIdentity ? "m" : "u"}`, 45_000, async () => {
      const [kpiRow, critRows] = await Promise.all([
        db
          .prepare(
            `SELECT
               COUNT(*) as total,
               SUM(CASE WHEN g.status IN ('Submitted', 'Under Operator Review', 'Forwarded to Officer', 'In Progress', 'Needs Info', 'Grievance Officer Review', 'Returned for Correction', 'Disputed', 'Reopened') AND g.is_quarantined = 0 THEN 1 ELSE 0 END) as open_count,
               SUM(CASE WHEN (g.priority = 'CRITICAL' OR g.sensitive = 1) AND g.status NOT IN ('Resolved', 'Closed') AND g.is_quarantined = 0 THEN 1 ELSE 0 END) as critical_sensitive_count,
               SUM(CASE WHEN g.status IN ('Submitted', 'Under Operator Review', 'Forwarded to Officer', 'In Progress') AND g.is_quarantined = 0 AND g.sla_days <= 2 THEN 1 ELSE 0 END) as urgent_sla_count,
               SUM(CASE WHEN g.is_quarantined = 1 THEN 1 ELSE 0 END) as quarantined_count,
               SUM(CASE WHEN g.status = 'In Progress' AND g.is_quarantined = 0 THEN 1 ELSE 0 END) as in_progress_count,
               SUM(CASE WHEN g.status NOT IN ('Resolved', 'Closed') AND g.is_quarantined = 0 AND (EXTRACT(EPOCH FROM (NOW() - NULLIF(g.submission_date, '')::timestamptz)) / 86400.0) > g.sla_days THEN 1 ELSE 0 END) as overdue_count,
               SUM(CASE WHEN g.status = 'Disputed' AND g.is_quarantined = 0 THEN 1 ELSE 0 END) as disputed_count,
               SUM(CASE WHEN g.status = 'Needs Info' AND g.is_quarantined = 0 THEN 1 ELSE 0 END) as needs_info_count,
               SUM(CASE WHEN g.status IN ('Resolved', 'Closed') THEN 1 ELSE 0 END) as resolved_count
             FROM grievances g ${scopeWhere}`
          )
          .get<Record<string, number>>(...scopeParams),
        db
          .prepare(
            `SELECT g.*, d.department_name, u_assign.full_name as assigned_officer_name
             FROM grievances g
             LEFT JOIN departments d ON g.department_id = d.department_id
             LEFT JOIN users u_assign ON g.assigned_to_user_id = u_assign.user_id
             WHERE ${criticalScopeConds.join(" AND ")}
             ORDER BY CASE g.priority WHEN 'CRITICAL' THEN 1 WHEN 'HIGH' THEN 2 WHEN 'MEDIUM' THEN 3 ELSE 4 END, g.sla_risk_score DESC, g.submission_date ASC
             LIMIT 15`
          )
          .all<Record<string, unknown>>(...scopeParams),
      ]);
      return {
        kpi: kpiRow ?? {},
        criticalItems: critRows.map((r) => mapGrievance(r, maskIdentity)),
      };
    }),
  ]);

  const totalRow = totalRowRes ?? { total: 0 };
  const items = rows.map((r) => mapGrievance(r, maskIdentity));
  const { kpi, criticalItems } = scopeSummary;

  return {
    items,
    criticalItems,
    total: totalRow.total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(totalRow.total / pageSize)),
    kpi: {
      total: kpi.total ?? 0,
      open: kpi.open_count ?? 0,
      criticalSensitive: kpi.critical_sensitive_count ?? 0,
      urgentSla: kpi.urgent_sla_count ?? 0,
      quarantined: kpi.quarantined_count ?? 0,
      inProgress: kpi.in_progress_count ?? 0,
      overdue: kpi.overdue_count ?? 0,
      disputed: kpi.disputed_count ?? 0,
      needsInfo: kpi.needs_info_count ?? 0,
      resolved: kpi.resolved_count ?? 0,
    },
  };
  });
}

export async function getQueueBadgeCounts(session: SessionContext): Promise<{
  totalComplaints: number;
  openComplaints: number;
  overdueComplaints: number;
  quarantinedComplaints: number;
  pendingRequests: number;
  unreadMessages: number;
}> {
  const catScope = getEffectiveCatScope(session);
  const deptScope = getEffectiveDeptScope(session);
  const loader = async () => {
    const db = await getDb();
    const scopeConds: string[] = [];
    const scopeParams: string[] = [];
    if (session.role === "CATEGORY_OFFICER" && catScope.length > 0) {
      scopeConds.push(`category_id IN (${catScope.map(() => "?").join(",")})`);
      scopeParams.push(...catScope);
      const owner = buildCategoryOfficerOwnershipClause(session.userId, "");
      scopeConds.push(owner.clause);
      scopeParams.push(...owner.params);
    } else if (session.role === "DEPT_OFFICER" && deptScope.length > 0) {
      const ph = deptScope.map(() => "?").join(",");
      scopeConds.push(
        `(department_id IN (${ph}) OR EXISTS (SELECT 1 FROM grievance_tasks gt_bdg WHERE gt_bdg.grievance_id = grievances.grievance_id AND gt_bdg.department_id IN (${ph})))`
      );
      scopeParams.push(...deptScope, ...deptScope);
    }
    const scopeWhere = scopeConds.length > 0 ? `WHERE ${scopeConds.join(" AND ")}` : "";
    const [row, reqRow, msgRow] = await Promise.all([
      db
        .prepare(
          `SELECT
             COUNT(*) as total,
             SUM(CASE WHEN status IN ('Submitted', 'Under Operator Review', 'Forwarded to Officer', 'In Progress', 'Needs Info', 'Grievance Officer Review', 'Returned for Correction', 'Disputed', 'Reopened') AND is_quarantined = 0 THEN 1 ELSE 0 END) as open_count,
             SUM(CASE WHEN status NOT IN ('Resolved', 'Closed') AND is_quarantined = 0 AND (EXTRACT(EPOCH FROM (NOW() - NULLIF(submission_date, '')::timestamptz)) / 86400.0) > sla_days THEN 1 ELSE 0 END) as overdue_count,
             SUM(CASE WHEN is_quarantined = 1 THEN 1 ELSE 0 END) as quarantined_count
           FROM grievances ${scopeWhere}`
        )
        .get<Record<string, number | null>>(...scopeParams),
      (session.role === "ADMIN"
        ? db
            .prepare(
              "SELECT COUNT(*) as c FROM internal_requests WHERE status IN ('Pending', 'In Progress', 'Responded')"
            )
            .get()
        : db
            .prepare(
              "SELECT COUNT(*) as c FROM internal_requests WHERE status IN ('Pending', 'In Progress', 'Responded') AND (recipient_user_id = ? OR sender_user_id = ?)"
            )
            .get(session.userId ?? "", session.userId ?? "")
      ).catch(() => ({ c: 0 })) as Promise<{ c: number } | undefined>,
      db
        .prepare(
          `SELECT COUNT(*) as c FROM official_communications
           WHERE is_read = 0 AND is_archived = 0
             AND comm_type = 'DIRECT'
             AND (recipient_user_id = ? OR (? = 'ADMIN' AND recipient_user_id IS NULL))`
        )
        .get(session.userId ?? "", session.role)
        .catch(() => ({ c: 0 })) as Promise<{ c: number } | undefined>,
    ]);

    return {
      totalComplaints: Number(row?.total ?? 0),
      openComplaints: Number(row?.open_count ?? 0),
      overdueComplaints: Number(row?.overdue_count ?? 0),
      quarantinedComplaints: Number(row?.quarantined_count ?? 0),
      pendingRequests: Number(reqRow?.c ?? 0),
      unreadMessages: Number(msgRow?.c ?? 0),
    };
  };

  if (session.role === "ADMIN") {
    return getCachedAsync("admin:badge_counts", 30_000, loader);
  }
  const badgeCacheKey = `queue:badges:${session.role}:${session.userId ?? "anon"}:${deptScope.join(",")}:${catScope.join(",")}`;
  return getCachedAsync(badgeCacheKey, 30_000, loader);
}

export async function listCitizenGrievances(
  session: SessionContext,
  filters: { page?: number; pageSize?: number; status?: string }
) {
  if (session.role === "CITIZEN" && (!session.isAuthenticated || !session.userId)) {
    return {
      items: [],
      total: 0,
      page: 1,
      pageSize: Math.min(50, Math.max(1, filters.pageSize ?? 10)),
      totalPages: 1,
    };
  }

  const db = await getDb();
  const ownerId = session.userId || "USR-CITIZEN-01";
  const conditions: string[] = [];
  const params: (string | number)[] = [];

  if (session.role !== "CITIZEN" && ownerId !== "USR-CITIZEN-01") {
    conditions.push("g.citizen_user_id IN (?, 'USR-CITIZEN-01')");
    params.push(ownerId);
  } else {
    conditions.push("g.citizen_user_id = ?");
    params.push(ownerId);
  }

  if (filters.status && filters.status !== "ALL") {
    conditions.push("g.status = ?");
    params.push(filters.status);
  }

  const whereClause = `WHERE ${conditions.join(" AND ")}`;
  const page = Math.max(1, filters.page ?? 1);
  const pageSize = Math.min(50, Math.max(1, filters.pageSize ?? 10));
  const offset = (page - 1) * pageSize;

  return getCachedAsync(
    `citizen:list:${ownerId}:${filters.status ?? "ALL"}:${page}:${pageSize}`,
    25_000,
    async () => {
      const rows = await db
        .prepare(
          `SELECT g.*, d.department_name, u_assign.full_name as assigned_officer_name,
                  COUNT(*) OVER()::int as __total_count
           FROM grievances g
           LEFT JOIN departments d ON g.department_id = d.department_id
           LEFT JOIN users u_assign ON g.assigned_to_user_id = u_assign.user_id
           ${whereClause}
           ORDER BY g.submission_date DESC, g.created_at DESC, g.grievance_id DESC
           LIMIT ? OFFSET ?`
        )
        .all<Record<string, unknown>>(...params, pageSize, offset);

      let total = rows.length > 0 ? Number(rows[0].__total_count ?? rows.length) : 0;
      if (rows.length === 0 && page > 1) {
        const countRow = await db
          .prepare(`SELECT COUNT(*) as total FROM grievances g ${whereClause}`)
          .get<{ total: number }>(...params);
        total = Number(countRow?.total ?? 0);
      }

      return {
        items: rows.map((r) => mapGrievance(r, true)),
        total,
        page,
        pageSize,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      };
    }
  );
}

export async function getGrievanceDetail(
  session: SessionContext,
  grievanceId: string,
  options?: { publicTrack?: boolean }
) {
  const db = await getDb();
  const row = await db
    .prepare(
      `SELECT g.*, d.department_name, u_assign.full_name as assigned_officer_name, d.contact_email_demo, d.mock_webhook_id, d.contact_channel
       FROM grievances g
       LEFT JOIN departments d ON g.department_id = d.department_id
       LEFT JOIN users u_assign ON g.assigned_to_user_id = u_assign.user_id
       WHERE g.grievance_id = ?`
    )
    .get<Record<string, unknown>>(grievanceId);

  if (!row) return null;

  const isPublicLookup = Boolean(options?.publicTrack);
  const grievance = mapGrievance(
    row,
    isPublicLookup || session.role === String.fromCharCode(67, 73, 84, 73, 90, 69, 78)
  );
  if (isPublicLookup && (grievance.sensitive || grievance.identity_hiding)) {
    return { forbidden: true as const };
  }
  if (!isPublicLookup && !canAccessGrievance(session, grievance)) {
    let allowedViaLinkedTask = false;
    if (session.role === "DEPT_OFFICER") {
      const depts = getEffectiveDeptScope(session);
      if (depts.length > 0) {
        const match = await db
          .prepare(
            `SELECT 1 FROM grievance_tasks WHERE grievance_id = ? AND department_id IN (${depts.map(() => "?").join(",")}) LIMIT 1`
          )
          .get(grievanceId, ...depts);
        allowedViaLinkedTask = Boolean(match);
      }
    }
    if (!allowedViaLinkedTask) {
      return { forbidden: true as const };
    }
  }

  if (isPublicLookup) {
    // Public tracking returns status timeline & category metadata only — never citizen PII, complaint text, or exact GPS
    return {
      grievance: {
        ...grievance,
        complaint_text: "Sign in as the complaint owner or authorized officer to view full description.",
        citizen_name: "Protected",
        citizen_contact_masked: "Protected",
        broad_location_locality: "Protected",
        resolved_address: null,
        latitude: null,
        longitude: null,
      },
      attachments: [],
      auditEvents: [],
      infoRequests: [],
      incident: null,
      incidentMembers: [],
      similarCases: [],
      agentRuns: [],
      workOrders: [],
      notifications: [],
    };
  }

  const maskDetail = isPublicLookup || session.role === String.fromCharCode(67, 73, 84, 73, 90, 69, 78);
  return getCachedAsync(
    `detail:${grievanceId}:${maskDetail ? "m" : "u"}`,
    25_000,
    async () => {
      const [
        attachmentRows,
        auditRows,
        infoRows,
        incRow,
        memRows,
        similarRows,
        agentRunRows,
        workOrderRows,
        notifRows,
      ] = await Promise.all([
        db
          .prepare("SELECT * FROM attachments WHERE grievance_id = ? ORDER BY uploaded_at DESC")
          .all<Record<string, unknown>>(grievanceId),
        db
          .prepare("SELECT * FROM audit_events WHERE grievance_id = ? ORDER BY created_at ASC")
          .all<Record<string, unknown>>(grievanceId),
        db
          .prepare("SELECT * FROM info_requests WHERE grievance_id = ? ORDER BY created_at DESC")
          .all<Record<string, unknown>>(grievanceId),
        grievance.incident_id
          ? db
              .prepare("SELECT * FROM incidents WHERE incident_id = ?")
              .get<Record<string, unknown>>(grievance.incident_id)
          : Promise.resolve(undefined),
        grievance.incident_id
          ? db
              .prepare(
                `SELECT * FROM grievances WHERE incident_id = ? AND grievance_id != ? ORDER BY submission_date DESC LIMIT 10`
              )
              .all<Record<string, unknown>>(grievance.incident_id, grievanceId)
          : Promise.resolve([] as Record<string, unknown>[]),
        db
          .prepare(
            `SELECT grievance_id, complaint_text, status, broad_location_taluka, broad_location_locality, submission_date
             FROM grievances
             WHERE category_id = ? AND grievance_id != ? AND is_quarantined = 0 AND sensitive = 0
             ORDER BY CASE WHEN broad_location_taluka = ? THEN 0 ELSE 1 END, submission_date DESC
             LIMIT 5`
          )
          .all<Record<string, unknown>>(
            grievance.category_id,
            grievanceId,
            grievance.broad_location_taluka
          ),
        db
          .prepare("SELECT * FROM agent_runs WHERE grievance_id = ? ORDER BY created_at DESC, step_order ASC")
          .all<Record<string, unknown>>(grievanceId),
        db
          .prepare("SELECT * FROM mock_work_orders WHERE grievance_id = ? ORDER BY created_at DESC")
          .all<Record<string, unknown>>(grievanceId),
        db
          .prepare("SELECT * FROM mock_notifications WHERE grievance_id = ? ORDER BY created_at DESC")
          .all<Record<string, unknown>>(grievanceId),
      ]);

      const attachments = attachmentRows.map(
        (a): AttachmentRecord => ({
          attachment_id: String(a.attachment_id),
          grievance_id: String(a.grievance_id),
          original_name: String(a.original_name),
          stored_name: String(a.stored_name),
          mime_type: String(a.mime_type),
          size_bytes: Number(a.size_bytes),
          storage_path: String(a.storage_path),
          uploaded_at: String(a.uploaded_at),
        })
      );

      const INTERNAL_AUDIT_ACTIONS = new Set([
        "LINKED_TASK_TRANSFERRED",
        "TASK_HANDOFF_LOOP_STOPPED",
        "TASK_LOOP_RESOLVED_BY_SENIOR",
        "HANDOFF_ALERT_REVIEWED",
        "TASK_BLOCK_OVERRIDDEN",
        "ASSIGN_FIELD_TASK",
        "STAFF_TASK_START_WORK",
        "STAFF_TASK_UPDATE_PROGRESS",
        "STAFF_TASK_REPORT_INCOMPLETE",
        "STAFF_TASK_APPROVE_COMPLETION",
        "STAFF_TASK_RETURN_FOR_CORRECTION",
        "STAFF_TASK_CANCEL_TASK",
        "STAFF_EVIDENCE_SUBMITTED",
      ]);

      const auditEvents = auditRows
        .filter((e) => !maskDetail || !INTERNAL_AUDIT_ACTIONS.has(String(e.action)))
        .map(
          (e): AuditEventRecord => ({
            event_id: String(e.event_id),
            grievance_id: String(e.grievance_id),
            actor_type: String(e.actor_type) as AuditEventRecord["actor_type"],
            actor_role: String(e.actor_role),
            actor_name: maskDetail && String(e.actor_type) !== "CITIZEN" ? String(e.actor_role) : String(e.actor_name),
            model_name: e.model_name ? String(e.model_name) : null,
            confidence: e.confidence !== null && e.confidence !== undefined ? Number(e.confidence) : null,
            action: String(e.action),
            explanation: String(e.explanation),
            evidence: maskDetail ? [] : parseJsonArray(e.evidence_json),
            policy_rationale: String(e.policy_rationale ?? ""),
            created_at: String(e.created_at),
          })
        );

      const infoRequests = infoRows.map(
        (ir): InfoRequestRecord => ({
          request_id: String(ir.request_id),
          grievance_id: String(ir.grievance_id),
          requested_by_role: String(ir.requested_by_role),
          requested_by_name: String(ir.requested_by_name),
          question: String(ir.question),
          citizen_response: ir.citizen_response ? String(ir.citizen_response) : null,
          status: ir.status === "ANSWERED" ? "ANSWERED" : "OPEN",
          created_at: String(ir.created_at),
          responded_at: ir.responded_at ? String(ir.responded_at) : null,
        })
      );

      let incident: IncidentRecord | null = null;
      let incidentMembers: GrievanceRecord[] = [];
      if (grievance.incident_id && incRow) {
        incident = {
          incident_id: String(incRow.incident_id),
          title: String(incRow.title),
          category_id: String(incRow.category_id),
          department_id: String(incRow.department_id),
          taluka: String(incRow.taluka),
          locality: String(incRow.locality),
          status: String(incRow.status),
          priority: String(incRow.priority) as PriorityLevel,
          complaint_count: Number(incRow.complaint_count),
          created_at: String(incRow.created_at),
          updated_at: String(incRow.updated_at),
        };
        incidentMembers = memRows.map((m) => mapGrievance(m, true));
      }

      const similarCases = similarRows.map((r) => {
        const sameLoc =
          String(r.broad_location_locality).toLowerCase() ===
          grievance.broad_location_locality.toLowerCase();
        const sameTal = String(r.broad_location_taluka) === grievance.broad_location_taluka;
        return {
          grievance_id: String(r.grievance_id),
          complaint_text: String(r.complaint_text),
          status: String(r.status),
          broad_location_taluka: String(r.broad_location_taluka),
          broad_location_locality: String(r.broad_location_locality),
          submission_date: String(r.submission_date),
          similarityScore: sameLoc ? 0.91 : sameTal ? 0.78 : 0.64,
          similarityReason: sameLoc
            ? `Same category (${grievance.category_id}) & locality (${grievance.broad_location_locality})`
            : sameTal
              ? `Same category (${grievance.category_id}) & taluka (${grievance.broad_location_taluka})`
              : `Same category (${grievance.category_id}) across district history`,
        };
      });

      const agentRuns = agentRunRows.map(
        (ar): AgentRunRecord => ({
          run_id: String(ar.run_id),
          grievance_id: String(ar.grievance_id),
          trace_id: String(ar.trace_id),
          agent_name: String(ar.agent_name),
          step_order: Number(ar.step_order),
          confidence: ar.confidence !== null && ar.confidence !== undefined ? Number(ar.confidence) : null,
          outcome: String(ar.outcome),
          routing_decision: String(ar.routing_decision),
          evidence: parseJsonArray(ar.evidence_json),
          policy_rule: String(ar.policy_rule ?? ""),
          action_taken: ar.action_taken ? String(ar.action_taken) : null,
          duration_ms: Number(ar.duration_ms ?? 0),
          created_at: String(ar.created_at),
        })
      );

      const workOrders = workOrderRows.map(
        (wo): MockWorkOrderRecord => ({
          work_order_id: String(wo.work_order_id),
          grievance_id: String(wo.grievance_id),
          department_id: String(wo.department_id),
          title: String(wo.title),
          status: String(wo.status),
          actor: String(wo.actor),
          idempotency_key: String(wo.idempotency_key),
          created_at: String(wo.created_at),
        })
      );

      const notifications = notifRows
        .filter((n) => !maskDetail || !["STAFF_PORTAL", "DEPT_PORTAL", "SENIOR_ALERT"].includes(String(n.channel)))
        .map(
          (n): MockNotificationRecord => ({
            notification_id: String(n.notification_id),
            grievance_id: String(n.grievance_id),
            channel: String(n.channel),
            recipient_demo: maskDetail ? "Citizen" : String(n.recipient_demo),
            message: String(n.message),
            idempotency_key: String(n.idempotency_key),
            created_at: String(n.created_at),
          })
        );

      const linkedTasksSummary = await getCitizenGrievanceTasksSummary(db, grievanceId);

  const decisionRow = await db
    .prepare(
      `SELECT * FROM policy_decision_records WHERE grievance_id = ? ORDER BY created_at DESC LIMIT 1`
    )
    .get<Record<string, unknown>>(grievanceId)
    .catch(() => null);

  let policyDecision = null;
  if (decisionRow) {
    let explanation: Record<string, unknown> = {};
    try {
      explanation = JSON.parse(String(decisionRow.explanation_json || "{}"));
    } catch {
      explanation = {};
    }
    policyDecision = {
      decision_id: String(decisionRow.decision_id),
      grievance_id: String(decisionRow.grievance_id),
      policy_version_id: String(decisionRow.policy_version_id),
      matched_category_id: String(decisionRow.matched_category_id),
      matched_rule_summary: String(decisionRow.matched_rule_summary ?? ""),
      department_id: String(decisionRow.department_id),
      department_name: String(decisionRow.department_name),
      sla_days: Number(decisionRow.sla_days),
      priority: String(decisionRow.priority),
      confidence: Number(decisionRow.confidence ?? 0),
      locality_rule_used: Boolean(decisionRow.locality_rule_used),
      human_review_required: Boolean(decisionRow.human_review_required),
      human_review_status: String(decisionRow.human_review_status ?? "NOT_REQUIRED"),
      overridden_by_officer: Boolean(decisionRow.overridden_by_officer),
      override_reason: decisionRow.override_reason ? String(decisionRow.override_reason) : null,
      explanation,
      created_at: String(decisionRow.created_at),
    };
  }

  return {
        forbidden: false as const,
        grievance,
        departmentDemo: maskDetail
          ? {
              contact_email_demo: "Protected",
              mock_webhook_id: "Protected",
              contact_channel: "Official Grievance Portal",
            }
          : {
              contact_email_demo: String(row.contact_email_demo ?? ""),
              mock_webhook_id: String(row.mock_webhook_id ?? ""),
              contact_channel: String(row.contact_channel ?? "Mock email + mock webhook"),
            },
        attachments,
        auditEvents,
        infoRequests,
        incident,
        incidentMembers,
        similarCases,
        agentRuns,
        workOrders,
        notifications,
        linkedTasksSummary,
        policyDecision,
        traceInfo: buildTraceLinks(grievance.trace_id),
      };
    }
  );
}

import {
  computeCalendarDueDate,
  resolveEffectivePolicyRule,
  validatePolicyAnswers,
} from "./policy-engine/policy-evaluation";
import { computeWorkingDaySla } from "./policy-engine/sla-engine";
import { getActivePolicySnapshot } from "./policy-engine/policy-version-service";

export class PolicyVersionConflictError extends Error {
  code = "POLICY_VERSION_CHANGED" as const;
  activeVersionId: string;
  clientVersionId: string;
  missingFields: string[];
  invalidFields: Array<{ field_id: string; message: string }>;
  constructor(opts: {
    message: string;
    activeVersionId: string;
    clientVersionId: string;
    missingFields: string[];
    invalidFields: Array<{ field_id: string; message: string }>;
  }) {
    super(opts.message);
    this.activeVersionId = opts.activeVersionId;
    this.clientVersionId = opts.clientVersionId;
    this.missingFields = opts.missingFields;
    this.invalidFields = opts.invalidFields;
  }
}

export class PolicyAnswerValidationError extends Error {
  code = "POLICY_ANSWER_VALIDATION_FAILED" as const;
  missingFields: string[];
  invalidFields: Array<{ field_id: string; message: string }>;
  constructor(opts: {
    message: string;
    missingFields: string[];
    invalidFields: Array<{ field_id: string; message: string }>;
  }) {
    super(opts.message);
    this.missingFields = opts.missingFields;
    this.invalidFields = opts.invalidFields;
  }
}

export async function createConfirmedGrievance(input: {
  complaintText: string;
  language: string;
  taluka: string;
  locality: string;
  categoryId?: string;
  citizenName?: string;
  citizenContact?: string;
  citizenUserId?: string | null;
  submissionDate?: string;
  files?: File[];
  latitude?: number | null;
  longitude?: number | null;
  resolvedAddress?: string | null;
  wardName?: string | null;
  locationMethod?: string | null;
  locationSelectedAt?: string | null;
  clientPolicyVersionId?: string | null;
  answersJson?: Record<string, unknown>;
  skipPolicyFieldValidation?: boolean;
  clientSubmissionId?: string | null;
}) {
  const db = await getDb();
  const nowIso = new Date().toISOString();
  const today = input.submissionDate?.trim() || nowIso.slice(0, 10);
  const clientSubmissionId = input.clientSubmissionId?.trim()
    ? input.clientSubmissionId.trim().slice(0, 128)
    : null;

  if (clientSubmissionId && input.citizenUserId) {
    const existing = await db
      .prepare(
        "SELECT response_json FROM submission_idempotency WHERE citizen_user_id = ? AND client_submission_id = ? LIMIT 1"
      )
      .get<{ response_json: string }>(input.citizenUserId, clientSubmissionId);
    if (existing?.response_json) {
      try {
        return { ...JSON.parse(existing.response_json), deduplicated: true };
      } catch {
        // continue if malformed
      }
    }
  }

  const hasCoords =
    typeof input.latitude === "number" &&
    typeof input.longitude === "number" &&
    Number.isFinite(input.latitude) &&
    Number.isFinite(input.longitude);
  if (hasCoords) {
    const supportedCities = await getSupportedCities();
    if (!isWithinSupportedCityBounds(input.latitude!, input.longitude!, supportedCities)) {
      throw new Error("Selected coordinates are outside supported platform cities.");
    }
  }
  const detectedWard = hasCoords ? detectNandedWard(input.latitude!, input.longitude!) : null;
  const resolvedWardName = input.wardName?.trim() || detectedWard?.wardName || null;

  const triage = await previewTriage({
    complaintText: input.complaintText,
    language: input.language,
    taluka: input.taluka,
    locality: input.locality,
    overrideCategoryId: input.categoryId,
    submissionDate: today,
  });

  // Authoritative server-side active policy validation & enrichment (never trust client policy version or routing)
  const activePolicy = await getActivePolicySnapshot().catch(() => null);
  let activePolicyVersionId: string | null = activePolicy?.version.version_id ?? null;
  let effectiveEvidenceMode = "standard";
  let effectiveEscalationHours = "24|12";
  let matchedLocalRule = false;
  let effectiveHumanReviewRequired = !triage.category.auto_resolution_allowed;
  let normalizedAnswers: Record<string, unknown> = input.answersJson ?? {};
  const workingSla = computeWorkingDaySla({
    slaDays: triage.category.sla_days,
    startDateIso: today,
    escalationHours: effectiveEscalationHours,
  });
  const effectiveDueDate = workingSla.dueDateIso || computeCalendarDueDate(today, triage.category.sla_days);

  if (activePolicy) {
    const resolution = resolveEffectivePolicyRule(
      activePolicy,
      triage.category.category_id,
      triage.taluka
    );
    if (resolution) {
      effectiveEvidenceMode = resolution.evidenceMode;
      effectiveEscalationHours = resolution.escalationHours;
      matchedLocalRule = resolution.matchedLocalRule;
      effectiveHumanReviewRequired = resolution.requireReview;
      const ansCheck = validatePolicyAnswers(
        input.answersJson ?? {},
        resolution.requiredFields,
        activePolicy.fields
      );
      normalizedAnswers = ansCheck.normalizedAnswers;
      if (!input.skipPolicyFieldValidation && !ansCheck.valid) {
        const msg =
          ansCheck.invalidFields[0]?.message ||
          `Please complete required policy fields: ${ansCheck.missingFields.join(", ")}.`;
        if (
          input.clientPolicyVersionId &&
          input.clientPolicyVersionId !== activePolicy.version.version_id
        ) {
          throw new PolicyVersionConflictError({
            message: `Policy updated from ${input.clientPolicyVersionId} to ${activePolicy.version.version_id}. Please review the updated fields below.`,
            activeVersionId: activePolicy.version.version_id,
            clientVersionId: input.clientPolicyVersionId,
            missingFields: ansCheck.missingFields,
            invalidFields: ansCheck.invalidFields,
          });
        }
        throw new PolicyAnswerValidationError({
          message: msg,
          missingFields: ansCheck.missingFields,
          invalidFields: ansCheck.invalidFields,
        });
      }
    }
  }

  // Generate atomic sequential GRV-XXXXX ID via PostgreSQL sequence (initialized by migration)
  const grievanceId = await allocateNextGrievanceId(db);

  const isQuarantined = triage.suspectedSpam ? 1 : 0;
  const status = triage.suspectedSpam
    ? "Quarantined for Review"
    : triage.completenessStatus === "NEEDS_INFO"
      ? "Needs Info"
      : "Submitted";

  let incidentId =
    triage.incidentMatchStatus === "CONFIRMED_GROUP"
      ? triage.matchedIncident?.incident_id ?? null
      : null;

  // Upload attachments to Supabase Storage prior to committing the DB record
  const uploadedFiles: Array<{
    attId: string;
    originalName: string;
    storedName: string;
    mimeType: string;
    sizeBytes: number;
    storagePath: string;
  }> = [];

  if (input.files && input.files.length > 0) {
    if (input.files.length > 5) {
      throw new Error("A maximum of 5 attachments is allowed per complaint.");
    }
    const ALLOWED_MIME = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp", "application/pdf"]);
    for (const file of input.files) {
      if (!file || file.size === 0) continue;
      if (file.size > 8 * 1024 * 1024) {
        throw new Error(`Attachment "${file.name}" exceeds the 8 MB size limit.`);
      }
      const ext = path.extname(file.name).toLowerCase();
      const mimeType = (file.type || "").toLowerCase();
      const hasImageExt = ext === ".jpg" || ext === ".jpeg" || ext === ".png" || ext === ".webp";
      const hasPdfExt = ext === ".pdf";
      if (
        (!hasImageExt && !hasPdfExt && !ALLOWED_MIME.has(mimeType)) ||
        (mimeType && !ALLOWED_MIME.has(mimeType))
      ) {
        throw new Error(`Unsupported attachment format for "${file.name}". Only JPG, JPEG, PNG, WEBP, and PDF are allowed.`);
      }
      const buffer = Buffer.from(await file.arrayBuffer());
      const isJpeg = buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
      const isPng = buffer.length >= 4 && buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
      const isWebp =
        buffer.length >= 12 &&
        buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
        buffer.subarray(8, 12).toString("ascii") === "WEBP";
      const isPdf = buffer.length >= 5 && buffer.subarray(0, 5).toString("ascii") === "%PDF-";

      if (hasPdfExt || mimeType === "application/pdf") {
        if (!isPdf) {
          throw new Error(`Attachment "${file.name}" content does not match its declared PDF file type.`);
        }
      } else if (!isJpeg && !isPng && !isWebp) {
        throw new Error(`Attachment "${file.name}" is not a valid JPG, PNG, or WEBP image.`);
      }

      const effectiveExt = isPdf ? ".pdf" : isJpeg ? ".jpg" : isPng ? ".png" : ".webp";
      const effectiveMime = isPdf
        ? "application/pdf"
        : isJpeg
          ? "image/jpeg"
          : isPng
            ? "image/png"
            : "image/webp";

      const attId = `ATT-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
      const storedName = `${attId}${effectiveExt}`;
      const storageKey = `grievances/${grievanceId}/${storedName}`;
      await uploadStorageObject(GRIEVANCE_UPLOADS_BUCKET, storageKey, buffer, effectiveMime);
      uploadedFiles.push({
        attId,
        originalName: file.name.replace(/[^\w.\- ]/g, "_").slice(0, 120),
        storedName,
        mimeType: effectiveMime,
        sizeBytes: file.size,
        storagePath: storageKey,
      });
    }
  }

  if (uploadedFiles.some((uf) => uf.mimeType.startsWith("image/") || /\.(jpe?g|png|webp)$/i.test(uf.storedName))) {
    await ensureWorkPhotosTable();
  }

  const createdResult = await db.transaction(async (tx) => {
    if (clientSubmissionId && input.citizenUserId) {
      await tx.get(
        "SELECT pg_advisory_xact_lock(hashtext(?)) as locked",
        `${input.citizenUserId}:${clientSubmissionId}`
      );
      const existingInTx = await tx
        .prepare(
          "SELECT response_json FROM submission_idempotency WHERE citizen_user_id = ? AND client_submission_id = ? LIMIT 1"
        )
        .get<{ response_json: string }>(input.citizenUserId, clientSubmissionId);
      if (existingInTx?.response_json) {
        return { ...JSON.parse(existingInTx.response_json), deduplicated: true };
      }
    }

    if (
      !isQuarantined &&
      triage.incidentMatchStatus === "CONFIRMED_GROUP" &&
      !incidentId &&
      triage.possibleMatchGrievanceId
    ) {
      const incCountRow = (await tx
        .prepare("SELECT COUNT(*) as cnt FROM incidents")
        .get<{ cnt: number }>()) ?? { cnt: 0 };
      incidentId = `INC-${String((incCountRow.cnt || 0) + 1).padStart(4, "0")}`;
      await tx
        .prepare(
          `INSERT INTO incidents (
            incident_id, title, category_id, department_id, taluka, locality,
            status, priority, complaint_count, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          incidentId,
          `${triage.category.subcategory} in ${triage.locality} (${triage.taluka})`,
          triage.category.category_id,
          triage.department.department_id,
          triage.taluka,
          triage.locality,
          "Active Cluster",
          triage.priority,
          2,
          nowIso,
          nowIso
        );
      await tx
        .prepare(
          "UPDATE grievances SET incident_id = ?, incident_match_status = 'CONFIRMED_GROUP' WHERE grievance_id = ?"
        )
        .run(incidentId, triage.possibleMatchGrievanceId);
    } else if (incidentId) {
      await tx
        .prepare(
          "UPDATE incidents SET complaint_count = complaint_count + 1, updated_at = ? WHERE incident_id = ?"
        )
        .run(nowIso, incidentId);
    }

    const finalMatchStatus = incidentId
      ? "CONFIRMED_GROUP"
      : triage.incidentMatchStatus === "POSSIBLE_MATCH"
        ? "POSSIBLE_MATCH"
        : "NONE";
    const possibleMatchRef =
      finalMatchStatus === "POSSIBLE_MATCH" ? triage.possibleMatchGrievanceId : null;

    const balancedAssignee = !isQuarantined
      ? await pickBalancedCategoryOfficer(tx, triage.category.category_id)
      : null;

    await tx
      .prepare(
        `INSERT INTO grievances (
          grievance_id, complaint_text, language, category_id, category, subcategory,
          department_id, broad_location_taluka, broad_location_locality,
          submission_date, resolution_date, status, resolution_text, citizen_feedback,
          priority, sla_days, sensitive, identity_hiding, resolution_actor, ai_auto_closed,
          data_origin, incident_id, incident_match_status, incident_match_evidence_json, possible_incident_id,
          ai_summary, ai_confidence, policy_flags_json,
          completeness_status, missing_fields_json, citizen_name, citizen_contact, citizen_user_id,
          assigned_to_user_id,
          latitude, longitude, resolved_address, ward_name, location_method, location_selected_at,
          policy_version_id, answers_json, evidence_mode, escalation_hours, due_date,
          is_quarantined, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, NULL, 'Not yet provided', ?, ?, ?, ?, 'NOT_RESOLVED', 0, 'CITIZEN_SUBMISSION', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        grievanceId,
        input.complaintText.trim(),
        input.language || "en",
        triage.category.category_id,
        triage.category.category,
        triage.category.subcategory,
        triage.department.department_id,
        triage.taluka || "Unspecified",
        triage.locality || "Unspecified",
        today,
        status,
        triage.priority,
        triage.category.sla_days,
        triage.category.sensitive ? 1 : 0,
        triage.category.identity_hiding ? 1 : 0,
        incidentId,
        finalMatchStatus,
        JSON.stringify(triage.incidentMatchEvidence),
        possibleMatchRef,
        triage.aiSummary,
        triage.confidence,
        JSON.stringify(triage.policyFlags),
        triage.completenessStatus,
        JSON.stringify(triage.missingFields),
        triage.category.identity_hiding ? "Protected Citizen" : input.citizenName?.trim() || "Citizen",
        triage.category.identity_hiding ? null : input.citizenContact?.trim() || null,
        input.citizenUserId ?? null,
        balancedAssignee?.userId ?? null,
        hasCoords ? input.latitude! : null,
        hasCoords ? input.longitude! : null,
        input.resolvedAddress?.trim() || null,
        resolvedWardName,
        input.locationMethod?.trim() || (hasCoords ? "MAP_PIN" : null),
        input.locationSelectedAt?.trim() || (hasCoords ? nowIso : null),
        activePolicyVersionId,
        JSON.stringify(normalizedAnswers),
        effectiveEvidenceMode,
        effectiveEscalationHours,
        effectiveDueDate,
        isQuarantined,
        nowIso,
        nowIso
      );

    // Log Citizen Confirmation + AI Triage Audit Events
    await tx
      .prepare(
        `INSERT INTO audit_events (
          event_id, grievance_id, actor_type, actor_role, actor_name,
          model_name, confidence, action, explanation, evidence_json,
          policy_rationale, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        `EVT-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
        grievanceId,
        "AI",
        "TRIAGE_AGENT",
        "SamadhanSetu Triage Engine",
        "multilingual-policy-router-v1",
        triage.confidence,
        isQuarantined ? "QUARANTINED_SUSPECTED_SPAM" : "AI_TRIAGED_AND_ROUTED",
        triage.suspectedSpam
          ? triage.spamReason!
          : `Classified as ${triage.category.category_id} (${triage.category.subcategory}) and routed to ${triage.department.department_name}.${balancedAssignee ? ` Balanced assignment to ${balancedAssignee.fullName} (${balancedAssignee.userId}).` : ""} ${triage.priorityRationale}`,
        JSON.stringify(triage.evidence),
        triage.policyRationale,
        nowIso
      );

    await tx
      .prepare(
        `INSERT INTO audit_events (
          event_id, grievance_id, actor_type, actor_role, actor_name,
          model_name, confidence, action, explanation, evidence_json,
          policy_rationale, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        `EVT-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
        grievanceId,
        "CITIZEN",
        "CITIZEN",
        triage.category.identity_hiding ? "Protected Citizen" : input.citizenName?.trim() || "Citizen",
        null,
        null,
        "CITIZEN_CONFIRMED_SUBMISSION",
        "Citizen reviewed AI-structured classification and confirmed final submission.",
        JSON.stringify([`Language: ${input.language || "en"}`, `Status: ${status}`]),
        "Citizen confirmation required before intake.",
        nowIso
      );

    try {
      await tx.exec("SAVEPOINT pdec_sp");
      await tx
        .prepare(
          `INSERT INTO policy_decision_records (
            decision_id, grievance_id, policy_version_id, matched_category_id,
            matched_rule_summary, department_id, department_name, sla_days, priority,
            confidence, locality_rule_used, human_review_required, human_review_status,
            overridden_by_officer, explanation_json, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`
        )
        .run(
          `PDEC-${crypto.randomUUID().slice(0, 10).toUpperCase()}`,
          grievanceId,
          activePolicyVersionId || "V1",
          triage.category.category_id,
          matchedLocalRule
            ? `Local rule (${triage.taluka || "Unspecified"}) -> ${triage.department.department_id}`
            : `Category default (${triage.category.category_id}) -> ${triage.department.department_id}`,
          triage.department.department_id,
          triage.department.department_name,
          triage.category.sla_days,
          triage.priority,
          triage.confidence,
          matchedLocalRule ? 1 : 0,
          effectiveHumanReviewRequired ? 1 : 0,
          effectiveHumanReviewRequired ? "REQUIRED" : "NOT_REQUIRED",
          JSON.stringify({
            steps: [
              `Evaluated under policy ${activePolicyVersionId || "V1"}`,
              `Matched category ${triage.category.category_id} (${triage.category.subcategory}) with ${(triage.confidence * 100).toFixed(0)}% confidence`,
              matchedLocalRule
                ? `Applied taluka local rule for ${triage.taluka}`
                : `Used category default department ${triage.department.department_id}`,
              `Assigned ${triage.priority} priority and ${triage.category.sla_days} working-day SLA (Due: ${effectiveDueDate})`,
              effectiveHumanReviewRequired
                ? "Mandatory human officer review enforced"
                : "Standard automated routing eligible",
            ],
            localRuleTaluka: matchedLocalRule ? triage.taluka : null,
            escalationHours: effectiveEscalationHours,
            evidenceMode: effectiveEvidenceMode,
          }),
          nowIso
        );
      await tx.exec("RELEASE SAVEPOINT pdec_sp");
    } catch {
      await tx.exec("ROLLBACK TO SAVEPOINT pdec_sp").catch(() => {});
    }

    const savedAttachments: AttachmentRecord[] = [];
    for (const uf of uploadedFiles) {
      await tx
        .prepare(
          `INSERT INTO attachments (
            attachment_id, grievance_id, original_name, stored_name,
            mime_type, size_bytes, storage_path, uploaded_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          uf.attId,
          grievanceId,
          uf.originalName,
          uf.storedName,
          uf.mimeType,
          uf.sizeBytes,
          uf.storagePath,
          nowIso
        );
      if (uf.mimeType.startsWith("image/") || /\.(jpe?g|png|webp)$/i.test(uf.storedName)) {
        await tx
          .prepare(
            `INSERT INTO work_photos (
              photo_id, grievance_id, category, storage_key, original_name, mime_type, size_bytes,
              description, uploaded_by_user_id, uploaded_by_role, uploaded_at, verification_status
            ) VALUES (?, ?, 'BEFORE', ?, ?, ?, ?, ?, ?, 'CITIZEN', ?, 'APPROVED')`
          )
          .run(
            `WPH-${uf.attId.replace(/^ATT-/, "")}`,
            grievanceId,
            uf.storagePath,
            uf.originalName,
            uf.mimeType,
            uf.sizeBytes,
            "Citizen-submitted before-work complaint photograph",
            input.citizenUserId ?? "CITIZEN",
            nowIso
          );
      }

      savedAttachments.push({
        attachment_id: uf.attId,
        grievance_id: grievanceId,
        original_name: uf.originalName,
        stored_name: uf.storedName,
        mime_type: uf.mimeType,
        size_bytes: uf.sizeBytes,
        storage_path: uf.storagePath,
        uploaded_at: nowIso,
      });
    }

    // Run 6-Agent Pipeline within the same transaction client
    const pipeline = await runSixAgentPipeline({
      grievanceId,
      complaintText: input.complaintText,
      language: input.language || "en",
      taluka: triage.taluka,
      locality: triage.locality,
      overrideCategoryId: input.categoryId,
      isQuarantined: Boolean(isQuarantined),
      existingIncidentId: incidentId,
      triageResult: triage,
      dbClient: tx,
    });

    const finalStatusRow = (await tx
      .prepare("SELECT status FROM grievances WHERE grievance_id = ?")
      .get<{ status: string }>(grievanceId)) ?? { status };

    invalidateAllOperationalCaches();
    triggerLightweightCivicDetection();
    const payload = {
      grievanceId,
      status: finalStatusRow.status,
      incidentId,
      traceId: pipeline.traceId,
      routingMode: pipeline.routingMode,
      slaRiskLevel: pipeline.slaRiskLevel,
      triage,
      attachments: savedAttachments,
      deduplicated: false,
    };

    if (clientSubmissionId && input.citizenUserId) {
      await tx
        .prepare(
          `INSERT INTO submission_idempotency (
            citizen_user_id, client_submission_id, grievance_id, response_json, created_at
          ) VALUES (?, ?, ?, ?, ?)
          ON CONFLICT (citizen_user_id, client_submission_id) DO NOTHING`
        )
        .run(
          input.citizenUserId,
          clientSubmissionId,
          grievanceId,
          JSON.stringify(payload),
          nowIso
        );
    }

    invalidateAllOperationalCaches();
    return payload;
  });

  if (createdResult.deduplicated) {
    return createdResult;
  }

  // Trigger non-blocking E6 recurring hotspot refresh
  void refreshHotspotsForGrievance(createdResult.grievanceId);

  // Trigger non-blocking citizen registration confirmation email
  void enqueueCitizenStatusNotification({
    grievanceId: createdResult.grievanceId,
    eventType: "REGISTERED",
    currentStatus: createdResult.status,
    category: `${triage.category.category} — ${triage.category.subcategory}`,
    departmentName: triage.department.department_name,
    summaryMessage: `Your grievance ${createdResult.grievanceId} has been successfully registered and routed to ${triage.department.department_name}.`,
    nextExpectedStep: "Department intake & verification.",
    language: input.language,
    citizenName: input.citizenName,
    citizenEmail: input.citizenContact,
    citizenUserId: input.citizenUserId,
    idempotencyBucket: `registered:${createdResult.grievanceId}`,
  });

  return createdResult;
}

const ALLOWED_TRANSITIONS: Record<string, string[]> = {
  Submitted: [
    "Submitted",
    "Needs Info",
    "Under Operator Review",
    "Forwarded to Officer",
    "In Progress",
    "Grievance Officer Review",
    "Returned for Correction",
    "Quarantined for Review",
  ],
  "Needs Info": [
    "Needs Info",
    "Under Operator Review",
    "In Progress",
    "Grievance Officer Review",
    "Quarantined for Review",
  ],
  "Returned for Correction": [
    "Returned for Correction",
    "Under Operator Review",
    "Needs Info",
    "In Progress",
    "Grievance Officer Review",
    "Quarantined for Review",
  ],
  "Under Operator Review": [
    "Under Operator Review",
    "Forwarded to Officer",
    "Needs Info",
    "Returned for Correction",
    "Grievance Officer Review",
    "Quarantined for Review",
  ],
  "Forwarded to Officer": [
    "Forwarded to Officer",
    "In Progress",
    "Grievance Officer Review",
    "Needs Info",
    "Resolved",
    "Quarantined for Review",
  ],
  "In Progress": [
    "In Progress",
    "Under Operator Review",
    "Grievance Officer Review",
    "Needs Info",
    "Returned for Correction",
    "Resolved",
    "Closed",
    "Quarantined for Review",
  ],
  "Grievance Officer Review": [
    "Grievance Officer Review",
    "In Progress",
    "Needs Info",
    "Returned for Correction",
    "Resolved",
    "Closed",
    "Quarantined for Review",
  ],
  Disputed: ["Disputed", "Grievance Officer Review", "In Progress", "Resolved", "Closed"],
  Reopened: ["Reopened", "Grievance Officer Review", "In Progress", "Resolved", "Closed"],
  Resolved: ["Resolved", "Closed", "Disputed", "Reopened"],
  Closed: ["Closed", "Disputed", "Reopened"],
  "Quarantined for Review": ["Quarantined for Review", "Submitted"],
};

async function logDeniedAudit(
  grievanceId: string,
  session: SessionContext,
  action: string,
  reason: string
) {
  const db = await getDb();
  await db
    .prepare(
      `INSERT INTO audit_events (
        event_id, grievance_id, actor_type, actor_role, actor_name,
        model_name, confidence, action, explanation, evidence_json,
        policy_rationale, created_at
      ) VALUES (?, ?, ?, ?, ?, NULL, NULL, 'ACCESS_DENIED', ?, '[]', 'Server-side RBAC/Policy enforcement', ?)`
    )
    .run(
      `EVT-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
      grievanceId,
      session.role === "CITIZEN" ? "CITIZEN" : "HUMAN",
      session.role,
      session.actorName,
      `Denied ${action}: ${reason}`,
      new Date().toISOString()
    );
}

export async function performWorkflowAction(
  session: SessionContext,
  grievanceId: string,
  payload: {
    action: WorkflowAction;
    note?: string;
    question?: string;
    newStatus?: string;
    newPriority?: PriorityLevel;
    resolutionText?: string;
    targetDepartmentId?: string;
    targetCategoryId?: string;
    assignedUserId?: string;
    assignedTeam?: string;
    rating?: number;
    lat?: number;
    lng?: number;
    resolvedAddress?: string;
    wardName?: string;
    locationMethod?: string;
  }
) {
  const db = await getDb();
  const row = await db
    .prepare("SELECT * FROM grievances WHERE grievance_id = ?")
    .get<Record<string, unknown>>(grievanceId);
  if (!row) return { ok: false as const, error: "Grievance not found.", httpStatus: 404 as const };

  if (!canPerformAction(session.role, payload.action)) {
    const msg = "Forbidden: your role cannot perform this action.";
    await logDeniedAudit(grievanceId, session, payload.action, msg);
    return { ok: false as const, error: msg, httpStatus: 403 as const };
  }

  const grievance = mapGrievance(row, true);
  if (!canAccessGrievance(session, grievance)) {
    let allowedViaLinkedTask = false;
    if (session.role === "DEPT_OFFICER") {
      const depts = getEffectiveDeptScope(session);
      if (depts.length > 0) {
        const match = await db
          .prepare(
            `SELECT 1 FROM grievance_tasks WHERE grievance_id = ? AND department_id IN (${depts.map(() => "?").join(",")}) LIMIT 1`
          )
          .get(grievanceId, ...depts);
        allowedViaLinkedTask = Boolean(match);
      }
    }
    if (!allowedViaLinkedTask) {
      const msg = "Forbidden: grievance outside your department/category scope.";
      await logDeniedAudit(grievanceId, session, payload.action, msg);
      return { ok: false as const, error: msg, httpStatus: 403 as const };
    }
  }

  const nowIso = new Date().toISOString();
  const today = nowIso.slice(0, 10);
  if (session.role !== "ADMIN" && session.role !== "CITIZEN") {
    const perms = await getEffectiveOfficerPermissions(session.userId, session.role);
    const permDenials: Array<[boolean, string]> = [
      [payload.action === "CREATE_MOCK_WORK_ORDER" && !perms.can_create_work_order, "Creating work orders is disabled for your officer permissions."],
      [payload.action === "QUARANTINE_SPAM" && !perms.can_quarantine_spam, "Quarantining suspected spam is disabled for your officer permissions."],
      [payload.action === "REQUEST_INFO" && !perms.can_request_info, "Requesting citizen clarification is disabled for your officer permissions."],
      [payload.action === "FORWARD_TO_CATEGORY_OFFICER" && !perms.can_escalate, "Escalating cases is disabled for your officer permissions."],
      [payload.action === "ASSIGN_OPERATOR_TEAM" && !perms.can_reassign_team, "Team assignment is disabled for your officer permissions."],
      [(payload.action === "RESOLVE" || payload.action === "CLOSE") && session.role === "DEPT_OFFICER" && !perms.can_resolve_routine, "Resolving cases is disabled for your officer permissions."],
    ];
    const denied = permDenials.find(([cond]) => cond);
    if (denied) {
      await logDeniedAudit(grievanceId, session, payload.action, denied[1]);
      return { ok: false as const, error: `Forbidden: ${denied[1]}`, httpStatus: 403 as const };
    }
  }
  let nextStatus = grievance.status;
  let nextDept = grievance.department_id;
  let nextCatId = grievance.category_id;
  let nextCat = grievance.category;
  let nextSubcat = grievance.subcategory;
  let nextSlaDays = grievance.sla_days;
  let nextSensitive = grievance.sensitive ? 1 : 0;
  let nextIdentityHiding = grievance.identity_hiding ? 1 : 0;
  let nextResolution = grievance.resolution_text;
  let nextResolutionDate = grievance.resolution_date;
  let nextResolutionActor = grievance.resolution_actor;
  let nextQuarantined = grievance.is_quarantined ? 1 : 0;
  let nextAssignedUser = grievance.assigned_to_user_id;
  let nextAssignedTeam = grievance.assigned_team;
  let nextPriority = grievance.priority;
  let nextDisputeReason = grievance.dispute_reason;
  let nextReopenCount = grievance.reopen_count;
  let nextCitizenFeedback = grievance.citizen_feedback;
  let explanation = payload.note?.trim() || "";
  let policyRationale = "Human workflow transition.";

  switch (payload.action) {
    case "OPERATOR_REVIEW":
      if (!["Submitted", "Needs Info", "Returned for Correction", "In Progress"].includes(grievance.status)) {
        return { ok: false as const, error: `Cannot mark Operator Review from status ${grievance.status}.`, httpStatus: 400 as const };
      }
      nextStatus = "Under Operator Review";
      explanation = explanation || "Department Officer reviewed completeness, attachments, and suggested routing.";
      break;
    case "FORWARD_TO_OFFICER":
      nextStatus = "Forwarded to Officer";
      explanation = explanation || "Department Officer marked case ready and forwarded to Department Officer.";
      break;
    case "RETURN_FOR_CORRECTION":
      if (!payload.note?.trim()) {
        return {
          ok: false as const,
          error: "Officer note is required when returning a complaint for correction.",
          httpStatus: 400 as const,
        };
      }
      nextStatus = "Returned for Correction";
      explanation = payload.note.trim();
      break;
    case "ACCEPT_CASE":
      nextStatus = "In Progress";
      nextAssignedUser = session.userId ?? nextAssignedUser;
      explanation = explanation || `Department Officer (${session.actorName}) accepted case for department action.`;
      break;
    case "ASSIGN_OPERATOR_TEAM":
      if (!payload.note?.trim()) {
        return {
          ok: false as const,
          error: "Forwarding or assignment note is required.",
          httpStatus: 400 as const,
        };
      }
      if (payload.targetDepartmentId && payload.targetDepartmentId !== grievance.department_id) {
        const dRow = await db
          .prepare("SELECT department_id FROM departments WHERE department_id = ?")
          .get(payload.targetDepartmentId);
        if (!dRow) {
          return { ok: false as const, error: "Invalid targetDepartmentId.", httpStatus: 400 as const };
        }
        nextDept = payload.targetDepartmentId;
      }
      if (payload.assignedUserId) {
        const uRow = await db
          .prepare("SELECT user_id, full_name, is_active FROM users WHERE user_id = ?")
          .get<{ user_id: string; full_name: string; is_active: number }>(payload.assignedUserId);
        if (!uRow || !uRow.is_active) {
          return { ok: false as const, error: "Active target officer not found.", httpStatus: 404 as const };
        }
        nextAssignedUser = uRow.user_id;
        await db
          .prepare(
            `INSERT INTO complaint_reassignments (
              reassignment_id, grievance_id, from_user_id, from_user_name,
              to_user_id, to_user_name, from_department_id, to_department_id,
              leave_id, reason, status, acted_by_user_id, acted_by_name, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, 'Completed', ?, ?, ?)`
          )
          .run(
            `RAS-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
            grievanceId,
            grievance.assigned_to_user_id,
            grievance.assigned_officer_name ?? null,
            uRow.user_id,
            uRow.full_name,
            grievance.department_id,
            nextDept,
            explanation || `Assigned/reassigned to ${uRow.full_name}`,
            session.userId ?? session.role,
            session.actorName,
            nowIso
          );
      } else {
        nextAssignedUser = payload.assignedUserId ?? nextAssignedUser;
      }
      nextAssignedTeam = payload.assignedTeam?.trim() || nextAssignedTeam || "Field Inspection Team";
      explanation = explanation || `Assigned to ${nextAssignedUser ?? "team"} (${nextAssignedTeam}).`;
      break;
    case "CREATE_MOCK_WORK_ORDER": {
      const woId = `WO-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
      const idemKey = `manual-wo:${grievanceId}:${nowIso}`;
      await db
        .prepare(
          `INSERT INTO mock_work_orders (
            work_order_id, grievance_id, department_id, title, status, actor, idempotency_key, created_at
          ) VALUES (?, ?, ?, ?, 'CREATED_DEMO', ?, ?, ?)`
        )
        .run(
          woId,
          grievanceId,
          grievance.department_id,
          `[DEMO] ${grievance.subcategory} — ${grievance.broad_location_locality}`,
          session.actorName,
          idemKey,
          nowIso
        );
      if (grievance.status === "Forwarded to Officer" || grievance.status === "Submitted") {
        nextStatus = "In Progress";
      }
      explanation = explanation || `Created Mock Work Order ${woId} for ${grievance.department_id}.`;
      policyRationale = "Mocked department work order; no external government system contacted.";
      break;
    }
    case "FORWARD_TO_CATEGORY_OFFICER":
      if (!payload.note?.trim()) {
        return {
          ok: false as const,
          error: "Forwarding note is required when forwarding to a Grievance Officer.",
          httpStatus: 400 as const,
        };
      }
      if (payload.targetDepartmentId && payload.targetDepartmentId !== grievance.department_id) {
        nextDept = payload.targetDepartmentId;
      }
      if (!nextAssignedUser || !nextAssignedUser.startsWith("USR-CAT-")) {
        const balancedCat = await pickBalancedCategoryOfficer(db, nextCatId);
        if (balancedCat) {
          nextAssignedUser = balancedCat.userId;
        }
      }
      nextStatus = "Grievance Officer Review";
      explanation = payload.note.trim();
      break;
    case "APPROVE_ROUTING":
    case "DIRECT_DEPT_OFFICER":
      if (payload.targetCategoryId && payload.targetCategoryId !== grievance.category_id) {
        const catRow = await db
          .prepare("SELECT * FROM categories WHERE category_id = ?")
          .get<Record<string, unknown>>(payload.targetCategoryId);
        if (!catRow) {
          return { ok: false as const, error: "Invalid targetCategoryId.", httpStatus: 400 as const };
        }
        nextCatId = String(catRow.category_id);
        nextCat = String(catRow.category);
        nextSubcat = String(catRow.subcategory);
        nextDept = String(catRow.responsible_department_id);
        nextSlaDays = Number(catRow.sla_days);
        nextSensitive = Number(catRow.sensitive);
        nextIdentityHiding = Number(catRow.identity_hiding);
        const balancedCat = await pickBalancedCategoryOfficer(db, nextCatId);
        nextAssignedUser = balancedCat?.userId ?? null;
      } else if (payload.targetDepartmentId) {
        nextDept = payload.targetDepartmentId;
      }
      nextStatus = "In Progress";
      explanation =
        explanation ||
        (payload.action === "DIRECT_DEPT_OFFICER"
          ? `Category Grievance Officer directed ${nextDept} Department Officer to act.`
          : "Category Grievance Officer approved routing and initiated department action.");
      break;
    case "REQUEST_INFO": {
      if (!payload.question?.trim()) {
        return { ok: false as const, error: "A question is required when requesting information from the citizen.", httpStatus: 400 as const };
      }
      nextStatus = "Needs Info";
      const reqId = `REQ-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
      const deadlineHours = Math.max(1, Number(process.env.SILENT_REMINDER_AFTER_HOURS || 24));
      const responseDeadlineAt = new Date(Date.now() + deadlineHours * 3600_000).toISOString();
      await db
        .prepare(
          `INSERT INTO info_requests (
            request_id, grievance_id, requested_by_role, requested_by_name, question, status,
            created_at, response_deadline_at, citizen_response_state, requires_officer_attention, delivery_status
          ) VALUES (?, ?, ?, ?, ?, 'OPEN', ?, ?, 'AWAITING_RESPONSE', 0, 'SENT')`
        )
        .run(
          reqId,
          grievanceId,
          session.role,
          session.actorName,
          payload.question.trim(),
          nowIso,
          responseDeadlineAt
        );
      explanation = `Requested citizen clarification: "${payload.question.trim()}"`;
      policyRationale = "Missing critical information requested; case remains traceable.";
      break;
    }
    case "UPDATE_STATUS":
      if (!payload.newStatus) {
        return { ok: false as const, error: "newStatus is required.", httpStatus: 400 as const };
      }
      if (!payload.note?.trim()) {
        return {
          ok: false as const,
          error: "Officer note is required when updating complaint status.",
          httpStatus: 400 as const,
        };
      }
      nextStatus = payload.newStatus;
      if (payload.assignedTeam?.trim()) {
        nextAssignedTeam = payload.assignedTeam.trim();
      }
      if (payload.assignedUserId) {
        nextAssignedUser = payload.assignedUserId;
      }
      explanation = `${payload.note.trim()} (Status: ${nextStatus}${payload.assignedTeam?.trim() ? ` • Assigned: ${payload.assignedTeam.trim()}` : ""})`;
      break;
    case "RESOLVE":
    case "CLOSE": {
      const resolvedSummary = payload.resolutionText?.trim() || payload.note?.trim() || "";
      if (!resolvedSummary) {
        return {
          ok: false as const,
          error: "Resolution summary note is required to resolve or close a complaint.",
          httpStatus: 400 as const,
        };
      }
      const incompleteRequired = await checkIncompleteRequiredTasks(db, grievanceId);
      if (incompleteRequired.length > 0) {
        const pendingList = incompleteRequired
          .map((t) => `${t.task_code} (${t.department_id}: ${t.status})`)
          .join(", ");
        const msg = `Original grievance cannot be closed until all required department tasks are completed. Pending: ${pendingList}`;
        await logDeniedAudit(grievanceId, session, payload.action, msg);
        return {
          ok: false as const,
          error: msg,
          httpStatus: 409 as const,
        };
      }
      const catPolicy = await db
        .prepare("SELECT sensitive, identity_hiding, auto_resolution_allowed FROM categories WHERE category_id = ?")
        .get<{ sensitive: number; identity_hiding: number; auto_resolution_allowed: number }>(grievance.category_id);
      const isPolicyRestricted =
        grievance.sensitive ||
        grievance.identity_hiding ||
        Boolean(catPolicy?.sensitive) ||
        Boolean(catPolicy?.identity_hiding) ||
        (catPolicy !== undefined && !catPolicy.auto_resolution_allowed);
      const requiresGrievanceOfficer =
        isPolicyRestricted ||
        grievance.status === "Disputed" ||
        grievance.status === "Reopened" ||
        grievance.status === "Grievance Officer Review" ||
        grievance.ai_confidence < 0.72;
      if (requiresGrievanceOfficer && session.role !== "CATEGORY_OFFICER" && session.role !== "ADMIN") {
        const msg =
          "Sensitive, identity-hidden, disputed, reopened, or low-confidence cases require Category Grievance Officer or Admin resolution.";
        await logDeniedAudit(grievanceId, session, payload.action, msg);
        return {
          ok: false as const,
          error: msg,
          httpStatus: 403 as const,
        };
      }
      // If work documentation photos exist for this grievance, enforce approved AFTER-work photo before completion
      await ensureWorkPhotosTable();
      const wpStats = await db
        .prepare(
          `SELECT COUNT(*) AS total_photos,
                  SUM(CASE WHEN category = 'AFTER' AND verification_status = 'APPROVED' THEN 1 ELSE 0 END) AS approved_after
           FROM work_photos WHERE grievance_id = ?`
        )
        .get<{ total_photos: number; approved_after: number }>(grievanceId);
      if (Number(wpStats?.total_photos ?? 0) > 0 && Number(wpStats?.approved_after ?? 0) === 0) {
        return {
          ok: false as const,
          error:
            "After-work photo evidence must be uploaded and approved by an authorized officer before marking this grievance Resolved/Closed.",
          httpStatus: 400 as const,
        };
      }

      nextStatus = payload.action === "CLOSE" ? "Closed" : "Resolved";
      nextResolution =
        payload.resolutionText?.trim() ||
        payload.note?.trim() ||
        `Resolved by ${session.actorName} (${session.role}) in demo workflow.`;
      nextResolutionDate = today;
      nextResolutionActor = "HUMAN_OFFICER";
      explanation = `${nextStatus} by human officer: ${nextResolution}`;
      policyRationale = isPolicyRestricted
        ? "Sensitive/identity-hidden complaint resolved only after mandatory human review."
        : "Resolved by authorised human officer.";
      break;
    }
    case "QUARANTINE_SPAM":
      nextQuarantined = 1;
      nextStatus = "Quarantined for Review";
      explanation = explanation || "Flagged as suspected spam and quarantined for officer review (never auto-deleted).";
      policyRationale = "Safety rule: never auto-reject or silently delete suspected spam.";
      break;
    case "RESTORE_FROM_QUARANTINE":
      nextQuarantined = 0;
      nextStatus = "Submitted";
      explanation = explanation || "Restored from quarantine to active intake queue after human verification.";
      break;
    case "DEMO_DISPATCH": {
      const dept = (await db
        .prepare("SELECT * FROM departments WHERE department_id = ?")
        .get<Record<string, unknown>>(grievance.department_id)) ?? {};
      explanation = `DEMO ACTION ONLY: Simulated dispatch to ${String(dept.department_name)} via ${String(
        dept.contact_email_demo
      )} and ${String(dept.mock_webhook_id)} (synthetic demo channel; no real external email/webhook sent).`;
      policyRationale = "Mocked official submission action; no external contact made.";
      break;
    }
    case "REVIEW_PRIORITY": {
      const targetPrio = payload.newPriority;
      if (!targetPrio || !["CRITICAL", "HIGH", "MEDIUM", "LOW"].includes(targetPrio)) {
        return { ok: false as const, error: "Valid newPriority (CRITICAL/HIGH/MEDIUM/LOW) is required.", httpStatus: 400 as const };
      }
      if (!payload.note?.trim()) {
        return { ok: false as const, error: "A recorded reason is required when reviewing or changing priority.", httpStatus: 400 as const };
      }
      nextPriority = targetPrio;
      explanation = `Priority reviewed and set to ${targetPrio} (was ${grievance.priority}). Reason: ${payload.note.trim()}`;
      policyRationale = "Authorized officer verified and updated grievance priority with recorded reason.";
      break;
    }
    case "CITIZEN_DISPUTE":
    case "CITIZEN_REOPEN": {
      if (session.role === "CITIZEN" && grievance.citizen_user_id !== session.userId) {
        const msg = "Forbidden: only the citizen who owns this complaint can dispute or reopen it.";
        await logDeniedAudit(grievanceId, session, payload.action, msg);
        return { ok: false as const, error: msg, httpStatus: 403 as const };
      }
      if (!["Resolved", "Closed"].includes(grievance.status)) {
        return { ok: false as const, error: "Only Resolved or Closed cases can be disputed or reopened.", httpStatus: 400 as const };
      }
      if (!payload.note?.trim()) {
        return { ok: false as const, error: "Please provide a reason to dispute or reopen.", httpStatus: 400 as const };
      }
      nextStatus = payload.action === "CITIZEN_DISPUTE" ? "Disputed" : "Reopened";
      nextDisputeReason = payload.note.trim();
      nextReopenCount = grievance.reopen_count + 1;
      nextResolutionDate = null;
      nextResolutionActor = "NOT_RESOLVED";
      explanation = `Citizen ${payload.action === "CITIZEN_DISPUTE" ? "disputed decision" : "reopened case"}: "${nextDisputeReason}". Routed for Category Grievance Officer review.`;
      policyRationale = "Disputed/reopened cases require Category Grievance Officer review.";
      break;
    }
    case "CITIZEN_FEEDBACK": {
      if (session.role === "CITIZEN" && grievance.citizen_user_id !== session.userId) {
        const msg = "Forbidden: only the citizen who owns this complaint can submit feedback.";
        await logDeniedAudit(grievanceId, session, payload.action, msg);
        return { ok: false as const, error: msg, httpStatus: 403 as const };
      }
      if (!["Resolved", "Closed"].includes(grievance.status)) {
        return {
          ok: false as const,
          error: "Feedback rating can only be submitted after the complaint is Resolved or Closed.",
          httpStatus: 400 as const,
        };
      }
      const rawRating = Number(payload.rating);
      const rating = Number.isFinite(rawRating) ? Math.round(rawRating) : 0;
      if (rating < 1 || rating > 5) {
        return { ok: false as const, error: "Please select a rating between 1 and 5 stars.", httpStatus: 400 as const };
      }
      const comment = payload.note?.trim();
      nextCitizenFeedback = comment ? `${rating}/5 ★ — ${comment}` : `${rating}/5 ★`;
      explanation = `Citizen rated resolution ${nextCitizenFeedback}.`;
      policyRationale = "Citizen satisfaction feedback recorded on resolved grievance.";
      break;
    }
    case "CITIZEN_REMINDER": {
      if (session.role === "CITIZEN" && grievance.citizen_user_id !== session.userId) {
        const msg = "Forbidden: only the citizen who owns this complaint can send a status reminder.";
        await logDeniedAudit(grievanceId, session, payload.action, msg);
        return { ok: false as const, error: msg, httpStatus: 403 as const };
      }
      if (["Resolved", "Closed", "Quarantined for Review"].includes(grievance.status)) {
        return {
          ok: false as const,
          error: `Cannot send status reminder when status is "${grievance.status}".`,
          httpStatus: 400 as const,
        };
      }
      const lastRem = await db
        .prepare(
          `SELECT created_at FROM audit_events
           WHERE grievance_id = ? AND action = 'CITIZEN_REMINDER'
           ORDER BY created_at DESC LIMIT 1`
        )
        .get<{ created_at: string }>(grievanceId);
      if (lastRem && Date.now() - Date.parse(lastRem.created_at) < 10 * 60 * 1000) {
        return {
          ok: false as const,
          error: "A status reminder was sent within the last 10 minutes. Please check back shortly.",
          httpStatus: 429 as const,
        };
      }
      const note = payload.note?.trim();
      explanation = note
        ? `Citizen sent status reminder: "${note}"`
        : "Citizen requested a live status update from the assigned department.";
      policyRationale = "Citizen status nudge logged for assigned department desk.";
      await db
        .prepare(
          `INSERT INTO mock_notifications (
            notification_id, grievance_id, channel, recipient_demo, message, idempotency_key, created_at
          ) VALUES (?, ?, 'DEPT_REMINDER', ?, ?, ?, ?)`
        )
        .run(
          `NTF-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
          grievanceId,
          grievance.department_name ?? grievance.department_id,
          explanation,
          `citizen-rem:${grievanceId}:${nowIso}`,
          nowIso
        );
      break;
    }
    case "UPDATE_LOCATION": {
      if (session.role === "CITIZEN" && grievance.citizen_user_id !== session.userId) {
        const msg = "Forbidden: only the citizen who owns this complaint can update its location.";
        await logDeniedAudit(grievanceId, session, payload.action, msg);
        return { ok: false as const, error: msg, httpStatus: 403 as const };
      }
      if (
        typeof payload.lat !== "number" ||
        typeof payload.lng !== "number" ||
        !Number.isFinite(payload.lat) ||
        !Number.isFinite(payload.lng)
      ) {
        return { ok: false as const, error: "Valid latitude and longitude are required.", httpStatus: 400 as const };
      }
      const supportedCities = await getSupportedCities();
      if (!isWithinSupportedCityBounds(payload.lat, payload.lng, supportedCities)) {
        return {
          ok: false as const,
          error: "Selected location is outside supported platform cities.",
          httpStatus: 400 as const,
        };
      }
      const detectedWard = detectNandedWard(payload.lat, payload.lng);
      const wardName = payload.wardName?.trim() || detectedWard?.wardName || null;
      const addr = payload.resolvedAddress?.trim() || wardName || grievance.broad_location_locality;
      await db
        .prepare(
          `UPDATE grievances
           SET latitude = ?, longitude = ?, resolved_address = ?, ward_name = ?,
               location_method = ?, location_selected_at = ?, updated_at = ?
           WHERE grievance_id = ?`
        )
        .run(
          payload.lat,
          payload.lng,
          addr,
          wardName,
          payload.locationMethod?.trim() || "MAP_PIN",
          nowIso,
          nowIso,
          grievanceId
        );
      explanation = `Complaint GIS coordinates updated (${payload.lat.toFixed(5)}, ${payload.lng.toFixed(5)}${wardName ? ` • ${wardName}` : ""}).`;
      policyRationale = "Verified Nanded-Waghala municipal coordinates attached for operational map visibility.";
      break;
    }
  }

  // Enforce server-side state machine transition validation (skip if status unchanged for priority review)
  const allowedNext = ALLOWED_TRANSITIONS[grievance.status] ?? [];
  if (nextStatus !== grievance.status && !allowedNext.includes(nextStatus)) {
    return {
      ok: false as const,
      error: `Invalid workflow transition from "${grievance.status}" to "${nextStatus}".`,
      httpStatus: 400 as const,
    };
  }

  await db
    .prepare(
      `UPDATE grievances
       SET status = ?, priority = ?, department_id = ?, category_id = ?, category = ?, subcategory = ?,
           sla_days = ?, sensitive = ?, identity_hiding = ?, resolution_text = ?, resolution_date = ?,
           resolution_actor = ?, is_quarantined = ?, assigned_to_user_id = ?, assigned_team = ?,
           dispute_reason = ?, reopen_count = ?, citizen_feedback = ?, updated_at = ?
       WHERE grievance_id = ?`
    )
    .run(
      nextStatus,
      nextPriority,
      nextDept,
      nextCatId,
      nextCat,
      nextSubcat,
      nextSlaDays,
      nextSensitive,
      nextIdentityHiding,
      nextResolution,
      nextResolutionDate,
      nextResolutionActor,
      nextQuarantined,
      nextAssignedUser,
      nextAssignedTeam,
      nextDisputeReason,
      nextReopenCount,
      nextCitizenFeedback,
      nowIso,
      grievanceId
    );

  if (payload.action === "CITIZEN_DISPUTE" || payload.action === "CITIZEN_REOPEN") {
    await handleDisputeOrReopenEscalation(db, {
      grievanceId,
      action: payload.action,
      reason: nextDisputeReason || (payload.action === "CITIZEN_REOPEN" ? "Reopened by citizen" : "Disputed by citizen"),
      reopenCount: nextReopenCount,
    });
  }

  await db
    .prepare(
      `INSERT INTO audit_events (
        event_id, grievance_id, actor_type, actor_role, actor_name,
        model_name, confidence, action, explanation, evidence_json,
        policy_rationale, created_at
      ) VALUES (?, ?, ?, ?, ?, NULL, NULL, ?, ?, ?, ?, ?)`
    )
    .run(
      `EVT-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
      grievanceId,
      session.role === "CITIZEN" ? "CITIZEN" : "HUMAN",
      session.role,
      session.actorName,
      payload.action,
      explanation,
      JSON.stringify([`Previous status: ${grievance.status}`, `New status: ${nextStatus}`]),
      policyRationale,
      nowIso
    );

  if (payload.action === "ASSIGN_OPERATOR_TEAM" && nextAssignedTeam) {
    try {
      const deptStaffRows = (await db
        .prepare(
          `SELECT u.user_id, u.full_name
           FROM users u
           JOIN staff_assignments sa ON sa.user_id = u.user_id
           WHERE sa.department_id = ? AND u.role = 'DEPT_STAFF' AND u.is_active = 1`
        )
        .all(nextDept)) as Array<{ user_id: string; full_name: string }>;
      const teamLower = nextAssignedTeam.toLowerCase();
      const matchedStaff = deptStaffRows.find((s) => {
        const needle = s.full_name.split("—")[0].trim().toLowerCase();
        return Boolean(needle) && teamLower.includes(needle);
      });
      if (matchedStaff) {
        const existingTask = await db
          .prepare(
            `SELECT task_id FROM staff_tasks
             WHERE grievance_id = ? AND assigned_user_id = ? AND status NOT IN ('Completed', 'Cancelled')
             LIMIT 1`
          )
          .get(grievanceId, matchedStaff.user_id);
        if (!existingTask) {
          const baseMs = Date.parse(`${String(grievance.submission_date).slice(0, 10)}T00:00:00Z`);
          const dueDate = Number.isFinite(baseMs)
            ? new Date(baseMs + (Number(nextSlaDays) || 5) * 86400000).toISOString().slice(0, 10)
            : null;
          const taskTitle = `${nextSubcat || "Field Inspection"} — ${grievance.broad_location_locality || grievance.broad_location_taluka || "Nanded"}`.slice(0, 200);
          const locText = [grievance.broad_location_locality, grievance.broad_location_taluka]
            .filter(Boolean)
            .join(", ");
          await db
            .prepare(
              `INSERT INTO staff_tasks (
                task_id, grievance_id, department_id, assigned_staff_id, assigned_user_id,
                assigned_by_user_id, title, instructions, priority, location_text, taluka, locality,
                due_date, status, created_at, updated_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
            )
            .run(
              `TSK-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
              grievanceId,
              nextDept,
              matchedStaff.user_id,
              matchedStaff.user_id,
              session.userId ?? session.role,
              taskTitle,
              explanation || String(grievance.complaint_text || "").slice(0, 400),
              nextPriority,
              locText,
              grievance.broad_location_taluka || "Nanded",
              grievance.broad_location_locality || "",
              dueDate,
              nextStatus === "Resolved" || nextStatus === "Closed"
                ? "Completed"
                : nextStatus === "In Progress"
                  ? "In Progress"
                  : "Assigned",
              nowIso,
              nowIso
            );
        }
      }
    } catch {
      // non-fatal sync error
    }
  }

  const resDays =
    nextResolutionDate && grievance.submission_date
      ? Math.max(
          0.5,
          Number(
            (
              (new Date(nextResolutionDate).getTime() - new Date(grievance.submission_date).getTime()) /
              (1000 * 60 * 60 * 24)
            ).toFixed(1)
          )
        )
      : null;

  await recordWorkflowDecisionForLearning({
    grievanceId,
    session,
    workflowAction: payload.action,
    actualDepartmentId: nextDept,
    actualPriority: nextPriority,
    outcomeStatus: nextStatus,
    reason: explanation,
    resolutionDays: resDays,
    citizenReopened: payload.action === "CITIZEN_DISPUTE" || payload.action === "CITIZEN_REOPEN",
    officerAcceptedResolution:
      payload.action === "CLOSE" ? true : payload.action === "RETURN_FOR_CORRECTION" ? false : null,
  });

  invalidateAllOperationalCaches();
  triggerLightweightCivicDetection();

  const statusChanged = nextStatus !== grievance.status;
  const meaningfulNonStatusEvents = new Set<WorkflowAction>([
    "ASSIGN_OPERATOR_TEAM",
    "FORWARD_TO_CATEGORY_OFFICER",
    "REQUEST_INFO",
    "RETURN_FOR_CORRECTION",
  ]);
  if (statusChanged || meaningfulNonStatusEvents.has(payload.action)) {
    let eventType: NotificationEventType = "STATUS_UPDATED";
    let nextStep = "Monitor live progress on your Samadhan Setu Track Complaint page.";
    if (payload.action === "FORWARD_TO_CATEGORY_OFFICER") {
      eventType = "ESCALATED";
      nextStep = "Category Grievance Officer review.";
    } else if (payload.action === "ASSIGN_OPERATOR_TEAM") {
      eventType = "DEPT_OFFICER_ASSIGNED";
      nextStep = "Assigned officer will inspect and update your case.";
    } else if (payload.action === "REQUEST_INFO") {
      eventType = "INFO_REQUESTED";
      nextStep = "Please submit the requested details in Track Complaint.";
    } else if (payload.action === "RETURN_FOR_CORRECTION") {
      eventType = "REJECTED";
      nextStep = "Review the officer remarks and update your complaint details.";
    } else if (payload.action === "RESOLVE" || payload.action === "CLOSE") {
      eventType = "RESOLVED";
      nextStep = "You may rate the resolution or reopen/dispute within the feedback window.";
    } else if (payload.action === "CITIZEN_REOPEN" || payload.action === "CITIZEN_DISPUTE") {
      eventType = "REOPENED";
      nextStep = "Category Grievance Officer will re-examine the case.";
    } else if (nextStatus === "In Progress") {
      eventType = "IN_PROGRESS";
    } else if (nextStatus === "Forwarded to Officer") {
      eventType = "FORWARDED_DEPT";
    }

    void enqueueCitizenStatusNotification({
      grievanceId,
      eventType,
      previousStatus: grievance.status,
      currentStatus: nextStatus,
      category: `${nextCat} — ${nextSubcat}`,
      departmentName: nextDept,
      summaryMessage: explanation,
      nextExpectedStep: nextStep,
      language: grievance.language,
      citizenName: grievance.citizen_name,
      citizenEmail: grievance.citizen_contact,
      citizenUserId: grievance.citizen_user_id,
      idempotencyBucket: `${payload.action}:${nextStatus}:${nowIso.slice(0, 16)}`,
    });
  }

  return { ok: true as const, status: nextStatus };
}

export async function submitCitizenInfoResponse(
  grievanceId: string,
  requestId: string,
  responseText: string,
  session?: SessionContext
) {
  const db = await getDb();
  if (session && session.role === "CITIZEN") {
    const grv = await db
      .prepare("SELECT citizen_user_id FROM grievances WHERE grievance_id = ?")
      .get<{ citizen_user_id?: string | null }>(grievanceId);
    if (!grv) return { error: "Complaint not found.", status: 404 as const };
    if (!session.isAuthenticated || !session.userId || grv.citizen_user_id !== session.userId) {
      return {
        error: "Forbidden: you can only respond to information requests on your own complaints.",
        status: 403 as const,
      };
    }
  }

  const reqRow = await db
    .prepare("SELECT * FROM info_requests WHERE request_id = ? AND grievance_id = ?")
    .get<Record<string, unknown>>(requestId, grievanceId);
  if (!reqRow) return { error: "Info request not found.", status: 404 as const };

  const nowIso = new Date().toISOString();
  await db
    .prepare(
      `UPDATE info_requests
       SET citizen_response = ?, status = 'ANSWERED', responded_at = ?,
           citizen_response_state = 'RESPONDED', requires_officer_attention = 0
       WHERE request_id = ?`
    )
    .run(responseText.trim(), nowIso, requestId);

  await db
    .prepare(
      `UPDATE grievances
       SET status = CASE WHEN status = 'Needs Info' THEN 'Under Operator Review' ELSE status END,
           completeness_status = 'COMPLETE',
           updated_at = ?
       WHERE grievance_id = ?`
    )
    .run(nowIso, grievanceId);

  await db
    .prepare(
      `INSERT INTO audit_events (
        event_id, grievance_id, actor_type, actor_role, actor_name,
        model_name, confidence, action, explanation, evidence_json,
        policy_rationale, created_at
      ) VALUES (?, ?, 'CITIZEN', 'CITIZEN', ?, NULL, NULL, 'CITIZEN_PROVIDED_INFO', ?, ?, 'Citizen responded to officer information request.', ?)`
    )
    .run(
      `EVT-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
      grievanceId,
      session?.actorName || "Citizen",
      `Citizen provided requested details: "${responseText.trim()}"`,
      JSON.stringify([`Request ID: ${requestId}`]),
      nowIso
    );

  invalidateAllOperationalCaches();
  return { ok: true as const };
}

export async function rerunAgentsForGrievance(session: SessionContext, grievanceId: string) {
  if (!isStaffRole(session.role)) {
    return { ok: false as const, error: "Staff role required.", httpStatus: 403 as const };
  }
  const db = await getDb();
  const row = await db
    .prepare("SELECT * FROM grievances WHERE grievance_id = ?")
    .get<Record<string, unknown>>(grievanceId);
  if (!row) {
    return { ok: false as const, error: "Grievance not found.", httpStatus: 404 as const };
  }
  const g = mapGrievance(row, false);
  if (!canAccessGrievance(session, g)) {
    return { ok: false as const, error: "Forbidden for your role scope.", httpStatus: 403 as const };
  }

  const pipeline = await runSixAgentPipeline({
    grievanceId: g.grievance_id,
    complaintText: g.complaint_text,
    language: g.language,
    taluka: g.broad_location_taluka,
    locality: g.broad_location_locality,
    overrideCategoryId: g.category_id,
    isQuarantined: g.is_quarantined,
    existingIncidentId: g.incident_id,
    idempotencySuffix: "rerun",
  });

  invalidateAllOperationalCaches();
  return { ok: true as const, pipeline };
}

export async function runDemoScenario(
  session: SessionContext,
  scenarioId: "ROUTINE_AUTO" | "SENSITIVE_HOLD" | "INCIDENT_SLA_ESCALATION"
) {
  if (!isStaffRole(session.role)) {
    return { ok: false as const, error: "Staff role required.", httpStatus: 403 as const };
  }

  if (scenarioId === "ROUTINE_AUTO") {
    const created = await createConfirmedGrievance({
      complaintText:
        "[SYNTHETIC DEMO SCENARIO 1] Streetlight not working on main market lane near Ardhapur Town since 3 nights.",
      language: "en",
      taluka: "Ardhapur",
      locality: "Ardhapur Town",
      categoryId: "C009",
      citizenName: "Demo Citizen (Routine)",
    });
    return { ok: true as const, scenarioId, grievanceIds: [created.grievanceId], primaryId: created.grievanceId };
  }

  if (scenarioId === "SENSITIVE_HOLD") {
    const created = await createConfirmedGrievance({
      complaintText:
        "[SYNTHETIC DEMO SCENARIO 2] Exposed electrical wire hanging dangerously near Kinwat Town school gate.",
      language: "en",
      taluka: "Kinwat",
      locality: "Kinwat Town",
      categoryId: "C010",
      citizenName: "Confidential Reporter",
    });
    return { ok: true as const, scenarioId, grievanceIds: [created.grievanceId], primaryId: created.grievanceId };
  }

  // INCIDENT_SLA_ESCALATION: two related blocked-drainage complaints in same locality with 2-day SLA
  const first = await createConfirmedGrievance({
    complaintText:
      "[SYNTHETIC DEMO SCENARIO 3A] Blocked drainage near Vazirabad causing stagnant water outside residential lane.",
    language: "en",
    taluka: "Nanded",
    locality: "Vazirabad",
    categoryId: "C008",
    citizenName: "Demo Resident A",
  });
  const second = await createConfirmedGrievance({
    complaintText:
      "[SYNTHETIC DEMO SCENARIO 3B] Drain water overflowing near Vazirabad after rain, affecting entire street.",
    language: "en",
    taluka: "Nanded",
    locality: "Vazirabad",
    categoryId: "C008",
    citizenName: "Demo Resident B",
  });
  return {
    ok: true as const,
    scenarioId,
    grievanceIds: [first.grievanceId, second.grievanceId],
    primaryId: second.grievanceId,
  };
}

export async function getAdminAnalytics(session: SessionContext) {
  if (session.role !== "ADMIN") {
    return { ok: false as const, error: "Forbidden: explicit Admin role required.", httpStatus: 403 as const };
  }
  const db = await getDb();
  const byDept = await db
    .prepare(
      `SELECT d.department_id, d.department_name,
              COUNT(g.grievance_id) as total,
              SUM(CASE WHEN g.status NOT IN ('Resolved','Closed') AND g.is_quarantined = 0 THEN 1 ELSE 0 END) as open_count,
              SUM(CASE WHEN g.sla_risk_level = 'HIGH' AND g.status NOT IN ('Resolved','Closed') THEN 1 ELSE 0 END) as high_sla_risk
       FROM departments d
       LEFT JOIN grievances g ON d.department_id = g.department_id
       GROUP BY d.department_id, d.department_name
       ORDER BY open_count DESC, d.department_id ASC`
    )
    .all<Record<string, unknown>>();

  const byStatus = await db
    .prepare("SELECT status, COUNT(*) as count FROM grievances GROUP BY status ORDER BY count DESC")
    .all<Record<string, unknown>>();

  const aiStats = await db
    .prepare(
      `SELECT
         COUNT(*) as total_runs,
         SUM(CASE WHEN outcome = 'AUTO_ACTION' THEN 1 ELSE 0 END) as auto_actions,
         SUM(CASE WHEN outcome = 'HUMAN_REVIEW' THEN 1 ELSE 0 END) as human_holds,
         SUM(CASE WHEN outcome = 'QUARANTINED' THEN 1 ELSE 0 END) as spam_quarantines
       FROM agent_runs`
    )
    .get<Record<string, number>>();

  const recentAudit = await db
    .prepare(
      `SELECT event_id, grievance_id, actor_type, actor_role, actor_name, action, explanation, created_at
       FROM audit_events
       ORDER BY created_at DESC
       LIMIT 20`
    )
    .all<Record<string, unknown>>();

  return {
    ok: true as const,
    byDept,
    byStatus,
    aiStats: {
      totalRuns: aiStats?.total_runs ?? 0,
      autoActions: aiStats?.auto_actions ?? 0,
      humanHolds: aiStats?.human_holds ?? 0,
      spamQuarantines: aiStats?.spam_quarantines ?? 0,
    },
    recentAudit,
  };
}

export async function recordSystemAuditEvent(input: {
  module: string;
  targetId: string;
  session: SessionContext;
  action: string;
  reason?: string;
  details?: Record<string, unknown>;
  dbClient?: DbClient;
}) {
  const db = input.dbClient ?? (await getDb());
  const eventId = `SYS-${crypto.randomUUID().slice(0, 10).toUpperCase()}`;
  await db
    .prepare(
      `INSERT INTO system_audit_events (
        event_id, module, target_id, actor_user_id, actor_role, actor_name, action, reason, details_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      eventId,
      input.module,
      input.targetId,
      input.session.userId ?? input.session.role,
      input.session.role,
      input.session.actorName,
      input.action,
      input.reason ?? "",
      JSON.stringify(input.details ?? {}),
      new Date().toISOString()
    );
  return eventId;
}

export async function updateUserAssignments(
  session: SessionContext,
  payload: {
    userId: string;
    role?: string;
    departmentIds: string[];
    categoryIds: string[];
  }
) {
  if (session.role !== "ADMIN") {
    return { ok: false as const, error: "Forbidden: explicit Admin role required.", httpStatus: 403 as const };
  }
  const db = await getDb();
  const userRow = await db
    .prepare("SELECT * FROM users WHERE user_id = ?")
    .get<Record<string, unknown>>(payload.userId);
  if (!userRow) {
    return { ok: false as const, error: "User account not found.", httpStatus: 404 as const };
  }

  const now = new Date().toISOString();
  await db.transaction(async (tx) => {
    const prevCats = (await tx
      .prepare("SELECT category_id FROM staff_assignments WHERE user_id = ? AND category_id IS NOT NULL")
      .all<{ category_id: string }>(payload.userId))
      .map((r) => r.category_id);
    if (payload.role) {
      await tx.prepare("UPDATE users SET role = ? WHERE user_id = ?").run(payload.role, payload.userId);
    }
    await tx.prepare("DELETE FROM staff_assignments WHERE user_id = ?").run(payload.userId);
    await recordSystemAuditEvent({
      module: "STAFF_ASSIGNMENTS",
      targetId: payload.userId,
      session,
      action: "UPDATE_STAFF_ASSIGNMENTS",
      reason: `Updated role/assignments for ${payload.userId}`,
      details: {
        previousRole: String(userRow.role),
        newRole: payload.role ?? String(userRow.role),
        departmentIds: payload.departmentIds,
        categoryIds: payload.categoryIds,
      },
      dbClient: tx,
    });
    const ins = tx.prepare(
      "INSERT INTO staff_assignments (assignment_id, user_id, department_id, category_id, is_primary, created_at) VALUES (?, ?, ?, ?, 1, ?)"
    );
    for (const d of payload.departmentIds) {
      await ins.run(`ASN-${crypto.randomUUID().slice(0, 8).toUpperCase()}`, payload.userId, d, null, now);
    }
    for (const c of payload.categoryIds) {
      await ins.run(`ASN-${crypto.randomUUID().slice(0, 8).toUpperCase()}`, payload.userId, null, c, now);
    }
    const affectedCats = Array.from(new Set([...prevCats, ...payload.categoryIds]));
    if (affectedCats.length > 0) {
      await rebalanceCategoryOfficerComplaints(tx, affectedCats);
    }
  });

  invalidateAllOperationalCaches();
  return { ok: true as const };
}

export interface IncidentClusterSummary {
  clusterKey: string;
  incidentId: string | null;
  groupingState: "CONFIRMED_GROUP" | "POSSIBLE_MATCH";
  title: string;
  categoryId: string;
  departmentId: string;
  taluka: string;
  locality: string;
  minDate: string;
  maxDate: string;
  reportCount: number;
  languages: string[];
  matchEvidence: string[];
  possibleCandidateId: string | null;
  possibleTargetId: string | null;
  members: GrievanceRecord[];
}

export async function listIncidentClusters(
  session: SessionContext,
  filters: {
    groupingFilter?: "ALL" | "CONFIRMED_GROUPS" | "POSSIBLE_MATCHES";
    language?: string;
    status?: string;
    priority?: string;
    taluka?: string;
    search?: string;
    overdueOnly?: boolean;
    wrongRoutedOnly?: boolean;
    sort?: "priority_desc" | "newest" | "oldest" | "longest_pending" | "overdue_first";
    page?: number;
    pageSize?: number;
  }
): Promise<{
  clusters: IncidentClusterSummary[];
  total: number;
  page: number;
  pageSize: number;
}> {
  const db = await getDb();
  const page = Math.max(1, filters.page ?? 1);
  const pageSize = Math.min(50, Math.max(1, filters.pageSize ?? 10));
  const offset = (page - 1) * pageSize;

  const baseConds: string[] = ["g.is_quarantined = 0"];
  const baseParams: (string | number)[] = [];

  const catScope = getEffectiveCatScope(session);
  const deptScope = getEffectiveDeptScope(session);
  if (session.role === "CATEGORY_OFFICER" && catScope.length > 0) {
    baseConds.push(`g.category_id IN (${catScope.map(() => "?").join(",")})`);
    baseParams.push(...catScope);
    const owner = buildCategoryOfficerOwnershipClause(session.userId, "g");
    baseConds.push(owner.clause);
    baseParams.push(...owner.params);
  } else if (
    (session.role === String.fromCharCode(68, 69, 80, 84, 95, 79, 70, 70, 73, 67, 69, 82)) &&
    deptScope.length > 0
  ) {
    baseConds.push(`g.department_id IN (${deptScope.map(() => "?").join(",")})`);
    baseParams.push(...deptScope);
  }

  if (filters.language && filters.language !== "ALL") {
    baseConds.push("g.language = ?");
    baseParams.push(filters.language);
  }
  if (filters.status && filters.status !== "ALL") {
    baseConds.push("g.status = ?");
    baseParams.push(filters.status);
  }
  if (filters.priority && filters.priority !== "ALL") {
    baseConds.push("g.priority = ?");
    baseParams.push(filters.priority);
  }
  if (filters.taluka && filters.taluka !== "ALL") {
    baseConds.push("g.broad_location_taluka = ?");
    baseParams.push(filters.taluka);
  }
  if (filters.search) {
    baseConds.push(
      "(g.grievance_id ILIKE ? OR g.incident_id ILIKE ? OR g.complaint_text ILIKE ? OR g.broad_location_locality ILIKE ? OR g.subcategory ILIKE ?)"
    );
    const term = `%${filters.search}%`;
    baseParams.push(term, term, term, term, term);
  }

  const mode = filters.groupingFilter ?? "ALL";
  const maskIdentity = session.role === String.fromCharCode(67, 73, 84, 73, 90, 69, 78);
  const clusters: IncidentClusterSummary[] = [];
  let total = 0;

  if (mode === "ALL" || mode === "CONFIRMED_GROUPS") {
    const confirmedWhere = `WHERE ${[...baseConds, "g.incident_id IS NOT NULL"].join(" AND ")}`;
    const countRow = await db
      .prepare(
        `SELECT COUNT(*) AS cnt FROM (
           SELECT g.incident_id
           FROM grievances g
           ${confirmedWhere}
           GROUP BY g.incident_id
           HAVING COUNT(*) >= 2
         ) AS sub`
      )
      .get<{ cnt: number }>(...baseParams);
    total += Number(countRow?.cnt ?? 0);

    const groupRows = await db
      .prepare(
        `SELECT g.incident_id,
                COUNT(*) AS member_count,
                MIN(g.submission_date) AS min_date,
                MAX(g.submission_date) AS max_date,
                STRING_AGG(DISTINCT g.language, ',') AS langs
         FROM grievances g
         ${confirmedWhere}
         GROUP BY g.incident_id
         HAVING COUNT(*) >= 2
         ORDER BY MAX(g.submission_date) DESC, COUNT(*) DESC
         LIMIT ? OFFSET ?`
      )
      .all<{
        incident_id: string;
        member_count: number;
        min_date: string;
        max_date: string;
        langs: string | null;
      }>(...baseParams, pageSize, mode === "CONFIRMED_GROUPS" ? offset : 0);

    if (groupRows.length > 0) {
      const incIds = groupRows.map((g) => g.incident_id);
      const incPh = incIds.map(() => "?").join(",");

      const incRows = await db
        .prepare(`SELECT * FROM incidents WHERE incident_id IN (${incPh})`)
        .all<Record<string, unknown>>(...incIds);
      const incById = new Map(incRows.map((row) => [String(row.incident_id), row]));

      const allMemberRows = await db
        .prepare(
          `SELECT g.*, d.department_name, u_assign.full_name as assigned_officer_name
           FROM grievances g
           LEFT JOIN departments d ON g.department_id = d.department_id
           LEFT JOIN users u_assign ON g.assigned_to_user_id = u_assign.user_id
           ${confirmedWhere} AND g.incident_id IN (${incPh})
           ORDER BY g.submission_date DESC, g.grievance_id DESC`
        )
        .all<Record<string, unknown>>(...baseParams, ...incIds);

      const membersByInc = new Map<string, GrievanceRecord[]>();
      for (const row of allMemberRows) {
        const incId = row.incident_id ? String(row.incident_id) : "";
        if (!incId) continue;
        const arr = membersByInc.get(incId) ?? [];
        if (arr.length < 20) {
          arr.push(mapGrievance(row, maskIdentity));
          membersByInc.set(incId, arr);
        }
      }

      for (const grp of groupRows) {
        const incRow = incById.get(grp.incident_id);
        const members = membersByInc.get(grp.incident_id) ?? [];
        if (members.length === 0) continue;
        const first = members[0];
        const langs = grp.langs
          ? grp.langs.split(",").map((s) => s.trim()).filter(Boolean)
          : Array.from(new Set(members.map((m) => m.language || "en")));
        const evidenceSet = new Set<string>();
        for (const m of members) {
          for (const ev of m.incident_match_evidence) evidenceSet.add(ev);
        }
        if (evidenceSet.size === 0) {
          evidenceSet.add(`Category ${first.category_id} • ${first.broad_location_locality}, ${first.broad_location_taluka} • 14-day window`);
        }

        clusters.push({
          clusterKey: `INC:${grp.incident_id}`,
          incidentId: grp.incident_id,
          groupingState: "CONFIRMED_GROUP",
          title: incRow ? String(incRow.title) : `${first.subcategory} in ${first.broad_location_locality}`,
          categoryId: first.category_id,
          departmentId: first.department_id,
          taluka: first.broad_location_taluka,
          locality: first.broad_location_locality,
          minDate: grp.min_date,
          maxDate: grp.max_date,
          reportCount: Math.max(grp.member_count, incRow ? Number(incRow.complaint_count ?? 0) : 0),
          languages: langs,
          matchEvidence: Array.from(evidenceSet),
          possibleCandidateId: null,
          possibleTargetId: null,
          members,
        });
      }
    }
  }

  if (mode === "ALL" || mode === "POSSIBLE_MATCHES") {
    const pmWhere = `WHERE ${[...baseConds, "g.incident_match_status = 'POSSIBLE_MATCH'"].join(" AND ")}`;
    const pmCountRow = await db
      .prepare(`SELECT COUNT(*) AS cnt FROM grievances g ${pmWhere}`)
      .get<{ cnt: number }>(...baseParams);
    total += Number(pmCountRow?.cnt ?? 0);

    const pmRows = await db
      .prepare(
        `SELECT g.*, d.department_name, u_assign.full_name as assigned_officer_name
         FROM grievances g
         LEFT JOIN departments d ON g.department_id = d.department_id
         LEFT JOIN users u_assign ON g.assigned_to_user_id = u_assign.user_id
         ${pmWhere}
         ORDER BY g.submission_date DESC, g.grievance_id DESC
         LIMIT ? OFFSET ?`
      )
      .all<Record<string, unknown>>(...baseParams, pageSize, mode === "POSSIBLE_MATCHES" ? offset : 0);

    const pmCandidates = pmRows.map((r) => mapGrievance(r, maskIdentity));
    const targetIds = Array.from(
      new Set(pmCandidates.map((c) => c.possible_incident_id).filter((id): id is string => Boolean(id)))
    );
    const targetsById = new Map<string, GrievanceRecord>();
    if (targetIds.length > 0) {
      const targetPh = targetIds.map(() => "?").join(",");
      const targetRows = await db
        .prepare(
          `SELECT g.*, d.department_name, u_assign.full_name as assigned_officer_name
           FROM grievances g
           LEFT JOIN departments d ON g.department_id = d.department_id
           LEFT JOIN users u_assign ON g.assigned_to_user_id = u_assign.user_id
           WHERE g.grievance_id IN (${targetPh})`
        )
        .all<Record<string, unknown>>(...targetIds);
      for (const row of targetRows) {
        const target = mapGrievance(row, maskIdentity);
        targetsById.set(target.grievance_id, target);
      }
    }

    for (const candidate of pmCandidates) {
      const members: GrievanceRecord[] = [candidate];
      if (candidate.possible_incident_id) {
        const target = targetsById.get(candidate.possible_incident_id);
        if (
          target &&
          canAccessGrievance(session, {
            department_id: target.department_id,
            category_id: target.category_id,
            sensitive: target.sensitive,
          })
        ) {
          members.push(target);
        }
      }

      const dates = members.map((m) => m.submission_date).sort();
      clusters.push({
        clusterKey: `PM:${candidate.grievance_id}`,
        incidentId: null,
        groupingState: "POSSIBLE_MATCH",
        title: `Possible match: ${candidate.subcategory} in ${candidate.broad_location_locality}`,
        categoryId: candidate.category_id,
        departmentId: candidate.department_id,
        taluka: candidate.broad_location_taluka,
        locality: candidate.broad_location_locality,
        minDate: dates[0] ?? candidate.submission_date,
        maxDate: dates[dates.length - 1] ?? candidate.submission_date,
        reportCount: members.length,
        languages: Array.from(new Set(members.map((m) => m.language || "en"))),
        matchEvidence:
          candidate.incident_match_evidence.length > 0
            ? candidate.incident_match_evidence
            : ["Same category, locality, and 14-day window; text overlap uncertain — human review required."],
        possibleCandidateId: candidate.grievance_id,
        possibleTargetId: candidate.possible_incident_id,
        members,
      });
    }
  }

  return {
    clusters,
    total,
    page,
    pageSize,
  };
}

export async function reviewPossibleIncidentMatch(
  session: SessionContext,
  candidateGrievanceId: string,
  decision: "CONFIRM" | "SEPARATE",
  note?: string
) {
  if (!isStaffRole(session.role)) {
    return { ok: false as const, error: "Forbidden: staff role required.", httpStatus: 403 as const };
  }

  const db = await getDb();
  const candRow = await db
    .prepare("SELECT * FROM grievances WHERE grievance_id = ?")
    .get<Record<string, unknown>>(candidateGrievanceId);

  if (!candRow) {
    return { ok: false as const, error: "Candidate grievance not found.", httpStatus: 404 as const };
  }

  if (
    !canAccessGrievance(session, {
      department_id: String(candRow.department_id),
      category_id: String(candRow.category_id),
      sensitive: Boolean(candRow.sensitive),
      assigned_to_user_id: candRow.assigned_to_user_id ? String(candRow.assigned_to_user_id) : null,
    })
  ) {
    return { ok: false as const, error: "Forbidden: outside your department/category scope.", httpStatus: 403 as const };
  }

  const now = new Date().toISOString();
  const targetId = candRow.possible_incident_id ? String(candRow.possible_incident_id) : null;

  if (decision === "SEPARATE") {
    await db
      .prepare(
        `UPDATE grievances
         SET incident_match_status = 'NONE',
             possible_incident_id = NULL,
             updated_at = ?
         WHERE grievance_id = ?`
      )
      .run(now, candidateGrievanceId);

    await db
      .prepare(
        `INSERT INTO audit_events (
          event_id, grievance_id, actor_type, actor_role, actor_name,
          model_name, confidence, action, explanation, evidence_json, policy_rationale, created_at
        ) VALUES (?, ?, 'HUMAN', ?, ?, NULL, NULL, 'INCIDENT_MATCH_KEPT_SEPARATE', ?, ?, ?, ?)`
      )
      .run(
        `EVT-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
        candidateGrievanceId,
        session.role,
        session.actorName,
        note?.trim() || `Staff reviewed possible match with ${targetId ?? "candidate"} and kept reports separate.`,
        JSON.stringify([`Decision: Keep separate from ${targetId ?? "unknown"}`]),
        "INCIDENT-REVIEW-01: Human reviewer confirmed reports should remain separate without altering priority or status.",
        now
      );

    invalidateAllOperationalCaches();
    return { ok: true as const, decision: "SEPARATE", incidentId: null };
  }

  // CONFIRM match
  if (!targetId) {
    return { ok: false as const, error: "No target grievance linked for this possible match.", httpStatus: 400 as const };
  }

  const targetRow = await db
    .prepare("SELECT * FROM grievances WHERE grievance_id = ?")
    .get<Record<string, unknown>>(targetId);

  if (!targetRow) {
    return { ok: false as const, error: "Target grievance not found.", httpStatus: 404 as const };
  }

  if (
    !canAccessGrievance(session, {
      department_id: String(targetRow.department_id),
      category_id: String(targetRow.category_id),
      sensitive: Boolean(targetRow.sensitive),
      assigned_to_user_id: targetRow.assigned_to_user_id ? String(targetRow.assigned_to_user_id) : null,
    })
  ) {
    return { ok: false as const, error: "Forbidden: target grievance outside your scope.", httpStatus: 403 as const };
  }

  let incidentId = targetRow.incident_id ? String(targetRow.incident_id) : null;
  await db.transaction(async (tx) => {
    if (!incidentId) {
      const maxRow = (await tx
        .prepare("SELECT COALESCE(MAX(CAST(NULLIF(SUBSTR(incident_id, 5), '') AS INTEGER)), 0) AS max_num FROM incidents")
        .get<{ max_num: number }>()) ?? { max_num: 0 };
      incidentId = `INC-${String(Number(maxRow.max_num ?? 0) + 1).padStart(4, "0")}`;

      await tx
        .prepare(
          `INSERT INTO incidents (
            incident_id, title, category_id, department_id, taluka, locality,
            status, priority, complaint_count, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, 'Open', ?, 2, ?, ?)`
        )
        .run(
          incidentId,
          `${String(targetRow.subcategory)} in ${String(targetRow.broad_location_locality)}`,
          String(targetRow.category_id),
          String(targetRow.department_id),
          String(targetRow.broad_location_taluka),
          String(targetRow.broad_location_locality),
          String(targetRow.priority),
          now,
          now
        );

      await tx
        .prepare(
          `UPDATE grievances
           SET incident_id = ?, incident_match_status = 'CONFIRMED_GROUP', updated_at = ?
           WHERE grievance_id = ?`
        )
        .run(incidentId, now, targetId);
    } else {
      await tx
        .prepare(
          `UPDATE incidents
           SET complaint_count = complaint_count + 1, updated_at = ?
           WHERE incident_id = ?`
        )
        .run(now, incidentId);
    }

    await tx
      .prepare(
        `UPDATE grievances
         SET incident_id = ?, incident_match_status = 'CONFIRMED_GROUP', possible_incident_id = NULL, updated_at = ?
         WHERE grievance_id = ?`
      )
      .run(incidentId, now, candidateGrievanceId);

    await tx
      .prepare(
        `INSERT INTO audit_events (
          event_id, grievance_id, actor_type, actor_role, actor_name,
          model_name, confidence, action, explanation, evidence_json, policy_rationale, created_at
        ) VALUES (?, ?, 'HUMAN', ?, ?, NULL, NULL, 'INCIDENT_MATCH_CONFIRMED', ?, ?, ?, ?)`
      )
      .run(
        `EVT-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
        candidateGrievanceId,
        session.role,
        session.actorName,
        note?.trim() || `Staff confirmed possible match and linked to ${incidentId} (separate grievance IDs and statuses preserved).`,
        JSON.stringify([`Linked Incident: ${incidentId}`, `Target Report: ${targetId}`]),
        "INCIDENT-REVIEW-02: Confirmed link only; priority, status, and Category Master policy unchanged.",
        now
      );
  });

  invalidateAllOperationalCaches();
  return { ok: true as const, decision: "CONFIRM", incidentId };
}

export interface DepartmentSummary {
  department: DepartmentRecord;
  categoriesCount: number;
  hasSensitivePolicy: boolean;
  total: number;
  openCount: number;
  resolvedCount: number;
  highSlaRiskCount: number;
  sensitiveCount: number;
  activeIncidentCount: number;
  avgResolutionDays: number;
}

export async function listDepartmentSummaries(): Promise<DepartmentSummary[]> {
  return getCachedAsync("meta:dept_summaries", 60_000, async () => {
    const db = await getDb();
    const departments = await listDepartments();
    const categories = await listCategories();

    const statsRows = await db
      .prepare(
        `SELECT
           department_id,
           COUNT(*) AS total,
           SUM(CASE WHEN status NOT IN ('Resolved', 'Closed') AND is_quarantined = 0 THEN 1 ELSE 0 END) AS open_count,
           SUM(CASE WHEN status IN ('Resolved', 'Closed') THEN 1 ELSE 0 END) AS resolved_count,
           SUM(CASE WHEN sla_risk_level = 'HIGH' AND status NOT IN ('Resolved', 'Closed') AND is_quarantined = 0 THEN 1 ELSE 0 END) AS high_sla_risk,
           SUM(CASE WHEN sensitive = 1 THEN 1 ELSE 0 END) AS sensitive_count,
           AVG(CASE WHEN resolution_date IS NOT NULL AND resolution_date != '' THEN GREATEST(0, (NULLIF(resolution_date, '')::date - NULLIF(submission_date, '')::date)::double precision) END) AS avg_days
         FROM grievances
         GROUP BY department_id`
      )
      .all<Record<string, unknown>>();

    const incidentRows = await db
      .prepare(
        `SELECT department_id, COUNT(*) AS cnt
         FROM incidents
         WHERE status NOT IN ('Resolved', 'Closed')
         GROUP BY department_id`
      )
      .all<Record<string, unknown>>();

    const statsByDept = new Map(statsRows.map((r) => [String(r.department_id), r]));
    const incByDept = new Map(incidentRows.map((r) => [String(r.department_id), Number(r.cnt ?? 0)]));

    return departments.map((department) => {
      const deptCats = categories.filter((c) => c.responsible_department_id === department.department_id);
      const s = statsByDept.get(department.department_id);
      const total = Number(s?.total ?? 0);
      const openCount = Number(s?.open_count ?? 0);
      const resolvedCount = Number(s?.resolved_count ?? 0);
      const highSlaRiskCount = Number(s?.high_sla_risk ?? 0);
      const sensitiveCount = Number(s?.sensitive_count ?? 0);
      const avgResolutionDays = s?.avg_days != null ? Number(Number(s.avg_days).toFixed(1)) : 0;

      return {
        department,
        categoriesCount: deptCats.length,
        hasSensitivePolicy: sensitiveCount > 0 || deptCats.some((c) => c.sensitive),
        total,
        openCount,
        resolvedCount,
        highSlaRiskCount,
        sensitiveCount,
        activeIncidentCount: incByDept.get(department.department_id) ?? 0,
        avgResolutionDays,
      };
    });
  });
}

export interface CategorySummary {
  category: CategoryRecord;
  departmentName: string;
  total: number;
  openCount: number;
  resolvedCount: number;
  highSlaRiskCount: number;
  criticalCount: number;
  sensitiveCount: number;
  avgResolutionDays: number;
  assignedOfficers: Array<{
    user_id: string;
    full_name: string;
    email_demo: string;
    is_active: boolean;
  }>;
}

export async function listCategorySummaries(): Promise<CategorySummary[]> {
  return getCachedAsync("meta:cat_summaries", 60_000, async () => {
    const db = await getDb();
    const departments = await listDepartments();
    const categories = await listCategories();
    const deptNameMap = new Map(departments.map((d) => [d.department_id, d.department_name]));

    const statsRows = await db
      .prepare(
        `SELECT
           category_id,
           COUNT(*) AS total,
           SUM(CASE WHEN status NOT IN ('Resolved', 'Closed') AND is_quarantined = 0 THEN 1 ELSE 0 END) AS open_count,
           SUM(CASE WHEN status IN ('Resolved', 'Closed') THEN 1 ELSE 0 END) AS resolved_count,
           SUM(CASE WHEN sla_risk_level = 'HIGH' AND status NOT IN ('Resolved', 'Closed') AND is_quarantined = 0 THEN 1 ELSE 0 END) AS high_sla_risk,
           SUM(CASE WHEN priority = 'CRITICAL' AND status NOT IN ('Resolved', 'Closed') AND is_quarantined = 0 THEN 1 ELSE 0 END) AS critical_count,
           SUM(CASE WHEN sensitive = 1 THEN 1 ELSE 0 END) AS sensitive_count,
           AVG(CASE WHEN resolution_date IS NOT NULL AND resolution_date != '' THEN GREATEST(0, (NULLIF(resolution_date, '')::date - NULLIF(submission_date, '')::date)::double precision) END) AS avg_days
         FROM grievances
         GROUP BY category_id`
      )
      .all<Record<string, unknown>>();

    const officerRows = await db
      .prepare(
        `SELECT DISTINCT sa.category_id, u.user_id, u.full_name, u.email_demo, u.is_active
         FROM staff_assignments sa
         JOIN users u ON u.user_id = sa.user_id
         WHERE sa.category_id IS NOT NULL AND u.role = 'CATEGORY_OFFICER'
         ORDER BY u.full_name ASC`
      )
      .all<{
        category_id: string;
        user_id: string;
        full_name: string;
        email_demo: string;
        is_active: number;
      }>();

    const statsByCat = new Map(statsRows.map((r) => [String(r.category_id), r]));
    const officersByCat = new Map<
      string,
      Array<{ user_id: string; full_name: string; email_demo: string; is_active: boolean }>
    >();

    for (const row of officerRows) {
      const list = officersByCat.get(row.category_id) ?? [];
      list.push({
        user_id: row.user_id,
        full_name: row.full_name,
        email_demo: row.email_demo,
        is_active: Boolean(row.is_active),
      });
      officersByCat.set(row.category_id, list);
    }

    return categories.map((category) => {
      const s = statsByCat.get(category.category_id);
      return {
        category,
        departmentName:
          deptNameMap.get(category.responsible_department_id) ?? category.responsible_department_id,
        total: Number(s?.total ?? 0),
        openCount: Number(s?.open_count ?? 0),
        resolvedCount: Number(s?.resolved_count ?? 0),
        highSlaRiskCount: Number(s?.high_sla_risk ?? 0),
        criticalCount: Number(s?.critical_count ?? 0),
        sensitiveCount: Number(s?.sensitive_count ?? 0),
        avgResolutionDays: s?.avg_days != null ? Number(Number(s.avg_days).toFixed(1)) : 0,
        assignedOfficers: officersByCat.get(category.category_id) ?? [],
      };
    });
  });
}

export async function getDepartmentOverview(departmentId: string) {
  return getCachedAsync(`dept:overview:${departmentId}`, 15_000, async () => {
    const db = await getDb();
    const departments = await listDepartments();
    const department = departments.find((d) => d.department_id === departmentId);
    if (!department) return null;

    const categories = (await listCategories()).filter((c) => c.responsible_department_id === departmentId);

    const metricsRow = (await db
      .prepare(
        `SELECT
           COUNT(*) AS total,
           SUM(CASE WHEN status NOT IN ('Resolved', 'Closed') THEN 1 ELSE 0 END) AS open_count,
           SUM(CASE WHEN status IN ('Resolved', 'Closed') THEN 1 ELSE 0 END) AS resolved_count,
           SUM(CASE WHEN sla_risk_level = 'HIGH' AND status NOT IN ('Resolved', 'Closed') THEN 1 ELSE 0 END) AS high_sla_risk,
           SUM(CASE WHEN sensitive = 1 THEN 1 ELSE 0 END) AS sensitive_count,
           SUM(CASE WHEN ai_auto_closed = 1 THEN 1 ELSE 0 END) AS ai_auto_closed_count,
           SUM(CASE WHEN status IN ('Resolved', 'Closed') AND resolution_actor = 'HUMAN_OFFICER' THEN 1 ELSE 0 END) AS human_resolved_count,
           AVG(CASE WHEN status IN ('Resolved', 'Closed') AND resolution_date IS NOT NULL AND resolution_date != '' THEN GREATEST(0, (NULLIF(resolution_date, '')::date - NULLIF(submission_date, '')::date)::double precision) END) AS avg_res_days,
           SUM(CASE WHEN status IN ('Resolved', 'Closed') AND resolution_date IS NOT NULL AND resolution_date != '' THEN 1 ELSE 0 END) AS sla_measured_count,
           SUM(CASE WHEN status IN ('Resolved', 'Closed') AND resolution_date IS NOT NULL AND resolution_date != '' AND GREATEST(0, (NULLIF(resolution_date, '')::date - NULLIF(submission_date, '')::date)) <= sla_days THEN 1 ELSE 0 END) AS sla_met_count
         FROM grievances
         WHERE department_id = ? AND is_quarantined = 0`
      )
      .get<Record<string, unknown>>(departmentId)) ?? {};

    const avgResolutionDays =
      metricsRow?.avg_res_days != null ? Number(Number(metricsRow.avg_res_days).toFixed(1)) : 0;
    const slaMeasured = Number(metricsRow?.sla_measured_count ?? 0);
    const slaMetCount = Number(metricsRow?.sla_met_count ?? 0);
    const slaCompliancePct =
      slaMeasured > 0 ? Number(((slaMetCount / slaMeasured) * 100).toFixed(1)) : 100;

    const talukaRows = await db
      .prepare(
        `SELECT broad_location_taluka AS taluka, COUNT(*) AS count
         FROM grievances
         WHERE department_id = ? AND is_quarantined = 0
         GROUP BY broad_location_taluka
         ORDER BY count DESC`
      )
      .all<{ taluka: string; count: number }>(departmentId);
    const talukaBreakdown = talukaRows.map((r) => ({
      taluka: String(r.taluka),
      count: Number(r.count ?? 0),
    }));

    const rawGrievances = await db
      .prepare(
        `SELECT g.*, d.department_name, u_assign.full_name as assigned_officer_name
         FROM grievances g
         LEFT JOIN departments d ON d.department_id = g.department_id
         LEFT JOIN users u_assign ON g.assigned_to_user_id = u_assign.user_id
         WHERE g.department_id = ? AND g.is_quarantined = 0
         ORDER BY g.submission_date DESC, g.grievance_id DESC
         LIMIT 120`
      )
      .all<Record<string, unknown>>(departmentId);

    const grievances = rawGrievances.map((row) => mapGrievance(row, true));

    const incidentRows = await db
      .prepare(
        `SELECT * FROM incidents
         WHERE department_id = ?
         ORDER BY complaint_count DESC, updated_at DESC
         LIMIT 100`
      )
      .all<Record<string, unknown>>(departmentId);

    const incidents: IncidentRecord[] = incidentRows.map((r) => ({
      incident_id: String(r.incident_id),
      title: String(r.title),
      category_id: String(r.category_id),
      department_id: String(r.department_id),
      taluka: String(r.taluka),
      locality: String(r.locality),
      status: String(r.status),
      priority: String(r.priority) as PriorityLevel,
      complaint_count: Number(r.complaint_count),
      created_at: String(r.created_at),
      updated_at: String(r.updated_at),
    }));

    const openTickets = grievances.filter((g) => !["Resolved", "Closed"].includes(g.status));

    const talukaGrid = SAMPLE_TALUKAS.map((taluka) => {
      const tTickets = grievances.filter((g) => g.broad_location_taluka === taluka);
      const tOpen = tTickets.filter((g) => !["Resolved", "Closed"].includes(g.status));
      const tHigh = tOpen.filter((g) => g.sla_risk_level === "HIGH");
      const tClusters = incidents.filter((inc) => inc.taluka === taluka && inc.status !== "Closed");
      return {
        taluka,
        total: tTickets.length,
        openCount: tOpen.length,
        highRiskCount: tHigh.length,
        clusterCount: tClusters.length,
      };
    });

    const feedbackCounts = {
      satisfied: grievances.filter((g) => g.citizen_feedback === "Satisfied").length,
      partial: grievances.filter((g) => g.citizen_feedback === "Partially satisfied").length,
      notSatisfied: grievances.filter((g) => g.citizen_feedback === "Not satisfied").length,
      pending: grievances.filter(
        (g) => !["Satisfied", "Partially satisfied", "Not satisfied"].includes(g.citizen_feedback)
      ).length,
    };

    const priorityCounts = {
      CRITICAL: grievances.filter((g) => g.priority === "CRITICAL").length,
      HIGH: grievances.filter((g) => g.priority === "HIGH").length,
      MEDIUM: grievances.filter((g) => g.priority === "MEDIUM").length,
      LOW: grievances.filter((g) => g.priority === "LOW").length,
    };

    const refTimeMs = Date.now();
    const slaWatchlist = openTickets
      .map((g) => {
        const subMs = new Date(g.submission_date).getTime();
        const daysOpen = Number.isFinite(subMs) ? Math.max(0, Math.round((refTimeMs - subMs) / 86400000)) : 0;
        const overdueBy = Math.max(0, daysOpen - g.sla_days);
        return {
          grievance_id: g.grievance_id,
          subcategory: g.subcategory,
          taluka: g.broad_location_taluka,
          locality: g.broad_location_locality,
          sla_days: g.sla_days,
          daysOpen,
          overdueBy,
          sla_risk_level: g.sla_risk_level,
          sla_risk_score: g.sla_risk_score,
          sensitive: g.sensitive,
          priority: g.priority,
        };
      })
      .sort((a, b) => b.overdueBy - a.overdueBy || b.sla_risk_score - a.sla_risk_score)
      .slice(0, 8);

    const workOrderRows = await db
      .prepare(
        `SELECT work_order_id, grievance_id, department_id, title, status, actor, created_at
         FROM mock_work_orders
         WHERE department_id = ?
         ORDER BY created_at DESC
         LIMIT 8`
      )
      .all<Record<string, unknown>>(departmentId);

    const workOrders = workOrderRows.map((w) => ({
      work_order_id: String(w.work_order_id),
      grievance_id: String(w.grievance_id),
      title: String(w.title),
      status: String(w.status),
      actor: String(w.actor),
      created_at: String(w.created_at),
    }));

    const notifRows = await db
      .prepare(
        `SELECT n.notification_id, n.grievance_id, n.channel, n.recipient_demo, n.message, n.created_at, g.identity_hiding
         FROM mock_notifications n
         JOIN grievances g ON g.grievance_id = n.grievance_id
         WHERE g.department_id = ?
         ORDER BY n.created_at DESC
         LIMIT 8`
      )
      .all<Record<string, unknown>>(departmentId);

    const notifications = notifRows.map((n) => ({
      notification_id: String(n.notification_id),
      grievance_id: String(n.grievance_id),
      channel: String(n.channel),
      recipient_demo: Boolean(n.identity_hiding) ? "Protected Channel Only" : String(n.recipient_demo),
      message: String(n.message),
      created_at: String(n.created_at),
    }));

    const relatedCells =
      departmentId === "D009"
        ? departments.filter((d) => d.department_id === "D017" || d.department_id === "D018")
        : [];

    return {
      department,
      allDepartments: departments.map((d) => ({
        department_id: d.department_id,
        department_name: d.department_name,
      })),
      relatedCells,
      categories,
      metrics: {
        total: Number(metricsRow?.total ?? 0),
        openCount: Number(metricsRow?.open_count ?? 0),
        resolvedCount: Number(metricsRow?.resolved_count ?? 0),
        highSlaRiskCount: Number(metricsRow?.high_sla_risk ?? 0),
        sensitiveCount: Number(metricsRow?.sensitive_count ?? 0),
        sensitiveAutoClosedCount: grievances.filter((g) => g.sensitive && g.ai_auto_closed).length,
        aiAutoClosedCount: Number(metricsRow?.ai_auto_closed_count ?? 0),
        humanResolvedCount: Number(metricsRow?.human_resolved_count ?? 0),
        avgResolutionDays,
        slaCompliancePct,
      },
      talukaBreakdown,
      talukaGrid,
      feedbackCounts,
      priorityCounts,
      slaWatchlist,
      workOrders,
      notifications,
      incidents,
      grievances,
    };
  });
}





