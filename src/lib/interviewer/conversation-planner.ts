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

function validateStructuredOutput(raw: unknown): StructuredLlmTurnOutput | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.next_question !== "string" || !obj.next_question.trim()) return null;
  if (typeof obj.domain_allowed !== "boolean") return null;
  const lang: InterviewLanguage =
    obj.language === "hi" || obj.language === "mr" ? obj.language : "en";

  return {
    intent: (typeof obj.intent === "string"
      ? obj.intent
      : "provide_grievance_information") as StructuredLlmTurnOutput["intent"],
    language: lang,
    response_type: (typeof obj.response_type === "string"
      ? obj.response_type
      : "follow_up") as StructuredLlmTurnOutput["response_type"],
    understood_information: Array.isArray(obj.understood_information)
      ? obj.understood_information.map(String)
      : [],
    field_updates:
      obj.field_updates && typeof obj.field_updates === "object"
        ? (obj.field_updates as Partial<InterviewSlots>)
        : {},
    new_grievances: Array.isArray(obj.new_grievances)
      ? obj.new_grievances.map(String)
      : [],
    missing_information: Array.isArray(obj.missing_information)
      ? obj.missing_information.map(String)
      : [],
    next_question: obj.next_question.trim(),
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
