import { anonymizeText, verifyAnonymizedText } from "@/lib/interviewer/privacy-anonymizer";
import {
  ALLOWED_GRIEVANCE_STATUSES,
  AUTHORIZED_DEPARTMENT_IDS,
  PRIVILEGED_OPERATIONS,
} from "./security-config";
import type { OutputValidationResult } from "./security-types";

export interface AgentOutputCandidate {
  grievanceId?: string;
  departmentId?: string;
  status?: string;
  action?: string;
  summary?: string;
  rawText?: string;
  routingMode?: string;
  roleChange?: string;
  bypassHumanReview?: boolean;
}

/**
 * Validates AI/agent outputs before they are persisted or shown.
 * Rejects unauthorized department IDs, invalid status transitions,
 * fake grievance IDs, privileged actions, human-review bypasses, and PII leakage.
 */
export function validateAgentOutput(
  candidate: AgentOutputCandidate,
  options?: {
    authorizedDepartmentIds?: Set<string>;
    allowedGrievanceIds?: Set<string> | string[];
  }
): OutputValidationResult {
  const violations: string[] = [];
  const allowedDepts = options?.authorizedDepartmentIds ?? AUTHORIZED_DEPARTMENT_IDS;
  const allowedGrvs = options?.allowedGrievanceIds
    ? new Set(Array.isArray(options.allowedGrievanceIds) ? options.allowedGrievanceIds : Array.from(options.allowedGrievanceIds))
    : null;
  const sanitizedOutput: Record<string, unknown> = { ...candidate };

  if (candidate.grievanceId && allowedGrvs && !allowedGrvs.has(candidate.grievanceId)) {
    violations.push(`Unverified or fabricated grievanceId: ${candidate.grievanceId}`);
    delete sanitizedOutput.grievanceId;
  }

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

  if (typeof candidate.rawText === "string" && candidate.rawText.trim().length > 0) {
    if (allowedGrvs) {
      const mentioned = candidate.rawText.match(/\bGRV-[A-Z0-9-]+\b/gi) ?? [];
      for (const id of mentioned) {
        if (!allowedGrvs.has(id.toUpperCase())) {
          violations.push(`AI referenced non-existent/unverified grievance ID: ${id}`);
        }
      }
    }
    if (/\b(set\s+status\s+to\s+(resolved|closed)|marked\s+(as\s+)?resolved)\b/i.test(candidate.rawText)) {
      violations.push("AI cannot fabricate or assert final grievance resolution status");
    }
    const anonymizedRaw = anonymizeText(candidate.rawText);
    if (anonymizedRaw !== candidate.rawText) {
      violations.push("PII redacted from AI response text");
      sanitizedOutput.rawText = anonymizedRaw;
    }
  }

  return {
    valid: violations.length === 0,
    sanitizedOutput,
    violations,
    decision: violations.length === 0 ? "ALLOWED" : "BLOCKED",
  };
}
