import type {
  DuplicateAnnotation,
  HotspotConfig,
  HotspotPatternType,
  HotspotTrendDirection,
  NormalizedComplaint,
  TemporalAnalysisResult,
} from "./hotspot-types";

const DAY_MS = 86_400_000;

function getSeasonBucket(date: Date): "SUMMER" | "MONSOON" | "WINTER" {
  const month = date.getUTCMonth() + 1; // 1..12
  if (month >= 3 && month <= 5) return "SUMMER";
  if (month >= 6 && month <= 9) return "MONSOON";
  return "WINTER";
}

export function analyzeTemporalPatterns(
  complaints: NormalizedComplaint[],
  duplicates: Map<string, DuplicateAnnotation>,
  config: HotspotConfig,
  nowMs: number = Date.now(),
  multiCategoryLocalityCount: number = 1
): TemporalAnalysisResult {
  // Use non-duplicate complaints for temporal & recurrence counts
  const effective = complaints.filter((c) => !duplicates.get(c.grievance_id)?.is_duplicate);
  const sorted = [...effective].sort((a, b) => a.submission_ts - b.submission_ts);

  let count_24h = 0;
  let count_7d = 0;
  let count_30d = 0;
  let count_90d = 0;
  let count_180d = 0;
  let count_365d = 0;
  let prev_7d = 0;
  let prev_30d = 0;
  let resolved_count = 0;
  let unresolved_count = 0;

  for (const c of sorted) {
    const ageMs = nowMs - c.submission_ts;
    if (ageMs <= 1 * DAY_MS) count_24h++;
    if (ageMs <= 7 * DAY_MS) count_7d++;
    else if (ageMs <= 14 * DAY_MS) prev_7d++;
    if (ageMs <= 30 * DAY_MS) count_30d++;
    else if (ageMs <= 60 * DAY_MS) prev_30d++;
    if (ageMs <= 90 * DAY_MS) count_90d++;
    if (ageMs <= 180 * DAY_MS) count_180d++;
    if (ageMs <= 365 * DAY_MS) count_365d++;

    if (c.is_resolved) resolved_count++;
    else unresolved_count++;
  }

  // Recurrence after resolution: count effective complaints filed after a prior resolution OR reopened
  let recurrenceCount = 0;
  let seenResolvedTs: number | null = null;
  for (const c of sorted) {
    if (c.reopen_count > 0) {
      recurrenceCount += c.reopen_count;
    }
    if (seenResolvedTs !== null && c.submission_ts > seenResolvedTs && !c.is_resolved) {
      recurrenceCount++;
    }
    if (c.is_resolved) {
      const rTs = c.resolution_ts ?? c.submission_ts;
      if (seenResolvedTs === null || rTs > seenResolvedTs) {
        seenResolvedTs = rTs;
      }
    }
  }

  const firstTs = sorted[0]?.submission_ts ?? nowMs;
  const lastTs = sorted[sorted.length - 1]?.submission_ts ?? nowMs;
  const durationDays = Math.max(1, Math.round((lastTs - firstTs) / DAY_MS));

  // Growth rate comparing recent 7d/30d against previous window
  let growthRatePct = 0;
  if (prev_30d > 0) {
    growthRatePct = ((count_30d - prev_30d) / prev_30d) * 100;
  } else if (prev_7d > 0) {
    growthRatePct = ((count_7d - prev_7d) / prev_7d) * 100;
  } else if (count_7d >= 2) {
    growthRatePct = 100;
  }

  let trendDirection: HotspotTrendDirection = "STABLE";
  if (sorted.length < 2) {
    trendDirection = "INSUFFICIENT_DATA";
  } else if (growthRatePct >= 80 && count_7d >= 2) {
    trendDirection = "SURGING";
  } else if (growthRatePct >= 20) {
    trendDirection = "GROWING";
  } else if (growthRatePct <= -25) {
    trendDirection = "DECLINING";
  }

  // Seasonal detection: require >= 150 days span AND >= 2 distinct years with same dominant season
  let isSeasonal = false;
  let seasonalEvidence: string | null = null;
  if (durationDays >= 150 && sorted.length >= 4) {
    const seasonYears = new Map<string, Set<number>>();
    const seasonCounts = new Map<string, number>();
    for (const c of sorted) {
      const d = new Date(c.submission_ts);
      const season = getSeasonBucket(d);
      const yrs = seasonYears.get(season) ?? new Set<number>();
      yrs.add(d.getUTCFullYear());
      seasonYears.set(season, yrs);
      seasonCounts.set(season, (seasonCounts.get(season) ?? 0) + 1);
    }
    for (const [season, yrs] of seasonYears.entries()) {
      const cnt = seasonCounts.get(season) ?? 0;
      if (yrs.size >= 2 && cnt / sorted.length >= 0.6) {
        isSeasonal = true;
        seasonalEvidence = `${cnt} of ${sorted.length} complaints occurred during ${season} across ${yrs.size} years (${Array.from(yrs).sort().join(", ")}).`;
        break;
      }
    }
  }

  // Pattern classification
  const patterns: HotspotPatternType[] = [];
  if (count_30d >= config.min_cluster_size * 2 || sorted.length >= 8) {
    patterns.push("HIGH_FREQUENCY");
  }
  if (growthRatePct >= 100 && count_7d >= 3 && prev_7d <= Math.max(1, Math.floor(count_7d / 2))) {
    patterns.push("SUDDEN_OUTBREAK");
  } else if (trendDirection === "GROWING" && durationDays >= 14) {
    patterns.push("SLOWLY_GROWING");
  }
  if (sorted.length >= config.emerging_min_count && sorted.length < config.min_cluster_size * 2 && (trendDirection === "SURGING" || trendDirection === "GROWING")) {
    patterns.push("EMERGING_HOTSPOT");
  }
  if (recurrenceCount >= 1) {
    patterns.push("REPEATED_REPAIR_FAILURE");
  }
  if (unresolved_count >= 2 && durationDays >= 14) {
    patterns.push("PERSISTENT_UNRESOLVED");
  }
  if (isSeasonal) {
    patterns.push("SEASONAL_PATTERN");
  }
  if (multiCategoryLocalityCount >= 2) {
    patterns.push("MULTI_CATEGORY");
  }
  if (sorted.some((c) => c.is_safety_hazard)) {
    patterns.push("CRITICAL_INFRASTRUCTURE");
  }

  // Timeline buckets (daily ISO dates)
  const bucketMap = new Map<string, { count: number; resolved: number; recurring: number }>();
  for (const c of sorted) {
    const dayKey = c.submission_date.slice(0, 10);
    const entry = bucketMap.get(dayKey) ?? { count: 0, resolved: 0, recurring: 0 };
    entry.count++;
    if (c.is_resolved) entry.resolved++;
    if (duplicates.get(c.grievance_id)?.relationship_type === "RECURRENCE_AFTER_RESOLUTION") {
      entry.recurring++;
    }
    bucketMap.set(dayKey, entry);
  }
  const timeline_buckets = Array.from(bucketMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, vals]) => ({ date, ...vals }));

  return {
    count_24h,
    count_7d,
    count_30d,
    count_90d,
    count_180d,
    count_365d,
    prev_7d,
    prev_30d,
    growth_rate_pct: Number(growthRatePct.toFixed(1)),
    trend_direction: trendDirection,
    duration_days: durationDays,
    recurrence_after_resolution_count: recurrenceCount,
    resolved_count,
    unresolved_count,
    is_seasonal: isSeasonal,
    seasonal_evidence: seasonalEvidence,
    patterns,
    timeline_buckets,
  };
}
