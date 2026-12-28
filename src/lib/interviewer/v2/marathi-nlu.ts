export type GrievanceCategoryV2 =
  | "road_damage"
  | "water_supply"
  | "streetlight"
  | "drainage"
  | "garbage";

export type RoadSubtype =
  | "potholes"
  | "broken_road"
  | "incomplete_construction"
  | "damaged_footpath"
  | "road_waterlogging"
  | "road_cleanliness"
  | "traffic_obstruction"
  | "general_road";

export interface MarathiNluResult {
  normalizedText: string;
  category: GrievanceCategoryV2 | null;
  subtype: string | null;
  confidence: number;
  isImpactOnly: boolean;
  isSubtypeCorrection: boolean;
  negatedPotholes: boolean;
  matchedSignals: string[];
}

const ROAD_NOUN_RE =
  /\b(?:road|roads|pothole|potholes|khadde|khadda|gaddhe|sadak|rasta|footpath)\b|रस्ता|रस्ते|रस्त्यात|रस्त्यावर|रस्त्याची|रस्त्याचा|रस्त्याचे|रस्त्यामध्ये|राष्ट्रात|रोड|रोडवर|रोडची|खड्डे|खड्डा|खड्ड्यात|फूटपाथ/i;

const POTHOLES_RE = /\b(?:pothole|potholes|khadde|khadda|gaddhe)\b|खड्डे|खड्डा|खड्ड्यात|मोठमोठे खड्डे/i;
const NEGATED_POTHOLES_RE =
  /(?:खड्डे\s+नाहीत|खड्डे\s+नाही|पण\s+खड्डे\s+नाहीत|no\s+potholes|not\s+potholes)/i;
const WATERLOGGING_ON_ROAD_RE =
  /(?:रस्त्यावर\s+पाणी\s+साच|रोडवर\s+पाणी\s+साच|पाणी\s+साचत|waterlogging|water\s+logging)/i;
const INCOMPLETE_ROAD_RE =
  /(?:बनवलेलाच\s+नीट\s+नाही|अर्धवट\s+रस्ता|incomplete\s+road|unfinished\s+road)/i;
const FOOTPATH_RE = /(?:फूटपाथ|footpath|चालायला\s+जागा\s+नाही)/i;
const ROAD_QUALITY_ISSUE_RE =
  /(?:खराब|तुटला|तुटले|बरोबर\s+नाही|चांगली\s+नाही|अवस्था\s+(?:खूप\s+)?खराब|हालत\s+खराब|साफ\s+नाही|सुविधा\s+(?:बरोबर|चांगली)\s+नाही|प्रॉब्लेम|प्रॉब्लम|problem|issue|bad|broken|damaged|kharab|kharaab)/i;

const ROAD_IMPACT_RE =
  /(?:गाडी\s+(?:घेऊन\s+जाताना|चालवताना)\s+(?:खूप\s+)?(?:त्रास|कसरत)|vehicle|two-?wheeler|commute|driving\s+difficulty)/i;

const DRAINAGE_RE =
  /\b(?:drain|drainage|sewage|naali|nali|gatar|gutter)\b|नाली|नालीचं|नालीचे|गटार|गटाराचं|ड्रेनेज/i;
const WATER_RE =
  /\b(?:water|paani|pani|pipe(?:line)?|tap)\b|पाणी|पाण्याच्या|पाण्याचा|पानी|नळाला/i;
const STREETLIGHT_RE =
  /\b(?:streetlight|street\s+light|light|pole|lamp)\b|स्ट्रीट\s*लाईट|पथदिवा|दिवा|लाईट|पोल/i;
const GARBAGE_RE =
  /\b(?:garbage|waste|trash|kachra|kuda)\b|कचरा|कचराकुंडी/i;

/**
 * Normalizes colloquial Nanded Marathi spacing/orthography variations
 * without altering semantic meaning.
 */
export function normalizeColloquialMarathi(rawText: string): string {
  return rawText
    .normalize("NFC")
    .replace(/रस्त्या\s+ची/g, "रस्त्याची")
    .replace(/रस्त्या\s+चा/g, "रस्त्याचा")
    .replace(/रस्त्या\s+वर/g, "रस्त्यावर")
    .replace(/एरिया\s+मध्ये/g, "एरियामध्ये")
    .replace(/एरिया\s+त/g, "एरियात")
    .replace(/पाणी\s+सप्लाय/g, "पाणीसप्लाय")
    .replace(/\s{2,}/g, " ")
    .trim();
}

export function analyzeMarathiColloquialNlu(
  rawText: string,
  previousCategory: string | null = null
): MarathiNluResult {
  const normalizedText = normalizeColloquialMarathi(rawText);
  const signals: string[] = [];

  const negatedPotholes = NEGATED_POTHOLES_RE.test(normalizedText);
  const hasWaterloggingOnRoad = WATERLOGGING_ON_ROAD_RE.test(normalizedText);
  const hasPotholes = POTHOLES_RE.test(normalizedText) && !negatedPotholes;
  const hasRoadNoun = ROAD_NOUN_RE.test(normalizedText);
  const hasRoadQuality = ROAD_QUALITY_ISSUE_RE.test(normalizedText);
  const hasRoadImpact = ROAD_IMPACT_RE.test(normalizedText);

  // 1. Subtype correction (e.g., "नाही, खड्डे नाहीत. रस्त्यावर पाणी साचतं.")
  if (hasWaterloggingOnRoad) {
    signals.push("road_waterlogging");
    return {
      normalizedText,
      category: "road_damage",
      subtype: "road_waterlogging",
      confidence: 0.93,
      isImpactOnly: false,
      isSubtypeCorrection: negatedPotholes || previousCategory === "road_damage",
      negatedPotholes,
      matchedSignals: signals,
    };
  }

  // 2. Impact-only statement when road_damage context is already active
  if (hasRoadImpact && !hasPotholes && (!hasRoadNoun || previousCategory === "road_damage")) {
    signals.push("road_impact");
    return {
      normalizedText,
      category: "road_damage",
      subtype: null,
      confidence: 0.88,
      isImpactOnly: true,
      isSubtypeCorrection: false,
      negatedPotholes,
      matchedSignals: signals,
    };
  }

  // 3. Explicit road infrastructure complaints (including ASR homophone "राष्ट्रात" + "खड्डे" or "कट्टी")
  const hasAsrRoadNoise = /राष्ट्रात|कट्टी/.test(normalizedText);
  if (hasPotholes || (hasRoadNoun && (hasRoadQuality || INCOMPLETE_ROAD_RE.test(normalizedText) || FOOTPATH_RE.test(normalizedText) || /कट्टी/.test(normalizedText)))) {
    let subtype: RoadSubtype = "general_road";
    if (hasPotholes) {
      subtype = "potholes";
      signals.push("potholes");
    } else if (INCOMPLETE_ROAD_RE.test(normalizedText)) {
      subtype = "incomplete_construction";
      signals.push("incomplete_construction");
    } else if (FOOTPATH_RE.test(normalizedText)) {
      subtype = "damaged_footpath";
      signals.push("damaged_footpath");
    } else if (negatedPotholes) {
      subtype = "broken_road";
      signals.push("broken_road_not_potholes");
    } else {
      signals.push("general_road");
    }
    if (hasAsrRoadNoise) signals.push("asr_phonetic_variant");
    return {
      normalizedText,
      category: "road_damage",
      subtype,
      confidence: hasAsrRoadNoise && !hasPotholes ? 0.62 : hasPotholes ? 0.95 : 0.9,
      isImpactOnly: false,
      isSubtypeCorrection: false,
      negatedPotholes,
      matchedSignals: signals,
    };
  }

  // 4. Drainage BEFORE Water Supply (e.g., "नालीचं पाणी रोडवर येतंय" -> drainage, not water_supply)
  if (DRAINAGE_RE.test(normalizedText)) {
    signals.push("drainage");
    return {
      normalizedText,
      category: "drainage",
      subtype: "drain_overflow_or_blockage",
      confidence: 0.92,
      isImpactOnly: false,
      isSubtypeCorrection: false,
      negatedPotholes: false,
      matchedSignals: signals,
    };
  }

  // 5. Water Supply
  if (WATER_RE.test(normalizedText)) {
    signals.push("water_supply");
    return {
      normalizedText,
      category: "water_supply",
      subtype: /नाही|not coming|band/i.test(normalizedText) ? "no_supply" : null,
      confidence: 0.9,
      isImpactOnly: false,
      isSubtypeCorrection: false,
      negatedPotholes: false,
      matchedSignals: signals,
    };
  }

  // 6. Streetlight
  if (STREETLIGHT_RE.test(normalizedText)) {
    signals.push("streetlight");
    return {
      normalizedText,
      category: "streetlight",
      subtype: "light_not_working",
      confidence: 0.9,
      isImpactOnly: false,
      isSubtypeCorrection: false,
      negatedPotholes: false,
      matchedSignals: signals,
    };
  }

  // 7. Garbage
  if (GARBAGE_RE.test(normalizedText)) {
    signals.push("garbage");
    return {
      normalizedText,
      category: "garbage",
      subtype: "uncollected_garbage",
      confidence: 0.9,
      isImpactOnly: false,
      isSubtypeCorrection: false,
      negatedPotholes: false,
      matchedSignals: signals,
    };
  }

  return {
    normalizedText,
    category: null,
    subtype: null,
    confidence: 0,
    isImpactOnly: false,
    isSubtypeCorrection: false,
    negatedPotholes,
    matchedSignals: signals,
  };
}
