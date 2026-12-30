import { computeCrossLanguageSimilarity } from "@/lib/concepts";
import type { DuplicateAnnotation, HotspotConfig, NormalizedComplaint } from "./hotspot-types";

function tokenJaccard(a: string[], b: string[]): number {
  if (a.length === 0 || b.length === 0) return 0;
  const setA = new Set(a);
  const setB = new Set(b);
  let inter = 0;
  for (const t of setA) {
    if (setB.has(t)) inter++;
  }
  return inter / (setA.size + setB.size - inter);
}

export function semanticComplaintSimilarity(a: NormalizedComplaint, b: NormalizedComplaint): number {
  if (a.normalized_issue_group !== b.normalized_issue_group) {
    // Allow cross-group match only if they share strong civic concepts
    const shared = a.civic_concepts.filter((c) => b.civic_concepts.includes(c));
    if (shared.length === 0) return 0;
  }
  const cross = computeCrossLanguageSimilarity(a.sanitized_text, b.sanitized_text);
  const lex = tokenJaccard(a.tokens, b.tokens);
  const conceptBonus =
    a.civic_concepts.length > 0 &&
    b.civic_concepts.length > 0 &&
    a.civic_concepts.some((c) => b.civic_concepts.includes(c))
      ? 0.25
      : 0;
  return Math.min(1, Math.max(cross.score, lex) + conceptBonus * 0.5);
}

export interface DuplicateDetectionSummary {
  annotations: Map<string, DuplicateAnnotation>;
  effectiveCount: number;
  distinctCitizenCount: number;
  duplicateSuppressedCount: number;
  isBulkFlagged: boolean;
}

/**
 * Identifies citizen-level rapid duplicates, suspicious automated/bulk bursts,
 * and recurrence-after-resolution links without merging unrelated issues.
 */
export function analyzeDuplicatesAndBursts(
  complaints: NormalizedComplaint[],
  config: HotspotConfig
): DuplicateDetectionSummary {
  const sorted = [...complaints].sort((a, b) => a.submission_ts - b.submission_ts);
  const annotations = new Map<string, DuplicateAnnotation>();
  const distinctCitizens = new Set<string>();
  const seenByCitizen = new Map<string, NormalizedComplaint[]>();

  let duplicateSuppressedCount = 0;
  const dupWindowMs = config.duplicate_window_minutes * 60_000;

  // Detect suspicious rapid burst (e.g., >= bulk_burst_threshold complaints in bulk_burst_window_minutes
  // with low citizen diversity or near-identical text)
  let isBulkFlagged = false;
  const burstWindowMs = config.bulk_burst_window_minutes * 60_000;
  for (let i = 0; i < sorted.length; i++) {
    const windowItems = [sorted[i]];
    for (let j = i + 1; j < sorted.length; j++) {
      if (sorted[j].submission_ts - sorted[i].submission_ts <= burstWindowMs) {
        windowItems.push(sorted[j]);
      } else {
        break;
      }
    }
    if (windowItems.length >= config.bulk_burst_threshold) {
      const uniqueCitizensInBurst = new Set(windowItems.map((w) => w.citizen_hash)).size;
      const diversityRatio = uniqueCitizensInBurst / windowItems.length;
      const anonymousRatio =
        windowItems.filter((w) => !w.has_citizen_identifier).length / windowItems.length;
      if (diversityRatio < 0.45 || anonymousRatio > 0.7) {
        isBulkFlagged = true;
        break;
      }
    }
  }

  // Track latest resolved complaint in this cluster to spot recurrence after resolution
  let latestResolvedTs: number | null = null;
  for (const c of sorted) {
    if (c.is_resolved && (c.resolution_ts ?? c.submission_ts) > (latestResolvedTs ?? 0)) {
      latestResolvedTs = c.resolution_ts ?? c.submission_ts;
    }
  }

  for (const c of sorted) {
    distinctCitizens.add(c.citizen_hash);
    const priorForCitizen = seenByCitizen.get(c.citizen_hash) ?? [];

    let dupOf: string | null = null;
    let bestSim = 0;

    for (const prev of priorForCitizen) {
      const timeDiff = c.submission_ts - prev.submission_ts;
      const sim = semanticComplaintSimilarity(c, prev);
      // Same citizen submitting same/similar issue within duplicate window or without any resolution in between
      if (
        prev.normalized_issue_group === c.normalized_issue_group &&
        (timeDiff <= dupWindowMs || (sim >= 0.55 && !prev.is_resolved && timeDiff <= 24 * 3600_000))
      ) {
        dupOf = prev.grievance_id;
        bestSim = Math.max(sim, 0.85);
        break;
      }
    }

    if (dupOf) {
      duplicateSuppressedCount++;
      annotations.set(c.grievance_id, {
        grievance_id: c.grievance_id,
        is_duplicate: true,
        duplicate_of: dupOf,
        relationship_type: "DUPLICATE_SUPPRESSED",
        matching_confidence: Number(bestSim.toFixed(2)),
        is_bulk_suspect: isBulkFlagged,
      });
    } else {
      // Check if this is a post-resolution recurrence
      const isRecurrence =
        !c.is_resolved &&
        latestResolvedTs !== null &&
        c.submission_ts > latestResolvedTs;

      annotations.set(c.grievance_id, {
        grievance_id: c.grievance_id,
        is_duplicate: false,
        duplicate_of: null,
        relationship_type: isRecurrence ? "RECURRENCE_AFTER_RESOLUTION" : "PRIMARY",
        matching_confidence: c.has_valid_coords ? 0.92 : 0.72,
        is_bulk_suspect: isBulkFlagged,
      });
    }

    priorForCitizen.push(c);
    seenByCitizen.set(c.citizen_hash, priorForCitizen);
  }

  return {
    annotations,
    effectiveCount: Math.max(1, sorted.length - duplicateSuppressedCount),
    distinctCitizenCount: distinctCitizens.size,
    duplicateSuppressedCount,
    isBulkFlagged,
  };
}
