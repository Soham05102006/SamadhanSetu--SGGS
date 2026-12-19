import { getDb } from "./db";
import { getEvaluationFixtureMeta, getLastEvaluationReport } from "./eval-runner";
import { getCached } from "./server-cache";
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

export function getDetailedAnalytics(
  session: SessionContext,
  filters: {
    dateFrom?: string;
    dateTo?: string;
    departmentId?: string;
    taluka?: string;
    granularity?: "monthly" | "yearly";
  }
) {
  if (session.role !== "ADMIN") {
    return { ok: false as const, error: "Forbidden: explicit Admin role required.", httpStatus: 403 as const };
  }

  const cacheKey = `admin:detailed:${filters.dateFrom ?? ""}:${filters.dateTo ?? ""}:${filters.departmentId ?? "ALL"}:${filters.taluka ?? "ALL"}:${filters.granularity ?? "monthly"}`;
  return getCached(cacheKey, 10_000, () => computeDetailedAnalytics(filters));
}

function computeDetailedAnalytics(filters: {
  dateFrom?: string;
  dateTo?: string;
  departmentId?: string;
  taluka?: string;
  granularity?: "monthly" | "yearly";
}) {
  const db = getDb();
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
  if (filters.taluka && filters.taluka !== "ALL") {
    conds.push("g.broad_location_taluka = ?");
    params.push(filters.taluka);
  }

  const where = `WHERE ${conds.join(" AND ")}`;
  const periodExpr = filters.granularity === "yearly" ? "substr(g.submission_date, 1, 4)" : "substr(g.submission_date, 1, 7)";
  const resPeriodExpr = filters.granularity === "yearly" ? "substr(g.resolution_date, 1, 4)" : "substr(g.resolution_date, 1, 7)";

  const intakeRows = db
    .prepare(
      `SELECT ${periodExpr} as period,
              COUNT(*) as intake,
              SUM(CASE WHEN g.status NOT IN ('Resolved','Closed') AND julianday('now') - julianday(g.submission_date) > g.sla_days THEN 1 ELSE 0 END) as breached
       FROM grievances g
       ${where} AND length(g.submission_date) >= 7
       GROUP BY ${periodExpr}
       ORDER BY period ASC`
    )
    .all(...params) as Array<{ period: string; intake: number; breached: number }>;

  const resRows = db
    .prepare(
      `SELECT ${resPeriodExpr} as period, COUNT(*) as resolved
       FROM grievances g
       ${where} AND g.resolution_date IS NOT NULL AND length(g.resolution_date) >= 7
       GROUP BY ${resPeriodExpr}
       ORDER BY period ASC`
    )
    .all(...params) as Array<{ period: string; resolved: number }>;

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

  const departmentPerformance = db
    .prepare(
      `SELECT d.department_id, d.department_name,
              COUNT(g.grievance_id) as total,
              SUM(CASE WHEN g.status NOT IN ('Resolved','Closed') THEN 1 ELSE 0 END) as open_count,
              SUM(CASE WHEN g.status IN ('Resolved','Closed') THEN 1 ELSE 0 END) as resolved_count,
              SUM(CASE WHEN g.status NOT IN ('Resolved','Closed') AND julianday('now') - julianday(g.submission_date) > g.sla_days THEN 1 ELSE 0 END) as breached_count,
              ROUND(COALESCE(AVG(CASE WHEN g.status IN ('Resolved','Closed') AND g.resolution_date IS NOT NULL AND g.resolution_date != '' THEN MAX(0, julianday(g.resolution_date) - julianday(g.submission_date)) ELSE NULL END), 0), 1) as avg_resolution_days,
              ROUND(CASE WHEN COUNT(g.grievance_id) > 0 THEN 100.0 * SUM(CASE WHEN (g.status IN ('Resolved','Closed') AND (g.resolution_date IS NULL OR julianday(g.resolution_date) - julianday(g.submission_date) <= g.sla_days)) OR (g.status NOT IN ('Resolved','Closed') AND julianday('now') - julianday(g.submission_date) <= g.sla_days) THEN 1 ELSE 0 END) / COUNT(g.grievance_id) ELSE 100 END, 1) as sla_compliance_pct
       FROM departments d
       LEFT JOIN grievances g ON d.department_id = g.department_id AND g.is_quarantined = 0
         ${filters.dateFrom ? "AND g.submission_date >= ?" : ""}
         ${filters.dateTo ? "AND g.submission_date <= ?" : ""}
         ${filters.taluka && filters.taluka !== "ALL" ? "AND g.broad_location_taluka = ?" : ""}
       ${filters.departmentId && filters.departmentId !== "ALL" ? "WHERE d.department_id = ?" : ""}
       GROUP BY d.department_id, d.department_name
       ORDER BY total DESC, d.department_id ASC`
    )
    .all(
      ...[
        ...(filters.dateFrom ? [filters.dateFrom] : []),
        ...(filters.dateTo ? [filters.dateTo] : []),
        ...(filters.taluka && filters.taluka !== "ALL" ? [filters.taluka] : []),
        ...(filters.departmentId && filters.departmentId !== "ALL" ? [filters.departmentId] : []),
      ]
    ) as Array<Record<string, unknown>>;

  const regionalStats = db
    .prepare(
      `SELECT g.broad_location_taluka as taluka,
              COUNT(*) as total,
              SUM(CASE WHEN g.status NOT IN ('Resolved','Closed') THEN 1 ELSE 0 END) as open_count,
              SUM(CASE WHEN g.status IN ('Resolved','Closed') THEN 1 ELSE 0 END) as resolved_count,
              SUM(CASE WHEN g.status NOT IN ('Resolved','Closed') AND julianday('now') - julianday(g.submission_date) > g.sla_days THEN 1 ELSE 0 END) as breached_count,
              SUM(CASE WHEN g.sla_risk_level = 'HIGH' AND g.status NOT IN ('Resolved','Closed') THEN 1 ELSE 0 END) as high_risk_count,
              ROUND(CASE WHEN COUNT(*) > 0 THEN 100.0 * SUM(CASE WHEN (g.status IN ('Resolved','Closed') AND (g.resolution_date IS NULL OR julianday(g.resolution_date) - julianday(g.submission_date) <= g.sla_days)) OR (g.status NOT IN ('Resolved','Closed') AND julianday('now') - julianday(g.submission_date) <= g.sla_days) THEN 1 ELSE 0 END) / COUNT(*) ELSE 100 END, 1) as sla_compliance_pct
       FROM grievances g
       ${where} AND g.broad_location_taluka != ''
       GROUP BY g.broad_location_taluka
       ORDER BY total DESC`
    )
    .all(...params) as Array<Record<string, unknown>>;

  const resStatsRow = db
    .prepare(
      `SELECT
         COUNT(CASE WHEN g.status IN ('Resolved','Closed') AND g.resolution_date IS NOT NULL AND g.resolution_date != '' THEN 1 END) as measured,
         ROUND(COALESCE(AVG(CASE WHEN g.status IN ('Resolved','Closed') AND g.resolution_date IS NOT NULL AND g.resolution_date != '' THEN MAX(0, julianday(g.resolution_date) - julianday(g.submission_date)) ELSE NULL END), 0), 1) as avg_days,
         ROUND(COALESCE(MIN(CASE WHEN g.status IN ('Resolved','Closed') AND g.resolution_date IS NOT NULL AND g.resolution_date != '' THEN MAX(0, julianday(g.resolution_date) - julianday(g.submission_date)) ELSE NULL END), 0), 1) as min_days,
         ROUND(COALESCE(MAX(CASE WHEN g.status IN ('Resolved','Closed') AND g.resolution_date IS NOT NULL AND g.resolution_date != '' THEN MAX(0, julianday(g.resolution_date) - julianday(g.submission_date)) ELSE NULL END), 0), 1) as max_days,
         SUM(CASE WHEN g.status IN ('Resolved','Closed') AND g.resolution_date IS NOT NULL AND g.resolution_date != '' AND julianday(g.resolution_date) - julianday(g.submission_date) < 2 THEN 1 ELSE 0 END) as under_2d,
         SUM(CASE WHEN g.status IN ('Resolved','Closed') AND g.resolution_date IS NOT NULL AND g.resolution_date != '' AND julianday(g.resolution_date) - julianday(g.submission_date) >= 2 AND julianday(g.resolution_date) - julianday(g.submission_date) <= 5 THEN 1 ELSE 0 END) as days_2_5,
         SUM(CASE WHEN g.status IN ('Resolved','Closed') AND g.resolution_date IS NOT NULL AND g.resolution_date != '' AND julianday(g.resolution_date) - julianday(g.submission_date) > 5 AND julianday(g.resolution_date) - julianday(g.submission_date) <= 14 THEN 1 ELSE 0 END) as days_6_14,
         SUM(CASE WHEN g.status IN ('Resolved','Closed') AND g.resolution_date IS NOT NULL AND g.resolution_date != '' AND julianday(g.resolution_date) - julianday(g.submission_date) > 14 THEN 1 ELSE 0 END) as over_14d,
         COUNT(*) as total_evaluated,
         SUM(CASE WHEN (g.status IN ('Resolved','Closed') AND (g.resolution_date IS NULL OR julianday(g.resolution_date) - julianday(g.submission_date) <= g.sla_days)) OR (g.status NOT IN ('Resolved','Closed') AND julianday('now') - julianday(g.submission_date) <= g.sla_days) THEN 1 ELSE 0 END) as within_sla,
         SUM(CASE WHEN g.status NOT IN ('Resolved','Closed') AND julianday('now') - julianday(g.submission_date) > g.sla_days THEN 1 ELSE 0 END) as breached,
         SUM(CASE WHEN g.sla_risk_level = 'HIGH' AND g.status NOT IN ('Resolved','Closed') THEN 1 ELSE 0 END) as at_risk
       FROM grievances g
       ${where}`
    )
    .get(...params) as Record<string, number | null>;

  // Officer performance across active DEPT_OFFICER and CATEGORY_OFFICER using 2 batch aggregations (eliminates N+1 queries)
  const officers = db
    .prepare(
      `SELECT user_id, full_name, role
       FROM users
       WHERE is_active = 1 AND role IN ('DEPT_OFFICER', 'CATEGORY_OFFICER')
       ORDER BY role ASC, user_id ASC`
    )
    .all() as Array<{ user_id: string; full_name: string; role: string }>;
  const assigns = db
    .prepare("SELECT user_id, department_id, category_id FROM staff_assignments")
    .all() as Array<{ user_id: string; department_id: string | null; category_id: string | null }>;

  const deptOfficerAgg = db
    .prepare(
      `SELECT g.department_id as k,
              COUNT(*) as assigned,
              SUM(CASE WHEN g.status NOT IN ('Resolved','Closed') THEN 1 ELSE 0 END) as pending,
              SUM(CASE WHEN g.status IN ('Resolved','Closed') THEN 1 ELSE 0 END) as resolved,
              SUM(CASE WHEN g.status NOT IN ('Resolved','Closed') AND julianday('now') - julianday(g.submission_date) > g.sla_days THEN 1 ELSE 0 END) as breached,
              SUM(CASE WHEN g.status IN ('Resolved','Closed') AND g.resolution_date IS NOT NULL AND g.resolution_date != '' THEN MAX(0, julianday(g.resolution_date) - julianday(g.submission_date)) ELSE 0 END) as res_days_sum,
              SUM(CASE WHEN g.status IN ('Resolved','Closed') AND g.resolution_date IS NOT NULL AND g.resolution_date != '' THEN 1 ELSE 0 END) as res_days_cnt,
              SUM(CASE WHEN (g.status IN ('Resolved','Closed') AND (g.resolution_date IS NULL OR julianday(g.resolution_date) - julianday(g.submission_date) <= g.sla_days)) OR (g.status NOT IN ('Resolved','Closed') AND julianday('now') - julianday(g.submission_date) <= g.sla_days) THEN 1 ELSE 0 END) as within_sla
       FROM grievances g
       ${where}
       GROUP BY g.department_id`
    )
    .all(...params) as unknown as OfficerAggRow[];

  const catOfficerAgg = db
    .prepare(
      `SELECT g.category_id as k,
              COUNT(*) as assigned,
              SUM(CASE WHEN g.status NOT IN ('Resolved','Closed') THEN 1 ELSE 0 END) as pending,
              SUM(CASE WHEN g.status IN ('Resolved','Closed') THEN 1 ELSE 0 END) as resolved,
              SUM(CASE WHEN g.status NOT IN ('Resolved','Closed') AND julianday('now') - julianday(g.submission_date) > g.sla_days THEN 1 ELSE 0 END) as breached,
              SUM(CASE WHEN g.status IN ('Resolved','Closed') AND g.resolution_date IS NOT NULL AND g.resolution_date != '' THEN MAX(0, julianday(g.resolution_date) - julianday(g.submission_date)) ELSE 0 END) as res_days_sum,
              SUM(CASE WHEN g.status IN ('Resolved','Closed') AND g.resolution_date IS NOT NULL AND g.resolution_date != '' THEN 1 ELSE 0 END) as res_days_cnt,
              SUM(CASE WHEN (g.status IN ('Resolved','Closed') AND (g.resolution_date IS NULL OR julianday(g.resolution_date) - julianday(g.submission_date) <= g.sla_days)) OR (g.status NOT IN ('Resolved','Closed') AND julianday('now') - julianday(g.submission_date) <= g.sla_days) THEN 1 ELSE 0 END) as within_sla
       FROM grievances g
       ${where}
       GROUP BY g.category_id`
    )
    .all(...params) as unknown as OfficerAggRow[];

  const deptMap = new Map(deptOfficerAgg.map((r) => [String(r.k), r]));
  const catMap = new Map(catOfficerAgg.map((r) => [String(r.k), r]));

  const officerPerformance = officers.map((o) => {
    const oAssigns = assigns.filter((a) => a.user_id === o.user_id);
    const deptIds = oAssigns.map((a) => a.department_id).filter(Boolean) as string[];
    const catIds = oAssigns.map((a) => a.category_id).filter(Boolean) as string[];

    const keys = o.role === "CATEGORY_OFFICER" ? catIds : deptIds;
    const srcMap = o.role === "CATEGORY_OFFICER" ? catMap : deptMap;

    let total = 0;
    let pending = 0;
    let resolved = 0;
    let breached = 0;
    let resDaysSum = 0;
    let resDaysCnt = 0;
    let withinSla = 0;
    for (const k of keys) {
      const b = srcMap.get(k);
      if (!b) continue;
      total += Number(b.assigned ?? 0);
      pending += Number(b.pending ?? 0);
      resolved += Number(b.resolved ?? 0);
      breached += Number(b.breached ?? 0);
      resDaysSum += Number(b.res_days_sum ?? 0);
      resDaysCnt += Number(b.res_days_cnt ?? 0);
      withinSla += Number(b.within_sla ?? 0);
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

export function getAiMonitoringData(session: SessionContext) {
  if (session.role !== "ADMIN") {
    return { ok: false as const, error: "Forbidden: explicit Admin role required.", httpStatus: 403 as const };
  }
  return getCached("admin:ai_monitoring", 10_000, computeAiMonitoringData);
}

function computeAiMonitoringData() {
  const db = getDb();
  const hasExternalLlm = Boolean(process.env.GEMINI_API_KEY || process.env.OPENAI_API_KEY);

  const traceStats = db
    .prepare(
      `SELECT
         COUNT(*) as total_runs,
         COUNT(DISTINCT trace_id) as total_traces,
         ROUND(COALESCE(AVG(duration_ms), 0), 1) as avg_duration_ms,
         ROUND(COALESCE(AVG(confidence), 0), 3) as avg_confidence,
         MAX(created_at) as last_run_at
       FROM agent_runs`
    )
    .get() as Record<string, number | string | null>;

  const agentPerformance = db
    .prepare(
      `SELECT agent_name,
              COUNT(*) as run_count,
              ROUND(COALESCE(AVG(duration_ms), 0), 1) as avg_duration_ms,
              ROUND(COALESCE(AVG(confidence), 0), 3) as avg_confidence,
              SUM(CASE WHEN outcome = 'AUTO_ACTION' THEN 1 ELSE 0 END) as auto_count,
              SUM(CASE WHEN outcome = 'HUMAN_REVIEW' THEN 1 ELSE 0 END) as human_review_count,
              SUM(CASE WHEN outcome = 'QUARANTINED' THEN 1 ELSE 0 END) as quarantine_count,
              SUM(CASE WHEN outcome = 'NEEDS_INFO' OR outcome = 'ERROR' THEN 1 ELSE 0 END) as attention_count
       FROM agent_runs
       GROUP BY agent_name
       ORDER BY MIN(step_order) ASC`
    )
    .all() as Array<Record<string, unknown>>;

  const confidenceDist = db
    .prepare(
      `SELECT
         SUM(CASE WHEN ai_confidence < 0.72 THEN 1 ELSE 0 END) as low_conf,
         SUM(CASE WHEN ai_confidence >= 0.72 AND ai_confidence < 0.85 THEN 1 ELSE 0 END) as med_conf,
         SUM(CASE WHEN ai_confidence >= 0.85 THEN 1 ELSE 0 END) as high_conf
       FROM grievances`
    )
    .get() as Record<string, number | null>;

  const routingDist = db
    .prepare("SELECT routing_mode, COUNT(*) as count FROM grievances GROUP BY routing_mode ORDER BY count DESC")
    .all() as Array<{ routing_mode: string; count: number }>;

  const priorityDist = db
    .prepare(
      `SELECT priority, COUNT(*) as count
       FROM grievances
       GROUP BY priority
       ORDER BY CASE priority WHEN 'CRITICAL' THEN 1 WHEN 'HIGH' THEN 2 WHEN 'MEDIUM' THEN 3 ELSE 4 END`
    )
    .all() as Array<{ priority: string; count: number }>;

  const humanReviewQueue = db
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
    .all() as Array<Record<string, unknown>>;

  const recentRuns = db
    .prepare(
      `SELECT run_id, grievance_id, trace_id, agent_name, step_order, confidence,
              outcome, routing_decision, policy_rule, action_taken, duration_ms, created_at
       FROM agent_runs
       ORDER BY created_at DESC, step_order ASC
       LIMIT 36`
    )
    .all() as Array<Record<string, unknown>>;

  return {
    ok: true as const,
    serviceStatus: {
      engineName: "6-Agent Deterministic & Policy Gate Pipeline",
      status: "OPERATIONAL",
      externalLlmConfigured: hasExternalLlm,
      externalLlmNote: hasExternalLlm
        ? "External LLM key detected in environment."
        : "No external LLM API key configured; running deterministic multilingual EN/HI/MR rules + SQLite RAG.",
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
    evalMeta: getEvaluationFixtureMeta(),
    evalReport: getLastEvaluationReport(),
  };
}
