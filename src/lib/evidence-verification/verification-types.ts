export type VerificationStatus =
  | "PENDING"
  | "PROCESSING"
  | "VERIFIED_FOR_REVIEW"
  | "REVIEW_REQUIRED"
  | "SUSPICIOUS"
  | "APPROVED"
  | "REJECTED"
  | "ADDITIONAL_EVIDENCE_REQUIRED";

export type CheckStatus = "PASSED" | "WARNING" | "SUSPICIOUS" | "UNAVAILABLE" | "INFO";

export type OfficerDecisionType =
  | "APPROVED"
  | "REJECTED"
  | "ADDITIONAL_EVIDENCE_REQUIRED"
  | "SENT_BACK";

export const REJECTION_REASON_PRESETS = [
  { code: "ORIGINAL_REUSED", label: "Original citizen photograph reused" },
  { code: "INCORRECT_LOCATION", label: "Incorrect or mismatched location" },
  { code: "INSUFFICIENT_EVIDENCE", label: "Insufficient repair evidence" },
  { code: "UNRELATED_IMAGE", label: "Image appears unrelated to the complaint" },
  { code: "ADDITIONAL_PHOTO_REQUIRED", label: "Additional photograph required" },
  { code: "CUSTOM", label: "Other (custom reason)" },
] as const;

export interface VerificationCheckRecord {
  check_id: string;
  verification_id: string;
  check_key: string;
  check_label: string;
  status: CheckStatus;
  summary: string;
  details: Record<string, unknown>;
  created_at: string;
}

export interface EvidenceMetadataResult {
  format: string;
  width: number | null;
  height: number | null;
  sizeBytes: number;
  sha256: string;
  cameraMake: string | null;
  cameraModel: string | null;
  exifDateTime: string | null;
  exifLat: number | null;
  exifLng: number | null;
  hasExifGps: boolean;
  hasExifTimestamp: boolean;
  uploadTimestamp: string;
  timestampWarnings: string[];
  notes: string[];
}

export interface LocationVerificationResult {
  status: "CONSISTENT" | "MISMATCH" | "UNAVAILABLE";
  toleranceMeters: number;
  citizenCoords: { lat: number; lng: number } | null;
  submittedCoords: { lat: number; lng: number; accuracyMeters?: number | null } | null;
  exifCoords: { lat: number; lng: number } | null;
  distanceSubmittedToCitizenMeters: number | null;
  distanceExifToCitizenMeters: number | null;
  distanceExifToSubmittedMeters: number | null;
  summary: string;
  warnings: string[];
}

export interface DuplicateMatchRef {
  sourceType: "CITIZEN_ORIGINAL" | "SAME_TASK" | "OTHER_GRIEVANCE";
  sourceId: string;
  grievanceId: string | null; // null if redacted for unauthorized viewer
  matchType: "EXACT_SHA256" | "PERCEPTUAL_SIMILAR";
  similarityPct: number;
  hammingDistance: number | null;
}

export interface DuplicateDetectionResult {
  status: "EXACT_DUPLICATE" | "POSSIBLE_DUPLICATE" | "NO_DUPLICATE";
  exactMatchCount: number;
  similarMatchCount: number;
  highestSimilarityPct: number;
  matches: DuplicateMatchRef[];
  summary: string;
  warnings: string[];
}

export interface VisualComparisonResult {
  originalAvailable: boolean;
  completionAvailable: boolean;
  exactDuplicate: boolean;
  perceptualSimilarityPct: number | null;
  hammingDistance: number | null;
  aspectRatioDelta: number | null;
  histogramDeltaPct: number | null;
  assessment:
    | "EXACT_COPY"
    | "VERY_SIMILAR_POSSIBLE_DUPLICATE"
    | "VISUAL_CHANGE_DETECTED"
    | "SIGNIFICANT_CHANGE_DETECTED"
    | "UNAVAILABLE";
  summary: string;
  methodNote: string;
  aiVisionNote: string | null;
}

export interface VerificationReportView {
  verification_id: string;
  grievance_id: string;
  task_id: string;
  evidence_id: string;
  original_attachment_id: string | null;
  version_number: number;
  verification_status: VerificationStatus;
  duplicate_result: string | null;
  location_result: string | null;
  metadata_result: string | null;
  visual_comparison_result: string | null;
  warning_count: number;
  warnings: string[];
  details: {
    duplicate?: DuplicateDetectionResult;
    location?: LocationVerificationResult;
    metadata?: EvidenceMetadataResult;
    visualComparison?: VisualComparisonResult;
    disclaimer?: string;
  };
  report_text: string;
  confidence_note: string;
  created_at: string;
  updated_at: string;
  checks: VerificationCheckRecord[];
  reviews: Array<{
    review_id: string;
    decision: OfficerDecisionType;
    reason_code: string | null;
    reason_text: string;
    reviewer_user_id: string;
    reviewer_name: string;
    reviewer_role: string;
    created_at: string;
  }>;
}

export function getGpsToleranceMeters(): number {
  const raw = Number(process.env.EVIDENCE_GPS_TOLERANCE_METERS);
  if (Number.isFinite(raw) && raw >= 20 && raw <= 10_000) return Math.round(raw);
  return 250;
}

export function getPerceptualThresholdBits(): number {
  const raw = Number(process.env.EVIDENCE_PHASH_THRESHOLD_BITS);
  if (Number.isFinite(raw) && raw >= 2 && raw <= 20) return Math.round(raw);
  return 10;
}
