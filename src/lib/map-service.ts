import { getDb } from "@/lib/db";
import { DEFAULT_SUPPORTED_CITIES } from "@/lib/city-service";
import type { PriorityLevel, SessionContext } from "@/lib/types";
import { getEffectiveCatScope, getEffectiveDeptScope, isStaffRole } from "@/lib/auth";
import { getCachedAsync } from "@/lib/server-cache";
import { buildCategoryOfficerOwnershipClause } from "@/lib/category-assignment";

export type SlaState = "BREACHED" | "APPROACHING" | "MODERATE" | "ON_TRACK" | "RESOLVED";

export interface TalukaCentroid {
  lat: number;
  lng: number;
  zone:
    | "NORTHERN & TRIBAL BELT"
    | "CENTRAL & GODAVARI CORRIDOR"
    | "WESTERN & SOUTHERN TALUKAS";
}

/**
 * Verified approximate taluka headquarters coordinates for Nanded District.
 * Exact street-level GPS coordinates are stored on individual grievances when available.
 */
export const NANDED_TALUKA_CENTROIDS: Record<string, TalukaCentroid> = {
  Nanded: { lat: 19.1538, lng: 77.3041, zone: "CENTRAL & GODAVARI CORRIDOR" },
  Ardhapur: { lat: 19.2775, lng: 77.3679, zone: "CENTRAL & GODAVARI CORRIDOR" },
  Mudkhed: { lat: 19.1678, lng: 77.515, zone: "CENTRAL & GODAVARI CORRIDOR" },
  Bhokar: { lat: 19.2165, lng: 77.6695, zone: "CENTRAL & GODAVARI CORRIDOR" },
  Umri: { lat: 19.0485, lng: 77.6745, zone: "CENTRAL & GODAVARI CORRIDOR" },
  Hadgaon: { lat: 19.493, lng: 77.653, zone: "NORTHERN & TRIBAL BELT" },
  Himayatnagar: { lat: 19.3935, lng: 77.8935, zone: "NORTHERN & TRIBAL BELT" },
  Kinwat: { lat: 19.6225, lng: 78.203, zone: "NORTHERN & TRIBAL BELT" },
  Mahur: { lat: 19.8325, lng: 77.915, zone: "NORTHERN & TRIBAL BELT" },
  Loha: { lat: 18.9535, lng: 77.1105, zone: "WESTERN & SOUTHERN TALUKAS" },
  Kandhar: { lat: 18.8855, lng: 77.194, zone: "WESTERN & SOUTHERN TALUKAS" },
  Naigaon: { lat: 18.8935, lng: 77.419, zone: "WESTERN & SOUTHERN TALUKAS" },
  Dharmabad: { lat: 18.8985, lng: 77.8545, zone: "WESTERN & SOUTHERN TALUKAS" },
  Biloli: { lat: 18.771, lng: 77.727, zone: "WESTERN & SOUTHERN TALUKAS" },
  Mukhed: { lat: 18.704, lng: 77.3655, zone: "WESTERN & SOUTHERN TALUKAS" },
  Degloor: { lat: 18.549, lng: 77.575, zone: "WESTERN & SOUTHERN TALUKAS" },
};

/**
 * Documented, configurable area-risk thresholds based on taluka breach concentration.
 */
export const AREA_RISK_THRESHOLDS = {
  criticalBreachRate: 0.3,
  criticalMinBreached: 10,
  criticalOverrideRate: 0.45,
  highAtRiskRate: 0.35,
  moderateAtRiskRate: 0.15,
} as const;

export interface TalukaMapCase {
  grievance_id: string;
  title: string;
  category_id: string;
  category: string;
  subcategory: string;
  department_id: string;
  department_name: string;
  status: string;
  priority: PriorityLevel;
  sla_risk_level: string;
  sla_days: number;
  sla_deadline: string | null;
  sla_state: SlaState;
  remaining_days: number;
  overdue_days: number;
  escalation_status: string;
  assigned_officer_name: string;
  is_resolved: boolean;
  resolved_by: string | null;
  resolution_date: string | null;
  final_decision: string | null;
  resolution_remarks: string | null;
  sensitive: boolean;
  identity_hiding: boolean;
  incident_id: string | null;
  submission_date: string;
  taluka: string;
  locality: string;
  approximate_lat: number | null;
  approximate_lng: number | null;
  location_precision: "VERIFIED_GPS" | "TALUKA_CENTROID" | "UNAVAILABLE";
  ward_name?: string | null;
  resolved_address?: string | null;
  first_attachment_id?: string | null;
}

export interface TalukaMapSummary {
  taluka: string;
  zone: string | null;
  approximateLat: number | null;
  approximateLng: number | null;
  areaRiskLevel: SlaState;
  breachRatePct: number;
  total: number;
  open: number;
  resolved: number;
  breached: number;
  approaching: number;
  moderate: number;
  onTrack: number;
  highSlaRisk: number;
  criticalCount: number;
  incidents: number;
  sensitiveCount: number;
  topCategories: Array<{ category_id: string; subcategory: string; count: number; breachedCount: number }>;
  highestRiskCategories: Array<{ category_id: string; subcategory: string; breachedCount: number; approachingCount: number; total: number }>;
  departmentDistribution: Array<{ department_id: string; department_name: string; total: number; open: number; breached: number }>;
  cases: TalukaMapCase[];
}

export interface MapSummaryTotals {
  total: number;
  open: number;
  breached: number;
  approaching: number;
  moderate: number;
  onTrack: number;
  resolved: number;
  critical: number;
  unmappedCount: number;
  verifiedGpsCount?: number;
  totalIncidents?: number;
  groupedGrievances?: number;
  pendingCount?: number;
  inProgressCount?: number;
  disputedCount?: number;
  statusBreakdown?: {
    submitted: number;
    inProgress: number;
    forwarded: number;
    resolved: number;
    closed: number;
    reopened: number;
    other: number;
  };
}

export interface MapFilterInput {
  departmentId?: string;
  categoryId?: string;
  status?: string;
  slaRisk?: string;
  slaState?: string;
  priority?: string;
  taluka?: string;
  locality?: string;
  assignedOfficerId?: string;
  confirmedIncidentsOnly?: boolean;
  city?: string;
  dateFrom?: string;
  dateTo?: string;
  bbox?: { minLng: number; minLat: number; maxLng: number; maxLat: number };
  limit?: number;
}

function computeSlaMetrics(row: {
  status: string;
  sla_days: number | null;
  sla_risk_level: string | null;
  submission_date: string;
}): {
  sla_days: number;
  sla_deadline: string | null;
  sla_state: SlaState;
  remaining_days: number;
  overdue_days: number;
  escalation_status: string;
  is_resolved: boolean;
} {
  const slaDays = Number(row.sla_days || 5);
  // Canonical resolved rule from grievance-service.ts: only Resolved and Closed are final
  const isResolved = row.status === "Resolved" || row.status === "Closed";
  const subMs = Date.parse(row.submission_date);
  let slaDeadline: string | null = null;
  let elapsedDays = 0;

  if (!Number.isNaN(subMs)) {
    const deadlineMs = subMs + slaDays * 86400000;
    slaDeadline = new Date(deadlineMs).toISOString().slice(0, 10);
    elapsedDays = Math.max(0, (Date.now() - subMs) / 86400000);
  }

  // Matches SQLite julianday('now') - julianday(submission_date) > sla_days
  const isOverdue = !isResolved && elapsedDays > slaDays;
  const overdueDays = isOverdue ? Math.max(1, Math.ceil(elapsedDays - slaDays)) : 0;
  const remainingDays = isResolved || isOverdue ? 0 : Math.max(0, Math.ceil(slaDays - elapsedDays));
  const risk = String(row.sla_risk_level || "LOW").toUpperCase();

  let slaState: SlaState = "ON_TRACK";
  if (isResolved) {
    slaState = "RESOLVED";
  } else if (isOverdue) {
    slaState = "BREACHED";
  } else if (risk === "HIGH" || remainingDays <= 1 || elapsedDays >= slaDays * 0.75) {
    slaState = "APPROACHING";
  } else if (risk === "MEDIUM") {
    slaState = "MODERATE";
  }

  let escalationStatus = "Within SLA";
  if (isResolved) {
    escalationStatus = "Resolved";
  } else if (slaState === "BREACHED") {
    escalationStatus = "Escalated (SLA Breached)";
  } else if (slaState === "APPROACHING") {
    escalationStatus = "Approaching Escalation";
  }

  return {
    sla_days: slaDays,
    sla_deadline: slaDeadline,
    sla_state: slaState,
    remaining_days: remainingDays,
    overdue_days: overdueDays,
    escalation_status: escalationStatus,
    is_resolved: isResolved,
  };
}

function classifyTalukaAreaRisk(counts: {
  total: number;
  open: number;
  breached: number;
  approaching: number;
  moderate: number;
}): { areaRiskLevel: SlaState; breachRatePct: number } {
  if (counts.total === 0) return { areaRiskLevel: "ON_TRACK", breachRatePct: 0 };
  const breachRate = counts.breached / counts.total;
  const atRiskRate = (counts.breached + counts.approaching) / counts.total;
  const breachRatePct = Math.round(breachRate * 100);

  if (counts.open === 0) {
    return { areaRiskLevel: "RESOLVED", breachRatePct };
  }
  if (
    (counts.breached >= AREA_RISK_THRESHOLDS.criticalMinBreached &&
      breachRate >= AREA_RISK_THRESHOLDS.criticalBreachRate) ||
    (counts.breached >= 3 && breachRate >= AREA_RISK_THRESHOLDS.criticalOverrideRate)
  ) {
    return { areaRiskLevel: "BREACHED", breachRatePct };
  }
  if (atRiskRate >= AREA_RISK_THRESHOLDS.highAtRiskRate) {
    return { areaRiskLevel: "APPROACHING", breachRatePct };
  }
  if (counts.moderate > 0 || atRiskRate >= AREA_RISK_THRESHOLDS.moderateAtRiskRate) {
    return { areaRiskLevel: "MODERATE", breachRatePct };
  }
  return { areaRiskLevel: "ON_TRACK", breachRatePct };
}

const SLA_STATE_SORT_WEIGHT: Record<SlaState, number> = {
  BREACHED: 0,
  APPROACHING: 1,
  MODERATE: 2,
  ON_TRACK: 3,
  RESOLVED: 4,
};

export async function getDepartmentMapData(session: SessionContext, filters: MapFilterInput) {
  if (!session.isAuthenticated || !session.userId) {
    throw new Error("FORBIDDEN_MAP_ACCESS");
  }
  if (!isStaffRole(session.role) && session.role !== "DEPT_STAFF" && session.role !== "CITIZEN") {
    throw new Error("FORBIDDEN_MAP_ACCESS");
  }

  const scopeKey =
    session.role === "ADMIN"
      ? "admin:map"
      : session.role === "CITIZEN"
        ? `cit:map:${session.userId}`
        : session.role === "DEPT_STAFF"
          ? `staff:map:${session.userId}`
          : session.role === "CATEGORY_OFFICER"
            ? `cat:map:${session.userId ?? "anon"}:${getEffectiveCatScope(session).join(",")}`
            : `dept:map:${session.role}:${getEffectiveDeptScope(session).join(",")}:${getEffectiveCatScope(session).join(",")}`;
  const cacheKey = `${scopeKey}:${JSON.stringify(filters)}`;

  return getCachedAsync(cacheKey, 30_000, () => computeDepartmentMapData(session, filters));
}

async function computeDepartmentMapData(session: SessionContext, filters: MapFilterInput) {

  const db = await getDb();
  const whereClauses: string[] = ["g.is_quarantined = 0"];
  const params: Array<string | number> = [];

  if (session.role === "CITIZEN" && session.userId) {
    whereClauses.push("g.citizen_user_id = ?");
    params.push(session.userId);
  }
  if (session.role === "DEPT_STAFF" && session.userId) {
    whereClauses.push(
      "(g.assigned_to_user_id = ? OR EXISTS (SELECT 1 FROM staff_tasks st WHERE st.grievance_id = g.grievance_id AND st.assigned_user_id = ?))"
    );
    params.push(session.userId, session.userId);
  }
  if (session.role === "DEPT_OFFICER") {
    const depts = getEffectiveDeptScope(session);
    if (depts.length > 0) {
      whereClauses.push(`g.department_id IN (${depts.map(() => "?").join(",")})`);
      params.push(...depts);
    }
  }
  if (session.role === "CATEGORY_OFFICER") {
    const cats = getEffectiveCatScope(session);
    if (cats.length > 0) {
      whereClauses.push(`g.category_id IN (${cats.map(() => "?").join(",")})`);
      params.push(...cats);
    }
    const owner = buildCategoryOfficerOwnershipClause(session.userId, "g");
    whereClauses.push(owner.clause);
    params.push(...owner.params);
  }

  if (filters.departmentId && filters.departmentId !== "ALL") {
    whereClauses.push("g.department_id = ?");
    params.push(filters.departmentId);
  }
  if (filters.categoryId && filters.categoryId !== "ALL") {
    whereClauses.push("g.category_id = ?");
    params.push(filters.categoryId);
  }
  if (filters.status && filters.status !== "ALL") {
    if (filters.status === "__PENDING__") {
      whereClauses.push(
        "g.status NOT IN ('Resolved','Closed','Disputed','Reopened','In Progress','Forwarded to Officer','Grievance Officer Review')"
      );
    } else if (filters.status === "__IN_PROGRESS__") {
      whereClauses.push("g.status IN ('In Progress','Forwarded to Officer','Grievance Officer Review')");
    } else if (filters.status === "__RESOLVED__") {
      whereClauses.push("g.status IN ('Resolved','Closed')");
    } else if (filters.status === "__DISPUTED__") {
      whereClauses.push("g.status IN ('Disputed','Reopened')");
    } else {
      whereClauses.push("g.status = ?");
      params.push(filters.status);
    }
  }
  if (filters.assignedOfficerId && filters.assignedOfficerId !== "ALL") {
    if (filters.assignedOfficerId === "__UNASSIGNED__") {
      whereClauses.push("(g.assigned_to_user_id IS NULL OR g.assigned_to_user_id = '')");
    } else {
      whereClauses.push("g.assigned_to_user_id = ?");
      params.push(filters.assignedOfficerId);
    }
  }
  if (filters.slaRisk && filters.slaRisk !== "ALL") {
    whereClauses.push("g.sla_risk_level = ?");
    params.push(filters.slaRisk);
  }
  if (filters.priority && filters.priority !== "ALL") {
    whereClauses.push("g.priority = ?");
    params.push(filters.priority);
  }
  if (filters.city && filters.city !== "ALL") {
    const cityCfg = DEFAULT_SUPPORTED_CITIES.find(
      (c) => c.city.toLowerCase() === filters.city!.toLowerCase()
    );
    const cityTalukas = cityCfg
      ? Array.from(new Set([cityCfg.city, ...cityCfg.talukas]))
      : [filters.city];
    whereClauses.push(
      `LOWER(COALESCE(NULLIF(TRIM(g.broad_location_taluka), ''), 'Unspecified')) IN (${cityTalukas.map(() => "LOWER(?)").join(",")})`
    );
    params.push(...cityTalukas);
  }
  if (filters.taluka && filters.taluka !== "ALL") {
    whereClauses.push("COALESCE(NULLIF(TRIM(g.broad_location_taluka), ''), 'Unspecified') = ?");
    params.push(filters.taluka);
  }
  if (filters.locality && filters.locality !== "ALL") {
    whereClauses.push("COALESCE(NULLIF(TRIM(g.broad_location_locality), ''), 'Unspecified') = ?");
    params.push(filters.locality);
  }
  if (filters.confirmedIncidentsOnly) {
    whereClauses.push("g.incident_id IS NOT NULL");
  }
  if (filters.dateFrom) {
    whereClauses.push("g.submission_date >= ?");
    params.push(filters.dateFrom);
  }
  if (filters.dateTo) {
    whereClauses.push("g.submission_date <= ?");
    params.push(filters.dateTo);
  }
  if (filters.bbox) {
    whereClauses.push("g.latitude IS NOT NULL AND g.longitude IS NOT NULL");
    whereClauses.push("g.latitude BETWEEN ? AND ?");
    whereClauses.push("g.longitude BETWEEN ? AND ?");
    params.push(filters.bbox.minLat, filters.bbox.maxLat, filters.bbox.minLng, filters.bbox.maxLng);
  }

  const maxRows = Math.min(5000, Math.max(50, filters.limit ?? 5000));

  const sql = `
    SELECT
      g.grievance_id,
      g.category_id,
      g.category,
      g.subcategory,
      g.department_id,
      COALESCE(d.department_name, g.department_id) AS department_name,
      g.broad_location_taluka,
      g.broad_location_locality,
      g.latitude,
      g.longitude,
      g.resolved_address,
      g.ward_name,
      g.submission_date,
      g.resolution_date,
      g.resolution_actor,
      g.resolution_text,
      g.status,
      g.priority,
      g.sla_days,
      g.sla_risk_level,
      g.sensitive,
      g.identity_hiding,
      g.incident_id,
      g.ai_summary,
      COALESCE(u.full_name, g.assigned_team, 'Unassigned') AS assigned_officer_name,
      (SELECT a.attachment_id FROM attachments a WHERE a.grievance_id = g.grievance_id LIMIT 1) AS first_attachment_id
    FROM grievances g
    LEFT JOIN departments d ON d.department_id = g.department_id
    LEFT JOIN users u ON u.user_id = g.assigned_to_user_id
    WHERE ${whereClauses.join(" AND ")}
    ORDER BY g.submission_date DESC, g.grievance_id DESC
    LIMIT ${maxRows}
  `;

  const rows = await db.prepare(sql).all<{
    grievance_id: string;
    category_id: string;
    category: string;
    subcategory: string;
    department_id: string;
    department_name: string;
    broad_location_taluka: string;
    broad_location_locality: string;
    latitude: number | null;
    longitude: number | null;
    resolved_address: string | null;
    ward_name: string | null;
    submission_date: string;
    resolution_date: string | null;
    resolution_actor: string | null;
    resolution_text: string | null;
    status: string;
    priority: PriorityLevel;
    sla_days: number | null;
    sla_risk_level: string;
    sensitive: number;
    identity_hiding: number;
    incident_id: string | null;
    ai_summary: string | null;
    assigned_officer_name: string;
    first_attachment_id: string | null;
  }>(...params);

  const summary: MapSummaryTotals = {
    total: 0,
    open: 0,
    breached: 0,
    approaching: 0,
    moderate: 0,
    onTrack: 0,
    resolved: 0,
    critical: 0,
    unmappedCount: 0,
    verifiedGpsCount: 0,
    statusBreakdown: {
      submitted: 0,
      inProgress: 0,
      forwarded: 0,
      resolved: 0,
      closed: 0,
      reopened: 0,
      other: 0,
    },
  };
  const availableTalukaSet = new Set<string>();
  const availableLocalitySet = new Set<string>();

  const talukaBuckets = new Map<
    string,
    {
      taluka: string;
      total: number;
      open: number;
      resolved: number;
      breached: number;
      approaching: number;
      moderate: number;
      onTrack: number;
      highSlaRisk: number;
      criticalCount: number;
      incidents: Set<string>;
      sensitiveCount: number;
      categories: Map<
        string,
        {
          category_id: string;
          subcategory: string;
          count: number;
          breachedCount: number;
          approachingCount: number;
        }
      >;
      departments: Map<
        string,
        { department_id: string; department_name: string; total: number; open: number; breached: number }
      >;
      cases: TalukaMapCase[];
    }
  >();

  const seenIds = new Set<string>();
  const allMappedCases: TalukaMapCase[] = [];

  for (const row of rows) {
    // Guarantee strict unique grievance_id aggregation even if joins ever duplicate rows
    if (seenIds.has(row.grievance_id)) continue;
    seenIds.add(row.grievance_id);

    const sla = computeSlaMetrics(row);
    if (filters.slaState && filters.slaState !== "ALL" && sla.sla_state !== filters.slaState) {
      continue;
    }

    const taluka = row.broad_location_taluka?.trim() || "Unspecified";
    const centroid = NANDED_TALUKA_CENTROIDS[taluka] ?? null;
    const isSensitive = Boolean(row.sensitive) || Boolean(row.identity_hiding);
    const isResolved = sla.is_resolved;

    summary.total += 1;
    if (isResolved) {
      summary.resolved += 1;
    } else {
      summary.open += 1;
    }
    if (sla.sla_state === "BREACHED") summary.breached += 1;
    else if (sla.sla_state === "APPROACHING") summary.approaching += 1;
    else if (sla.sla_state === "MODERATE") summary.moderate += 1;
    else if (sla.sla_state === "ON_TRACK") summary.onTrack += 1;

    const hasVerifiedCoords =
      typeof row.latitude === "number" &&
      typeof row.longitude === "number" &&
      Number.isFinite(row.latitude) &&
      Number.isFinite(row.longitude);

    availableTalukaSet.add(taluka);
    if (!isSensitive && row.broad_location_locality?.trim()) {
      availableLocalitySet.add(row.broad_location_locality.trim());
    }

    if (row.priority === "CRITICAL") summary.critical += 1;
    if (hasVerifiedCoords) summary.verifiedGpsCount = (summary.verifiedGpsCount ?? 0) + 1;
    if (!hasVerifiedCoords && !centroid) summary.unmappedCount += 1;

    if (summary.statusBreakdown) {
      if (row.status === "Submitted") summary.statusBreakdown.submitted += 1;
      else if (row.status === "In Progress") summary.statusBreakdown.inProgress += 1;
      else if (row.status === "Forwarded to Officer") summary.statusBreakdown.forwarded += 1;
      else if (row.status === "Resolved") summary.statusBreakdown.resolved += 1;
      else if (row.status === "Closed") summary.statusBreakdown.closed += 1;
      else if (row.status === "Reopened") summary.statusBreakdown.reopened += 1;
      else summary.statusBreakdown.other += 1;
    }

    const resolvedBy = isResolved
      ? row.resolution_actor === "HUMAN_OFFICER"
        ? row.assigned_officer_name !== "Unassigned"
          ? row.assigned_officer_name
          : "Authorized Human Officer"
        : row.resolution_actor || "Authorized Officer"
      : null;

    const resolutionRemarks = isResolved
      ? isSensitive
        ? "Protected Remarks (Open authorized detail view)"
        : row.resolution_text?.trim() || "Resolved per department SOP"
      : null;

    const mappedCase: TalukaMapCase = {
      grievance_id: row.grievance_id,
      title: row.ai_summary?.trim() ? row.ai_summary.trim() : row.subcategory || row.category,
      category_id: row.category_id,
      category: row.category,
      subcategory: row.subcategory,
      department_id: row.department_id,
      department_name: row.department_name,
      status: row.status,
      priority: row.priority,
      sla_risk_level: row.sla_risk_level,
      sla_days: sla.sla_days,
      sla_deadline: sla.sla_deadline,
      sla_state: sla.sla_state,
      remaining_days: sla.remaining_days,
      overdue_days: sla.overdue_days,
      escalation_status: sla.escalation_status,
      assigned_officer_name: row.assigned_officer_name,
      is_resolved: isResolved,
      resolved_by: resolvedBy,
      resolution_date: isResolved ? row.resolution_date || null : null,
      final_decision: isResolved ? row.status : null,
      resolution_remarks: resolutionRemarks ? resolutionRemarks.slice(0, 160) : null,
      sensitive: Boolean(row.sensitive),
      identity_hiding: Boolean(row.identity_hiding),
      incident_id: row.incident_id,
      submission_date: row.submission_date,
      taluka,
      locality: isSensitive ? "Protected Locality (Ward-level only)" : row.broad_location_locality,
      approximate_lat: hasVerifiedCoords ? Number(row.latitude) : centroid?.lat ?? null,
      approximate_lng: hasVerifiedCoords ? Number(row.longitude) : centroid?.lng ?? null,
      location_precision: hasVerifiedCoords
        ? "VERIFIED_GPS"
        : centroid
          ? "TALUKA_CENTROID"
          : "UNAVAILABLE",
      ward_name: row.ward_name ? String(row.ward_name) : null,
      resolved_address: isSensitive ? null : (row.resolved_address ? String(row.resolved_address) : null),
      first_attachment_id: !isSensitive && row.first_attachment_id ? String(row.first_attachment_id) : null,
    };

    if (hasVerifiedCoords || centroid !== null) {
      allMappedCases.push(mappedCase);
    }

    if (!talukaBuckets.has(taluka)) {
      talukaBuckets.set(taluka, {
        taluka,
        total: 0,
        open: 0,
        resolved: 0,
        breached: 0,
        approaching: 0,
        moderate: 0,
        onTrack: 0,
        highSlaRisk: 0,
        criticalCount: 0,
        incidents: new Set(),
        sensitiveCount: 0,
        categories: new Map(),
        departments: new Map(),
        cases: [],
      });
    }

    const bucket = talukaBuckets.get(taluka)!;
    bucket.total += 1;
    if (isResolved) bucket.resolved += 1;
    else bucket.open += 1;

    if (sla.sla_state === "BREACHED") bucket.breached += 1;
    else if (sla.sla_state === "APPROACHING") bucket.approaching += 1;
    else if (sla.sla_state === "MODERATE") bucket.moderate += 1;
    else if (sla.sla_state === "ON_TRACK") bucket.onTrack += 1;

    if (row.sla_risk_level === "HIGH") bucket.highSlaRisk += 1;
    if (row.priority === "CRITICAL") bucket.criticalCount += 1;
    if (row.incident_id) bucket.incidents.add(row.incident_id);
    if (isSensitive) bucket.sensitiveCount += 1;

    const catEntry = bucket.categories.get(row.category_id) || {
      category_id: row.category_id,
      subcategory: row.subcategory,
      count: 0,
      breachedCount: 0,
      approachingCount: 0,
    };
    catEntry.count += 1;
    if (sla.sla_state === "BREACHED") catEntry.breachedCount += 1;
    if (sla.sla_state === "APPROACHING") catEntry.approachingCount += 1;
    bucket.categories.set(row.category_id, catEntry);

    const deptEntry = bucket.departments.get(row.department_id) || {
      department_id: row.department_id,
      department_name: row.department_name,
      total: 0,
      open: 0,
      breached: 0,
    };
    deptEntry.total += 1;
    if (!isResolved) deptEntry.open += 1;
    if (sla.sla_state === "BREACHED") deptEntry.breached += 1;
    bucket.departments.set(row.department_id, deptEntry);

    bucket.cases.push(mappedCase);
  }

  const talukas: TalukaMapSummary[] = Array.from(talukaBuckets.values())
    .map((b) => {
      const centroid = NANDED_TALUKA_CENTROIDS[b.taluka] ?? null;
      const riskInfo = classifyTalukaAreaRisk(b);
      const sortedCases = b.cases
        .sort((a, z) => {
          const wDiff = SLA_STATE_SORT_WEIGHT[a.sla_state] - SLA_STATE_SORT_WEIGHT[z.sla_state];
          if (wDiff !== 0) return wDiff;
          return z.submission_date.localeCompare(a.submission_date);
        })
        .slice(0, 30);

      const catValues = Array.from(b.categories.values());

      return {
        taluka: b.taluka,
        zone: centroid?.zone ?? null,
        approximateLat: centroid?.lat ?? null,
        approximateLng: centroid?.lng ?? null,
        areaRiskLevel: riskInfo.areaRiskLevel,
        breachRatePct: riskInfo.breachRatePct,
        total: b.total,
        open: b.open,
        resolved: b.resolved,
        breached: b.breached,
        approaching: b.approaching,
        moderate: b.moderate,
        onTrack: b.onTrack,
        highSlaRisk: b.highSlaRisk,
        criticalCount: b.criticalCount,
        incidents: b.incidents.size,
        sensitiveCount: b.sensitiveCount,
        topCategories: [...catValues]
          .sort((a, z) => z.count - a.count)
          .slice(0, 5)
          .map((c) => ({
            category_id: c.category_id,
            subcategory: c.subcategory,
            count: c.count,
            breachedCount: c.breachedCount,
          })),
        highestRiskCategories: [...catValues]
          .filter((c) => c.breachedCount > 0 || c.approachingCount > 0)
          .sort((a, z) => z.breachedCount - a.breachedCount || z.approachingCount - a.approachingCount)
          .slice(0, 3)
          .map((c) => ({
            category_id: c.category_id,
            subcategory: c.subcategory,
            breachedCount: c.breachedCount,
            approachingCount: c.approachingCount,
            total: c.count,
          })),
        departmentDistribution: Array.from(b.departments.values())
          .sort((a, z) => z.total - a.total)
          .slice(0, 5),
        // Cases are already returned in mapMarkers[]; avoid duplicating all case payloads per taluka
        cases: [],
      };
    })
    .sort((a, b) => b.breached - a.breached || b.open - a.open || b.total - a.total);

  // Return ALL mapped unique complaints so cluster counts on the map reconcile 100% with DB & table
  const mapMarkers = allMappedCases.sort((a, b) => {
    const wDiff = SLA_STATE_SORT_WEIGHT[a.sla_state] - SLA_STATE_SORT_WEIGHT[b.sla_state];
    if (wDiff !== 0) return wDiff;
    return b.submission_date.localeCompare(a.submission_date);
  });

  // Compute Geospatial Intelligence right-side analytics & incident clusters from scoped cases
  const distinctIncidentIds = new Set<string>();
  let groupedGrievances = 0;
  let pendingCount = 0;
  let inProgressCount = 0;
  let disputedCount = 0;

  const areaCounts = new Map<string, { area: string; taluka: string; count: number; openCount: number }>();
  const deptCounts = new Map<string, { department_id: string; department_name: string; count: number }>();
  const catCounts = new Map<string, { category_id: string; category: string; count: number }>();
  const incClusterMap = new Map<
    string,
    {
      incident_id: string;
      complaint_count: number;
      department_name: string;
      locality: string;
      status: string;
      latSum: number;
      lngSum: number;
      coordCount: number;
    }
  >();

  for (const m of allMappedCases) {
    if (m.incident_id) {
      distinctIncidentIds.add(m.incident_id);
      groupedGrievances++;
      const ic = incClusterMap.get(m.incident_id) ?? {
        incident_id: m.incident_id,
        complaint_count: 0,
        department_name: m.department_name,
        locality: m.locality,
        status: m.status,
        latSum: 0,
        lngSum: 0,
        coordCount: 0,
      };
      ic.complaint_count++;
      if (typeof m.approximate_lat === "number" && typeof m.approximate_lng === "number") {
        ic.latSum += m.approximate_lat;
        ic.lngSum += m.approximate_lng;
        ic.coordCount++;
      }
      incClusterMap.set(m.incident_id, ic);
    }

    if (m.status === "Disputed" || m.status === "Reopened") {
      disputedCount++;
    } else if (m.is_resolved) {
      // counted in summary.resolved
    } else if (
      m.status === "In Progress" ||
      m.status === "Forwarded to Officer" ||
      m.status === "Grievance Officer Review"
    ) {
      inProgressCount++;
    } else {
      pendingCount++;
    }

    const areaLabel = m.sensitive || m.identity_hiding ? m.taluka : m.locality || m.taluka;
    const areaKey = `${areaLabel}::${m.taluka}`;
    const aEntry = areaCounts.get(areaKey) ?? { area: areaLabel, taluka: m.taluka, count: 0, openCount: 0 };
    aEntry.count++;
    if (!m.is_resolved) aEntry.openCount++;
    areaCounts.set(areaKey, aEntry);

    const dEntry = deptCounts.get(m.department_id) ?? {
      department_id: m.department_id,
      department_name: m.department_name,
      count: 0,
    };
    dEntry.count++;
    deptCounts.set(m.department_id, dEntry);

    const cName = m.category || m.subcategory;
    const cKey = m.category_id || cName;
    const cEntry = catCounts.get(cKey) ?? { category_id: m.category_id, category: cName, count: 0 };
    cEntry.count++;
    catCounts.set(cKey, cEntry);
  }

  // Ensure all authorized active departments appear dynamically in departmentDistribution (even with 0 matching cases)
  const deptScope = session.role === "DEPT_OFFICER" ? getEffectiveDeptScope(session) : [];
  if (session.role === "ADMIN" || session.role === "DEPT_OFFICER") {
    const allDepts = await db
      .prepare("SELECT department_id, department_name FROM departments ORDER BY department_id ASC")
      .all<{ department_id: string; department_name: string }>();
    for (const d of allDepts) {
      if (session.role === "DEPT_OFFICER" && deptScope.length > 0 && !deptScope.includes(d.department_id)) {
        continue;
      }
      if (!deptCounts.has(d.department_id)) {
        deptCounts.set(d.department_id, {
          department_id: d.department_id,
          department_name: d.department_name,
          count: 0,
        });
      }
    }
  }

  const activeOfficers =
    isStaffRole(session.role)
      ? await db
          .prepare(
            `SELECT user_id, full_name, role
             FROM users
             WHERE is_active = 1 AND role IN ('DEPT_OFFICER', 'CATEGORY_OFFICER', 'DEPT_STAFF')
             ORDER BY full_name ASC`
          )
          .all<{ user_id: string; full_name: string; role: string }>()
      : [];

  summary.totalIncidents = distinctIncidentIds.size;
  summary.groupedGrievances = groupedGrievances;
  summary.pendingCount = pendingCount;
  summary.inProgressCount = inProgressCount;
  summary.disputedCount = disputedCount;

  const incidentClusters = Array.from(incClusterMap.values())
    .filter((ic) => ic.coordCount > 0)
    .map((ic) => ({
      incident_id: ic.incident_id,
      complaint_count: ic.complaint_count,
      department_name: ic.department_name,
      locality: ic.locality,
      status: ic.status,
      lat: Number((ic.latSum / ic.coordCount).toFixed(6)),
      lng: Number((ic.lngSum / ic.coordCount).toFixed(6)),
    }))
    .sort((a, b) => b.complaint_count - a.complaint_count);

  return {
    ok: true,
    precisionNotice:
      "Displays exact citizen-selected GPS pins where recorded and verified taluka-level coordinates for historical records without GPS.",
    riskThresholds: AREA_RISK_THRESHOLDS,
    scopeRole: session.role,
    summary,
    talukas,
    availableTalukas: Array.from(availableTalukaSet).sort(),
    availableLocalities: Array.from(availableLocalitySet).sort(),
    availableOfficers: activeOfficers,
    lastUpdated: new Date().toISOString(),
    mapMarkers,
    markersTruncated: false,
    totalMappedCases: allMappedCases.length,
    analytics: {
      areaRanking: Array.from(areaCounts.values())
        .sort((a, b) => b.count - a.count)
        .slice(0, 10),
      statusDistribution: {
        pending: pendingCount,
        inProgress: inProgressCount,
        resolved: summary.resolved,
        disputed: disputedCount,
      },
      departmentDistribution: Array.from(deptCounts.values())
        .sort((a, b) => b.count - a.count || a.department_name.localeCompare(b.department_name)),
      categoryDistribution: Array.from(catCounts.values())
        .sort((a, b) => b.count - a.count)
        .slice(0, 10),
    },
    incidentClusters,
  };
}
