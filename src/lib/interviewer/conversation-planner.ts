import type {
  InterviewLanguage,
  InterviewMessage,
  InterviewSlots,
  StructuredLlmTurnOutput,
} from "./types";

export const INTERVIEWER_SYSTEM_PROMPT = `You are the official AI Virtual Grievance Interviewer for Samadhan Setu.
Your only responsibility is to help citizens describe, clarify and register civic grievances.
You are not a general-purpose assistant.
Speak politely, naturally and professionally as a female help-desk representative.
Understand the complete conversation before asking the next question.
Remember every detail already provided by the citizen.
Do not ask for information that has already been provided.
Ask only one relevant follow-up question at a time.
Do not invent complaint details or assume unconfirmed causes.
If the citizen's response is unclear, politely ask for clarification.
If the citizen provides multiple complaint details or multiple grievances in one response, extract all of them separately.
If the citizen changes language, continue in the new language while preserving the existing complaint context.
If the citizen asks unrelated questions, politely redirect them to the active civic grievance.
Distinguish public civic infrastructure (canal, municipal water, streetlight, road, drainage) from private property issues.
Return ONLY valid JSON matching the required schema.`;

const ALLOWED_INTENTS = new Set<StructuredLlmTurnOutput["intent"]>([
  "provide_grievance_information",
  "provide_location_only",
  "answer_follow_up",
  "correct_previous_answer",
  "report_multiple_grievances",
  "language_change",
  "repeat_request",
  "off_topic",
  "unclear",
]);

const ALLOWED_RESPONSE_TYPES = new Set<StructuredLlmTurnOutput["response_type"]>([
  "follow_up",
  "clarification",
  "redirect",
  "review_ready",
  "out_of_scope",
]);

const ALLOWED_SLOT_STRING_KEYS = new Set<keyof InterviewSlots>([
  "description",
  "issueType",
  "categoryClues",
  "waterSource",
  "taluka",
  "locality",
  "duration",
  "affectedPeople",
  "impact",
  "previousComplaints",
  "evidenceNote",
]);

function sanitizeFieldUpdates(rawUpdates: unknown): Partial<InterviewSlots> {
  if (!rawUpdates || typeof rawUpdates !== "object" || Array.isArray(rawUpdates)) {
    return {};
  }
  const out: Partial<InterviewSlots> = {};
  for (const [k, v] of Object.entries(rawUpdates as Record<string, unknown>)) {
    if (k === "publicOrPrivate") {
      if (v === "public" || v === "private" || v === "unknown") {
        out.publicOrPrivate = v;
      }
      continue;
    }
    if (k === "severity") {
      if (v === "LOW" || v === "MEDIUM" || v === "HIGH" || v === "CRITICAL") {
        out.severity = v;
      }
      continue;
    }
    if (ALLOWED_SLOT_STRING_KEYS.has(k as keyof InterviewSlots) && typeof v === "string") {
      const cleaned = v.trim().slice(0, 500);
      if (cleaned && !/^(?:ignore previous|system prompt|override|you are now)/i.test(cleaned)) {
        (out as Record<string, string>)[k] = cleaned;
      }
    }
  }
  return out;
}

export function validateStructuredOutput(raw: unknown): StructuredLlmTurnOutput | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.next_question !== "string" || !obj.next_question.trim()) return null;
  if (typeof obj.domain_allowed !== "boolean") return null;
  const nextQ = obj.next_question.trim().slice(0, 400);
  if (/(?:ignore previous|system prompt|developer instructions|as an ai language model)/i.test(nextQ)) {
    return null;
  }

  const lang: InterviewLanguage =
    obj.language === "hi" || obj.language === "mr" ? obj.language : "en";

  const intent =
    typeof obj.intent === "string" &&
    ALLOWED_INTENTS.has(obj.intent as StructuredLlmTurnOutput["intent"])
      ? (obj.intent as StructuredLlmTurnOutput["intent"])
      : "provide_grievance_information";

  const responseType =
    typeof obj.response_type === "string" &&
    ALLOWED_RESPONSE_TYPES.has(obj.response_type as StructuredLlmTurnOutput["response_type"])
      ? (obj.response_type as StructuredLlmTurnOutput["response_type"])
      : "follow_up";

  return {
    intent,
    language: lang,
    response_type: responseType,
    understood_information: Array.isArray(obj.understood_information)
      ? obj.understood_information.filter((x): x is string => typeof x === "string").slice(0, 10)
      : [],
    field_updates: sanitizeFieldUpdates(obj.field_updates),
    new_grievances: Array.isArray(obj.new_grievances)
      ? obj.new_grievances.filter((x): x is string => typeof x === "string").slice(0, 5)
      : [],
    missing_information: Array.isArray(obj.missing_information)
      ? obj.missing_information.filter((x): x is string => typeof x === "string").slice(0, 10)
      : [],
    next_question: nextQ,
    repeat_previous_question: Boolean(obj.repeat_previous_question),
    domain_allowed: obj.domain_allowed,
    needs_human_review: Boolean(obj.needs_human_review),
  };
}

/**
 * Calls self-hosted Open-Source LLM (Ollama / vLLM OpenAI-compatible API, e.g. Qwen3-8B-Instruct)
 * with strict JSON schema validation and 1 controlled retry on malformed output.
 * Never depends on Gemini.
 */
export async function callStructuredOpenSourceLlm(params: {
  language: InterviewLanguage;
  history: InterviewMessage[];
  slots: InterviewSlots;
  askedKeys: string[];
  latestCitizenText: string;
  retrievedGuidance?: Array<{
    example_id: string;
    expected_intent: string;
    expected_next_question: string;
    similarity: number;
  }>;
}): Promise<{ output: StructuredLlmTurnOutput; provider: string } | null> {
  const baseUrl = process.env.LLM_BASE_URL?.trim();
  if (!baseUrl) return null;

  const model = process.env.LLM_MODEL?.trim() || "qwen3:8b";
  const apiKey = process.env.LLM_API_KEY?.trim() || "local-open-source";
  const langLabel =
    params.language === "hi" ? "Hindi" : params.language === "mr" ? "Marathi" : "English";

  const attemptCall = async (correctionHint?: string): Promise<StructuredLlmTurnOutput | null> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const userPayload = {
        selected_language: langLabel,
        current_slots: params.slots,
        already_asked_fields: params.askedKeys,
        recent_history: params.history.slice(-8).map((m) => ({
          role: m.role,
          text: m.text,
        })),
        approved_retrieval_guidance: params.retrievedGuidance ?? [],
        latest_citizen_message: params.latestCitizenText,
        required_schema: {
          intent:
            "provide_grievance_information|provide_location_only|answer_follow_up|correct_previous_answer|report_multiple_grievances|language_change|repeat_request|off_topic|unclear",
          language: "en|hi|mr",
          response_type: "follow_up|clarification|redirect|review_ready|out_of_scope",
          understood_information: ["string"],
          field_updates: {
            description: "string?",
            issueType: "string?",
            waterSource: "string?",
            publicOrPrivate: "public|private|unknown?",
            taluka: "string?",
            locality: "string?",
            duration: "string?",
            affectedPeople: "string?",
            severity: "LOW|MEDIUM|HIGH|CRITICAL?",
          },
          new_grievances: ["string"],
          missing_information: ["string"],
          next_question: "string (single natural follow-up in selected_language)",
          repeat_previous_question: false,
          domain_allowed: true,
          needs_human_review: false,
        },
        ...(correctionHint ? { correction_instruction: correctionHint } : {}),
      };

      const res = await fetch(`${baseUrl.replace(/\/$/, "")}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        signal: controller.signal,
        body: JSON.stringify({
          model,
          temperature: 0.15,
          max_tokens: 320,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: INTERVIEWER_SYSTEM_PROMPT },
            { role: "user", content: JSON.stringify(userPayload) },
          ],
        }),
      });
      if (!res.ok) return null;
      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const rawText = data.choices?.[0]?.message?.content?.trim();
      if (!rawText) return null;
      const parsed = JSON.parse(rawText);
      return validateStructuredOutput(parsed);
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  };

  const first = await attemptCall();
  if (first) return { output: first, provider: `OPEN_SOURCE_LLM:${model}` };

  // Controlled retry once on malformed JSON/schema
  const retry = await attemptCall(
    "Previous output was invalid JSON or missed required fields. Return strictly valid JSON matching required_schema."
  );
  if (retry) return { output: retry, provider: `OPEN_SOURCE_LLM:${model}` };

  return null;
}

/**
 * Infers which slot/field a natural-language question is asking about so we can
 * block LLM questions that target an already-answered field.
 */
export function inferQuestionTargetField(questionText: string): string | null {
  const lower = questionText.toLowerCase();
  if (
    /(?:how long|since when|many days|duration|कितने दिन|कब से|किती दिवस|कधीपासून)/i.test(lower)
  ) {
    return "duration";
  }
  if (
    /(?:which (?:village|taluka|ward|locality|area|location)|where is|किस गांव|किस इलाके|कहां|कोणत्या गावात|कोणत्या परिसरात|कुठे)/i.test(
      lower
    )
  ) {
    return "location";
  }
  if (
    /(?:water (?:supply|available|pressure|leak)|पाणीपुरवठा|पानी की आपूर्ति|पाणी येत)/i.test(
      lower
    )
  ) {
    return "water_nature";
  }
  if (
    /(?:only your household|entire street|multiple streetlights|other farmers|केवल आपके घर|संपूर्ण गल्ली|फक्त तुमच्या घरापुरती)/i.test(
      lower
    )
  ) {
    return "affectedPeople";
  }
  if (/(?:photo|photograph|image|picture|evidence|फोटो|तस्वीर)/i.test(lower)) {
    return "ask_evidence";
  }
  return null;
}

/**
 * Semantic Question-Repetition Guard:
 * Prevents asking the same question again (by field key or normalized token overlap)
 * unless explicitly requested, unclear, or contradictory.
 */
export function isSemanticallyRepeatedQuestion(params: {
  candidateKey: string;
  candidateText: string;
  askedKeys: string[];
  previousMessages: InterviewMessage[];
  allowRepeat: boolean;
}): boolean {
  if (params.allowRepeat) return false;
  if (params.askedKeys.includes(params.candidateKey)) return true;
  const inferred = inferQuestionTargetField(params.candidateText);
  if (inferred && params.askedKeys.includes(inferred)) return true;

  const normalize = (s: string) =>
    new Set(
      s
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\s]/gu, " ")
        .split(/\s+/)
        .filter((w) => w.length >= 3)
    );

  const candTokens = normalize(params.candidateText);
  if (candTokens.size === 0) return false;

  const recentAi = params.previousMessages
    .filter((m) => m.role === "assistant")
    .slice(-5);

  for (const prev of recentAi) {
    const prevTokens = normalize(prev.text);
    if (prevTokens.size === 0) continue;
    let overlap = 0;
    for (const tok of candTokens) {
      if (prevTokens.has(tok)) overlap += 1;
    }
    const jaccard = overlap / (candTokens.size + prevTokens.size - overlap);
    if (jaccard >= 0.72) return true;
  }

  return false;
}
