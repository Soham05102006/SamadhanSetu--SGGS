import { getDb, type DbClient } from "@/lib/db";

export interface PolicyHealthMetrics {
  versionId: string;
  totalRouted: number;
  humanOverrideCount: number;
  humanOverrideRate: number;
  misroutingRate: number;
  slaBreachRate: number;
  citizenAppealRate: number;
  duplicateDetectionRate: number;
  avgResolutionHours: number;
  sensitiveCaseAccuracy: number;
  departmentWorkload: Array<{ departmentId: string; count: number }>;
  confidenceDistribution: {
    high: number;
    medium: number;
    low: number;
  };
  healthScore: number;
  alerts: Array<{
    severity: "warning" | "critical";
    code: string;
    message: string;
  }>;
}

/**
 * Computes post-activation policy performance metrics & degradation alerts.
 */
export async function computePolicyMonitoringMetrics(
  versionId?: string | null,
  dbOverride?: DbClient
): Promise<PolicyHealthMetrics> {
  const db = dbOverride ?? (await getDb());
  let targetId = versionId ?? null;
  if (!targetId) {
    const active = await db
      .prepare("SELECT version_id FROM policy_versions WHERE status = 'ACTIVE' LIMIT 1")
      .get<{ version_id: string }>();
    targetId = active?.version_id ?? "V1";
  }

  const decisions = await db
    .prepare(
      `SELECT department_id, confidence, human_review_required, overridden_by_officer
       FROM policy_decision_records
       WHERE policy_version_id = ?`
    )
    .all<{
      department_id: string;
      confidence: number;
      human_review_required: number;
      overridden_by_officer: number;
    }>(targetId);

  const grievances = await db
    .prepare(
      `SELECT status, sla_days, reopen_count, incident_match_status, sensitive, routing_mode,
              department_id, created_at, updated_at
       FROM grievances
       WHERE policy_version_id = ?`
    )
    .all<{
      status: string;
      sla_days: number;
      reopen_count: number;
      incident_match_status: string;
      sensitive: number;
      routing_mode: string;
      department_id: string;
      created_at: string;
      updated_at: string;
    }>(targetId);

  const totalRouted = Math.max(decisions.length, grievances.length);
  const humanOverrideCount = decisions.filter((d) => Number(d.overridden_by_officer) === 1).length;
  const humanOverrideRate = totalRouted > 0 ? humanOverrideCount / totalRouted : 0;
  const misroutingRate = humanOverrideRate;

  const breached = grievances.filter((g) => {
    if (!g.created_at || !g.sla_days) return false;
    const elapsedDays =
      (Date.now() - Date.parse(g.created_at)) / (1000 * 60 * 60 * 24);
    return g.status !== "RESOLVED" && g.status !== "CLOSED" && elapsedDays > g.sla_days;
  }).length;
  const slaBreachRate = grievances.length > 0 ? breached / grievances.length : 0;

  const appealed = grievances.filter((g) => Number(g.reopen_count) > 0).length;
  const citizenAppealRate = grievances.length > 0 ? appealed / grievances.length : 0;

  const duplicates = grievances.filter(
    (g) => g.incident_match_status === "DUPLICATE" || g.incident_match_status === "LINKED"
  ).length;
  const duplicateDetectionRate = grievances.length > 0 ? duplicates / grievances.length : 0;

  const resolved = grievances.filter((g) => g.status === "RESOLVED" || g.status === "CLOSED");
  const avgResolutionHours =
    resolved.length > 0
      ? resolved.reduce((acc, g) => {
          const diff = Math.max(0, Date.parse(g.updated_at) - Date.parse(g.created_at));
          return acc + diff / (1000 * 60 * 60);
        }, 0) / resolved.length
      : 0;

  const sensitiveRows = grievances.filter((g) => Number(g.sensitive) === 1);
  const sensitiveReviewed = sensitiveRows.filter(
    (g) => g.routing_mode === "HUMAN_REVIEW"
  ).length;
  const sensitiveCaseAccuracy =
    sensitiveRows.length > 0 ? sensitiveReviewed / sensitiveRows.length : 1;

  const deptCounts = new Map<string, number>();
  for (const g of grievances) {
    deptCounts.set(
      g.department_id,
      (deptCounts.get(g.department_id) ?? 0) + 1
    );
  }
  const departmentWorkload = Array.from(deptCounts.entries())
    .map(([departmentId, count]) => ({ departmentId, count }))
    .sort((a, b) => b.count - a.count);

  const confidenceDistribution = {
    high: decisions.filter((d) => Number(d.confidence) >= 0.8).length,
    medium: decisions.filter((d) => Number(d.confidence) >= 0.5 && Number(d.confidence) < 0.8).length,
    low: decisions.filter((d) => Number(d.confidence) < 0.5).length,
  };

  const penalty =
    humanOverrideRate * 40 +
    slaBreachRate * 35 +
    citizenAppealRate * 25 +
    (1 - sensitiveCaseAccuracy) * 50;
  const healthScore = Math.max(0, Math.min(100, Math.round(100 - penalty)));

  const alerts: PolicyHealthMetrics["alerts"] = [];
  if (humanOverrideRate > 0.15) {
    alerts.push({
      severity: "critical",
      code: "HIGH_OVERRIDE_RATE",
      message: `Human override / misrouting rate is ${(humanOverrideRate * 100).toFixed(1)}% (> 15% threshold).`,
    });
  }
  if (slaBreachRate > 0.2) {
    alerts.push({
      severity: "warning",
      code: "SLA_BREACH_SPIKE",
      message: `SLA breach rate is ${(slaBreachRate * 100).toFixed(1)}% (> 20% threshold).`,
    });
  }
  if (sensitiveCaseAccuracy < 1) {
    alerts.push({
      severity: "critical",
      code: "SENSITIVE_BYPASS_DETECTED",
      message: `Sensitive-case human review coverage dropped to ${(sensitiveCaseAccuracy * 100).toFixed(0)}%.`,
    });
  }

  return {
    versionId: targetId,
    totalRouted,
    humanOverrideCount,
    humanOverrideRate,
    misroutingRate,
    slaBreachRate,
    citizenAppealRate,
    duplicateDetectionRate,
    avgResolutionHours: Number(avgResolutionHours.toFixed(1)),
    sensitiveCaseAccuracy,
    departmentWorkload,
    confidenceDistribution,
    healthScore,
    alerts,
  };
}
