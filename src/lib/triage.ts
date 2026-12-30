import { computeCrossLanguageSimilarity } from "./concepts";
import type { DbClient } from "./db";
import { getDb } from "./db";
import { getLocalizedFollowUp } from "./i18n";
import { computeComplaintSimilarity } from "./incident-similarity";
import { resolveEffectivePolicyRule } from "./policy-engine/policy-evaluation";
import { getActivePolicySnapshot } from "./policy-engine/policy-version-service";
import { getCachedAsync } from "./server-cache";
import type {
  CategoryRecord,
  DepartmentRecord,
  IncidentRecord,
  PriorityLevel,
  TriagePreviewResult,
} from "./types";

export const SAMPLE_TALUKAS = [
  "Ardhapur",
  "Bhokar",
  "Biloli",
  "Degloor",
  "Dharmabad",
  "Hadgaon",
  "Himayatnagar",
  "Kandhar",
  "Kinwat",
  "Loha",
  "Mahur",
  "Mudkhed",
  "Mukhed",
  "Naigaon",
  "Nanded",
  "Umri",
];

const TALUKA_ALIASES: Record<string, string[]> = {
  Nanded: ["nanded", "नांदेड", "नांदेड़", "vazirabad", "wazirabad", "cidco", "taroda", "shivaji nagar", "itwara"],
  Ardhapur: ["ardhapur", "अर्धापूर", "अर्धापुर", "lahan", "malegaon"],
  Mudkhed: ["mudkhed", "मुदखेड", "मुदखेड़", "mughat", "barad"],
  Bhokar: ["bhokar", "भोकर", "thara", "kinhi"],
  Biloli: ["biloli", "बिलोली", "kuntur", "gunj"],
  Degloor: ["degloor", "देगलूर", "hanegaon", "shirur"],
  Kandhar: ["kandhar", "कंधार", "bahadarpura", "pangri"],
  Loha: ["loha", "लोहा", "sonkhed", "malgund"],
  Naigaon: ["naigaon", "नायगाव", "नायगांव", "narsi", "rui"],
  Hadgaon: ["hadgaon", "हदगाव", "हदगांव", "tamsa", "pimparkhed"],
  Kinwat: ["kinwat", "किनवट", "islapur", "dhanora"],
  Mahur: ["mahur", "माहूर", "wai", "anjankhed"],
  Dharmabad: ["dharmabad", "धर्माबाद", "karkheli", "babulgaon"],
  Umri: ["umri", "उमरी", "takli", "sindhi"],
  Himayatnagar: ["himayatnagar", "हिमायतनगर", "pathrad", "pota"],
  Mukhed: ["mukhed", "मुखेड", "jamb", "ravi"],
};

const CATEGORY_KEYWORDS: Record<string, string[]> = {
  C001: ["pothole", "potholes", "damaged road", "road repair", "road surface", "खड्डा", "रस्ता", "सड़क", "गड्ढा"],
  C002: ["footpath", "sidewalk", "tiles", "pedestrian", "फुटपाथ", "पायवाट"],
  C003: ["pipeline", "pipe", "leaking", "leakage", "burst pipe", "पाईप", "पाइप", "गळती", "रिसाव"],
  C004: ["irregular water", "low water pressure", "water supply", "tap water", "पाणीपुरवठा", "पानी", "कम दबाव"],
  C005: ["water quality", "smell in water", "dirty water", "unusual colour", "contaminated water", "दुर्गंध", "गंदा पानी", "दूषित पाणी"],
  C006: ["waste collection", "garbage collection", "missed waste", "कचरा गाडी", "कचरा गाड़ी", "कचरा"],
  C007: ["open dumping", "litter", "garbage dumped", "कचरा ढीग", "कूड़ा"],
  C008: ["drain", "drainage", "blocked drain", "stagnating", "overflowing", "नाली", "गटार", "जलजमाव"],
  C009: ["streetlight", "street light", "lamp post", "पथदिवे", "स्ट्रीट लाइट", "बत्ती"],
  C010: ["exposed wire", "electrical hazard", "hanging cable", "live wire", "electric shock", "वीज तार", "बिजली का तार", "करंट"],
  C011: ["health centre", "clinic", "hospital", "phc", "आरोग्य केंद्र", "अस्पताल", "दवाखाना"],
  C012: ["public toilet", "unsafe sanitation", "washroom", "शौचालय", "स्वच्छता"],
  C013: ["certificate", "residence certificate", "delayed certificate", "प्रमाणपत्र", "दाखला"],
  C014: ["land record", "7/12", "plot record", "सातबारा", "जमीन", "भूमि अभिलेख"],
  C015: ["gram panchayat", "village civic", "ग्रामपंचायत", "ग्राम पंचायत"],
  C016: ["park", "garden", "public space", "उद्यान", "बगीचा", "पार्क"],
  C017: ["women safety", "harassment", "women-safety", "महिला सुरक्षा", "छेडछाड", "उत्पीड़न"],
  C018: ["child safety", "child protection", "child-safety", "बाल सुरक्षा", "बाल संरक्षण", "बच्चों की सुरक्षा"],
  C019: ["welfare scheme", "pension", "benefit application", "योजना", "लाभ", "अनुदान"],
  C020: ["school", "classroom", "school washroom", "शाळा", "स्कूल", "विद्यालय"],
  C021: ["bus stop", "bus shelter", "public transport", "बस स्थानक", "बस स्टॉप"],
  C022: ["agriculture extension", "farmers", "advisory", "कृषी", "शेती", "किसान", "कृषि"],
  C023: ["canal", "irrigation", "कालवा", "सिंचन", "सिंचाई", "नहर"],
  C024: ["veterinary", "livestock", "animal", "पशुवैद्यकीय", "पशु चिकित्सक", "जानवर"],
  C025: ["ration", "ration shop", "pds", "रेशन", "राशन"],
  C026: ["public safety", "threat", "assault", "violence", "immediate safety", "धमकी", "सुरक्षा धोका", "खतरा"],
  C027: ["flood", "flooding", "storm", "waterlogging", "cyclone", "पूर", "बाढ़", "वादळ", "तूफान"],
  C028: ["wrong department", "misrouted", "चुकीचा विभाग", "गलत विभाग"],
  C029: ["repeated", "unresolved", "recurred", "पुन्हा", "वारंवार", "बार-बार"],
  C030: ["confidential medical", "medical-service access", "privacy medical", "गोपनीय वैद्यकीय", "गोपनीय चिकित्सा"],
};

function rowToCategory(r: Record<string, unknown>): CategoryRecord {
  return {
    category_id: String(r.category_id),
    category: String(r.category),
    subcategory: String(r.subcategory),
    responsible_department_id: String(r.responsible_department_id),
    responsible_department: String(r.responsible_department),
    default_assignee: String(r.default_assignee),
    sla_days: Number(r.sla_days),
    sensitive: Boolean(r.sensitive),
    identity_hiding: Boolean(r.identity_hiding),
    default_priority: String(r.default_priority) as PriorityLevel,
    auto_resolution_allowed: Boolean(r.auto_resolution_allowed),
    policy_note: String(r.policy_note),
  };
}

function rowToDepartment(r: Record<string, unknown>): DepartmentRecord {
  return {
    department_id: String(r.department_id),
    department_name: String(r.department_name),
    service_scope: String(r.service_scope),
    jurisdiction_type: String(r.jurisdiction_type),
    jurisdiction_mapping: String(r.jurisdiction_mapping),
    contact_email_demo: String(r.contact_email_demo),
    contact_channel: String(r.contact_channel),
    mock_webhook_id: String(r.mock_webhook_id),
    is_real_contact: Boolean(r.is_real_contact),
    notes: String(r.notes),
  };
}

export function inferCategoryFromText(text: string): {
  categoryId: string;
  confidence: number;
} {
  const lower = text.toLowerCase();
  let bestId = "C001";
  let bestScore = 0;
  for (const [catId, kws] of Object.entries(CATEGORY_KEYWORDS)) {
    let score = 0;
    for (const kw of kws) {
      if (lower.includes(kw.toLowerCase())) score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      bestId = catId;
    }
  }
  return {
    categoryId: bestId,
    confidence: bestScore > 0 ? Math.min(0.95, 0.65 + bestScore * 0.1) : 0.55,
  };
}

export function detectSpam(text: string): { suspected: boolean; reason: string | null } {
  const trimmed = text.trim();
  if (trimmed.length < 8) {
    return { suspected: false, reason: null }; // handled as incomplete, not spam
  }
  const lower = trimmed.toLowerCase();
  if (!/\p{L}/u.test(trimmed)) {
    return {
      suspected: true,
      reason: "Text contains no readable letters; quarantined for human officer verification (never auto-deleted).",
    };
  }
  const spamPatterns = [
    /(.)\1{6,}/, // repeated single character 7+ times
    /\b(buy now|click here|free money|lottery|crypto giveaway|viagra|casino)\b/i,
  ];
  for (const pat of spamPatterns) {
    if (pat.test(lower)) {
      return {
        suspected: true,
        reason: "Text matches spam/gibberish heuristic; quarantined for human officer verification (never auto-deleted).",
      };
    }
  }
  return { suspected: false, reason: null };
}

export function extractLocation(
  text: string,
  explicitTaluka?: string,
  explicitLocality?: string
): { taluka: string; locality: string; inferred: boolean } {
  const lower = text.toLowerCase();
  let taluka = (explicitTaluka ?? "").trim();
  let locality = (explicitLocality ?? "").trim();
  let inferred = false;

  if (!taluka) {
    for (const [tName, aliases] of Object.entries(TALUKA_ALIASES)) {
      if (aliases.some((a) => lower.includes(a))) {
        taluka = tName;
        inferred = true;
        break;
      }
    }
  }

  if (!locality && taluka) {
    const aliases = TALUKA_ALIASES[taluka] ?? [];
    for (const a of aliases) {
      if (a !== taluka.toLowerCase() && lower.includes(a) && /^[a-z\s]+$/i.test(a)) {
        locality = a.replace(/\b\w/g, (c) => c.toUpperCase());
        inferred = true;
        break;
      }
    }
  }

  return { taluka, locality, inferred };
}

function computePriority(
  text: string,
  category: CategoryRecord
): { priority: PriorityLevel; rationale: string } {
  const lower = text.toLowerCase();
  const reasons: string[] = [];
  let score =
    category.default_priority === "CRITICAL"
      ? 4
      : category.default_priority === "HIGH"
        ? 3
        : category.default_priority === "MEDIUM"
          ? 2
          : 1;

  // Severity signals
  if (
    category.sensitive ||
    /\b(hazard|danger|threat|injury|accident|shock|collapse|toxic|harassment|child|emergency|गंभीर|धोका|खतरा|आपात)\b/i.test(
      lower
    )
  ) {
    score = Math.max(score, 4);
    reasons.push("high severity / safety risk");
  }

  // Urgency signals
  if (
    /\b(urgent|immediately|today|now|continuously|flooding|overflowing|live wire|तात्काळ|त्वरित|तुरंत)\b/i.test(
      lower
    )
  ) {
    score = Math.min(4, Math.max(score, 3) + (score >= 3 ? 0 : 1));
    reasons.push("time-critical urgency");
  }

  // Affected population signals
  if (
    /\b(residents|village|ward|school|hospital|entire|hundreds|community|multiple|all houses|गाव|परिसर|शाळा|गांव|मोहल्ला)\b/i.test(
      lower
    )
  ) {
    score = Math.min(4, score + 1);
    reasons.push("broad affected population");
  }

  const priority: PriorityLevel =
    score >= 4 ? "CRITICAL" : score === 3 ? "HIGH" : score === 2 ? "MEDIUM" : "LOW";

  const rationale =
    reasons.length > 0
      ? `Priority ${priority} based on ${reasons.join(", ")} (Category default: ${category.default_priority}).`
      : `Priority ${priority} from Category Master default (${category.category_id}).`;

  return { priority, rationale };
}

export const INCIDENT_WINDOW_DAYS = 14;

export async function previewTriage(input: {
  complaintText: string;
  language?: string;
  taluka?: string;
  locality?: string;
  overrideCategoryId?: string;
  submissionDate?: string;
  dbClient?: DbClient;
}): Promise<TriagePreviewResult> {
  const db = input.dbClient ?? (await getDb());
  const loadCategories = async () =>
    input.dbClient
      ? (await db.prepare("SELECT * FROM categories ORDER BY category_id").all<Record<string, unknown>>()).map(rowToCategory)
      : getCachedAsync("meta:triage_categories", 300_000, async () =>
          (await db.prepare("SELECT * FROM categories ORDER BY category_id").all<Record<string, unknown>>()).map(rowToCategory)
        );
  const loadDepartments = async () =>
    input.dbClient
      ? (await db.prepare("SELECT * FROM departments ORDER BY department_id").all<Record<string, unknown>>()).map(rowToDepartment)
      : getCachedAsync("meta:triage_departments", 300_000, async () =>
          (await db.prepare("SELECT * FROM departments ORDER BY department_id").all<Record<string, unknown>>()).map(rowToDepartment)
        );

  const [categories, departments, activePolicy] = await Promise.all([
    loadCategories(),
    loadDepartments(),
    getActivePolicySnapshot().catch(() => null),
  ]);

  const lower = input.complaintText.toLowerCase();
  let matchedCategory: CategoryRecord | undefined;
  let matchScore = 0;
  const matchedKeywords: string[] = [];

  if (input.overrideCategoryId) {
    matchedCategory = categories.find((c) => c.category_id === input.overrideCategoryId);
    matchScore = 1;
  }

  if (!matchedCategory) {
    let bestCat: CategoryRecord | undefined;
    let bestHits = 0;
    let bestWords: string[] = [];

    for (const cat of categories) {
      const kws = CATEGORY_KEYWORDS[cat.category_id] ?? [];
      const hits = kws.filter((kw) => lower.includes(kw.toLowerCase()));
      if (hits.length > bestHits) {
        bestHits = hits.length;
        bestCat = cat;
        bestWords = hits;
      }
    }

    if (bestCat && bestHits > 0) {
      matchedCategory = bestCat;
      matchScore = Math.min(0.96, 0.72 + bestHits * 0.08);
      matchedKeywords.push(...bestWords);
    } else {
      // Fallback to C028/C029 or C001? Use C028 (District Coordination) with low confidence so human reviews
      matchedCategory = categories.find((c) => c.category_id === "C028") ?? categories[0];
      matchScore = 0.48;
    }
  }

  const loc = extractLocation(input.complaintText, input.taluka, input.locality);
  const policyRule = activePolicy
    ? resolveEffectivePolicyRule(activePolicy, matchedCategory.category_id, loc.taluka)
    : null;

  if (policyRule) {
    matchedCategory = {
      ...matchedCategory,
      responsible_department_id: policyRule.departmentId,
      responsible_department: policyRule.departmentName,
      sla_days: policyRule.slaDays,
      auto_resolution_allowed: policyRule.requireReview ? false : matchedCategory.auto_resolution_allowed,
    };
  }

  let department: DepartmentRecord | undefined = departments.find(
    (d) => d.department_id === matchedCategory!.responsible_department_id
  );
  if (!department) {
    const deptRow = await db
      .prepare("SELECT * FROM departments WHERE department_id = ?")
      .get<Record<string, unknown>>(matchedCategory.responsible_department_id);
    const fallbackDeptRow =
      deptRow ??
      (await db
        .prepare("SELECT * FROM departments ORDER BY department_id ASC LIMIT 1")
        .get<Record<string, unknown>>());
    department = fallbackDeptRow
      ? rowToDepartment(fallbackDeptRow)
      : {
          department_id: matchedCategory.responsible_department_id || "D008",
          department_name: matchedCategory.responsible_department || "General Administration",
          service_scope: "General municipal & civic services",
          jurisdiction_type: "DISTRICT",
          jurisdiction_mapping: "Nanded District",
          contact_email_demo: "municipal.officer@nanded.samadhansetu.in",
          contact_channel: "PORTAL",
          mock_webhook_id: "MOCK-WEBHOOK-D008",
          is_real_contact: false,
          notes: "Fallback department record",
        };
  }

  const spam = detectSpam(input.complaintText);
  const { priority, rationale: priorityRationale } = computePriority(input.complaintText, matchedCategory);

  const missingFields: string[] = [];
  const followUpQuestions: string[] = [];

  if (input.complaintText.trim().length < 15) {
    missingFields.push("complaint_detail");
    followUpQuestions.push(getLocalizedFollowUp(input.language, "complaint_detail"));
  }
  if (!loc.taluka) {
    missingFields.push("taluka");
    followUpQuestions.push(getLocalizedFollowUp(input.language, "taluka"));
  }
  if (!loc.locality) {
    missingFields.push("locality");
    followUpQuestions.push(getLocalizedFollowUp(input.language, "locality"));
  }

  const policyFlags: string[] = [];
  if (matchedCategory.sensitive) policyFlags.push("SENSITIVE_MANDATORY_HUMAN_REVIEW");
  if (matchedCategory.identity_hiding) policyFlags.push("IDENTITY_PROTECTED");
  if (!matchedCategory.auto_resolution_allowed) policyFlags.push("NO_AUTO_CLOSE");
  if (matchScore < 0.65) policyFlags.push("LOW_CONFIDENCE_HUMAN_REVIEW");
  if (spam.suspected) policyFlags.push("SUSPECTED_SPAM_QUARANTINE");
  if (missingFields.length > 0) policyFlags.push("NEEDS_CITIZEN_INFO");

  const refDate = input.submissionDate || new Date().toISOString().slice(0, 10);
  const shouldCheckCandidates = Boolean(loc.taluka && loc.locality && !spam.suspected);

  // Run similar-case retrieval and incident-grouping candidate lookup in parallel
  const [similarRows, candidates] = await Promise.all([
    db
      .prepare(
        `SELECT grievance_id, complaint_text, status, broad_location_taluka, broad_location_locality, submission_date
         FROM grievances
         WHERE category_id = ? AND is_quarantined = 0 AND sensitive = 0
           AND (? = '' OR broad_location_taluka = ?)
         ORDER BY submission_date DESC
         LIMIT 4`
      )
      .all<Record<string, unknown>>(matchedCategory.category_id, loc.taluka, loc.taluka),
    shouldCheckCandidates
      ? db
          .prepare(
            `SELECT g.grievance_id, g.complaint_text, g.language, g.submission_date, g.incident_id
             FROM grievances g
             WHERE g.category_id = ?
               AND g.broad_location_taluka = ?
               AND LOWER(g.broad_location_locality) = LOWER(?)
               AND g.is_quarantined = 0
               AND ABS(NULLIF(g.submission_date, '')::date - NULLIF(?::text, '')::date) <= ?
             ORDER BY g.submission_date DESC, g.grievance_id DESC
             LIMIT 10`
          )
          .all<{
            grievance_id: string;
            complaint_text: string;
            language: string;
            submission_date: string;
            incident_id: string | null;
          }>(
            matchedCategory.category_id,
            loc.taluka,
            loc.locality,
            refDate,
            INCIDENT_WINDOW_DAYS
          )
      : Promise.resolve([]),
  ]);

  const similarCases = similarRows.map((r) => {
    const sameLocality =
      Boolean(loc.locality) &&
      String(r.broad_location_locality).toLowerCase() === loc.locality.toLowerCase();
    const sameTaluka =
      Boolean(loc.taluka) &&
      String(r.broad_location_taluka).toLowerCase() === loc.taluka.toLowerCase();
    const score = sameLocality ? 0.91 : sameTaluka ? 0.78 : 0.64;
    return {
      grievance_id: String(r.grievance_id),
      complaint_text: String(r.complaint_text),
      status: String(r.status),
      broad_location_taluka: String(r.broad_location_taluka),
      broad_location_locality: String(r.broad_location_locality),
      submission_date: String(r.submission_date),
      similarityScore: score,
      similarityReason: sameLocality
        ? `Same category (${matchedCategory!.category_id}) & locality (${loc.locality})`
        : sameTaluka
          ? `Same category (${matchedCategory!.category_id}) & taluka (${loc.taluka})`
          : `Same category (${matchedCategory!.category_id}) across district history`,
    };
  });

  let matchedIncident: IncidentRecord | null = null;
  let incidentMatchStatus: "NONE" | "CONFIRMED_GROUP" | "POSSIBLE_MATCH" = "NONE";
  const incidentMatchEvidence: string[] = [];
  let possibleMatchGrievanceId: string | null = null;

  if (shouldCheckCandidates) {

    let bestConfirmed: (typeof candidates)[0] | null = null;
    let bestConfirmedConcepts: string[] = [];
    let bestConfirmedScore = 0;
    let bestConfirmedExplanation = "";
    let bestPossible: (typeof candidates)[0] | null = null;
    let bestPossibleExplanation = "";

    for (const cand of candidates) {
      const simBreakdown = computeComplaintSimilarity(
        {
          complaintText: input.complaintText,
          language: input.language || "en",
          categoryId: matchedCategory.category_id,
          departmentId: matchedCategory.responsible_department_id,
          taluka: loc.taluka,
          locality: loc.locality,
          submissionDate: refDate || new Date().toISOString().slice(0, 10),
        },
        {
          grievanceId: cand.grievance_id,
          complaintText: cand.complaint_text,
          language: cand.language,
          categoryId: matchedCategory.category_id,
          departmentId: matchedCategory.responsible_department_id,
          taluka: loc.taluka,
          locality: loc.locality,
          submissionDate: cand.submission_date,
        }
      );

      if (simBreakdown.decision === "CONFIRMED_GROUP" && simBreakdown.totalScore > bestConfirmedScore) {
        bestConfirmed = cand;
        bestConfirmedConcepts = simBreakdown.sharedConcepts;
        bestConfirmedScore = simBreakdown.totalScore;
        bestConfirmedExplanation = simBreakdown.explanation;
      } else if (simBreakdown.decision === "POSSIBLE_MATCH" && !bestPossible) {
        bestPossible = cand;
        bestPossibleExplanation = simBreakdown.explanation;
      } else if (!bestPossible) {
        bestPossible = cand;
        bestPossibleExplanation = simBreakdown.explanation;
      }
    }

    if (bestConfirmed) {
      incidentMatchStatus = "CONFIRMED_GROUP";
      possibleMatchGrievanceId = bestConfirmed.grievance_id;
      incidentMatchEvidence.push(
        `AI Similarity Score: ${bestConfirmedScore}% — ${bestConfirmedExplanation}`,
        `Cross-language issue concepts matched: ${bestConfirmedConcepts.join(", ")}`,
        `Same category (${matchedCategory.category_id}), location (${loc.locality}, ${loc.taluka}), and within ${INCIDENT_WINDOW_DAYS}-day window`,
        `Matched report ${bestConfirmed.grievance_id} (${bestConfirmed.language}, ${bestConfirmed.submission_date})`
      );
      if (bestConfirmed.incident_id) {
        const incRow = await db
          .prepare("SELECT * FROM incidents WHERE incident_id = ? AND status != 'Closed'")
          .get<Record<string, unknown>>(bestConfirmed.incident_id);
        if (incRow) {
          matchedIncident = {
            incident_id: String(incRow.incident_id),
            title: String(incRow.title),
            category_id: String(incRow.category_id),
            department_id: String(incRow.department_id),
            taluka: String(incRow.taluka),
            locality: String(incRow.locality),
            status: String(incRow.status),
            priority: String(incRow.priority) as PriorityLevel,
            complaint_count: Number(incRow.complaint_count),
            created_at: String(incRow.created_at),
            updated_at: String(incRow.updated_at),
          };
        }
      }
    } else if (bestPossible) {
      incidentMatchStatus = "POSSIBLE_MATCH";
      possibleMatchGrievanceId = bestPossible.grievance_id;
      incidentMatchEvidence.push(
        `Possible match awaiting human review: same category (${matchedCategory.category_id}), location (${loc.locality}, ${loc.taluka}), and ${INCIDENT_WINDOW_DAYS}-day window with ${bestPossible.grievance_id} (${bestPossible.language}). ${bestPossibleExplanation}`
      );
    }
  }

  const evidence: string[] = [];
  if (matchedKeywords.length > 0) {
    evidence.push(`Matched domain terms: ${matchedKeywords.slice(0, 4).join(", ")}`);
  } else {
    evidence.push("No strong keyword match; routed to District Coordination for human triage.");
  }
  evidence.push(`Category Master rule ${matchedCategory.category_id} -> ${department.department_id} (${department.department_name})`);
  if (loc.taluka) evidence.push(`Location: ${loc.locality || "Unspecified locality"}, ${loc.taluka}`);

  const aiSummary = `${matchedCategory.subcategory} (${matchedCategory.category}) reported${
    loc.taluka ? ` in ${loc.locality || loc.taluka}, ${loc.taluka}` : ""
  }. Routed to ${department.department_name} with ${priority} priority (${matchedCategory.sla_days}-day SLA).`;

  return {
    category: matchedCategory,
    department,
    taluka: loc.taluka,
    locality: loc.locality,
    priority,
    priorityRationale,
    confidence: Number(matchScore.toFixed(2)),
    aiSummary,
    policyFlags,
    completenessStatus: missingFields.length > 0 ? "NEEDS_INFO" : "COMPLETE",
    missingFields,
    followUpQuestions,
    suspectedSpam: spam.suspected,
    spamReason: spam.reason,
    matchedIncident,
    incidentMatchStatus,
    incidentMatchEvidence,
    possibleMatchGrievanceId,
    similarCases,
    evidence,
    policyRationale: matchedCategory.policy_note,
  };
}

