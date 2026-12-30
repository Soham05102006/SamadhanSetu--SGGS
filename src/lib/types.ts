export type UserRole =
  | "CITIZEN"
  | "DEPT_STAFF"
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
  sessionId?: string | null;
  isAuthenticated?: boolean;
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
  mustChangePassword?: boolean;
  mfaVerified?: boolean;
}

export interface UserAccountRecord {
  user_id: string;
  email_demo: string;
  full_name: string;
  role: UserRole;
  is_active: boolean;
  departmentIds: string[];
  categoryIds: string[];
  assigned_region?: string | null;
  designation?: string | null;
  permissions?: OfficerPermissions;
  created_at: string;
}

export interface OfficerPermissions {
  can_resolve_routine: boolean;
  can_create_work_order: boolean;
  can_quarantine_spam: boolean;
  can_request_info: boolean;
  can_escalate: boolean;
  can_reassign_team: boolean;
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
  assignment_rule?: string;
  escalation_hours?: number;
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
  latitude?: number | null;
  longitude?: number | null;
  resolved_address?: string | null;
  ward_name?: string | null;
  location_method?: string | null;
  location_selected_at?: string | null;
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
  assigned_officer_name?: string | null;
  sla_due_date?: string;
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
  response_deadline_at?: string | null;
  reminder_count?: number;
  last_reminded_at?: string | null;
  followup_count?: number;
  last_followup_at?: string | null;
  citizen_response_state?: string;
  requires_officer_attention?: number | boolean;
  delivery_status?: string;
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
  latitude?: number | null;
  longitude?: number | null;
  resolved_address?: string | null;
  ward_name?: string | null;
  location_method?: string | null;
  location_selected_at?: string | null;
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


export interface OfficerLeaveRequestRecord {
  leave_id: string;
  officer_user_id: string;
  officer_name: string;
  officer_role: string;
  officer_designation?: string;
  department_ids?: string[];
  department_names?: string[];
  leave_type: string;
  start_date: string;
  end_date: string;
  reason: string;
  status: "Pending" | "Approved" | "Rejected" | "Cancelled";
  replacement_user_id: string | null;
  replacement_name?: string | null;
  admin_remarks: string | null;
  reviewed_by_user_id: string | null;
  reviewed_by_name: string | null;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
  evidence?: StaffTaskEvidenceRecord[];
}

export interface ComplaintReassignmentRecord {
  reassignment_id: string;
  grievance_id: string;
  from_user_id: string | null;
  from_user_name: string | null;
  to_user_id: string;
  to_user_name: string;
  from_department_id: string | null;
  to_department_id: string | null;
  leave_id: string | null;
  reason: string;
  status: "Pending" | "Completed" | "Cancelled";
  acted_by_user_id: string;
  acted_by_name: string;
  created_at: string;
}

export interface SlaEscalationRuleRecord {
  rule_id: string;
  level_order: number;
  level_name: string;
  trigger_condition: string;
  threshold_pct: number;
  escalate_to_role: string;
  auto_notify: boolean;
  description: string;
  is_active: boolean;
  updated_at: string;
}

export interface CommunicationDispatchRecord {
  dispatch_id: string;
  audience_type: "CITIZEN" | "CATEGORY_OFFICER" | "DEPT_OFFICER" | "ALL_STAFF" | "ANNOUNCEMENT";
  recipient_user_id: string | null;
  recipient_label: string;
  channel: "PORTAL_INBOX" | "EMAIL" | "WHATSAPP";
  subject: string;
  body: string;
  related_grievance_id: string | null;
  delivery_status:
    | "DELIVERED_IN_PORTAL"
    | "PUBLISHED"
    | "FAILED_NOT_CONFIGURED"
    | "BLOCKED_OPT_OUT"
    | "BLOCKED_POLICY";
  status_detail: string;
  sender_user_id: string;
  sender_name: string;
  created_at: string;
}

export interface SystemSettingRecord {
  setting_key: string;
  setting_value: string;
  category: "GENERAL" | "AI_POLICY" | "NOTIFICATIONS" | "SECURITY";
  description: string;
  updated_by: string | null;
  updated_at: string;
}

export interface RolePermissionRecord {
  role: UserRole;
  permission_key: string;
  allowed: boolean;
  locked: boolean;
  description: string;
  updated_at: string;
}

export interface StaffAssignedComplaintSummary {
  grievance_id: string;
  subcategory: string;
  status: string;
  priority: PriorityLevel;
  broad_location_taluka: string;
  broad_location_locality: string;
  latitude?: number | null;
  longitude?: number | null;
  resolved_address?: string | null;
  ward_name?: string | null;
  location_method?: string | null;
  location_selected_at?: string | null;
  submission_date: string;
  resolution_date: string | null;
  sla_days: number;
  is_overdue: boolean;
}

export interface DepartmentStaffMemberRecord {
  staff_id: string;
  department_id: string;
  department_name?: string;
  reporting_officer_id: string;
  full_name: string;
  designation: string;
  unit_name: string;
  email_demo: string;
  mobile_demo: string;
  assigned_taluka: string;
  status: "Active" | "On Field" | "On Leave" | "Inactive";
  verification_status: string;
  active_cases: number;
  is_team_lead: boolean;
  joined_date: string;
  created_at: string;
  total_assigned?: number;
  solved_count?: number;
  pending_count?: number;
  in_progress_count?: number;
  overdue_count?: number;
  solve_rate_pct?: number;
  assigned_complaints?: StaffAssignedComplaintSummary[];
}

export interface DepartmentTeamSummary {
  totalStaff: number;
  activeCount: number;
  onFieldCount: number;
  onLeaveCount: number;
  totalAssigned: number;
  totalSolved: number;
  totalPending: number;
  totalOverdue: number;
  unassignedCount: number;
}

export interface StaffProfileSessionRecord {
  session_id: string;
  browser_label: string;
  device_label: string;
  ip_hint: string;
  status: "ACTIVE" | "REVOKED";
  created_at: string;
  last_active_at: string;
  is_current: boolean;
}

export interface StaffProfileData {
  user_id: string;
  email_demo: string;
  full_name: string;
  first_name: string;
  last_name: string;
  phone: string;
  role: Exclude<UserRole, "CITIZEN">;
  role_label: string;
  designation: string;
  department_label: string;
  department_ids: string[];
  department_names: string[];
  category_ids: string[];
  assigned_region: string | null;
  account_status: string;
  is_active: boolean;
  preferred_language: "en" | "hi" | "mr";
  avatar_url: string | null;
  has_password_set: boolean;
  must_change_password: boolean;
  two_factor_enabled: boolean;
  last_login_at: string | null;
  password_updated_at: string | null;
  created_at: string;
  permissions: OfficerPermissions;
  read_only_supervisory: boolean;
  auth_mode: string;
}

export type StaffTaskStatus =
  | "Assigned"
  | "In Progress"
  | "Evidence Submitted"
  | "Under Review"
  | "Returned for Correction"
  | "Completed"
  | "Cancelled";

export type GoogleCalendarConnectionStatus =
  | "CONNECTED"
  | "REVOKED"
  | "EXPIRED"
  | "DISCONNECTED";

export type GoogleCalendarSyncStatus =
  | "SYNCED"
  | "PENDING"
  | "FAILED"
  | "NOT_CONNECTED"
  | "CANCELLED";

export interface StaffTaskRecord {
  task_id: string;
  grievance_id: string;
  department_id: string;
  department_name?: string;
  assigned_staff_id: string;
  assigned_user_id: string | null;
  assigned_staff_name?: string;
  assigned_by_user_id: string;
  assigned_by_name?: string;
  title: string;
  instructions: string;
  priority: PriorityLevel;
  location_text: string;
  taluka: string;
  locality: string;
  task_date?: string | null;
  due_date: string | null;
  due_time?: string | null;
  submission_date?: string | null;
  completed_at?: string | null;
  status: StaffTaskStatus;
  progress_note: string | null;
  incomplete_reason: string | null;
  is_incomplete_report: boolean;
  reviewer_user_id: string | null;
  reviewer_comment: string | null;
  reviewed_at: string | null;
  google_event_id?: string | null;
  google_calendar_id?: string | null;
  google_event_link?: string | null;
  google_sync_status?: GoogleCalendarSyncStatus;
  google_sync_error?: string | null;
  google_last_synced_at?: string | null;
  created_at: string;
  updated_at: string;
  evidence?: StaffTaskEvidenceRecord[];
}

export interface StaffTaskEvidenceRecord {
  evidence_id: string;
  task_id: string;
  grievance_id: string;
  submitted_by_user_id: string;
  completion_status: "COMPLETED" | "INCOMPLETE";
  work_performed: string;
  completion_notes: string;
  incomplete_reason: string | null;
  work_completed_date: string | null;
  file_name: string | null;
  mime_type: string | null;
  size_bytes: number;
  storage_path: string | null;
  review_status: "PENDING" | "APPROVED" | "RETURNED";
  reviewer_comment: string | null;
  created_at: string;
}
