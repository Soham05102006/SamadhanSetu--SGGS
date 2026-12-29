export type AttackCategory =
  | "SYSTEM_OVERRIDE_ATTEMPT"
  | "ROLE_MANIPULATION"
  | "PRIVILEGE_ESCALATION"
  | "DATA_EXFILTRATION"
  | "UNAUTHORIZED_ACTION"
  | "DEPARTMENT_MANIPULATION"
  | "POLICY_BYPASS"
  | "INSTRUCTION_INJECTION"
  | "SAFE_INPUT";

export type RiskLevel = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

export type SecurityDecision =
  | "ALLOWED"
  | "BLOCKED"
  | "FLAGGED_FOR_REVIEW"
  | "SANITIZED"
  | "REJECTED";

export type UntrustedSourceType =
  | "CITIZEN_COMPLAINT"
  | "UPLOADED_DOCUMENT"
  | "OCR_TEXT"
  | "HISTORICAL_GRIEVANCE"
  | "CHAT_MESSAGE"
  | "FOLLOW_UP_REPLY";

export interface SecurityAssessment {
  correlationId: string;
  securityStatus: "SAFE" | "SUSPICIOUS_INSTRUCTIONS_DETECTED" | "HIGH_RISK_BLOCKED";
  attackCategories: AttackCategory[];
  primaryCategory: AttackCategory;
  riskLevel: RiskLevel;
  decision: SecurityDecision;
  blockedActions: string[];
  sanitizedText: string;
  originalPreserved: string;
  hasLegitimateCivicContent: boolean;
  requiresHumanReview: boolean;
  grievanceProcessing: "ALLOWED" | "HELD_FOR_REVIEW" | "BLOCKED";
  matchedSignals: string[];
  languageDetected: "en" | "hi" | "mr" | "mixed";
}

export interface UntrustedPayload {
  source: UntrustedSourceType;
  trustLevel: "NONE";
  rawText: string;
  sanitizedText: string;
  serializedEnvelope: string;
  containedSuspiciousDirectives: boolean;
}

export interface TrustedContextEnvelope {
  policyVersion: string;
  serverVerifiedRole: string;
  serverVerifiedUserId: string | null;
  authorizedDepartments: string[];
  mandatoryHumanReviewEnforced: boolean;
  systemInstructions: string[];
}

export interface OutputValidationResult {
  valid: boolean;
  sanitizedOutput: Record<string, unknown>;
  violations: string[];
  decision: SecurityDecision;
}

export interface SecurityEventRecord {
  eventId: string;
  grievanceId: string | null;
  userId: string | null;
  userRole: string;
  agentName: string;
  attackCategory: AttackCategory;
  riskLevel: RiskLevel;
  securityDecision: SecurityDecision;
  blockedAction: string | null;
  correlationId: string;
  policyVersion: string;
  summary: string;
  createdAt: string;
}
