import { getDb, type DbClient } from "@/lib/db";
import type { SessionContext } from "@/lib/types";
import { computeDetailedPolicyDiff } from "./policy-diff";
import { createPolicyRuleResolver } from "./policy-evaluation";
import { getActivePolicySnapshot, loadPolicySnapshotByVersion } from "./policy-version-service";

export interface DepartmentImpactProjection {
  departmentId: string;
  departmentName: string;
  baselineComplaints: number;
  projectedComplaints: number;
  workloadDeltaPct: number;
  estimatedOfficerCapacityDelta: number;
  slaBreachRiskPct: number;
}

export interface PolicyImpactPrediction {
  candidateVersionId: string;
  baselineVersionId: string | null;
  sampleSize: number;
  sufficientData: boolean;
  confidenceLevel: "LOW" | "MEDIUM" | "HIGH";
  confidenceScore: number;
  impactScore: number;
  methodology: string;
  limitations: string[];
  affectedComplaintsEstimate: number;
  affectedPercentage: number;
  slaBreachProbabilityBefore: number;
  slaBreachProbabilityAfter: number;
  expectedResolutionTimeChangeDays: number;
  citizenServiceImprovementEstimate: string;
  departmentImpacts: DepartmentImpactProjection[];
  riskWarnings: string[];
  generatedAt: string;
}

const MIN_SAMPLE_FOR_PREDICTION = 10;

function computeObservedDays(row: {
  submission_date: string;
  resolution_date: string | null;
  created_at: string;
  updated_at: string;
  status: string;
}): number | null {
  const startMs = Date.parse(row.submission_date || row.created_at);
  if (Number.isNaN(startMs)) return null;
  if (row.resolution_date) {
    const endMs = Date.parse(row.resolution_date);
    if (!Number.isNaN(endMs)) return Math.max(0.5, (endMs - startMs) / (1000 * 60 * 60 * 24));
  }
  if (row.status === "RESOLVED" || row.status === "CLOSED") {
    const endMs = Date.parse(row.updated_at);
    if (!Number.isNaN(endMs)) return Math.max(0.5, (endMs - startMs) / (1000 * 60 * 60 * 24));
  }
  return null;
}

export async function predictPolicyImpact(
  candidateVersionId: string,
  session: SessionContext,
  baselineVersionId?: string | null,
  dbOverride?: DbClient
): Promise<PolicyImpactPrediction> {
  if (!session.isAuthenticated || session.role !== "ADMIN") {
    throw new Error("Forbidden: ADMIN role required for AI Policy Impact Predictor.");
  }

  const db = dbOverride ?? (await getDb());
  const [candidateSnap, baselineSnap] = await Promise.all([
    loadPolicySnapshotByVersion(candidateVersionId, db),
    baselineVersionId ? loadPolicySnapshotByVersion(baselineVersionId, db) : getActivePolicySnapshot(db),
  ]);
  if (!candidateSnap) {
    throw new Error(`Candidate policy "${candidateVersionId}" not found.`);
  }

  const rows = await db
    .prepare(
      `SELECT category_id, department_id, broad_location_taluka, status, priority, sla_days,
              submission_date, resolution_date, created_at, updated_at
       FROM grievances
       ORDER BY submission_date DESC
       LIMIT 500`
    )
    .all<{
      category_id: string;
      department_id: string;
      broad_location_taluka: string;
      status: string;
      priority: string;
      sla_days: number;
      submission_date: string;
      resolution_date: string | null;
      created_at: string;
      updated_at: string;
    }>();

  const sampleSize = rows.length;
  const sufficientData = sampleSize >= MIN_SAMPLE_FOR_PREDICTION;
  const confidenceLevel: PolicyImpactPrediction["confidenceLevel"] =
    sampleSize >= 100 ? "HIGH" : sampleSize >= MIN_SAMPLE_FOR_PREDICTION ? "MEDIUM" : "LOW";
  const confidenceScore =
    sampleSize === 0 ? 0 : Math.min(95, Math.round((sampleSize / (sampleSize + 30)) * 100));

  const diff = computeDetailedPolicyDiff(candidateSnap, baselineSnap);
  const deptNameMap = new Map<string, string>();
  for (const d of candidateSnap.departments) deptNameMap.set(d.department_id, d.department_name);
  for (const d of baselineSnap?.departments ?? []) {
    if (!deptNameMap.has(d.department_id)) deptNameMap.set(d.department_id, d.department_name);
  }

  const baseDeptCounts = new Map<string, number>();
  const projDeptCounts = new Map<string, number>();
  const projDeptBreaches = new Map<string, number>();

  let affectedCount = 0;
  let beforeBreaches = 0;
  let afterBreaches = 0;
  let totalSlaDelta = 0;
  let resolvedCount = 0;

  const resolveBase = baselineSnap ? createPolicyRuleResolver(baselineSnap) : null;
  const resolveCand = createPolicyRuleResolver(candidateSnap);

  for (const r of rows) {
    const baseRule = resolveBase ? resolveBase(r.category_id, r.broad_location_taluka) : null;
    const candRule = resolveCand(r.category_id, r.broad_location_taluka);

    const baseDept = baseRule?.departmentId ?? r.department_id;
    const projDept = candRule?.departmentId ?? baseDept;
    const baseSla = baseRule?.slaDays ?? Number(r.sla_days || 5);
    const projSla = candRule?.slaDays ?? baseSla;

    baseDeptCounts.set(baseDept, (baseDeptCounts.get(baseDept) ?? 0) + 1);
    projDeptCounts.set(projDept, (projDeptCounts.get(projDept) ?? 0) + 1);

    const observedDays = computeObservedDays(r);
    if (observedDays !== null) {
      resolvedCount += 1;
      if (observedDays > baseSla) beforeBreaches += 1;
      if (observedDays > projSla) {
        afterBreaches += 1;
        projDeptBreaches.set(projDept, (projDeptBreaches.get(projDept) ?? 0) + 1);
      }
    }

    const changed =
      baseDept !== projDept ||
      baseSla !== projSla ||
      Boolean(baseRule && candRule && baseRule.requireReview !== candRule.requireReview);
    if (changed) {
      affectedCount += 1;
      totalSlaDelta += projSla - baseSla;
    }
  }

  const allDepts = Array.from(new Set([...baseDeptCounts.keys(), ...projDeptCounts.keys()])).sort();
  const departmentImpacts: DepartmentImpactProjection[] = allDepts.map((deptId) => {
    const baseC = baseDeptCounts.get(deptId) ?? 0;
    const projC = projDeptCounts.get(deptId) ?? 0;
    const deltaPct =
      baseC > 0 ? Number((((projC - baseC) / baseC) * 100).toFixed(1)) : projC > 0 ? 100 : 0;
    const breachC = projDeptBreaches.get(deptId) ?? 0;
    const breachRiskPct = projC > 0 ? Number(((breachC / projC) * 100).toFixed(1)) : 0;
    const capacityDelta = Number(((projC - baseC) / 15).toFixed(2));
    return {
      departmentId: deptId,
      departmentName: deptNameMap.get(deptId) ?? deptId,
      baselineComplaints: baseC,
      projectedComplaints: projC,
      workloadDeltaPct: deltaPct,
      estimatedOfficerCapacityDelta: capacityDelta,
      slaBreachRiskPct: breachRiskPct,
    };
  });

  const slaBreachBefore =
    resolvedCount > 0 ? Number(((beforeBreaches / resolvedCount) * 100).toFixed(1)) : 0;
  const slaBreachAfter =
    resolvedCount > 0 ? Number(((afterBreaches / resolvedCount) * 100).toFixed(1)) : 0;
  const expectedResolutionShiftDays =
    affectedCount > 0 ? Number((totalSlaDelta / affectedCount).toFixed(2)) : 0;
  const affectedPct = sampleSize > 0 ? Number(((affectedCount / sampleSize) * 100).toFixed(1)) : 0;

  const riskWarnings: string[] = [];
  if (!sufficientData) {
    riskWarnings.push(
      `Insufficient historical data (${sampleSize} record(s); minimum ${MIN_SAMPLE_FOR_PREDICTION} recommended). Predictions carry LOW statistical confidence.`
    );
  }
  if (slaBreachAfter > slaBreachBefore + 5) {
    riskWarnings.push(
      `Tighter SLAs increase estimated historical breach probability from ${slaBreachBefore}% to ${slaBreachAfter}% unless department capacity increases.`
    );
  }
  if (diff.riskSummary.level === "CRITICAL" || diff.riskSummary.level === "HIGH") {
    riskWarnings.push(...diff.riskSummary.reasons);
  }

  const impactScore = Math.min(
    100,
    Math.round(affectedPct * 0.5 + diff.riskSummary.score * 0.5)
  );

  const citizenServiceImprovementEstimate = !sufficientData
    ? "Insufficient historical records to reliably estimate citizen service improvement."
    : expectedResolutionShiftDays < 0
      ? `Estimated ${Math.abs(expectedResolutionShiftDays)} working day(s) faster target SLA across ${affectedCount} comparable historical case(s).`
      : expectedResolutionShiftDays > 0
        ? `Target SLA extended by ${expectedResolutionShiftDays} working day(s) on average; reduces breach pressure but lengthens citizen wait targets.`
        : "Neutral target SLA duration; primary impact is routing/evidence governance.";

  return {
    candidateVersionId,
    baselineVersionId: baselineSnap?.version.version_id ?? null,
    sampleSize,
    sufficientData,
    confidenceLevel,
    confidenceScore,
    impactScore,
    methodology:
      "Deterministic counterfactual replay over historical grievances (non-PII fields only): evaluates each historical (category_id, broad_location_taluka) under baseline vs candidate rules and compares observed resolution durations against old vs new SLAs.",
    limitations: [
      `Evaluated up to 500 most recent historical grievances (actual sample: ${sampleSize}).`,
      "Historical resolution times reflect past staffing; tightening SLA targets does not automatically increase officer throughput.",
      "Categories with zero historical complaints in the database are excluded from workload projections.",
    ],
    affectedComplaintsEstimate: affectedCount,
    affectedPercentage: affectedPct,
    slaBreachProbabilityBefore: slaBreachBefore,
    slaBreachProbabilityAfter: slaBreachAfter,
    expectedResolutionTimeChangeDays: expectedResolutionShiftDays,
    citizenServiceImprovementEstimate,
    departmentImpacts,
    riskWarnings,
    generatedAt: new Date().toISOString(),
  };
}
