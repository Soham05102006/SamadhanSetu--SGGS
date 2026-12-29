export type HotspotSeverityLevel = "LOW" | "MODERATE" | "HIGH" | "CRITICAL";

export type HotspotPatternType =
  | "HIGH_FREQUENCY"
  | "SLOWLY_GROWING"
  | "SUDDEN_OUTBREAK"
  | "PERSISTENT_UNRESOLVED"
  | "REPEATED_REPAIR_FAILURE"
  | "SEASONAL_PATTERN"
  | "MULTI_CATEGORY"
  | "DEPARTMENTAL_HOTSPOT"
  | "CRITICAL_INFRASTRUCTURE"
  | "EMERGING_HOTSPOT";

export type HotspotTrendDirection = "SURGING" | "GROWING" | "STABLE" | "DECLINING" | "INSUFFICIENT_DATA";

export type LocationPrecision = "EXACT_COORDS" | "WARD" | "LOCALITY" | "TALUKA_FALLBACK" | "INSUFFICIENT";

export type HotspotStatus = "ACTIVE" | "ACKNOWLEDGED" | "PREVENTIVE_ACTION_PLANNED" | "RESOLVED" | "DISMISSED";

export type TimeWindowKey = "24h" | "7d" | "30d" | "90d" | "6m" | "12m" | "custom";

export interface RawGrievanceInput {
  grievance_id: string;
  complaint_text: string;
  language?: string | null;
  category_id?: string | null;
  category: string;
  subcategory: string;
  department_id: string;
  department_name?: string | null;
  broad_location_taluka: string;
  broad_location_locality: string;
  ward_name?: string | null;
  resolved_address?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  submission_date: string;
  resolution_date?: string | null;
  status: string;
  resolution_text?: string | null;
  resolution_actor?: string | null;
  priority: string;
  reopen_count?: number | null;
  citizen_user_id?: string | null;
  citizen_contact?: string | null;
  is_quarantined?: number | boolean | null;
  ai_confidence?: number | null;
}

export interface NormalizedComplaint {
  grievance_id: string;
  original_text: string;
  sanitized_text: string;
  language: string;
  prompt_injection_detected: boolean;
  official_category_id: string;
  official_category: string;
  official_subcategory: string;
  normalized_category: string;
  normalized_issue_group: string;
  civic_concepts: string[];
  department_id: string;
  department_name: string;
  taluka: string;
  locality: string;
  normalized_locality: string;
  ward_name: string | null;
  landmark_tokens: string[];
  latitude: number | null;
  longitude: number | null;
  has_valid_coords: boolean;
  location_precision: LocationPrecision;
  submission_date: string;
  submission_ts: number;
  resolution_date: string | null;
  resolution_ts: number | null;
  status: string;
  is_resolved: boolean;
  reopen_count: number;
  priority: string;
  severity_weight: number;
  is_safety_hazard: boolean;
  citizen_hash: string;
  has_citizen_identifier: boolean;
  tokens: string[];
}

export interface HotspotScoringWeights {
  complaint_frequency: number;
  distinct_citizens: number;
  severity: number;
  recent_growth: number;
  recurrence_after_resolution: number;
  duration: number;
  geographical_concentration: number;
}

export interface HotspotConfig {
  dbscan_radius_km: number;
  min_cluster_size: number;
  emerging_min_count: number;
  safety_min_count: number;
  duplicate_window_minutes: number;
  bulk_burst_window_minutes: number;
  bulk_burst_threshold: number;
  weights: HotspotScoringWeights;
  thresholds: {
    moderate: number;
    high: number;
    critical: number;
  };
}

export const DEFAULT_HOTSPOT_CONFIG: HotspotConfig = {
  dbscan_radius_km: 0.75,
  min_cluster_size: 3,
  emerging_min_count: 2,
  safety_min_count: 2,
  duplicate_window_minutes: 30,
  bulk_burst_window_minutes: 10,
  bulk_burst_threshold: 8,
  weights: {
    complaint_frequency: 20,
    distinct_citizens: 15,
    severity: 15,
    recent_growth: 15,
    recurrence_after_resolution: 15,
    duration: 10,
    geographical_concentration: 10,
  },
  thresholds: {
    moderate: 25,
    high: 50,
    critical: 75,
  },
};

export interface DuplicateAnnotation {
  grievance_id: string;
  is_duplicate: boolean;
  duplicate_of: string | null;
  relationship_type: "PRIMARY" | "RELATED_CATEGORY" | "DUPLICATE_SUPPRESSED" | "RECURRENCE_AFTER_RESOLUTION";
  matching_confidence: number;
  is_bulk_suspect: boolean;
}

export interface GeoClusterCandidate {
  cluster_key: string;
  location_identifier: string;
  location_name: string;
  taluka: string;
  locality: string;
  ward_name: string | null;
  latitude: number | null;
  longitude: number | null;
  location_precision: LocationPrecision;
  geo_concentration: number;
  complaints: NormalizedComplaint[];
}

export interface TemporalAnalysisResult {
  count_24h: number;
  count_7d: number;
  count_30d: number;
  count_90d: number;
  count_180d: number;
  count_365d: number;
  prev_7d: number;
  prev_30d: number;
  growth_rate_pct: number;
  trend_direction: HotspotTrendDirection;
  duration_days: number;
  recurrence_after_resolution_count: number;
  resolved_count: number;
  unresolved_count: number;
  is_seasonal: boolean;
  seasonal_evidence: string | null;
  patterns: HotspotPatternType[];
  timeline_buckets: Array<{ date: string; count: number; resolved: number; recurring: number }>;
}

export interface ScoreBreakdown {
  complaint_frequency: number;
  distinct_citizens: number;
  severity: number;
  recent_growth: number;
  recurrence_after_resolution: number;
  duration: number;
  geographical_concentration: number;
  safety_override_applied: boolean;
}

export interface HotspotScoreResult {
  hotspot_score: number;
  confidence_score: number;
  data_coverage: number;
  severity_level: HotspotSeverityLevel;
  breakdown: ScoreBreakdown;
}

export interface HotspotInsightRecord {
  id: string;
  hotspot_id: string;
  insight_type: "ROOT_CAUSE_HYPOTHESIS" | "PREVENTIVE_ACTION" | "EVIDENCE_SUMMARY";
  explanation: string;
  suggested_action: string;
  evidence_reference: string;
  suggested_department_id: string | null;
  suggested_priority: string;
  human_verification_required: boolean;
  is_hypothesis: boolean;
  confidence: number;
}

export interface HotspotSummaryDTO {
  hotspot_id: string;
  location_identifier: string;
  location_name: string;
  taluka: string;
  locality: string;
  ward_name: string | null;
  latitude: number | null;
  longitude: number | null;
  location_precision: LocationPrecision;
  primary_category: string;
  related_categories: string[];
  department_id: string | null;
  department_name: string | null;
  pattern_types: HotspotPatternType[];
  hotspot_score: number;
  confidence_score: number;
  data_coverage: number;
  severity_level: HotspotSeverityLevel;
  trend_direction: HotspotTrendDirection;
  complaint_count: number;
  distinct_citizen_count: number;
  duplicate_suppressed_count: number;
  recurrence_count: number;
  first_detected_at: string;
  last_reported_at: string;
  last_updated_at: string;
  status: HotspotStatus;
  is_insufficient_data: boolean;
  is_bulk_flagged: boolean;
  explanation_text: string;
  suggested_action: string;
  score_breakdown: ScoreBreakdown;
}
