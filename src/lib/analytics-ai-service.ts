import { getDecisionSupportMonitoringSummary } from "./ai-decision-service";
import { getEffectiveCatScope, getEffectiveDeptScope } from "./auth";
import { DEFAULT_SUPPORTED_CITIES } from "./city-service";
import { getDb } from "./db";
import { getEvaluationFixtureMeta, getLastEvaluationReport } from "./eval-runner";
import { getInterviewTelemetrySummary } from "./interviewer/learning-service";
import { getCachedAsync, getCachedSWR } from "./server-cache";
import { buildCategoryOfficerOwnershipClause } from "./category-assignment";
import type { SessionContext } from "./types";

interface OfficerAggRow {
  k: string;
  assigned: number;
  pending: number;
  resolved: number;
  breached: number;
  res_days_sum: number;
  res_days_cnt: number;
  within_sla: number;
}

export async function getDetailedAnalytics(
  session: SessionContext,
  filters: {
    dateFrom?: string;
    dateTo?: string;
    departmentId?: string;
    categoryId?: string;
    priority?: string;
    status?: string;
    assignedOfficerId?: string;
    taluka?: string;
    granularity?: "monthly" | "yearly";
  }
) {
  if (session.role !== "ADMIN") {
    return { ok: false as const, error: "Forbidden: explicit Admin role required.", httpStatus: 403 as const };
  }

  const cacheKey = `admin:detailed:${JSON.stringify(filters)}`;
  return getCachedAsync(cacheKey, 10_000, () => computeDetailedAnalytics(filters));
}

async function computeDetailedAnalytics(filters: {
  dateFrom?: string;
  dateTo?: string;
  departmentId?: string;
  categoryId?: string;
  priority?: string;
  status?: string;
  assignedOfficerId?: string;
  taluka?: string;
  granularity?: "monthly" | "yearly";
}) {
  const db = await getDb();
  const conds: string[] = ["g.is_quarantined = 0"];
  const params: string[] = [];

  if (filters.dateFrom) {
    conds.push("g.submission_date >= ?");
    params.push(filters.dateFrom);
  }
  if (filters.dateTo) {
    conds.push("g.submission_date <= ?");
    params.push(filters.dateTo);
  }
  if (filters.departmentId && filters.departmentId !== "ALL") {
    conds.push("g.department_id = ?");
    params.push(filters.departmentId);
  }
  if (filters.categoryId && filters.categoryId !== "ALL") {
    conds.push("g.category_id = ?");
    params.push(filters.categoryId);
  }
  if (filters.priority && filters.priority !== "ALL") {
    conds.push("g.priority = ?");
    params.push(filters.priority);
  }
  if (filters.status && filters.status !== "ALL") {
    conds.push("g.status = ?");
    params.push(filters.status);
  }
  if (filters.assignedOfficerId && filters.assignedOfficerId !== "ALL") {
    conds.push("g.assigned_to_user_id = ?");
    params.push(filters.assignedOfficerId);
  }
  if (filters.taluka && filters.taluka !== "ALL") {
    conds.push("g.broad_location_taluka = ?");
    params.push(filters.taluka);
  }

  const where = `WHERE ${conds.join(" AND ")}`;
  const periodExpr = filters.granularity === "yearly" ? "substr(g.submission_date, 1, 4)" : "substr(g.submission_date, 1, 7)";
  const resPeriodExpr = filters.granularity === "yearly" ? "substr(g.resolution_date, 1, 4)" : "substr(g.resolution_date, 1, 7)";

  const intakeRows = await db
    .prepare(
      `SELECT ${periodExpr} as period,
              COUNT(*) as intake,
              SUM(CASE WHEN g.status NOT IN ('Resolved','Closed') AND (EXTRACT(EPOCH FROM (NOW() - NULLIF(g.submission_date, '')::timestamptz)) / 86400.0) > g.sla_days THEN 1 ELSE 0 END) as breached
       FROM grievances g
       ${where} AND length(g.submission_date) >= 7
       GROUP BY ${periodExpr}
       ORDER BY period ASC`
    )
    .all<{ period: string; intake: number; breached: number }>(...params);

  const resRows = await db
    .prepare(
      `SELECT ${resPeriodExpr} as period, COUNT(*) as resolved
       FROM grievances g
       ${where} AND g.resolution_date IS NOT NULL AND length(g.resolution_date) >= 7
       GROUP BY ${resPeriodExpr}
       ORDER BY period ASC`
    )
    .all<{ period: string; resolved: number }>(...params);

  const trendMap = new Map<string, { period: string; intake: number; resolved: number; breached: number }>();
  for (const r of intakeRows) {
    trendMap.set(r.period, {
      period: r.period,
      intake: Number(r.intake),
      resolved: 0,
      breached: Number(r.breached),
    });
  }
  for (const r of resRows) {
    const cur = trendMap.get(r.period) ?? { period: r.period, intake: 0, resolved: 0, breached: 0 };
    cur.resolved = Number(r.resolved);
    trendMap.set(r.period, cur);
  }
  const trends = Array.from(trendMap.values()).sort((a, b) => a.period.localeCompare(b.period));

  const departmentPerformance = await db
    .prepare(
      `SELECT d.department_id, d.department_name,
              COUNT(g.grievance_id) as total,
              SUM(CASE WHEN g.status NOT IN ('Resolved','Closed') THEN 1 ELSE 0 END) as open_count,
              SUM(CASE WHEN g.status IN ('Resolved','Closed') THEN 1 ELSE 0 END) as resolved_count,
              SUM(CASE WHEN g.status NOT IN ('Resolved','Closed') AND (EXTRACT(EPOCH FROM (NOW() - NULLIF(g.submission_date, '')::timestamptz)) / 86400.0) > g.sla_days THEN 1 ELSE 0 END) as breached_count,
              ROUND((COALESCE(AVG(CASE WHEN g.status IN ('Resolved','Closed') AND NULLIF(g.resolution_date, '') IS NOT NULL THEN GREATEST(0, (NULLIF(g.resolution_date, '')::date - NULLIF(g.submission_date, '')::date)::double precision) ELSE NULL END), 0))::numeric, 1) as avg_resolution_days,
              ROUND((CASE WHEN COUNT(g.grievance_id) > 0 THEN 100.0 * SUM(CASE WHEN (g.status IN ('Resolved','Closed') AND (NULLIF(g.resolution_date, '') IS NULL OR (NULLIF(g.resolution_date, '')::date - NULLIF(g.submission_date, '')::date) <= g.sla_days)) OR (g.status NOT IN ('Resolved','Closed') AND (EXTRACT(EPOCH FROM (NOW() - NULLIF(g.submission_date, '')::timestamptz)) / 86400.0) <= g.sla_days) THEN 1 ELSE 0 END) / COUNT(g.grievance_id) ELSE 100 END)::numeric, 1) as sla_compliance_pct
       FROM departments d
       LEFT JOIN grievances g ON d.department_id = g.department_id AND g.is_quarantined = 0
         ${filters.dateFrom ? "AND g.submission_date >= ?" : ""}
         ${filters.dateTo ? "AND g.submission_date <= ?" : ""}
         ${filters.categoryId && filters.categoryId !== "ALL" ? "AND g.category_id = ?" : ""}
         ${filters.priority && filters.priority !== "ALL" ? "AND g.priority = ?" : ""}
         ${filters.status && filters.status !== "ALL" ? "AND g.status = ?" : ""}
         ${filters.assignedOfficerId && filters.assignedOfficerId !== "ALL" ? "AND g.assigned_to_user_id = ?" : ""}
         ${filters.taluka && filters.taluka !== "ALL" ? "AND g.broad_location_taluka = ?" : ""}
       ${filters.departmentId && filters.departmentId !== "ALL" ? "WHERE d.department_id = ?" : ""}
       GROUP BY d.department_id, d.department_name
       ORDER BY total DESC, d.department_id ASC`
    )
    .all<Record<string, unknown>>(
      ...[
        ...(filters.dateFrom ? [filters.dateFrom] : []),
        ...(filters.dateTo ? [filters.dateTo] : []),
        ...(filters.categoryId && filters.categoryId !== "ALL" ? [filters.categoryId] : []),
        ...(filters.priority && filters.priority !== "ALL" ? [filters.priority] : []),
        ...(filters.status && filters.status !== "ALL" ? [filters.status] : []),
        ...(filters.assignedOfficerId && filters.assignedOfficerId !== "ALL" ? [filters.assignedOfficerId] : []),
        ...(filters.taluka && filters.taluka !== "ALL" ? [filters.taluka] : []),
        ...(filters.departmentId && filters.departmentId !== "ALL" ? [filters.departmentId] : []),
      ]
    );

  const regionalStats = await db
    .prepare(
      `SELECT g.broad_location_taluka as taluka,
              COUNT(*) as total,
              SUM(CASE WHEN g.status NOT IN ('Resolved','Closed') THEN 1 ELSE 0 END) as open_count,
              SUM(CASE WHEN g.status IN ('Resolved','Closed') THEN 1 ELSE 0 END) as resolved_count,
              SUM(CASE WHEN g.status NOT IN ('Resolved','Closed') AND (EXTRACT(EPOCH FROM (NOW() - NULLIF(g.submission_date, '')::timestamptz)) / 86400.0) > g.sla_days THEN 1 ELSE 0 END) as breached_count,
              SUM(CASE WHEN g.sla_risk_level = 'HIGH' AND g.status NOT IN ('Resolved','Closed') THEN 1 ELSE 0 END) as high_risk_count,
              ROUND((CASE WHEN COUNT(*) > 0 THEN 100.0 * SUM(CASE WHEN (g.status IN ('Resolved','Closed') AND (NULLIF(g.resolution_date, '') IS NULL OR (NULLIF(g.resolution_date, '')::date - NULLIF(g.submission_date, '')::date) <= g.sla_days)) OR (g.status NOT IN ('Resolved','Closed') AND (EXTRACT(EPOCH FROM (NOW() - NULLIF(g.submission_date, '')::timestamptz)) / 86400.0) <= g.sla_days) THEN 1 ELSE 0 END) / COUNT(*) ELSE 100 END)::numeric, 1) as sla_compliance_pct
       FROM grievances g
       ${where} AND g.broad_location_taluka != ''
       GROUP BY g.broad_location_taluka
       ORDER BY total DESC`
    )
    .all<Record<string, unknown>>(...params);

  const resStatsRow = await db
    .prepare(
      `SELECT
         COUNT(CASE WHEN g.status IN ('Resolved','Closed') AND NULLIF(g.resolution_date, '') IS NOT NULL THEN 1 END) as measured,
         ROUND((COALESCE(AVG(CASE WHEN g.status IN ('Resolved','Closed') AND NULLIF(g.resolution_date, '') IS NOT NULL THEN GREATEST(0, (NULLIF(g.resolution_date, '')::date - NULLIF(g.submission_date, '')::date)::double precision) ELSE NULL END), 0))::numeric, 1) as avg_days,
         ROUND((COALESCE(MIN(CASE WHEN g.status IN ('Resolved','Closed') AND NULLIF(g.resolution_date, '') IS NOT NULL THEN GREATEST(0, (NULLIF(g.resolution_date, '')::date - NULLIF(g.submission_date, '')::date)::double precision) ELSE NULL END), 0))::numeric, 1) as min_days,
         ROUND((COALESCE(MAX(CASE WHEN g.status IN ('Resolved','Closed') AND NULLIF(g.resolution_date, '') IS NOT NULL THEN GREATEST(0, (NULLIF(g.resolution_date, '')::date - NULLIF(g.submission_date, '')::date)::double precision) ELSE NULL END), 0))::numeric, 1) as max_days,
         SUM(CASE WHEN g.status IN ('Resolved','Closed') AND NULLIF(g.resolution_date, '') IS NOT NULL AND (NULLIF(g.resolution_date, '')::date - NULLIF(g.submission_date, '')::date) < 2 THEN 1 ELSE 0 END) as under_2d,
         SUM(CASE WHEN g.status IN ('Resolved','Closed') AND NULLIF(g.resolution_date, '') IS NOT NULL AND (NULLIF(g.resolution_date, '')::date - NULLIF(g.submission_date, '')::date) >= 2 AND (NULLIF(g.resolution_date, '')::date - NULLIF(g.submission_date, '')::date) <= 5 THEN 1 ELSE 0 END) as days_2_5,
         SUM(CASE WHEN g.status IN ('Resolved','Closed') AND NULLIF(g.resolution_date, '') IS NOT NULL AND (NULLIF(g.resolution_date, '')::date - NULLIF(g.submission_date, '')::date) > 5 AND (NULLIF(g.resolution_date, '')::date - NULLIF(g.submission_date, '')::date) <= 14 THEN 1 ELSE 0 END) as days_6_14,
         SUM(CASE WHEN g.status IN ('Resolved','Closed') AND NULLIF(g.resolution_date, '') IS NOT NULL AND (NULLIF(g.resolution_date, '')::date - NULLIF(g.submission_date, '')::date) > 14 THEN 1 ELSE 0 END) as over_14d,
         COUNT(*) as total_evaluated,
         SUM(CASE WHEN (g.status IN ('Resolved','Closed') AND (NULLIF(g.resolution_date, '') IS NULL OR (NULLIF(g.resolution_date, '')::date - NULLIF(g.submission_date, '')::date) <= g.sla_days)) OR (g.status NOT IN ('Resolved','Closed') AND (EXTRACT(EPOCH FROM (NOW() - NULLIF(g.submission_date, '')::timestamptz)) / 86400.0) <= g.sla_days) THEN 1 ELSE 0 END) as within_sla,
         SUM(CASE WHEN g.status NOT IN ('Resolved','Closed') AND (EXTRACT(EPOCH FROM (NOW() - NULLIF(g.submission_date, '')::timestamptz)) / 86400.0) > g.sla_days THEN 1 ELSE 0 END) as breached,
         SUM(CASE WHEN g.sla_risk_level = 'HIGH' AND g.status NOT IN ('Resolved','Closed') THEN 1 ELSE 0 END) as at_risk
       FROM grievances g
       ${where}`
    )
    .get<Record<string, number | null>>(...params);

  // Officer performance across active DEPT_OFFICER and CATEGORY_OFFICER using 2 batch aggregations (eliminates N+1 queries)
  const officers = await db
    .prepare(
      `SELECT user_id, full_name, role
       FROM users
       WHERE is_active = 1 AND role IN ('DEPT_OFFICER', 'CATEGORY_OFFICER')
       ORDER BY role ASC, user_id ASC`
    )
    .all<{ user_id: string; full_name: string; role: string }>();
  const assigns = await db
    .prepare("SELECT user_id, department_id, category_id FROM staff_assignments")
    .all<{ user_id: string; department_id: string | null; category_id: string | null }>();

  const deptOfficerAgg = await db
    .prepare(
      `SELECT g.department_id as k,
              COUNT(*) as assigned,
              SUM(CASE WHEN g.status NOT IN ('Resolved','Closed') THEN 1 ELSE 0 END) as pending,
              SUM(CASE WHEN g.status IN ('Resolved','Closed') THEN 1 ELSE 0 END) as resolved,
              SUM(CASE WHEN g.status NOT IN ('Resolved','Closed') AND (EXTRACT(EPOCH FROM (NOW() - NULLIF(g.submission_date, '')::timestamptz)) / 86400.0) > g.sla_days THEN 1 ELSE 0 END) as breached,
              SUM(CASE WHEN g.status IN ('Resolved','Closed') AND NULLIF(g.resolution_date, '') IS NOT NULL THEN GREATEST(0, (NULLIF(g.resolution_date, '')::date - NULLIF(g.submission_date, '')::date)::double precision) ELSE 0 END) as res_days_sum,
              SUM(CASE WHEN g.status IN ('Resolved','Closed') AND NULLIF(g.resolution_date, '') IS NOT NULL THEN 1 ELSE 0 END) as res_days_cnt,
              SUM(CASE WHEN (g.status IN ('Resolved','Closed') AND (NULLIF(g.resolution_date, '') IS NULL OR (NULLIF(g.resolution_date, '')::date - NULLIF(g.submission_date, '')::date) <= g.sla_days)) OR (g.status NOT IN ('Resolved','Closed') AND (EXTRACT(EPOCH FROM (NOW() - NULLIF(g.submission_date, '')::timestamptz)) / 86400.0) <= g.sla_days) THEN 1 ELSE 0 END) as within_sla
       FROM grievances g
       ${where}
       GROUP BY g.department_id`
    )
    .all<OfficerAggRow>(...params);

  const catOfficerAgg = await db
    .prepare(
      `SELECT g.category_id as k,
              COALESCE(
                CASE WHEN EXISTS (
                  SELECT 1 FROM users au_cat WHERE au_cat.user_id = g.assigned_to_user_id AND au_cat.role = 'CATEGORY_OFFICER'
                ) THEN g.assigned_to_user_id ELSE NULL END,
                '__UNOWNED__'
              ) as owner_bucket,
              COUNT(*) as assigned,
              SUM(CASE WHEN g.status NOT IN ('Resolved','Closed') THEN 1 ELSE 0 END) as pending,
              SUM(CASE WHEN g.status IN ('Resolved','Closed') THEN 1 ELSE 0 END) as resolved,
              SUM(CASE WHEN g.status NOT IN ('Resolved','Closed') AND (EXTRACT(EPOCH FROM (NOW() - NULLIF(g.submission_date, '')::timestamptz)) / 86400.0) > g.sla_days THEN 1 ELSE 0 END) as breached,
              SUM(CASE WHEN g.status IN ('Resolved','Closed') AND NULLIF(g.resolution_date, '') IS NOT NULL THEN GREATEST(0, (NULLIF(g.resolution_date, '')::date - NULLIF(g.submission_date, '')::date)::double precision) ELSE 0 END) as res_days_sum,
              SUM(CASE WHEN g.status IN ('Resolved','Closed') AND NULLIF(g.resolution_date, '') IS NOT NULL THEN 1 ELSE 0 END) as res_days_cnt,
              SUM(CASE WHEN (g.status IN ('Resolved','Closed') AND (NULLIF(g.resolution_date, '') IS NULL OR (NULLIF(g.resolution_date, '')::date - NULLIF(g.submission_date, '')::date) <= g.sla_days)) OR (g.status NOT IN ('Resolved','Closed') AND (EXTRACT(EPOCH FROM (NOW() - NULLIF(g.submission_date, '')::timestamptz)) / 86400.0) <= g.sla_days) THEN 1 ELSE 0 END) as within_sla
       FROM grievances g
       ${where}
       GROUP BY g.category_id, owner_bucket`
    )
    .all<{ owner_bucket: string } & OfficerAggRow>(...params);

  const deptMap = new Map(deptOfficerAgg.map((r) => [String(r.k), r]));
  const catBucketsByCat = new Map<string, Array<{ owner_bucket: string } & OfficerAggRow>>();
  for (const r of catOfficerAgg) {
    const k = String(r.k);
    const arr = catBucketsByCat.get(k) ?? [];
    arr.push(r);
    catBucketsByCat.set(k, arr);
  }

  const officerPerformance = officers.map((o) => {
    const oAssigns = assigns.filter((a) => a.user_id === o.user_id);
    const deptIds = oAssigns.map((a) => a.department_id).filter(Boolean) as string[];
    const catIds = oAssigns.map((a) => a.category_id).filter(Boolean) as string[];

    const keys = o.role === "CATEGORY_OFFICER" ? catIds : deptIds;

    let total = 0;
    let pending = 0;
    let resolved = 0;
    let breached = 0;
    let resDaysSum = 0;
    let resDaysCnt = 0;
    let withinSla = 0;
    for (const k of keys) {
      if (o.role === "CATEGORY_OFFICER") {
        for (const b of catBucketsByCat.get(k) ?? []) {
          if (b.owner_bucket !== o.user_id && b.owner_bucket !== "__UNOWNED__") continue;
          total += Number(b.assigned ?? 0);
          pending += Number(b.pending ?? 0);
          resolved += Number(b.resolved ?? 0);
          breached += Number(b.breached ?? 0);
          resDaysSum += Number(b.res_days_sum ?? 0);
          resDaysCnt += Number(b.res_days_cnt ?? 0);
          withinSla += Number(b.within_sla ?? 0);
        }
      } else {
        const b = deptMap.get(k);
        if (!b) continue;
        total += Number(b.assigned ?? 0);
        pending += Number(b.pending ?? 0);
        resolved += Number(b.resolved ?? 0);
        breached += Number(b.breached ?? 0);
        resDaysSum += Number(b.res_days_sum ?? 0);
        resDaysCnt += Number(b.res_days_cnt ?? 0);
        withinSla += Number(b.within_sla ?? 0);
      }
    }

    return {
      user_id: o.user_id,
      full_name: o.full_name,
      role: o.role,
      scopeLabel: deptIds.length > 0 ? deptIds.join(", ") : `${catIds.length} cat(s)`,
      assignedCount: total,
      pendingCount: pending,
      resolvedCount: resolved,
      resolutionRatePct: total > 0 ? Math.round((resolved / total) * 100) : 0,
      avgResolutionDays: resDaysCnt > 0 ? Math.round((resDaysSum / resDaysCnt) * 10) / 10 : 0,
      slaBreachedCount: breached,
      slaCompliancePct: total > 0 ? Math.round((withinSla / total) * 1000) / 10 : 100,
    };
  });

  const totalEvaluated = Number(resStatsRow?.total_evaluated ?? 0);
  const withinSla = Number(resStatsRow?.within_sla ?? 0);

  return {
    ok: true as const,
    lastUpdated: new Date().toISOString(),
    granularity: filters.granularity ?? "monthly",
    trends,
    departmentPerformance: departmentPerformance.map((d) => ({
      department_id: String(d.department_id),
      department_name: String(d.department_name),
      total: Number(d.total ?? 0),
      openCount: Number(d.open_count ?? 0),
      resolvedCount: Number(d.resolved_count ?? 0),
      breachedCount: Number(d.breached_count ?? 0),
      avgResolutionDays: Number(d.avg_resolution_days ?? 0),
      slaCompliancePct: Number(d.sla_compliance_pct ?? 100),
      resolutionRatePct: Number(d.total ?? 0) > 0 ? Math.round((Number(d.resolved_count ?? 0) / Number(d.total ?? 0)) * 100) : 0,
    })),
    officerPerformance,
    regionalStats: regionalStats.map((r) => ({
      taluka: String(r.taluka),
      total: Number(r.total ?? 0),
      openCount: Number(r.open_count ?? 0),
      resolvedCount: Number(r.resolved_count ?? 0),
      breachedCount: Number(r.breached_count ?? 0),
      highRiskCount: Number(r.high_risk_count ?? 0),
      slaCompliancePct: Number(r.sla_compliance_pct ?? 100),
    })),
    resolutionTimeAnalysis: {
      measuredCount: Number(resStatsRow?.measured ?? 0),
      avgDays: Number(resStatsRow?.avg_days ?? 0),
      minDays: Number(resStatsRow?.min_days ?? 0),
      maxDays: Number(resStatsRow?.max_days ?? 0),
      buckets: {
        under2d: Number(resStatsRow?.under_2d ?? 0),
        days2to5: Number(resStatsRow?.days_2_5 ?? 0),
        days6to14: Number(resStatsRow?.days_6_14 ?? 0),
        over14d: Number(resStatsRow?.over_14d ?? 0),
      },
    },
    slaSummary: {
      totalEvaluated,
      withinSla,
      breached: Number(resStatsRow?.breached ?? 0),
      atRisk: Number(resStatsRow?.at_risk ?? 0),
      overallCompliancePct: totalEvaluated > 0 ? Math.round((withinSla / totalEvaluated) * 1000) / 10 : 100,
    },
  };
}

export async function getRoleScopedAnalytics(
  session: SessionContext,
  filters: {
    dateFrom?: string;
    dateTo?: string;
    departmentId?: string;
    categoryId?: string;
    priority?: string;
    status?: string;
    slaStatus?: string;
    city?: string;
    taluka?: string;
    granularity?: "daily" | "weekly" | "monthly" | "yearly";
  }
) {
  if (session.role === "CITIZEN") {
    return { ok: false as const, error: "Forbidden: Staff or Admin role required.", httpStatus: 403 as const };
  }

  const catScope = getEffectiveCatScope(session);
  const deptScope = getEffectiveDeptScope(session);

  if (session.role === "CATEGORY_OFFICER") {
    if (filters.categoryId && filters.categoryId !== "ALL" && !catScope.includes(filters.categoryId)) {
      return {
        ok: false as const,
        error: "Forbidden: requested grievance category is outside your assigned scope.",
        httpStatus: 403 as const,
      };
    }
    if (filters.departmentId && filters.departmentId !== "ALL") {
      return {
        ok: false as const,
        error: "Forbidden: Category Grievance Officers cannot query arbitrary departments.",
        httpStatus: 403 as const,
      };
    }
  }

  if (session.role === "DEPT_OFFICER") {
    if (filters.departmentId && filters.departmentId !== "ALL" && !deptScope.includes(filters.departmentId)) {
      return {
        ok: false as const,
        error: "Forbidden: requested department is outside your assigned scope.",
        httpStatus: 403 as const,
      };
    }
  }

  const scopeTag =
    session.role === "ADMIN"
      ? "admin"
      : session.role === "CATEGORY_OFFICER"
        ? `cat:${session.userId ?? "anon"}:${catScope.join(",")}`
        : `dept:${deptScope.join(",")}`;
  const cacheKey = `analytics:${scopeTag}:${JSON.stringify(filters)}`;

  return getCachedSWR(cacheKey, 5_000, 25_000, async () => {
    const db = await getDb();
    const conds: string[] = ["g.is_quarantined = 0"];
    const params: string[] = [];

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
        conds.push(`g.department_id IN (${deptScope.map(() => "?").join(",")})`);
        params.push(...deptScope);
      }
    } else if (session.role === "DEPT_STAFF" && session.userId) {
      conds.push(
        "(g.assigned_to_user_id = ? OR EXISTS (SELECT 1 FROM staff_tasks st WHERE st.grievance_id = g.grievance_id AND st.assigned_user_id = ?))"
      );
      params.push(session.userId, session.userId);
    }

    if (filters.dateFrom) {
      conds.push("g.submission_date >= ?");
      params.push(filters.dateFrom);
    }
    if (filters.dateTo) {
      conds.push("g.submission_date <= ?");
      params.push(filters.dateTo);
    }
    if (filters.departmentId && filters.departmentId !== "ALL") {
      conds.push("g.department_id = ?");
      params.push(filters.departmentId);
    }
    if (filters.categoryId && filters.categoryId !== "ALL") {
      conds.push("g.category_id = ?");
      params.push(filters.categoryId);
    }
    if (filters.priority && filters.priority !== "ALL") {
      conds.push("g.priority = ?");
      params.push(filters.priority);
    }
    if (filters.status && filters.status !== "ALL") {
      conds.push("g.status = ?");
      params.push(filters.status);
    }
    if (filters.slaStatus === "BREACHED") {
      conds.push("g.status NOT IN ('Resolved','Closed') AND (EXTRACT(EPOCH FROM (NOW() - NULLIF(g.submission_date, '')::timestamptz)) / 86400.0) > g.sla_days");
    } else if (filters.slaStatus === "AT_RISK") {
      conds.push("g.status NOT IN ('Resolved','Closed') AND g.sla_risk_level = 'HIGH'");
    } else if (filters.slaStatus === "ON_TRACK") {
      conds.push("((g.status IN ('Resolved','Closed')) OR (EXTRACT(EPOCH FROM (NOW() - NULLIF(g.submission_date, '')::timestamptz)) / 86400.0) <= g.sla_days)");
    }
    if (filters.city && filters.city !== "ALL") {
      const cityCfg = DEFAULT_SUPPORTED_CITIES.find(
        (c) => c.city.toLowerCase() === filters.city!.toLowerCase()
      );
      const cityTalukas = cityCfg
        ? Array.from(new Set([cityCfg.city, ...cityCfg.talukas]))
        : [filters.city];
      conds.push(
        `LOWER(COALESCE(NULLIF(TRIM(g.broad_location_taluka), ''), 'Unspecified')) IN (${cityTalukas.map(() => "LOWER(?)").join(",")})`
      );
      params.push(...cityTalukas);
    }
    if (filters.taluka && filters.taluka !== "ALL") {
      conds.push("g.broad_location_taluka = ?");
      params.push(filters.taluka);
    }

    const where = `WHERE ${conds.join(" AND ")}`;

    const gran = filters.granularity ?? "monthly";
    const periodExpr =
      gran === "yearly"
        ? "substr(g.submission_date, 1, 4)"
        : gran === "daily"
          ? "substr(g.submission_date, 1, 10)"
          : gran === "weekly"
            ? "to_char(NULLIF(g.submission_date, '')::date, 'IYYY-\"W\"IW')"
            : "substr(g.submission_date, 1, 7)";
    const resPeriodExpr =
      gran === "yearly"
        ? "substr(g.resolution_date, 1, 4)"
        : gran === "daily"
          ? "substr(g.resolution_date, 1, 10)"
          : gran === "weekly"
            ? "to_char(NULLIF(g.resolution_date, '')::date, 'IYYY-\"W\"IW')"
            : "substr(g.resolution_date, 1, 7)";

    const [
      overviewRow,
      categoryRows,
      intakeRows,
      resRows,
      regionalStats,
      localityBreakdown,
      slaRow,
      officerWorkload,
    ] = await Promise.all([
      db
        .prepare(
          `SELECT
             COUNT(*) as total,
             SUM(CASE WHEN g.status IN ('Submitted','Under Operator Review','Forwarded to Officer','Needs Info','Grievance Officer Review','Returned for Correction','Disputed','Reopened') THEN 1 ELSE 0 END) as pending_count,
             SUM(CASE WHEN g.status = 'In Progress' THEN 1 ELSE 0 END) as in_progress_count,
             SUM(CASE WHEN g.status = 'Resolved' THEN 1 ELSE 0 END) as resolved_count,
             SUM(CASE WHEN g.status = 'Closed' THEN 1 ELSE 0 END) as closed_count,
             SUM(CASE WHEN g.status NOT IN ('Resolved','Closed') AND (EXTRACT(EPOCH FROM (NOW() - NULLIF(g.submission_date, '')::timestamptz)) / 86400.0) > g.sla_days THEN 1 ELSE 0 END) as overdue_count,
             SUM(CASE WHEN g.priority = 'CRITICAL' THEN 1 ELSE 0 END) as critical_count,
             SUM(CASE WHEN g.status = 'Reopened' OR g.reopen_count > 0 THEN 1 ELSE 0 END) as reopened_count,
             SUM(CASE WHEN g.status IN ('Grievance Officer Review','Disputed') THEN 1 ELSE 0 END) as escalated_count
           FROM grievances g ${where}`
        )
        .get<Record<string, number | null>>(...params),
      db
        .prepare(
          `SELECT g.category_id, g.category, g.subcategory,
                  COUNT(*) as total,
                  SUM(CASE WHEN g.status NOT IN ('Resolved','Closed') THEN 1 ELSE 0 END) as pending_count,
                  SUM(CASE WHEN g.status IN ('Resolved','Closed') THEN 1 ELSE 0 END) as resolved_count
           FROM grievances g
           ${where}
           GROUP BY g.category_id, g.category, g.subcategory
           ORDER BY total DESC`
        )
        .all<Record<string, unknown>>(...params),
      db
        .prepare(
          `SELECT ${periodExpr} as period,
                  COUNT(*) as intake,
                  SUM(CASE WHEN g.status NOT IN ('Resolved','Closed') AND (EXTRACT(EPOCH FROM (NOW() - NULLIF(g.submission_date, '')::timestamptz)) / 86400.0) > g.sla_days THEN 1 ELSE 0 END) as breached
           FROM grievances g
           ${where} AND length(g.submission_date) >= 7
           GROUP BY ${periodExpr}
           ORDER BY period ASC`
        )
        .all<{ period: string; intake: number; breached: number }>(...params),
      db
        .prepare(
          `SELECT ${resPeriodExpr} as period, COUNT(*) as resolved
           FROM grievances g
           ${where} AND g.resolution_date IS NOT NULL AND length(g.resolution_date) >= 7
           GROUP BY ${resPeriodExpr}
           ORDER BY period ASC`
        )
        .all<{ period: string; resolved: number }>(...params),
      db
        .prepare(
          `SELECT g.broad_location_taluka as taluka,
                  COUNT(*) as total,
                  SUM(CASE WHEN g.status NOT IN ('Resolved','Closed') THEN 1 ELSE 0 END) as open_count,
                  SUM(CASE WHEN g.status IN ('Resolved','Closed') THEN 1 ELSE 0 END) as resolved_count,
                  SUM(CASE WHEN g.status NOT IN ('Resolved','Closed') AND (EXTRACT(EPOCH FROM (NOW() - NULLIF(g.submission_date, '')::timestamptz)) / 86400.0) > g.sla_days THEN 1 ELSE 0 END) as breached_count,
                  SUM(CASE WHEN g.sla_risk_level = 'HIGH' AND g.status NOT IN ('Resolved','Closed') THEN 1 ELSE 0 END) as high_risk_count
           FROM grievances g
           ${where} AND g.broad_location_taluka != ''
           GROUP BY g.broad_location_taluka
           ORDER BY total DESC`
        )
        .all<Record<string, unknown>>(...params),
      db
        .prepare(
          `SELECT g.broad_location_locality as locality, g.broad_location_taluka as taluka,
                  COUNT(*) as total,
                  SUM(CASE WHEN g.status NOT IN ('Resolved','Closed') THEN 1 ELSE 0 END) as open_count
           FROM grievances g
           ${where} AND g.broad_location_locality != '' AND g.identity_hiding = 0
           GROUP BY g.broad_location_locality, g.broad_location_taluka
           ORDER BY total DESC
           LIMIT 12`
        )
        .all<{ locality: string; taluka: string; total: number; open_count: number }>(...params),
      db
        .prepare(
          `SELECT
             COUNT(*) as total_evaluated,
             SUM(CASE WHEN (g.status IN ('Resolved','Closed') AND (NULLIF(g.resolution_date, '') IS NULL OR (NULLIF(g.resolution_date, '')::date - NULLIF(g.submission_date, '')::date) <= g.sla_days)) OR (g.status NOT IN ('Resolved','Closed') AND (EXTRACT(EPOCH FROM (NOW() - NULLIF(g.submission_date, '')::timestamptz)) / 86400.0) <= g.sla_days) THEN 1 ELSE 0 END) as within_sla,
             SUM(CASE WHEN g.status NOT IN ('Resolved','Closed') AND (EXTRACT(EPOCH FROM (NOW() - NULLIF(g.submission_date, '')::timestamptz)) / 86400.0) > g.sla_days THEN 1 ELSE 0 END) as breached,
             SUM(CASE WHEN g.sla_risk_level = 'HIGH' AND g.status NOT IN ('Resolved','Closed') THEN 1 ELSE 0 END) as at_risk,
             ROUND((COALESCE(AVG(CASE WHEN g.status IN ('Resolved','Closed') AND NULLIF(g.resolution_date, '') IS NOT NULL THEN GREATEST(0, (NULLIF(g.resolution_date, '')::date - NULLIF(g.submission_date, '')::date)::double precision) ELSE NULL END), 0))::numeric, 1) as avg_days
           FROM grievances g ${where}`
        )
        .get<Record<string, number | null>>(...params),
      session.role === "DEPT_OFFICER"
        ? db
            .prepare(
              `SELECT COALESCE(u.full_name, g.assigned_team, 'Unassigned') as officer_name,
                      COUNT(*) as assigned,
                      SUM(CASE WHEN g.status IN ('Resolved','Closed') THEN 1 ELSE 0 END) as resolved,
                      SUM(CASE WHEN g.status NOT IN ('Resolved','Closed') THEN 1 ELSE 0 END) as pending,
                      ROUND((COALESCE(AVG(CASE WHEN g.status IN ('Resolved','Closed') AND NULLIF(g.resolution_date, '') IS NOT NULL THEN GREATEST(0, (NULLIF(g.resolution_date, '')::date - NULLIF(g.submission_date, '')::date)::double precision) ELSE NULL END), 0))::numeric, 1) as avg_days
               FROM grievances g
               LEFT JOIN users u ON g.assigned_to_user_id = u.user_id
               ${where}
               GROUP BY officer_name
               ORDER BY assigned DESC
               LIMIT 15`
            )
            .all<Record<string, unknown>>(...params)
        : Promise.resolve([]),
    ]);

    const totalAll = Number(overviewRow?.total ?? 0);

    const trendMap = new Map<string, { period: string; intake: number; resolved: number; breached: number }>();
    for (const r of intakeRows) {
      if (!r.period) continue;
      trendMap.set(r.period, {
        period: r.period,
        intake: Number(r.intake),
        resolved: 0,
        breached: Number(r.breached),
      });
    }
    for (const r of resRows) {
      if (!r.period) continue;
      const cur = trendMap.get(r.period) ?? { period: r.period, intake: 0, resolved: 0, breached: 0 };
      cur.resolved = Number(r.resolved);
      trendMap.set(r.period, cur);
    }
    const trends = Array.from(trendMap.values()).sort((a, b) => a.period.localeCompare(b.period)).slice(-24);

    const totalEvaluated = Number(slaRow?.total_evaluated ?? 0);
    const withinSla = Number(slaRow?.within_sla ?? 0);

    return {
      ok: true as const,
      lastUpdated: new Date().toISOString(),
      scope: session.role,
      granularity: gran,
      overview: {
        total: totalAll,
        pending: Number(overviewRow?.pending_count ?? 0),
        inProgress: Number(overviewRow?.in_progress_count ?? 0),
        resolved: Number(overviewRow?.resolved_count ?? 0),
        closed: Number(overviewRow?.closed_count ?? 0),
        overdue: Number(overviewRow?.overdue_count ?? 0),
        critical: Number(overviewRow?.critical_count ?? 0),
        reopened: Number(overviewRow?.reopened_count ?? 0),
        escalated: Number(overviewRow?.escalated_count ?? 0),
      },
      categoryBreakdown: categoryRows.map((c) => {
        const tot = Number(c.total ?? 0);
        const res = Number(c.resolved_count ?? 0);
        return {
          category_id: String(c.category_id),
          category: String(c.category),
          subcategory: String(c.subcategory),
          total: tot,
          pending: Number(c.pending_count ?? 0),
          resolved: res,
          pct: totalAll > 0 ? Math.round((tot / totalAll) * 1000) / 10 : 0,
          resolutionRatePct: tot > 0 ? Math.round((res / tot) * 100) : 0,
        };
      }),
      trends,
      regionalStats: regionalStats.map((r) => ({
        taluka: String(r.taluka),
        total: Number(r.total ?? 0),
        openCount: Number(r.open_count ?? 0),
        resolvedCount: Number(r.resolved_count ?? 0),
        breachedCount: Number(r.breached_count ?? 0),
        highRiskCount: Number(r.high_risk_count ?? 0),
      })),
      localityBreakdown,
      officerWorkload: officerWorkload.map((o) => ({
        officerName: String(o.officer_name),
        assigned: Number(o.assigned ?? 0),
        resolved: Number(o.resolved ?? 0),
        pending: Number(o.pending ?? 0),
        avgDays: Number(o.avg_days ?? 0),
      })),
      slaSummary: {
        totalEvaluated,
        withinSla,
        breached: Number(slaRow?.breached ?? 0),
        atRisk: Number(slaRow?.at_risk ?? 0),
        avgResolutionDays: Number(slaRow?.avg_days ?? 0),
        overallCompliancePct: totalEvaluated > 0 ? Math.round((withinSla / totalEvaluated) * 1000) / 10 : 100,
      },
    };
  });
}

export async function getAiMonitoringData(session: SessionContext) {
  if (session.role !== "ADMIN") {
    return { ok: false as const, error: "Forbidden: explicit Admin role required.", httpStatus: 403 as const };
  }
  return getCachedAsync("admin:ai_monitoring", 10_000, computeAiMonitoringData);
}

async function computeAiMonitoringData() {
  const db = await getDb();
  const hasExternalLlm = Boolean(process.env.GEMINI_API_KEY || process.env.OPENAI_API_KEY);

  const traceStats = await db
    .prepare(
      `SELECT
         COUNT(*) as total_runs,
         COUNT(DISTINCT trace_id) as total_traces,
         ROUND((COALESCE(AVG(duration_ms), 0))::numeric, 1) as avg_duration_ms,
         ROUND((COALESCE(AVG(confidence), 0))::numeric, 3) as avg_confidence,
         MAX(created_at) as last_run_at
       FROM agent_runs`
    )
    .get<Record<string, number | string | null>>();

  const agentPerformance = await db
    .prepare(
      `SELECT agent_name,
              COUNT(*) as run_count,
              ROUND((COALESCE(AVG(duration_ms), 0))::numeric, 1) as avg_duration_ms,
              ROUND((COALESCE(AVG(confidence), 0))::numeric, 3) as avg_confidence,
              SUM(CASE WHEN outcome = 'AUTO_ACTION' THEN 1 ELSE 0 END) as auto_count,
              SUM(CASE WHEN outcome = 'HUMAN_REVIEW' THEN 1 ELSE 0 END) as human_review_count,
              SUM(CASE WHEN outcome = 'QUARANTINED' THEN 1 ELSE 0 END) as quarantine_count,
              SUM(CASE WHEN outcome = 'NEEDS_INFO' OR outcome = 'ERROR' THEN 1 ELSE 0 END) as attention_count
       FROM agent_runs
       GROUP BY agent_name
       ORDER BY MIN(step_order) ASC`
    )
    .all<Record<string, unknown>>();

  const confidenceDist = await db
    .prepare(
      `SELECT
         SUM(CASE WHEN ai_confidence < 0.72 THEN 1 ELSE 0 END) as low_conf,
         SUM(CASE WHEN ai_confidence >= 0.72 AND ai_confidence < 0.85 THEN 1 ELSE 0 END) as med_conf,
         SUM(CASE WHEN ai_confidence >= 0.85 THEN 1 ELSE 0 END) as high_conf
       FROM grievances`
    )
    .get<Record<string, number | null>>();

  const routingDist = await db
    .prepare("SELECT routing_mode, COUNT(*) as count FROM grievances GROUP BY routing_mode ORDER BY count DESC")
    .all<{ routing_mode: string; count: number }>();

  const priorityDist = await db
    .prepare(
      `SELECT priority, COUNT(*) as count
       FROM grievances
       GROUP BY priority
       ORDER BY CASE priority WHEN 'CRITICAL' THEN 1 WHEN 'HIGH' THEN 2 WHEN 'MEDIUM' THEN 3 ELSE 4 END`
    )
    .all<{ priority: string; count: number }>();

  const humanReviewQueue = await db
    .prepare(
      `SELECT g.grievance_id, g.category_id, g.category, g.subcategory, g.department_id,
              g.status, g.priority, g.ai_confidence, g.ai_summary, g.routing_mode,
              g.sensitive, g.identity_hiding, g.completeness_status, g.is_quarantined,
              g.incident_match_status, g.possible_incident_id, g.broad_location_taluka, g.submission_date
       FROM grievances g
       WHERE g.status NOT IN ('Resolved','Closed')
         AND (
           g.routing_mode = 'HUMAN_REVIEW'
           OR g.ai_confidence < 0.72
           OR g.completeness_status = 'NEEDS_INFO'
           OR g.incident_match_status = 'POSSIBLE_MATCH'
           OR g.is_quarantined = 1
         )
       ORDER BY CASE WHEN g.ai_confidence < 0.72 THEN 0 ELSE 1 END,
                CASE g.priority WHEN 'CRITICAL' THEN 1 WHEN 'HIGH' THEN 2 ELSE 3 END,
                g.submission_date DESC
       LIMIT 25`
    )
    .all<Record<string, unknown>>();

  const recentRuns = await db
    .prepare(
      `SELECT run_id, grievance_id, trace_id, agent_name, step_order, confidence,
              outcome, routing_decision, policy_rule, action_taken, duration_ms, created_at
       FROM agent_runs
       ORDER BY created_at DESC, step_order ASC
       LIMIT 36`
    )
    .all<Record<string, unknown>>();

  return {
    ok: true as const,
    serviceStatus: {
      engineName: "6-Agent Deterministic & Policy Gate Pipeline",
      status: "OPERATIONAL",
      externalLlmConfigured: hasExternalLlm,
      externalLlmNote: hasExternalLlm
        ? "External LLM key detected in environment."
        : "No external LLM API key configured; running deterministic multilingual EN/HI/MR rules + PostgreSQL RAG.",
      totalRuns: Number(traceStats?.total_runs ?? 0),
      totalTraces: Number(traceStats?.total_traces ?? 0),
      avgDurationMs: Number(traceStats?.avg_duration_ms ?? 0),
      avgConfidence: Number(traceStats?.avg_confidence ?? 0),
      lastRunAt: traceStats?.last_run_at ? String(traceStats.last_run_at) : null,
      policyGateEnforced: true,
    },
    agentPerformance: agentPerformance.map((a) => ({
      agent_name: String(a.agent_name),
      runCount: Number(a.run_count ?? 0),
      avgDurationMs: Number(a.avg_duration_ms ?? 0),
      avgConfidence: Number(a.avg_confidence ?? 0),
      autoCount: Number(a.auto_count ?? 0),
      humanReviewCount: Number(a.human_review_count ?? 0),
      quarantineCount: Number(a.quarantine_count ?? 0),
      attentionCount: Number(a.attention_count ?? 0),
    })),
    classificationStats: {
      confidenceBuckets: {
        low: Number(confidenceDist?.low_conf ?? 0),
        medium: Number(confidenceDist?.med_conf ?? 0),
        high: Number(confidenceDist?.high_conf ?? 0),
      },
      routingDistribution: routingDist,
      priorityDistribution: priorityDist,
    },
    humanReviewQueue: humanReviewQueue.map((g) => ({
      grievance_id: String(g.grievance_id),
      category_id: String(g.category_id),
      category: String(g.category),
      subcategory: String(g.subcategory),
      department_id: String(g.department_id),
      status: String(g.status),
      priority: String(g.priority),
      ai_confidence: Number(g.ai_confidence ?? 0),
      ai_summary: String(g.ai_summary ?? ""),
      routing_mode: String(g.routing_mode ?? "HUMAN_REVIEW"),
      sensitive: Boolean(g.sensitive),
      identity_hiding: Boolean(g.identity_hiding),
      completeness_status: String(g.completeness_status ?? "COMPLETE"),
      is_quarantined: Boolean(g.is_quarantined),
      incident_match_status: String(g.incident_match_status ?? "NONE"),
      possible_incident_id: g.possible_incident_id ? String(g.possible_incident_id) : null,
      taluka: String(g.broad_location_taluka ?? ""),
      submission_date: String(g.submission_date ?? ""),
    })),
    recentRuns,
    decisionSupport: await getDecisionSupportMonitoringSummary(),
    interviewerTelemetry: await getInterviewTelemetrySummary(),
    evalMeta: getEvaluationFixtureMeta(),
    evalReport: getLastEvaluationReport(),
  };
}
