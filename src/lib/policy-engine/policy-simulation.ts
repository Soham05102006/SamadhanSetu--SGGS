import { getDb, type DbClient } from "@/lib/db";
import { inferCategoryFromText } from "@/lib/triage";
import { createPolicyRuleResolver, resolveEffectivePolicyRule } from "./policy-evaluation";
import type { ActivePolicySnapshot } from "./policy-types";
import { getActivePolicySnapshot, loadPolicySnapshotByVersion } from "./policy-version-service";

export interface SimulatedComplaintInput {
  grievanceId?: string;
  description: string;
  taluka?: string;
  categoryId?: string;
}

export interface PolicySimulationOutcome {
  versionId: string;
  categoryId: string;
  categoryLabel: string;
  departmentId: string;
  departmentName: string;
  priority: string;
  slaDays: number;
  requiredEvidence: string;
  requiredFields: string[];
  humanReviewRequired: boolean;
  escalationPath: string;
  matchedLocalRule: boolean;
  explanations: string[];
}

export interface SingleSimulationComparison {
  input: SimulatedComplaintInput;
  baseline: PolicySimulationOutcome | null;
  candidate: PolicySimulationOutcome | null;
  differences: {
    routingChanged: boolean;
    slaChanged: boolean;
    priorityChanged: boolean;
    newlyRequiresHumanReview: boolean;
    becameHigherRisk: boolean;
  };
}

export interface BatchSimulationResult {
  candidateVersionId: string;
  baselineVersionId: string | null;
  totalEvaluated: number;
  routingChanges: number;
  slaChanges: number;
  priorityChanges: number;
  newlyRequiringHumanReview: number;
  becameHigherRisk: number;
  samples: SingleSimulationComparison[];
}

const PRIORITY_ORDER: Record<string, number> = {
  LOW: 1,
  MEDIUM: 2,
  HIGH: 3,
  CRITICAL: 4,
};

function evaluateUnderSnapshot(
  snapshot: ActivePolicySnapshot,
  input: SimulatedComplaintInput
): PolicySimulationOutcome | null {
  let categoryId = input.categoryId?.trim() || "";
  const explanations: string[] = [];

  if (!categoryId) {
    const inferred = inferCategoryFromText(input.description);
    categoryId = inferred.categoryId;
    explanations.push(
      `Matched category ${categoryId} from description (confidence ${(inferred.confidence * 100).toFixed(0)}%).`
    );
  } else {
    explanations.push(`Evaluated explicit category ${categoryId}.`);
  }

  const resolved = resolveEffectivePolicyRule(snapshot, categoryId, input.taluka);
  if (!resolved) {
    explanations.push(`Category ${categoryId} is not present in policy ${snapshot.version.version_id}.`);
    return null;
  }

  if (resolved.matchedLocalRule) {
    explanations.push(
      `Applied taluka local rule for "${input.taluka}": routed to ${resolved.departmentId} (${resolved.departmentName}) with ${resolved.slaDays} working-day SLA.`
    );
  } else {
    explanations.push(
      `Applied category default routing: ${resolved.departmentId} (${resolved.departmentName}) with ${resolved.slaDays} working-day SLA.`
    );
  }

  if (resolved.requireReview) {
    explanations.push("Human officer review is mandatory (sensitive/protected or local-rule enforced).");
  } else {
    explanations.push("Standard automated workflow eligible (no mandatory human-review hold).");
  }

  const escParts = resolved.escalationHours.split("|");
  const escalationPath = `Warning at ${Math.max(1, Math.floor(resolved.slaDays / 2))}d -> L1 Supervisor (${escParts[0] || "24"}h) -> L2 Senior (${escParts[1] || "12"}h)`;
  explanations.push(`Escalation path: ${escalationPath}.`);

  return {
    versionId: snapshot.version.version_id,
    categoryId: resolved.category.category_id,
    categoryLabel: `${resolved.category.category} — ${resolved.category.subcategory}`,
    departmentId: resolved.departmentId,
    departmentName: resolved.departmentName,
    priority: resolved.category.default_priority,
    slaDays: resolved.slaDays,
    requiredEvidence: resolved.evidenceMode,
    requiredFields: resolved.requiredFields,
    humanReviewRequired: resolved.requireReview,
    escalationPath,
    matchedLocalRule: resolved.matchedLocalRule,
    explanations,
  };
}

/**
 * Simulates a single complaint under two policy versions without modifying any database records.
 */
export async function simulateSingleComplaint(
  input: SimulatedComplaintInput,
  candidateVersionId: string,
  baselineVersionId?: string | null,
  dbOverride?: DbClient
): Promise<SingleSimulationComparison> {
  const db = dbOverride ?? (await getDb());
  const [candidateSnap, baselineSnap] = await Promise.all([
    loadPolicySnapshotByVersion(candidateVersionId, db),
    baselineVersionId ? loadPolicySnapshotByVersion(baselineVersionId, db) : getActivePolicySnapshot(db),
  ]);
  if (!candidateSnap) {
    throw new Error(`Candidate policy "${candidateVersionId}" not found.`);
  }

  const candidate = evaluateUnderSnapshot(candidateSnap, input);
  const baseline = baselineSnap ? evaluateUnderSnapshot(baselineSnap, input) : null;

  const routingChanged = Boolean(
    baseline && candidate && baseline.departmentId !== candidate.departmentId
  );
  const slaChanged = Boolean(baseline && candidate && baseline.slaDays !== candidate.slaDays);
  const priorityChanged = Boolean(
    baseline && candidate && baseline.priority !== candidate.priority
  );
  const newlyRequiresHumanReview = Boolean(
    baseline && candidate && !baseline.humanReviewRequired && candidate.humanReviewRequired
  );
  const becameHigherRisk = Boolean(
    baseline &&
      candidate &&
      ((PRIORITY_ORDER[candidate.priority] ?? 2) > (PRIORITY_ORDER[baseline.priority] ?? 2) ||
        (baseline.humanReviewRequired && !candidate.humanReviewRequired))
  );

  return {
    input,
    baseline,
    candidate,
    differences: {
      routingChanged,
      slaChanged,
      priorityChanged,
      newlyRequiresHumanReview,
      becameHigherRisk,
    },
  };
}

/**
 * Runs a read-only batch simulation against historical grievances (or synthetic samples).
 * Never mutates real complaint records.
 */
export async function simulateBatchComplaints(
  candidateVersionId: string,
  baselineVersionId?: string | null,
  customSamples?: SimulatedComplaintInput[],
  dbOverride?: DbClient
): Promise<BatchSimulationResult> {
  const db = dbOverride ?? (await getDb());
  const [candidateSnap, baselineSnap] = await Promise.all([
    loadPolicySnapshotByVersion(candidateVersionId, db),
    baselineVersionId ? loadPolicySnapshotByVersion(baselineVersionId, db) : getActivePolicySnapshot(db),
  ]);
  if (!candidateSnap) {
    throw new Error(`Candidate policy "${candidateVersionId}" not found.`);
  }

  let inputs: SimulatedComplaintInput[] = customSamples ?? [];
  if (inputs.length === 0) {
    const rows = await db
      .prepare(
        `SELECT grievance_id, complaint_text, broad_location_taluka, category_id
         FROM grievances
         ORDER BY submission_date DESC
         LIMIT 50`
      )
      .all<Record<string, unknown>>();
    inputs = rows.map((r) => ({
      grievanceId: String(r.grievance_id),
      description: String(r.complaint_text ?? ""),
      taluka: r.broad_location_taluka ? String(r.broad_location_taluka) : undefined,
      categoryId: r.category_id ? String(r.category_id) : undefined,
    }));
  }

  if (inputs.length === 0) {
    inputs = [
      { description: "Potholes on main road near Vazirabad", taluka: "Nanded", categoryId: "C001" },
      { description: "Exposed live electrical wire near school", taluka: "Bhokar", categoryId: "C010" },
      { description: "Water pipeline leakage since 3 days", taluka: "Kinwat", categoryId: "C003" },
      { description: "Women safety harassment near bus stop", taluka: "Nanded", categoryId: "C017" },
    ];
  }

  let routingChanges = 0;
  let slaChanges = 0;
  let priorityChanges = 0;
  let newlyRequiringHumanReview = 0;
  let becameHigherRisk = 0;
  const samples: SingleSimulationComparison[] = [];

  const resolveCand = createPolicyRuleResolver(candidateSnap);
  const resolveBase = baselineSnap ? createPolicyRuleResolver(baselineSnap) : null;

  for (const item of inputs) {
    const catId = item.categoryId?.trim() || inferCategoryFromText(item.description).categoryId;
    const candRes = resolveCand(catId, item.taluka);
    const baseRes = resolveBase ? resolveBase(catId, item.taluka) : null;
    const candidate = candRes ? {
      versionId: candRes.versionId,
      categoryId: candRes.category.category_id,
      categoryLabel: `${candRes.category.category} — ${candRes.category.subcategory}`,
      departmentId: candRes.departmentId,
      departmentName: candRes.departmentName,
      priority: candRes.category.default_priority,
      slaDays: candRes.slaDays,
      requiredEvidence: candRes.evidenceMode,
      requiredFields: candRes.requiredFields,
      humanReviewRequired: candRes.requireReview,
      escalationPath: `Warning -> L1/L2 (${candRes.escalationHours})`,
      matchedLocalRule: candRes.matchedLocalRule,
      explanations: [],
    } : null;
    const baseline = baseRes ? {
      versionId: baseRes.versionId,
      categoryId: baseRes.category.category_id,
      categoryLabel: `${baseRes.category.category} — ${baseRes.category.subcategory}`,
      departmentId: baseRes.departmentId,
      departmentName: baseRes.departmentName,
      priority: baseRes.category.default_priority,
      slaDays: baseRes.slaDays,
      requiredEvidence: baseRes.evidenceMode,
      requiredFields: baseRes.requiredFields,
      humanReviewRequired: baseRes.requireReview,
      escalationPath: `Warning -> L1/L2 (${baseRes.escalationHours})`,
      matchedLocalRule: baseRes.matchedLocalRule,
      explanations: [],
    } : null;
    const routingChanged = Boolean(
      baseline && candidate && baseline.departmentId !== candidate.departmentId
    );
    const slaChanged = Boolean(baseline && candidate && baseline.slaDays !== candidate.slaDays);
    const priorityChanged = Boolean(
      baseline && candidate && baseline.priority !== candidate.priority
    );
    const newlyReview = Boolean(
      baseline && candidate && !baseline.humanReviewRequired && candidate.humanReviewRequired
    );
    const higherRisk = Boolean(
      baseline &&
        candidate &&
        ((PRIORITY_ORDER[candidate.priority] ?? 2) > (PRIORITY_ORDER[baseline.priority] ?? 2) ||
          (baseline.humanReviewRequired && !candidate.humanReviewRequired))
    );

    if (routingChanged) routingChanges += 1;
    if (slaChanged) slaChanges += 1;
    if (priorityChanged) priorityChanges += 1;
    if (newlyReview) newlyRequiringHumanReview += 1;
    if (higherRisk) becameHigherRisk += 1;

    if (samples.length < 20) {
      samples.push({
        input: item,
        baseline,
        candidate,
        differences: {
          routingChanged,
          slaChanged,
          priorityChanged,
          newlyRequiresHumanReview: newlyReview,
          becameHigherRisk: higherRisk,
        },
      });
    }
  }

  return {
    candidateVersionId,
    baselineVersionId: baselineSnap?.version.version_id ?? null,
    totalEvaluated: inputs.length,
    routingChanges,
    slaChanges,
    priorityChanges,
    newlyRequiringHumanReview,
    becameHigherRisk,
    samples,
  };
}
