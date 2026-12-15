import { getEffectiveCatScope, getEffectiveDeptScope, isStaffRole } from "./auth";
import { getDb } from "./db";
import type { PriorityLevel, SessionContext } from "./types";

export interface TalukaMapCase {
  grievance_id: string;
  category_id: string;
  subcategory: string;
  department_id: string;
  status: string;
  priority: PriorityLevel;
  sla_risk_level: string;
  sensitive: boolean;
  identity_hiding: boolean;
  incident_id: string | null;
  submission_date: string;
  locality: string;
}

export interface TalukaMapSummary {
  taluka: string;
  total: number;
  openCount: number;
  resolvedCount: number;
  highSlaRisk: number;
  sensitiveCount: number;
  incidentCount: number;
  topCategories: Array<{ category_id: string; subcategory: string; count: number }>;
  cases: TalukaMapCase[];
}

export function getDepartmentMapData(
  session: SessionContext,
  filters: {
    departmentId?: string;
    categoryId?: string;
    status?: string;
    slaRisk?: string;
    confirmedIncidentsOnly?: boolean;
    dateFrom?: string;
    dateTo?: string;
  }
) {
  if (!isStaffRole(session.role)) {
    return {
      ok: false as const,
      error: "Forbidden: staff role required to view department maps.",
      httpStatus: 403 as const,
    };
  }

  const db = getDb();
  const conds: string[] = ["g.is_quarantined = 0"];
  const params: (string | number)[] = [];

  const catScope = getEffectiveCatScope(session);
  const deptScope = getEffectiveDeptScope(session);

  if (session.role === "CATEGORY_OFFICER" && catScope.length > 0) {
    conds.push(`g.category_id IN (${catScope.map(() => "?").join(",")})`);
    params.push(...catScope);
  } else if (session.role === "DEPT_OFFICER" && deptScope.length > 0) {
    conds.push(`g.department_id IN (${deptScope.map(() => "?").join(",")})`);
    params.push(...deptScope);
  } else if (session.role === "ADMIN" && filters.departmentId && filters.departmentId !== "ALL") {
    conds.push("g.department_id = ?");
    params.push(filters.departmentId);
  }

  if (filters.categoryId && filters.categoryId !== "ALL") {
    conds.push("g.category_id = ?");
    params.push(filters.categoryId);
  }
  if (filters.status && filters.status !== "ALL") {
    conds.push("g.status = ?");
    params.push(filters.status);
  }
  if (filters.slaRisk && filters.slaRisk !== "ALL") {
    conds.push("g.sla_risk_level = ?");
    params.push(filters.slaRisk);
  }
  if (filters.confirmedIncidentsOnly) {
    conds.push("g.incident_id IS NOT NULL");
  }
  if (filters.dateFrom) {
    conds.push("g.submission_date >= ?");
    params.push(filters.dateFrom);
  }
  if (filters.dateTo) {
    conds.push("g.submission_date <= ?");
    params.push(filters.dateTo);
  }

  const whereClause = `WHERE ${conds.join(" AND ")}`;

  const aggRows = db
    .prepare(
      `SELECT g.broad_location_taluka as taluka,
              COUNT(*) as total,
              SUM(CASE WHEN g.status NOT IN ('Resolved','Closed') THEN 1 ELSE 0 END) as open_count,
              SUM(CASE WHEN g.status IN ('Resolved','Closed') THEN 1 ELSE 0 END) as resolved_count,
              SUM(CASE WHEN g.sla_risk_level = 'HIGH' AND g.status NOT IN ('Resolved','Closed') THEN 1 ELSE 0 END) as high_sla_risk,
              SUM(CASE WHEN g.sensitive = 1 OR g.identity_hiding = 1 THEN 1 ELSE 0 END) as sensitive_count,
              COUNT(DISTINCT g.incident_id) as incident_count
       FROM grievances g
       ${whereClause}
       GROUP BY g.broad_location_taluka
       ORDER BY open_count DESC, total DESC`
    )
    .all(...params) as Array<{
    taluka: string;
    total: number;
    open_count: number;
    resolved_count: number;
    high_sla_risk: number;
    sensitive_count: number;
    incident_count: number;
  }>;

  const catStmt = db.prepare(
    `SELECT g.category_id, g.subcategory, COUNT(*) as cnt
     FROM grievances g
     ${whereClause} AND g.broad_location_taluka = ?
     GROUP BY g.category_id, g.subcategory
     ORDER BY cnt DESC
     LIMIT 3`
  );

  const caseStmt = db.prepare(
    `SELECT g.grievance_id, g.category_id, g.subcategory, g.department_id,
            g.status, g.priority, g.sla_risk_level, g.sensitive, g.identity_hiding,
            g.incident_id, g.submission_date, g.broad_location_locality
     FROM grievances g
     ${whereClause} AND g.broad_location_taluka = ?
     ORDER BY CASE g.priority WHEN 'CRITICAL' THEN 1 WHEN 'HIGH' THEN 2 WHEN 'MEDIUM' THEN 3 ELSE 4 END,
              g.submission_date DESC
     LIMIT 6`
  );

  const talukas: TalukaMapSummary[] = aggRows.map((row) => {
    const tk = String(row.taluka || "Unspecified");
    const topCategories = (catStmt.all(...params, tk) as Array<{
      category_id: string;
      subcategory: string;
      cnt: number;
    }>).map((c) => ({
      category_id: String(c.category_id),
      subcategory: String(c.subcategory),
      count: Number(c.cnt),
    }));

    const cases = (caseStmt.all(...params, tk) as Record<string, unknown>[]).map((c) => {
      const sensitive = Boolean(c.sensitive);
      const identityHiding = Boolean(c.identity_hiding);
      return {
        grievance_id: String(c.grievance_id),
        category_id: String(c.category_id),
        subcategory: String(c.subcategory),
        department_id: String(c.department_id),
        status: String(c.status),
        priority: String(c.priority) as PriorityLevel,
        sla_risk_level: String(c.sla_risk_level ?? "LOW"),
        sensitive,
        identity_hiding: identityHiding,
        incident_id: c.incident_id ? String(c.incident_id) : null,
        submission_date: String(c.submission_date),
        // Mask precise locality for sensitive or identity-hidden cases
        locality:
          sensitive || identityHiding
            ? "Protected Locality (Taluka-level only)"
            : String(c.broad_location_locality || "Unspecified"),
      };
    });

    return {
      taluka: tk,
      total: Number(row.total ?? 0),
      openCount: Number(row.open_count ?? 0),
      resolvedCount: Number(row.resolved_count ?? 0),
      highSlaRisk: Number(row.high_sla_risk ?? 0),
      sensitiveCount: Number(row.sensitive_count ?? 0),
      incidentCount: Number(row.incident_count ?? 0),
      topCategories,
      cases,
    };
  });

  return {
    ok: true as const,
    precisionNotice:
      "Approximate Taluka-Level Schematic View — exact street/GPS coordinates are not stored in this synthetic demo.",
    scopeRole: session.role,
    talukas,
  };
}

