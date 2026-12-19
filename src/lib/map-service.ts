import { getDb } from "@/lib/db";
import type { PriorityLevel, SessionContext } from "@/lib/types";
import { getEffectiveCatScope, getEffectiveDeptScope, isStaffRole } from "@/lib/auth";

export type SlaState = "BREACHED" | "APPROACHING" | "MODERATE" | "ON_TRACK" | "RESOLVED";

export interface TalukaCentroid {
  lat: number;
  lng: number;
  zone: "NORTHERN & TRIBAL BELT" | "CENTRAL & GODAVARI CORRIDOR" | "WESTERN & SOUTHERN TALUKAS";
}

/**
 * Verified approximate taluka headquarters coordinates for Nanded District, Maharashtra.
 * Exact street-level GPS coordinates are not stored in the grievances table; markers use
 * these taluka-level coordinates and explicitly report location_precision = "TALUKA_CENTROID".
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
  sensitive: boolean;
  identity_hiding: boolean;
  incident_id: string | null;
  submission_date: string;
  taluka: string;
  locality: string;
  approximate_lat: number | null;
  approximate_lng: number | null;
  location_precision: "TALUKA_CENTROID" | "UNAVAILABLE";
}

export interface TalukaMapSummary {
  taluka: string;
  zone: string | null;
  approximateLat: number | null;
  approximateLng: number | null;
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
  topCategories: Array<{ category_id: string; subcategory: string; count: number }>;
  cases: TalukaMapCase[];
}

export interface MapSummaryTotals {
  total: number;
  breached: number;
  approaching: number;
  moderate: number;
  onTrack: number;
  resolved: number;
  critical: number;
  unmappedCount: number;
}

export interface MapFilterInput {
  departmentId?: string;
  categoryId?: string;
  status?: string;
  slaRisk?: string;
  slaState?: string;
  priority?: string;
  taluka?: string;
  confirmedIncidentsOnly?: boolean;
  dateFrom?: string;
  dateTo?: string;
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
} {
  const slaDays = Number(row.sla_days || 7);
  const isResolved = row.status === "Resolved" || row.status === "Closed";
  const subMs = Date.parse(row.submission_date);
  let slaDeadline: string | null = null;
  let elapsedDays = 0;

  if (!Number.isNaN(subMs)) {
    const deadlineMs = subMs + slaDays * 86400000;
    slaDeadline = new Date(deadlineMs).toISOString().slice(0, 10);
    elapsedDays = Math.max(0, (Date.now() - subMs) / 86400000);
  }

  const remainingDays = Math.ceil(slaDays - elapsedDays);
  const overdueDays = !isResolved && remainingDays < 0 ? Math.abs(remainingDays) : 0;
  const risk = String(row.sla_risk_level || "LOW").toUpperCase();

  let slaState: SlaState = "ON_TRACK";
  if (isResolved) {
    slaState = "RESOLVED";
  } else if (overdueDays > 0) {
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
  };
}

const SLA_STATE_SORT_WEIGHT: Record<SlaState, number> = {
  BREACHED: 0,
  APPROACHING: 1,
  MODERATE: 2,
  ON_TRACK: 3,
  RESOLVED: 4,
};

export function getDepartmentMapData(session: SessionContext, filters: MapFilterInput) {
  if (!isStaffRole(session.role)) {
    throw new Error("FORBIDDEN_MAP_ACCESS");
  }

  const db = getDb();
  const whereClauses: string[] = ["g.is_quarantined = 0"];
  const params: Array<string | number> = [];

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
    whereClauses.push("g.status = ?");
    params.push(filters.status);
  }
  if (filters.slaRisk && filters.slaRisk !== "ALL") {
    whereClauses.push("g.sla_risk_level = ?");
    params.push(filters.slaRisk);
  }
  if (filters.priority && filters.priority !== "ALL") {
    whereClauses.push("g.priority = ?");
    params.push(filters.priority);
  }
  if (filters.taluka && filters.taluka !== "ALL") {
    whereClauses.push("COALESCE(NULLIF(TRIM(g.broad_location_taluka), ''), 'Unspecified') = ?");
    params.push(filters.taluka);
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
      g.submission_date,
      g.status,
      g.priority,
      g.sla_days,
      g.sla_risk_level,
      g.sensitive,
      g.identity_hiding,
      g.incident_id,
      g.ai_summary,
      COALESCE(u.full_name, g.assigned_team, 'Unassigned') AS assigned_officer_name
    FROM grievances g
    LEFT JOIN departments d ON d.department_id = g.department_id
    LEFT JOIN users u ON u.user_id = g.assigned_to_user_id
    WHERE ${whereClauses.join(" AND ")}
    ORDER BY g.submission_date DESC, g.grievance_id DESC
  `;

  const rows = db.prepare(sql).all(...params) as Array<{
    grievance_id: string;
    category_id: string;
    category: string;
    subcategory: string;
    department_id: string;
    department_name: string;
    broad_location_taluka: string;
    broad_location_locality: string;
    submission_date: string;
    status: string;
    priority: PriorityLevel;
    sla_days: number | null;
    sla_risk_level: string;
    sensitive: number;
    identity_hiding: number;
    incident_id: string | null;
    ai_summary: string | null;
    assigned_officer_name: string;
  }>;

  const summary: MapSummaryTotals = {
    total: 0,
    breached: 0,
    approaching: 0,
    moderate: 0,
    onTrack: 0,
    resolved: 0,
    critical: 0,
    unmappedCount: 0,
  };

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
      categories: Map<string, { category_id: string; subcategory: string; count: number }>;
      cases: TalukaMapCase[];
    }
  >();

  const allMappedCases: TalukaMapCase[] = [];

  for (const row of rows) {
    const sla = computeSlaMetrics(row);
    if (filters.slaState && filters.slaState !== "ALL" && sla.sla_state !== filters.slaState) {
      continue;
    }

    const taluka = row.broad_location_taluka?.trim() || "Unspecified";
    const centroid = NANDED_TALUKA_CENTROIDS[taluka] ?? null;
    const isSensitive = Boolean(row.sensitive) || Boolean(row.identity_hiding);
    const isResolved = sla.sla_state === "RESOLVED";

    summary.total += 1;
    if (sla.sla_state === "BREACHED") summary.breached += 1;
    else if (sla.sla_state === "APPROACHING") summary.approaching += 1;
    else if (sla.sla_state === "MODERATE") summary.moderate += 1;
    else if (sla.sla_state === "ON_TRACK") summary.onTrack += 1;
    else if (sla.sla_state === "RESOLVED") summary.resolved += 1;

    if (row.priority === "CRITICAL") summary.critical += 1;
    if (!centroid) summary.unmappedCount += 1;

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
      sensitive: Boolean(row.sensitive),
      identity_hiding: Boolean(row.identity_hiding),
      incident_id: row.incident_id,
      submission_date: row.submission_date,
      taluka,
      locality: isSensitive ? "Protected Locality (Taluka-level only)" : row.broad_location_locality,
      approximate_lat: centroid ? centroid.lat : null,
      approximate_lng: centroid ? centroid.lng : null,
      location_precision: centroid ? "TALUKA_CENTROID" : "UNAVAILABLE",
    };

    if (centroid) {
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

    const catKey = row.category_id;
    const catEntry = bucket.categories.get(catKey) || {
      category_id: row.category_id,
      subcategory: row.subcategory,
      count: 0,
    };
    catEntry.count += 1;
    bucket.categories.set(catKey, catEntry);

    if (bucket.cases.length < 15) {
      bucket.cases.push(mappedCase);
    }
  }

  const talukas: TalukaMapSummary[] = Array.from(talukaBuckets.values())
    .map((b) => {
      const centroid = NANDED_TALUKA_CENTROIDS[b.taluka] ?? null;
      return {
        taluka: b.taluka,
        zone: centroid?.zone ?? null,
        approximateLat: centroid?.lat ?? null,
        approximateLng: centroid?.lng ?? null,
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
        topCategories: Array.from(b.categories.values())
          .sort((a, z) => z.count - a.count)
          .slice(0, 3),
        cases: b.cases,
      };
    })
    .sort((a, b) => b.breached - a.breached || b.open - a.open || b.total - a.total);

  // Prioritize breached, approaching, and critical incidents for interactive map marker rendering
  const mapMarkers = allMappedCases
    .sort((a, b) => {
      const wDiff = SLA_STATE_SORT_WEIGHT[a.sla_state] - SLA_STATE_SORT_WEIGHT[b.sla_state];
      if (wDiff !== 0) return wDiff;
      return b.submission_date.localeCompare(a.submission_date);
    })
    .slice(0, 400);

  return {
    ok: true,
    precisionNotice:
      "Approximate Taluka-Level Geographic View — exact street GPS coordinates are not stored in the database; markers are anchored to verified Nanded district taluka centroids and sensitive cases mask exact locality.",
    scopeRole: session.role,
    summary,
    talukas,
    mapMarkers,
    markersTruncated: allMappedCases.length > mapMarkers.length,
    totalMappedCases: allMappedCases.length,
  };
}
