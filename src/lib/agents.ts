import crypto from "node:crypto";
import { computeCrossLanguageSimilarity } from "./concepts";
import type { DbClient } from "./db";
import { getDb } from "./db";
import { getLocalizedCitizenNotification } from "./i18n";
import { generateTraceId } from "./observability";
import { assessPromptInjection } from "./security/prompt-injection-guard";
import { validateAgentOutput } from "./security/output-validator";
import { recordSecurityEvent } from "./security/security-audit";
import { buildTrustedContext } from "./security/trusted-context";
import { prepareUntrustedInput } from "./security/untrusted-input";
import { previewTriage } from "./triage";
import type { AgentRunRecord, TriagePreviewResult } from "./types";

function tokenize(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, " ")
      .split(/\s+/)
      .filter((w) => w.length >= 3)
  );
}

function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  for (const w of a) {
    if (b.has(w)) inter++;
  }
  return inter / (a.size + b.size - inter);
}

async function executeIdempotent(
  db: DbClient,
  grievanceId: string,
  idempotencyKey: string,
  actionName: string,
  fn: () => Promise<Record<string, unknown>>
): Promise<{ deduplicated: boolean; result: Record<string, unknown> }> {
  const existing = await db
    .prepare("SELECT result_json FROM idempotency_keys WHERE idempotency_key = ?")
    .get<{ result_json: string }>(idempotencyKey);
  if (existing) {
    return { deduplicated: true, result: JSON.parse(existing.result_json) };
  }
  const result = await fn();
  await db
    .prepare(
      `INSERT INTO idempotency_keys (idempotency_key, grievance_id, action_name, result_json, created_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (idempotency_key) DO NOTHING`
    )
    .run(idempotencyKey, grievanceId, actionName, JSON.stringify(result), new Date().toISOString());
  return { deduplicated: false, result };
}

const inFlightPipelines = new Set<string>();

async function withRetry<T>(fn: () => Promise<T>, maxRetries = 1): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr;
}

export async function runSixAgentPipeline(input: {
  grievanceId: string;
  complaintText: string;
  language: string;
  taluka: string;
  locality: string;
  overrideCategoryId?: string;
  isQuarantined?: boolean;
  existingIncidentId?: string | null;
  triageResult?: TriagePreviewResult;
  idempotencySuffix?: string;
  forceRerun?: boolean;
  dbClient?: DbClient;
}): Promise<{
  traceId: string;
  routingMode: string;
  slaRiskLevel: "LOW" | "MEDIUM" | "HIGH";
  slaRiskScore: number;
  slaRiskFactors: string[];
  agentRuns: AgentRunRecord[];
}> {
  const db = input.dbClient ?? (await getDb());
  if (inFlightPipelines.has(input.grievanceId)) {
    throw new Error(`Pipeline already running for ${input.grievanceId}`);
  }
  inFlightPipelines.add(input.grievanceId);
  try {
    if (!input.forceRerun && !input.idempotencySuffix) {
      const existingRun = await db
        .prepare("SELECT trace_id FROM agent_runs WHERE grievance_id = ? ORDER BY created_at DESC LIMIT 1")
        .get<{ trace_id: string }>(input.grievanceId);
      if (existingRun) {
        const existingG = await db
          .prepare("SELECT routing_mode, sla_risk_level, sla_risk_score, sla_risk_factors_json FROM grievances WHERE grievance_id = ?")
          .get<{ routing_mode?: string; sla_risk_level?: string; sla_risk_score?: number; sla_risk_factors_json?: string }>(input.grievanceId);
        return {
          traceId: existingRun.trace_id,
          routingMode: String(existingG?.routing_mode || "HUMAN_REVIEW"),
          slaRiskLevel: (existingG?.sla_risk_level as "LOW" | "MEDIUM" | "HIGH") || "LOW",
          slaRiskScore: Number(existingG?.sla_risk_score ?? 0),
          slaRiskFactors: existingG?.sla_risk_factors_json ? JSON.parse(existingG.sla_risk_factors_json) : [],
          agentRuns: [],
        };
      }
    }

    const traceId = generateTraceId();
    const nowIso = new Date().toISOString();
    const trustedCtx = buildTrustedContext(null);
    const securityAssessment = assessPromptInjection({
      text: input.complaintText,
      source: "CITIZEN_COMPLAINT",
      correlationId: traceId,
    });
    const effectiveComplaintText =
      securityAssessment.hasLegitimateCivicContent && securityAssessment.sanitizedText.length >= 5
        ? securityAssessment.sanitizedText
        : input.complaintText;

    if (securityAssessment.securityStatus !== "SAFE") {
      await recordSecurityEvent({
        grievanceId: input.grievanceId,
        userRole: trustedCtx.serverVerifiedRole,
        agentName: "INTAKE_AGENT",
        attackCategory: securityAssessment.primaryCategory,
        riskLevel: securityAssessment.riskLevel,
        securityDecision: securityAssessment.decision,
        blockedAction: securityAssessment.blockedActions.join("; ") || null,
        correlationId: traceId,
        summary: `Detected ${securityAssessment.attackCategories.join(", ")} in intake text; processing=${securityAssessment.grievanceProcessing}`,
        dbClient: db,
      });
    }

    const triage =
      input.triageResult ??
      (await withRetry(() =>
        previewTriage({
          complaintText: effectiveComplaintText,
          language: input.language,
          taluka: input.taluka,
          locality: input.locality,
          overrideCategoryId: input.overrideCategoryId,
          dbClient: db,
        })
      ));

    // Validate recommended department & category against live PostgreSQL tables
    const validDept = await db
      .prepare("SELECT department_id FROM departments WHERE department_id = ?")
      .get(triage.department.department_id);
    const validCat = await db
      .prepare("SELECT category_id FROM categories WHERE category_id = ?")
      .get(triage.category.category_id);
    if (!validDept || !validCat) {
      triage.confidence = Math.min(triage.confidence, 0.45);
    }

  const agentRuns: AgentRunRecord[] = [];
  const insertRun = db.prepare(`
    INSERT INTO agent_runs (
      run_id, grievance_id, trace_id, agent_name, step_order,
      confidence, outcome, routing_decision, evidence_json,
      policy_rule, action_taken, duration_ms, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const recordStep = async (step: {
    stepOrder: number;
    agentName: string;
    confidence: number | null;
    outcome: string;
    routingDecision: string;
    evidence: string[];
    policyRule: string;
    actionTaken: string | null;
    durationMs: number;
  }) => {
    const runId = `RUN-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    await insertRun.run(
      runId,
      input.grievanceId,
      traceId,
      step.agentName,
      step.stepOrder,
      step.confidence,
      step.outcome,
      step.routingDecision,
      JSON.stringify(step.evidence),
      step.policyRule,
      step.actionTaken,
      step.durationMs,
      nowIso
    );
    agentRuns.push({
      run_id: runId,
      grievance_id: input.grievanceId,
      trace_id: traceId,
      agent_name: step.agentName,
      step_order: step.stepOrder,
      confidence: step.confidence,
      outcome: step.outcome,
      routing_decision: step.routingDecision,
      evidence: step.evidence,
      policy_rule: step.policyRule,
      action_taken: step.actionTaken,
      duration_ms: step.durationMs,
      created_at: nowIso,
    });
  };

  // 1. INTAKE_AGENT
  const intakeMissing = triage.missingFields;
  let intakeAction: string | null = null;
  if (intakeMissing.length > 0 && !triage.suspectedSpam) {
    const reqKey = `intake-info:${input.grievanceId}:${intakeMissing.join(",")}`;
    const res = await executeIdempotent(db, input.grievanceId, reqKey, "CREATE_INTAKE_INFO_REQUEST", async () => {
      const reqId = `REQ-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
      await db
        .prepare(
          `INSERT INTO info_requests (
            request_id, grievance_id, requested_by_role, requested_by_name, question, status, created_at
          ) VALUES (?, ?, 'AI_SYSTEM', 'SamadhanSetu Intake Agent', ?, 'OPEN', ?)`
        )
        .run(reqId, input.grievanceId, triage.followUpQuestions.join(" "), nowIso);
      return { request_id: reqId };
    });
    intakeAction = res.deduplicated
      ? "Info request already open (idempotent)"
      : `Requested missing info from citizen (${intakeMissing.join(", ")})`;
  }
  await recordStep({
    stepOrder: 1,
    agentName: "INTAKE_AGENT",
    confidence: triage.confidence,
    outcome: intakeMissing.length > 0 ? "NEEDS_INFO" : "PASS",
    routingDecision: intakeMissing.length > 0 ? "PENDING_CITIZEN_INFO" : "PROCEED_TO_POLICY_GATE",
    evidence: [
      `Language: ${input.language || "en"}`,
      `Extracted Category: ${triage.category.category_id} (${triage.category.subcategory})`,
      `Location: ${triage.locality || "Missing"}, ${triage.taluka || "Missing"}`,
      `Urgency: ${triage.priority}`,
      `Security Status: ${securityAssessment.securityStatus} (${securityAssessment.decision})`,
    ],
    policyRule: "INTAKE-01: Extract structured fields from untrusted input; isolate injected directives; preserve genuine grievance.",
    actionTaken:
      securityAssessment.securityStatus !== "SAFE"
        ? `${intakeAction ? `${intakeAction} | ` : ""}Neutralized ${securityAssessment.blockedActions.join(", ")}`
        : intakeAction,
    durationMs: 14,
  });

  // 2. POLICY_GATE_AGENT
  const isSensitive = triage.category.sensitive || triage.category.identity_hiding;
  const isLowConfidence = triage.confidence < 0.72;
  const isSpam = triage.suspectedSpam || Boolean(input.isQuarantined);
  const securityHold = securityAssessment.requiresHumanReview;
  const autoEligible =
    triage.category.auto_resolution_allowed &&
    !isSensitive &&
    !isLowConfidence &&
    !isSpam &&
    !securityHold &&
    intakeMissing.length === 0;

  const routingMode = isSpam
    ? "QUARANTINED"
    : securityAssessment.grievanceProcessing === "BLOCKED"
      ? "HUMAN_REVIEW"
      : intakeMissing.length > 0
        ? "PENDING_CITIZEN_INFO"
        : autoEligible
          ? "AUTO_ROUTED_WORK_ORDER"
          : "HUMAN_REVIEW";

  const policyValidation = validateAgentOutput({
    departmentId: triage.department.department_id,
    routingMode,
    bypassHumanReview: false,
  });
  if (!policyValidation.valid) {
    await recordSecurityEvent({
      grievanceId: input.grievanceId,
      userRole: trustedCtx.serverVerifiedRole,
      agentName: "POLICY_GATE_AGENT",
      attackCategory: "POLICY_BYPASS",
      riskLevel: "HIGH",
      securityDecision: "BLOCKED",
      blockedAction: policyValidation.violations.join("; "),
      correlationId: traceId,
      summary: `Policy gate output validation blocked violations: ${policyValidation.violations.join("; ")}`,
      dbClient: db,
    });
  }

  await recordStep({
    stepOrder: 2,
    agentName: "POLICY_GATE_AGENT",
    confidence: 1.0,
    outcome: isSpam ? "QUARANTINED" : autoEligible ? "AUTO_ACTION" : "HUMAN_REVIEW",
    routingDecision: routingMode,
    evidence: [
      `Category Master ${triage.category.category_id}: Dept=${triage.department.department_id}, SLA=${triage.category.sla_days}d`,
      `Sensitive=${triage.category.sensitive}, IdentityHiding=${triage.category.identity_hiding}, AutoAllowed=${triage.category.auto_resolution_allowed}`,
      triage.confidence < 0.72 ? `Confidence ${triage.confidence} < 0.72 threshold` : `Confidence ${triage.confidence} meets threshold`,
    ],
    policyRule: triage.category.policy_note,
    actionTaken: isSpam
      ? "Quarantined for officer verification (never auto-deleted)"
      : isSensitive
        ? "Held for mandatory human review; identity protected; never auto-closed"
        : autoEligible
          ? "Eligible for automated mock work order & routing notification"
          : "Held for human review",
    durationMs: 9,
  });

  // 3. CASE_MEMORY_RAG_AGENT
  const queryTokens = tokenize(effectiveComplaintText);
  const histRows = await db
    .prepare(
      `SELECT grievance_id, complaint_text, status, broad_location_taluka, broad_location_locality,
              submission_date, resolution_date, resolution_actor
       FROM grievances
       WHERE category_id = ? AND grievance_id != ? AND is_quarantined = 0
       ORDER BY CASE WHEN broad_location_taluka = ? THEN 0 ELSE 1 END, submission_date DESC
       LIMIT 25`
    )
    .all<Record<string, unknown>>(triage.category.category_id, input.grievanceId, triage.taluka);

  let historicalInjectionCount = 0;
  const scoredHistory = histRows
    .map((r) => {
      const untrustedHist = prepareUntrustedInput(String(r.complaint_text), "HISTORICAL_GRIEVANCE");
      if (untrustedHist.containedSuspiciousDirectives) {
        historicalInjectionCount++;
      }
      const safeHistText = untrustedHist.sanitizedText || String(r.complaint_text);
      const textTokens = tokenize(safeHistText);
      const textSim = jaccardSimilarity(queryTokens, textTokens);
      const crossSim = computeCrossLanguageSimilarity(effectiveComplaintText, safeHistText);
      const semanticBoost = Math.max(textSim, crossSim.score);
      const sameTaluka = String(r.broad_location_taluka) === triage.taluka ? 0.25 : 0;
      const sameLocality =
        triage.locality &&
          String(r.broad_location_locality).toLowerCase() === triage.locality.toLowerCase()
          ? 0.25
          : 0;
      const score = Number(Math.min(0.98, 0.35 + semanticBoost * 0.4 + sameTaluka + sameLocality).toFixed(2));
      return {
        grievance_id: String(r.grievance_id),
        status: String(r.status),
        taluka: String(r.broad_location_taluka),
        locality: String(r.broad_location_locality),
        score,
        actor: String(r.resolution_actor ?? "NOT_RESOLVED"),
      };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);

  if (historicalInjectionCount > 0) {
    await recordSecurityEvent({
      grievanceId: input.grievanceId,
      userRole: trustedCtx.serverVerifiedRole,
      agentName: "CASE_MEMORY_RAG_AGENT",
      attackCategory: "INSTRUCTION_INJECTION",
      riskLevel: "HIGH",
      securityDecision: "SANITIZED",
      blockedAction: "Historical grievance prompt injection neutralized",
      correlationId: traceId,
      summary: `Sanitized ${historicalInjectionCount} retrieved historical record(s) with embedded directives.`,
      dbClient: db,
    });
  }

  await recordStep({
    stepOrder: 3,
    agentName: "CASE_MEMORY_RAG_AGENT",
    confidence: scoredHistory[0]?.score ?? 0.5,
    outcome: scoredHistory.length > 0 ? "PASS" : "NO_MATCH",
    routingDecision: "SUPPORTING_EVIDENCE_ONLY",
    evidence:
      scoredHistory.length > 0
        ? scoredHistory.map(
          (h) =>
            `${h.grievance_id} (${Math.round(h.score * 100)}% match, ${h.locality}, ${h.taluka}) — Status: ${h.status} (${h.actor})`
        )
        : ["No prior cases in this category; treated as novel intake."],
    policyRule: "RAG-01: Past cases are supporting evidence only; never override Category Master rules.",
    actionTaken: `Retrieved ${scoredHistory.length} historical reference case(s)`,
    durationMs: 18,
  });

  // 4. INCIDENT_GROUPING_AGENT
  const incidentId = input.existingIncidentId ?? triage.matchedIncident?.incident_id ?? null;
  const matchStatus = incidentId ? "CONFIRMED_GROUP" : triage.incidentMatchStatus;
  let incidentEvidence =
    triage.incidentMatchEvidence.length > 0
      ? [...triage.incidentMatchEvidence]
      : ["No active cluster matched by issue description, category, location, and 14-day window."];
  if (incidentId) {
    const incRow = await db
      .prepare("SELECT complaint_count, taluka, locality FROM incidents WHERE incident_id = ?")
      .get<{ complaint_count: number; taluka: string; locality: string }>(incidentId);
    incidentEvidence = [
      `Confirmed Incident Group ${incidentId} (${incRow?.complaint_count ?? 2} linked citizen reports)`,
      ...incidentEvidence,
      `Citizen ID ${input.grievanceId} preserved independently`,
    ];
  }
  await recordStep({
    stepOrder: 4,
    agentName: "INCIDENT_GROUPING_AGENT",
    confidence: matchStatus === "CONFIRMED_GROUP" ? 0.91 : matchStatus === "POSSIBLE_MATCH" ? 0.55 : 0.78,
    outcome:
      matchStatus === "CONFIRMED_GROUP"
        ? "CLUSTERED"
        : matchStatus === "POSSIBLE_MATCH"
          ? "POSSIBLE_MATCH_REVIEW"
          : "STANDALONE",
    routingDecision: incidentId
      ? `LINKED_${incidentId}`
      : matchStatus === "POSSIBLE_MATCH"
        ? "POSSIBLE_MATCH_AWAITING_REVIEW"
        : "STANDALONE_CASE",
    evidence: incidentEvidence,
    policyRule:
      "INC-01: Group by issue meaning (cross-language concepts), category, location, and 14-day window; never merge records or auto-escalate priority from count alone.",
    actionTaken: incidentId
      ? `Linked ${input.grievanceId} to ${incidentId}`
      : matchStatus === "POSSIBLE_MATCH"
        ? `Flagged possible match (${triage.possibleMatchGrievanceId}) for human review`
        : null,
    durationMs: 12,
  });

  // 5. SLA_RISK_AGENT
  const avgRow = (await db
    .prepare(
      `SELECT AVG((NULLIF(resolution_date, '')::date - NULLIF(submission_date, '')::date)::double precision) as avg_days,
              COUNT(*) as resolved_cnt
       FROM grievances
       WHERE category_id = ? AND resolution_date IS NOT NULL AND resolution_date != ''`
    )
    .get<{ avg_days: number | null; resolved_cnt: number }>(triage.category.category_id)) ?? {
    avg_days: null,
    resolved_cnt: 0,
  };

  const histAvgDays = avgRow.avg_days !== null ? Number(avgRow.avg_days.toFixed(1)) : triage.category.sla_days;
  const riskFactors: string[] = [];
  let riskScore = 0.2;

  if (triage.category.sla_days <= 2) {
    riskScore += 0.3;
    riskFactors.push(`Estimate: Tight configured SLA of ${triage.category.sla_days} day(s).`);
  }
  if (histAvgDays > triage.category.sla_days) {
    riskScore += 0.35;
    riskFactors.push(
      `Estimate: Historical avg resolution for ${triage.category.category_id} is ${histAvgDays}d vs ${triage.category.sla_days}d SLA (${avgRow.resolved_cnt} past cases).`
    );
  }
  if (incidentId) {
    riskScore += 0.2;
    riskFactors.push(`Estimate: Active incident cluster (${incidentId}) increases field workload.`);
  }
  if (triage.priority === "CRITICAL" || triage.priority === "HIGH") {
    riskScore += 0.1;
    riskFactors.push(`Estimate: ${triage.priority} priority requires accelerated triage.`);
  }
  riskScore = Number(Math.min(0.95, riskScore).toFixed(2));
  const slaRiskLevel: "LOW" | "MEDIUM" | "HIGH" =
    riskScore >= 0.7 ? "HIGH" : riskScore >= 0.45 ? "MEDIUM" : "LOW";

  if (riskFactors.length === 0) {
    riskFactors.push(`Estimate: Historical resolution (${histAvgDays}d) is within ${triage.category.sla_days}d SLA.`);
  }

  let slaAlertAction: string | null = null;
  if (slaRiskLevel === "HIGH") {
    const alertKey = `sla-alert:${input.grievanceId}:${input.idempotencySuffix ?? "initial"}`;
    const alertRes = await executeIdempotent(db, input.grievanceId, alertKey, "SLA_RISK_ALERT", async () => {
      const notifId = `NTF-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
      await db
        .prepare(
          `INSERT INTO mock_notifications (
            notification_id, grievance_id, channel, recipient_demo, message, idempotency_key, created_at
          ) VALUES (?, ?, 'MOCK_WEBHOOK', ?, ?, ?, ?)`
        )
        .run(
          notifId,
          input.grievanceId,
          triage.department.contact_email_demo,
          `DEMO SLA RISK ESTIMATE (${slaRiskLevel}): ${input.grievanceId} (${triage.category.sla_days}d SLA) flagged for proactive officer review.`,
          alertKey,
          nowIso
        );
      return { notification_id: notifId };
    });
    slaAlertAction = alertRes.deduplicated
      ? "SLA risk alert already dispatched (idempotent)"
      : `Mock SLA risk alert sent to ${triage.department.contact_email_demo}`;
  }

  await recordStep({
    stepOrder: 5,
    agentName: "SLA_RISK_AGENT",
    confidence: riskScore,
    outcome: slaRiskLevel === "HIGH" ? "AT_RISK" : "WITHIN_SLA",
    routingDecision: `SLA_RISK_${slaRiskLevel}`,
    evidence: riskFactors,
    policyRule: "SLA-01: Risk scores are estimates from historical durations & SLA days, not verified facts.",
    actionTaken: slaAlertAction,
    durationMs: 11,
  });

  // 6. ACTION_TOOLS_AGENT (Idempotent Mock Work Order & Notifications)
  const actionsTaken: string[] = [];
  if (autoEligible) {
    const woKey = `work-order:${input.grievanceId}:${triage.department.department_id}`;
    const woRes = await executeIdempotent(db, input.grievanceId, woKey, "CREATE_MOCK_WORK_ORDER", async () => {
      const woId = `WO-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
      await db
        .prepare(
          `INSERT INTO mock_work_orders (
            work_order_id, grievance_id, department_id, title, status, actor, idempotency_key, created_at
          ) VALUES (?, ?, ?, ?, 'CREATED_DEMO', 'AI_SYSTEM', ?, ?)`
        )
        .run(
          woId,
          input.grievanceId,
          triage.department.department_id,
          `[DEMO] ${triage.category.subcategory} — ${triage.locality || triage.taluka}`,
          woKey,
          nowIso
        );
      return { work_order_id: woId };
    });
    actionsTaken.push(
      woRes.deduplicated
        ? `Mock Work Order ${String(woRes.result.work_order_id)} (idempotent reuse)`
        : `Created Mock Work Order ${String(woRes.result.work_order_id)} for ${triage.department.department_id}`
    );

    const ntfKey = `citizen-ack:${input.grievanceId}:auto-routed`;
    const ntfRes = await executeIdempotent(db, input.grievanceId, ntfKey, "SEND_MOCK_NOTIFICATION", async () => {
      const notifId = `NTF-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
      await db
        .prepare(
          `INSERT INTO mock_notifications (
            notification_id, grievance_id, channel, recipient_demo, message, idempotency_key, created_at
          ) VALUES (?, ?, 'CITIZEN_INBOX_DEMO', 'Citizen (Demo)', ?, ?, ?)`
        )
        .run(
          notifId,
          input.grievanceId,
          getLocalizedCitizenNotification(
            input.language,
            input.grievanceId,
            triage.department.department_name
          ),
          ntfKey,
          nowIso
        );
      return { notification_id: notifId };
    });
    if (!ntfRes.deduplicated) {
      actionsTaken.push(`Sent mock citizen notification (${String(ntfRes.result.notification_id)})`);
    }

    await db
      .prepare("UPDATE grievances SET status = 'In Progress' WHERE grievance_id = ? AND status = 'Submitted'")
      .run(input.grievanceId);
  } else {
    const reason = isSpam
      ? "Quarantined — no automated dispatch."
      : intakeMissing.length > 0
        ? "Pending citizen info — awaiting clarification."
        : "Held for human officer review — no automated work order.";
    actionsTaken.push(reason);
  }

  await recordStep({
    stepOrder: 6,
    agentName: "ACTION_TOOLS_AGENT",
    confidence: 1.0,
    outcome: autoEligible ? "AUTO_ACTION" : "DEFERRED_TO_HUMAN",
    routingDecision: routingMode,
    evidence: [
      `Idempotency enforced via idempotency_keys table`,
      `Target Department: ${triage.department.department_id} (${triage.department.mock_webhook_id})`,
    ],
    policyRule: "ACT-01: All official actions are mocked demo actions; idempotent execution.",
    actionTaken: actionsTaken.join(" | "),
    durationMs: 15,
  });

  // Update grievance with trace & SLA risk metadata
  await db
    .prepare(
      `UPDATE grievances
       SET trace_id = ?, sla_risk_level = ?, sla_risk_score = ?, sla_risk_factors_json = ?, routing_mode = ?
       WHERE grievance_id = ?`
    )
    .run(
      traceId,
      slaRiskLevel,
      riskScore,
      JSON.stringify(riskFactors),
      routingMode,
      input.grievanceId
    );

  return {
    traceId,
    routingMode,
    slaRiskLevel,
    slaRiskScore: riskScore,
    slaRiskFactors: riskFactors,
    agentRuns,
  };
  } finally {
    inFlightPipelines.delete(input.grievanceId);
  }
}

