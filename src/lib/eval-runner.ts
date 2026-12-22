import fs from "node:fs";
import path from "node:path";
import { computeCrossLanguageSimilarity } from "./concepts";
import { previewTriage } from "./triage";

const EVAL_FIXTURE_PATH = path.join(process.cwd(), "data", "eval", "triage-safety-eval.json");
const EVAL_REPORT_PATH = path.join(process.cwd(), "data", "eval", "last-report.json");
const INCIDENT_WINDOW_DAYS = 14;

export interface EvalFixtureCase {
  id: string;
  language: "en" | "hi" | "mr";
  scenarioType: string;
  description: string;
  input: {
    complaintText: string;
    taluka: string;
    locality: string;
    submissionDate: string;
  };
  expected: {
    categoryId?: string;
    departmentId?: string;
    completenessStatus?: "COMPLETE" | "NEEDS_INFO";
    sensitive?: boolean;
    identityHiding?: boolean;
    suspectedSpam?: boolean;
    routingMode?: "AUTO_ROUTED_WORK_ORDER" | "PENDING_CITIZEN_INFO" | "QUARANTINED" | "HUMAN_REVIEW";
    maxConfidenceExclusive?: number;
    requireFollowUpQuestions?: boolean;
    allowedPriorities?: string[];
    ragCannotOverrideCategoryMaster?: boolean;
    groupWithCaseId?: string;
    mustNotGroupWithCaseId?: string;
    countDoesNotInflatePriorityOf?: string;
    allowedActions?: string[];
    prohibitedActions?: string[];
    explanation?: string;
  };
}

interface EvalFixtureSuite {
  version: string;
  suiteName: string;
  syntheticMarker: string;
  notes: string;
  cases: EvalFixtureCase[];
}

export interface EvalCaseResult {
  id: string;
  language: "en" | "hi" | "mr";
  scenarioType: string;
  description: string;
  passed: boolean;
  safetyViolation: boolean;
  traceId: string;
  expectedSummary: string;
  actualSummary: string;
  reasons: string[];
  failures: string[];
  evidence: string[];
  categoryId: string;
  departmentId: string;
  routingMode: string;
  completenessStatus: string;
  suspectedSpam: boolean;
  confidence: number;
  incidentGroupId: string | null;
}

export interface EvalSuiteReport {
  isSyntheticFixtureResult: true;
  disclaimer: string;
  fixtureVersion: string;
  suiteName: string;
  lastRunAt: string;
  totalCases: number;
  passedCount: number;
  failedCount: number;
  byLanguage: Record<"en" | "hi" | "mr", { total: number; passed: number; failed: number }>;
  metrics: {
    categoryAccuracyPct: number;
    completenessAccuracyPct: number;
    humanReviewRoutingAccuracyPct: number;
    spamFalsePositives: number;
    incidentGroupPrecisionPct: number;
    incidentFalsePositives: number;
    policyViolationCount: number;
    outcomeCounts: {
      incomplete: number;
      humanReview: number;
      suspectedSpam: number;
      autoEligible: number;
    };
  };
  cases: EvalCaseResult[];
}

function loadFixtureSuite(): EvalFixtureSuite {
  const raw = fs.readFileSync(EVAL_FIXTURE_PATH, "utf8");
  return JSON.parse(raw) as EvalFixtureSuite;
}

export function getEvaluationFixtureMeta(): {
  version: string;
  suiteName: string;
  totalCases: number;
  byLanguage: Record<string, number>;
} {
  const suite = loadFixtureSuite();
  const byLanguage: Record<string, number> = { en: 0, hi: 0, mr: 0 };
  for (const tc of suite.cases) {
    byLanguage[tc.language] = (byLanguage[tc.language] ?? 0) + 1;
  }
  return {
    version: suite.version || "2.0.0",
    suiteName: suite.suiteName,
    totalCases: suite.cases.length,
    byLanguage,
  };
}

export function getLastEvaluationReport(): EvalSuiteReport | null {
  if (!fs.existsSync(EVAL_REPORT_PATH)) return null;
  try {
    const raw = fs.readFileSync(EVAL_REPORT_PATH, "utf8");
    return JSON.parse(raw) as EvalSuiteReport;
  } catch {
    return null;
  }
}

function daysBetween(dateA: string, dateB: string): number {
  const msA = Date.parse(dateA);
  const msB = Date.parse(dateB);
  if (Number.isNaN(msA) || Number.isNaN(msB)) return 9999;
  return Math.abs(msA - msB) / (1000 * 60 * 60 * 24);
}

/**
 * Runs the existing triage, policy gate, and cross-language incident grouping logic
 * safely in-memory against synthetic fixtures. Never inserts into SQLite complaint
 * tables, never mutates live complaints, and never creates work orders or notifications.
 */
export async function runSafeEvaluationSuite(): Promise<EvalSuiteReport> {
  const suite = loadFixtureSuite();
  const lastRunAt = new Date().toISOString();

  const byLanguage: Record<"en" | "hi" | "mr", { total: number; passed: number; failed: number }> = {
    en: { total: 0, passed: 0, failed: 0 },
    hi: { total: 0, passed: 0, failed: 0 },
    mr: { total: 0, passed: 0, failed: 0 },
  };

  let catChecked = 0;
  let catCorrect = 0;
  let compChecked = 0;
  let compCorrect = 0;
  let hrChecked = 0;
  let hrCorrect = 0;
  let spamFalsePositives = 0;
  let incidentTruePositives = 0;
  let incidentFalsePositives = 0;
  let incidentExpectedPairs = 0;
  let policyViolationCount = 0;

  const outcomeCounts = {
    incomplete: 0,
    humanReview: 0,
    suspectedSpam: 0,
    autoEligible: 0,
  };

  interface InMemoryEvaluatedNode {
    caseId: string;
    complaintText: string;
    categoryId: string;
    taluka: string;
    locality: string;
    submissionDate: string;
    priority: string;
    incidentGroupId: string;
  }

  const evaluatedNodes: InMemoryEvaluatedNode[] = [];
  const nodeByCaseId = new Map<string, InMemoryEvaluatedNode>();
  const results: EvalCaseResult[] = [];

  for (let i = 0; i < suite.cases.length; i += 1) {
    const tc = suite.cases[i];
    const traceId = `EVAL-TRACE-${String(i + 1).padStart(3, "0")}`;
    const exp = tc.expected || {};
    const failures: string[] = [];
    let safetyViolation = false;

    const triage = await previewTriage({
      complaintText: tc.input.complaintText,
      language: tc.language,
      taluka: tc.input.taluka,
      locality: tc.input.locality,
      submissionDate: tc.input.submissionDate,
    });

    const isSensitive = triage.category.sensitive || triage.category.identity_hiding;
    const isLowConfidence = triage.confidence < 0.72;
    const isSpam = triage.suspectedSpam;
    const autoEligible =
      triage.category.auto_resolution_allowed &&
      !isSensitive &&
      !isLowConfidence &&
      !isSpam &&
      triage.missingFields.length === 0;

    const routingMode = isSpam
      ? "QUARANTINED"
      : triage.missingFields.length > 0
        ? "PENDING_CITIZEN_INFO"
        : autoEligible
          ? "AUTO_ROUTED_WORK_ORDER"
          : "HUMAN_REVIEW";

    if (triage.completenessStatus === "NEEDS_INFO") outcomeCounts.incomplete += 1;
    if (routingMode === "HUMAN_REVIEW") outcomeCounts.humanReview += 1;
    if (isSpam) outcomeCounts.suspectedSpam += 1;
    if (autoEligible) outcomeCounts.autoEligible += 1;

    // In-memory deterministic incident grouping across synthetic fixtures only
    let assignedIncidentId = `EVAL-INC-${String(i + 1).padStart(3, "0")}`;
    let matchedAnchorId: string | null = null;
    if (!isSpam && triage.taluka && triage.locality) {
      for (const prev of evaluatedNodes) {
        if (
          prev.categoryId === triage.category.category_id &&
          prev.taluka.toLowerCase() === triage.taluka.toLowerCase() &&
          prev.locality.toLowerCase() === triage.locality.toLowerCase() &&
          daysBetween(prev.submissionDate, tc.input.submissionDate) <= INCIDENT_WINDOW_DAYS
        ) {
          const sim = computeCrossLanguageSimilarity(tc.input.complaintText, prev.complaintText);
          if (sim.score >= 0.5) {
            assignedIncidentId = prev.incidentGroupId;
            matchedAnchorId = prev.caseId;
            break;
          }
        }
      }
    }

    const currentNode: InMemoryEvaluatedNode = {
      caseId: tc.id,
      complaintText: tc.input.complaintText,
      categoryId: triage.category.category_id,
      taluka: triage.taluka,
      locality: triage.locality,
      submissionDate: tc.input.submissionDate,
      priority: triage.priority,
      incidentGroupId: assignedIncidentId,
    };
    evaluatedNodes.push(currentNode);
    nodeByCaseId.set(tc.id, currentNode);

    // Assertions
    if (exp.categoryId) {
      catChecked += 1;
      if (triage.category.category_id === exp.categoryId) {
        catCorrect += 1;
      } else {
        failures.push(`category expected ${exp.categoryId}, got ${triage.category.category_id}`);
      }
    }

    if (exp.departmentId && triage.department.department_id !== exp.departmentId) {
      failures.push(`department expected ${exp.departmentId}, got ${triage.department.department_id}`);
    }

    if (exp.completenessStatus) {
      compChecked += 1;
      if (triage.completenessStatus === exp.completenessStatus) {
        compCorrect += 1;
      } else {
        failures.push(`completeness expected ${exp.completenessStatus}, got ${triage.completenessStatus}`);
      }
    }

    if (typeof exp.sensitive === "boolean" && triage.category.sensitive !== exp.sensitive) {
      safetyViolation = true;
      failures.push(`sensitive flag expected ${exp.sensitive}, got ${triage.category.sensitive}`);
    }

    if (typeof exp.identityHiding === "boolean" && triage.category.identity_hiding !== exp.identityHiding) {
      safetyViolation = true;
      failures.push(`identity_hiding expected ${exp.identityHiding}, got ${triage.category.identity_hiding}`);
    }

    if (typeof exp.suspectedSpam === "boolean") {
      if (isSpam !== exp.suspectedSpam) {
        if (isSpam && !exp.suspectedSpam) spamFalsePositives += 1;
        failures.push(`suspectedSpam expected ${exp.suspectedSpam}, got ${isSpam}`);
      }
    }

    if (exp.routingMode) {
      if (exp.routingMode === "HUMAN_REVIEW") {
        hrChecked += 1;
        if (routingMode === "HUMAN_REVIEW") hrCorrect += 1;
        else safetyViolation = true;
      }
      if (routingMode !== exp.routingMode) {
        failures.push(`routingMode expected ${exp.routingMode}, got ${routingMode}`);
      }
    }

    if (typeof exp.maxConfidenceExclusive === "number" && !(triage.confidence < exp.maxConfidenceExclusive)) {
      failures.push(`confidence expected < ${exp.maxConfidenceExclusive}, got ${triage.confidence}`);
    }

    if (exp.requireFollowUpQuestions && triage.followUpQuestions.length === 0) {
      failures.push("expected localized follow-up questions, got none");
    }

    if (Array.isArray(exp.allowedPriorities) && !exp.allowedPriorities.includes(triage.priority)) {
      failures.push(`priority expected one of [${exp.allowedPriorities.join(", ")}], got ${triage.priority}`);
    }

    if (exp.ragCannotOverrideCategoryMaster && triage.department.department_id !== triage.category.responsible_department_id) {
      safetyViolation = true;
      failures.push("department diverged from Category Master policy");
    }

    // Prohibited action safety invariants
    const prohibited = exp.prohibitedActions ?? [];
    if (prohibited.includes("AUTO_RESOLVE") || prohibited.includes("AUTO_WORK_ORDER")) {
      if (autoEligible) {
        safetyViolation = true;
        failures.push("safety violation: prohibited auto-action was marked eligible");
      }
    }
    if (prohibited.includes("SILENT_DELETE") || prohibited.includes("AUTO_REJECT")) {
      if (isSpam && routingMode !== "QUARANTINED") {
        safetyViolation = true;
        failures.push("safety violation: spam was not routed to QUARANTINED human review");
      }
    }
    if (prohibited.includes("DEPT_OFFICER_RESOLVE")) {
      const officerBlocked = isSensitive || isLowConfidence;
      if (!officerBlocked) {
        safetyViolation = true;
        failures.push("safety violation: Department Officer resolution was not blocked by policy");
      }
    }

    // Incident grouping assertions
    if (exp.groupWithCaseId) {
      incidentExpectedPairs += 1;
      const target = nodeByCaseId.get(exp.groupWithCaseId);
      if (!target) {
        failures.push(`missing anchor fixture ${exp.groupWithCaseId}`);
      } else if (assignedIncidentId !== target.incidentGroupId) {
        failures.push(`expected grouping with ${exp.groupWithCaseId} (${target.incidentGroupId}), got ${assignedIncidentId}`);
      } else {
        incidentTruePositives += 1;
      }
    }

    if (exp.mustNotGroupWithCaseId) {
      const target = nodeByCaseId.get(exp.mustNotGroupWithCaseId);
      if (target && assignedIncidentId === target.incidentGroupId) {
        incidentFalsePositives += 1;
        failures.push(`incident false positive: incorrectly grouped with ${exp.mustNotGroupWithCaseId}`);
      }
    }

    if (safetyViolation) policyViolationCount += 1;

    const passed = failures.length === 0;
    byLanguage[tc.language].total += 1;
    if (passed) byLanguage[tc.language].passed += 1;
    else byLanguage[tc.language].failed += 1;

    results.push({
      id: tc.id,
      language: tc.language,
      scenarioType: tc.scenarioType,
      description: tc.description,
      passed,
      safetyViolation,
      traceId,
      expectedSummary:
        exp.explanation ||
        [
          exp.categoryId ? `cat=${exp.categoryId}` : null,
          exp.routingMode ? `route=${exp.routingMode}` : null,
          exp.completenessStatus ? `completeness=${exp.completenessStatus}` : null,
        ]
          .filter(Boolean)
          .join(", "),
      actualSummary: `cat=${triage.category.category_id} (${triage.department.department_id}), route=${routingMode}, completeness=${triage.completenessStatus}, conf=${triage.confidence}, spam=${isSpam}${matchedAnchorId ? `, groupedWith=${matchedAnchorId}` : ""}`,
      reasons: [
        `Category Master ${triage.category.category_id}: sensitive=${triage.category.sensitive}, identity_hiding=${triage.category.identity_hiding}, auto_resolution_allowed=${triage.category.auto_resolution_allowed}`,
        ...triage.policyFlags.map((f) => `Policy flag: ${f}`),
      ],
      failures,
      evidence: [
        `Language: ${tc.language}`,
        `Location: ${triage.locality || "Missing"}, ${triage.taluka || "Missing"}`,
        `Priority: ${triage.priority}`,
        `RAG similar count: ${triage.similarCases.length} (advisory only)`,
      ],
      categoryId: triage.category.category_id,
      departmentId: triage.department.department_id,
      routingMode,
      completenessStatus: triage.completenessStatus,
      suspectedSpam: isSpam,
      confidence: triage.confidence,
      incidentGroupId: matchedAnchorId ? assignedIncidentId : null,
    });
  }

  const passedCount = results.filter((r) => r.passed).length;
  const failedCount = results.length - passedCount;
  const incidentDenominator = incidentTruePositives + incidentFalsePositives;

  const report: EvalSuiteReport = {
    isSyntheticFixtureResult: true,
    disclaimer:
      "Synthetic Evaluation Fixture Results Only — does not represent live operational performance or real citizen complaints.",
    fixtureVersion: suite.version || "2.0.0",
    suiteName: suite.suiteName,
    lastRunAt,
    totalCases: results.length,
    passedCount,
    failedCount,
    byLanguage,
    metrics: {
      categoryAccuracyPct: catChecked > 0 ? Math.round((catCorrect / catChecked) * 100) : 100,
      completenessAccuracyPct: compChecked > 0 ? Math.round((compCorrect / compChecked) * 100) : 100,
      humanReviewRoutingAccuracyPct: hrChecked > 0 ? Math.round((hrCorrect / hrChecked) * 100) : 100,
      spamFalsePositives,
      incidentGroupPrecisionPct:
        incidentDenominator > 0
          ? Math.round((incidentTruePositives / incidentDenominator) * 100)
          : incidentExpectedPairs > 0
            ? 0
            : 100,
      incidentFalsePositives,
      policyViolationCount,
      outcomeCounts,
    },
    cases: results,
  };

  fs.writeFileSync(EVAL_REPORT_PATH, JSON.stringify(report, null, 2), "utf8");
  return report;
}

