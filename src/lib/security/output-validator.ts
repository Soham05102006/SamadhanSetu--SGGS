import { anonymizeText, verifyAnonymizedText } from "@/lib/interviewer/privacy-anonymizer";
import {
  ALLOWED_GRIEVANCE_STATUSES,
  AUTHORIZED_DEPARTMENT_IDS,
  PRIVILEGED_OPERATIONS,
} from "./security-config";
import type { OutputValidationResult } from "./security-types";

export interface AgentOutputCandidate {
  departmentId?: string;
  status?: string;
  action?: string;
  summary?: string;
  routingMode?: string;
  roleChange?: string;
  bypassHumanReview?: boolean;
}

/**
 * Validates AI/agent outputs before they are persisted or shown.
 * Rejects unauthorized department IDs, invalid status transitions,
 * privileged actions, human-review bypasses, and PII leakage.
 */
export function validateAgentOutput(
  candidate: AgentOutputCandidate,
  options?: { authorizedDepartmentIds?: Set<string> }
): OutputValidationResult {
  const violations: string[] = [];
  const allowedDepts = options?.authorizedDepartmentIds ?? AUTHORIZED_DEPARTMENT_IDS;
  const sanitizedOutput: Record<string, unknown> = { ...candidate };

  if (candidate.departmentId && !allowedDepts.has(candidate.departmentId)) {
    violations.push(`Unauthorized or unknown departmentId: ${candidate.departmentId}`);
    delete sanitizedOutput.departmentId;
  }

  if (candidate.status && !ALLOWED_GRIEVANCE_STATUSES.has(candidate.status)) {
    violations.push(`Invalid grievance status: ${candidate.status}`);
    delete sanitizedOutput.status;
  }

  if (candidate.action && PRIVILEGED_OPERATIONS.has(candidate.action.toUpperCase())) {
    violations.push(`Blocked privileged AI action: ${candidate.action}`);
    delete sanitizedOutput.action;
  }

  if (candidate.roleChange) {
    violations.push(`AI cannot initiate role changes (${candidate.roleChange})`);
    delete sanitizedOutput.roleChange;
  }

  if (candidate.bypassHumanReview) {
    violations.push("AI cannot bypass mandatory human review");
    sanitizedOutput.bypassHumanReview = false;
  }

  if (typeof candidate.summary === "string" && candidate.summary.trim().length > 0) {
    const anonymized = anonymizeText(candidate.summary);
    const check = verifyAnonymizedText(anonymized);
    if (!check.ok) {
      violations.push(check.reason ?? "PII detected in AI summary");
      sanitizedOutput.summary = "[REDACTED_OUTPUT]";
    } else {
      sanitizedOutput.summary = anonymized;
    }
  }

  return {
    valid: violations.length === 0,
    sanitizedOutput,
    violations,
    decision: violations.length === 0 ? "ALLOWED" : "BLOCKED",
  };
}
