import type { InterviewLanguage, InterviewMessage, InterviewSlots, LocationMemory } from "../types";
import { normalizeDisfluentTranscript } from "./disfluency-normalizer";
import { analyzeMarathiColloquialNlu } from "./marathi-nlu";
import {
  extractLocationEntities,
  resolveNandedLocation,
  type ExtractedLocationEntities,
  type LocationProvenance,
} from "./nanded-geo-resolver";
import { analyzeCitizenUtteranceV2 } from "./v2-conversation";

export type DynamicNextAction =
  | "clarify_problem"
  | "clarify_location"
  | "ask_duration"
  | "ask_frequency"
  | "ask_impact"
  | "identify_department"
  | "handle_multiple_grievances"
  | "confirm_information"
  | "handle_unrelated_question"
  | "recover_transcription"
  | "review_complaint"
  | "submit_after_confirmation";

export interface DynamicDecisionOutput {
  intent: string;
  grievance_identified: boolean;
  grievance_category: string | null;
  identified_grievances: string[];
  confirmed_information: {
    problem_description: string | null;
    location: string | null;
    landmark: string | null;
    duration: string | null;
    incident_date: string | null;
    urgency: string | null;
  };
  uncertain_information: string[];
  missing_information: string[];
  speech_completeness: "complete" | "incomplete" | "ambiguous";
  transcription_confidence: number | null;
  clarification_required: boolean;
  next_action: DynamicNextAction;
  next_question: string;
  conversation_complete: boolean;
  grievance_subtype?: string | null;
  impact_noted?: string | null;
  location_provenance?: LocationProvenance | null;
  updated_location_memory?: LocationMemory;
  next_stage_key?: string;
  diagnostics?: {
    activeVersion: "v2";
    activeNlu: string;
    normalizedText: string;
    detectedLanguage: InterviewLanguage;
    detectedIntent: string;
    intentConfidence: number;
    confidenceThreshold: number;
    subtype: string | null;
    confirmedFields: string[];
    missingFields: string[];
    nextAction: DynamicNextAction;
    clarificationReason: string | null;
    responseSource: "deterministic_v2_nlu" | "v2_guard" | "llm";
  };
}

const SPECIFIC_ISSUE_RE =
  /\b(?:no water|not coming|water supply|low pressure|dirty water|contaminated|pipe(?:line)? leak|leakage|overflow(?:ing)?|blocked|clogged|stagnant|pothole|broken road|road damage|damaged|streetlight|street light|not working|lamp off|power cut|sparking|garbage|waste|not collected|overflowing bin|sewage|drainage|road.*(?:kharab|bad)|water supply.*(?:problem|issue))\b|light.*(?:band|off|nahi|बंद|नाही|चालत नाही)|पानी नहीं|कम दबाव|गंदा पानी|रिसाव|गड्ढा|सड़क टूट|स्ट्रीट लाइट|कचरा|नाली जाम|पाणी नाही|पाणी.*येत नाही|पाण्याच्या सप्लाय|पाणी सप्लाय|गळती|खड्डे|खड्डा|रस्ता.*(?:खराब|साफ नाही)|रोड.*(?:खराब|खड्डे)|लाईट बंद|पोल चालत नाही|कचरा.*जमा|नाली जाम|नालीचं पाणी/i;

const VAGUE_AREA_ONLY_RE =
  /^(?:my area (?:has|is)|there is (?:a )?problem in my area|in my area|problem in my area|my locality is bad|i don'?t know how to explain(?: it)?)/i;

const WATER_AMBIGUOUS_RE =
  /^(?:(?:there is\s+)?(?:something wrong with (?:the )?water|water problem|water issue)|there is water\.?|water\.?)[.\s…]*$/i;

const ROAD_INCOMPLETE_RE =
  /\b(road|sadak|rasta|रस्ता|सड़क)\b.*\b(bad|very bad|problem|issue|kharab|खराब)\b/i;

const LIGHT_INCOMPLETE_RE =
  /\b(light|pole|खांब|खंभा)\b.*\b(not working|off|problem|बंद)\b/i;

const ALREADY_TOLD_RE =
  /\b(already told you|i told you|just told you|already said|मैंने पहले ही बताया|मी आधीच सांगितले)\b/i;

const DURATION_EQUIV_RE =
  /\b(\d+\s*(?:day|days|week|weeks|month|months|hour|hours)|yesterday|today|since\s+(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|last\s+\w+)|started\s+on\s+\w+|\w+\s+days?\s+ago)\b|दिन|हफ्ते|महीने|सोमवार|मंगलवार|बुधवार|दिवसां|आठवड्या/i;

export function inferCategoryFromText(text: string): string | null {
  const nlu = analyzeMarathiColloquialNlu(text);
  if (nlu.category) return nlu.category;
  if (/\b(drain|drainage|sewage|naali|nali|gatar|gutter)\b|नाली|गटार/i.test(text)) return "drainage";
  if (/\b(water|pani|paani|pipe|leak)\b|पानी|पाणी/i.test(text)) return "water_supply";
  if (/\b(road|pothole|sadak|rasta)\b|सड़क|गड्ढा|रस्ता|रोड|खड्डे|खड्डा/i.test(text)) return "road_damage";
  if (/\b(streetlight|street light|light|pole|lamp)\b|स्ट्रीट लाइट|पथदिवा|दिवा|लाईट|पोल/i.test(text)) return "streetlight";
  if (/\b(garbage|waste|trash|kachra|kuda)\b|कचरा/i.test(text)) return "garbage";
  return null;
}

export function isGrievanceActuallyIdentified(
  rawText: string,
  slots: InterviewSlots
): boolean {
  const { normalizedText, signals } = normalizeDisfluentTranscript(rawText);
  const nlu = analyzeMarathiColloquialNlu(normalizedText);
  const combined = `${slots.description || ""} ${normalizedText}`.trim();

  if (slots.description && (SPECIFIC_ISSUE_RE.test(slots.description) || analyzeMarathiColloquialNlu(slots.description).category !== null)) {
    return true;
  }
  if (
    VAGUE_AREA_ONLY_RE.test(normalizedText) ||
    WATER_AMBIGUOUS_RE.test(normalizedText) ||
    /^(?:i don'?t know how to explain)/i.test(normalizedText)
  ) {
    return false;
  }
  if (nlu.category !== null && nlu.confidence >= 0.85) {
    return true;
  }
  if (signals.isIncomplete && !SPECIFIC_ISSUE_RE.test(normalizedText)) {
    return false;
  }
  if (ROAD_INCOMPLETE_RE.test(normalizedText) && !/\b(pothole|crack|collapse|waterlog)/i.test(normalizedText)) {
    return false;
  }
  if (LIGHT_INCOMPLETE_RE.test(normalizedText) && !/\b(streetlight|street light)\b/i.test(normalizedText)) {
    return false;
  }
  return SPECIFIC_ISSUE_RE.test(combined);
}

/**
 * Dynamic V2 conversation understanding & completeness analyzer.
 * Never advances to duration or location before an actual civic problem is identified.
 */
export function evaluateDynamicTurnV2(params: {
  rawCitizenText: string;
  language: InterviewLanguage;
  slots: InterviewSlots;
  history: InterviewMessage[];
  transcriptionConfidence?: number | null;
  locationMemory?: LocationMemory;
  askedKeys?: string[];
}): DynamicDecisionOutput {
  const lang: InterviewLanguage =
    params.language === "hi" || params.language === "mr" ? params.language : "en";
  const { normalizedText, signals } = normalizeDisfluentTranscript(params.rawCitizenText);
  const analysis = analyzeCitizenUtteranceV2(params.rawCitizenText, lang);
  const lowConf =
    typeof params.transcriptionConfidence === "number" &&
    params.transcriptionConfidence > 0 &&
    params.transcriptionConfidence < 0.48;

  const previousCategory =
    params.slots.issueType?.trim() ||
    inferCategoryFromText(`${params.slots.description || ""} ${params.history.filter((m) => m.role === "citizen").map((m) => m.text).join(" ")}`) ||
    null;
  const nlu = analyzeMarathiColloquialNlu(normalizedText, previousCategory);

  const geoResolution = resolveNandedLocation(params.rawCitizenText);
  const locEntities: ExtractedLocationEntities = extractLocationEntities(params.rawCitizenText);
  const prevMem: LocationMemory = params.locationMemory ?? {
    district: null,
    taluka: params.slots.taluka || null,
    locality: params.slots.locality || null,
    landmarks: [],
    raw_location_text: [],
    verified_location: Boolean(params.slots.locality),
    location_confirmation_status: params.slots.locality ? "confirmed" : "pending",
  };

  const mergedLandmarks = [...prevMem.landmarks];
  for (const lm of locEntities.landmarks) {
    if (!mergedLandmarks.some((x) => x.toLowerCase() === lm.toLowerCase())) {
      mergedLandmarks.push(lm);
    }
  }
  const mergedRawLoc = [...prevMem.raw_location_text];
  if ((locEntities.locality || locEntities.taluka || locEntities.landmarks.length > 0) && !mergedRawLoc.includes(locEntities.rawText)) {
    mergedRawLoc.push(locEntities.rawText);
  }

  const updatedLocationMemory: LocationMemory = {
    district: locEntities.district ?? prevMem.district,
    taluka: locEntities.taluka ?? prevMem.taluka,
    locality: locEntities.locality ?? prevMem.locality,
    landmarks: mergedLandmarks,
    raw_location_text: mergedRawLoc,
    verified_location: prevMem.verified_location || (locEntities.verified && Boolean(locEntities.locality)),
    location_confirmation_status:
      locEntities.verified && locEntities.locality
        ? "confirmed"
        : prevMem.location_confirmation_status === "confirmed"
          ? "confirmed"
          : locEntities.locality || mergedLandmarks.length > 0
            ? "candidate"
            : prevMem.location_confirmation_status,
  };

  const existingLocation = updatedLocationMemory.locality || params.slots.locality?.trim() || null;
  const hasLocality = Boolean(existingLocation);
  const hasLandmarks = updatedLocationMemory.landmarks.length > 0;
  const hasLocation = hasLocality || hasLandmarks;
  const hasDuration = Boolean(
    params.slots.duration?.trim() ||
      DURATION_EQUIV_RE.test(params.slots.description || "") ||
      DURATION_EQUIV_RE.test(normalizedText)
  );
  const hasImpact = Boolean(params.slots.impact?.trim() || nlu.isImpactOnly);
  const category = nlu.category ?? previousCategory ?? inferCategoryFromText(`${params.slots.description || ""} ${normalizedText}`);
  const subtype = nlu.subtype ?? (params.slots.categoryClues?.trim() || null);
  const isAmbiguousOpening =
    !params.slots.description &&
    !previousCategory &&
    (VAGUE_AREA_ONLY_RE.test(normalizedText) ||
      WATER_AMBIGUOUS_RE.test(normalizedText) ||
      (signals.isIncomplete &&
        ROAD_INCOMPLETE_RE.test(normalizedText) &&
        !/\b(pothole|crack|collapse|waterlog)/i.test(normalizedText)) ||
      (signals.isIncomplete &&
        LIGHT_INCOMPLETE_RE.test(normalizedText) &&
        !/\b(streetlight|street light)\b/i.test(normalizedText)) ||
      /^(?:i don'?t know how to explain)/i.test(normalizedText));
  const identified = isAmbiguousOpening
    ? false
    : isGrievanceActuallyIdentified(params.rawCitizenText, params.slots) || Boolean(nlu.category || previousCategory);

  const missing: string[] = [];
  if (!identified) missing.push("grievance_category", "problem_description");
  if (!hasLocation) missing.push("location");
  if (!hasDuration) missing.push("duration");

  const confirmedFields: string[] = [];
  if (identified) confirmedFields.push("grievance_category", "problem_description");
  if (subtype) confirmedFields.push("grievance_subtype");
  if (hasLocality) confirmedFields.push("locality");
  if (hasLandmarks) confirmedFields.push("landmarks");
  if (updatedLocationMemory.taluka) confirmedFields.push("taluka");
  if (hasDuration) confirmedFields.push("duration");
  if (hasImpact) confirmedFields.push("impact");

  const baseDecision = (
    overrides: Partial<DynamicDecisionOutput> &
      Pick<DynamicDecisionOutput, "next_action" | "next_question" | "clarification_required">
  ): DynamicDecisionOutput => {
    const finalAction = overrides.next_action;
    return {
      intent: overrides.intent ?? (category || analysis.category),
      grievance_identified: overrides.grievance_identified ?? identified,
      grievance_category: category,
      grievance_subtype: subtype,
      impact_noted: nlu.isImpactOnly ? normalizedText : params.slots.impact || null,
      identified_grievances: overrides.identified_grievances ?? (identified && category ? [category] : []),
      confirmed_information: {
        problem_description: identified ? (params.slots.description || nlu.normalizedText) : null,
        location: existingLocation || updatedLocationMemory.landmarks[0] || null,
        landmark: updatedLocationMemory.landmarks.join(", ") || null,
        duration: params.slots.duration || null,
        incident_date: null,
        urgency: params.slots.severity || null,
      },
      uncertain_information: lowConf ? [params.rawCitizenText] : [],
      missing_information: missing,
      speech_completeness:
        signals.isIncomplete ? "incomplete" : !identified ? "ambiguous" : "complete",
      transcription_confidence: params.transcriptionConfidence ?? null,
      conversation_complete: missing.length === 0,
      location_provenance: geoResolution,
      updated_location_memory: updatedLocationMemory,
      diagnostics: {
        activeVersion: "v2",
        activeNlu: "marathi_colloquial_hybrid_v2_3",
        normalizedText: nlu.normalizedText,
        detectedLanguage: lang,
        detectedIntent: overrides.intent ?? (category || analysis.category),
        intentConfidence: nlu.confidence || (identified ? 0.85 : 0.35),
        confidenceThreshold: 0.7,
        subtype,
        confirmedFields,
        missingFields: missing,
        nextAction: finalAction,
        clarificationReason: overrides.clarification_required ? (overrides.intent ?? "clarification") : null,
        responseSource: "deterministic_v2_nlu",
      },
      ...overrides,
    };
  };

  // 1. Low transcription confidence: never guess or invent words
  if (lowConf) {
    return baseDecision({
      intent: "uncertain_transcription",
      grievance_identified: false,
      clarification_required: true,
      next_action: "recover_transcription",
      next_question:
        lang === "hi"
          ? "आवाज़ थोड़ी अस्पष्ट थी। क्या आप कृपया दोबारा बता सकते हैं कि समस्या क्या है?"
          : lang === "mr"
            ? "आवाज थोडा अस्पष्ट होता. कृपया समस्या काय आहे ते पुन्हा सांगाल का?"
            : "I didn't catch that clearly. Could you repeat what the problem is, or type it below?",
    });
  }

  // 2. Unrelated / Emergency / Testing direct replies
  if (analysis.directReply && analysis.category !== "incomplete_fragment") {
    return baseDecision({
      intent: analysis.category,
      clarification_required: true,
      next_action: "handle_unrelated_question",
      next_question: analysis.directReply,
    });
  }

  // 3. Citizen says "I already told you..."
  if (ALREADY_TOLD_RE.test(normalizedText) && params.slots.description) {
    const nextAction: DynamicNextAction = !hasLocation ? "clarify_location" : !hasDuration ? "ask_duration" : "review_complaint";
    const followUp =
      nextAction === "clarify_location"
        ? "Which area or landmark is affected?"
        : nextAction === "ask_duration"
          ? "How long has this been happening?"
          : "Let's review your complaint details.";
    return baseDecision({
      intent: "acknowledge_already_provided",
      grievance_identified: true,
      clarification_required: false,
      next_action: nextAction,
      next_question: `You're right, I have that information. Sorry for repeating myself. ${followUp}`,
    });
  }

  // 4. Incomplete / Ambiguous / Unidentified Grievance Cases (Cases 1–8)
  if (!identified) {
    if (/^i don'?t know how to explain/i.test(normalizedText)) {
      return baseDecision({
        intent: "clarify_problem",
        grievance_identified: false,
        clarification_required: true,
        next_action: "clarify_problem",
        next_question:
          "That's completely fine. You can explain it in your own words. Is the problem related to water, roads, electricity, drainage, garbage or something else?",
      });
    }
    if (/^my area is bad\.?$/i.test(normalizedText)) {
      return baseDecision({
        intent: "clarify_problem",
        grievance_identified: false,
        clarification_required: true,
        next_action: "clarify_problem",
        next_question: "Could you tell me what is causing the problem in your area?",
      });
    }
    if (WATER_AMBIGUOUS_RE.test(normalizedText)) {
      const isSimple = /^there is water\.?$/i.test(normalizedText);
      return baseDecision({
        intent: "clarify_problem",
        grievance_identified: false,
        clarification_required: true,
        next_action: "clarify_problem",
        next_question: isSimple
          ? "Are you reporting a water supply issue, dirty water, leakage or something else?"
          : "Could you tell me what is happening with the water? Is it not coming, is it dirty, or is there a leakage?",
      });
    }
    if (ROAD_INCOMPLETE_RE.test(normalizedText)) {
      return baseDecision({
        intent: "clarify_problem",
        grievance_identified: false,
        clarification_required: true,
        next_action: "clarify_problem",
        next_question:
          "I understand that there's a road problem near your house. Are there potholes, or is the road damaged in another way?",
      });
    }
    if (LIGHT_INCOMPLETE_RE.test(normalizedText)) {
      return baseDecision({
        intent: "clarify_problem",
        grievance_identified: false,
        clarification_required: true,
        next_action: "clarify_problem",
        next_question: "Are you referring to a streetlight that isn't working?",
      });
    }
    return baseDecision({
      intent: "clarify_problem",
      grievance_identified: false,
      clarification_required: true,
      next_action: "clarify_problem",
      next_question:
        lang === "hi"
          ? "कोई बात नहीं, आराम से बताएं। आपके इलाके में किस तरह की समस्या हो रही है?"
          : lang === "mr"
            ? "काळजी करू नका, सावकाश सांगा. तुमच्या भागात नेमकी कोणती समस्या आहे?"
            : "That's okay, take your time. What kind of problem are you facing in your area?",
    });
  }

  // 5. Grievance IS identified -> ASR phonetic confirmation if uncertain (e.g. "रस्त्यामध्ये किती कट्टी आहे")
  if (nlu.matchedSignals.includes("asr_phonetic_variant") && nlu.confidence < 0.7 && !params.slots.description) {
    return baseDecision({
      intent: "confirm_asr_interpretation",
      grievance_identified: true,
      clarification_required: true,
      next_action: "confirm_information",
      next_stage_key: "grievance_confirmation",
      next_question: "तुम्ही रस्त्यावर खड्डे असल्याबद्दल सांगत आहात का?",
    });
  }

  // 6. Conflicting / multiple landmarks check (ask which one is closest)
  if (updatedLocationMemory.landmarks.length >= 2 && locEntities.landmarks.length > 0 && !(params.askedKeys ?? []).includes("landmark_disambiguate")) {
    const lms = updatedLocationMemory.landmarks.slice(-2).join(" की ");
    return baseDecision({
      intent: "disambiguate_landmarks",
      grievance_identified: true,
      clarification_required: true,
      next_action: "clarify_location",
      next_stage_key: "landmark_disambiguate",
      next_question: `तुम्ही ${lms} असा उल्लेख केला आहे. यापैकी नेमकं कोणत्या ठिकाणाच्या सर्वात जवळ ही समस्या आहे?`,
    });
  }

  // 7. Landmark / fuzzy / broad Nanded prompt ONLY when locality is not yet captured
  if (
    !hasLocality &&
    !hasLandmarks &&
    (geoResolution.confirmationStatus === "NEEDS_CONFIRMATION" ||
      (geoResolution.confirmationStatus === "CONFIRMED" && geoResolution.geoLevel === "DISTRICT")) &&
    geoResolution.clarificationPrompt
  ) {
    return baseDecision({
      intent: "clarify_location",
      grievance_identified: true,
      clarification_required: true,
      next_action: "clarify_location",
      next_stage_key: "location",
      next_question: geoResolution.clarificationPrompt,
    });
  }

  // 8. Locality collection (ONLY if neither locality nor landmarks captured yet)
  if (!hasLocality && !hasLandmarks) {
    let promptText = "Which area or landmark is affected?";
    if (lang === "mr") {
      if (nlu.isSubtypeCorrection && subtype === "road_waterlogging") {
        promptText = "ठीक आहे, मी नोंद बदलली — रस्त्यावर पाणी साचण्याची समस्या आहे. ही समस्या कोणत्या भागात आहे?";
      } else if (nlu.isImpactOnly) {
        promptText = "समजलं, गाडी घेऊन जाताना खूप त्रास होतोय. हा रस्ता कोणत्या परिसरात किंवा भागात आहे?";
      } else if (category === "road_damage" && subtype === "potholes") {
        promptText = "अच्छा, समजलं. तुमच्या भागातील रस्त्यावर खड्डे आहेत. कोणत्या परिसरात ही समस्या आहे?";
      } else if (category === "road_damage" && nlu.negatedPotholes) {
        promptText = "समजलं, रस्त्यावर खड्डे नाहीत पण रस्ता खराब आहे. नेमकी कोणती अडचण आहे आणि हा रस्ता कोणत्या भागात आहे?";
      } else if (category === "road_damage") {
        promptText = "ठीक आहे, म्हणजे रस्त्याची अवस्था खराब आहे. तिथे मोठे खड्डे आहेत का, की हा रस्ता कोणत्या भागात आहे ते सांगाल का?";
      } else {
        promptText = "समजलं. ही समस्या कोणत्या भागात, गल्लीत किंवा गावात आहे?";
      }
    } else if (lang === "hi") {
      promptText = "समझ गई। यह समस्या किस इलाके, मोहल्ले या गांव में हो रही है?";
    }
    return baseDecision({
      intent: nlu.isSubtypeCorrection ? "correct_subtype" : nlu.isImpactOnly ? "provide_impact" : "provide_grievance_information",
      grievance_identified: true,
      clarification_required: false,
      next_action: "clarify_location",
      next_stage_key: "location",
      next_question: promptText,
    });
  }

  // 9. Landmark collection (optional single turn after locality is captured, never repeating locality!)
  const asked = new Set(params.askedKeys ?? []);
  if (hasLocality && !hasLandmarks && !asked.has("landmark") && !hasDuration) {
    return baseDecision({
      intent: "ask_landmark",
      grievance_identified: true,
      clarification_required: false,
      next_action: "clarify_location",
      next_stage_key: "landmark",
      next_question:
        lang === "mr"
          ? `ठीक आहे, ${existingLocation} परिसरात. तिथे एखादं जवळचं ठिकाण किंवा ओळखीची खूण सांगू शकाल का?`
          : lang === "hi"
            ? `ठीक है, ${existingLocation} क्षेत्र में। क्या आप पास का कोई प्रसिद्ध स्थान या लैंडमार्क बता सकते हैं?`
            : `Got it, in ${existingLocation}. Could you share a nearby landmark if any?`,
    });
  }

  // 10. Duration collection
  if (!hasDuration) {
    const locSummary = [existingLocation, updatedLocationMemory.landmarks[0]].filter(Boolean).join("मधील ") || existingLocation || updatedLocationMemory.landmarks[0] || "";
    return baseDecision({
      intent: "ask_duration",
      grievance_identified: true,
      clarification_required: false,
      next_action: "ask_duration",
      next_stage_key: "duration",
      next_question:
        lang === "hi"
          ? `${locSummary ? `${locSummary} में ` : ""}यह समस्या कितने दिनों से हो रही है?`
          : lang === "mr"
            ? `${locSummary ? `समजलं, ${locSummary} जवळ समस्या आहे. ` : "समजलं. "}ही समस्या किती दिवसांपासून आहे?`
            : "How long has this problem been happening?",
    });
  }

  // 11. Impact collection (optional single turn)
  if (!hasImpact && !asked.has("impact")) {
    return baseDecision({
      intent: "ask_impact",
      grievance_identified: true,
      clarification_required: false,
      next_action: "ask_impact",
      next_stage_key: "impact",
      next_question:
        lang === "mr"
          ? "ठीक आहे. यामुळे वाहनचालकांना किंवा नागरिकांना काही त्रास होत आहे का?"
          : lang === "hi"
            ? "ठीक है। क्या इससे आने-जाने वालों या नागरिकों को कोई परेशानी हो रही है?"
            : "Understood. Is this causing difficulty for commuters or residents?",
    });
  }

  return baseDecision({
    intent: "complete",
    grievance_identified: true,
    clarification_required: false,
    next_action: "review_complaint",
    next_stage_key: "completed",
    next_question:
      lang === "hi"
        ? "धन्यवाद, मैंने सभी मुख्य विवरण दर्ज कर लिए हैं। कृपया समीक्षा कर पुष्टि करें।"
        : lang === "mr"
          ? "धन्यवाद, मी सर्व महत्त्वाचे तपशील नोंदवले आहेत. कृपया तपासून पुष्टी करा."
          : "Thank you, I have all the details needed. Please review and confirm your complaint draft.",
    conversation_complete: true,
  });
}

export function validateDynamicDecisionOutput(raw: unknown): DynamicDecisionOutput | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  if (typeof o.grievance_identified !== "boolean") return null;
  if (typeof o.next_question !== "string" || !o.next_question.trim()) return null;
  if (typeof o.next_action !== "string") return null;
  // Never allow duration/location if grievance is not identified
  if (!o.grievance_identified && (o.next_action === "ask_duration" || o.next_action === "clarify_location")) {
    return null;
  }
  return raw as DynamicDecisionOutput;
}
