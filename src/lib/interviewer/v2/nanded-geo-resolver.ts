export type GeoLevel = "DISTRICT" | "TALUKA" | "WARD" | "LOCALITY" | "VILLAGE";
export type GeoConfirmationStatus =
  | "CONFIRMED"
  | "NEEDS_CONFIRMATION"
  | "LANDMARK_REFERENCE"
  | "UNRESOLVED";

export interface VerifiedGeoEntry {
  canonicalGeoId: string;
  canonicalName: string;
  geoLevel: GeoLevel;
  taluka: string;
  wardCode?: string;
  aliases: string[];
}

export interface LocationProvenance {
  originalSpokenText: string;
  extractedCandidate: string | null;
  canonicalGeoId: string | null;
  canonicalName: string | null;
  taluka: string | null;
  wardCode: string | null;
  geoLevel: GeoLevel | null;
  matchingMethod: "exact_alias" | "phonetic_fuzzy" | "landmark_cue" | "none";
  entityDetectionConfidence: number;
  geoMatchConfidence: number;
  confirmationStatus: GeoConfirmationStatus;
  clarificationPrompt: string | null;
}

/**
 * Ordinary Marathi/Hindi conversational tokens, demonstratives, and fillers
 * that must never be promoted to a locality unless part of a verified geo name.
 */
export const NON_LOCATION_CONVERSATIONAL_TOKENS = new Set([
  "ही", "हे", "हो", "हं", "अहो", "अरे", "अच्छा", "म्हणजे", "काय", "इथे", "तिथे",
  "आमच्या", "तुमच्या", "माझ्या", "त्या", "हा", "ती", "ते", "समस्या", "रस्ता", "रोड",
  "पाणी", "लाईट", "कचरा", "नाली", "एरिया", "एरियात", "भागात", "परिसरात", "खूप",
  "साफ", "नाही", "आहे", "आहेत", "खड्डे", "प्रॉब्लेम", "भाई", "साहेब", "कालपासून",
]);

/**
 * Verified Nanded District / NWMC geographic dictionary derived from
 * SAMPLE_TALUKAS (triage.ts) and NANDED_WARDS_GEOJSON (nanded-gis.ts).
 */
export const VERIFIED_NANDED_GEO_DICTIONARY: VerifiedGeoEntry[] = [
  // District / City
  { canonicalGeoId: "GEO-DIST-NANDED", canonicalName: "Nanded", geoLevel: "DISTRICT", taluka: "Nanded", aliases: ["nanded", "नांदेड", "नांदेड़", "nanded city"] },
  // Verified Talukas (16)
  { canonicalGeoId: "GEO-TLK-ARDHAPUR", canonicalName: "Ardhapur", geoLevel: "TALUKA", taluka: "Ardhapur", aliases: ["ardhapur", "अर्धापूर", "अर्धापुर"] },
  { canonicalGeoId: "GEO-TLK-MUDKHED", canonicalName: "Mudkhed", geoLevel: "TALUKA", taluka: "Mudkhed", aliases: ["mudkhed", "मुदखेड", "मुदखेड़"] },
  { canonicalGeoId: "GEO-TLK-BHOKAR", canonicalName: "Bhokar", geoLevel: "TALUKA", taluka: "Bhokar", aliases: ["bhokar", "भोकर"] },
  { canonicalGeoId: "GEO-TLK-BILOLI", canonicalName: "Biloli", geoLevel: "TALUKA", taluka: "Biloli", aliases: ["biloli", "बिलोली"] },
  { canonicalGeoId: "GEO-TLK-DEGLOOR", canonicalName: "Degloor", geoLevel: "TALUKA", taluka: "Degloor", aliases: ["degloor", "deglur", "देगलूर"] },
  { canonicalGeoId: "GEO-TLK-KANDHAR", canonicalName: "Kandhar", geoLevel: "TALUKA", taluka: "Kandhar", aliases: ["kandhar", "कंधार"] },
  { canonicalGeoId: "GEO-TLK-LOHA", canonicalName: "Loha", geoLevel: "TALUKA", taluka: "Loha", aliases: ["loha", "लोहा"] },
  { canonicalGeoId: "GEO-TLK-NAIGAON", canonicalName: "Naigaon", geoLevel: "TALUKA", taluka: "Naigaon", aliases: ["naigaon", "नायगाव", "नायगांव"] },
  { canonicalGeoId: "GEO-TLK-HADGAON", canonicalName: "Hadgaon", geoLevel: "TALUKA", taluka: "Hadgaon", aliases: ["hadgaon", "हदगाव", "हदगांव"] },
  { canonicalGeoId: "GEO-TLK-KINWAT", canonicalName: "Kinwat", geoLevel: "TALUKA", taluka: "Kinwat", aliases: ["kinwat", "किनवट"] },
  { canonicalGeoId: "GEO-TLK-MAHUR", canonicalName: "Mahur", geoLevel: "TALUKA", taluka: "Mahur", aliases: ["mahur", "माहूर"] },
  { canonicalGeoId: "GEO-TLK-DHARMABAD", canonicalName: "Dharmabad", geoLevel: "TALUKA", taluka: "Dharmabad", aliases: ["dharmabad", "धर्माबाद"] },
  { canonicalGeoId: "GEO-TLK-UMRI", canonicalName: "Umri", geoLevel: "TALUKA", taluka: "Umri", aliases: ["umri", "उमरी"] },
  { canonicalGeoId: "GEO-TLK-HIMAYATNAGAR", canonicalName: "Himayatnagar", geoLevel: "TALUKA", taluka: "Himayatnagar", aliases: ["himayatnagar", "हिमायतनगर"] },
  { canonicalGeoId: "GEO-TLK-MUKHED", canonicalName: "Mukhed", geoLevel: "TALUKA", taluka: "Mukhed", aliases: ["mukhed", "मुखेड"] },
  // Verified NWMC City Localities & Wards
  { canonicalGeoId: "GEO-LOC-VAZIRABAD", canonicalName: "Vazirabad", geoLevel: "LOCALITY", taluka: "Nanded", wardCode: "NWMC-W02", aliases: ["vazirabad", "wazirabad", "वजीराबाद", "वज़ीराबाद", "वाजिराबाद"] },
  { canonicalGeoId: "GEO-LOC-SHIVAJINAGAR", canonicalName: "Shivaji Nagar", geoLevel: "LOCALITY", taluka: "Nanded", wardCode: "NWMC-W02", aliases: ["shivaji nagar", "shivajinagar", "शिवाजी नगर", "शिवाजीनगर"] },
  { canonicalGeoId: "GEO-LOC-CIDCO", canonicalName: "CIDCO", geoLevel: "LOCALITY", taluka: "Nanded", wardCode: "NWMC-W05", aliases: ["cidco", "सिडको", "new nanded", "नवीन नांदेड"] },
  { canonicalGeoId: "GEO-LOC-TARODA", canonicalName: "Taroda Naka", geoLevel: "LOCALITY", taluka: "Nanded", wardCode: "NWMC-W01", aliases: ["taroda", "taroda naka", "taroda bk", "तरोडा", "तरोडा नाका"] },
  { canonicalGeoId: "GEO-LOC-HINGOLIGATE", canonicalName: "Hingoli Gate", geoLevel: "LOCALITY", taluka: "Nanded", wardCode: "NWMC-W01", aliases: ["hingoli gate", "हिंगोली गेट"] },
  { canonicalGeoId: "GEO-LOC-WAGHALA", canonicalName: "Waghala", geoLevel: "LOCALITY", taluka: "Nanded", wardCode: "NWMC-W03", aliases: ["waghala", "vaghala", "वाघाळा"] },
  { canonicalGeoId: "GEO-LOC-WORKSHOP", canonicalName: "Workshop Corner", geoLevel: "LOCALITY", taluka: "Nanded", wardCode: "NWMC-W03", aliases: ["workshop", "workshop corner", "वर्कशॉप", "वर्कशॉप कॉर्नर"] },
  { canonicalGeoId: "GEO-LOC-ITWARA", canonicalName: "Itwara", geoLevel: "LOCALITY", taluka: "Nanded", wardCode: "NWMC-W04", aliases: ["itwara", "इतवारा"] },
  { canonicalGeoId: "GEO-LOC-MONDHA", canonicalName: "Mondha", geoLevel: "LOCALITY", taluka: "Nanded", wardCode: "NWMC-W04", aliases: ["mondha", "मोंढा"] },
  { canonicalGeoId: "GEO-LOC-DEGLOORNAKA", canonicalName: "Degloor Naka", geoLevel: "LOCALITY", taluka: "Nanded", wardCode: "NWMC-W04", aliases: ["degloor naka", "देगलूर नाका"] },
  { canonicalGeoId: "GEO-LOC-BHAGYANAGAR", canonicalName: "Bhagya Nagar", geoLevel: "LOCALITY", taluka: "Nanded", wardCode: "NWMC-W02", aliases: ["bhagya nagar", "bhagyanagar", "भाग्यनगर", "भाग्य नगर"] },
  { canonicalGeoId: "GEO-LOC-VISHNUPURI", canonicalName: "Vishnupuri", geoLevel: "LOCALITY", taluka: "Nanded", aliases: ["vishnupuri", "विष्णुपुरी", "विश्नुपुरी"] },
  { canonicalGeoId: "GEO-LOC-NANDGAON", canonicalName: "Nandgaon", geoLevel: "VILLAGE", taluka: "Nanded", aliases: ["nandgaon", "नांदगाव", "नांदगांव"] },
];

const LANDMARK_CUE_RE =
  /(?:(?:त्या|या|माझ्या|आमच्या|उस|that|the)\s+)?(शाळ[ाे]च्या|शाळेजवळ|हॉस्पिटलच्या|हॉस्पिटलजवळ|दवाखान्याजवळ|मंदिराजवळ|मशिदीजवळ|स्टेशनजवळ|रेल्वे\s*स्टेशन|एसजीएस\s*कॉलेज|sgs\s*college|sggs\s*college|कॉलेज|ग्रामपंचायत|पंचायत\s*समिती|स्कूल|अस्पताल|school|hospital|temple|station|bus stand)\s*(?:जवळ|बाजूला|समोर|कडे|जवळच|के पास|के बगल|near|beside|opposite)?/iu;

export interface ExtractedLocationEntities {
  district: string | null;
  taluka: string | null;
  locality: string | null;
  landmarks: string[];
  rawText: string;
  verified: boolean;
  confirmationStatus: "pending" | "candidate" | "confirmed";
}

function stripIndicLocativeSuffix(token: string): string {
  return token
    .normalize("NFC")
    .replace(/[.,!?।…"'()[\]]+/g, "")
    .replace(/(?:मध्ये|मधील|जवळ|कडे|पासून|पर्यंत|ला|त|च्या|में|से|पर|के)$/u, "")
    .trim();
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  for (let i = 0; i <= m; i += 1) dp[i][0] = i;
  for (let j = 0; j <= n; j += 1) dp[0][j] = j;
  for (let i = 1; i <= m; i += 1) {
    for (let j = 1; j <= n; j += 1) {
      dp[i][j] =
        a[i - 1] === b[j - 1]
          ? dp[i - 1][j - 1]
          : 1 + Math.min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1]);
    }
  }
  return dp[m][n];
}

function similarity(a: string, b: string): number {
  const maxLen = Math.max(a.length, b.length);
  if (maxLen === 0) return 0;
  return 1 - levenshtein(a, b) / maxLen;
}

/**
 * Resolves a citizen utterance against the verified Nanded geographic dictionary.
 * Never returns conversational words (e.g., "ही") or invented localities as confirmed.
 */
export function resolveNandedLocation(rawText: string): LocationProvenance {
  const text = rawText.normalize("NFC").trim();
  const baseNone: LocationProvenance = {
    originalSpokenText: text,
    extractedCandidate: null,
    canonicalGeoId: null,
    canonicalName: null,
    taluka: null,
    wardCode: null,
    geoLevel: null,
    matchingMethod: "none",
    entityDetectionConfidence: 0,
    geoMatchConfidence: 0,
    confirmationStatus: "UNRESOLVED",
    clarificationPrompt: null,
  };

  if (!text) return baseNone;

  // Tokenize and strip Marathi/Hindi locative postpositions
  const rawTokens = text.split(/\s+/).filter(Boolean);
  const candidateTokens = rawTokens
    .map((t) => stripIndicLocativeSuffix(t))
    .filter((t) => t.length >= 2 && !NON_LOCATION_CONVERSATIONAL_TOKENS.has(t.toLowerCase()) && !NON_LOCATION_CONVERSATIONAL_TOKENS.has(t));

  // Build 1-gram and 2-gram candidates
  const ngrams: string[] = [];
  for (let i = 0; i < candidateTokens.length; i += 1) {
    ngrams.push(candidateTokens[i]);
    if (i + 1 < candidateTokens.length) {
      ngrams.push(`${candidateTokens[i]} ${candidateTokens[i + 1]}`);
    }
  }

  // 1. Exact alias match (prefer LOCALITY/VILLAGE/WARD over broad DISTRICT/TALUKA)
  const exactMatches: Array<{ entry: VerifiedGeoEntry; candidate: string }> = [];
  for (const cand of ngrams) {
    const lowerCand = cand.toLowerCase();
    for (const entry of VERIFIED_NANDED_GEO_DICTIONARY) {
      if (entry.aliases.some((a) => a.toLowerCase() === lowerCand)) {
        exactMatches.push({ entry, candidate: cand });
      }
    }
  }

  if (exactMatches.length > 0) {
    const priorityOrder: Record<GeoLevel, number> = {
      LOCALITY: 5,
      VILLAGE: 4,
      WARD: 3,
      TALUKA: 2,
      DISTRICT: 1,
    };
    exactMatches.sort((a, b) => priorityOrder[b.entry.geoLevel] - priorityOrder[a.entry.geoLevel]);
    const best = exactMatches[0];
    const isBroadOnly = best.entry.geoLevel === "DISTRICT";
    return {
      originalSpokenText: text,
      extractedCandidate: best.candidate,
      canonicalGeoId: best.entry.canonicalGeoId,
      canonicalName: best.entry.canonicalName,
      taluka: best.entry.taluka,
      wardCode: best.entry.wardCode ?? null,
      geoLevel: best.entry.geoLevel,
      matchingMethod: "exact_alias",
      entityDetectionConfidence: 0.95,
      geoMatchConfidence: 0.96,
      confirmationStatus: "CONFIRMED",
      clarificationPrompt: isBroadOnly
        ? "समजलं, ही समस्या नांदेडमधील आहे. नेमक्या कोणत्या भागात, वॉर्डमध्ये किंवा गल्लीत ही समस्या आहे?"
        : null,
    };
  }

  // 2. Landmark reference check (e.g., "त्या हॉस्पिटलच्या बाजूला", "शाळेजवळ")
  const lmMatch = text.match(LANDMARK_CUE_RE);
  if (lmMatch) {
    const cue = lmMatch[1] ?? lmMatch[0];
    const isHospital = /हॉस्पिटल|दवाखान|अस्पताल|hospital/i.test(cue);
    const isSchool = /शाळ|स्कूल|school/i.test(cue);
    return {
      originalSpokenText: text,
      extractedCandidate: lmMatch[0].trim(),
      canonicalGeoId: null,
      canonicalName: null,
      taluka: null,
      wardCode: null,
      geoLevel: null,
      matchingMethod: "landmark_cue",
      entityDetectionConfidence: 0.85,
      geoMatchConfidence: 0,
      confirmationStatus: "LANDMARK_REFERENCE",
      clarificationPrompt: isHospital
        ? "समजलं, हॉस्पिटलजवळ ही समस्या आहे. त्या हॉस्पिटलचं नाव किंवा परिसर सांगाल का?"
        : isSchool
          ? "समजलं, शाळेजवळ ही समस्या आहे. त्या शाळेचं नाव किंवा परिसर सांगाल का?"
          : "तुम्ही जवळच्या ठिकाणाचा उल्लेख केला आहे. कृपया त्या ठिकाणाचं नाव किंवा परिसर सांगाल का?",
    };
  }

  // 3. Phonetic / fuzzy match (never auto-confirms — requires citizen confirmation)
  let bestFuzzy: { entry: VerifiedGeoEntry; candidate: string; score: number } | null = null;
  for (const cand of ngrams) {
    if (cand.length < 4) continue;
    const lowerCand = cand.toLowerCase();
    for (const entry of VERIFIED_NANDED_GEO_DICTIONARY) {
      for (const alias of entry.aliases) {
        if (Math.abs(alias.length - lowerCand.length) > 3) continue;
        const score = similarity(lowerCand, alias.toLowerCase());
        if (score >= 0.72 && (!bestFuzzy || score > bestFuzzy.score)) {
          bestFuzzy = { entry, candidate: cand, score };
        }
      }
    }
  }

  if (bestFuzzy) {
    return {
      originalSpokenText: text,
      extractedCandidate: bestFuzzy.candidate,
      canonicalGeoId: bestFuzzy.entry.canonicalGeoId,
      canonicalName: bestFuzzy.entry.canonicalName,
      taluka: bestFuzzy.entry.taluka,
      wardCode: bestFuzzy.entry.wardCode ?? null,
      geoLevel: bestFuzzy.entry.geoLevel,
      matchingMethod: "phonetic_fuzzy",
      entityDetectionConfidence: 0.72,
      geoMatchConfidence: Number(bestFuzzy.score.toFixed(2)),
      confirmationStatus: "NEEDS_CONFIRMATION",
      clarificationPrompt: `तुम्हाला "${bestFuzzy.entry.canonicalName}" (${bestFuzzy.entry.taluka}) म्हणायचे आहे का?`,
    };
  }

  return baseNone;
}

const EXPLICIT_LOCALITY_PHRASE_RE =
  /(?:एरिया\s*(?:चे|चं)?\s*नाव\s+([^\s,.!?।]+)|([^\s,.!?।]+)\s+(?:मध्ये\s+आहे|परिसरात|भागात|गावात))/u;

const TALUKA_PHRASE_RE = /([^\s,.!?।]+)\s+(?:तालुका|taluka)/iu;

const NAMED_LANDMARK_RE =
  /((?:नांदेड\s+)?पंचायत\s*समिती|एसजीएस\s*कॉलेज|sgs\s*college|sggs\s*college|ग्रामपंचायत|रेल्वे\s*स्टेशन|[a-zA-Z\u0900-\u097F]+\s+(?:कॉलेज|college|शाळा|school|हॉस्पिटल|hospital|मंदिर|स्टेशन))\s*(?:कडे|जवळ|बाजूला|समोर|near|beside)?/giu;

/**
 * Extracts structured location entities (district, taluka, locality, landmarks)
 * without discarding unverified citizen-supplied place names.
 */
export function extractLocationEntities(rawText: string): ExtractedLocationEntities {
  const text = rawText.normalize("NFC").trim();
  const geo = resolveNandedLocation(text);

  let district: string | null = geo.geoLevel === "DISTRICT" ? geo.canonicalName : null;
  let taluka: string | null = geo.taluka;
  let locality: string | null =
    geo.confirmationStatus === "CONFIRMED" && geo.geoLevel !== "DISTRICT" && geo.geoLevel !== "TALUKA"
      ? geo.canonicalName
      : null;

  // Check explicit taluka phrase ("नांदेड तालुका")
  const tMatch = text.match(TALUKA_PHRASE_RE);
  if (tMatch?.[1]) {
    const tRes = resolveNandedLocation(tMatch[1]);
    if (tRes.taluka) taluka = tRes.taluka;
    if (tRes.canonicalName === "Nanded") district = "Nanded";
  }

  // Extract landmarks separately (preserve all distinct mentions)
  const landmarks: string[] = [];
  for (const m of text.matchAll(NAMED_LANDMARK_RE)) {
    const lm = m[1]?.trim();
    if (lm && !landmarks.some((x) => x.toLowerCase() === lm.toLowerCase())) {
      landmarks.push(lm);
    }
  }
  if (landmarks.length === 0 && geo.confirmationStatus === "LANDMARK_REFERENCE" && geo.extractedCandidate) {
    landmarks.push(geo.extractedCandidate);
  }

  // Preserve explicit unverified locality candidate if not a stop-word and not a landmark
  if (!locality && landmarks.length === 0) {
    const expMatch = text.match(EXPLICIT_LOCALITY_PHRASE_RE);
    const cand = stripIndicLocativeSuffix((expMatch?.[1] || expMatch?.[2] || "").trim());
    if (
      cand &&
      cand.length >= 3 &&
      !NON_LOCATION_CONVERSATIONAL_TOKENS.has(cand.toLowerCase()) &&
      !NON_LOCATION_CONVERSATIONAL_TOKENS.has(cand)
    ) {
      locality = cand;
    }
  }

  return {
    district,
    taluka,
    locality,
    landmarks,
    rawText: text,
    verified: geo.confirmationStatus === "CONFIRMED",
    confirmationStatus:
      geo.confirmationStatus === "CONFIRMED"
        ? "confirmed"
        : locality || landmarks.length > 0
          ? "candidate"
          : "pending",
  };
}
