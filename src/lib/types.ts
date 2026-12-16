export type UserRole =
  | "CITIZEN"
  | "DEPT_OFFICER"
  | "CATEGORY_OFFICER"
  | "ADMIN";

export type PriorityLevel = "CRITICAL" | "HIGH" | "MEDIUM" | "LOW";

export const REQUEST_CATEGORIES = [
  "Complaint Clarification",
  "Additional Information",
  "Complaint Reassignment",
  "Departmental Assistance",
  "Technical/Portal Issue",
  "Work Order Clarification",
  "Resolution Verification",
  "Administrative Approval",
  "General Request",
  "Other",
] as const;

export const REQUEST_STATUSES = [
  "Pending",
  "Accepted",
  "Rejected",
  "Responded",
  "In Progress",
  "Closed",
] as const;

export interface SessionContext {
  userId?: string | null;
  role: UserRole;
  actorName: string;
  departmentId?: string | null;
  categoryId?: string | null;
  departmentIds?: string[];
  categoryIds?: string[];
  isSupervisory?: boolean;
  supervisoryAdminId?: string | null;
  supervisoryAdminName?: string | null;
  readOnly?: boolean;
}

export interface UserAccountRecord {
  user_id: string;
  email_demo: string;
  full_name: string;
  role: UserRole;
  is_active: boolean;
  departmentIds: string[];
  categoryIds: string[];
  created_at: string;
}

export interface DepartmentRecord {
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
}

export interface CategoryRecord {
  category_id: string;
  category: string;
  subcategory: string;
  responsible_department_id: string;
  responsible_department: string;
  default_assignee: string;
  sla_days: number;
  sensitive: boolean;
  identity_hiding: boolean;
  default_priority: PriorityLevel;
  auto_resolution_allowed: boolean;
  policy_note: string;
}

export interface IncidentRecord {
  incident_id: string;
  title: string;
  category_id: string;
  department_id: string;
  taluka: string;
  locality: string;
  status: string;
  priority: PriorityLevel;
  complaint_count: number;
  created_at: string;
  updated_at: string;
}

export interface GrievanceRecord {
  grievance_id: string;
  complaint_text: string;
  language: string;
  category_id: string;
  category: string;
  subcategory: string;
  department_id: string;
  department_name?: string;
  broad_location_taluka: string;
  broad_location_locality: string;
  submission_date: string;
  resolution_date: string | null;
  status: string;
  resolution_text: string | null;
  citizen_feedback: string;
  priority: PriorityLevel;
  sla_days: number;
  sensitive: boolean;
  identity_hiding: boolean;
  resolution_actor: string;
  ai_auto_closed: boolean;
  data_origin: string;
  incident_id: string | null;
  incident_match_status: "NONE" | "CONFIRMED_GROUP" | "POSSIBLE_MATCH";
  incident_match_evidence: string[];
  possible_incident_id: string | null;
  ai_summary: string;
  ai_confidence: number;
  policy_flags: string[];
  completeness_status: "COMPLETE" | "NEEDS_INFO";
  missing_fields: string[];
  citizen_name: string | null;
  citizen_contact: string | null;
  citizen_user_id: string | null;
  is_quarantined: boolean;
  trace_id: string | null;
  sla_risk_level: "LOW" | "MEDIUM" | "HIGH";
  sla_risk_score: number;
  sla_risk_factors: string[];
  routing_mode: string;
  assigned_to_user_id: string | null;
  assigned_team: string | null;
  dispute_reason: string | null;
  reopen_count: number;
  created_at: string;
  updated_at: string;
}

export interface AttachmentRecord {
  attachment_id: string;
  grievance_id: string;
  original_name: string;
  stored_name: string;
  mime_type: string;
  size_bytes: number;
  storage_path: string;
  uploaded_at: string;
}

export interface AuditEventRecord {
  event_id: string;
  grievance_id: string;
  actor_type: "AI" | "HUMAN" | "CITIZEN" | "SYSTEM";
  actor_role: string;
  actor_name: string;
  model_name: string | null;
  confidence: number | null;
  action: string;
  explanation: string;
  evidence: string[];
  policy_rationale: string;
  created_at: string;
}

export interface InfoRequestRecord {
  request_id: string;
  grievance_id: string;
  requested_by_role: string;
  requested_by_name: string;
  question: string;
  citizen_response: string | null;
  status: "OPEN" | "ANSWERED";
  created_at: string;
  responded_at: string | null;
}

export interface AgentRunRecord {
  run_id: string;
  grievance_id: string;
  trace_id: string;
  agent_name: string;
  step_order: number;
  confidence: number | null;
  outcome: string;
  routing_decision: string;
  evidence: string[];
  policy_rule: string;
  action_taken: string | null;
  duration_ms: number;
  created_at: string;
}

export interface MockWorkOrderRecord {
  work_order_id: string;
  grievance_id: string;
  department_id: string;
  title: string;
  status: string;
  actor: string;
  idempotency_key: string;
  created_at: string;
}

export interface MockNotificationRecord {
  notification_id: string;
  grievance_id: string;
  channel: string;
  recipient_demo: string;
  message: string;
  idempotency_key: string;
  created_at: string;
}

export interface SimilarCaseMatch {
  grievance_id: string;
  complaint_text: string;
  status: string;
  broad_location_taluka: string;
  broad_location_locality: string;
  submission_date: string;
  similarityScore: number;
  similarityReason: string;
}

export interface TriagePreviewResult {
  category: CategoryRecord;
  department: DepartmentRecord;
  taluka: string;
  locality: string;
  priority: PriorityLevel;
  priorityRationale: string;
  confidence: number;
  aiSummary: string;
  policyFlags: string[];
  completenessStatus: "COMPLETE" | "NEEDS_INFO";
  missingFields: string[];
  followUpQuestions: string[];
  suspectedSpam: boolean;
  spamReason: string | null;
  matchedIncident: IncidentRecord | null;
  incidentMatchStatus: "NONE" | "CONFIRMED_GROUP" | "POSSIBLE_MATCH";
  incidentMatchEvidence: string[];
  possibleMatchGrievanceId: string | null;
  similarCases: SimilarCaseMatch[];
  evidence: string[];
  policyRationale: string;
}
