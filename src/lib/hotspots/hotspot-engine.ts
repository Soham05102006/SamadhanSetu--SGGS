import crypto from "node:crypto";
import { getDb } from "@/lib/db";
import type { SessionContext } from "@/lib/types";
import { normalizeComplaint } from "./complaint-normalizer";
import { analyzeDuplicatesAndBursts } from "./duplicate-detector";
import { buildGeoCategoryClusters } from "./geo-clustering";
import { buildEvidenceExplanation, generateHotspotInsights } from "./insight-generator";
import { scoreHotspotCluster } from "./hotspot-scorer";
import { analyzeTemporalPatterns } from "./temporal-analyzer";
import {
  DEFAULT_HOTSPOT_CONFIG,
  type HotspotConfig,
  type HotspotInsightRecord,
  type HotspotPatternType,
  type HotspotSeverityLevel,
  type HotspotStatus,
  type HotspotSummaryDTO,
  type NormalizedComplaint,
  type RawGrievanceInput,
  type TimeWindowKey,
} from "./hotspot-types";

const CONFIG_ID = "DEFAULT_E6_CONFIG";

let hotspotSchemaEnsured = false;
async function ensureHotspotSchema() {
  if (hotspotSchemaEnsured) return;
  const db = await getDb();
  await db.exec(`
    CREATE TABLE IF NOT EXISTS hotspot_records (
      hotspot_id TEXT PRIMARY KEY,
      location_identifier TEXT NOT NULL,
      location_name TEXT NOT NULL,
      taluka TEXT NOT NULL DEFAULT '',
      locality TEXT NOT NULL DEFAULT '',
      ward_name TEXT,
      latitude DOUBLE PRECISION,
      longitude DOUBLE PRECISION,
      location_precision TEXT NOT NULL DEFAULT 'LOCALITY',
      primary_category TEXT NOT NULL,
      related_categories_json TEXT NOT NULL DEFAULT '[]',
      department_id TEXT,
      department_name TEXT,
      pattern_types_json TEXT NOT NULL DEFAULT '[]',
      hotspot_score DOUBLE PRECISION NOT NULL DEFAULT 0,
      confidence_score DOUBLE PRECISION NOT NULL DEFAULT 0,
      data_coverage DOUBLE PRECISION NOT NULL DEFAULT 0,
      severity_level TEXT NOT NULL DEFAULT 'LOW',
      trend_direction TEXT NOT NULL DEFAULT 'STABLE',
      complaint_count INTEGER NOT NULL DEFAULT 0,
      distinct_citizen_count INTEGER NOT NULL DEFAULT 0,
      duplicate_suppressed_count INTEGER NOT NULL DEFAULT 0,
      recurrence_count INTEGER NOT NULL DEFAULT 0,
      first_detected_at TEXT NOT NULL,
      last_reported_at TEXT NOT NULL,
      last_updated_at TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'ACTIVE',
      is_insufficient_data INTEGER NOT NULL DEFAULT 0,
      is_bulk_flagged INTEGER NOT NULL DEFAULT 0,
      explanation_text TEXT NOT NULL DEFAULT '',
      suggested_action TEXT NOT NULL DEFAULT '',
      score_breakdown_json TEXT NOT NULL DEFAULT '{}'
    );
    CREATE TABLE IF NOT EXISTS hotspot_complaint_links (
      id TEXT PRIMARY KEY,
      hotspot_id TEXT NOT NULL REFERENCES hotspot_records(hotspot_id) ON DELETE CASCADE,
      grievance_id TEXT NOT NULL REFERENCES grievances(grievance_id) ON DELETE CASCADE,
      relationship_type TEXT NOT NULL DEFAULT 'PRIMARY',
      matching_confidence DOUBLE PRECISION NOT NULL DEFAULT 0.8,
      is_duplicate_of TEXT,
      citizen_hash TEXT,
      created_at TEXT NOT NULL,
      UNIQUE(hotspot_id, grievance_id)
    );
    CREATE TABLE IF NOT EXISTS hotspot_metrics (
      id TEXT PRIMARY KEY,
      hotspot_id TEXT NOT NULL REFERENCES hotspot_records(hotspot_id) ON DELETE CASCADE,
      period_key TEXT NOT NULL,
      period_start TEXT NOT NULL,
      period_end TEXT NOT NULL,
      complaint_count INTEGER NOT NULL DEFAULT 0,
      distinct_citizen_count INTEGER NOT NULL DEFAULT 0,
      severity_score DOUBLE PRECISION NOT NULL DEFAULT 0,
      recurrence_count INTEGER NOT NULL DEFAULT 0,
      trend_score DOUBLE PRECISION NOT NULL DEFAULT 0,
      growth_rate DOUBLE PRECISION NOT NULL DEFAULT 0,
      data_coverage DOUBLE PRECISION NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS hotspot_insights (
      id TEXT PRIMARY KEY,
      hotspot_id TEXT NOT NULL REFERENCES hotspot_records(hotspot_id) ON DELETE CASCADE,
      insight_type TEXT NOT NULL,
      explanation TEXT NOT NULL,
      suggested_action TEXT NOT NULL,
      evidence_reference TEXT NOT NULL DEFAULT '',
      suggested_department_id TEXT,
      suggested_priority TEXT NOT NULL DEFAULT 'MEDIUM',
      human_verification_required INTEGER NOT NULL DEFAULT 1,
      is_hypothesis INTEGER NOT NULL DEFAULT 1,
      confidence DOUBLE PRECISION NOT NULL DEFAULT 0.7,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS hotspot_config (
      config_id TEXT PRIMARY KEY,
      config_json TEXT NOT NULL,
      last_analysis_at TEXT,
      last_analysis_duration_ms INTEGER,
      updated_by TEXT,
      updated_at TEXT NOT NULL
    );
  `);
  hotspotSchemaEnsured = true;
}

export async function getHotspotConfig(): Promise<{
  config: HotspotConfig;
  lastAnalysisAt: string | null;
  lastAnalysisDurationMs: number | null;
}> {
  await ensureHotspotSchema();
  const db = await getDb();
  const row = await db
    .prepare("SELECT config_json, last_analysis_at, last_analysis_duration_ms FROM hotspot_config WHERE config_id = ?")
    .get<{ config_json: string; last_analysis_at: string | null; last_analysis_duration_ms: number | null }>(CONFIG_ID);
  if (!row) {
    return {
      config: DEFAULT_HOTSPOT_CONFIG,
      lastAnalysisAt: null,
      lastAnalysisDurationMs: null,
    };
  }
  try {
    const parsed = JSON.parse(row.config_json) as Partial<HotspotConfig>;
    return {
      config: {
        ...DEFAULT_HOTSPOT_CONFIG,
        ...parsed,
        weights: { ...DEFAULT_HOTSPOT_CONFIG.weights, ...(parsed.weights ?? {}) },
        thresholds: { ...DEFAULT_HOTSPOT_CONFIG.thresholds, ...(parsed.thresholds ?? {}) },
      },
      lastAnalysisAt: row.last_analysis_at ?? null,
      lastAnalysisDurationMs: row.last_analysis_duration_ms ?? null,
    };
  } catch {
    return {
      config: DEFAULT_HOTSPOT_CONFIG,
      lastAnalysisAt: row.last_analysis_at ?? null,
      lastAnalysisDurationMs: row.last_analysis_duration_ms ?? null,
    };
  }
}

export async function updateHotspotConfig(
  session: SessionContext,
  patch: Partial<HotspotConfig>
): Promise<HotspotConfig> {
  if (!session.isAuthenticated || session.role !== "ADMIN") {
    throw new Error("FORBIDDEN");
  }
  const db = await getDb();
  const { config: current } = await getHotspotConfig();
  const merged: HotspotConfig = {
    ...current,
    ...patch,
    dbscan_radius_km: Math.max(0.1, Math.min(15, Number(patch.dbscan_radius_km ?? current.dbscan_radius_km))),
    min_cluster_size: Math.max(2, Math.min(50, Number(patch.min_cluster_size ?? current.min_cluster_size))),
    emerging_min_count: Math.max(2, Math.min(20, Number(patch.emerging_min_count ?? current.emerging_min_count))),
    safety_min_count: Math.max(1, Math.min(10, Number(patch.safety_min_count ?? current.safety_min_count))),
    weights: {
      ...current.weights,
      ...(patch.weights ?? {}),
    },
    thresholds: {
      ...current.thresholds,
      ...(patch.thresholds ?? {}),
    },
  };
  const nowIso = new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO hotspot_config (config_id, config_json, updated_by, updated_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT (config_id) DO UPDATE SET config_json = EXCLUDED.config_json, updated_by = EXCLUDED.updated_by, updated_at = EXCLUDED.updated_at`
    )
    .run(CONFIG_ID, JSON.stringify(merged), session.userId ?? session.actorName, nowIso);

  await db
    .prepare(
      `INSERT INTO system_audit_events (event_id, actor_user_id, actor_role, actor_name, action, target_type, target_id, details_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      `SAE-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
      session.userId ?? "ADMIN",
      session.role,
      session.actorName,
      "HOTSPOT_CONFIG_UPDATED",
      "HOTSPOT_CONFIG",
      CONFIG_ID,
      JSON.stringify(merged),
      nowIso
    );

  return merged;
}

export interface DetectedHotspotBundle {
  summary: HotspotSummaryDTO;
  links: Array<{
    grievance_id: string;
    relationship_type: "PRIMARY" | "RELATED_CATEGORY" | "DUPLICATE_SUPPRESSED" | "RECURRENCE_AFTER_RESOLUTION";
    matching_confidence: number;
    is_duplicate_of: string | null;
    citizen_hash: string;
  }>;
  insights: HotspotInsightRecord[];
  timelineBuckets: Array<{ date: string; count: number; resolved: number; recurring: number }>;
  temporal: ReturnType<typeof analyzeTemporalPatterns>;
}

/**
 * Pure in-memory detection pipeline so both DB production runs and automated
 * synthetic evaluation suites can execute the exact same E6 algorithm.
 */
export function detectHotspotsFromInputs(
  rawInputs: RawGrievanceInput[],
  config: HotspotConfig = DEFAULT_HOTSPOT_CONFIG,
  nowMs: number = Date.now(),
  existingStatuses?: Map<string, HotspotStatus>
): DetectedHotspotBundle[] {
  const validRaw = rawInputs.filter((r) => !r.is_quarantined);
  if (validRaw.length === 0) return [];

  const normalized: NormalizedComplaint[] = validRaw.map(normalizeComplaint);

  // Compute category median cluster size to avoid high-volume categories dominating
  const catCounts = new Map<string, number>();
  for (const n of normalized) {
    catCounts.set(n.normalized_issue_group, (catCounts.get(n.normalized_issue_group) ?? 0) + 1);
  }
  const countsSorted = Array.from(catCounts.values()).sort((a, b) => a - b);
  const medianCatCount = countsSorted[Math.floor(countsSorted.length / 2)] ?? 4;
  const categoryBaselineMedian = Math.max(3, Math.round(medianCatCount / 4));

  const candidates = buildGeoCategoryClusters(normalized, config);

  // Track which localities have multiple distinct civic categories
  const localityCategories = new Map<string, Set<string>>();
  for (const cand of candidates) {
    const set = localityCategories.get(cand.location_identifier) ?? new Set<string>();
    set.add(cand.complaints[0].normalized_category);
    localityCategories.set(cand.location_identifier, set);
  }

  const bundles: DetectedHotspotBundle[] = [];
  const nowIso = new Date(nowMs).toISOString();

  for (const cluster of candidates) {
    const primaryCategory = cluster.complaints[0].normalized_category;
    const issueGroup = cluster.complaints[0].normalized_issue_group;
    const dupSummary = analyzeDuplicatesAndBursts(cluster.complaints, config);

    const hasSafetyHazard = cluster.complaints.some((c) => c.is_safety_hazard);
    const locCategories = localityCategories.get(cluster.location_identifier) ?? new Set([primaryCategory]);
    const relatedCategories = Array.from(locCategories).filter((c) => c !== primaryCategory);

    const temporal = analyzeTemporalPatterns(
      cluster.complaints,
      dupSummary.annotations,
      config,
      nowMs,
      locCategories.size
    );

    // Determine whether this candidate qualifies as a hotspot or emerging/safety hotspot
    const isEmerging =
      dupSummary.effectiveCount >= config.emerging_min_count &&
      (temporal.trend_direction === "GROWING" || temporal.trend_direction === "SURGING");
    const isSafetyEligible = hasSafetyHazard && dupSummary.effectiveCount >= config.safety_min_count;
    const isRecurrenceEligible =
      temporal.recurrence_after_resolution_count >= 1 && dupSummary.effectiveCount >= 2;
    const meetsMinSize = dupSummary.effectiveCount >= config.min_cluster_size;

    if (!meetsMinSize && !isEmerging && !isSafetyEligible && !isRecurrenceEligible) {
      continue;
    }

    // If all complaints are already resolved with zero recurrence and low recent count, do not flag as active recurring hotspot
    if (
      temporal.unresolved_count === 0 &&
      temporal.recurrence_after_resolution_count === 0 &&
      !hasSafetyHazard &&
      temporal.count_30d < config.min_cluster_size
    ) {
      continue;
    }

    const score = scoreHotspotCluster({
      cluster,
      effectiveCount: dupSummary.effectiveCount,
      distinctCitizenCount: dupSummary.distinctCitizenCount,
      isBulkFlagged: dupSummary.isBulkFlagged,
      temporal,
      config,
      categoryBaselineMedian,
    });

    // Pick dominant department
    const deptCounts = new Map<string, { count: number; name: string }>();
    for (const c of cluster.complaints) {
      const prev = deptCounts.get(c.department_id) ?? { count: 0, name: c.department_name };
      deptCounts.set(c.department_id, { count: prev.count + 1, name: c.department_name });
    }
    const topDept = Array.from(deptCounts.entries()).sort((a, b) => b[1].count - a[1].count)[0];
    const departmentId = topDept?.[0] ?? null;
    const departmentName = topDept?.[1]?.name ?? null;

    // Deterministic hotspot ID based on issueGroup + location_identifier so refreshes are idempotent
    const deterministicHash = crypto
      .createHash("sha256")
      .update(`${issueGroup}::${cluster.location_identifier}`)
      .digest("hex")
      .slice(0, 8)
      .toUpperCase();
    const hotspotId = `HS-${deterministicHash}`;

    const isInsufficientData =
      cluster.location_precision === "TALUKA_FALLBACK" ||
      cluster.location_precision === "INSUFFICIENT" ||
      (dupSummary.effectiveCount < config.min_cluster_size && !isSafetyEligible && !isEmerging);

    const explanationText = buildEvidenceExplanation({
      cluster,
      primaryCategory,
      effectiveCount: dupSummary.effectiveCount,
      distinctCitizenCount: dupSummary.distinctCitizenCount,
      duplicateSuppressedCount: dupSummary.duplicateSuppressedCount,
      isBulkFlagged: dupSummary.isBulkFlagged,
      temporal,
      score,
      relatedCategories,
    });

    const { insights, primarySuggestedAction } = generateHotspotInsights({
      hotspotId,
      cluster,
      primaryCategory,
      issueGroup,
      departmentId,
      effectiveCount: dupSummary.effectiveCount,
      distinctCitizenCount: dupSummary.distinctCitizenCount,
      temporal,
      score,
      explanationText,
    });

    const sortedDates = [...cluster.complaints].sort((a, b) => a.submission_ts - b.submission_ts);
    const firstDetectedAt = sortedDates[0]?.submission_date ?? nowIso;
    const lastReportedAt = sortedDates[sortedDates.length - 1]?.submission_date ?? nowIso;

    const patternTypes: HotspotPatternType[] = [...temporal.patterns];
    if (patternTypes.length === 0) {
      patternTypes.push("DEPARTMENTAL_HOTSPOT");
    }

    const summary: HotspotSummaryDTO = {
      hotspot_id: hotspotId,
      location_identifier: cluster.location_identifier,
      location_name: cluster.location_name,
      taluka: cluster.taluka,
      locality: cluster.locality,
      ward_name: cluster.ward_name,
      latitude: cluster.latitude,
      longitude: cluster.longitude,
      location_precision: cluster.location_precision,
      primary_category: primaryCategory,
      related_categories: relatedCategories,
      department_id: departmentId,
      department_name: departmentName,
      pattern_types: Array.from(new Set(patternTypes)),
      hotspot_score: score.hotspot_score,
      confidence_score: score.confidence_score,
      data_coverage: score.data_coverage,
      severity_level: score.severity_level,
      trend_direction: temporal.trend_direction,
      complaint_count: dupSummary.effectiveCount,
      distinct_citizen_count: dupSummary.distinctCitizenCount,
      duplicate_suppressed_count: dupSummary.duplicateSuppressedCount,
      recurrence_count: temporal.recurrence_after_resolution_count,
      first_detected_at: firstDetectedAt,
      last_reported_at: lastReportedAt,
      last_updated_at: nowIso,
      status: existingStatuses?.get(hotspotId) ?? "ACTIVE",
      is_insufficient_data: isInsufficientData,
      is_bulk_flagged: dupSummary.isBulkFlagged,
      explanation_text: explanationText,
      suggested_action: primarySuggestedAction,
      score_breakdown: score.breakdown,
    };

    const links = cluster.complaints.map((c) => {
      const ann = dupSummary.annotations.get(c.grievance_id);
      return {
        grievance_id: c.grievance_id,
        relationship_type: ann?.relationship_type ?? "PRIMARY",
        matching_confidence: ann?.matching_confidence ?? 0.75,
        is_duplicate_of: ann?.duplicate_of ?? null,
        citizen_hash: c.citizen_hash,
      };
    });

    bundles.push({
      summary,
      links,
      insights,
      timelineBuckets: temporal.timeline_buckets,
      temporal,
    });
  }

  return bundles.sort((a, b) => b.summary.hotspot_score - a.summary.hotspot_score);
}

let inFlightAnalysis: Promise<{ hotspotCount: number; durationMs: number }> | null = null;

export async function runFullHotspotDetection(options?: {
  triggeredBy?: string;
}): Promise<{ hotspotCount: number; durationMs: number }> {
  if (inFlightAnalysis) return inFlightAnalysis;

  inFlightAnalysis = (async () => {
    const t0 = Date.now();
    const db = await getDb();
    const { config } = await getHotspotConfig();

    const [rawRows, existingStatusRows] = await Promise.all([
      db
        .prepare(
          `SELECT g.grievance_id, g.complaint_text, g.language, g.category_id, g.category, g.subcategory,
                  g.department_id, d.department_name, g.broad_location_taluka, g.broad_location_locality,
                  g.ward_name, g.resolved_address, g.latitude, g.longitude, g.submission_date,
                  g.resolution_date, g.status, g.resolution_text, g.resolution_actor, g.priority,
                  g.reopen_count, g.citizen_user_id, g.citizen_contact, g.is_quarantined, g.ai_confidence
           FROM grievances g
           LEFT JOIN departments d ON g.department_id = d.department_id
           WHERE g.is_quarantined = 0`
        )
        .all<RawGrievanceInput>(),
      db
        .prepare("SELECT hotspot_id, status FROM hotspot_records")
        .all<{ hotspot_id: string; status: HotspotStatus }>(),
    ]);

    const statusMap = new Map<string, HotspotStatus>();
    for (const r of existingStatusRows) {
      statusMap.set(r.hotspot_id, r.status);
    }

    const bundles = detectHotspotsFromInputs(rawRows, config, Date.now(), statusMap);
    const nowIso = new Date().toISOString();
    const durationMs = Date.now() - t0;

    await db.transaction(async (tx) => {
      await tx.prepare("DELETE FROM hotspot_insights").run();
      await tx.prepare("DELETE FROM hotspot_metrics").run();
      await tx.prepare("DELETE FROM hotspot_complaint_links").run();
      await tx.prepare("DELETE FROM hotspot_records").run();

      for (const b of bundles) {
        const s = b.summary;
        await tx
          .prepare(
            `INSERT INTO hotspot_records (
              hotspot_id, location_identifier, location_name, taluka, locality, ward_name,
              latitude, longitude, location_precision, primary_category, related_categories_json,
              department_id, department_name, pattern_types_json, hotspot_score, confidence_score,
              data_coverage, severity_level, trend_direction, complaint_count, distinct_citizen_count,
              duplicate_suppressed_count, recurrence_count, first_detected_at, last_reported_at,
              last_updated_at, status, is_insufficient_data, is_bulk_flagged, explanation_text,
              suggested_action, score_breakdown_json
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            s.hotspot_id,
            s.location_identifier,
            s.location_name,
            s.taluka,
            s.locality,
            s.ward_name,
            s.latitude,
            s.longitude,
            s.location_precision,
            s.primary_category,
            JSON.stringify(s.related_categories),
            s.department_id,
            s.department_name,
            JSON.stringify(s.pattern_types),
            s.hotspot_score,
            s.confidence_score,
            s.data_coverage,
            s.severity_level,
            s.trend_direction,
            s.complaint_count,
            s.distinct_citizen_count,
            s.duplicate_suppressed_count,
            s.recurrence_count,
            s.first_detected_at,
            s.last_reported_at,
            s.last_updated_at,
            s.status,
            s.is_insufficient_data ? 1 : 0,
            s.is_bulk_flagged ? 1 : 0,
            s.explanation_text,
            s.suggested_action,
            JSON.stringify(s.score_breakdown)
          );

        for (const link of b.links) {
          await tx
            .prepare(
              `INSERT INTO hotspot_complaint_links (
                id, hotspot_id, grievance_id, relationship_type, matching_confidence,
                is_duplicate_of, citizen_hash, created_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
              ON CONFLICT (hotspot_id, grievance_id) DO NOTHING`
            )
            .run(
              `HSL-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
              s.hotspot_id,
              link.grievance_id,
              link.relationship_type,
              link.matching_confidence,
              link.is_duplicate_of,
              link.citizen_hash,
              nowIso
            );
        }

        const windows: Array<{ key: TimeWindowKey; count: number; days: number }> = [
          { key: "24h", count: b.temporal.count_24h, days: 1 },
          { key: "7d", count: b.temporal.count_7d, days: 7 },
          { key: "30d", count: b.temporal.count_30d, days: 30 },
          { key: "90d", count: b.temporal.count_90d, days: 90 },
          { key: "6m", count: b.temporal.count_180d, days: 180 },
          { key: "12m", count: b.temporal.count_365d, days: 365 },
        ];
        for (const w of windows) {
          const pStart = new Date(Date.now() - w.days * 86_400_000).toISOString();
          await tx
            .prepare(
              `INSERT INTO hotspot_metrics (
                id, hotspot_id, period_key, period_start, period_end,
                complaint_count, distinct_citizen_count, severity_score,
                recurrence_count, trend_score, growth_rate, data_coverage, created_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
            )
            .run(
              `HSM-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
              s.hotspot_id,
              w.key,
              pStart,
              nowIso,
              w.count,
              s.distinct_citizen_count,
              s.score_breakdown.severity,
              s.recurrence_count,
              s.score_breakdown.recent_growth,
              b.temporal.growth_rate_pct,
              s.data_coverage,
              nowIso
            );
        }

        for (const ins of b.insights) {
          await tx
            .prepare(
              `INSERT INTO hotspot_insights (
                id, hotspot_id, insight_type, explanation, suggested_action,
                evidence_reference, suggested_department_id, suggested_priority,
                human_verification_required, is_hypothesis, confidence, created_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
            )
            .run(
              ins.id,
              s.hotspot_id,
              ins.insight_type,
              ins.explanation,
              ins.suggested_action,
              ins.evidence_reference,
              ins.suggested_department_id,
              ins.suggested_priority,
              ins.human_verification_required ? 1 : 0,
              ins.is_hypothesis ? 1 : 0,
              ins.confidence,
              nowIso
            );
        }
      }

      await tx
        .prepare(
          `INSERT INTO hotspot_config (config_id, config_json, last_analysis_at, last_analysis_duration_ms, updated_by, updated_at)
           VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT (config_id) DO UPDATE SET
             last_analysis_at = EXCLUDED.last_analysis_at,
             last_analysis_duration_ms = EXCLUDED.last_analysis_duration_ms,
             updated_at = EXCLUDED.updated_at`
        )
        .run(
          CONFIG_ID,
          JSON.stringify(config),
          nowIso,
          durationMs,
          options?.triggeredBy ?? "SYSTEM",
          nowIso
        );
    });

    return { hotspotCount: bundles.length, durationMs };
  })();

  try {
    return await inFlightAnalysis;
  } finally {
    inFlightAnalysis = null;
  }
}

/**
 * Lightweight incremental trigger called after a new grievance is submitted.
 */
export async function refreshHotspotsForGrievance(grievanceId: string): Promise<void> {
  try {
    await runFullHotspotDetection({ triggeredBy: `GRIEVANCE_SUBMIT:${grievanceId}` });
  } catch (err) {
    console.warn("[E6] Non-blocking hotspot refresh failed:", err);
  }
}

function mapHotspotRow(row: Record<string, unknown>): HotspotSummaryDTO {
  return {
    hotspot_id: String(row.hotspot_id),
    location_identifier: String(row.location_identifier ?? ""),
    location_name: String(row.location_name ?? ""),
    taluka: String(row.taluka ?? ""),
    locality: String(row.locality ?? ""),
    ward_name: row.ward_name ? String(row.ward_name) : null,
    latitude: row.latitude !== null && row.latitude !== undefined ? Number(row.latitude) : null,
    longitude: row.longitude !== null && row.longitude !== undefined ? Number(row.longitude) : null,
    location_precision: (String(row.location_precision ?? "LOCALITY") as HotspotSummaryDTO["location_precision"]),
    primary_category: String(row.primary_category ?? ""),
    related_categories: JSON.parse(String(row.related_categories_json ?? "[]")),
    department_id: row.department_id ? String(row.department_id) : null,
    department_name: row.department_name ? String(row.department_name) : null,
    pattern_types: JSON.parse(String(row.pattern_types_json ?? "[]")),
    hotspot_score: Number(row.hotspot_score ?? 0),
    confidence_score: Number(row.confidence_score ?? 0),
    data_coverage: Number(row.data_coverage ?? 0),
    severity_level: (String(row.severity_level ?? "LOW") as HotspotSeverityLevel),
    trend_direction: (String(row.trend_direction ?? "STABLE") as HotspotSummaryDTO["trend_direction"]),
    complaint_count: Number(row.complaint_count ?? 0),
    distinct_citizen_count: Number(row.distinct_citizen_count ?? 0),
    duplicate_suppressed_count: Number(row.duplicate_suppressed_count ?? 0),
    recurrence_count: Number(row.recurrence_count ?? 0),
    first_detected_at: String(row.first_detected_at ?? ""),
    last_reported_at: String(row.last_reported_at ?? ""),
    last_updated_at: String(row.last_updated_at ?? ""),
    status: (String(row.status ?? "ACTIVE") as HotspotStatus),
    is_insufficient_data: Boolean(Number(row.is_insufficient_data ?? 0)),
    is_bulk_flagged: Boolean(Number(row.is_bulk_flagged ?? 0)),
    explanation_text: String(row.explanation_text ?? ""),
    suggested_action: String(row.suggested_action ?? ""),
    score_breakdown: JSON.parse(String(row.score_breakdown_json ?? "{}")),
  };
}

export async function getHotspotsDashboardData(params: {
  session: SessionContext;
  window?: TimeWindowKey;
  from?: string;
  to?: string;
  category?: string;
  severity?: string;
  pattern?: string;
  search?: string;
  sort?: "score_desc" | "count_desc" | "recent_desc" | "recurrence_desc";
  page?: number;
  pageSize?: number;
}) {
  if (!params.session.isAuthenticated || params.session.role !== "ADMIN") {
    return {
      ok: false as const,
      httpStatus: params.session.isAuthenticated ? (403 as const) : (401 as const),
      error: params.session.isAuthenticated
        ? "Forbidden: Only authorized administrators can access the Recurring Hotspot Detection dashboard."
        : "Authentication required.",
    };
  }

  const db = await getDb();
  const { config, lastAnalysisAt, lastAnalysisDurationMs } = await getHotspotConfig();

  // Auto-run initial detection if hotspot_records is empty and never analyzed
  if (!lastAnalysisAt) {
    await runFullHotspotDetection({ triggeredBy: "INITIAL_ADMIN_LOAD" });
  }

  const rows = await db
    .prepare("SELECT * FROM hotspot_records ORDER BY hotspot_score DESC")
    .all<Record<string, unknown>>();
  let allHotspots = rows.map(mapHotspotRow);

  // Filter by time window if specified
  const windowDaysMap: Record<string, number> = {
    "24h": 1,
    "7d": 7,
    "30d": 30,
    "90d": 90,
    "6m": 180,
    "12m": 365,
  };
  if (params.window && params.window !== "custom" && windowDaysMap[params.window]) {
    const cutoff = Date.now() - windowDaysMap[params.window] * 86_400_000;
    allHotspots = allHotspots.filter((h) => Date.parse(h.last_reported_at) >= cutoff);
  } else if (params.window === "custom" && (params.from || params.to)) {
    const fromMs = params.from ? Date.parse(params.from) : 0;
    const toMs = params.to ? Date.parse(params.to) + 86_400_000 : Number.MAX_SAFE_INTEGER;
    allHotspots = allHotspots.filter((h) => {
      const ts = Date.parse(h.last_reported_at);
      return ts >= fromMs && ts <= toMs;
    });
  }

  const overview = {
    total: allHotspots.length,
    critical: allHotspots.filter((h) => h.severity_level === "CRITICAL").length,
    high: allHotspots.filter((h) => h.severity_level === "HIGH").length,
    emerging: allHotspots.filter((h) => h.pattern_types.includes("EMERGING_HOTSPOT")).length,
    recurringAfterResolution: allHotspots.filter((h) => h.recurrence_count > 0).length,
    insufficientData: allHotspots.filter((h) => h.is_insufficient_data).length,
  };

  // Facets before search/filter narrowing
  const categories = Array.from(new Set(allHotspots.map((h) => h.primary_category))).sort();

  // Category & Department & Severity distributions for charts
  const categoryDist = new Map<string, number>();
  const deptDist = new Map<string, number>();
  const wardDist = new Map<string, number>();
  const severityDist = { CRITICAL: 0, HIGH: 0, MODERATE: 0, LOW: 0 };

  for (const h of allHotspots) {
    categoryDist.set(h.primary_category, (categoryDist.get(h.primary_category) ?? 0) + h.complaint_count);
    const dName = h.department_name || h.department_id || "Unassigned";
    deptDist.set(dName, (deptDist.get(dName) ?? 0) + h.complaint_count);
    const wName = h.ward_name || h.locality || h.taluka || "Unspecified";
    wardDist.set(wName, (wardDist.get(wName) ?? 0) + h.complaint_count);
    severityDist[h.severity_level]++;
  }

  // Apply search/category/severity/pattern filters
  let filtered = allHotspots;
  if (params.category && params.category !== "ALL") {
    filtered = filtered.filter((h) => h.primary_category === params.category);
  }
  if (params.severity && params.severity !== "ALL") {
    filtered = filtered.filter((h) => h.severity_level === params.severity);
  }
  if (params.pattern && params.pattern !== "ALL") {
    filtered = filtered.filter((h) => h.pattern_types.includes(params.pattern as HotspotPatternType));
  }
  if (params.search?.trim()) {
    const q = params.search.trim().toLowerCase();
    filtered = filtered.filter(
      (h) =>
        h.hotspot_id.toLowerCase().includes(q) ||
        h.location_name.toLowerCase().includes(q) ||
        h.taluka.toLowerCase().includes(q) ||
        h.primary_category.toLowerCase().includes(q) ||
        (h.department_name ?? "").toLowerCase().includes(q)
    );
  }

  const sort = params.sort ?? "score_desc";
  filtered = [...filtered].sort((a, b) => {
    if (sort === "count_desc") return b.complaint_count - a.complaint_count;
    if (sort === "recent_desc") return b.last_reported_at.localeCompare(a.last_reported_at);
    if (sort === "recurrence_desc") return b.recurrence_count - a.recurrence_count;
    return b.hotspot_score - a.hotspot_score;
  });

  const pageSize = Math.max(5, Math.min(50, params.pageSize ?? 12));
  const page = Math.max(1, params.page ?? 1);
  const totalFiltered = filtered.length;
  const paged = filtered.slice((page - 1) * pageSize, page * pageSize);

  const metaAfter = await getHotspotConfig();

  return {
    ok: true as const,
    overview,
    hotspots: paged,
    allMapHotspots: filtered.map((h) => ({
      hotspot_id: h.hotspot_id,
      location_name: h.location_name,
      taluka: h.taluka,
      latitude: h.latitude,
      longitude: h.longitude,
      location_precision: h.location_precision,
      primary_category: h.primary_category,
      hotspot_score: h.hotspot_score,
      severity_level: h.severity_level,
      complaint_count: h.complaint_count,
      recurrence_count: h.recurrence_count,
    })),
    pagination: {
      page,
      pageSize,
      total: totalFiltered,
      totalPages: Math.max(1, Math.ceil(totalFiltered / pageSize)),
    },
    facets: { categories },
    charts: {
      byCategory: Array.from(categoryDist.entries())
        .map(([name, count]) => ({ name, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 8),
      byDepartment: Array.from(deptDist.entries())
        .map(([name, count]) => ({ name, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 8),
      byWard: Array.from(wardDist.entries())
        .map(([name, count]) => ({ name, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 8),
      bySeverity: [
        { name: "Critical", count: severityDist.CRITICAL },
        { name: "High", count: severityDist.HIGH },
        { name: "Moderate", count: severityDist.MODERATE },
        { name: "Low", count: severityDist.LOW },
      ],
    },
    config,
    lastAnalysisAt: metaAfter.lastAnalysisAt,
    lastAnalysisDurationMs: metaAfter.lastAnalysisDurationMs,
  };
}

export async function getHotspotDetailForAdmin(session: SessionContext, hotspotId: string) {
  if (!session.isAuthenticated || session.role !== "ADMIN") {
    return {
      ok: false as const,
      httpStatus: session.isAuthenticated ? (403 as const) : (401 as const),
      error: "Forbidden: ADMIN role required.",
    };
  }

  const db = await getDb();
  const row = await db
    .prepare("SELECT * FROM hotspot_records WHERE hotspot_id = ?")
    .get<Record<string, unknown>>(hotspotId);
  if (!row) {
    return { ok: false as const, httpStatus: 404 as const, error: "Hotspot not found." };
  }

  const summary = mapHotspotRow(row);
  const [insights, metrics, linkedGrievances] = await Promise.all([
    db
      .prepare("SELECT * FROM hotspot_insights WHERE hotspot_id = ? ORDER BY insight_type ASC")
      .all<Record<string, unknown>>(hotspotId),
    db
      .prepare("SELECT * FROM hotspot_metrics WHERE hotspot_id = ?")
      .all<Record<string, unknown>>(hotspotId),
    // Strictly omit citizen PII (no citizen_name, citizen_contact, citizen_user_id)
    db
      .prepare(
        `SELECT g.grievance_id, g.category, g.subcategory, g.status, g.priority,
                g.submission_date, g.resolution_date, g.resolution_text, g.reopen_count,
                g.broad_location_locality, g.broad_location_taluka, g.ward_name,
                LEFT(g.complaint_text, 220) AS complaint_excerpt,
                l.relationship_type, l.matching_confidence, l.is_duplicate_of
         FROM hotspot_complaint_links l
         JOIN grievances g ON l.grievance_id = g.grievance_id
         WHERE l.hotspot_id = ?
         ORDER BY g.submission_date DESC`
      )
      .all<Record<string, unknown>>(hotspotId),
  ]);

  // Build daily timeline directly from linked non-duplicate grievances
  const bucketMap = new Map<string, { date: string; count: number; resolved: number; recurring: number }>();
  for (const lg of linkedGrievances) {
    if (lg.relationship_type === "DUPLICATE_SUPPRESSED") continue;
    const d = String(lg.submission_date ?? "").slice(0, 10);
    if (!d) continue;
    const entry = bucketMap.get(d) ?? { date: d, count: 0, resolved: 0, recurring: 0 };
    entry.count++;
    if (lg.status === "Resolved" || lg.status === "Closed") entry.resolved++;
    if (lg.relationship_type === "RECURRENCE_AFTER_RESOLUTION") entry.recurring++;
    bucketMap.set(d, entry);
  }

  return {
    ok: true as const,
    hotspot: summary,
    insights: insights.map((i) => ({
      id: String(i.id),
      insight_type: String(i.insight_type),
      explanation: String(i.explanation),
      suggested_action: String(i.suggested_action),
      evidence_reference: String(i.evidence_reference),
      suggested_department_id: i.suggested_department_id ? String(i.suggested_department_id) : null,
      suggested_priority: String(i.suggested_priority ?? "MEDIUM"),
      human_verification_required: Boolean(Number(i.human_verification_required ?? 1)),
      is_hypothesis: Boolean(Number(i.is_hypothesis ?? 1)),
      confidence: Number(i.confidence ?? 0.7),
    })),
    metrics: metrics.map((m) => ({
      period_key: String(m.period_key),
      complaint_count: Number(m.complaint_count ?? 0),
      distinct_citizen_count: Number(m.distinct_citizen_count ?? 0),
      recurrence_count: Number(m.recurrence_count ?? 0),
      growth_rate: Number(m.growth_rate ?? 0),
    })),
    timeline: Array.from(bucketMap.values()).sort((a, b) => a.date.localeCompare(b.date)),
    linkedGrievances: linkedGrievances.map((g) => ({
      grievance_id: String(g.grievance_id),
      category: String(g.category),
      subcategory: String(g.subcategory),
      status: String(g.status),
      priority: String(g.priority),
      submission_date: String(g.submission_date),
      resolution_date: g.resolution_date ? String(g.resolution_date) : null,
      resolution_text: g.resolution_text ? String(g.resolution_text) : null,
      reopen_count: Number(g.reopen_count ?? 0),
      locality: String(g.ward_name || g.broad_location_locality || g.broad_location_taluka || ""),
      complaint_excerpt: String(g.complaint_excerpt ?? ""),
      relationship_type: String(g.relationship_type),
      matching_confidence: Number(g.matching_confidence ?? 0.8),
      is_duplicate_of: g.is_duplicate_of ? String(g.is_duplicate_of) : null,
    })),
  };
}

export async function updateHotspotStatus(
  session: SessionContext,
  hotspotId: string,
  status: HotspotStatus,
  note?: string
) {
  if (!session.isAuthenticated || session.role !== "ADMIN") {
    return { ok: false as const, httpStatus: 403 as const, error: "Forbidden: ADMIN role required." };
  }
  const allowed: HotspotStatus[] = [
    "ACTIVE",
    "ACKNOWLEDGED",
    "PREVENTIVE_ACTION_PLANNED",
    "RESOLVED",
    "DISMISSED",
  ];
  if (!allowed.includes(status)) {
    return { ok: false as const, httpStatus: 400 as const, error: "Invalid hotspot status." };
  }

  const db = await getDb();
  const existing = await db
    .prepare("SELECT hotspot_id FROM hotspot_records WHERE hotspot_id = ?")
    .get<{ hotspot_id: string }>(hotspotId);
  if (!existing) {
    return { ok: false as const, httpStatus: 404 as const, error: "Hotspot not found." };
  }

  const nowIso = new Date().toISOString();
  await db
    .prepare("UPDATE hotspot_records SET status = ?, last_updated_at = ? WHERE hotspot_id = ?")
    .run(status, nowIso, hotspotId);

  await db
    .prepare(
      `INSERT INTO system_audit_events (event_id, actor_user_id, actor_role, actor_name, action, target_type, target_id, details_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      `SAE-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
      session.userId ?? "ADMIN",
      session.role,
      session.actorName,
      "HOTSPOT_STATUS_UPDATED",
      "HOTSPOT",
      hotspotId,
      JSON.stringify({ status, note: note ?? null }),
      nowIso
    );

  return { ok: true as const, status, updatedAt: nowIso };
}
