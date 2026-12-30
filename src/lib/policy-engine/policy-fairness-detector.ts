import { getDb, type DbClient } from "@/lib/db";
import type { SessionContext } from "@/lib/types";

export interface AreaServiceComparison {
  taluka: string;
  areaType: "URBAN" | "RURAL";
  sampleSize: number;
  resolvedCount: number;
  avgResolutionDays: number;
  slaBreachRatePct: number;
  avgDepartmentWorkload: number;
}

export interface FairnessInequalityAlert {
  alertId: string;
  severity: "warning" | "high";
  categoryId: string;
  priority: string;
  urbanTaluka: string;
  ruralTaluka: string;
  urbanSampleSize: number;
  ruralSampleSize: number;
  urbanAvgResolutionDays: number;
  ruralAvgResolutionDays: number;
  urbanBreachRatePct: number;
  ruralBreachRatePct: number;
  message: string;
  evidence: string;
  recommendedImprovement: string;
}

export interface PolicyFairnessReport {
  minSampleSize: number;
  totalComplaintsAnalyzed: number;
  geographicFairnessScore: number;
  areaComparisons: AreaServiceComparison[];
  inequalityAlerts: FairnessInequalityAlert[];
  insufficientSampleAreas: Array<{ taluka: string; sampleSize: number }>;
  methodology: string;
  disclaimer: string;
  generatedAt: string;
}

const URBAN_TALUKAS = new Set(["nanded"]);

export async function analyzePolicyFairness(
  session: SessionContext,
  minSampleSize = 5,
  dbOverride?: DbClient
): Promise<PolicyFairnessReport> {
  if (!session.isAuthenticated || session.role !== "ADMIN") {
    throw new Error("Forbidden: ADMIN role required for Fairness Intelligence.");
  }

  const safeMinSample = Math.max(3, Math.min(50, Math.round(minSampleSize)));
  const db = dbOverride ?? (await getDb());

  const rows = await db
    .prepare(
      `SELECT category_id, priority, department_id, broad_location_taluka, status,
              sla_days, submission_date, resolution_date, created_at, updated_at
       FROM grievances
       ORDER BY submission_date DESC
       LIMIT 1000`
    )
    .all<{
      category_id: string;
      priority: string;
      department_id: string;
      broad_location_taluka: string;
      status: string;
      sla_days: number;
      submission_date: string;
      resolution_date: string | null;
      created_at: string;
      updated_at: string;
    }>();

  const deptWorkload = new Map<string, number>();
  for (const r of rows) {
    deptWorkload.set(r.department_id, (deptWorkload.get(r.department_id) ?? 0) + 1);
  }

  const areaBuckets = new Map<
    string,
    {
      taluka: string;
      areaType: "URBAN" | "RURAL";
      total: number;
      resolved: number;
      sumResDays: number;
      breaches: number;
      sumWorkload: number;
    }
  >();

  // Comparable strata: category_id + priority
  const strataMap = new Map<
    string,
    Array<{
      taluka: string;
      areaType: "URBAN" | "RURAL";
      resDays: number | null;
      breached: boolean;
    }>
  >();

  for (const r of rows) {
    const taluka = (r.broad_location_taluka || "Unspecified").trim();
    const areaType: "URBAN" | "RURAL" = URBAN_TALUKAS.has(taluka.toLowerCase())
      ? "URBAN"
      : "RURAL";
    const startMs = Date.parse(r.submission_date || r.created_at);
    const endMs = r.resolution_date
      ? Date.parse(r.resolution_date)
      : r.status === "RESOLVED" || r.status === "CLOSED"
        ? Date.parse(r.updated_at)
        : NaN;
    const resDays =
      !Number.isNaN(startMs) && !Number.isNaN(endMs)
        ? Math.max(0.5, (endMs - startMs) / (1000 * 60 * 60 * 24))
        : null;
    const elapsedDays = !Number.isNaN(startMs)
      ? Math.max(0, (Date.now() - startMs) / (1000 * 60 * 60 * 24))
      : 0;
    const breached =
      resDays !== null
        ? resDays > Number(r.sla_days || 5)
        : r.status !== "RESOLVED" && r.status !== "CLOSED" && elapsedDays > Number(r.sla_days || 5);

    const bucket = areaBuckets.get(taluka) ?? {
      taluka,
      areaType,
      total: 0,
      resolved: 0,
      sumResDays: 0,
      breaches: 0,
      sumWorkload: 0,
    };
    bucket.total += 1;
    if (resDays !== null) {
      bucket.resolved += 1;
      bucket.sumResDays += resDays;
    }
    if (breached) bucket.breaches += 1;
    bucket.sumWorkload += deptWorkload.get(r.department_id) ?? 1;
    areaBuckets.set(taluka, bucket);

    const stratumKey = `${r.category_id}::${r.priority}`;
    const list = strataMap.get(stratumKey) ?? [];
    list.push({ taluka, areaType, resDays, breached });
    strataMap.set(stratumKey, list);
  }

  const areaComparisons: AreaServiceComparison[] = [];
  const insufficientSampleAreas: Array<{ taluka: string; sampleSize: number }> = [];

  for (const b of areaBuckets.values()) {
    if (b.total < safeMinSample) {
      insufficientSampleAreas.push({ taluka: b.taluka, sampleSize: b.total });
      continue;
    }
    areaComparisons.push({
      taluka: b.taluka,
      areaType: b.areaType,
      sampleSize: b.total,
      resolvedCount: b.resolved,
      avgResolutionDays:
        b.resolved > 0 ? Number((b.sumResDays / b.resolved).toFixed(2)) : 0,
      slaBreachRatePct: Number(((b.breaches / b.total) * 100).toFixed(1)),
      avgDepartmentWorkload: Number((b.sumWorkload / b.total).toFixed(1)),
    });
  }
  areaComparisons.sort((a, b) => b.sampleSize - a.sampleSize);

  const inequalityAlerts: FairnessInequalityAlert[] = [];
  for (const [stratumKey, items] of strataMap.entries()) {
    const [categoryId, priority] = stratumKey.split("::");
    const urban = items.filter((i) => i.areaType === "URBAN");
    const rural = items.filter((i) => i.areaType === "RURAL");
    if (urban.length < safeMinSample || rural.length < safeMinSample) continue;

    const urbanResolved = urban.filter((i) => i.resDays !== null);
    const ruralResolved = rural.filter((i) => i.resDays !== null);
    const urbanAvg =
      urbanResolved.length > 0
        ? urbanResolved.reduce((s, i) => s + i.resDays!, 0) / urbanResolved.length
        : 0;
    const ruralAvg =
      ruralResolved.length > 0
        ? ruralResolved.reduce((s, i) => s + i.resDays!, 0) / ruralResolved.length
        : 0;
    const urbanBreach = (urban.filter((i) => i.breached).length / urban.length) * 100;
    const ruralBreach = (rural.filter((i) => i.breached).length / rural.length) * 100;

    if (
      (urbanAvg > 0 && ruralAvg > urbanAvg * 1.4 && ruralAvg - urbanAvg >= 1) ||
      ruralBreach - urbanBreach >= 15
    ) {
      inequalityAlerts.push({
        alertId: `FAIR-${categoryId}-${priority}`,
        severity: ruralBreach - urbanBreach >= 25 ? "high" : "warning",
        categoryId,
        priority,
        urbanTaluka: "Nanded (Urban)",
        ruralTaluka: rural[0].taluka,
        urbanSampleSize: urban.length,
        ruralSampleSize: rural.length,
        urbanAvgResolutionDays: Number(urbanAvg.toFixed(2)),
        ruralAvgResolutionDays: Number(ruralAvg.toFixed(2)),
        urbanBreachRatePct: Number(urbanBreach.toFixed(1)),
        ruralBreachRatePct: Number(ruralBreach.toFixed(1)),
        message: `Potential geographic service inequality detected for ${categoryId} (${priority}). Remote/rural complaints show longer resolution times or higher SLA breaches than comparable urban complaints.`,
        evidence: `Urban n=${urban.length} (avg ${urbanAvg.toFixed(1)}d, breach ${urbanBreach.toFixed(1)}%) vs Rural n=${rural.length} (avg ${ruralAvg.toFixed(1)}d, breach ${ruralBreach.toFixed(1)}%).`,
        recommendedImprovement: `Review local_rules.csv staffing and escalation_hours for ${categoryId} in rural talukas; admin review and approval required before any policy change.`,
      });
    }
  }

  const maxBreachSpread =
    areaComparisons.length >= 2
      ? Math.max(...areaComparisons.map((a) => a.slaBreachRatePct)) -
        Math.min(...areaComparisons.map((a) => a.slaBreachRatePct))
      : 0;
  const geographicFairnessScore = Math.max(
    0,
    Math.min(100, Math.round(100 - inequalityAlerts.length * 12 - maxBreachSpread * 0.4))
  );

  return {
    minSampleSize: safeMinSample,
    totalComplaintsAnalyzed: rows.length,
    geographicFairnessScore,
    areaComparisons,
    inequalityAlerts,
    insufficientSampleAreas,
    methodology: `Stratified comparison within identical (category_id, priority) groups between urban (Nanded) and rural talukas, enforcing minimum sample size n >= ${safeMinSample} per comparison group.`,
    disclaimer:
      "Fairness alerts highlight statistical service disparities for human review only. Policies are never automatically modified.",
    generatedAt: new Date().toISOString(),
  };
}
