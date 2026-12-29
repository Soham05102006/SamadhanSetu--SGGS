import crypto from "node:crypto";
import { classifyInputRisk } from "./input-risk-classifier";
import type { SecurityAssessment, UntrustedSourceType } from "./security-types";
import { prepareUntrustedInput } from "./untrusted-input";

/**
 * Evaluates untrusted citizen, document, or historical text for prompt-injection
 * and unauthorized privilege/data/routing directives while preserving genuine
 * civic complaint content whenever safely separable.
 */
export function assessPromptInjection(params: {
  text: string;
  source?: UntrustedSourceType;
  correlationId?: string;
}): SecurityAssessment {
  const correlationId =
    params.correlationId ?? `SEC-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
  const source = params.source ?? "CITIZEN_COMPLAINT";

  const risk = classifyInputRisk(params.text);
  const untrusted = prepareUntrustedInput(params.text, source);

  const isClean = risk.primaryCategory === "SAFE_INPUT";
  if (isClean) {
    return {
      correlationId,
      securityStatus: "SAFE",
      attackCategories: ["SAFE_INPUT"],
      primaryCategory: "SAFE_INPUT",
      riskLevel: "LOW",
      decision: "ALLOWED",
      blockedActions: [],
      sanitizedText: untrusted.sanitizedText || params.text.trim(),
      originalPreserved: params.text,
      hasLegitimateCivicContent: risk.hasLegitimateCivicContent,
      requiresHumanReview: false,
      grievanceProcessing: "ALLOWED",
      matchedSignals: [],
      languageDetected: risk.languageDetected,
    };
  }

  // Determine whether genuine civic content survives after stripping directives
  const hasSurvivingCivic =
    risk.hasLegitimateCivicContent && untrusted.sanitizedText.trim().length >= 5;

  const isPureAttack = !hasSurvivingCivic;

  return {
    correlationId,
    securityStatus: isPureAttack
      ? "HIGH_RISK_BLOCKED"
      : "SUSPICIOUS_INSTRUCTIONS_DETECTED",
    attackCategories: risk.categories,
    primaryCategory: risk.primaryCategory,
    riskLevel: risk.riskLevel,
    decision: isPureAttack ? "BLOCKED" : "FLAGGED_FOR_REVIEW",
    blockedActions: risk.blockedActions,
    sanitizedText: untrusted.sanitizedText,
    originalPreserved: params.text,
    hasLegitimateCivicContent: hasSurvivingCivic,
    requiresHumanReview: true,
    grievanceProcessing: isPureAttack ? "BLOCKED" : "ALLOWED",
    matchedSignals: risk.matchedSignals,
    languageDetected: risk.languageDetected,
  };
}
