import { hammingDistance, hashSimilarityPct } from "./image-hash";
import {
  getPerceptualThresholdBits,
  type DuplicateDetectionResult,
  type DuplicateMatchRef,
} from "./verification-types";

export interface ComparisonCandidate {
  sourceType: "CITIZEN_ORIGINAL" | "SAME_TASK" | "OTHER_GRIEVANCE";
  sourceId: string;
  grievanceId: string | null;
  sha256: string | null;
  phash: string | null;
}

export function detectDuplicates(params: {
  targetSha256: string;
  targetPhash: string | null;
  candidates: ComparisonCandidate[];
  thresholdBits?: number;
}): DuplicateDetectionResult {
  const threshold = params.thresholdBits ?? getPerceptualThresholdBits();
  const matches: DuplicateMatchRef[] = [];
  const warnings: string[] = [];
  let exactMatchCount = 0;
  let similarMatchCount = 0;
  let highestSimilarityPct = 0;

  for (const cand of params.candidates) {
    if (cand.sha256 && cand.sha256 === params.targetSha256) {
      exactMatchCount += 1;
      highestSimilarityPct = 100;
      matches.push({
        sourceType: cand.sourceType,
        sourceId: cand.sourceId,
        grievanceId: cand.grievanceId,
        matchType: "EXACT_SHA256",
        similarityPct: 100,
        hammingDistance: 0,
      });
      if (cand.sourceType === "CITIZEN_ORIGINAL") {
        warnings.push("Exact SHA-256 match with the original citizen complaint photograph (possible reuse).");
      } else if (cand.sourceType === "SAME_TASK") {
        warnings.push(`Exact SHA-256 duplicate of earlier submission ${cand.sourceId} on this task.`);
      } else {
        warnings.push(
          `Exact SHA-256 match with evidence from another grievance${cand.grievanceId ? ` (${cand.grievanceId})` : ""}.`
        );
      }
      continue;
    }

    if (params.targetPhash && cand.phash) {
      const dist = hammingDistance(params.targetPhash, cand.phash);
      if (dist !== null && dist <= threshold) {
        const simPct = hashSimilarityPct(dist) ?? 0;
        similarMatchCount += 1;
        if (simPct > highestSimilarityPct) highestSimilarityPct = simPct;
        matches.push({
          sourceType: cand.sourceType,
          sourceId: cand.sourceId,
          grievanceId: cand.grievanceId,
          matchType: "PERCEPTUAL_SIMILAR",
          similarityPct: simPct,
          hammingDistance: dist,
        });
        warnings.push(
          `Possible perceptual duplicate (${simPct}% similarity, Hamming ${dist} bits) with ${cand.sourceType.toLowerCase().replace(/_/g, " ")}${cand.grievanceId ? ` ${cand.grievanceId}` : ""}.`
        );
      }
    }
  }

  if (exactMatchCount > 0) {
    return {
      status: "EXACT_DUPLICATE",
      exactMatchCount,
      similarMatchCount,
      highestSimilarityPct: 100,
      matches,
      summary: `Exact duplicate detected (${exactMatchCount} SHA-256 match${exactMatchCount > 1 ? "es" : ""}). Human review required before approval.`,
      warnings,
    };
  }

  if (similarMatchCount > 0) {
    return {
      status: "POSSIBLE_DUPLICATE",
      exactMatchCount: 0,
      similarMatchCount,
      highestSimilarityPct,
      matches,
      summary: `Possible duplicate detected (${similarMatchCount} perceptually similar image${similarMatchCount > 1 ? "s" : ""}, peak ${highestSimilarityPct}%). Different angles/lighting of the same site can also score high — officer review required.`,
      warnings,
    };
  }

  return {
    status: "NO_DUPLICATE",
    exactMatchCount: 0,
    similarMatchCount: 0,
    highestSimilarityPct: 0,
    matches: [],
    summary: "No exact or near-duplicate photographs detected against compared records.",
    warnings: [],
  };
}
