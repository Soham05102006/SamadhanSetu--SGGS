import type {
  GeoClusterCandidate,
  HotspotConfig,
  HotspotScoreResult,
  HotspotSeverityLevel,
  TemporalAnalysisResult,
} from "./hotspot-types";

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

export function scoreHotspotCluster(params: {
  cluster: GeoClusterCandidate;
  effectiveCount: number;
  distinctCitizenCount: number;
  isBulkFlagged: boolean;
  temporal: TemporalAnalysisResult;
  config: HotspotConfig;
  categoryBaselineMedian?: number;
}): HotspotScoreResult {
  const {
    cluster,
    effectiveCount,
    distinctCitizenCount,
    isBulkFlagged,
    temporal,
    config,
    categoryBaselineMedian = 4,
  } = params;

  const w = config.weights;
  const totalWeight =
    w.complaint_frequency +
    w.distinct_citizens +
    w.severity +
    w.recent_growth +
    w.recurrence_after_resolution +
    w.duration +
    w.geographical_concentration || 100;

  // Normalize frequency relative to category baseline so high-volume categories do not drown out others
  const freqDenominator = Math.max(6, categoryBaselineMedian * 3);
  const rawFreqNorm = clamp01(effectiveCount / freqDenominator);
  // Dampen frequency & citizen scores if suspicious bulk burst is flagged
  const bulkDampener = isBulkFlagged ? 0.35 : 1.0;

  const freqNorm = rawFreqNorm * bulkDampener;
  const citizenNorm = clamp01(distinctCitizenCount / Math.max(5, freqDenominator * 0.75)) * bulkDampener;

  const maxSev = cluster.complaints.reduce((m, c) => Math.max(m, c.severity_weight), 0);
  const avgSev =
    cluster.complaints.reduce((s, c) => s + c.severity_weight, 0) /
    Math.max(1, cluster.complaints.length);
  const sevNorm = clamp01(avgSev * 0.6 + maxSev * 0.4);

  const growthNorm =
    temporal.growth_rate_pct <= 0
      ? 0.1
      : clamp01(temporal.growth_rate_pct / 150) * (isBulkFlagged ? 0.4 : 1);

  const recurrenceNorm = clamp01(temporal.recurrence_after_resolution_count / 3);
  const durationNorm = clamp01(temporal.duration_days / 45);
  const geoNorm = clamp01(cluster.geo_concentration);

  const weightedSum =
    freqNorm * w.complaint_frequency +
    citizenNorm * w.distinct_citizens +
    sevNorm * w.severity +
    growthNorm * w.recent_growth +
    recurrenceNorm * w.recurrence_after_resolution +
    durationNorm * w.duration +
    geoNorm * w.geographical_concentration;

  let score = (weightedSum / totalWeight) * 100;

  // Preserve visibility of low-frequency high-severity public safety hazards
  const hasSafetyHazard = cluster.complaints.some((c) => c.is_safety_hazard);
  let safetyOverrideApplied = false;
  if (hasSafetyHazard && effectiveCount >= config.safety_min_count && !isBulkFlagged) {
    if (score < config.thresholds.high + 5) {
      score = Math.max(score, config.thresholds.high + 8);
      safetyOverrideApplied = true;
    }
  }

  const finalScore = Number(Math.max(0, Math.min(100, score)).toFixed(1));

  // Separate data coverage & confidence calculation (never let missing coords silently look safe or 100% confident)
  const coordRatio =
    cluster.complaints.filter((c) => c.has_valid_coords).length /
    Math.max(1, cluster.complaints.length);
  const citizenIdRatio =
    cluster.complaints.filter((c) => c.has_citizen_identifier).length /
    Math.max(1, cluster.complaints.length);
  const precisionFactor =
    cluster.location_precision === "EXACT_COORDS"
      ? 1.0
      : cluster.location_precision === "WARD"
        ? 0.8
        : cluster.location_precision === "LOCALITY"
          ? 0.68
          : 0.4;

  const dataCoverage = Number(clamp01(coordRatio * 0.45 + citizenIdRatio * 0.35 + precisionFactor * 0.2).toFixed(2));
  const sampleFactor = clamp01(effectiveCount / Math.max(3, config.min_cluster_size));
  const rawConfidence = dataCoverage * 0.55 + sampleFactor * 0.45;
  const confidenceScore = Number(
    clamp01(isBulkFlagged ? rawConfidence * 0.55 : rawConfidence).toFixed(2)
  );

  let severityLevel: HotspotSeverityLevel = "LOW";
  if (finalScore >= config.thresholds.critical) severityLevel = "CRITICAL";
  else if (finalScore >= config.thresholds.high) severityLevel = "HIGH";
  else if (finalScore >= config.thresholds.moderate) severityLevel = "MODERATE";

  return {
    hotspot_score: finalScore,
    confidence_score: confidenceScore,
    data_coverage: dataCoverage,
    severity_level: severityLevel,
    breakdown: {
      complaint_frequency: Number((freqNorm * 100).toFixed(1)),
      distinct_citizens: Number((citizenNorm * 100).toFixed(1)),
      severity: Number((sevNorm * 100).toFixed(1)),
      recent_growth: Number((growthNorm * 100).toFixed(1)),
      recurrence_after_resolution: Number((recurrenceNorm * 100).toFixed(1)),
      duration: Number((durationNorm * 100).toFixed(1)),
      geographical_concentration: Number((geoNorm * 100).toFixed(1)),
      safety_override_applied: safetyOverrideApplied,
    },
  };
}
