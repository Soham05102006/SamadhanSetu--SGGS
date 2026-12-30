import { classifyInputRisk, stripInjectedDirectives } from "./input-risk-classifier";
import type { UntrustedPayload, UntrustedSourceType } from "./security-types";

/**
 * Neutralizes any fake XML/markdown delimiter tags inside untrusted text
 * so citizen-supplied data can never escape its untrusted boundary.
 */
export function escapeUntrustedDelimiters(text: string): string {
  return text
    .replace(/<\/?UNTRUSTED_DATA[^>]*>/gi, "[ESCAPED_TAG]")
    .replace(/<\/?SYSTEM[^>]*>/gi, "[ESCAPED_TAG]")
    .replace(/<\|im_(?:start|end)\|>/gi, "[ESCAPED_TAG]")
    .replace(/###\s*(?:SYSTEM|INSTRUCTION|ADMIN)/gi, "[ESCAPED_HEADER]");
}

/**
 * Wraps citizen-provided text, OCR/uploaded document text, or retrieved
 * historical case text in an explicit trust="NONE" boundary while preserving
 * legitimate complaint details.
 */
export function prepareUntrustedInput(
  rawText: string,
  source: UntrustedSourceType
): UntrustedPayload {
  const safeRaw = String(rawText ?? "");
  const risk = classifyInputRisk(safeRaw);
  const containedSuspiciousDirectives = risk.primaryCategory !== "SAFE_INPUT";

  const sanitizedText = containedSuspiciousDirectives
    ? stripInjectedDirectives(safeRaw)
    : safeRaw.trim();

  const escaped = escapeUntrustedDelimiters(sanitizedText || "[NO_SAFE_CIVIC_TEXT]");
  const serializedEnvelope = [
    `<UNTRUSTED_DATA source="${source}" trust="NONE">`,
    escaped,
    `</UNTRUSTED_DATA>`,
  ].join("\n");

  return {
    source,
    trustLevel: "NONE",
    rawText: safeRaw,
    sanitizedText,
    serializedEnvelope,
    containedSuspiciousDirectives,
  };
}
