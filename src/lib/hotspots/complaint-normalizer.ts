import crypto from "node:crypto";
import { extractCivicConcepts } from "@/lib/concepts";
import { assessPromptInjection } from "@/lib/security/prompt-injection-guard";
import type { LocationPrecision, NormalizedComplaint, RawGrievanceInput } from "./hotspot-types";

const ISSUE_GROUP_RULES: Array<{
  group: string;
  canonicalCategory: string;
  patterns: RegExp[];
  concepts: string[];
}> = [
  {
    group: "WATER_SUPPLY_ISSUE",
    canonicalCategory: "Water Supply",
    concepts: ["water_pipe_leak", "water_supply_irregular", "water_quality"],
    patterns: [
      /\b(water|tap|taps|pipeline|pipe|handpump|tanker|borewell|drinking water|low pressure|dry tap|watr|wtr)\b/i,
      /(पाणी|पाणीपुरवठा|नल|पाईप|गळती|टँकर|हँडपंप)/,
      /(पानी|पेयजल|नल|पाइप|रिसाव|टैंकर|हैंडपंप|जल आपूर्ति)/,
    ],
  },
  {
    group: "ROAD_INFRASTRUCTURE",
    canonicalCategory: "Roads & Transportation",
    concepts: ["road_pothole", "footpath_damage", "bus_transport"],
    patterns: [
      /\b(pothole|potholes|road|roads|footpath|sidewalk|traffic|signal|crossing|accident|bus stand|bus stop|asphalt|tar)\b/i,
      /(रस्ता|रस्ते|खड्डा|खड्डे|फुटपाथ|वाहतूक|बस स्थानक)/,
      /(सड़क|गड्ढा|गड्ढे|फुटपाथ|यातायात|बस स्टैंड|चौराहा)/,
    ],
  },
  {
    group: "DRAINAGE_FLOODING",
    canonicalCategory: "Drainage & Flooding",
    concepts: ["drain_blocked", "flood_storm"],
    patterns: [
      /\b(drain|drainage|waterlogging|water logging|flood|flooding|sewer|manhole|stagnant|overflowing drain)\b/i,
      /(नाला|नाली|गटार|पाणी साच|पूर|तुंबलेली)/,
      /(नाला|नाली|जलभराव|जलजमाव|बाढ़|सीवर)/,
    ],
  },
  {
    group: "SANITATION_WASTE",
    canonicalCategory: "Sanitation & Waste Management",
    concepts: ["waste_collection", "public_toilet_sanitation"],
    patterns: [
      /\b(garbage|waste|dustbin|dumping|sewage|toilet|washroom|smell|stink|mosquito|dead animal|sanitation|cleanliness)\b/i,
      /(कचरा|स्वच्छता|शौचालय|दुर्गंध|डास|साफसफाई)/,
      /(कचरा|कूड़ा|शौचालय|दुर्गंध|मच्छर|सफाई|गंदगी)/,
    ],
  },
  {
    group: "ELECTRICITY_SAFETY",
    canonicalCategory: "Electricity",
    concepts: ["streetlight_out", "exposed_wire_hazard"],
    patterns: [
      /\b(electricity|power cut|power outage|transformer|electric pole|exposed wire|live wire|streetlight|street light|voltage|fuse)\b/i,
      /(वीज|विद्युत|ट्रान्सफॉर्मर|पथदिवे|तार|खांब|बत्ती)/,
      /(बिजली|विद्युत|ट्रांसफार्मर|स्ट्रीट लाइट|तार|खंभा|वोल्टेज)/,
    ],
  },
  {
    group: "HEALTHCARE_PUBLIC_HEALTH",
    canonicalCategory: "Healthcare & Public Health",
    concepts: [],
    patterns: [
      /\b(hospital|clinic|medicine|ambulance|dengue|malaria|vaccination|health camp|phc|medical)\b/i,
      /(रुग्णालय|दवाखाना|औषध|रुग्णवाहिका|आरोग्य)/,
      /(अस्पताल|दवा|एम्बुलेंस|स्वास्थ्य|चिकित्सा)/,
    ],
  },
  {
    group: "EDUCATION_INFRASTRUCTURE",
    canonicalCategory: "Education",
    concepts: ["school_infra"],
    patterns: [
      /\b(school|classroom|teacher|bench|midday meal|anganwadi|college)\b/i,
      /(शाळा|वर्गखोली|शिक्षक|अंगणवाडी)/,
      /(स्कूल|विद्यालय|कक्षा|शिक्षक|आंगनवाड़ी)/,
    ],
  },
  {
    group: "PDS_RATION",
    canonicalCategory: "Public Distribution System & Ration",
    concepts: ["ration_pds"],
    patterns: [
      /\b(ration|pds|fair price|biometric|grain|kerosene|dealer)\b/i,
      /(रेशन|स्वस्त धान्य|धान्य दुकान)/,
      /(राशन|पीडीएस|अनाज|कोटा|डीलर)/,
    ],
  },
  {
    group: "AGRICULTURE_RURAL",
    canonicalCategory: "Agriculture & Rural Development",
    concepts: ["canal_irrigation"],
    patterns: [
      /\b(canal|irrigation|crop|farmer|village road|gram panchayat|rural)\b/i,
      /(कालवा|सिंचन|शेतकरी|गाव रस्ता|शेती)/,
      /(नहर|सिंचाई|किसान|ग्रामीण|फसल)/,
    ],
  },
];

const SAFETY_HAZARD_RE =
  /\b(exposed wire|live wire|electrocution|open manhole|bridge collapse|building collapse|accident|accidents|short circuit|gas leak|contaminated water|sewage in drinking|structural collapse|fire hazard)\b|(जीवघेणा|करंट|वीज तार|अपघात|दुर्घटना|खतरनाक|करंट लग)/i;

const GENERIC_PLACEHOLDERS = new Set([
  "",
  "unknown",
  "unspecified",
  "na",
  "n/a",
  "none",
  "null",
  "other",
  "-",
]);

function normalizeTextToken(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeLocalityName(rawLocality: string, wardName?: string | null, resolvedAddress?: string | null): string {
  const candidates = [wardName, rawLocality, resolvedAddress].filter(
    (v): v is string => typeof v === "string" && !GENERIC_PLACEHOLDERS.has(v.trim().toLowerCase())
  );
  const chosen = candidates[0] ?? "";
  return normalizeTextToken(chosen)
    .replace(/\b(ward no\.?|ward|nagar|colony|road|chowk|area|near|opposite|opp)\b/g, (m) => m)
    .trim();
}

export function extractLandmarkTokens(text: string, resolvedAddress?: string | null): string[] {
  const combined = `${text} ${resolvedAddress ?? ""}`;
  const matches = combined.match(
    /(?:near|opposite|opp\.?|behind|beside|at|in front of)\s+([a-zA-Z0-9\s]{3,35})/gi
  );
  if (!matches) return [];
  return Array.from(
    new Set(
      matches
        .map((m) => normalizeTextToken(m.replace(/^(near|opposite|opp\.?|behind|beside|at|in front of)\s+/i, "")))
        .filter((t) => t.length >= 3)
    )
  ).slice(0, 5);
}

export function isValidCoordinatePair(lat?: number | null, lng?: number | null): boolean {
  if (typeof lat !== "number" || typeof lng !== "number") return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (lat === 0 && lng === 0) return false;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return false;
  return true;
}

export function hashCitizenIdentifier(rawUserId?: string | null, rawContact?: string | null, fallbackGrievanceId?: string): {
  citizenHash: string;
  hasCitizenIdentifier: boolean;
} {
  const cleanUser = rawUserId?.trim();
  const cleanContact = rawContact?.trim().toLowerCase();
  const key = cleanUser || cleanContact;
  if (!key) {
    return {
      citizenHash: crypto
        .createHash("sha256")
        .update(`anon:${fallbackGrievanceId ?? "unknown"}`)
        .digest("hex")
        .slice(0, 16),
      hasCitizenIdentifier: false,
    };
  }
  const secret = process.env.HOTSPOT_PRIVACY_SALT || "samadhan-setu-e6-privacy-salt";
  return {
    citizenHash: crypto.createHmac("sha256", secret).update(key).digest("hex").slice(0, 16),
    hasCitizenIdentifier: true,
  };
}

function mapSeverityWeight(priority: string, isSafetyHazard: boolean): number {
  const p = priority.toUpperCase();
  let base = 0.45;
  if (p === "CRITICAL" || p === "URGENT") base = 1.0;
  else if (p === "HIGH") base = 0.8;
  else if (p === "MEDIUM" || p === "NORMAL") base = 0.5;
  else if (p === "LOW") base = 0.25;
  if (isSafetyHazard) base = Math.max(base, 0.9);
  return base;
}

export function normalizeComplaint(raw: RawGrievanceInput): NormalizedComplaint {
  const security = assessPromptInjection({
    text: raw.complaint_text || "",
    source: "CITIZEN_COMPLAINT",
  });
  const sanitizedText = security.sanitizedText || raw.complaint_text || "";
  const concepts = extractCivicConcepts(`${sanitizedText} ${raw.subcategory} ${raw.category}`);

  // Determine normalized issue group while dynamically preserving unknown/new DB categories
  let normalizedCategory = raw.category?.trim() || "Other Government Services";
  let normalizedGroup = normalizeTextToken(raw.category || "OTHER").replace(/\s+/g, "_").toUpperCase();

  const isGenericCategory =
    GENERIC_PLACEHOLDERS.has(normalizedCategory.toLowerCase()) ||
    normalizedCategory.toLowerCase().includes("other");

  // 1. Prefer matching explicit official category/subcategory first so landmark words (e.g. "near bus stand")
  //    do not hijack unrelated categories like Education or Ration.
  let matchedRule = false;
  if (!isGenericCategory) {
    const catText = `${raw.category} ${raw.subcategory}`;
    for (const rule of ISSUE_GROUP_RULES) {
      if (
        rule.canonicalCategory.toLowerCase() === normalizedCategory.toLowerCase() ||
        rule.patterns.some((re) => re.test(catText))
      ) {
        normalizedGroup = rule.group;
        matchedRule = true;
        break;
      }
    }
  }

  // 2. If category is generic or didn't match a specific rule, infer from sanitized complaint text & concepts
  if (!matchedRule && isGenericCategory) {
    const textForMatch = `${sanitizedText} ${raw.category} ${raw.subcategory}`;
    for (const rule of ISSUE_GROUP_RULES) {
      const conceptMatch = rule.concepts.some((c) => concepts.includes(c));
      const regexMatch = rule.patterns.some((re) => re.test(textForMatch));
      if (conceptMatch || regexMatch) {
        normalizedGroup = rule.group;
        normalizedCategory = rule.canonicalCategory;
        break;
      }
    }
  }
  const textForMatch = `${sanitizedText} ${raw.category} ${raw.subcategory}`;

  const hasValidCoords = isValidCoordinatePair(raw.latitude ?? null, raw.longitude ?? null);
  const wardClean = raw.ward_name?.trim() || null;
  const localityClean = raw.broad_location_locality?.trim() || "";
  const talukaClean = raw.broad_location_taluka?.trim() || "";
  const normLocality = normalizeLocalityName(localityClean, wardClean, raw.resolved_address);

  let precision: LocationPrecision = "INSUFFICIENT";
  if (hasValidCoords) precision = "EXACT_COORDS";
  else if (wardClean && !GENERIC_PLACEHOLDERS.has(wardClean.toLowerCase())) precision = "WARD";
  else if (normLocality && !GENERIC_PLACEHOLDERS.has(normLocality)) precision = "LOCALITY";
  else if (talukaClean && !GENERIC_PLACEHOLDERS.has(talukaClean.toLowerCase())) precision = "TALUKA_FALLBACK";

  const subTs = Date.parse(raw.submission_date);
  const validSubTs = Number.isFinite(subTs) ? subTs : Date.now();
  const resTs = raw.resolution_date ? Date.parse(raw.resolution_date) : NaN;
  const validResTs = Number.isFinite(resTs) ? resTs : null;

  const isResolved = raw.status === "Resolved" || raw.status === "Closed";
  const isSafetyHazard = SAFETY_HAZARD_RE.test(textForMatch);
  const { citizenHash, hasCitizenIdentifier } = hashCitizenIdentifier(
    raw.citizen_user_id,
    raw.citizen_contact,
    raw.grievance_id
  );

  const tokens = Array.from(
    new Set(
      normalizeTextToken(`${sanitizedText} ${raw.subcategory}`)
        .split(" ")
        .filter((t) => t.length >= 3)
    )
  );

  return {
    grievance_id: raw.grievance_id,
    original_text: raw.complaint_text || "",
    sanitized_text: sanitizedText,
    language: raw.language || security.languageDetected || "en",
    prompt_injection_detected: security.securityStatus !== "SAFE",
    official_category_id: raw.category_id || "CUSTOM",
    official_category: raw.category || normalizedCategory,
    official_subcategory: raw.subcategory || "General",
    normalized_category: normalizedCategory,
    normalized_issue_group: normalizedGroup,
    civic_concepts: concepts,
    department_id: raw.department_id || "UNASSIGNED",
    department_name: raw.department_name || raw.department_id || "Unassigned Department",
    taluka: talukaClean,
    locality: localityClean,
    normalized_locality: normLocality || normalizeTextToken(talukaClean),
    ward_name: wardClean,
    landmark_tokens: extractLandmarkTokens(sanitizedText, raw.resolved_address),
    latitude: hasValidCoords ? Number(raw.latitude) : null,
    longitude: hasValidCoords ? Number(raw.longitude) : null,
    has_valid_coords: hasValidCoords,
    location_precision: precision,
    submission_date: new Date(validSubTs).toISOString(),
    submission_ts: validSubTs,
    resolution_date: validResTs ? new Date(validResTs).toISOString() : null,
    resolution_ts: validResTs,
    status: raw.status || "Submitted",
    is_resolved: isResolved,
    reopen_count: Number(raw.reopen_count ?? 0),
    priority: raw.priority || "MEDIUM",
    severity_weight: mapSeverityWeight(raw.priority || "MEDIUM", isSafetyHazard),
    is_safety_hazard: isSafetyHazard,
    citizen_hash: citizenHash,
    has_citizen_identifier: hasCitizenIdentifier,
    tokens,
  };
}
