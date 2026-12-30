export type YoloRecommendation =
  | "likely_completed"
  | "possibly_incomplete"
  | "inconclusive"
  | "insufficient_evidence";

export interface YoloDetectionItem {
  class_id: number;
  class_name: string;
  confidence: number;
  bbox_xyxy: { x1: number; y1: number; x2: number; y2: number };
  bbox_norm: { x1: number; y1: number; x2: number; y2: number };
}

export interface YoloVerificationResponse {
  available: true;
  complaint_id: string;
  model_version: string;
  model_loaded: boolean;
  inference_mode: "YOLO_AND_OPENCV" | "OPENCV_DEGRADED_MODE";
  before_detections: YoloDetectionItem[];
  after_detections: YoloDetectionItem[];
  before_quality: {
    readable: boolean;
    width: number | null;
    height: number | null;
    blur_score: number | null;
    is_blurry: boolean;
    issues: string[];
  };
  after_quality: {
    readable: boolean;
    width: number | null;
    height: number | null;
    blur_score: number | null;
    is_blurry: boolean;
    issues: string[];
  };
  visual_comparison: {
    alignment_method: string;
    good_matches: number;
    inliers: number;
    inlier_ratio: number | null;
    correspondence_reliable: boolean;
    visual_change_score: number | null;
    note: string;
  };
  defect_summary: {
    mode: "YOLO_AND_OPENCV" | "OPENCV_DEGRADED_MODE";
    model_loaded: boolean;
    defects_before_count: number | null;
    defects_after_count: number | null;
    defect_classes_before: string[];
    defect_classes_after: string[];
    remaining_defects: string[];
    improvement_observed: boolean | null;
  };
  limitations: string[];
  ai_recommendation: YoloRecommendation;
  officer_summary: string;
  human_review_required: boolean;
  disclaimer: string;
}

export interface YoloUnavailableResult {
  available: false;
  reason: string;
}

/**
 * Calls the independent Python FastAPI YOLO verification microservice.
 * Always fails gracefully when AI_VERIFICATION_URL is unset or unreachable.
 */
export async function callYoloVerificationService(params: {
  complaintId: string;
  beforeBuffer: Buffer;
  afterBuffer: Buffer;
  beforeMime?: string;
  afterMime?: string;
  timeoutMs?: number;
}): Promise<YoloVerificationResponse | YoloUnavailableResult> {
  const baseUrl = process.env.AI_VERIFICATION_URL?.trim().replace(/\/+$/, "");
  if (!baseUrl) {
    return {
      available: false,
      reason: "AI_VERIFICATION_URL is not configured; skipped external YOLO microservice.",
    };
  }

  const apiKey = process.env.AI_SERVICE_API_KEY?.trim() || "";
  const timeoutMs = params.timeoutMs ?? Number(process.env.AI_VERIFICATION_TIMEOUT_MS || 15_000);

  const form = new FormData();
  form.set("complaint_id", params.complaintId);
  form.set(
    "before_image",
    new Blob([new Uint8Array(params.beforeBuffer)], { type: params.beforeMime || "image/jpeg" }),
    "before.jpg"
  );
  form.set(
    "after_image",
    new Blob([new Uint8Array(params.afterBuffer)], { type: params.afterMime || "image/jpeg" }),
    "after.jpg"
  );

  try {
    const res = await fetch(`${baseUrl}/ai/verify`, {
      method: "POST",
      headers: apiKey ? { "X-AI-Service-Key": apiKey } : undefined,
      body: form,
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!res.ok) {
      return {
        available: false,
        reason: `YOLO service returned HTTP ${res.status}.`,
      };
    }

    const data = (await res.json()) as Omit<YoloVerificationResponse, "available">;
    return { available: true, ...data };
  } catch (err) {
    return {
      available: false,
      reason: err instanceof Error ? `YOLO service unavailable: ${err.message}` : "YOLO service unreachable.",
    };
  }
}
