import crypto from "node:crypto";
import type {
  GeoClusterCandidate,
  HotspotInsightRecord,
  HotspotScoreResult,
  TemporalAnalysisResult,
} from "./hotspot-types";

interface CategoryTemplate {
  hypotheses: string[];
  actions: string[];
}

const CATEGORY_TEMPLATES: Record<string, CategoryTemplate> = {
  WATER_SUPPLY_ISSUE: {
    hypotheses: [
      "Hypothesis: Possible repeated pipeline leakage or joint failure along the local distribution line.",
      "Hypothesis: Possible insufficient supply pressure or scheduled distribution imbalance in this zone.",
    ],
    actions: [
      "Conduct pressure-testing and physical pipeline inspection in the affected locality.",
      "Review local valve operation and water distribution schedules before marking resolved.",
    ],
  },
  ROAD_INFRASTRUCTURE: {
    hypotheses: [
      "Hypothesis: Possible sub-base water seepage or poor drainage causing repeated surface damage.",
      "Hypothesis: Possible heavy-vehicle wear or incomplete patch compaction at this road stretch.",
    ],
    actions: [
      "Inspect the affected road stretch and surrounding stormwater drainage.",
      "Perform pothole mapping and verify repair compaction quality after remediation.",
    ],
  },
  SANITATION_WASTE: {
    hypotheses: [
      "Hypothesis: Possible insufficient waste collection frequency or inadequate bin capacity for local demand.",
      "Hypothesis: Possible recurring open-dumping point requiring schedule or route adjustment.",
    ],
    actions: [
      "Review garbage collection vehicle frequency and inspect recurring accumulation points.",
      "Assess public dustbin capacity and schedule targeted sanitation drives.",
    ],
  },
  ELECTRICITY_SAFETY: {
    hypotheses: [
      "Hypothesis: Possible recurring transformer overload or aging feeder/pole hardware.",
      "Hypothesis: Possible weather-exposed wiring or junction fault requiring safety audit.",
    ],
    actions: [
      "Inspect the affected transformer, poles, and exposed wiring with priority safety checks.",
      "Audit recent outage/fuse-failure logs for this feeder before closing related tickets.",
    ],
  },
  DRAINAGE_FLOODING: {
    hypotheses: [
      "Hypothesis: Possible silt/solid-waste blockage or insufficient stormwater drain capacity.",
      "Hypothesis: Possible localized low-lying slope causing recurring waterlogging during rain.",
    ],
    actions: [
      "Conduct preventive desilting and drain cleaning across connected catch-pits.",
      "Inspect blockage-prone culverts and review monsoon drainage capacity.",
    ],
  },
  HEALTHCARE_PUBLIC_HEALTH: {
    hypotheses: [
      "Hypothesis: Possible recurring environmental vector breeding or facility sanitation gap.",
      "Hypothesis: Possible localized supply or service-availability bottleneck at the public facility.",
    ],
    actions: [
      "Coordinate environmental sanitation and vector-control inspection near the reported area.",
      "Review aggregate facility maintenance and supply readiness with health authorities.",
    ],
  },
  EDUCATION_INFRASTRUCTURE: {
    hypotheses: [
      "Hypothesis: Possible recurring school facility maintenance gap (water, sanitation, or classroom upkeep).",
    ],
    actions: [
      "Schedule an infrastructure and sanitation inspection at the affected educational facility.",
    ],
  },
  PDS_RATION: {
    hypotheses: [
      "Hypothesis: Possible recurring supply-stock timing or biometric terminal connectivity issue at the distribution point.",
    ],
    actions: [
      "Verify distribution schedule compliance, stock logs, and e-POS connectivity at the centre.",
    ],
  },
  AGRICULTURE_RURAL: {
    hypotheses: [
      "Hypothesis: Possible recurring canal/irrigation maintenance or rural connectivity wear.",
    ],
    actions: [
      "Inspect the reported rural infrastructure or irrigation segment with field engineering staff.",
    ],
  },
};

export function buildEvidenceExplanation(params: {
  cluster: GeoClusterCandidate;
  primaryCategory: string;
  effectiveCount: number;
  distinctCitizenCount: number;
  duplicateSuppressedCount: number;
  isBulkFlagged: boolean;
  temporal: TemporalAnalysisResult;
  score: HotspotScoreResult;
  relatedCategories: string[];
}): string {
  const {
    cluster,
    primaryCategory,
    effectiveCount,
    distinctCitizenCount,
    duplicateSuppressedCount,
    isBulkFlagged,
    temporal,
    score,
    relatedCategories,
  } = params;

  const parts: string[] = [];
  parts.push(
    `Potential recurring ${primaryCategory} hotspot detected in ${cluster.location_name}${cluster.taluka && cluster.taluka !== cluster.location_name ? ` (${cluster.taluka})` : ""}.`
  );
  parts.push(
    `${effectiveCount} effective complaint(s) were recorded from ${distinctCitizenCount} distinct citizen identifier(s) over ${temporal.duration_days} day(s) (${temporal.count_30d} in the last 30 days).`
  );

  if (duplicateSuppressedCount > 0) {
    parts.push(`${duplicateSuppressedCount} rapid duplicate submission(s) were suppressed from score inflation.`);
  }
  if (temporal.recurrence_after_resolution_count > 0) {
    parts.push(
      `${temporal.recurrence_after_resolution_count} complaint(s) indicate recurrence after a prior resolution.`
    );
  }
  if (temporal.prev_30d > 0 && temporal.count_30d > temporal.prev_30d) {
    parts.push(
      `30-day volume (${temporal.count_30d}) is higher than the preceding 30-day period (${temporal.prev_30d}).`
    );
  }
  if (temporal.is_seasonal && temporal.seasonal_evidence) {
    parts.push(`Seasonal evidence: ${temporal.seasonal_evidence}`);
  }
  if (relatedCategories.length > 0) {
    parts.push(
      `Other civic categories also appear in the same locality (${relatedCategories.join(", ")}), shown as potentially related context.`
    );
  }
  if (cluster.location_precision === "TALUKA_FALLBACK" || cluster.location_precision === "INSUFFICIENT") {
    parts.push(`Location precision is limited (${cluster.location_precision}); confidence is ${Math.round(score.confidence_score * 100)}%.`);
  }
  if (isBulkFlagged) {
    parts.push("Unusual burst submission pattern detected; severity weight has been dampened pending human verification.");
  }

  return parts.join(" ");
}

export function generateHotspotInsights(params: {
  hotspotId: string;
  cluster: GeoClusterCandidate;
  primaryCategory: string;
  issueGroup: string;
  departmentId: string | null;
  effectiveCount: number;
  distinctCitizenCount: number;
  temporal: TemporalAnalysisResult;
  score: HotspotScoreResult;
  explanationText: string;
}): { insights: HotspotInsightRecord[]; primarySuggestedAction: string } {
  const {
    hotspotId,
    cluster,
    primaryCategory,
    issueGroup,
    departmentId,
    effectiveCount,
    distinctCitizenCount,
    temporal,
    score,
    explanationText,
  } = params;

  const tpl = CATEGORY_TEMPLATES[issueGroup] ?? {
    hypotheses: [
      `Hypothesis: Possible recurring service or infrastructure bottleneck in ${primaryCategory} within ${cluster.location_name} (requires human verification).`,
    ],
    actions: [
      `Conduct a targeted field verification in ${cluster.location_name} for ${primaryCategory} complaints and review prior resolution evidence.`,
    ],
  };

  const evidenceRef = `${effectiveCount} effective complaints, ${distinctCitizenCount} distinct citizens, ${temporal.recurrence_after_resolution_count} post-resolution recurrences`;
  const insights: HotspotInsightRecord[] = [
    {
      id: `HSI-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
      hotspot_id: hotspotId,
      insight_type: "EVIDENCE_SUMMARY",
      explanation: explanationText,
      suggested_action: tpl.actions[0],
      evidence_reference: evidenceRef,
      suggested_department_id: departmentId,
      suggested_priority: score.severity_level,
      human_verification_required: true,
      is_hypothesis: false,
      confidence: score.confidence_score,
    },
  ];

  for (const hyp of tpl.hypotheses) {
    insights.push({
      id: `HSI-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
      hotspot_id: hotspotId,
      insight_type: "ROOT_CAUSE_HYPOTHESIS",
      explanation: hyp,
      suggested_action: tpl.actions[0],
      evidence_reference: evidenceRef,
      suggested_department_id: departmentId,
      suggested_priority: score.severity_level,
      human_verification_required: true,
      is_hypothesis: true,
      confidence: Number((score.confidence_score * 0.85).toFixed(2)),
    });
  }

  for (const act of tpl.actions) {
    insights.push({
      id: `HSI-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
      hotspot_id: hotspotId,
      insight_type: "PREVENTIVE_ACTION",
      explanation: `Recommended preventive measure based on ${evidenceRef}.`,
      suggested_action: act,
      evidence_reference: evidenceRef,
      suggested_department_id: departmentId,
      suggested_priority: score.severity_level,
      human_verification_required: true,
      is_hypothesis: false,
      confidence: score.confidence_score,
    });
  }

  return {
    insights,
    primarySuggestedAction: tpl.actions[0],
  };
}
