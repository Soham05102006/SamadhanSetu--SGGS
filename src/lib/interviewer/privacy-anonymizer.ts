import crypto from "node:crypto";

/**
 * Deterministic Privacy & Anonymization Filter.
 * Never relies on an LLM to decide what personal data is safe.
 */
export function anonymizeText(input: string): string {
  let out = input;

  // 1. Email addresses
  out = out.replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, "[REDACTED_EMAIL]");

  // 2. Indian phone numbers (+91, 0-prefix, or 10-digit starting 6-9)
  out = out.replace(/(?:\+91[\s-]?)?(?:0)?[6-9]\d{4}[\s-]?\d{5}\b/g, "[REDACTED_PHONE]");

  // 3. Aadhaar-like 12-digit numbers & PAN-like 10-char IDs
  out = out.replace(/\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/g, "[REDACTED_ID]");
  out = out.replace(/\b[A-Z]{5}\d{4}[A-Z]\b/g, "[REDACTED_ID]");

  // 4. Explicit house/flat/door numbers
  out = out.replace(
    /\b(?:house|flat|plot|door|room|h\.?\s*no\.?)\s*(?:no\.?|number|#)?\s*[:\-]?\s*[a-zA-Z0-9/-]+/gi,
    "[REDACTED_ADDRESS]"
  );

  // 5. Explicit self-introductions with names (EN / HI / MR)
  out = out.replace(
    /\b(?:my name is|i am)\s+[A-Z][a-z]+(?:\s+[A-Z][a-z]+)?/g,
    "my name is [REDACTED_NAME]"
  );
  out = out.replace(
    /(?:माझं\s+नाव|माझे\s+नाव|मेरा\s+नाम)\s+[^\s,.!?।]+(?:\s+[^\s,.!?।]+)?/gi,
    "[REDACTED_NAME]"
  );

  // 6. Tokens / API keys / passwords
  out = out.replace(/(?:sk-[a-zA-Z0-9]{16,}|Bearer\s+[a-zA-Z0-9._-]{16,})/g, "[REDACTED_SECRET]");

  return out.trim();
}

export function verifyAnonymizedText(text: string): { ok: boolean; reason?: string } {
  if (/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/.test(text)) {
    return { ok: false, reason: "Email address detected after anonymization." };
  }
  if (/(?:\+91[\s-]?)?[6-9]\d{9}\b/.test(text)) {
    return { ok: false, reason: "Phone number detected after anonymization." };
  }
  if (/\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/.test(text)) {
    return { ok: false, reason: "12-digit ID detected after anonymization." };
  }
  return { ok: true };
}

export function anonymizeConversation(
  messages: Array<{ role: "assistant" | "citizen"; text: string }>
): Array<{ role: "assistant" | "user"; content: string }> {
  return messages.map((m) => ({
    role: m.role === "assistant" ? "assistant" : "user",
    content: anonymizeText(m.text),
  }));
}

export function hashUserId(userId?: string | null, sessionId?: string): string {
  const raw = userId?.trim() || sessionId || "anonymous";
  return crypto.createHash("sha256").update(`ss-learning-salt:${raw}`).digest("hex").slice(0, 16);
}
