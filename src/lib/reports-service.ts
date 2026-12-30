import { getEffectiveCatScope, getEffectiveDeptScope } from "./auth";
import { getDb } from "./db";
import { recordSystemAuditEvent } from "./grievance-service";
import { getCachedAsync } from "./server-cache";
import { buildCategoryOfficerOwnershipClause } from "./category-assignment";
import type { SessionContext } from "./types";

export type ReportType = "complaints" | "officers" | "departments" | "regional" | "sla";

export interface ReportFilterOptions {
  reportType: ReportType;
  dateFrom?: string;
  dateTo?: string;
  status?: string;
  departmentId?: string;
  categoryId?: string;
  slaStatus?: string;
  taluka?: string;
  priority?: string;
  limit?: number;
}

export async function generateReportData(session: SessionContext, opts: ReportFilterOptions) {
  if (session.role === "CITIZEN") {
    return { ok: false as const, error: "Forbidden: Staff or Admin role required.", httpStatus: 403 as const };
  }

  const catScope = getEffectiveCatScope(session);
  const deptScope = getEffectiveDeptScope(session);

  if (session.role === "CATEGORY_OFFICER") {
    if (opts.categoryId && opts.categoryId !== "ALL" && !catScope.includes(opts.categoryId)) {
      return { ok: false as const, error: "Forbidden: category outside your assigned scope.", httpStatus: 403 as const };
    }
    if (opts.departmentId && opts.departmentId !== "ALL") {
      return { ok: false as const, error: "Forbidden: Category Grievance Officers cannot filter by arbitrary department.", httpStatus: 403 as const };
    }
  }

  if (session.role === "DEPT_OFFICER") {
    if (opts.departmentId && opts.departmentId !== "ALL" && !deptScope.includes(opts.departmentId)) {
      return { ok: false as const, error: "Forbidden: department outside your assigned scope.", httpStatus: 403 as const };
    }
  }

  const scopeTitleSuffix =
    session.role === "CATEGORY_OFFICER"
      ? ` [Grievance Officer Scope: ${catScope.join(", ") || "None"}]`
      : session.role === "DEPT_OFFICER"
        ? ` [Departmental Scope: ${deptScope.join(", ") || "None"}]`
        : "";

  const reportCacheKey = `reports:${session.role}:${session.userId ?? "anon"}:${JSON.stringify(opts)}`;
  return getCachedAsync(reportCacheKey, 45_000, async () => {
  const db = await getDb();
  const safeLimit = Math.min(1000, Math.max(1, opts.limit ?? 500));
  const conds: string[] = [];
  const params: (string | number)[] = [];

  if (session.role === "CATEGORY_OFFICER") {
    if (catScope.length === 0) {
      conds.push("1 = 0");
    } else {
      conds.push(`g.category_id IN (${catScope.map(() => "?").join(",")})`);
      params.push(...catScope);
      const owner = buildCategoryOfficerOwnershipClause(session.userId, "g");
      conds.push(owner.clause);
      params.push(...owner.params);
    }
  } else if (session.role === "DEPT_OFFICER") {
    if (deptScope.length === 0) {
      conds.push("1 = 0");
    } else {
      const ph = deptScope.map(() => "?").join(",");
      conds.push(
        `(g.department_id IN (${ph}) OR EXISTS (SELECT 1 FROM grievance_tasks gt_rep WHERE gt_rep.grievance_id = g.grievance_id AND gt_rep.department_id IN (${ph})))`
      );
      params.push(...deptScope, ...deptScope);
    }
  }

  if (opts.dateFrom) {
    conds.push("g.submission_date >= ?");
    params.push(opts.dateFrom);
  }
  if (opts.dateTo) {
    conds.push("g.submission_date <= ?");
    params.push(opts.dateTo);
  }
  if (opts.status && opts.status !== "ALL") {
    conds.push("g.status = ?");
    params.push(opts.status);
  }
  if (opts.departmentId && opts.departmentId !== "ALL") {
    conds.push("g.department_id = ?");
    params.push(opts.departmentId);
  }
  if (opts.categoryId && opts.categoryId !== "ALL") {
    conds.push("g.category_id = ?");
    params.push(opts.categoryId);
  }
  if (opts.slaStatus === "BREACHED") {
    conds.push("g.status NOT IN ('Resolved','Closed') AND g.is_quarantined = 0 AND (EXTRACT(EPOCH FROM (NOW() - NULLIF(g.submission_date, '')::timestamptz)) / 86400.0) > g.sla_days");
  } else if (opts.slaStatus === "AT_RISK") {
    conds.push("g.status NOT IN ('Resolved','Closed') AND g.is_quarantined = 0 AND g.sla_risk_level = 'HIGH'");
  } else if (opts.slaStatus === "ON_TRACK") {
    conds.push("((g.status IN ('Resolved','Closed')) OR (EXTRACT(EPOCH FROM (NOW() - NULLIF(g.submission_date, '')::timestamptz)) / 86400.0) <= g.sla_days)");
  }
  if (opts.taluka && opts.taluka !== "ALL") {
    conds.push("g.broad_location_taluka = ?");
    params.push(opts.taluka);
  }
  if (opts.priority && opts.priority !== "ALL") {
    conds.push("g.priority = ?");
    params.push(opts.priority);
  }

  const where = conds.length > 0 ? `WHERE ${conds.join(" AND ")}` : "";

  if (opts.reportType === "complaints") {
    const rows = await db
      .prepare(
        `SELECT g.grievance_id, g.submission_date, g.department_id, d.department_name,
                g.category_id, g.subcategory, g.status, g.priority, g.sla_days,
                g.sla_risk_level, g.broad_location_taluka, g.broad_location_locality,
                g.sensitive, g.identity_hiding, g.resolution_date,
                COALESCE(u.full_name, g.assigned_team, 'Unassigned') as assigned_handler
         FROM grievances g
         LEFT JOIN departments d ON g.department_id = d.department_id
         LEFT JOIN users u ON g.assigned_to_user_id = u.user_id
         ${where}
         ORDER BY g.submission_date DESC, g.grievance_id DESC
         LIMIT ?`
      )
      .all<Record<string, unknown>>(...params, safeLimit);

    const headers = [
      "Grievance ID",
      "Submitted",
      "Department",
      "Category",
      "Status",
      "Priority",
      "SLA (Days)",
      "SLA Risk",
      "Taluka",
      "Locality (Masked)",
      "Assigned Handler",
      "Resolved Date",
    ];
    const tableRows = rows.map((r) => [
      String(r.grievance_id),
      String(r.submission_date),
      `${String(r.department_id)} - ${String(r.department_name ?? "")}`,
      `${String(r.category_id)} - ${String(r.subcategory)}`,
      String(r.status),
      String(r.priority),
      Number(r.sla_days),
      String(r.sla_risk_level ?? "LOW"),
      String(r.broad_location_taluka),
      Boolean(r.sensitive) || Boolean(r.identity_hiding) ? "Protected (Masked)" : String(r.broad_location_locality),
      String(r.assigned_handler),
      r.resolution_date ? String(r.resolution_date) : "Open",
    ]);

    return {
      ok: true as const,
      reportType: opts.reportType,
      title: `SamadhanSetu Complaint Register Report (PII-Masked)${scopeTitleSuffix}`,
      headers,
      rows: tableRows,
      totalRows: tableRows.length,
    };
  }

  if (opts.reportType === "departments") {
    const rows = await db
      .prepare(
        `SELECT d.department_id, d.department_name, d.assignment_rule,
                COUNT(g.grievance_id) as total,
                SUM(CASE WHEN g.status NOT IN ('Resolved','Closed') AND g.is_quarantined = 0 THEN 1 ELSE 0 END) as open_count,
                SUM(CASE WHEN g.status IN ('Resolved','Closed') THEN 1 ELSE 0 END) as resolved_count,
                SUM(CASE WHEN g.status NOT IN ('Resolved','Closed') AND g.is_quarantined = 0 AND (EXTRACT(EPOCH FROM (NOW() - NULLIF(g.submission_date, '')::timestamptz)) / 86400.0) > g.sla_days THEN 1 ELSE 0 END) as breached,
                ROUND((COALESCE(AVG(CASE WHEN g.status IN ('Resolved','Closed') AND NULLIF(g.resolution_date, '') IS NOT NULL THEN GREATEST(0, (NULLIF(g.resolution_date, '')::date - NULLIF(g.submission_date, '')::date)::double precision) ELSE NULL END), 0))::numeric, 1) as avg_res_days
         FROM departments d
         LEFT JOIN grievances g ON d.department_id = g.department_id
           ${conds.length > 0 ? `AND ${conds.join(" AND ")}` : ""}
         GROUP BY d.department_id, d.department_name, d.assignment_rule
         ORDER BY total DESC, d.department_id ASC`
      )
      .all<Record<string, unknown>>(...params);

    const headers = [
      "Dept ID",
      "Department Name",
      "Assignment Rule",
      "Total Complaints",
      "Open",
      "Resolved",
      "SLA Breached",
      "Avg Resolution (Days)",
    ];
    const tableRows = rows.map((r) => [
      String(r.department_id),
      String(r.department_name),
      String(r.assignment_rule ?? "LOAD_BALANCED"),
      Number(r.total ?? 0),
      Number(r.open_count ?? 0),
      Number(r.resolved_count ?? 0),
      Number(r.breached ?? 0),
      Number(r.avg_res_days ?? 0),
    ]);

    return {
      ok: true as const,
      reportType: opts.reportType,
      title: `SamadhanSetu Department Performance Report${scopeTitleSuffix}`,
      headers,
      rows: tableRows,
      totalRows: tableRows.length,
    };
  }

  if (opts.reportType === "regional") {
    const rows = await db
      .prepare(
        `SELECT g.broad_location_taluka as taluka,
                COUNT(*) as total,
                SUM(CASE WHEN g.status NOT IN ('Resolved','Closed') AND g.is_quarantined = 0 THEN 1 ELSE 0 END) as open_count,
                SUM(CASE WHEN g.status IN ('Resolved','Closed') THEN 1 ELSE 0 END) as resolved_count,
                SUM(CASE WHEN g.status NOT IN ('Resolved','Closed') AND g.is_quarantined = 0 AND (EXTRACT(EPOCH FROM (NOW() - NULLIF(g.submission_date, '')::timestamptz)) / 86400.0) > g.sla_days THEN 1 ELSE 0 END) as breached,
                SUM(CASE WHEN g.sensitive = 1 OR g.identity_hiding = 1 THEN 1 ELSE 0 END) as sensitive_count
         FROM grievances g
         ${where}
         GROUP BY g.broad_location_taluka
         ORDER BY total DESC`
      )
      .all<Record<string, unknown>>(...params);

    const headers = [
      "Taluka / Region",
      "Total Complaints",
      "Open",
      "Resolved",
      "SLA Breached",
      "Sensitive Cases",
    ];
    const tableRows = rows.map((r) => [
      String(r.taluka || "Unspecified"),
      Number(r.total ?? 0),
      Number(r.open_count ?? 0),
      Number(r.resolved_count ?? 0),
      Number(r.breached ?? 0),
      Number(r.sensitive_count ?? 0),
    ]);

    return {
      ok: true as const,
      reportType: opts.reportType,
      title: "SamadhanSetu Regional (Taluka) Complaint Report",
      headers,
      rows: tableRows,
      totalRows: tableRows.length,
    };
  }

  if (opts.reportType === "sla") {
    const extraWhere = where
      ? `${where} AND g.status NOT IN ('Resolved','Closed') AND g.is_quarantined = 0`
      : "WHERE g.status NOT IN ('Resolved','Closed') AND g.is_quarantined = 0";
    const rows = await db
      .prepare(
        `SELECT g.grievance_id, g.department_id, g.category_id, g.subcategory, g.status,
                g.priority, g.sla_days, g.submission_date, g.sla_risk_level,
                ROUND((EXTRACT(EPOCH FROM (NOW() - NULLIF(g.submission_date, '')::timestamptz)) / 86400.0)::numeric, 1) as age_days
         FROM grievances g
         ${extraWhere}
         ORDER BY ((EXTRACT(EPOCH FROM (NOW() - NULLIF(g.submission_date, '')::timestamptz)) / 86400.0) - g.sla_days) DESC
         LIMIT ?`
      )
      .all<Record<string, unknown>>(...params, safeLimit);

    const headers = [
      "Grievance ID",
      "Dept",
      "Category",
      "Status",
      "Priority",
      "SLA Days",
      "Age (Days)",
      "Breach Status",
      "SLA Risk",
      "Submitted",
    ];
    const tableRows = rows.map((r) => {
      const age = Number(r.age_days ?? 0);
      const sla = Number(r.sla_days ?? 5);
      return [
        String(r.grievance_id),
        String(r.department_id),
        `${String(r.category_id)} - ${String(r.subcategory)}`,
        String(r.status),
        String(r.priority),
        sla,
        age,
        age > sla ? `Breached (+${Math.round((age - sla) * 10) / 10}d)` : "Within SLA",
        String(r.sla_risk_level ?? "LOW"),
        String(r.submission_date),
      ];
    });

    return {
      ok: true as const,
      reportType: opts.reportType,
      title: "SamadhanSetu SLA Compliance & Breach Report",
      headers,
      rows: tableRows,
      totalRows: tableRows.length,
    };
  }

  // officers report
  const officerUsers = await db
    .prepare(
      `SELECT user_id, full_name, role, is_active, assigned_region
       FROM users
       WHERE role IN ('DEPT_OFFICER', 'CATEGORY_OFFICER')
       ORDER BY is_active DESC, role ASC, user_id ASC`
    )
    .all<{ user_id: string; full_name: string; role: string; is_active: number; assigned_region: string | null }>();
  const assigns = await db
    .prepare("SELECT user_id, department_id, category_id FROM staff_assignments")
    .all<{ user_id: string; department_id: string | null; category_id: string | null }>();

  const headers = [
    "Officer ID",
    "Name",
    "Role",
    "Active",
    "Scope",
    "Region",
    "Total In Scope",
    "Pending",
    "Resolved",
    "SLA Breached",
  ];
  const tableRows = await Promise.all(
    officerUsers.map(async (u) => {
      const uAssigns = assigns.filter((a) => a.user_id === u.user_id);
      const depts = uAssigns.map((a) => a.department_id).filter(Boolean) as string[];
      const cats = uAssigns.map((a) => a.category_id).filter(Boolean) as string[];

      let scopeCond = "1=0";
      const scopeParams: string[] = [];
      if (u.role === "DEPT_OFFICER" && depts.length > 0) {
        scopeCond = `g.department_id IN (${depts.map(() => "?").join(",")})`;
        scopeParams.push(...depts);
      } else if (u.role === "CATEGORY_OFFICER" && cats.length > 0) {
        scopeCond = `g.category_id IN (${cats.map(() => "?").join(",")})`;
        scopeParams.push(...cats);
      }

      const scopeWhere = conds.length > 0 ? `${where} AND (${scopeCond})` : `WHERE (${scopeCond})`;
      const st = await db
        .prepare(
          `SELECT COUNT(*) as total,
                  SUM(CASE WHEN g.status NOT IN ('Resolved','Closed') AND g.is_quarantined = 0 THEN 1 ELSE 0 END) as pending,
                  SUM(CASE WHEN g.status IN ('Resolved','Closed') THEN 1 ELSE 0 END) as resolved,
                  SUM(CASE WHEN g.status NOT IN ('Resolved','Closed') AND g.is_quarantined = 0 AND (EXTRACT(EPOCH FROM (NOW() - NULLIF(g.submission_date, '')::timestamptz)) / 86400.0) > g.sla_days THEN 1 ELSE 0 END) as breached
           FROM grievances g
           ${scopeWhere}`
        )
        .get<Record<string, number | null>>(...params, ...scopeParams);

      return [
        u.user_id,
        u.full_name,
        u.role,
        u.is_active ? "Active" : "Inactive",
        depts.length > 0 ? depts.join(", ") : `${cats.length} category(ies)`,
        u.assigned_region || "All Talukas",
        Number(st?.total ?? 0),
        Number(st?.pending ?? 0),
        Number(st?.resolved ?? 0),
        Number(st?.breached ?? 0),
      ];
    })
  );

  return {
    ok: true as const,
    reportType: opts.reportType,
    title: `SamadhanSetu Officer Workload & Performance Report${scopeTitleSuffix}`,
    headers,
    rows: tableRows,
    totalRows: tableRows.length,
  };
  });
}

export async function auditReportExport(
  session: SessionContext,
  reportType: ReportType,
  format: string,
  rowCount: number
) {
  await recordSystemAuditEvent({
    module: "ADMIN_REPORTS",
    targetId: `${reportType.toUpperCase()}_${format.toUpperCase()}`,
    session,
    action: "EXPORT_ADMIN_REPORT",
    reason: `Generated ${reportType} report in ${format.toUpperCase()} (${rowCount} rows, PII masked)`,
    details: { reportType, format, rowCount },
  });
}
