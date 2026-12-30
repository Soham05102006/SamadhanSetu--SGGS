export type PolicyVersionStatus =
  | "DRAFT"
  | "VALIDATED"
  | "APPROVED"
  | "SCHEDULED"
  | "ACTIVE"
  | "ARCHIVED"
  | "ROLLED_BACK"
  | "INVALID";

export type PolicyValidationStatus = "PENDING" | "VALID" | "INVALID";
export type PolicyFieldType = "text" | "integer" | "boolean" | "enum";
export type PolicyEvidenceMode = "standard" | "before_after" | "officer_note";
export type PolicyRiskLevel = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
export type PolicyApprovalStatus =
  | "NOT_REQUIRED"
  | "PENDING"
  | "APPROVED"
  | "REJECTED"
  | "CHANGES_REQUESTED";
export type PolicyRolloutMode = "FULL" | "SHADOW" | "CANARY";

export interface PolicyDepartmentInput {
  department_id: string;
  department_name: string;
  service_scope: string;
  jurisdiction_type: string;
  jurisdiction_mapping: string;
  contact_email_demo: string;
  contact_channel: string;
  mock_webhook_id: string;
  is_real_contact: boolean;
  notes: string;
  active?: boolean;
}

export interface PolicyCategoryInput {
  category_id: string;
  category: string;
  subcategory: string;
  responsible_department_id: string;
  responsible_department: string;
  default_assignee: string;
  sla_days: number;
  sensitive: boolean;
  identity_hiding: boolean;
  default_priority: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
  auto_resolution_allowed: boolean;
  policy_note: string;
  required_fields: string[];
  evidence_mode: PolicyEvidenceMode;
  escalation_hours: string;
  label_en?: string;
  label_hi?: string;
  label_mr?: string;
}

export interface PolicyFieldInput {
  field_id: string;
  prompt: string;
  type: PolicyFieldType;
  constraint: string;
  sort_order: number;
}

export interface PolicyLocalRuleInput {
  category_id: string;
  taluka: string;
  department_id: string;
  sla_days: number;
  require_review: boolean;
}

export interface PolicyPackageRawFiles {
  department_directory_csv: string;
  grievance_category_master_csv: string;
  local_rules_csv: string;
  fields_csv: string;
}

export interface ParsedPolicyPackage {
  departments: PolicyDepartmentInput[];
  categories: PolicyCategoryInput[];
  localRules: PolicyLocalRuleInput[];
  fields: PolicyFieldInput[];
  parseIssues: PolicyValidationIssue[];
}

export interface PolicyValidationIssue {
  severity: "error" | "warning" | "info";
  file: string;
  row: number | null;
  column?: string;
  code: string;
  message: string;
  suggestion?: string;
}

export interface PolicyValidationReport {
  valid: boolean;
  errors: PolicyValidationIssue[];
  warnings: PolicyValidationIssue[];
  infos: PolicyValidationIssue[];
  summary: {
    departmentsCount: number;
    categoriesCount: number;
    localRulesCount: number;
    fieldsCount: number;
  };
}

export interface PolicyManifest {
  algorithm: "SHA-256";
  packageHash: string;
  fileHashes: Record<string, string>;
  filesIncluded: string[];
  canonicalRowCounts: {
    departments: number;
    categories: number;
    localRules: number;
    fields: number;
  };
  generatedAt: string;
}

export interface PolicyRiskSummary {
  level: PolicyRiskLevel;
  score: number;
  reasons: string[];
  requiresApproval: boolean;
  blocksOneClickActivation: boolean;
}

export interface PolicyVersionRecord {
  version_id: string;
  version_name: string;
  description: string;
  status: PolicyVersionStatus;
  validation_status: PolicyValidationStatus;
  validation_report: PolicyValidationReport;
  checksum: string;
  manifest?: PolicyManifest | null;
  file_hashes?: Record<string, string>;
  risk_level?: PolicyRiskLevel;
  risk_summary?: PolicyRiskSummary | null;
  approval_status?: PolicyApprovalStatus;
  approved_by?: string | null;
  approved_at?: string | null;
  approval_comment?: string | null;
  uploaded_by: string | null;
  created_at: string;
  activated_at: string | null;
  activated_by?: string | null;
  activation_reason?: string | null;
  scheduled_for?: string | null;
  scheduled_by?: string | null;
  rolled_back_by?: string | null;
  rolled_back_at?: string | null;
  rollback_reason?: string | null;
  rollout_mode?: PolicyRolloutMode;
  rollout_percentage?: number;
  auto_rollback_threshold?: number | null;
  environment?: string;
  previous_active_version_id: string | null;
  duplicate_of_version_ids?: string[];
}

export interface ActivePolicySnapshot {
  version: PolicyVersionRecord;
  departments: PolicyDepartmentInput[];
  categories: PolicyCategoryInput[];
  fields: PolicyFieldInput[];
  localRules: PolicyLocalRuleInput[];
}

export interface PolicyActivationLogRecord {
  log_id: string;
  action_type: string;
  from_version_id: string | null;
  to_version_id: string;
  actor_user_id: string | null;
  actor_name: string;
  summary: string;
  details_json: string;
  created_at: string;
}

export type PolicyDiffFilterTag =
  | "added"
  | "removed"
  | "changed"
  | "department"
  | "sla"
  | "evidence"
  | "priority"
  | "sensitive"
  | "high_risk";

export interface PolicyDiffItem {
  itemType: "category" | "local_rule" | "field";
  changeType: "ADDED" | "REMOVED" | "CHANGED";
  policyId: string;
  categoryName: string;
  oldDepartment: string | null;
  newDepartment: string | null;
  oldSlaDays: number | null;
  newSlaDays: number | null;
  oldEvidenceMode: string | null;
  newEvidenceMode: string | null;
  oldPriority: string | null;
  newPriority: string | null;
  oldHumanReview: boolean | null;
  newHumanReview: boolean | null;
  riskLevel: PolicyRiskLevel;
  productionImpact: string;
  filterTags: PolicyDiffFilterTag[];
}

export interface DetailedPolicyDiff {
  heading: string;
  newVersionId: string;
  oldVersionId: string | null;
  changedFiles: string[];
  identicalFiles: string[];
  identicalContent: boolean;
  riskSummary: PolicyRiskSummary;
  counts: {
    added: number;
    removed: number;
    changed: number;
    departmentChanges: number;
    slaChanges: number;
    evidenceChanges: number;
    priorityChanges: number;
    sensitiveChanges: number;
    highRiskChanges: number;
  };
  items: PolicyDiffItem[];
}

export interface PolicyDecisionRecord {
  decision_id: string;
  grievance_id: string;
  policy_version_id: string;
  matched_category_id: string;
  matched_rule_summary: string;
  department_id: string;
  department_name: string;
  sla_days: number;
  priority: string;
  confidence: number;
  locality_rule_used: boolean;
  human_review_required: boolean;
  human_review_status: string;
  overridden_by_officer: boolean;
  override_reason: string | null;
  shadow_version_id?: string | null;
  shadow_department_id?: string | null;
  shadow_differs?: boolean;
  explanation: {
    steps: string[];
    matchedKeywords?: string[];
    localRuleTaluka?: string | null;
    escalationHours?: string;
    evidenceMode?: string;
  };
  created_at: string;
}

export interface PolicyApprovalRequestRecord {
  request_id: string;
  version_id: string;
  compared_against_version_id: string | null;
  risk_level: PolicyRiskLevel;
  risk_summary: PolicyRiskSummary;
  diff_summary_json: string;
  status: PolicyApprovalStatus;
  requested_by: string;
  requested_by_name: string;
  request_comment: string;
  reviewed_by: string | null;
  reviewed_by_name: string | null;
  review_comment: string | null;
  created_at: string;
  reviewed_at: string | null;
}
