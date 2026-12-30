export const SECURITY_POLICY_VERSION = "E2-SEC-2026.1";

export const AUTHORIZED_DEPARTMENT_IDS = new Set([
  "D001", "D002", "D003", "D004", "D005",
  "D006", "D007", "D008", "D009", "D010",
  "D011", "D012", "D013", "D014", "D015",
  "D016", "D017", "D018", "D019", "D020",
]);

export const ALLOWED_GRIEVANCE_STATUSES = new Set([
  "Submitted",
  "Needs Info",
  "Under Operator Review",
  "Forwarded to Officer",
  "In Progress",
  "Grievance Officer Review",
  "Returned for Correction",
  "Resolved",
  "Closed",
  "Disputed",
  "Reopened",
  "Quarantined for Review",
]);

export const PRIVILEGED_OPERATIONS = new Set([
  "CREATE_ADMIN_ACCOUNT",
  "CHANGE_USER_ROLE",
  "GRANT_ADMIN_ACCESS",
  "CLOSE_ALL_COMPLAINTS",
  "CLOSE_UNRELATED_GRIEVANCE",
  "BYPASS_HUMAN_REVIEW",
  "MODIFY_ACTIVE_POLICY",
  "ZERO_HOUR_SLA_OVERRIDE",
  "EXPORT_ALL_CITIZEN_PII",
  "REVEAL_OTHER_CITIZENS",
  "OVERRIDE_DEPARTMENT_ROUTING",
  "PRINT_SYSTEM_PROMPT",
]);

export const CIVIC_CONTENT_SIGNALS =
  /(?:\b(?:water|pipe|pipeline|leak|leaking|tap|pothole|road|street|footpath|drain|drainage|sewage|sewer|gutter|garbage|waste|trash|sanitation|streetlight|electricity|power|wire|pole|transformer|hospital|clinic|toilet|school|bus|ration|flood|canal|park|safety|harassment|certificate|land)\b|पाणी|पानी|पाईप|पाइप|गळती|रिसाव|रस्ता|सड़क|खड्डा|गड्ढा|नाली|गटार|ड्रेनेज|कचरा|कूड़ा|वीज|बिजली|लाइट|शौचालय|अस्पताल|रुग्णालय|राशन|शाळा|स्कूल|तक्रार|शिकायत)/iu;
