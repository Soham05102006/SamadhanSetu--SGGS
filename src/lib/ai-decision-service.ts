import crypto from "node:crypto";
import { canAccessGrievance } from "./auth";
import { computeCrossLanguageSimilarity } from "./concepts";
import { getDb } from "./db";
import { invalidateAllOperationalCaches } from "./server-cache";
import type { PriorityLevel, SessionContext } from "./types";

export interface DepartmentCapacityAnalysis {
  department_id: string;
  department_name: string;
  open_complaints: number;
  received_today: number;
  overdue_complaints: number;
  total_staff: number;
  available_staff: number;
  utilization_pct: number | null;
  required_staff: number | null;
  staff_shortfall: number;
  estimated_resolution_min_days: number | null;
  estimated_resolution_max_days: number | null;
  sla_breach_risk: "HIGH" | "MEDIUM" | "LOW" | "INSUFFICIENT_DATA";
  capacity_status: "OVERLOADED" | "NEAR_CAPACITY" | "WITHIN_CAPACITY" | "INSUFFICIENT_DATA";
  recommendation_summary: string;
}

export interface StructuredComplaintAnalysis {
  main_problem: string;
  location_context: string;
  affected_population_or_infra: string;
  urgency_assessment: string;
  possible_consequences: string;
  key_facts: string[];
  suggested_sla_days: number;
  risk_and_escalation_assessment: string;
  provider_name: string;
  model_identifier: string;
  data_sources_used: string[];
  confidence_basis: string;
  capacity_analysis?: DepartmentCapacityAnalysis;
  grievance_state_signature?: string;
  implemented_actions?: string[];
  implemented_at?: string;
}

export interface ActualGrievanceSnapshot {
  grievance_id: string;
  department_id: string;
  department_name: string;
  assigned_officer_id: string | null;
  assigned_officer_name: string | null;
  priority: PriorityLevel;
  sla_days: number;
  status: string;
  submission_date: string;
  deadline_iso: string | null;
  updated_at: string;
}

export interface AiRecommendationRecord {
  recommendation_id: string;
  grievance_id: string;
  model_version: string;
  problem_summary: string;
  recommended_department_id: string | null;
  recommended_department_name: string | null;
  recommended_officer_id: string | null;
  recommended_officer_name: string | null;
  suggested_action: string;
  required_evidence: string[];
  field_inspection_recommended: boolean;
  historical_resolution_approach: string;
  estimated_resolution_days: number | null;
  escalation_recommended: boolean;
  duplicate_or_related_ids: string[];
  recommended_priority: PriorityLevel;
  confidence_score: number;
  explanation: string;
  similar_cases: Array<{
    grievance_id: string;
    subcategory: string;
    department_id: string;
    department_name: string;
    taluka: string;
    status: string;
    resolution_days: number | null;
    resolution_excerpt: string;
    was_successful: boolean;
    similarity_score: number;
  }>;
  structured_analysis: StructuredComplaintAnalysis;
  source_engine: string;
  status: "PENDING" | "ACCEPTED" | "MODIFIED" | "REJECTED" | "SUPERSEDED";
  reviewed_by_user_id: string | null;
  reviewed_by_name: string | null;
  review_reason: string | null;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
}

function tokenize(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, " ")
      .split(/\s+/)
      .filter((w) => w.length >= 3)
  );
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  for (const w of a) if (b.has(w)) inter++;
  return inter / (a.size + b.size - inter);
}

async function getActiveModelVersion(): Promise<{ version_id: string; model_name: string }> {
  const db = await getDb();
  const row = await db
    .prepare(
      "SELECT version_id, model_name FROM ai_model_versions WHERE status = 'ACTIVE' ORDER BY created_at DESC LIMIT 1"
    )
    .get<{ version_id: string; model_name: string }>();
  return row ?? { version_id: "MDL-V1.0", model_name: "v1.0-hybrid-rag-dss" };
}

function mapRecommendationRow(row: Record<string, unknown>): AiRecommendationRecord {
  const safeParseArray = <T,>(raw: unknown): T[] => {
    if (!raw || typeof raw !== "string") return [];
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as T[]) : [];
    } catch {
      return [];
    }
  };
  const safeParseObj = (raw: unknown): Partial<StructuredComplaintAnalysis> => {
    if (!raw || typeof raw !== "string") return {};
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  };

  const parsedStruct = safeParseObj(row.structured_analysis_json);
  const structured_analysis: StructuredComplaintAnalysis = {
    main_problem: parsedStruct.main_problem || String(row.problem_summary || ""),
    location_context: parsedStruct.location_context || "District / Taluka record",
    affected_population_or_infra:
      parsedStruct.affected_population_or_infra || "Local residents / civic infrastructure",
    urgency_assessment:
      parsedStruct.urgency_assessment || `Priority ${String(row.recommended_priority || "MEDIUM")}`,
    possible_consequences:
      parsedStruct.possible_consequences || "Continued service disruption if unaddressed within SLA.",
    key_facts: Array.isArray(parsedStruct.key_facts) ? parsedStruct.key_facts : [],
    suggested_sla_days:
      typeof parsedStruct.suggested_sla_days === "number" ? parsedStruct.suggested_sla_days : 3,
    risk_and_escalation_assessment:
      parsedStruct.risk_and_escalation_assessment ||
      (row.escalation_recommended ? "Escalation recommended for officer review." : "Standard departmental workflow."),
    provider_name: parsedStruct.provider_name || String(row.source_engine || "HISTORICAL_RAG"),
    model_identifier: parsedStruct.model_identifier || String(row.model_version || "v1.0-hybrid-rag-dss"),
    data_sources_used: Array.isArray(parsedStruct.data_sources_used)
      ? parsedStruct.data_sources_used
      : ["PostgreSQL Grievance Record", "Department & SLA Master"],
    confidence_basis:
      parsedStruct.confidence_basis || "Computed from historical case similarity and triage confidence.",
    ...(parsedStruct.capacity_analysis ? { capacity_analysis: parsedStruct.capacity_analysis } : {}),
    ...(parsedStruct.grievance_state_signature
      ? { grievance_state_signature: parsedStruct.grievance_state_signature }
      : {}),
    ...(Array.isArray(parsedStruct.implemented_actions)
      ? { implemented_actions: parsedStruct.implemented_actions }
      : {}),
    ...(parsedStruct.implemented_at ? { implemented_at: parsedStruct.implemented_at } : {}),
  };

  return {
    recommendation_id: String(row.recommendation_id),
    grievance_id: String(row.grievance_id),
    model_version: String(row.model_version),
    problem_summary: String(row.problem_summary),
    recommended_department_id: row.recommended_department_id ? String(row.recommended_department_id) : null,
    recommended_department_name: row.recommended_department_name ? String(row.recommended_department_name) : null,
    recommended_officer_id: row.recommended_officer_id ? String(row.recommended_officer_id) : null,
    recommended_officer_name: row.recommended_officer_name ? String(row.recommended_officer_name) : null,
    suggested_action: String(row.suggested_action),
    required_evidence: safeParseArray<string>(row.required_evidence_json),
    field_inspection_recommended: Boolean(row.field_inspection_recommended),
    historical_resolution_approach: String(row.historical_resolution_approach ?? ""),
    estimated_resolution_days:
      row.estimated_resolution_days !== null && row.estimated_resolution_days !== undefined
        ? Number(row.estimated_resolution_days)
        : null,
    escalation_recommended: Boolean(row.escalation_recommended),
    duplicate_or_related_ids: safeParseArray<string>(row.duplicate_or_related_ids_json),
    recommended_priority: (String(row.recommended_priority || "MEDIUM") as PriorityLevel),
    confidence_score: Number(row.confidence_score ?? 0.7),
    explanation: String(row.explanation ?? ""),
    similar_cases: safeParseArray(row.similar_cases_json),
    structured_analysis,
    source_engine: String(row.source_engine ?? "HISTORICAL_RAG"),
    status: (String(row.status || "PENDING") as AiRecommendationRecord["status"]),
    reviewed_by_user_id: row.reviewed_by_user_id ? String(row.reviewed_by_user_id) : null,
    reviewed_by_name: row.reviewed_by_name ? String(row.reviewed_by_name) : null,
    review_reason: row.review_reason ? String(row.review_reason) : null,
    reviewed_at: row.reviewed_at ? String(row.reviewed_at) : null,
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

async function tryGeminiSynthesis(promptPayload: {
  complaintTextAnonymized: string;
  category: string;
  subcategory: string;
  departmentName: string;
  taluka: string;
  locality: string;
  slaDays: number;
  historicalApproaches: string[];
  avgResolutionDays: number | null;
}): Promise<{
  modelUsed: string;
  problem_summary?: string;
  main_problem?: string;
  affected_population_or_infra?: string;
  urgency_assessment?: string;
  possible_consequences?: string;
  key_facts?: string[];
  suggested_action?: string;
  historical_resolution_approach?: string;
  explanation?: string;
  risk_and_escalation_assessment?: string;
  required_evidence?: string[];
  field_inspection_recommended?: boolean;
  recommended_priority?: PriorityLevel;
  suggested_sla_days?: number;
} | null> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  const model = process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const prompt = [
      "You are the SamadhanSetu Civic Grievance Decision Support Assistant.",
      "Analyze this anonymized citizen grievance and historical resolution context. Respond ONLY with valid JSON.",
      "Never include personal names, phone numbers, or PII. Human officers retain final decision authority.",
      JSON.stringify(promptPayload),
      'Required JSON keys: {"problem_summary": string, "main_problem": string, "affected_population_or_infra": string, "urgency_assessment": string, "possible_consequences": string, "key_facts": string[], "suggested_action": string, "historical_resolution_approach": string, "explanation": string, "risk_and_escalation_assessment": string, "required_evidence": string[], "field_inspection_recommended": boolean, "recommended_priority": "CRITICAL"|"HIGH"|"MEDIUM"|"LOW", "suggested_sla_days": number}',
    ].join("\n");

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.2,
            responseMimeType: "application/json",
          },
        }),
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) return null;
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== "object") return null;
    return { ...parsed, modelUsed: model };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function computeGrievanceStateSignature(state: {
  department_id: string;
  priority: string;
  sla_days: number;
  status: string;
  assigned_officer_id?: string | null;
}): string {
  return [
    state.department_id,
    state.priority,
    state.sla_days,
    state.status,
    state.assigned_officer_id ?? "",
  ].join("|");
}

function computeDeadlineIso(submissionDate: string, slaDays: number): string | null {
  const base = new Date(submissionDate);
  if (Number.isNaN(base.getTime())) return null;
  base.setUTCDate(base.getUTCDate() + Math.max(1, slaDays));
  return base.toISOString().slice(0, 10);
}

export async function getActualGrievanceSnapshot(
  grievanceId: string
): Promise<ActualGrievanceSnapshot | null> {
  const db = await getDb();
  const row = await db
    .prepare(
      `SELECT g.grievance_id, g.department_id, COALESCE(d.department_name, g.department_id) AS department_name,
              g.assigned_to_user_id AS assigned_officer_id, u_assign.full_name AS assigned_officer_name,
              g.priority, g.sla_days, g.status, g.submission_date, g.updated_at
       FROM grievances g
       LEFT JOIN departments d ON g.department_id = d.department_id
       LEFT JOIN users u_assign ON g.assigned_to_user_id = u_assign.user_id
       WHERE g.grievance_id = ?`
    )
    .get<Record<string, unknown>>(grievanceId);
  if (!row) return null;
  const slaDays = Number(row.sla_days ?? 3);
  const subDate = String(row.submission_date ?? "");
  return {
    grievance_id: String(row.grievance_id),
    department_id: String(row.department_id ?? ""),
    department_name: String(row.department_name ?? row.department_id ?? ""),
    assigned_officer_id: row.assigned_officer_id ? String(row.assigned_officer_id) : null,
    assigned_officer_name: row.assigned_officer_name ? String(row.assigned_officer_name) : null,
    priority: String(row.priority || "MEDIUM") as PriorityLevel,
    sla_days: slaDays,
    status: String(row.status ?? ""),
    submission_date: subDate,
    deadline_iso: computeDeadlineIso(subDate, slaDays),
    updated_at: String(row.updated_at ?? ""),
  };
}

export async function getDecisionSupportBundle(
  grievanceId: string,
  forceRegenerate = false
): Promise<{
  recommendation: AiRecommendationRecord;
  actualGrievanceState: ActualGrievanceSnapshot;
  history: AiRecommendationRecord[];
} | null> {
  const recommendation = await generateDecisionSupportRecommendation(grievanceId, forceRegenerate);
  const actualGrievanceState = await getActualGrievanceSnapshot(grievanceId);
  if (!recommendation || !actualGrievanceState) return null;

  const db = await getDb();
  const histRows = await db
    .prepare(
      "SELECT * FROM ai_recommendations WHERE grievance_id = ? ORDER BY created_at DESC LIMIT 6"
    )
    .all<Record<string, unknown>>(grievanceId);
  const history = histRows.map(mapRecommendationRow);
  return { recommendation, actualGrievanceState, history };
}

export async function generateDecisionSupportRecommendation(
  grievanceId: string,
  forceRegenerate = false
): Promise<AiRecommendationRecord | null> {
  const db = await getDb();

  if (!forceRegenerate) {
    const existing = await db
      .prepare("SELECT * FROM ai_recommendations WHERE grievance_id = ? ORDER BY created_at DESC LIMIT 1")
      .get<Record<string, unknown>>(grievanceId);
    if (existing) {
      const mapped = mapRecommendationRow(existing);
      const live = await getActualGrievanceSnapshot(grievanceId);
      const currentSig = live ? computeGrievanceStateSignature(live) : null;
      const storedSig = mapped.structured_analysis.grievance_state_signature ?? null;

      if (
        mapped.status === "PENDING" &&
        live &&
        storedSig &&
        currentSig &&
        storedSig !== currentSig
      ) {
        await db
          .prepare(
            "UPDATE ai_recommendations SET status = 'SUPERSEDED', updated_at = ? WHERE recommendation_id = ?"
          )
          .run(new Date().toISOString(), mapped.recommendation_id);
      } else {
        return mapped;
      }
    }
  } else {
    await db
      .prepare(
        "UPDATE ai_recommendations SET status = 'SUPERSEDED', updated_at = ? WHERE grievance_id = ? AND status = 'PENDING'"
      )
      .run(new Date().toISOString(), grievanceId);
  }

  const grv = await db
    .prepare(
      `SELECT g.*, d.department_name, c.sensitive as cat_sensitive, c.sla_days as cat_sla_days
       FROM grievances g
       LEFT JOIN departments d ON g.department_id = d.department_id
       LEFT JOIN categories c ON g.category_id = c.category_id
       WHERE g.grievance_id = ?`
    )
    .get<Record<string, unknown>>(grievanceId);

  if (!grv) return null;

  const complaintText = String(grv.complaint_text ?? "");
  // Strip any phone/email patterns before sending to external LLM
  const anonymizedText = complaintText
    .replace(/\b\d{10}\b/g, "[REDACTED_PHONE]")
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[REDACTED_EMAIL]");

  const categoryId = String(grv.category_id ?? "");
  const category = String(grv.category ?? "");
  const subcategory = String(grv.subcategory ?? "");
  const deptId = String(grv.department_id ?? "");
  const deptName = String(grv.department_name ?? deptId);
  const taluka = String(grv.broad_location_taluka ?? "");
  const locality = String(grv.broad_location_locality ?? "");
  const slaDays = Number(grv.sla_days ?? grv.cat_sla_days ?? 3);
  const sensitive = Boolean(grv.sensitive || grv.cat_sensitive);
  const currentPriority = (String(grv.priority || "MEDIUM") as PriorityLevel);
  const queryTokens = tokenize(complaintText);
  const todayIso = new Date().toISOString().slice(0, 10);

  // Run all historical RAG, feedback, officer load, related reports, and capacity queries concurrently
  const [
    activeModel,
    histRows,
    successfulFeedback,
    officerRow,
    relatedRows,
    deptLoadRow,
    deptStaffRows,
    onLeaveRows,
  ] = await Promise.all([
    getActiveModelVersion(),
    db
      .prepare(
        `SELECT g.grievance_id, g.complaint_text, g.subcategory, g.department_id, d.department_name,
                g.broad_location_taluka, g.status, g.resolution_text, g.submission_date, g.resolution_date,
                g.reopen_count,
                CASE WHEN g.resolution_date IS NOT NULL AND g.resolution_date != '' THEN ROUND((NULLIF(g.resolution_date, '')::date - NULLIF(g.submission_date, '')::date)::numeric, 1) ELSE NULL END as res_days
         FROM grievances g
         LEFT JOIN departments d ON g.department_id = d.department_id
         WHERE g.grievance_id != ?
           AND g.is_quarantined = 0
           AND g.status IN ('Resolved', 'Closed')
           AND (g.category_id = ? OR g.department_id = ?)
         ORDER BY g.submission_date DESC
         LIMIT 60`
      )
      .all<Record<string, unknown>>(grievanceId, categoryId, deptId),
    db
      .prepare(
        `SELECT workflow_action, reason, COUNT(*) as cnt
         FROM ai_decision_feedback
         WHERE validated_for_training = 1
           AND (citizen_reopened = 0 OR citizen_reopened IS NULL)
           AND outcome_status IN ('Resolved', 'Closed', 'In Progress', 'Forwarded to Officer')
         GROUP BY workflow_action, reason
         ORDER BY cnt DESC
         LIMIT 5`
      )
      .all<{ workflow_action: string | null; reason: string | null; cnt: number }>(),
    db
      .prepare(
        `SELECT u.user_id, u.full_name, u.assigned_region,
                (SELECT COUNT(*) FROM grievances g2 WHERE g2.assigned_to_user_id = u.user_id AND g2.status NOT IN ('Resolved', 'Closed')) as active_load
         FROM users u
         JOIN staff_assignments sa ON sa.user_id = u.user_id
         WHERE u.is_active = 1
           AND u.role = 'DEPT_OFFICER'
           AND sa.department_id = ?
         ORDER BY CASE WHEN u.assigned_region = ? THEN 0 ELSE 1 END, active_load ASC
         LIMIT 1`
      )
      .get<{ user_id: string; full_name: string; active_load: number }>(deptId, taluka),
    db
      .prepare(
        `SELECT grievance_id, complaint_text
         FROM grievances
         WHERE grievance_id != ?
           AND is_quarantined = 0
           AND status NOT IN ('Resolved', 'Closed')
           AND category_id = ?
           AND broad_location_taluka = ?
         ORDER BY submission_date DESC
         LIMIT 15`
      )
      .all<{ grievance_id: string; complaint_text: string }>(grievanceId, categoryId, taluka),
    db
      .prepare(
        `SELECT
           COUNT(*) FILTER (WHERE status NOT IN ('Resolved', 'Closed') AND is_quarantined = 0) AS open_count,
           COUNT(*) FILTER (WHERE substr(submission_date, 1, 10) = ? AND is_quarantined = 0) AS received_today,
           COUNT(*) FILTER (WHERE status NOT IN ('Resolved', 'Closed') AND is_quarantined = 0 AND (EXTRACT(EPOCH FROM (NOW() - NULLIF(submission_date, '')::timestamptz)) / 86400.0) > sla_days) AS overdue_count
         FROM grievances
         WHERE department_id = ?`
      )
      .get<{ open_count: number; received_today: number; overdue_count: number }>(todayIso, deptId),
    db
      .prepare(
        `SELECT DISTINCT u.user_id
         FROM users u
         JOIN staff_assignments sa ON sa.user_id = u.user_id
         WHERE sa.department_id = ? AND u.role = 'DEPT_STAFF' AND u.is_active = 1`
      )
      .all<{ user_id: string }>(deptId),
    db
      .prepare(
        `SELECT DISTINCT officer_user_id
         FROM officer_leave_requests
         WHERE status = 'Approved' AND start_date <= ? AND end_date >= ?`
      )
      .all<{ officer_user_id: string }>(todayIso, todayIso),
  ]);

  const scoredHistory = histRows
    .map((h) => {
      const text = String(h.complaint_text ?? "");
      const jac = jaccard(queryTokens, tokenize(text));
      const concept = computeCrossLanguageSimilarity(complaintText, text).score;
      const sameSub = String(h.subcategory) === subcategory ? 0.25 : 0;
      const sameTaluka = String(h.broad_location_taluka) === taluka ? 0.1 : 0;
      const score = Math.min(0.99, Number((jac * 0.45 + concept * 0.35 + sameSub + sameTaluka).toFixed(2)));
      return {
        grievance_id: String(h.grievance_id),
        subcategory: String(h.subcategory),
        department_id: String(h.department_id ?? deptId),
        department_name: String(h.department_name ?? deptName),
        taluka: String(h.broad_location_taluka),
        status: String(h.status),
        resolution_days: h.res_days !== null ? Math.max(0.5, Number(h.res_days)) : null,
        resolution_excerpt: String(h.resolution_text ?? "Resolved following departmental verification.").slice(0, 180),
        was_successful: Number(h.reopen_count ?? 0) === 0,
        similarity_score: score,
      };
    })
    .filter((s) => s.similarity_score >= 0.2)
    .sort((a, b) => b.similarity_score - a.similarity_score)
    .slice(0, 4);

  const validDays = scoredHistory
    .map((s) => s.resolution_days)
    .filter((d): d is number => d !== null && Number.isFinite(d));
  const estimatedDays =
    validDays.length > 0
      ? Math.max(1, Math.round(validDays.reduce((sum, d) => sum + d, 0) / validDays.length))
      : null;

  const duplicateOrRelatedIds = relatedRows
    .filter((r) => {
      const jac = jaccard(queryTokens, tokenize(r.complaint_text));
      const con = computeCrossLanguageSimilarity(complaintText, r.complaint_text).score;
      return jac >= 0.25 || con >= 0.45;
    })
    .slice(0, 4)
    .map((r) => r.grievance_id);

  // 5. Rule + historical synthesis
  const textLower = complaintText.toLowerCase();
  const needsInspection =
    /road|pothole|pipe|leak|drain|wire|pole|bridge|water|garbage|school|hospital|building|damage|flood/i.test(
      textLower
    ) || scoredHistory.some((h) => /inspect|site|field|repair|verify/i.test(h.resolution_excerpt));

  const escalationRecommended =
    sensitive ||
    currentPriority === "CRITICAL" ||
    Boolean(grv.reopen_count && Number(grv.reopen_count) > 0) ||
    String(grv.status) === "Disputed" ||
    String(grv.sla_risk_level) === "HIGH";

  const requiredEvidence: string[] = [];
  if (needsInspection) requiredEvidence.push("Geo-tagged field inspection photo & site verification note");
  if (sensitive) requiredEvidence.push("Confidential officer verification memo (identity-masked)");
  if (duplicateOrRelatedIds.length > 0) requiredEvidence.push("Cluster cross-check against related open grievances");
  if (requiredEvidence.length === 0) requiredEvidence.push("Departmental action confirmation & resolution remark");

  const topSuccessPattern =
    scoredHistory[0]?.resolution_excerpt ||
    (successfulFeedback[0]?.workflow_action
      ? `Validated workflow pattern: ${successfulFeedback[0].workflow_action}`
      : `Route to ${deptName} for verification and time-bound resolution.`);

  let problemSummary =
    String(grv.ai_summary || "").trim() ||
    `${subcategory} issue reported in ${locality || taluka || "district"} requiring ${deptName} review.`;
  let suggestedAction = needsInspection
    ? `Arrange a field inspection via ${deptName}${officerRow ? ` (${officerRow.full_name})` : ""} and initiate corrective action.`
    : `Assign to ${deptName}${officerRow ? ` (${officerRow.full_name})` : ""} for verification and structured resolution.`;
  let historicalResolutionApproach = topSuccessPattern;
  let recommendedPriority: PriorityLevel = currentPriority;
  let explanation =
    scoredHistory.length > 0
      ? `Retrieved ${scoredHistory.length} similar resolved ${category} case(s) from PostgreSQL${
          estimatedDays ? ` (avg ${estimatedDays}d resolution)` : ""
        }${duplicateOrRelatedIds.length > 0 ? ` and detected ${duplicateOrRelatedIds.length} related open report(s)` : ""}.`
      : `No closely matching resolved historical records found in PostgreSQL for this query; synthesized from department SLA policy (${slaDays}d) and grievance text.`;
  let sourceEngine = "HISTORICAL_RAG";

  // Deterministic Department Capacity & Resolution Advisor
  const openCount = Number(deptLoadRow?.open_count ?? 0);
  const receivedToday = Number(deptLoadRow?.received_today ?? 0);
  const overdueCount = Number(deptLoadRow?.overdue_count ?? 0);
  const onLeaveSet = new Set(onLeaveRows.map((r) => r.officer_user_id));
  const totalStaff = deptStaffRows.length;
  const availableStaff = deptStaffRows.filter((s) => !onLeaveSet.has(s.user_id)).length;

  const avgHoursPerComplaint = currentPriority === "CRITICAL" || currentPriority === "HIGH" ? 3.5 : 2.5;
  const windowDays = Math.max(1, Math.min(slaDays, 3));
  const productiveHoursPerStaff = 6 * windowDays;
  const estimatedWorkHoursDue = openCount * avgHoursPerComplaint;

  let capacityAnalysis: DepartmentCapacityAnalysis;
  if (availableStaff <= 0) {
    capacityAnalysis = {
      department_id: deptId,
      department_name: deptName,
      open_complaints: openCount,
      received_today: receivedToday,
      overdue_complaints: overdueCount,
      total_staff: totalStaff,
      available_staff: 0,
      utilization_pct: null,
      required_staff: totalStaff === 0 ? null : Math.ceil(estimatedWorkHoursDue / productiveHoursPerStaff),
      staff_shortfall: totalStaff === 0 ? 0 : Math.ceil(estimatedWorkHoursDue / productiveHoursPerStaff),
      estimated_resolution_min_days: estimatedDays ?? slaDays,
      estimated_resolution_max_days: (estimatedDays ?? slaDays) + 2,
      sla_breach_risk: openCount > 0 ? "HIGH" : "INSUFFICIENT_DATA",
      capacity_status: "INSUFFICIENT_DATA",
      recommendation_summary:
        "Insufficient active staff capacity data for this department. Assign temporary officer coverage or escalate.",
    };
  } else {
    const capacityHours = availableStaff * productiveHoursPerStaff;
    const utilizationPct = Math.round((estimatedWorkHoursDue / capacityHours) * 100);
    const requiredStaff = Math.ceil(estimatedWorkHoursDue / productiveHoursPerStaff);
    const staffShortfall = Math.max(0, requiredStaff - availableStaff);
    const baseDays = Math.max(1, estimatedDays ?? slaDays);
    const estMinDays = utilizationPct > 100 ? Math.max(baseDays, Math.ceil(baseDays * (utilizationPct / 120))) : baseDays;
    const estMaxDays = estMinDays + (utilizationPct > 120 ? 2 : 1);
    const capacityStatus: DepartmentCapacityAnalysis["capacity_status"] =
      utilizationPct > 100 ? "OVERLOADED" : utilizationPct >= 80 ? "NEAR_CAPACITY" : "WITHIN_CAPACITY";
    const slaBreachRisk: DepartmentCapacityAnalysis["sla_breach_risk"] =
      estMaxDays > slaDays || overdueCount > 0 ? "HIGH" : utilizationPct >= 80 ? "MEDIUM" : "LOW";

    const recSummary =
      capacityStatus === "OVERLOADED"
        ? `${deptName} is at ${utilizationPct}% capacity (${openCount} open cases, ${availableStaff} staff available). Estimated resolution expands to ${estMinDays}–${estMaxDays} days (vs ${slaDays}d SLA). Recommend adding +${staffShortfall} staff or temporary reassignment.`
        : capacityStatus === "NEAR_CAPACITY"
          ? `${deptName} is near capacity (${utilizationPct}% utilization, ${availableStaff} staff available). Monitor SLA closely; estimated resolution ${estMinDays}–${estMaxDays} days.`
          : `${deptName} has sufficient capacity (${utilizationPct}% utilization, ${availableStaff} staff available). Expected resolution within ${estMinDays}–${estMaxDays} days.`;

    capacityAnalysis = {
      department_id: deptId,
      department_name: deptName,
      open_complaints: openCount,
      received_today: receivedToday,
      overdue_complaints: overdueCount,
      total_staff: totalStaff,
      available_staff: availableStaff,
      utilization_pct: utilizationPct,
      required_staff: requiredStaff,
      staff_shortfall: staffShortfall,
      estimated_resolution_min_days: estMinDays,
      estimated_resolution_max_days: estMaxDays,
      sla_breach_risk: slaBreachRisk,
      capacity_status: capacityStatus,
      recommendation_summary: recSummary,
    };

    if (capacityStatus === "OVERLOADED" && staffShortfall > 0) {
      suggestedAction = `${suggestedAction} Note: ${deptName} is at ${utilizationPct}% workload — recommend +${staffShortfall} temporary staff to avoid SLA breach.`;
    }
  }

  const structuredAnalysis: StructuredComplaintAnalysis = {
    main_problem: `${subcategory} (${category})`,
    location_context: `${locality ? `${locality}, ` : ""}${taluka || "Nanded District"}`,
    affected_population_or_infra: needsInspection
      ? "Local civic infrastructure & area residents"
      : "Affected citizen / public service delivery",
    urgency_assessment: `${currentPriority} priority • SLA ${slaDays} day(s) • Risk ${String(grv.sla_risk_level || "LOW")}`,
    possible_consequences: escalationRecommended
      ? "Elevated risk of public disruption, safety hazard, or SLA breach if delayed."
      : "Service delay or citizen dissatisfaction if not addressed within SLA.",
    key_facts: [
      `Category: ${category} / ${subcategory}`,
      `Jurisdiction: ${locality ? `${locality}, ` : ""}${taluka}`,
      `Configured SLA: ${slaDays} day(s)`,
      `Dept Workload: ${openCount} open (${receivedToday} today), ${availableStaff} staff available`,
      ...(duplicateOrRelatedIds.length > 0
        ? [`${duplicateOrRelatedIds.length} related open complaint(s) in same taluka`]
        : []),
    ],
    suggested_sla_days: slaDays,
    risk_and_escalation_assessment:
      capacityAnalysis.capacity_status === "OVERLOADED"
        ? capacityAnalysis.recommendation_summary
        : escalationRecommended
          ? "Escalation or priority officer review advised due to sensitivity, SLA risk, or priority level."
          : "Standard departmental handling within configured SLA.",
    provider_name: "SamadhanSetu Capacity & Historical RAG Engine",
    model_identifier: activeModel.model_name,
    data_sources_used: [
      `PostgreSQL Grievance (${grievanceId})`,
      `PostgreSQL Dept Workload (${openCount} open, ${availableStaff} staff)`,
      `PostgreSQL Historical Resolved Cases (${scoredHistory.length} matched)`,
      `Department & Category SLA Master (${deptId})`,
      ...(successfulFeedback.length > 0 ? [`Validated Officer Decisions (${successfulFeedback.length} patterns)`] : []),
    ],
    confidence_basis: "Weighted combination of triage confidence, department capacity, and historical similarity.",
    capacity_analysis: capacityAnalysis,
    grievance_state_signature: computeGrievanceStateSignature({
      department_id: deptId,
      priority: currentPriority,
      sla_days: slaDays,
      status: String(grv.status ?? ""),
      assigned_officer_id: grv.assigned_to_user_id ? String(grv.assigned_to_user_id) : null,
    }),
  };

  const geminiOut = await tryGeminiSynthesis({
    complaintTextAnonymized: anonymizedText,
    category,
    subcategory,
    departmentName: deptName,
    taluka,
    locality,
    slaDays,
    historicalApproaches: scoredHistory.map((s) => s.resolution_excerpt),
    avgResolutionDays: estimatedDays,
  });

  if (geminiOut) {
    sourceEngine = "GEMINI_HISTORICAL_RAG";
    if (geminiOut.problem_summary) problemSummary = geminiOut.problem_summary;
    if (geminiOut.suggested_action) suggestedAction = geminiOut.suggested_action;
    if (geminiOut.historical_resolution_approach) {
      historicalResolutionApproach = geminiOut.historical_resolution_approach;
    }
    if (geminiOut.explanation) explanation = geminiOut.explanation;
    if (Array.isArray(geminiOut.required_evidence) && geminiOut.required_evidence.length > 0) {
      requiredEvidence.splice(0, requiredEvidence.length, ...geminiOut.required_evidence.slice(0, 4));
    }
    if (
      geminiOut.recommended_priority &&
      ["CRITICAL", "HIGH", "MEDIUM", "LOW"].includes(geminiOut.recommended_priority)
    ) {
      recommendedPriority = geminiOut.recommended_priority;
    }
    if (geminiOut.main_problem) structuredAnalysis.main_problem = geminiOut.main_problem;
    if (geminiOut.affected_population_or_infra) {
      structuredAnalysis.affected_population_or_infra = geminiOut.affected_population_or_infra;
    }
    if (geminiOut.urgency_assessment) structuredAnalysis.urgency_assessment = geminiOut.urgency_assessment;
    if (geminiOut.possible_consequences) {
      structuredAnalysis.possible_consequences = geminiOut.possible_consequences;
    }
    if (Array.isArray(geminiOut.key_facts) && geminiOut.key_facts.length > 0) {
      structuredAnalysis.key_facts = geminiOut.key_facts.slice(0, 5);
    }
    if (typeof geminiOut.suggested_sla_days === "number" && geminiOut.suggested_sla_days > 0) {
      structuredAnalysis.suggested_sla_days = Math.round(geminiOut.suggested_sla_days);
    }
    if (geminiOut.risk_and_escalation_assessment) {
      structuredAnalysis.risk_and_escalation_assessment = geminiOut.risk_and_escalation_assessment;
    }
    structuredAnalysis.provider_name = "Google Gemini API + PostgreSQL RAG";
    structuredAnalysis.model_identifier = geminiOut.modelUsed;
    structuredAnalysis.data_sources_used.push(`Google Gemini (${geminiOut.modelUsed})`);
  }

  const baseConf = Number(grv.ai_confidence ?? 0.72);
  const histBoost = scoredHistory.length > 0 ? Math.min(0.18, scoredHistory[0].similarity_score * 0.2) : 0;
  const confidenceScore = Number(Math.min(0.96, Math.max(0.45, baseConf * 0.8 + histBoost)).toFixed(2));

  const recId = `REC-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
  const nowIso = new Date().toISOString();

  await db
    .prepare(
      `INSERT INTO ai_recommendations (
        recommendation_id, grievance_id, model_version, problem_summary,
        recommended_department_id, recommended_department_name,
        recommended_officer_id, recommended_officer_name,
        suggested_action, required_evidence_json, field_inspection_recommended,
        historical_resolution_approach, estimated_resolution_days,
        escalation_recommended, duplicate_or_related_ids_json,
        recommended_priority, confidence_score, explanation, similar_cases_json,
        structured_analysis_json, source_engine, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?, ?)`
    )
    .run(
      recId,
      grievanceId,
      structuredAnalysis.model_identifier,
      problemSummary,
      deptId,
      deptName,
      officerRow?.user_id ?? null,
      officerRow?.full_name ?? null,
      suggestedAction,
      JSON.stringify(requiredEvidence),
      needsInspection ? 1 : 0,
      historicalResolutionApproach,
      estimatedDays,
      escalationRecommended ? 1 : 0,
      JSON.stringify(duplicateOrRelatedIds),
      recommendedPriority,
      confidenceScore,
      explanation,
      JSON.stringify(scoredHistory),
      JSON.stringify(structuredAnalysis),
      sourceEngine,
      nowIso,
      nowIso
    );

  const saved = await db
    .prepare("SELECT * FROM ai_recommendations WHERE recommendation_id = ?")
    .get<Record<string, unknown>>(recId);
  return saved ? mapRecommendationRow(saved) : null;
}

export async function recordRecommendationFeedback(
  session: SessionContext,
  grievanceId: string,
  input: {
    recommendationId?: string;
    decision: "ACCEPT" | "MODIFY" | "REJECT";
    reason?: string;
    actualDepartmentId?: string;
    actualPriority?: PriorityLevel;
  }
) {
  const db = await getDb();
  const rec = input.recommendationId
    ? await db
        .prepare("SELECT * FROM ai_recommendations WHERE recommendation_id = ? AND grievance_id = ?")
        .get<Record<string, unknown>>(input.recommendationId, grievanceId)
    : await db
        .prepare("SELECT * FROM ai_recommendations WHERE grievance_id = ? ORDER BY created_at DESC LIMIT 1")
        .get<Record<string, unknown>>(grievanceId);

  if (!rec) {
    return { ok: false as const, error: "AI recommendation not found for this grievance.", httpStatus: 404 as const };
  }

  const grv = await db
    .prepare(
      `SELECT g.department_id, g.category_id, g.priority, g.sla_days, g.status, g.sensitive, g.identity_hiding,
              g.assigned_to_user_id AS assigned_officer_id, u_assign.full_name AS assigned_officer_name,
              g.citizen_user_id, g.submission_date, g.resolution_date, g.reopen_count
       FROM grievances g
       LEFT JOIN users u_assign ON g.assigned_to_user_id = u_assign.user_id
       WHERE g.grievance_id = ?`
    )
    .get<Record<string, unknown>>(grievanceId);
  if (!grv) {
    return { ok: false as const, error: "Grievance not found.", httpStatus: 404 as const };
  }

  if (
    !canAccessGrievance(session, {
      department_id: String(grv.department_id ?? ""),
      category_id: String(grv.category_id ?? ""),
      sensitive: Boolean(grv.sensitive),
      citizen_user_id: grv.citizen_user_id ? String(grv.citizen_user_id) : null,
    })
  ) {
    return {
      ok: false as const,
      error: "Forbidden: You do not have permission to act on this grievance.",
      httpStatus: 403 as const,
    };
  }

  const mappedExisting = mapRecommendationRow(rec);
  if (input.decision === "ACCEPT" && mappedExisting.status === "ACCEPTED") {
    const actualGrievanceState = await getActualGrievanceSnapshot(grievanceId);
    const histRows = await db
      .prepare("SELECT * FROM ai_recommendations WHERE grievance_id = ? ORDER BY created_at DESC LIMIT 6")
      .all<Record<string, unknown>>(grievanceId);
    return {
      ok: true as const,
      recommendation: mappedExisting,
      actualGrievanceState,
      history: histRows.map(mapRecommendationRow),
      implementedActions: mappedExisting.structured_analysis.implemented_actions ?? [],
    };
  }

  const nextStatus =
    input.decision === "ACCEPT"
      ? "ACCEPTED"
      : input.decision === "MODIFY"
        ? "MODIFIED"
        : "REJECTED";
  const nowIso = new Date().toISOString();

  const implementedActions: string[] = [];
  const nextStruct = { ...mappedExisting.structured_analysis };

  await db.transaction(async (tx) => {
    let finalDeptId = String(grv.department_id ?? "");
    let finalPriority = String(grv.priority ?? "MEDIUM") as PriorityLevel;
    let finalSlaDays = Number(grv.sla_days ?? 3);
    let finalOfficerId = grv.assigned_officer_id ? String(grv.assigned_officer_id) : null;
    let finalOfficerName = grv.assigned_officer_name ? String(grv.assigned_officer_name) : null;
    let finalStatus = String(grv.status ?? "Submitted");

    if (input.decision === "ACCEPT") {
      const recDept = mappedExisting.recommended_department_id;
      if (recDept && recDept !== finalDeptId) {
        finalDeptId = recDept;
        implementedActions.push(`Assigned department updated to ${mappedExisting.recommended_department_name || recDept}`);
      }

      if (mappedExisting.recommended_priority && mappedExisting.recommended_priority !== finalPriority) {
        finalPriority = mappedExisting.recommended_priority;
        implementedActions.push(`Priority updated to ${finalPriority}`);
      }

      const suggestedSla = mappedExisting.structured_analysis.suggested_sla_days;
      if (typeof suggestedSla === "number" && suggestedSla > 0 && suggestedSla !== finalSlaDays) {
        finalSlaDays = suggestedSla;
        implementedActions.push(`SLA updated to ${finalSlaDays} day(s)`);
      }

      if (
        mappedExisting.recommended_officer_id &&
        (!finalOfficerId || recDept !== String(grv.department_id ?? ""))
      ) {
        finalOfficerId = mappedExisting.recommended_officer_id;
        finalOfficerName = mappedExisting.recommended_officer_name;
        implementedActions.push(`Assigned officer: ${finalOfficerName || finalOfficerId}`);
      }

      if (
        finalStatus === "Submitted" ||
        finalStatus === "Under Operator Review" ||
        finalStatus === "Forwarded to Officer"
      ) {
        finalStatus = "In Progress";
        implementedActions.push(`Workflow status advanced to In Progress`);
      }

      if (implementedActions.length === 0) {
        implementedActions.push(
          `Confirmed active department (${finalDeptId}), priority (${finalPriority}), and ${finalSlaDays}d SLA`
        );
      }

      await tx
        .prepare(
          `UPDATE grievances
           SET department_id = ?, priority = ?, sla_days = ?, assigned_to_user_id = ?, status = ?, updated_at = ?
           WHERE grievance_id = ?`
        )
        .run(
          finalDeptId,
          finalPriority,
          finalSlaDays,
          finalOfficerId,
          finalStatus,
          nowIso,
          grievanceId
        );

      nextStruct.implemented_actions = implementedActions;
      nextStruct.implemented_at = nowIso;
      nextStruct.grievance_state_signature = computeGrievanceStateSignature({
        department_id: finalDeptId,
        priority: finalPriority,
        sla_days: finalSlaDays,
        status: finalStatus,
        assigned_officer_id: finalOfficerId,
      });
    }

    await tx
      .prepare(
        `UPDATE ai_recommendations
         SET status = ?, reviewed_by_user_id = ?, reviewed_by_name = ?, review_reason = ?, structured_analysis_json = ?, reviewed_at = ?, updated_at = ?
         WHERE recommendation_id = ?`
      )
      .run(
        nextStatus,
        session.userId ?? null,
        session.actorName,
        input.reason?.trim() || null,
        JSON.stringify(nextStruct),
        nowIso,
        nowIso,
        String(rec.recommendation_id)
      );

    const safeForTraining = !grv.identity_hiding ? 1 : 0;

    await tx
      .prepare(
        `INSERT INTO ai_decision_feedback (
          feedback_id, recommendation_id, grievance_id, actor_user_id, actor_role, actor_name,
          decision_type, workflow_action, recommended_department_id, actual_department_id,
          recommended_priority, actual_priority, reason, outcome_status,
          citizen_reopened, validated_for_training, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        `FBK-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
        String(rec.recommendation_id),
        grievanceId,
        session.userId ?? null,
        session.role,
        session.actorName,
        input.decision,
        input.decision === "ACCEPT" ? "AI_RECOMMENDATION_IMPLEMENTED" : `AI_RECOMMENDATION_${nextStatus}`,
        rec.recommended_department_id ? String(rec.recommended_department_id) : null,
        input.actualDepartmentId ?? finalDeptId,
        rec.recommended_priority ? String(rec.recommended_priority) : null,
        input.actualPriority ?? finalPriority,
        input.reason?.trim() || null,
        finalStatus,
        Number(grv.reopen_count ?? 0) > 0 ? 1 : 0,
        safeForTraining,
        nowIso
      );

    await tx
      .prepare(
        `INSERT INTO audit_events (
          event_id, grievance_id, actor_type, actor_role, actor_name,
          model_name, confidence, action, explanation, evidence_json, policy_rationale, created_at
        ) VALUES (?, ?, 'HUMAN', ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        `EVT-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
        grievanceId,
        session.role,
        session.actorName,
        String(rec.model_version),
        Number(rec.confidence_score),
        input.decision === "ACCEPT" ? "AI_RECOMMENDATION_IMPLEMENTED" : `AI_RECOMMENDATION_${nextStatus}`,
        input.decision === "ACCEPT"
          ? `Officer accepted and implemented AI recommendation: ${implementedActions.join("; ")}`
          : `Officer ${nextStatus.toLowerCase()} AI decision support recommendation.${input.reason ? ` Reason: ${input.reason}` : ""}`,
        JSON.stringify([String(rec.recommendation_id), ...implementedActions]),
        "Human officer retains final decision-making authority over AI recommendations.",
        nowIso
      );
  });

  invalidateAllOperationalCaches();

  const updated = await db
    .prepare("SELECT * FROM ai_recommendations WHERE recommendation_id = ?")
    .get<Record<string, unknown>>(String(rec.recommendation_id));
  const actualGrievanceState = await getActualGrievanceSnapshot(grievanceId);
  const histRows = await db
    .prepare("SELECT * FROM ai_recommendations WHERE grievance_id = ? ORDER BY created_at DESC LIMIT 6")
    .all<Record<string, unknown>>(grievanceId);

  return {
    ok: true as const,
    recommendation: mapRecommendationRow(updated!),
    actualGrievanceState,
    history: histRows.map(mapRecommendationRow),
    implementedActions,
  };
}

export async function recordWorkflowDecisionForLearning(params: {
  grievanceId: string;
  session: SessionContext;
  workflowAction: string;
  actualDepartmentId: string;
  actualPriority: string;
  outcomeStatus: string;
  reason?: string;
  resolutionDays?: number | null;
  citizenReopened?: boolean;
  officerAcceptedResolution?: boolean | null;
}) {
  try {
    const db = await getDb();
    const rec = await db
      .prepare("SELECT recommendation_id, recommended_department_id, recommended_priority FROM ai_recommendations WHERE grievance_id = ? ORDER BY created_at DESC LIMIT 1")
      .get<{ recommendation_id: string; recommended_department_id: string | null; recommended_priority: string | null }>(
        params.grievanceId
      );

    const grvMeta = await db
      .prepare("SELECT identity_hiding FROM grievances WHERE grievance_id = ?")
      .get<{ identity_hiding?: number }>(params.grievanceId);

    const validated =
      !grvMeta?.identity_hiding &&
      ["Resolved", "Closed"].includes(params.outcomeStatus) &&
      !params.citizenReopened
        ? 1
        : 0;

    await db
      .prepare(
        `INSERT INTO ai_decision_feedback (
          feedback_id, recommendation_id, grievance_id, actor_user_id, actor_role, actor_name,
          decision_type, workflow_action, recommended_department_id, actual_department_id,
          recommended_priority, actual_priority, reason, outcome_status, resolution_days,
          citizen_reopened, officer_accepted_resolution, validated_for_training, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, 'WORKFLOW_ACTION', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        `FBK-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
        rec?.recommendation_id ?? null,
        params.grievanceId,
        params.session.userId ?? null,
        params.session.role,
        params.session.actorName,
        params.workflowAction,
        rec?.recommended_department_id ?? null,
        params.actualDepartmentId,
        rec?.recommended_priority ?? null,
        params.actualPriority,
        params.reason ?? null,
        params.outcomeStatus,
        params.resolutionDays ?? null,
        params.citizenReopened ? 1 : 0,
        params.officerAcceptedResolution === undefined || params.officerAcceptedResolution === null
          ? null
          : params.officerAcceptedResolution
            ? 1
            : 0,
        validated,
        new Date().toISOString()
      );
  } catch {
    // Silent telemetry guard
  }
}

export async function getDecisionSupportMonitoringSummary() {
  const db = await getDb();
  const recCounts = await db
    .prepare(
      `SELECT
         COUNT(*) as total_recommendations,
         COUNT(DISTINCT grievance_id) as total_analyzed,
         SUM(CASE WHEN status = 'ACCEPTED' THEN 1 ELSE 0 END) as accepted_count,
         SUM(CASE WHEN status = 'MODIFIED' THEN 1 ELSE 0 END) as modified_count,
         SUM(CASE WHEN status = 'REJECTED' THEN 1 ELSE 0 END) as rejected_count,
         SUM(CASE WHEN status = 'PENDING' THEN 1 ELSE 0 END) as pending_count
       FROM ai_recommendations`
    )
    .get<Record<string, number | null>>();

  const outcomeRow = await db
    .prepare(
      `SELECT
         COUNT(*) as evaluated_outcomes,
         SUM(CASE WHEN g.status IN ('Resolved', 'Closed') AND g.reopen_count = 0 AND r.recommended_department_id = g.department_id THEN 1 ELSE 0 END) as accurate_outcomes
       FROM ai_recommendations r
       JOIN grievances g ON g.grievance_id = r.grievance_id
       WHERE r.status IN ('ACCEPTED', 'MODIFIED')
         AND g.status IN ('Resolved', 'Closed', 'Disputed', 'Reopened')`
    )
    .get<{ evaluated_outcomes: number | null; accurate_outcomes: number | null }>();

  const evaluatedOutcomes = Number(outcomeRow?.evaluated_outcomes ?? 0);
  const accurateOutcomes = Number(outcomeRow?.accurate_outcomes ?? 0);
  const outcomeAccuracy =
    evaluatedOutcomes > 0 ? Number(((accurateOutcomes / evaluatedOutcomes) * 100).toFixed(1)) : null;

  const frequentDepts = await db
    .prepare(
      `SELECT COALESCE(recommended_department_name, recommended_department_id, 'Unassigned') as department, COUNT(*) as count
       FROM ai_recommendations
       GROUP BY recommended_department_id, recommended_department_name
       ORDER BY count DESC
       LIMIT 6`
    )
    .all<{ department: string; count: number }>();

  const commonCategories = await db
    .prepare(
      `SELECT g.category, COUNT(*) as count
       FROM ai_recommendations r
       JOIN grievances g ON g.grievance_id = r.grievance_id
       GROUP BY g.category
       ORDER BY count DESC
       LIMIT 6`
    )
    .all<{ category: string; count: number }>();

  const resolutionPatterns = await db
    .prepare(
      `SELECT workflow_action, outcome_status, COUNT(*) as count,
              ROUND(AVG(resolution_days)::numeric, 1) as avg_days
       FROM ai_decision_feedback
       WHERE validated_for_training = 1 AND workflow_action IS NOT NULL
       GROUP BY workflow_action, outcome_status
       ORDER BY count DESC
       LIMIT 8`
    )
    .all<{ workflow_action: string; outcome_status: string; count: number; avg_days: number | null }>();

  const validatedTrainingCountRow = await db
    .prepare("SELECT COUNT(*) as c FROM ai_decision_feedback WHERE validated_for_training = 1")
    .get<{ c: number }>();
  const validatedTrainingCount = validatedTrainingCountRow?.c ?? 0;

  const modelVersions = await db
    .prepare("SELECT * FROM ai_model_versions ORDER BY created_at DESC LIMIT 10")
    .all<Record<string, unknown>>();

  return {
    totalAnalyzed: Number(recCounts?.total_analyzed ?? 0),
    totalRecommendations: Number(recCounts?.total_recommendations ?? 0),
    acceptedCount: Number(recCounts?.accepted_count ?? 0),
    modifiedCount: Number(recCounts?.modified_count ?? 0),
    rejectedCount: Number(recCounts?.rejected_count ?? 0),
    pendingCount: Number(recCounts?.pending_count ?? 0),
    evaluatedOutcomes,
    accurateOutcomes,
    outcomeAccuracy,
    validatedTrainingCount,
    frequentDepts,
    commonCategories,
    resolutionPatterns,
    modelVersions,
    activeModel: await getActiveModelVersion(),
  };
}

export async function approveControlledModelUpdate(session: SessionContext, notes?: string) {
  if (session.role !== "ADMIN") {
    return { ok: false as const, error: "Forbidden: Admin role required.", httpStatus: 403 as const };
  }
  const db = await getDb();
  const summary = await getDecisionSupportMonitoringSummary();
  const reviewedTotal = summary.acceptedCount + summary.modifiedCount + summary.rejectedCount;
  const acceptanceRate =
    reviewedTotal > 0 ? Number(((summary.acceptedCount / reviewedTotal) * 100).toFixed(1)) : null;

  const cntRow = await db.prepare("SELECT COUNT(*) as c FROM ai_model_versions").get<{ c: number }>();
  const count = cntRow?.c ?? 1;
  const nextVerNum = `1.${count}`;
  const versionId = `MDL-V${nextVerNum}`;
  const modelName = `v${nextVerNum}-validated-dss`;
  const nowIso = new Date().toISOString();

  await db.transaction(async (tx) => {
    await tx.prepare("UPDATE ai_model_versions SET status = 'ARCHIVED' WHERE status = 'ACTIVE'").run();
    await tx
      .prepare(
        `INSERT INTO ai_model_versions (
          version_id, model_name, status, training_sample_count, accuracy_score, acceptance_rate,
          notes, approved_by, approved_at, created_at
        ) VALUES (?, ?, 'ACTIVE', ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        versionId,
        modelName,
        summary.validatedTrainingCount,
        summary.outcomeAccuracy,
        acceptanceRate,
        notes?.trim() || `Controlled model update approved with ${summary.validatedTrainingCount} validated non-sensitive outcome records.`,
        session.actorName,
        nowIso,
        nowIso
      );
  });

  return { ok: true as const, versionId, modelName, summary: await getDecisionSupportMonitoringSummary() };
}
