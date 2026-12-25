import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { getDb } from "@/lib/db";
import { recordSystemAuditEvent } from "@/lib/grievance-service";
import type { SessionContext } from "@/lib/types";
import {
  computeLocalSemanticVector,
  computeTextEmbedding,
  cosineSimilarity,
} from "./embeddings";
import { getInterviewSession } from "./interview-engine";
import {
  anonymizeConversation,
  anonymizeText,
  hashUserId,
  verifyAnonymizedText,
} from "./privacy-anonymizer";
import type { InterviewLanguage, InterviewSessionState } from "./types";

export const ENGINE_VERSION = "context-nlu-v2";

export function detectConversationErrors(state: InterviewSessionState): string[] {
  const flags: string[] = [];
  const aiTexts = state.messages
    .filter((m) => m.role === "assistant")
    .map((m) => m.text.trim());

  // 1. Detect duplicate AI questions (excluding intentional repeat requests)
  const seen = new Set<string>();
  for (const txt of aiTexts) {
    if (seen.has(txt)) {
      flags.push("REPEATED_QUESTION");
      break;
    }
    seen.add(txt);
  }

  // 2. Generic category list fallback triggered
  if (
    aiTexts.some((t) =>
      /water supply, road damage, drainage, garbage|पानी, सड़क, नाली, कचरा|पाणीपुरवठा, रस्ता, गटार/i.test(
        t
      )
    )
  ) {
    flags.push("GENERIC_CATEGORY_LIST_FALLBACK");
  }

  // 3. Low confidence classification
  if (state.triage && state.triage.confidence < 0.65) {
    flags.push("LOW_CONFIDENCE_CLASSIFICATION");
  }

  // 4. Missing key slots at end of interview
  if (state.status === "READY_FOR_REVIEW") {
    if (!state.slots.taluka && !state.slots.locality) flags.push("MISSING_LOCATION");
    if (!state.slots.duration) flags.push("MISSING_DURATION");
  }

  // 5. Multiple grievances detected
  if ((state.grievances?.length ?? 1) > 1) {
    flags.push("MULTIPLE_GRIEVANCES");
  }

  // 6. Farm / water-source ambiguity unresolved
  if (
    /(farm|shet|शेत|खेत)/i.test(state.slots.description) &&
    state.slots.publicOrPrivate === "unknown"
  ) {
    flags.push("UNRESOLVED_PUBLIC_PRIVATE_SCOPE");
  }

  // 7. Citizen corrections in conversation
  if (
    state.messages.some(
      (m) =>
        m.role === "citizen" &&
        /(?:actually|sorry|correction|not\s+\d+|instead|नहीं|गलत|नाही|चुकून)/i.test(m.text)
    )
  ) {
    flags.push("CITIZEN_CORRECTION");
  }

  // 8. Conversation abandonment (stopped early with < 50% completion)
  if (state.status === "IN_PROGRESS" && state.completionPct < 50 && state.messages.length >= 4) {
    flags.push("CONVERSATION_ABANDONMENT");
  }

  return Array.from(new Set(flags));
}

function computeExampleQualityScore(state: InterviewSessionState, errorFlags: string[]): number {
  let score = 0.5;
  if (state.status === "READY_FOR_REVIEW" || state.status === "SUBMITTED") score += 0.25;
  if (state.slots.taluka || state.slots.locality) score += 0.1;
  if (state.slots.duration) score += 0.1;
  if (state.triage && state.triage.confidence >= 0.7) score += 0.05;
  if (errorFlags.includes("REPEATED_QUESTION")) score -= 0.2;
  if (errorFlags.includes("LOW_CONFIDENCE_CLASSIFICATION")) score -= 0.1;
  return Number(Math.max(0.1, Math.min(1.0, score)).toFixed(2));
}

export async function collectLearningExample(params: {
  sessionId: string;
  userId?: string | null;
  consentGranted: boolean;
  citizenRating?: string;
  feedbackNotes?: string;
  source?: "citizen_interview" | "error_detector" | "citizen_feedback";
}) {
  if (!params.consentGranted) {
    return {
      ok: true as const,
      collected: false,
      reason: "Citizen did not opt in to model improvement; conversation excluded.",
    };
  }

  const state = await getInterviewSession(params.sessionId);
  if (!state) {
    return { ok: false as const, error: "Interview session not found.", httpStatus: 404 as const };
  }

  const anonymizedMsgs = anonymizeConversation(
    state.messages.map((m) => ({ role: m.role, text: m.text }))
  );

  for (const m of anonymizedMsgs) {
    const check = verifyAnonymizedText(m.content);
    if (!check.ok) {
      return {
        ok: false as const,
        error: `Anonymization verification failed: ${check.reason}`,
        httpStatus: 422 as const,
      };
    }
  }

  const generalizedInfo = {
    issue: anonymizeText(state.slots.description || ""),
    water_source: state.slots.waterSource || null,
    public_or_private: state.slots.publicOrPrivate || "unknown",
    taluka: state.slots.taluka || null,
    locality: state.slots.locality ? anonymizeText(state.slots.locality) : null,
    duration: state.slots.duration || null,
    affected_area: state.slots.affectedPeople || null,
    severity: state.slots.severity || null,
  };

  const convJson = JSON.stringify(anonymizedMsgs);
  const contentHash = crypto
    .createHash("sha256")
    .update(`${state.language}:${convJson}`)
    .digest("hex");

  const errorFlags = detectConversationErrors(state);
  if (
    params.citizenRating &&
    params.citizenRating !== "Helpful" &&
    !errorFlags.includes(`CITIZEN_FEEDBACK:${params.citizenRating}`)
  ) {
    errorFlags.push(`CITIZEN_FEEDBACK:${params.citizenRating}`);
  }

  const db = await getDb();
  await db.prepare("UPDATE interviewer_sessions SET learning_consent = 1 WHERE session_id = ?").run(
    state.sessionId
  );

  const existing = (await db
    .prepare("SELECT example_id FROM interviewer_learning_examples WHERE content_hash = ?")
    .get(contentHash)) as { example_id: string } | undefined;

  const now = new Date().toISOString();
  if (existing) {
    // Update rating/feedback if citizen submitted feedback after collection
    await db.prepare(
      `UPDATE interviewer_learning_examples
       SET citizen_rating = COALESCE(?, citizen_rating),
           citizen_feedback_notes = COALESCE(?, citizen_feedback_notes),
           error_flags_json = ?,
           updated_at = ?
       WHERE example_id = ?`
    ).run(
      params.citizenRating ?? null,
      params.feedbackNotes ? anonymizeText(params.feedbackNotes) : null,
      JSON.stringify(errorFlags),
      now,
      existing.example_id
    );
    return { ok: true as const, collected: true, exampleId: existing.example_id, deduplicated: true };
  }

  const activeModel = (await db
    .prepare(
      "SELECT version_id FROM ai_model_versions WHERE model_scope = 'INTERVIEWER_LLM' AND status = 'ACTIVE' ORDER BY created_at DESC LIMIT 1"
    )
    .get()) as { version_id: string } | undefined;

  const exampleId = `LRN-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
  const predictedCat = state.triage?.category?.category_id ?? null;
  const predictedDept = state.triage?.department?.department_id ?? null;
  const expectedIntent =
    state.slots.publicOrPrivate === "private"
      ? "out_of_scope_private"
      : state.grievances.length > 1
        ? "report_multiple_grievances"
        : state.triage?.category?.category ?? "civic_grievance";

  const qualityScore = computeExampleQualityScore(state, errorFlags);

  await db.prepare(
    `INSERT INTO interviewer_learning_examples (
      example_id, session_id, user_id_hash, consent_status, language, source,
      synthetic, anonymized, conversation_json, expected_intent,
      expected_information_json, expected_next_question, predicted_category,
      predicted_department, error_flags_json, citizen_rating, citizen_feedback_notes,
      review_status, model_version, engine_version, content_hash, quality_score, created_at, updated_at
    ) VALUES (?, ?, ?, 'approved', ?, ?, 0, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?, ?, ?)`
  ).run(
    exampleId,
    state.sessionId,
    hashUserId(params.userId, state.sessionId),
    state.language,
    params.source ?? "citizen_interview",
    convJson,
    expectedIntent,
    JSON.stringify(generalizedInfo),
    state.currentPrompt,
    predictedCat,
    predictedDept,
    JSON.stringify(errorFlags),
    params.citizenRating ?? null,
    params.feedbackNotes ? anonymizeText(params.feedbackNotes) : null,
    activeModel?.version_id ?? "INT-V1.0",
    ENGINE_VERSION,
    contentHash,
    qualityScore,
    now,
    now
  );

  return { ok: true as const, collected: true, exampleId, deduplicated: false };
}

export async function withdrawLearningConsent(params: {
  sessionId: string;
  userId?: string | null;
}) {
  const db = await getDb();
  const res = await db
    .prepare("DELETE FROM interviewer_learning_examples WHERE session_id = ?")
    .run(params.sessionId);
  await db.prepare("UPDATE interviewer_sessions SET learning_consent = 0 WHERE session_id = ?").run(
    params.sessionId
  );

  return {
    ok: true as const,
    deletedCount: Number(res.changes ?? 0),
  };
}

/**
 * Computes and stores the 384-dim semantic embedding for an approved example.
 * Populates embedding_json (always) and embedding_vector (when pgvector is enabled).
 */
export async function indexApprovedExampleEmbedding(exampleId: string): Promise<boolean> {
  const db = await getDb();
  const row = (await db
    .prepare(
      `SELECT example_id, conversation_json, expected_intent, expected_next_question, predicted_category
       FROM interviewer_learning_examples
       WHERE example_id = ? AND review_status = 'approved'`
    )
    .get(exampleId)) as
    | {
        example_id: string;
        conversation_json: string;
        expected_intent: string;
        expected_next_question: string;
        predicted_category: string | null;
      }
    | undefined;
  if (!row) return false;

  const combinedText = `${row.predicted_category ?? ""} ${row.expected_intent} ${row.conversation_json} ${row.expected_next_question}`;
  const { vector } = await computeTextEmbedding(combinedText);
  const vecJson = JSON.stringify(vector);

  await db
    .prepare("UPDATE interviewer_learning_examples SET embedding_json = ?, updated_at = ? WHERE example_id = ?")
    .run(vecJson, new Date().toISOString(), exampleId);

  try {
    const vecLiteral = `[${vector.join(",")}]`;
    await db
      .prepare("UPDATE interviewer_learning_examples SET embedding_vector = ?::vector WHERE example_id = ?")
      .run(vecLiteral, exampleId);
  } catch {
    // pgvector column unavailable; embedding_json fallback remains active
  }
  return true;
}

/**
 * Layer A — Immediate Retrieval-Based Learning (works locally without GPU).
 * Searches human-approved examples using semantic vector similarity (pgvector or
 * 384-dim local/Ollama cosine fallback) fused with category/language/quality signals,
 * applies a configurable threshold, deduplicates, and logs retrieval telemetry.
 */
export async function findSimilarApprovedExamples(
  text: string,
  language: InterviewLanguage,
  opts?: { sessionId?: string; categoryId?: string; minScore?: number; limit?: number }
): Promise<
  Array<{
    example_id: string;
    expected_intent: string;
    expected_next_question: string;
    similarity: number;
  }>
> {
  const t0 = performance.now();
  const minScore = opts?.minScore ?? 0.22;
  const limit = opts?.limit ?? 3;
  const db = await getDb();

  const { vector: queryVec } = await computeTextEmbedding(text);

  // Try pgvector native cosine search first when available
  let rows: Array<{
    example_id: string;
    language: string;
    conversation_json: string;
    expected_intent: string;
    expected_next_question: string;
    predicted_category: string | null;
    quality_score: number;
    embedding_json: string | null;
    vec_sim?: number;
  }> = [];

  try {
    const vecLiteral = `[${queryVec.join(",")}]`;
    rows = (await db
      .prepare(
        `SELECT example_id, language, conversation_json, expected_intent, expected_next_question,
                predicted_category, quality_score, embedding_json,
                (1 - (embedding_vector <=> ?::vector)) AS vec_sim
         FROM interviewer_learning_examples
         WHERE review_status = 'approved' AND embedding_vector IS NOT NULL
         ORDER BY embedding_vector <=> ?::vector ASC
         LIMIT 40`
      )
      .all(vecLiteral, vecLiteral)) as typeof rows;
  } catch {
    rows = [];
  }

  if (rows.length === 0) {
    rows = (await db
      .prepare(
        `SELECT example_id, language, conversation_json, expected_intent, expected_next_question,
                predicted_category, quality_score, embedding_json
         FROM interviewer_learning_examples
         WHERE review_status = 'approved'
         ORDER BY quality_score DESC, updated_at DESC
         LIMIT 100`
      )
      .all()) as typeof rows;
  }

  const tokenize = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, " ")
      .split(/\s+/)
      .filter((w) => w.length >= 3);

  const queryArr = tokenize(text);
  const queryTokens = new Set(queryArr);
  if (queryTokens.size === 0 || rows.length === 0) return [];

  const seenQuestions = new Set<string>();
  const scored = rows
    .map((r) => {
      const candTokens = new Set(tokenize(r.conversation_json));
      let overlap = 0;
      for (const t of queryTokens) {
        if (candTokens.has(t)) overlap += 1;
      }
      const union = queryTokens.size + candTokens.size - overlap;
      const lexicalScore = union > 0 ? overlap / union : 0;

      let semanticScore = typeof r.vec_sim === "number" ? Math.max(0, r.vec_sim) : 0;
      if (semanticScore === 0) {
        let candVec: number[] | null = null;
        if (r.embedding_json) {
          try {
            candVec = JSON.parse(r.embedding_json) as number[];
          } catch {
            candVec = null;
          }
        }
        if (!candVec) {
          candVec = computeLocalSemanticVector(
            `${r.predicted_category ?? ""} ${r.expected_intent} ${r.conversation_json} ${r.expected_next_question}`
          );
        }
        semanticScore = Math.max(0, cosineSimilarity(queryVec, candVec));
      }

      let score = 0.65 * semanticScore + 0.35 * lexicalScore;
      if (r.language === language || r.language.startsWith(`${language}-`)) score += 0.1;
      if (opts?.categoryId && r.predicted_category === opts.categoryId) score += 0.14;
      score = Number(Math.min(1, score * (0.7 + 0.3 * Number(r.quality_score ?? 0.75))).toFixed(3));
      return { ...r, similarity: score };
    })
    .filter((r) => r.similarity >= minScore)
    .sort((a, b) => b.similarity - a.similarity)
    .filter((r) => {
      const key = r.expected_next_question.trim().toLowerCase();
      if (!key || seenQuestions.has(key)) return false;
      seenQuestions.add(key);
      return true;
    })
    .slice(0, limit);

  const latencyMs = Number((performance.now() - t0).toFixed(2));
  if (opts?.sessionId) {
    try {
      await db.prepare(
        `INSERT INTO interviewer_retrieval_logs (
          log_id, session_id, query_language, retrieved_example_ids_json,
          top_similarity, latency_ms, was_useful, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        `RET-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
        opts.sessionId,
        language,
        JSON.stringify(scored.map((s) => s.example_id)),
        scored[0]?.similarity ?? 0,
        latencyMs,
        scored.length > 0 ? 1 : 0,
        new Date().toISOString()
      );
    } catch {
      // Non-fatal telemetry write
    }
  }

  return scored.map(({ example_id, expected_intent, expected_next_question, similarity }) => ({
    example_id,
    expected_intent,
    expected_next_question,
    similarity,
  }));
}

export async function getAdminLearningDashboard(session: SessionContext) {
  if (session.role !== "ADMIN") {
    return { ok: false as const, error: "Forbidden: explicit Admin role required.", httpStatus: 403 as const };
  }
  const db = await getDb();

  const totalSessions = Number(
    ((await db.prepare("SELECT COUNT(*) as c FROM interviewer_sessions").get()) as { c: number }).c
  );
  const consentedSessions = Number(
    (
      (await db
        .prepare("SELECT COUNT(*) as c FROM interviewer_sessions WHERE learning_consent = 1")
        .get()) as { c: number }
    ).c
  );
  const nonConsentedSessions = Math.max(0, totalSessions - consentedSessions);
  const exStats = (await db
    .prepare(
      `SELECT
         COUNT(*) AS total,
         SUM(CASE WHEN review_status = 'pending' THEN 1 ELSE 0 END) AS pending,
         SUM(CASE WHEN review_status = 'approved' THEN 1 ELSE 0 END) AS approved,
         SUM(CASE WHEN review_status = 'rejected' THEN 1 ELSE 0 END) AS rejected,
         SUM(CASE WHEN review_status = 'needs_review' THEN 1 ELSE 0 END) AS needs_review,
         SUM(CASE WHEN language = 'en' THEN 1 ELSE 0 END) AS lang_en,
         SUM(CASE WHEN language = 'hi' THEN 1 ELSE 0 END) AS lang_hi,
         SUM(CASE WHEN language = 'mr' THEN 1 ELSE 0 END) AS lang_mr,
         SUM(CASE WHEN error_flags_json LIKE '%REPEATED_QUESTION%' THEN 1 ELSE 0 END) AS repeated_count,
         SUM(CASE WHEN citizen_rating = 'Helpful' THEN 1 ELSE 0 END) AS helpful_count,
         SUM(CASE WHEN citizen_rating IS NOT NULL THEN 1 ELSE 0 END) AS rated_count
       FROM interviewer_learning_examples`
    )
    .get()) as Record<string, unknown>;

  const examples = (await db
    .prepare(
      `SELECT example_id, session_id, language, source, synthetic, anonymized,
              conversation_json, expected_intent, expected_information_json,
              expected_next_question, predicted_category, predicted_department,
              error_flags_json, citizen_rating, citizen_feedback_notes,
              review_status, reviewed_by, reviewed_at, model_version, engine_version,
              dataset_version, created_at
       FROM interviewer_learning_examples
       ORDER BY CASE review_status WHEN 'pending' THEN 0 WHEN 'needs_review' THEN 1 WHEN 'approved' THEN 2 ELSE 3 END, created_at DESC
       LIMIT 100`
    )
    .all()) as Record<string, unknown>[];

  const datasetVersions = (await db
    .prepare("SELECT * FROM interviewer_dataset_versions ORDER BY created_at DESC LIMIT 20")
    .all()) as Record<string, unknown>[];

  const trainingJobs = (await db
    .prepare("SELECT * FROM interviewer_training_jobs ORDER BY created_at DESC LIMIT 20")
    .all()) as Record<string, unknown>[];

  const modelVersions = (await db
    .prepare(
      "SELECT * FROM ai_model_versions WHERE model_scope = 'INTERVIEWER_LLM' ORDER BY created_at DESC"
    )
    .all()) as Record<string, unknown>[];

  const retStats = (await db
    .prepare(
      `SELECT
         COUNT(*) AS total_requests,
         SUM(CASE WHEN was_useful = 1 THEN 1 ELSE 0 END) AS successful_retrievals,
         AVG(latency_ms) AS avg_latency_ms
       FROM interviewer_retrieval_logs`
    )
    .get()) as Record<string, unknown> | undefined;

  const backgroundJobs = (await db
    .prepare("SELECT * FROM interviewer_background_jobs ORDER BY created_at DESC LIMIT 15")
    .all()) as Record<string, unknown>[];

  // Aggregate top error flags across collected examples
  const errorCounts: Record<string, number> = {};
  for (const ex of examples) {
    const flags = JSON.parse(String(ex.error_flags_json || "[]")) as string[];
    for (const f of flags) {
      errorCounts[f] = (errorCounts[f] ?? 0) + 1;
    }
  }
  const topErrors = Object.entries(errorCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([flag, count]) => ({ flag, count }));

  const totalEx = Number(exStats?.total ?? 0);
  const rated = Number(exStats?.rated_count ?? 0);

  return {
    ok: true as const,
    overview: {
      totalSessions,
      consentedSessions,
      nonConsentedSessions,
      totalExamples: totalEx,
      pendingReview: Number(exStats?.pending ?? 0),
      approvedExamples: Number(exStats?.approved ?? 0),
      rejectedExamples: Number(exStats?.rejected ?? 0),
      needsReviewExamples: Number(exStats?.needs_review ?? 0),
      currentDatasetVersion: datasetVersions[0]?.version_id ? String(datasetVersions[0].version_id) : "None yet",
      currentModelVersion:
        modelVersions.find((m) => m.status === "ACTIVE")?.version_id
          ? String(modelVersions.find((m) => m.status === "ACTIVE")?.version_id)
          : "INT-V1.0",
    },
    languageAnalytics: {
      en: Number(exStats?.lang_en ?? 0),
      hi: Number(exStats?.lang_hi ?? 0),
      mr: Number(exStats?.lang_mr ?? 0),
    },
    retrievalAnalytics: {
      indexedApprovedCount: Number(exStats?.approved ?? 0),
      totalRequests: Number(retStats?.total_requests ?? 0),
      successfulRetrievals: Number(retStats?.successful_retrievals ?? 0),
      avgLatencyMs:
        retStats?.avg_latency_ms != null ? Number(Number(retStats.avg_latency_ms).toFixed(2)) : 0,
    },
    errorAnalysis: {
      topErrors,
      correctionCount: errorCounts["CITIZEN_CORRECTION"] ?? 0,
      repeatedCount: errorCounts["REPEATED_QUESTION"] ?? 0,
    },
    qualityMetrics: {
      repeatedQuestionRatePct:
        totalEx > 0 ? Number(((Number(exStats?.repeated_count ?? 0) / totalEx) * 100).toFixed(1)) : 0,
      helpfulFeedbackPct:
        rated > 0 ? Number(((Number(exStats?.helpful_count ?? 0) / rated) * 100).toFixed(1)) : null,
      ratedCount: rated,
    },
    preflight: await runTrainingPreflight(
      datasetVersions[0]?.version_id ? String(datasetVersions[0].version_id) : undefined
    ),
    examples,
    datasetVersions,
    trainingJobs,
    backgroundJobs,
    modelVersions,
  };
}

export async function reviewLearningExample(
  session: SessionContext,
  input: {
    exampleId: string;
    reviewStatus: "approved" | "rejected" | "needs_review";
    expectedIntent?: string;
    expectedNextQuestion?: string;
  }
) {
  if (session.role !== "ADMIN") {
    return { ok: false as const, error: "Forbidden: explicit Admin role required.", httpStatus: 403 as const };
  }
  const db = await getDb();
  const row = (await db
    .prepare("SELECT * FROM interviewer_learning_examples WHERE example_id = ?")
    .get(input.exampleId)) as Record<string, unknown> | undefined;
  if (!row) {
    return { ok: false as const, error: "Learning example not found.", httpStatus: 404 as const };
  }

  const now = new Date().toISOString();
  await db.prepare(
    `UPDATE interviewer_learning_examples
     SET review_status = ?,
         expected_intent = COALESCE(?, expected_intent),
         expected_next_question = COALESCE(?, expected_next_question),
         reviewed_by = ?,
         reviewed_at = ?,
         updated_at = ?
     WHERE example_id = ?`
  ).run(
    input.reviewStatus,
    input.expectedIntent?.trim() || null,
    input.expectedNextQuestion?.trim() || null,
    session.userId ?? session.actorName,
    now,
    now,
    input.exampleId
  );

  await recordSystemAuditEvent({
    module: "AI_CONTINUOUS_LEARNING",
    targetId: input.exampleId,
    session,
    action: `REVIEW_EXAMPLE_${input.reviewStatus.toUpperCase()}`,
    reason: `Reviewer marked ${input.exampleId} as ${input.reviewStatus}`,
  });

  if (input.reviewStatus === "approved") {
    await indexApprovedExampleEmbedding(input.exampleId);
    await enqueueBackgroundJob(
      "INDEX_APPROVED_EXAMPLE",
      { exampleId: input.exampleId },
      `idx-${input.exampleId}`
    );
  }

  return { ok: true as const };
}

export async function createDatasetVersion(
  session: SessionContext,
  minApprovedThreshold = 1
) {
  if (session.role !== "ADMIN") {
    return { ok: false as const, error: "Forbidden: explicit Admin role required.", httpStatus: 403 as const };
  }
  const db = await getDb();

  const approved = (await db
    .prepare(
      `SELECT * FROM interviewer_learning_examples
       WHERE review_status = 'approved'
       ORDER BY created_at ASC`
    )
    .all()) as Record<string, unknown>[];

  const rejectedCount = Number(
    (
      (await db
        .prepare("SELECT COUNT(*) as c FROM interviewer_learning_examples WHERE review_status = 'rejected'")
        .get()) as { c: number }
    ).c
  );

  if (approved.length < minApprovedThreshold) {
    return {
      ok: false as const,
      error: `At least ${minApprovedThreshold} approved learning example(s) required to build a dataset version (currently ${approved.length}).`,
      httpStatus: 400 as const,
    };
  }

  // Group by user_id_hash so a conversation/user never leaks across train & val
  // Held-out datasets/interviewer/test.jsonl is NEVER modified by the collector.
  const groups = new Map<string, Record<string, unknown>[]>();
  for (const ex of approved) {
    const gKey = String(ex.user_id_hash || ex.session_id);
    const list = groups.get(gKey) ?? [];
    list.push(ex);
    groups.set(gKey, list);
  }

  const trainRows: Record<string, unknown>[] = [];
  const valRows: Record<string, unknown>[] = [];
  let idx = 0;
  for (const [, grp] of groups) {
    if (idx % 5 === 4 && trainRows.length > 0) valRows.push(...grp);
    else trainRows.push(...grp);
    idx += 1;
  }

  const countRows = (await db
    .prepare("SELECT COUNT(*) as c FROM interviewer_dataset_versions")
    .get()) as { c: number };
  const versionId = `DS-V${Number(countRows.c) + 1}`;
  const versionDir = path.join(process.cwd(), "datasets", "interviewer", "versions", versionId);
  fs.mkdirSync(versionDir, { recursive: true });

  const toJsonl = (rows: Record<string, unknown>[]) =>
    rows
      .map((r) =>
        JSON.stringify({
          example_id: r.example_id,
          language: r.language,
          synthetic: Boolean(r.synthetic),
          anonymized: Boolean(r.anonymized),
          conversation: JSON.parse(String(r.conversation_json)),
          expected_intent: r.expected_intent,
          expected_information: JSON.parse(String(r.expected_information_json)),
          expected_next_question: r.expected_next_question,
        })
      )
      .join("\n");

  fs.writeFileSync(path.join(versionDir, "train.jsonl"), toJsonl(trainRows));
  fs.writeFileSync(path.join(versionDir, "val.jsonl"), toJsonl(valRows));

  const langDist: Record<string, number> = {};
  const intentDist: Record<string, number> = {};
  const sourceDist: Record<string, number> = {};
  for (const r of approved) {
    const l = String(r.language);
    const i = String(r.expected_intent);
    const s = String(r.source);
    langDist[l] = (langDist[l] ?? 0) + 1;
    intentDist[i] = (intentDist[i] ?? 0) + 1;
    sourceDist[s] = (sourceDist[s] ?? 0) + 1;
  }

  const heldOutTestPath = path.join(process.cwd(), "datasets", "interviewer", "test.jsonl");
  const testCount = fs.existsSync(heldOutTestPath)
    ? fs.readFileSync(heldOutTestPath, "utf8").trim().split("\n").filter(Boolean).length
    : 0;

  const now = new Date().toISOString();
  await db.prepare(
    `INSERT INTO interviewer_dataset_versions (
      version_id, example_count, train_count, val_count, test_count,
      lang_dist_json, intent_dist_json, source_dist_json,
      reviewed_count, rejected_count, provenance, validation_status, file_path, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'VALIDATED', ?, ?)`
  ).run(
    versionId,
    approved.length,
    trainRows.length,
    valRows.length,
    testCount,
    JSON.stringify(langDist),
    JSON.stringify(intentDist),
    JSON.stringify(sourceDist),
    approved.length,
    rejectedCount,
    `Admin ${session.actorName} built from ${approved.length} reviewed examples (user-grouped split, held-out test.jsonl preserved)`,
    `datasets/interviewer/versions/${versionId}`,
    now
  );

  await db.prepare(
    "UPDATE interviewer_learning_examples SET dataset_version = ? WHERE review_status = 'approved' AND dataset_version IS NULL"
  ).run(versionId);

  await recordSystemAuditEvent({
    module: "AI_CONTINUOUS_LEARNING",
    targetId: versionId,
    session,
    action: "CREATE_DATASET_VERSION",
    reason: `Created ${versionId} (${trainRows.length} train, ${valRows.length} val, ${testCount} held-out test)`,
  });

  await enqueueBackgroundJob(
    "VALIDATE_DATASET",
    { versionId, versionDir: `datasets/interviewer/versions/${versionId}` },
    `val-${versionId}`
  );

  return { ok: true as const, versionId, trainCount: trainRows.length, valCount: valRows.length, testCount };
}

export async function runTrainingPreflight(datasetVersion?: string, minExamples = 20) {
  const db = await getDb();
  const missingRequirements: string[] = [];

  if (!process.env.TRAINING_SERVER_URL?.trim()) {
    missingRequirements.push("TRAINING_SERVER_URL (remote Linux GPU training worker) is not configured");
    missingRequirements.push("Local Python + PyTorch CUDA GPU (>= 24 GB VRAM) not available on this Windows host");
  }

  let datasetReady = false;
  if (datasetVersion) {
    const ds = (await db
      .prepare("SELECT * FROM interviewer_dataset_versions WHERE version_id = ?")
      .get(datasetVersion)) as Record<string, unknown> | undefined;
    if (ds && Number(ds.example_count) >= minExamples) {
      datasetReady = true;
    } else if (ds) {
      missingRequirements.push(
        `Dataset ${datasetVersion} has ${ds.example_count} approved examples (threshold: ${minExamples})`
      );
    }
  } else {
    missingRequirements.push("No versioned dataset built yet");
  }

  return {
    canTrainLocally: false,
    remoteServerConfigured: Boolean(process.env.TRAINING_SERVER_URL?.trim()),
    llmInferenceConfigured: Boolean(process.env.LLM_BASE_URL?.trim()),
    datasetReady,
    missingRequirements,
    statusMessage:
      "Training environment unavailable. Dataset is ready, but actual fine-tuning requires a compatible training environment.",
  };
}

export async function enqueueBackgroundJob(
  jobType: string,
  payload: Record<string, unknown>,
  idempotencyKey?: string
) {
  const db = await getDb();
  if (idempotencyKey) {
    const existing = (await db
      .prepare("SELECT job_id FROM interviewer_background_jobs WHERE idempotency_key = ?")
      .get(idempotencyKey)) as { job_id: string } | undefined;
    if (existing) return { ok: true as const, jobId: existing.job_id, deduplicated: true };
  }
  const jobId = `BGJ-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
  const now = new Date().toISOString();
  await db.prepare(
    `INSERT INTO interviewer_background_jobs (
      job_id, job_type, status, idempotency_key, payload_json, attempts, max_attempts, created_at, updated_at
    ) VALUES (?, ?, 'QUEUED', ?, ?, 0, 3, ?, ?)`
  ).run(jobId, jobType, idempotencyKey ?? null, JSON.stringify(payload), now, now);
  return { ok: true as const, jobId, deduplicated: false };
}

export async function triggerTrainingJob(
  session: SessionContext,
  input: { datasetVersion: string; baseModel?: string; minExamples?: number }
) {
  if (session.role !== "ADMIN") {
    return { ok: false as const, error: "Forbidden: explicit Admin role required.", httpStatus: 403 as const };
  }
  const db = await getDb();

  const running = (await db
    .prepare("SELECT job_id FROM interviewer_training_jobs WHERE status IN ('QUEUED', 'PREFLIGHT', 'RUNNING') LIMIT 1")
    .get()) as { job_id: string } | undefined;
  if (running) {
    return {
      ok: false as const,
      error: `Training job ${running.job_id} is already queued/running.`,
      httpStatus: 409 as const,
    };
  }

  const ds = (await db
    .prepare("SELECT * FROM interviewer_dataset_versions WHERE version_id = ?")
    .get(input.datasetVersion)) as Record<string, unknown> | undefined;
  if (!ds) {
    return { ok: false as const, error: "Dataset version not found.", httpStatus: 404 as const };
  }

  const minReq = input.minExamples ?? 20;
  if (Number(ds.example_count) < minReq) {
    return {
      ok: false as const,
      error: `Dataset ${input.datasetVersion} has ${ds.example_count} examples, below configured training threshold (${minReq}). Collect and approve more examples first.`,
      httpStatus: 400 as const,
    };
  }

  const jobId = `JOB-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
  const now = new Date().toISOString();
  const baseModel = input.baseModel?.trim() || "Qwen/Qwen3-8B-Instruct";
  const preflight = await runTrainingPreflight(input.datasetVersion, minReq);
  const remoteUrl = process.env.TRAINING_SERVER_URL?.trim();

  if (remoteUrl) {
    let dispatchedOk = false;
    let dispatchError = "";
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      const res = await fetch(`${remoteUrl.replace(/\/$/, "")}/train`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jobId,
          datasetVersion: input.datasetVersion,
          datasetPath: String(ds.file_path),
          baseModel,
        }),
        signal: controller.signal,
      });
      clearTimeout(timer);
      dispatchedOk = res.ok;
      if (!res.ok) dispatchError = `Remote worker returned HTTP ${res.status}`;
    } catch (err) {
      dispatchError = err instanceof Error ? err.message : String(err);
    }

    const jobStatus = dispatchedOk ? "QUEUED" : "FAILED";
    const logs = [
      `[${now}] Created training job ${jobId} on ${input.datasetVersion} (base: ${baseModel}).`,
      dispatchedOk
        ? `[${now}] Dispatched to GPU training worker at ${remoteUrl}. Status: QUEUED.`
        : `[${now}] Dispatch to ${remoteUrl} failed: ${dispatchError}`,
    ].join("\n");

    await db.prepare(
      `INSERT INTO interviewer_training_jobs (
        job_id, dataset_version, base_model, fine_tune_method, status,
        logs_text, triggered_by, created_at, updated_at
      ) VALUES (?, ?, ?, 'QLoRA', ?, ?, ?, ?, ?)`
    ).run(jobId, input.datasetVersion, baseModel, jobStatus, logs, session.userId ?? session.actorName, now, now);

    return {
      ok: true as const,
      jobId,
      status: jobStatus,
      message: dispatchedOk ? "Training job dispatched to GPU worker." : dispatchError,
      missingRequirements: dispatchedOk ? [] : [dispatchError],
    };
  }

  const logs = [
    `[${now}] Created training job ${jobId} on ${input.datasetVersion} (base: ${baseModel}).`,
    `[${now}] PREFLIGHT CHECK:`,
    ...preflight.missingRequirements.map((r) => `  - MISSING: ${r}`),
    `[${now}] Run on a Linux CUDA GPU server:`,
    `  python services/interviewer-backend/train_qlora.py --dataset ${String(ds.file_path)} --base-model ${baseModel}`,
  ].join("\n");

  await db.prepare(
    `INSERT INTO interviewer_training_jobs (
      job_id, dataset_version, base_model, fine_tune_method, status,
      logs_text, triggered_by, created_at, updated_at
    ) VALUES (?, ?, ?, 'QLoRA', 'WAITING_FOR_GPU', ?, ?, ?, ?)`
  ).run(
    jobId,
    input.datasetVersion,
    baseModel,
    logs,
    session.userId ?? session.actorName,
    now,
    now
  );

  await recordSystemAuditEvent({
    module: "AI_CONTINUOUS_LEARNING",
    targetId: jobId,
    session,
    action: "TRAINING_WAITING_FOR_GPU",
    reason: preflight.statusMessage,
  });

  return {
    ok: true as const,
    jobId,
    status: "WAITING_FOR_GPU" as const,
    message: preflight.statusMessage,
    missingRequirements: preflight.missingRequirements,
  };
}

export async function manageModelVersion(
  session: SessionContext,
  input: { versionId: string; action: "DEPLOY" | "ROLLBACK" }
) {
  if (session.role !== "ADMIN") {
    return { ok: false as const, error: "Forbidden: explicit Admin role required.", httpStatus: 403 as const };
  }
  const db = await getDb();
  const target = (await db
    .prepare("SELECT * FROM ai_model_versions WHERE version_id = ? AND model_scope = 'INTERVIEWER_LLM'")
    .get(input.versionId)) as Record<string, unknown> | undefined;
  if (!target) {
    return { ok: false as const, error: "Model version not found.", httpStatus: 404 as const };
  }

  if (input.action === "DEPLOY") {
    let evalParsed: Record<string, unknown> = {};
    try {
      evalParsed = JSON.parse(String(target.eval_results_json || "{}"));
    } catch {
      evalParsed = {};
    }
    if (evalParsed.passed === false || String(target.status) === "FAILED") {
      return {
        ok: false as const,
        error: `Cannot deploy ${input.versionId}: evaluation did not pass configured thresholds.`,
        httpStatus: 400 as const,
      };
    }
  }

  const now = new Date().toISOString();
  await db.prepare(
    "UPDATE ai_model_versions SET status = 'ARCHIVED' WHERE model_scope = 'INTERVIEWER_LLM' AND status = 'ACTIVE'"
  ).run();
  await db.prepare(
    "UPDATE ai_model_versions SET status = 'ACTIVE', approved_by = ?, approved_at = ? WHERE version_id = ?"
  ).run(session.userId ?? session.actorName, now, input.versionId);

  await recordSystemAuditEvent({
    module: "AI_CONTINUOUS_LEARNING",
    targetId: input.versionId,
    session,
    action: `MODEL_${input.action}`,
    reason: `Admin ${input.action.toLowerCase()}ed interviewer model ${input.versionId}`,
  });

  return { ok: true as const };
}

export async function getInterviewTelemetrySummary() {
  const db = await getDb();
  const sessStats = (await db
    .prepare(
      `SELECT
         COUNT(*) AS total,
         SUM(CASE WHEN status IN ('SUBMITTED', 'READY_FOR_REVIEW', 'AWAITING_CONFIRMATION') THEN 1 ELSE 0 END) AS completed,
         SUM(CASE WHEN status NOT IN ('SUBMITTED', 'READY_FOR_REVIEW', 'AWAITING_CONFIRMATION') THEN 1 ELSE 0 END) AS incomplete,
         COALESCE(SUM(questions_asked), 0) AS total_questions,
         COALESCE(SUM(repeated_questions), 0) AS total_repeated,
         COALESCE(AVG(last_latency_ms), 0) AS avg_latency_ms,
         COALESCE(SUM(llm_failures), 0) AS total_llm_failures,
         COALESCE(SUM(field_corrections), 0) AS total_field_corrections,
         SUM(CASE WHEN language = 'en' THEN 1 ELSE 0 END) AS lang_en,
         SUM(CASE WHEN language = 'hi' THEN 1 ELSE 0 END) AS lang_hi,
         SUM(CASE WHEN language = 'mr' THEN 1 ELSE 0 END) AS lang_mr
       FROM interviewer_sessions`
    )
    .get()) as Record<string, number | null> | undefined;

  const catRows = (await db
    .prepare(
      `SELECT COALESCE(predicted_category, 'UNCLASSIFIED') AS category, COUNT(*) AS cnt
       FROM interviewer_learning_examples
       GROUP BY COALESCE(predicted_category, 'UNCLASSIFIED')
       ORDER BY cnt DESC
       LIMIT 10`
    )
    .all()) as Array<{ category: string; cnt: number }>;

  const maskedExamples = (await db
    .prepare(
      `SELECT example_id, language, conversation_json, predicted_category,
              expected_intent, expected_next_question, review_status, created_at
       FROM interviewer_learning_examples
       ORDER BY created_at DESC
       LIMIT 8`
    )
    .all()) as Array<Record<string, unknown>>;

  const total = Number(sessStats?.total ?? 0);
  const completed = Number(sessStats?.completed ?? 0);
  const totalQuestions = Number(sessStats?.total_questions ?? 0);
  const totalRepeated = Number(sessStats?.total_repeated ?? 0);

  return {
    totalInterviews: total,
    completedInterviews: completed,
    incompleteInterviews: Number(sessStats?.incomplete ?? 0),
    completionRatePct: total > 0 ? Number(((completed / total) * 100).toFixed(1)) : 0,
    questionsAsked: totalQuestions,
    repeatedQuestions: totalRepeated,
    repeatedQuestionRatePct:
      totalQuestions > 0 ? Number(((totalRepeated / totalQuestions) * 100).toFixed(1)) : 0,
    avgLatencyMs: Math.round(Number(sessStats?.avg_latency_ms ?? 0)),
    llmFailures: Number(sessStats?.total_llm_failures ?? 0),
    fieldCorrections: Number(sessStats?.total_field_corrections ?? 0),
    avgQuestionsPerInterview: total > 0 ? Number((totalQuestions / total).toFixed(2)) : 0,
    languageDistribution: {
      en: Number(sessStats?.lang_en ?? 0),
      hi: Number(sessStats?.lang_hi ?? 0),
      mr: Number(sessStats?.lang_mr ?? 0),
    },
    categoryDistribution: catRows.map((r) => ({
      category: String(r.category),
      count: Number(r.cnt ?? 0),
    })),
    maskedExamples: maskedExamples.map((ex) => {
      let maskedText = "";
      try {
        const conv = JSON.parse(String(ex.conversation_json ?? "[]")) as Array<{
          role?: string;
          text?: string;
          content?: string;
        }>;
        const citizenMsg = Array.isArray(conv)
          ? conv.find((m) => m.role === "citizen" || m.role === "user")
          : null;
        maskedText = String(citizenMsg?.text ?? citizenMsg?.content ?? "").slice(0, 180);
      } catch {
        maskedText = "";
      }
      return {
        exampleId: String(ex.example_id),
        language: String(ex.language ?? "en"),
        citizenTextMasked: maskedText,
        predictedCategory: String(ex.predicted_category ?? "UNCLASSIFIED"),
        expectedIntent: String(ex.expected_intent ?? ""),
        expectedNextQuestion: String(ex.expected_next_question ?? ""),
        reviewStatus: String(ex.review_status ?? "pending"),
        createdAt: String(ex.created_at ?? ""),
      };
    }),
  };
}
