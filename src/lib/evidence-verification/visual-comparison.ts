import {
  computeHistogramDeltaPct,
  computePerceptualHash,
  computeSha256,
  hammingDistance,
  hashSimilarityPct,
} from "./image-hash";
import { getPerceptualThresholdBits, type VisualComparisonResult } from "./verification-types";

export async function compareBeforeAfterImages(params: {
  originalBuffer: Buffer | null;
  completionBuffer: Buffer | null;
  originalWidth?: number | null;
  originalHeight?: number | null;
  completionWidth?: number | null;
  completionHeight?: number | null;
}): Promise<VisualComparisonResult> {
  const originalAvailable = Boolean(params.originalBuffer && params.originalBuffer.length > 0);
  const completionAvailable = Boolean(params.completionBuffer && params.completionBuffer.length > 0);

  if (!originalAvailable || !completionAvailable) {
    return {
      originalAvailable,
      completionAvailable,
      exactDuplicate: false,
      perceptualSimilarityPct: null,
      hammingDistance: null,
      aspectRatioDelta: null,
      histogramDeltaPct: null,
      assessment: "UNAVAILABLE",
      summary: !originalAvailable
        ? "Original citizen photograph unavailable for side-by-side comparison; officer visual review required."
        : "Completion photograph unavailable for visual comparison.",
      methodNote: "Comparison skipped due to missing image buffer.",
      aiVisionNote: null,
    };
  }

  const origBuf = params.originalBuffer!;
  const compBuf = params.completionBuffer!;
  const origSha = computeSha256(origBuf);
  const compSha = computeSha256(compBuf);

  if (origSha === compSha) {
    return {
      originalAvailable: true,
      completionAvailable: true,
      exactDuplicate: true,
      perceptualSimilarityPct: 100,
      hammingDistance: 0,
      aspectRatioDelta: 0,
      histogramDeltaPct: 0,
      assessment: "EXACT_COPY",
      summary: "Completion image is byte-for-byte identical to the original citizen photograph.",
      methodNote: "SHA-256 cryptographic match.",
      aiVisionNote: null,
    };
  }

  const [origHash, compHash] = await Promise.all([
    computePerceptualHash(origBuf),
    computePerceptualHash(compBuf),
  ]);
  const dist = hammingDistance(origHash.phash, compHash.phash);
  const simPct = hashSimilarityPct(dist);
  const histDelta = computeHistogramDeltaPct(origBuf, compBuf);
  const threshold = getPerceptualThresholdBits();

  let aspectRatioDelta: number | null = null;
  if (
    params.originalWidth &&
    params.originalHeight &&
    params.completionWidth &&
    params.completionHeight
  ) {
    const arA = params.originalWidth / params.originalHeight;
    const arB = params.completionWidth / params.completionHeight;
    aspectRatioDelta = Math.round(Math.abs(arA - arB) * 100) / 100;
  }

  let assessment: VisualComparisonResult["assessment"];
  let summary: string;

  if (dist !== null && dist <= threshold) {
    assessment = "VERY_SIMILAR_POSSIBLE_DUPLICATE";
    summary = `High perceptual similarity (${simPct}%, Hamming ${dist} bits) with low histogram change (${histDelta}%). Possible reused/resized photo — officer review required.`;
  } else if (histDelta >= 35) {
    assessment = "SIGNIFICANT_CHANGE_DETECTED";
    summary = `Images are not exact duplicates and show significant visual change (histogram delta ${histDelta}%, similarity ${simPct ?? "N/A"}%). Possible repair observed — human verification required.`;
  } else {
    assessment = "VISUAL_CHANGE_DETECTED";
    summary = `Images are not exact duplicates; moderate visual difference detected (histogram delta ${histDelta}%). Human verification required to confirm actual repair.`;
  }

  return {
    originalAvailable: true,
    completionAvailable: true,
    exactDuplicate: false,
    perceptualSimilarityPct: simPct,
    hammingDistance: dist,
    aspectRatioDelta,
    histogramDeltaPct: histDelta,
    assessment,
    summary,
    methodNote: `Method: SHA-256 + ${origHash.method} + 16-bin histogram delta. Similarity alone does not prove repair success or fraud.`,
    aiVisionNote: null,
  };
}
