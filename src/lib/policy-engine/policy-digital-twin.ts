import crypto from "node:crypto";
import { getDb, type DbClient } from "@/lib/db";
import type { SessionContext } from "@/lib/types";
import { createPolicyRuleResolver } from "./policy-evaluation";
import { getActivePolicySnapshot, loadPolicySnapshotByVersion } from "./policy-version-service";

export interface DigitalTwinConfig {
  candidateVersionId: string;
  baselineVersionId?: string | null;
  horizonDays: 7 | 30 | 90;
  slaOverrides?: Record<string, number>;
  volumeMultiplier?: number;
  capacityMultiplier?: number;
}

export interface DigitalTwinScenarioResult {
  candidateVersionId: string;
  baselineVersionId: string | null;
  horizonDays: 7 | 30 | 90;
  historicalSampleSize: number;
  projectedComplaintsInHorizon: number;
  baselineSlaCompliancePct: number;
  projectedSlaCompliancePct: number;
  avgResolutionBeforeDays: number;
  avgResolutionAfterDays: number;
  departmentWorkloads: Array<{
    departmentId: string;
    departmentName: string;
    baselineProjectedCount: number;
    candidateProjectedCount: number;
    utilizationPct: number;
  }>;
  assumptions: string[];
  limitations: string[];
  confidenceLevel: "LOW" | "MEDIUM" | "HIGH";
  readOnlyIsolated: true;
  generatedAt: string;
}

export interface SavedDigitalTwinScenario {
  scenario_id: string;
  scenario_name: string;
  policy_version_id: string;
  baseline_version_id: string | null;
  horizon_days: number;
  config: DigitalTwinConfig;
  result: DigitalTwinScenarioResult;
  created_by: string;
  created_by_name: string;
  created_at: string;
}

function assertAdmin(session: SessionContext) {
  if (!session.isAuthenticated || session.role !== "ADMIN") {
    throw new Error("Forbidden: ADMIN role required for Policy Digital Twin.");
  }
}

export async function runPolicyDigitalTwin(
  config: DigitalTwinConfig,
  session: SessionContext,
  dbOverride?: DbClient
): Promise<DigitalTwinScenarioResult> {
  assertAdmin(session);
  const horizonDays: 7 | 30 | 90 =
    config.horizonDays === 7 || config.horizonDays === 90 ? config.horizonDays : 30;
  const volumeMult = Math.max(0.25, Math.min(5, Number(config.volumeMultiplier ?? 1)));
  const capacityMult = Math.max(0.25, Math.min(5, Number(config.capacityMultiplier ?? 1)));

  const db = dbOverride ?? (await getDb());
  const [candidateSnap, baselineSnap] = await Promise.all([
    loadPolicySnapshotByVersion(config.candidateVersionId, db),
    config.baselineVersionId
      ? loadPolicySnapshotByVersion(config.baselineVersionId, db)
      : getActivePolicySnapshot(db),
  ]);
  if (!candidateSnap) {
    throw new Error(`Candidate policy "${config.candidateVersionId}" not found.`);
  }

  // Strictly read-only SELECT from grievances (never writes to grievances, staff_tasks, notifications, or policy_decision_records)
  const rows = await db
    .prepare(
      `SELECT category_id, department_id, broad_location_taluka, sla_days, status,
              submission_date, resolution_date, created_at, updated_at
       FROM grievances
       ORDER BY submission_date DESC
       LIMIT 500`
    )
    .all<{
      category_id: string;
      department_id: string;
      broad_location_taluka: string;
      sla_days: number;
      status: string;
      submission_date: string;
      resolution_date: string | null;
      created_at: string;
      updated_at: string;
    }>();

  const sampleCount = rows.length;
  const horizonScale = (horizonDays / 30) * volumeMult;
  const projectedTotal = Math.round(sampleCount * horizonScale);

  const deptNameMap = new Map<string, string>();
  for (const d of candidateSnap.departments) deptNameMap.set(d.department_id, d.department_name);

  const baseDept = new Map<string, number>();
  const candDept = new Map<string, number>();
  let baseCompliant = 0;
  let candCompliant = 0;
  let sumBaseSla = 0;
  let sumCandSla = 0;

  const resolveBase = baselineSnap ? createPolicyRuleResolver(baselineSnap) : null;
  const resolveCand = createPolicyRuleResolver(candidateSnap);

  for (const r of rows) {
    const baseRule = resolveBase ? resolveBase(r.category_id, r.broad_location_taluka) : null;
    const candRule = resolveCand(r.category_id, r.broad_location_taluka);

    const bDept = baseRule?.departmentId ?? r.department_id;
    const cDept = candRule?.departmentId ?? bDept;
    const bSla = baseRule?.slaDays ?? Number(r.sla_days || 5);
    const overrideSla = config.slaOverrides?.[r.category_id];
    const cSla =
      overrideSla !== undefined && Number.isFinite(Number(overrideSla))
        ? Math.max(1, Math.round(Number(overrideSla)))
        : (candRule?.slaDays ?? bSla);

    baseDept.set(bDept, (baseDept.get(bDept) ?? 0) + 1);
    candDept.set(cDept, (candDept.get(cDept) ?? 0) + 1);
    sumBaseSla += bSla;
    sumCandSla += cSla;

    const startMs = Date.parse(r.submission_date || r.created_at);
    const endMs = r.resolution_date
      ? Date.parse(r.resolution_date)
      : r.status === "RESOLVED" || r.status === "CLOSED"
        ? Date.parse(r.updated_at)
        : NaN;
    const observedDays =
      !Number.isNaN(startMs) && !Number.isNaN(endMs)
        ? Math.max(0.5, (endMs - startMs) / (1000 * 60 * 60 * 24))
        : bSla * 0.85;
    const adjustedObserved = observedDays / capacityMult;

    if (observedDays <= bSla) baseCompliant += 1;
    if (adjustedObserved <= cSla) candCompliant += 1;
  }

  const allDepts = Array.from(new Set([...baseDept.keys(), ...candDept.keys()])).sort();
  const departmentWorkloads = allDepts.map((deptId) => {
    const bCount = Math.round((baseDept.get(deptId) ?? 0) * (horizonDays / 30));
    const cCount = Math.round((candDept.get(deptId) ?? 0) * horizonScale);
    const nominalCap = Math.max(10, Math.round(30 * (horizonDays / 30) * capacityMult));
    return {
      departmentId: deptId,
      departmentName: deptNameMap.get(deptId) ?? deptId,
      baselineProjectedCount: bCount,
      candidateProjectedCount: cCount,
      utilizationPct: Math.min(200, Math.round((cCount / nominalCap) * 100)),
    };
  });

  const confidenceLevel: DigitalTwinScenarioResult["confidenceLevel"] =
    sampleCount >= 100 ? "HIGH" : sampleCount >= 15 ? "MEDIUM" : "LOW";

  return {
    candidateVersionId: config.candidateVersionId,
    baselineVersionId: baselineSnap?.version.version_id ?? null,
    horizonDays,
    historicalSampleSize: sampleCount,
    projectedComplaintsInHorizon: projectedTotal,
    baselineSlaCompliancePct:
      sampleCount > 0 ? Number(((baseCompliant / sampleCount) * 100).toFixed(1)) : 0,
    projectedSlaCompliancePct:
      sampleCount > 0 ? Number(((candCompliant / sampleCount) * 100).toFixed(1)) : 0,
    avgResolutionBeforeDays:
      sampleCount > 0 ? Number((sumBaseSla / sampleCount).toFixed(2)) : 0,
    avgResolutionAfterDays:
      sampleCount > 0 ? Number((sumCandSla / sampleCount / capacityMult).toFixed(2)) : 0,
    departmentWorkloads,
    assumptions: [
      `Simulation horizon: ${horizonDays} day(s) scaled from ${sampleCount} historical grievance(s).`,
      `Complaint volume multiplier: ${volumeMult}x; officer capacity multiplier: ${capacityMult}x.`,
      "Strictly read-only: zero writes to grievances, staff_tasks, notifications, or policy_decision_records.",
    ],
    limitations: [
      sampleCount < 15
        ? `Low historical sample size (${sampleCount}); projections carry high uncertainty.`
        : "Seasonal spikes or external events are not modeled beyond the volume multiplier.",
    ],
    confidenceLevel,
    readOnlyIsolated: true,
    generatedAt: new Date().toISOString(),
  };
}

export async function saveDigitalTwinScenario(
  scenarioName: string,
  config: DigitalTwinConfig,
  session: SessionContext,
  dbOverride?: DbClient
): Promise<SavedDigitalTwinScenario> {
  assertAdmin(session);
  const name = scenarioName.trim();
  if (!name) throw new Error("scenarioName is required.");

  const result = await runPolicyDigitalTwin(config, session, dbOverride);
  const db = dbOverride ?? (await getDb());
  const scenarioId = `DTW-${crypto.randomUUID().slice(0, 10).toUpperCase()}`;
  const nowIso = new Date().toISOString();
  const actorId = session.userId ?? session.actorName;

  await db.run(
    `INSERT INTO policy_digital_twin_scenarios (
      scenario_id, scenario_name, policy_version_id, baseline_version_id,
      horizon_days, config_json, result_json, created_by, created_by_name, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    scenarioId,
    name,
    config.candidateVersionId,
    result.baselineVersionId,
    result.horizonDays,
    JSON.stringify(config),
    JSON.stringify(result),
    actorId,
    session.actorName,
    nowIso
  );

  return {
    scenario_id: scenarioId,
    scenario_name: name,
    policy_version_id: config.candidateVersionId,
    baseline_version_id: result.baselineVersionId,
    horizon_days: result.horizonDays,
    config,
    result,
    created_by: actorId,
    created_by_name: session.actorName,
    created_at: nowIso,
  };
}

export async function listDigitalTwinScenarios(
  session: SessionContext,
  limit = 20,
  dbOverride?: DbClient
): Promise<SavedDigitalTwinScenario[]> {
  assertAdmin(session);
  const db = dbOverride ?? (await getDb());
  const rows = await db
    .prepare(
      `SELECT * FROM policy_digital_twin_scenarios ORDER BY created_at DESC LIMIT ?`
    )
    .all<Record<string, unknown>>(Math.min(50, Math.max(1, limit)));

  return rows.map((r) => ({
    scenario_id: String(r.scenario_id),
    scenario_name: String(r.scenario_name),
    policy_version_id: String(r.policy_version_id),
    baseline_version_id: r.baseline_version_id ? String(r.baseline_version_id) : null,
    horizon_days: Number(r.horizon_days),
    config: JSON.parse(String(r.config_json || "{}")),
    result: JSON.parse(String(r.result_json || "{}")),
    created_by: String(r.created_by),
    created_by_name: String(r.created_by_name),
    created_at: String(r.created_at),
  }));
}
