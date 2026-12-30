import { computeCrossLanguageSimilarity, extractCivicConcepts } from "@/lib/concepts";
import { haversineKm } from "@/lib/hotspots/geo-clustering";

export interface IncidentSimilarityConfig {
  strongMatchThreshold: number; // default 90
  possibleMatchThreshold: number; // default 75
  maxGeoDistanceKm: number; // default 1.5
  windowDays: number; // default 14
}

export const DEFAULT_INCIDENT_SIMILARITY_CONFIG: IncidentSimilarityConfig = {
  strongMatchThreshold: 90,
  possibleMatchThreshold: 75,
  maxGeoDistanceKm: 1.5,
  windowDays: 14,
};

export interface SimilarityCandidateInput {
  grievanceId?: string;
  complaintText: string;
  language: string;
  categoryId: string;
  departmentId: string;
  taluka: string;
  locality: string;
  latitude?: number | null;
  longitude?: number | null;
  submissionDate: string;
  attachmentCount?: number;
  imageSignatures?: string[];
}

export interface SimilarityScoreBreakdown {
  textScore: number; // 0..100
  locationScore: number; // 0..100
  departmentScore: number; // 0..100
  timeScore: number; // 0..100
  imageScore: number; // 0..100
  identifierScore: number; // 0..100
  totalScore: number; // 0..100
  decision: "CONFIRMED_GROUP" | "POSSIBLE_MATCH" | "NONE";
  sharedConcepts: string[];
  matchedIdentifiers: string[];
  geoDistanceKm: number | null;
  locationCompatible: boolean;
  explanation: string;
}

const IDENTIFIER_REGEX =
  /\b(?:ward\s*(?:no\.?\s*)?\d+|pole\s*#?\w+|transformer\s*#?\w+|nh-?\d+|sh-?\d+|pipe\s*\d+mm|tank\s*#?\w+|gate\s*#?\w+|sector\s*\w+|phase\s*\d+)\b/gi;

export function extractInfrastructureIdentifiers(text: string): string[] {
  const matches = text.match(IDENTIFIER_REGEX) ?? [];
  return Array.from(new Set(matches.map((m) => m.trim().toLowerCase().replace(/\s+/g, " "))));
}

function normalizeLoc(s: string): string {
  return (s || "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function jaccardTokens(a: string, b: string): number {
  const tok = (t: string) =>
    new Set(
      normalizeLoc(t)
        .split(" ")
        .filter((w) => w.length >= 3)
    );
  const sa = tok(a);
  const sb = tok(b);
  if (sa.size === 0 || sb.size === 0) return 0;
  let inter = 0;
  for (const w of sa) if (sb.has(w)) inter++;
  return inter / (sa.size + sb.size - inter);
}

/**
 * Multi-signal AI Similarity Scoring across text/concepts (EN/HI/MR),
 * geography/GPS proximity, department/category, time window, image evidence,
 * and visible infrastructure identifiers.
 *
 * Different locations (taluka mismatch or GPS distance > maxGeoDistanceKm)
 * are strictly blocked from automatic grouping.
 */
export function computeComplaintSimilarity(
  source: SimilarityCandidateInput,
  target: SimilarityCandidateInput,
  config: IncidentSimilarityConfig = DEFAULT_INCIDENT_SIMILARITY_CONFIG
): SimilarityScoreBreakdown {
  // 1. Geographic location & proximity (hard gate against cross-location grouping)
  const srcTaluka = normalizeLoc(source.taluka);
  const tgtTaluka = normalizeLoc(target.taluka);
  const srcLoc = normalizeLoc(source.locality);
  const tgtLoc = normalizeLoc(target.locality);

  const hasCoords =
    typeof source.latitude === "number" &&
    typeof source.longitude === "number" &&
    typeof target.latitude === "number" &&
    typeof target.longitude === "number" &&
    Number.isFinite(source.latitude) &&
    Number.isFinite(source.longitude) &&
    Number.isFinite(target.latitude) &&
    Number.isFinite(target.longitude);

  let geoDistanceKm: number | null = null;
  let locationScore = 0;
  let locationCompatible = false;

  if (hasCoords) {
    geoDistanceKm = Number(
      haversineKm(source.latitude!, source.longitude!, target.latitude!, target.longitude!).toFixed(3)
    );
    if (geoDistanceKm <= config.maxGeoDistanceKm) {
      locationCompatible = true;
      locationScore = Math.max(70, Math.round(100 * (1 - geoDistanceKm / (config.maxGeoDistanceKm * 1.4))));
    } else {
      locationCompatible = false;
      locationScore = 0;
    }
  } else {
    const talukaMatch = Boolean(srcTaluka && tgtTaluka && srcTaluka !== "unspecified" && srcTaluka === tgtTaluka);
    const localityMatch = Boolean(
      srcLoc &&
        tgtLoc &&
        srcLoc !== "unspecified" &&
        (srcLoc === tgtLoc || srcLoc.includes(tgtLoc) || tgtLoc.includes(srcLoc))
    );
    if (talukaMatch && localityMatch) {
      locationCompatible = true;
      locationScore = 95;
    } else if (talukaMatch && (!srcLoc || !tgtLoc || srcLoc === "unspecified" || tgtLoc === "unspecified")) {
      locationCompatible = false;
      locationScore = 45;
    }
  }

  // 2. Department & Category
  const catMatch = source.categoryId === target.categoryId;
  const deptMatch = source.departmentId === target.departmentId;
  const departmentScore = catMatch && deptMatch ? 100 : deptMatch ? 65 : 0;

  // 3. Multilingual Text & Civic Concepts (EN/HI/MR)
  const cross = computeCrossLanguageSimilarity(source.complaintText, target.complaintText);
  const lexical = jaccardTokens(source.complaintText, target.complaintText);
  const srcConcepts = extractCivicConcepts(source.complaintText);
  const tgtConcepts = extractCivicConcepts(target.complaintText);
  const sharedConcepts = srcConcepts.filter((c) => tgtConcepts.includes(c));
  const rawTextRatio = Math.max(cross.score, lexical, sharedConcepts.length > 0 ? 0.85 : 0);
  const textScore = Math.round(Math.min(1, rawTextRatio) * 100);

  // 4. Time proximity
  const t1 = Date.parse(source.submissionDate);
  const t2 = Date.parse(target.submissionDate);
  const diffDays =
    Number.isFinite(t1) && Number.isFinite(t2) ? Math.abs(t1 - t2) / 86_400_000 : config.windowDays;
  const timeScore =
    diffDays <= config.windowDays
      ? Math.round(Math.max(40, 100 * (1 - diffDays / (config.windowDays * 1.3))))
      : 0;

  // 5. Infrastructure / Problem Identifiers
  const idsA = extractInfrastructureIdentifiers(source.complaintText);
  const idsB = extractInfrastructureIdentifiers(target.complaintText);
  const matchedIdentifiers = idsA.filter((id) => idsB.includes(id));
  const identifierScore =
    matchedIdentifiers.length > 0 ? 100 : idsA.length === 0 && idsB.length === 0 ? 60 : 20;

  // 6. Uploaded Image Similarity (signature/hash overlap when both have images)
  const sigA = source.imageSignatures ?? [];
  const sigB = target.imageSignatures ?? [];
  let imageScore = 50; // neutral baseline when images are absent
  if (sigA.length > 0 && sigB.length > 0) {
    const exactMatch = sigA.some((s) => sigB.includes(s));
    imageScore = exactMatch ? 100 : 72;
  }

  // Weighted total (0..100)
  let totalScore = Number(
    (
      textScore * 0.35 +
      locationScore * 0.25 +
      departmentScore * 0.15 +
      timeScore * 0.1 +
      identifierScore * 0.08 +
      imageScore * 0.07
    ).toFixed(1)
  );

  // Hard rules:
  // - Never auto-group different locations or different categories
  // - Strong cross-language concept + same category + same location + within window >= 90%
  if (locationCompatible && catMatch && diffDays <= config.windowDays && sharedConcepts.length > 0) {
    totalScore = Math.max(totalScore, 91);
  }
  if (!locationCompatible || !catMatch || diffDays > config.windowDays) {
    totalScore = Math.min(totalScore, 68);
  }

  let decision: "CONFIRMED_GROUP" | "POSSIBLE_MATCH" | "NONE" = "NONE";
  if (locationCompatible && catMatch && diffDays <= config.windowDays) {
    if (totalScore >= config.strongMatchThreshold) {
      decision = "CONFIRMED_GROUP";
    } else if (totalScore >= config.possibleMatchThreshold) {
      decision = "POSSIBLE_MATCH";
    }
  }

  const explanation = [
    `Similarity ${totalScore}% (Text ${textScore}%, Location ${locationScore}%, Dept/Cat ${departmentScore}%, Time ${timeScore}%, Identifiers ${identifierScore}%, Images ${imageScore}%).`,
    sharedConcepts.length > 0 ? `Shared concepts: ${sharedConcepts.join(", ")}.` : "",
    matchedIdentifiers.length > 0 ? `Matched identifiers: ${matchedIdentifiers.join(", ")}.` : "",
    geoDistanceKm !== null ? `GPS distance: ${geoDistanceKm} km.` : "",
  ]
    .filter(Boolean)
    .join(" ");

  return {
    textScore,
    locationScore,
    departmentScore,
    timeScore,
    imageScore,
    identifierScore,
    totalScore,
    decision,
    sharedConcepts,
    matchedIdentifiers,
    geoDistanceKm,
    locationCompatible,
    explanation,
  };
}
