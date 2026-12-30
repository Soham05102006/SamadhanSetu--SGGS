import crypto from "node:crypto";
import { getDb } from "@/lib/db";
import { createConfirmedGrievance } from "@/lib/grievance-service";
import { previewTriage, SAMPLE_TALUKAS } from "@/lib/triage";
import {
  callStructuredOpenSourceLlm,
  inferQuestionTargetField,
  isSemanticallyRepeatedQuestion,
} from "./conversation-planner";
import { evaluateDomainGuard } from "./domain-guard";
import { findSimilarApprovedExamples } from "./learning-service";
import { isInterviewerV2Enabled } from "./v2/config";
import { evaluateDynamicTurnV2 } from "./v2/dynamic-engine";
import { resolveNandedLocation } from "./v2/nanded-geo-resolver";
import { analyzeCitizenUtteranceV2 } from "./v2/v2-conversation";
import type {
  GrievanceDraft,
  InterviewLanguage,
  InterviewMessage,
  InterviewSessionState,
  InterviewSlots,
} from "./types";

const PROMPTS: Record<InterviewLanguage, Record<string, string>> = {
  en: {
    greeting:
      "Namaste! Welcome to Samadhan Setu. Please tell me what civic problem you are experiencing.",
    farm_problem_probe:
      "I understand. What exact problem are you facing at that location?",
    clarify_problem:
      "Could you clarify whether you are referring to water supply, road damage, drainage, garbage, streetlight, or another public facility?",
    farm_water_source:
      "I understand. Is this water shortage related to public water supply or canal irrigation, or is it your private irrigation system?",
    private_out_of_scope:
      "Thank you for clarifying. Private irrigation or personal property issues fall outside Samadhan Setu's public civic infrastructure scope, so I cannot register this as a municipal complaint. Do you have any public-service grievance to report?",
    water_nature:
      "Is the water supply completely unavailable, is the pressure very low, or is there a pipeline leak or quality issue?",
    streetlight_scope:
      "Is only one streetlight near your house not working, or are multiple streetlights in your locality affected?",
    drainage_nature:
      "Is the drain blocked and overflowing onto the road, or is wastewater stagnating near houses?",
    road_nature:
      "Is it a pothole, broken road surface, or waterlogging causing traffic or pedestrian safety risk?",
    garbage_nature:
      "Has garbage collection completely stopped, or is waste overflowing outside the collection point?",
    affectedPeople_farm:
      "Are other farmers or households in your area also facing this same canal water shortage?",
    affectedPeople:
      "Is this problem affecting only your household, or your entire street or locality?",
    duration: "How long has this problem been happening?",
    location:
      "Which village, taluka, ward, or locality is this issue happening in?",
    severity:
      "How severe is the impact on daily life, or is there any immediate safety risk?",
    ask_evidence:
      "Thank you. I have noted your details. Would you like to attach a photograph of this problem using the Evidence button, or say no/skip to review your draft?",
    completed:
      "Thank you. I have prepared your structured complaint draft for review and confirmation.",
  },
  hi: {
    greeting:
      "नमस्ते! समाधान सेतु में आपका स्वागत है। कृपया बताएं कि आपको किस नागरिक समस्या का सामना करना पड़ रहा है।",
    farm_problem_probe:
      "समझ गई। वहां आपको ठीक किस समस्या का सामना करना पड़ रहा है?",
    clarify_problem:
      "कृपया स्पष्ट करें कि क्या आपकी समस्या पानी, सड़क, नाली, कचरा, स्ट्रीट लाइट या किसी अन्य सार्वजनिक सुविधा से जुड़ी है?",
    farm_water_source:
      "समझ गई। क्या यह समस्या सार्वजनिक पानी की आपूर्ति या नहर के पानी से जुड़ी है, या आपकी निजी सिंचाई व्यवस्था से?",
    private_out_of_scope:
      "स्पष्ट करने के लिए धन्यवाद। निजी सिंचाई या व्यक्तिगत संपत्ति के मुद्दे समाधान सेतु की सार्वजनिक नागरिक सेवा सीमा से बाहर हैं। क्या आपके पास कोई सार्वजनिक समस्या है?",
    water_nature:
      "क्या पानी की आपूर्ति पूरी तरह बंद है, दबाव बहुत कम है, या पाइपलाइन में रिसाव की समस्या है?",
    streetlight_scope:
      "क्या केवल एक स्ट्रीट लाइट बंद है, या आपके पूरे इलाके की लाइटें प्रभावित हैं?",
    drainage_nature:
      "क्या नाली जाम होकर सड़क पर बह रही है, या घरों के पास गंदा पानी जमा हो रहा है?",
    road_nature:
      "क्या सड़क पर गड्ढे हैं, सड़क टूट गई है, या पानी भरने से यातायात/पैदल चलने वालों को खतरा है?",
    garbage_nature:
      "क्या कचरा संग्रहण पूरी तरह बंद है, या कचरा संग्रहण बिंदु के बाहर फैल रहा है?",
    affectedPeople_farm:
      "क्या आपके क्षेत्र के अन्य किसानों को भी यही नहर के पानी की समस्या हो रही है?",
    affectedPeople:
      "क्या यह समस्या केवल आपके घर तक सीमित है, या पूरे मोहल्ले और आसपास के लोगों को प्रभावित कर रही है?",
    duration: "यह समस्या कितने दिनों से हो रही है?",
    location:
      "यह समस्या किस गांव, तालुका, वार्ड या मोहल्ले में हो रही है?",
    severity:
      "दैनिक जीवन पर इसका कितना असर पड़ रहा है, या क्या कोई तत्काल सुरक्षा खतरा है?",
    ask_evidence:
      "धन्यवाद। मैंने आपकी जानकारी दर्ज कर ली है। क्या आप इस समस्या की कोई फोटो जोड़ना चाहते हैं (नीचे Evidence बटन का उपयोग करें), या समीक्षा के लिए आगे बढ़ें?",
    completed:
      "धन्यवाद। मैंने आपकी शिकायत का मसौदा समीक्षा और पुष्टि के लिए तैयार कर दिया है।",
  },
  mr: {
    greeting:
      "नमस्कार! तुम्हाला कोणती नागरी समस्या येत आहे?",
    farm_problem_probe:
      "समजलं. तुमच्या शेतामध्ये नेमकी कोणती समस्या येत आहे?",
    clarify_problem:
      "कृपया स्पष्ट करा की तुमची समस्या पाणीपुरवठा, रस्ता, गटार, कचरा, पथदिवा किंवा इतर कोणत्या सार्वजनिक सुविधेशी संबंधित आहे?",
    farm_water_source:
      "ही समस्या सार्वजनिक पाणीपुरवठा किंवा कालव्याच्या पाण्याशी संबंधित आहे, की तुमच्या वैयक्तिक सिंचन व्यवस्थेशी?",
    private_out_of_scope:
      "माहितीबद्दल धन्यवाद. वैयक्तिक सिंचन किंवा खाजगी मालमत्तेच्या तक्रारी समाधान सेतूच्या सार्वजनिक नागरी सेवा कार्यकक्षेबाहेर आहेत, त्यामुळे ही नगरपालिका/सार्वजनिक तक्रार म्हणून नोंदवता येणार नाही. तुम्हाला इतर काही सार्वजनिक समस्या नोंदवायची आहे का?",
    water_nature:
      "पाणीपुरवठा पूर्णपणे बंद आहे का, दाब कमी आहे, की पाईपलाईन गळतीची समस्या आहे?",
    streetlight_scope:
      "तुमच्या घरापाशी फक्त एकच स्ट्रीट लाईट बंद आहे का, की संपूर्ण परिसरातील दिवे बंद आहेत?",
    drainage_nature:
      "गटार तुंबून रस्त्यावर वाहत आहे का, की घरांजवळ सांडपाणी साचले आहे?",
    road_nature:
      "रस्त्यावर मोठे खड्डे पडले आहेत, रस्ता खचला आहे, की वाहतुकीला/पादचाऱ्यांना धोका निर्माण झाला आहे?",
    garbage_nature:
      "कचरा गाडी पूर्णपणे बंद आहे का, की कचराकुंडीबाहेर कचरा पसरत आहे?",
    affectedPeople_farm:
      "तुमच्या भागातील इतर शेतकऱ्यांनाही हीच समस्या येत आहे का?",
    affectedPeople:
      "ही समस्या फक्त तुमच्या घरापुरती आहे का, की संपूर्ण गल्ली किंवा परिसरावर परिणाम होत आहे?",
    duration: "ही समस्या किती दिवसांपासून सुरू आहे?",
    location:
      "ही समस्या कोणत्या गावात किंवा परिसरात आहे?",
    severity:
      "दैनंदिन जीवनावर याचा किती परिणाम होत आहे, किंवा तातडीचा सुरक्षिततेचा धोका आहे का?",
    ask_evidence:
      "धन्यवाद. मी तुमची माहिती नोंदवली आहे. तुम्हाला या पाण्याच्या समस्येचा फोटो जोडायचा आहे का?",
    completed:
      "धन्यवाद. मी तुमच्या तक्रारीचा मसुदा तपासणीसाठी तयार केला आहे.",
  },
};

function createEmptySlots(): InterviewSlots {
  return {
    description: "",
    issueType: "",
    categoryClues: "",
    waterSource: "",
    publicOrPrivate: "unknown",
    taluka: "",
    locality: "",
    duration: "",
    severity: "",
    affectedPeople: "",
    impact: "",
    previousComplaints: "",
    evidenceNote: "",
  };
}

function createDraft(index: number, description = ""): GrievanceDraft {
  return {
    draftId: `DRF-${index + 1}-${crypto.randomUUID().slice(0, 4).toUpperCase()}`,
    title: description ? description.slice(0, 60) : `Grievance #${index + 1}`,
    slots: { ...createEmptySlots(), description },
    askedKeys: [],
    skippedKeys: [],
    triage: null,
    completionPct: description ? 20 : 10,
    missingFields: [
      "Problem description",
      "Taluka / Locality",
      "Duration",
      "Affected scope",
    ],
    status: "COLLECTING",
  };
}

const SKIP_PATTERNS = [
  "skip",
  "no",
  "nahi",
  "naahi",
  "don't know",
  "dont know",
  "not sure",
  "no idea",
  "नहीं",
  "नाही",
  "स्किप",
  "छोड़ें",
  "पुढे",
  "माहीत नाही",
];

function isSkipOrNo(text: string): boolean {
  const lower = text.trim().toLowerCase();
  return SKIP_PATTERNS.some((p) => lower === p || lower.startsWith(`${p} `));
}

function isCorrectionText(text: string): boolean {
  return /(?:actually|sorry|correction|not\s+\d+|instead|change\s+to|नहीं|गलत|माफ|बदल|नाही|चुकून)/i.test(
    text
  );
}

const TOPIC_BUCKETS: Array<{ name: string; regex: RegExp }> = [
  { name: "water", regex: /(?:water|paani|pani|pipe|tap|पाणी|पानी|पाईप)/i },
  { name: "streetlight", regex: /(?:streetlight|street light|lamp|diva|light|bijli|लाइट|पथदिवे)/i },
  { name: "garbage", regex: /(?:garbage|waste|kachra|kuda|dump|कचरा|कूड़ा)/i },
  { name: "drainage", regex: /(?:drain|drainage|naali|nali|gatar|gutter|sewage|नाली|गटार|ड्रेनेज)/i },
  { name: "road", regex: /(?:road|sadak|rasta|pothole|gaddha|khadda|रस्ता|सड़क|गड्ढा|खड्डा)/i },
];

function splitMultipleGrievances(text: string): string[] {
  const clauses = text
    .split(/\s*(?:,?\s*\band\s+(?:also\s+)?|\band\b|\balso\b|;\s*|\baur\b|\bतसेच\b|\bआणि\b|\bऔर\b)\s*/i)
    .map((c) => c.trim())
    .filter((c) => c.length >= 6);

  if (clauses.length < 2) return [text];

  const matchedTopics = clauses.map((c) => {
    const hit = TOPIC_BUCKETS.find((b) => b.regex.test(c));
    return hit?.name ?? null;
  });

  const uniqueTopics = new Set(matchedTopics.filter(Boolean));
  if (uniqueTopics.size >= 2) {
    return clauses.filter((_, idx) => matchedTopics[idx] !== null);
  }
  return [text];
}

function extractTalukaAndLocality(text: string): { taluka?: string; locality?: string } {
  const lower = text.toLowerCase();
  let foundTaluka: string | undefined;
  for (const tk of SAMPLE_TALUKAS) {
    if (lower.includes(tk.toLowerCase())) {
      foundTaluka = tk;
      break;
    }
  }
  if (!foundTaluka) {
    if (/नांदेड|नांदेड़/.test(text)) foundTaluka = "Nanded";
    else if (/अर्धापूर|अर्धापुर/.test(text)) foundTaluka = "Ardhapur";
    else if (/मुदखेड|मुदखेड़/.test(text)) foundTaluka = "Mudkhed";
    else if (/किनवट/.test(text)) foundTaluka = "Kinwat";
    else if (/भोकर/.test(text)) foundTaluka = "Bhokar";
  }

  // Extract village ("माझं गाव नांदगाव आहे")
  const villageMatch = text.match(
    /(?:माझं\s+गाव|माझे\s+गाव|मेरा\s+गांव|village\s+(?:is\s+)?)\s*([^\s,.!?।]+)/i
  );
  if (villageMatch?.[1]) {
    return { taluka: foundTaluka, locality: villageMatch[1].trim() };
  }

  // Extract "<Locality>, <Taluka>" or "in/at <Locality>, <Taluka>"
  if (foundTaluka) {
    const beforeTaluka = text.match(
      new RegExp(
        `(?:\\bin\\b|\\bat\\b|\\bnear\\b|मध्ये|में)?\\s*([a-zA-Z0-9\\u0900-\\u097F][a-zA-Z0-9\\u0900-\\u097F\\s-]{2,28}),\\s*(?:${foundTaluka}|नांदेड|नांदेड़)`,
        "i"
      )
    );
    if (beforeTaluka?.[1]) {
      const rawCandidate = beforeTaluka[1].trim();
      const afterPrep = rawCandidate.split(/\b(?:in|at|near|from|the)\b/i).pop()?.trim() ?? rawCandidate;
      const candidate = afterPrep.trim();
      if (candidate.length >= 3 && candidate.toLowerCase() !== foundTaluka.toLowerCase()) {
        return { taluka: foundTaluka, locality: candidate };
      }
    }
  }

  const locMatch = text.match(
    /(?:near\s+(?:the\s+)?[a-zA-Z0-9\u0900-\u097F\s]{3,28}|ward\s*(?:no\.?\s*)?\d+|sector\s*\d+|प्रभाग\s*\d+|वार्ड\s*\d+|[a-zA-Z\u0900-\u097F]+\s+(?:nagar|colony|chowk|road|bazaar|bazar|pura|wadi|lane|mohalla|परिसर|नगर|कॉलनी|चौक|वार्ड|जवळ))/i
  );
  const locality = locMatch ? locMatch[0].trim() : undefined;
  return { taluka: foundTaluka, locality };
}

function extractDuration(text: string): string | undefined {
  const m = text.match(
    /(?:since\s+|for\s+|last\s+|past\s+|from\s+)?\d+\s*(?:hours?|hrs?|days?|weeks?|months?|years?|din|dino|dinon|hafte|mahine|तास|दिवस|दिवसांपासून|आठवडे|महिने|दिन|दिनों|हफ्ते|महीने)(?:\s*(?:se|ago|पासून|से))?|(?:since\s+)?(?:yesterday|today|this morning|last night|kal raat se|kal se|aaj subah se|काल रात्रीपासून|कालपासून|कल रात से|कल से|आज सुबह से)/i
  );
  if (m) return m[0].trim();
  const wordNum = text.match(
    /(?:for\s+(?:the\s+)?(?:last|past)\s+)?(?:one|two|three|four|five|six|seven|ten|ek|do|teen|char|paanch|don|pach|दो|तीन|चार|पांच|दोन|तीन|पाच)\s*(?:days?|weeks?|months?|din|hafte|दिवस|दिवसांपासून|आठवडे|दिन|हफ्ते)(?:\s*(?:ago|se|से|पासून))?/i
  );
  return wordNum ? wordNum[0].trim() : undefined;
}

function extractSeverity(text: string): "LOW" | "MEDIUM" | "HIGH" | "CRITICAL" | undefined {
  const lower = text.toLowerCase();
  if (
    /(critical|emergency|life|danger|shock|spark|fire|collapse|flood|urgent|live wire|खतरा|धोका|तातडी|तुरंत|अत्यंत गंभीर|करंट)/i.test(
      lower
    )
  ) {
    return "CRITICAL";
  }
  if (
    /(severe|very bad|high|serious|completely|no water|blocked|overflow|bahut|bade|खूप|जास्त|गंभीर|पूर्णपणे|पूरी तरह|खराब)/i.test(
      lower
    )
  ) {
    return "HIGH";
  }
  if (/(moderate|medium|somewhat|irregular|low pressure|मध्यम|थोडा)/i.test(lower)) {
    return "MEDIUM";
  }
  if (/(minor|small|low|slight|कमी|छोटी|सामान्य)/i.test(lower)) {
    return "LOW";
  }
  return undefined;
}

function extractAffectedScope(text: string): string | undefined {
  const lower = text.toLowerCase();
  if (
    /(\b(?:entire|whole|all|locality|street|lane|area|colony|ward|village|everyone|farmers)\b|pure ilake|poore ilake|sabhi|saglyanna|सगळ्यांना|इतर शेतकऱ्यांना|पूरे|संपूर्ण|सर्व|मोहल्ले|गल्ली|परिसर|इलाके|हो,\s*सगळ्यांनाच)/i.test(
      lower
    )
  ) {
    return "Entire locality / multiple households or farmers";
  }
  if (
    /(only my|only one|just my|single light|one streetlight|sirf ek|ek hi|keval ek|फक्त एक|फक्त माझं|सिर्फ मेरे|केवल एक|केवल घर)/i.test(
      lower
    )
  ) {
    return "Single household / single spot";
  }
  return undefined;
}

function extractWaterSource(text: string): {
  waterSource?: string;
  publicOrPrivate?: "public" | "private";
} {
  const lower = text.toLowerCase();
  if (/(canal|kalva|kalwa|कालवा|कालव्याला|कालव्याच्या|नहर|public water|सार्वजनिक पाणी)/i.test(lower)) {
    return { waterSource: "Public canal / public water supply", publicOrPrivate: "public" };
  }
  if (/(private|personal|borewell|well|my own|वैयक्तिक|विहीर|बोरवेल|खाजगी|निजी)/i.test(lower)) {
    return { waterSource: "Private irrigation system", publicOrPrivate: "private" };
  }
  return {};
}

type CategoryFamily = "water" | "road" | "drainage" | "streetlight" | "garbage" | "general";

function detectCategoryFamily(slots: InterviewSlots): CategoryFamily {
  const combined = `${slots.description} ${slots.categoryClues} ${slots.waterSource}`.toLowerCase();
  if (/(water|paani|pani|pipeline|tap|पाणी|पाण्या|पानी|पाईप|पाइप|नल|कालवा|canal)/i.test(combined)) {
    return "water";
  }
  if (/(streetlight|street light|lamp|पथदिवे|स्ट्रीट लाइट|लाइट|diva)/i.test(combined)) {
    return "streetlight";
  }
  if (/(drain|drainage|naali|nali|gatar|gutter|नाली|गटार|ड्रेनेज)/i.test(combined)) {
    return "drainage";
  }
  if (/(road|pothole|rasta|sadak|रस्ता|सड़क|खड्डे|गड्ढे)/i.test(combined)) {
    return "road";
  }
  if (/(garbage|waste|kachra|कचरा|साफ|सफाई)/i.test(combined)) {
    return "garbage";
  }
  return "general";
}

function isFieldAnswered(key: string, slots: InterviewSlots): boolean {
  const lowerDesc = `${slots.description} ${slots.categoryClues}`.toLowerCase();
  switch (key) {
    case "clarify_problem":
    case "description":
      return slots.description.trim().length >= 8;
    case "location":
      return (
        Boolean(slots.taluka || slots.locality) &&
        !(
          slots.locality &&
          /^(?:माझ्या\s+शेतामध्ये|in\s+my\s+farm|my\s+farm)[.!?।]*$/i.test(slots.locality.trim())
        )
      );
    case "duration":
      return Boolean(slots.duration.trim());
    case "water_nature":
      return Boolean(
        slots.categoryClues.trim() ||
          /(unavailable|no water|low pressure|leak|burst|dirty|smell|बंद|कमी|गळती|रिसाव|गंदा|नहीं आ रहा|येत नाही)/i.test(
            lowerDesc
          )
      );
    case "farm_water_source":
      return Boolean(slots.waterSource.trim());
    case "streetlight_scope":
    case "affectedPeople":
      return Boolean(slots.affectedPeople.trim());
    case "drainage_nature":
      return Boolean(
        slots.categoryClues.trim() ||
          /(blocked|overflow|stagnat|जाम|तुंब|बह|साच|वाहत)/i.test(lowerDesc)
      );
    case "road_nature":
      return Boolean(
        slots.categoryClues.trim() ||
          /(pothole|broken|traffic|accident|खड्डे|गड्ढे|टूट|खच|वाहतुक|यातायात)/i.test(lowerDesc)
      );
    case "garbage_nature":
      return Boolean(
        slots.categoryClues.trim() ||
          /(stopped|irregular|overflow|spread|बंद|उचल|नहीं आई|पसर|फैल)/i.test(lowerDesc)
      );
    default:
      return false;
  }
}

function computeProgress(slots: InterviewSlots): {
  completionPct: number;
  missingFields: string[];
} {
  const family = detectCategoryFamily(slots);
  const farm = isFarmContext(slots);
  const checks: Array<[string, boolean]> = [
    ["Problem description", isFieldAnswered("description", slots)],
    ["Taluka / Locality", isFieldAnswered("location", slots)],
  ];
  if (family === "water") {
    checks.push(["Water issue details", isFieldAnswered("water_nature", slots)]);
    checks.push(["Duration", isFieldAnswered("duration", slots)]);
    if (farm) {
      checks.push(["Water source", isFieldAnswered("farm_water_source", slots)]);
    }
  } else if (family === "road") {
    checks.push(["Road issue details", isFieldAnswered("road_nature", slots)]);
  } else if (family === "drainage") {
    checks.push(["Drainage issue details", isFieldAnswered("drainage_nature", slots)]);
  } else if (family === "streetlight") {
    checks.push(["Affected scope", isFieldAnswered("streetlight_scope", slots)]);
  } else {
    checks.push(["Duration", isFieldAnswered("duration", slots)]);
  }
  const filled = checks.filter(([, ok]) => ok).length;
  const missingFields = checks.filter(([, ok]) => !ok).map(([name]) => name);
  return {
    completionPct: Math.min(100, Math.max(15, Math.round((filled / checks.length) * 100))),
    missingFields,
  };
}

function buildCombinedDescription(slots: InterviewSlots): string {
  const parts: string[] = [];
  if (slots.description) parts.push(slots.description.trim());
  if (slots.waterSource) parts.push(`Source: ${slots.waterSource}`);
  if (slots.categoryClues && !slots.description.includes(slots.categoryClues)) {
    parts.push(`Details: ${slots.categoryClues.trim()}`);
  }
  if (slots.duration) parts.push(`Duration: ${slots.duration}`);
  if (slots.affectedPeople) parts.push(`Affected scope: ${slots.affectedPeople}`);
  if (slots.impact && slots.impact !== slots.severity) parts.push(`Impact: ${slots.impact}`);
  return parts.join(". ");
}

function isFarmContext(slots: InterviewSlots): boolean {
  return /(farm|field|shet|शेत|शेतामध्ये|खेत|शेतकरी|irrigation|सिंचन|कालवा|canal)/i.test(
    `${slots.description} ${slots.locality} ${slots.categoryClues} ${slots.waterSource}`
  );
}

function pickNextQuestion(
  slots: InterviewSlots,
  askedKeys: string[],
  skippedKeys: string[],
  language: InterviewLanguage,
  previousMessages: InterviewMessage[]
): { key: string; prompt: string } | null {
  const p = PROMPTS[language];
  const done = new Set([...askedKeys, ...skippedKeys]);
  const family = detectCategoryFamily(slots);
  const farm = isFarmContext(slots);

  const candidates: Array<{ key: string; prompt: string }> = [];

  if (!isFieldAnswered("description", slots)) {
    candidates.push({ key: "clarify_problem", prompt: p.clarify_problem });
  } else {
    if (family === "water") {
      if (farm && !isFieldAnswered("farm_water_source", slots) && !done.has("farm_water_source")) {
        candidates.push({ key: "farm_water_source", prompt: p.farm_water_source });
      } else if (!farm && !isFieldAnswered("water_nature", slots) && !done.has("water_nature")) {
        candidates.push({ key: "water_nature", prompt: p.water_nature });
      }
      if (!isFieldAnswered("duration", slots) && !done.has("duration")) {
        candidates.push({ key: "duration", prompt: p.duration });
      }
      if (farm && !isFieldAnswered("affectedPeople", slots) && !done.has("affectedPeople")) {
        candidates.push({ key: "affectedPeople", prompt: p.affectedPeople_farm });
      }
    } else if (family === "streetlight") {
      if (!isFieldAnswered("streetlight_scope", slots) && !done.has("streetlight_scope")) {
        candidates.push({ key: "streetlight_scope", prompt: p.streetlight_scope });
      }
    } else if (family === "drainage") {
      if (!isFieldAnswered("drainage_nature", slots) && !done.has("drainage_nature")) {
        candidates.push({ key: "drainage_nature", prompt: p.drainage_nature });
      }
    } else if (family === "road") {
      if (!isFieldAnswered("road_nature", slots) && !done.has("road_nature")) {
        candidates.push({ key: "road_nature", prompt: p.road_nature });
      }
    } else if (family === "garbage") {
      if (!isFieldAnswered("garbage_nature", slots) && !done.has("garbage_nature")) {
        candidates.push({ key: "garbage_nature", prompt: p.garbage_nature });
      }
      if (!isFieldAnswered("duration", slots) && !done.has("duration")) {
        candidates.push({ key: "duration", prompt: p.duration });
      }
    } else {
      if (!isFieldAnswered("duration", slots) && !done.has("duration")) {
        candidates.push({ key: "duration", prompt: p.duration });
      }
    }

    if (!isFieldAnswered("location", slots) && !done.has("location")) {
      candidates.push({ key: "location", prompt: p.location });
    }
  }

  for (const cand of candidates) {
    if (isFieldAnswered(cand.key, slots)) continue;
    if (
      !isSemanticallyRepeatedQuestion({
        candidateKey: cand.key,
        candidateText: cand.prompt,
        askedKeys,
        previousMessages,
        allowRepeat: false,
      })
    ) {
      return cand;
    }
  }

  return null;
}

function buildContextualAck(
  lang: InterviewLanguage,
  slots: InterviewSlots,
  extractedNow: string[],
  justAnsweredKey: string
): string {
  if (justAnsweredKey === "farm_water_source" && slots.waterSource && slots.duration) {
    if (lang === "mr") {
      return `समजलं. म्हणजे कालव्यातून तुमच्या परिसरात ${slots.duration} पाणी आलेले नाही.`;
    }
    if (lang === "hi") {
      return `समझ गई। यानी नहर से आपके क्षेत्र में ${slots.duration} से पानी नहीं आया है।`;
    }
    return `Understood—the canal water supply in your area has been unavailable for ${slots.duration}.`;
  }
  if (extractedNow.length === 0) {
    return lang === "hi" ? "ठीक है।" : lang === "mr" ? "ठीक आहे." : "Understood.";
  }
  return lang === "hi"
    ? "समझ गई।"
    : lang === "mr"
      ? "समजलं."
      : "Understood.";
}

function syncCompatibilityMirrors(state: InterviewSessionState): InterviewSessionState {
  const grievances = state.grievances ?? [];
  const active = grievances[state.activeDraftIndex ?? 0] ?? grievances[0];
  if (!active) return state;
  return {
    ...state,
    grievances,
    slots: active.slots,
    askedKeys: active.askedKeys,
    skippedKeys: active.skippedKeys,
    triage: active.triage,
    completionPct: active.completionPct,
    missingFields: active.missingFields,
  };
}

export function getInactivityTimeoutMs(): number {
  const mins = Number(process.env.INTERVIEW_INACTIVITY_MINUTES || "30");
  if (!Number.isFinite(mins) || mins <= 0) return 30 * 60_000;
  return Math.round(mins * 60_000);
}

function isTerminalStatus(status: InterviewSessionState["status"]): boolean {
  return status === "SUBMITTED" || status === "CANCELLED" || status === "EXPIRED";
}

function normalizeLifecycleStatus(status: string | undefined): InterviewSessionState["status"] {
  if (status === "READY_FOR_REVIEW") return "AWAITING_CONFIRMATION";
  if (status === "IN_PROGRESS") return "ACTIVE";
  if (
    status === "ACTIVE" ||
    status === "AWAITING_CLARIFICATION" ||
    status === "AWAITING_CONFIRMATION" ||
    status === "SUBMITTED" ||
    status === "CANCELLED" ||
    status === "EXPIRED"
  ) {
    return status;
  }
  return "ACTIVE";
}

async function saveSessionToDb(
  state: InterviewSessionState,
  options?: {
    userId?: string | null;
    ownerToken?: string | null;
    expectedVersion?: number;
  }
): Promise<{ ok: true } | { ok: false; conflict: true }> {
  const db = await getDb();
  const now = new Date().toISOString();
  const assistantMsgs = state.messages.filter((m) => m.role === "assistant");
  const seenKeys = new Set<string>();
  let repeatedQuestions = 0;
  for (const m of assistantMsgs) {
    const k = m.questionKey;
    if (!k || k === "greeting" || k === "clarify_problem" || k === "completed") continue;
    if (seenKeys.has(k)) repeatedQuestions += 1;
    seenKeys.add(k);
  }

  if (typeof options?.expectedVersion === "number") {
    const res = await db
      .prepare(
        `UPDATE interviewer_sessions
         SET language = ?, status = ?, version = ?, state_json = ?,
             questions_asked = ?, repeated_questions = ?, last_latency_ms = ?,
             llm_failures = ?, field_corrections = ?, expires_at = ?, updated_at = ?
         WHERE session_id = ? AND version = ?`
      )
      .run(
        state.language,
        state.status,
        state.version,
        JSON.stringify(state),
        assistantMsgs.length,
        repeatedQuestions,
        state.lastLatencyMs ?? null,
        state.llmFailures ?? 0,
        state.fieldCorrections ?? 0,
        state.expiresAt,
        now,
        state.sessionId,
        options.expectedVersion
      );
    if (Number(res.changes ?? 0) === 0) {
      return { ok: false, conflict: true };
    }
    return { ok: true };
  }

  await db
    .prepare(
      `INSERT INTO interviewer_sessions (
        session_id, user_id, owner_token, language, status, version, state_json,
        questions_asked, repeated_questions, last_latency_ms, llm_failures,
        field_corrections, expires_at, created_at, updated_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(session_id) DO UPDATE SET
        language = excluded.language,
        status = excluded.status,
        version = excluded.version,
        state_json = excluded.state_json,
        questions_asked = excluded.questions_asked,
        repeated_questions = excluded.repeated_questions,
        last_latency_ms = excluded.last_latency_ms,
        llm_failures = excluded.llm_failures,
        field_corrections = excluded.field_corrections,
        expires_at = excluded.expires_at,
        updated_at = excluded.updated_at`
    )
    .run(
      state.sessionId,
      options?.userId ?? null,
      options?.ownerToken ?? null,
      state.language,
      state.status,
      state.version,
      JSON.stringify(state),
      assistantMsgs.length,
      repeatedQuestions,
      state.lastLatencyMs ?? null,
      state.llmFailures ?? 0,
      state.fieldCorrections ?? 0,
      state.expiresAt,
      now,
      now
    );
  return { ok: true };
}

function hydrateState(parsed: InterviewSessionState, rowVersion?: number, rowExpiresAt?: string | null): InterviewSessionState {
  if (!Array.isArray(parsed.grievances) || parsed.grievances.length === 0) {
    const migratedDraft = createDraft(0, parsed.slots?.description ?? "");
    migratedDraft.slots = { ...createEmptySlots(), ...(parsed.slots ?? {}) };
    migratedDraft.askedKeys = Array.isArray(parsed.askedKeys) ? parsed.askedKeys : ["greeting"];
    migratedDraft.skippedKeys = Array.isArray(parsed.skippedKeys) ? parsed.skippedKeys : [];
    migratedDraft.triage = parsed.triage ?? null;
    migratedDraft.completionPct = parsed.completionPct ?? 10;
    migratedDraft.missingFields = Array.isArray(parsed.missingFields)
      ? parsed.missingFields
      : migratedDraft.missingFields;
    parsed.grievances = [migratedDraft];
    parsed.activeDraftIndex = 0;
  }
  if (!Array.isArray(parsed.processedMessageIds)) parsed.processedMessageIds = [];
  if (!Array.isArray(parsed.evidence)) parsed.evidence = [];
  if (!parsed.llmProviderUsed) parsed.llmProviderUsed = "DETERMINISTIC_NLU";
  parsed.status = normalizeLifecycleStatus(parsed.status);
  parsed.version = typeof rowVersion === "number" ? rowVersion : parsed.version ?? 1;
  parsed.expiresAt =
    rowExpiresAt || parsed.expiresAt || new Date(Date.now() + getInactivityTimeoutMs()).toISOString();
  parsed.lastAskedField = parsed.lastAskedField || parsed.currentQuestionKey || "greeting";
  parsed.lastProcessedMessageId =
    parsed.lastProcessedMessageId ??
    parsed.processedMessageIds[parsed.processedMessageIds.length - 1] ??
    null;
  return syncCompatibilityMirrors(parsed);
}

export async function getAuthorizedInterviewSession(
  sessionId: string,
  ownerToken?: string | null
): Promise<
  | { ok: true; state: InterviewSessionState; ownerToken: string | null }
  | { ok: false; status: 403 | 404; error: string }
> {
  const db = await getDb();
  const row = (await db
    .prepare(
      "SELECT state_json, owner_token, user_id, version, expires_at FROM interviewer_sessions WHERE session_id = ?"
    )
    .get(sessionId)) as
    | {
        state_json: string;
        owner_token: string | null;
        user_id: string | null;
        version: number | null;
        expires_at: string | null;
      }
    | undefined;
  if (!row) {
    return { ok: false, status: 404, error: "Interview session not found." };
  }

  const effectiveOwner = row.owner_token ?? (row.user_id ? `user:${row.user_id}` : null);
  if (effectiveOwner && ownerToken !== effectiveOwner) {
    return {
      ok: false,
      status: 403,
      error: "Forbidden: you do not have access to this interview session.",
    };
  }
  if (!effectiveOwner && ownerToken) {
    return {
      ok: false,
      status: 403,
      error: "Forbidden: session ownership could not be verified.",
    };
  }

  try {
    const parsed = JSON.parse(row.state_json) as InterviewSessionState;
    const hydrated = hydrateState(parsed, row.version ?? undefined, row.expires_at);
    if (
      !isTerminalStatus(hydrated.status) &&
      hydrated.expiresAt &&
      Date.parse(hydrated.expiresAt) <= Date.now()
    ) {
      const expiredState: InterviewSessionState = {
        ...hydrated,
        status: "EXPIRED",
        version: hydrated.version + 1,
        updatedAt: new Date().toISOString(),
      };
      await saveSessionToDb(expiredState, {
        userId: row.user_id,
        ownerToken: effectiveOwner,
        expectedVersion: hydrated.version,
      });
      return { ok: true, state: expiredState, ownerToken: effectiveOwner };
    }
    return { ok: true, state: hydrated, ownerToken: effectiveOwner };
  } catch {
    return { ok: false, status: 404, error: "Interview session state is corrupted." };
  }
}

export async function getInterviewSession(sessionId: string): Promise<InterviewSessionState | null> {
  const db = await getDb();
  const row = (await db
    .prepare("SELECT state_json, version, expires_at FROM interviewer_sessions WHERE session_id = ?")
    .get(sessionId)) as { state_json: string; version: number | null; expires_at: string | null } | undefined;
  if (!row) return null;
  try {
    const parsed = JSON.parse(row.state_json) as InterviewSessionState;
    return hydrateState(parsed, row.version ?? undefined, row.expires_at);
  } catch {
    return null;
  }
}

export async function startInterviewSession(params: {
  language: InterviewLanguage;
  userId?: string | null;
  ownerToken?: string | null;
}): Promise<InterviewSessionState> {
  const sessionId = `INT-${crypto.randomUUID().replace(/-/g, "").slice(0, 16).toUpperCase()}`;
  const lang = params.language;
  const greeting = PROMPTS[lang].greeting;
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + getInactivityTimeoutMs()).toISOString();
  const initialDraft = createDraft(0);
  initialDraft.askedKeys = ["greeting"];

  const state = syncCompatibilityMirrors({
    sessionId,
    language: lang,
    status: "ACTIVE",
    version: 1,
    expiresAt,
    grievances: [initialDraft],
    activeDraftIndex: 0,
    slots: initialDraft.slots,
    fieldSources: {},
    unresolvedConflicts: [],
    askedKeys: initialDraft.askedKeys,
    skippedKeys: [],
    triage: null,
    completionPct: 10,
    missingFields: initialDraft.missingFields,
    currentQuestionKey: "greeting",
    lastAskedField: "greeting",
    lastProcessedMessageId: null,
    currentPrompt: greeting,
    messages: [
      {
        id: `MSG-${crypto.randomUUID().slice(0, 8)}`,
        role: "assistant",
        text: greeting,
        language: lang,
        timestamp: now,
        questionKey: "greeting",
      },
    ],
    processedMessageIds: [],
    evidence: [],
    lastLatencyMs: 0,
    llmFailures: 0,
    fieldCorrections: 0,
    llmProviderUsed: process.env.LLM_BASE_URL ? `OPEN_SOURCE_LLM:${process.env.LLM_MODEL || "qwen3:8b"}` : "CONTEXT_AWARE_NLU",
    updatedAt: now,
  });

  const ownerToken = params.ownerToken ?? (params.userId ? `user:${params.userId}` : null);
  await saveSessionToDb(state, { userId: params.userId, ownerToken });
  return state;
}

export async function processInterviewTurn(params: {
  sessionId: string;
  citizenText: string;
  messageId?: string;
  skip?: boolean;
  language?: InterviewLanguage;
  userId?: string | null;
  ownerToken?: string | null;
}): Promise<InterviewSessionState | null> {
  const t0 = performance.now();
  const authCheck =
    params.ownerToken !== undefined
      ? await getAuthorizedInterviewSession(params.sessionId, params.ownerToken)
      : null;
  if (authCheck && !authCheck.ok) {
    if (authCheck.status === 403) {
      throw new Error("FORBIDDEN_SESSION");
    }
    return null;
  }
  const existing = authCheck ? authCheck.state : await getInterviewSession(params.sessionId);
  if (!existing) return null;

  if (params.messageId && existing.processedMessageIds?.includes(params.messageId)) {
    return existing;
  }

  if (isTerminalStatus(existing.status)) {
    throw new Error(`SESSION_${existing.status}`);
  }

  let lang: InterviewLanguage = params.language ?? existing.language;
  const rawText = params.citizenText.trim();
  const v2Enabled = isInterviewerV2Enabled();
  const v2Analysis = v2Enabled && rawText ? analyzeCitizenUtteranceV2(rawText, lang) : null;
  const text = v2Analysis ? v2Analysis.normalizedText : rawText;
  const now = new Date().toISOString();
  const nextExpiry = new Date(Date.now() + getInactivityTimeoutMs()).toISOString();
  const expectedVersion = existing.version;
  const nextVersion = expectedVersion + 1;

  const grievances: GrievanceDraft[] = existing.grievances.map((g) => ({
    ...g,
    slots: { ...g.slots },
    fieldSources: { ...(g.fieldSources ?? {}) },
    unresolvedConflicts: [...(g.unresolvedConflicts ?? [])],
    askedKeys: [...g.askedKeys],
    skippedKeys: [...g.skippedKeys],
  }));
  let activeIdx = existing.activeDraftIndex ?? 0;
  const activeDraft = grievances[activeIdx] ?? grievances[0];
  const messages = [...existing.messages];
  const processedMessageIds = [...(existing.processedMessageIds ?? [])];
  if (params.messageId) processedMessageIds.push(params.messageId);
  const lastProcessedMessageId = params.messageId ?? existing.lastProcessedMessageId ?? null;
  let llmFailures = existing.llmFailures ?? 0;
  let fieldCorrections = existing.fieldCorrections ?? 0;

  if (rawText) {
    messages.push({
      id: params.messageId || `MSG-${crypto.randomUUID().slice(0, 8)}`,
      role: "citizen",
      text: rawText,
      language: lang,
      timestamp: now,
    });
  }

  // V2 Accessible & Dynamic Conversation Understanding (only when INTERVIEWER_VERSION=v2)
  if (v2Enabled && !params.skip && rawText) {
    // Handle refusal to give precise location/landmark without repeating the same question
    const isRefusingLocation =
      (existing.currentQuestionKey === "location" || existing.currentQuestionKey === "landmark") &&
      /(?:माहित नाही|माहीत नाही|पता नहीं|don'?t know|not sure|no idea|skip|नाही)/i.test(text);
    if (isRefusingLocation) {
      if (!activeDraft.skippedKeys.includes(existing.currentQuestionKey)) {
        activeDraft.skippedKeys.push(existing.currentQuestionKey);
      }
      if (!activeDraft.askedKeys.includes(existing.currentQuestionKey)) {
        activeDraft.askedKeys.push(existing.currentQuestionKey);
      }
    }

    // If answering impact stage directly, record impact before evaluating next stage
    if (existing.currentQuestionKey === "impact" && !activeDraft.slots.impact) {
      activeDraft.slots.impact = text;
      (activeDraft.fieldSources ??= {}).impact = "citizen";
    }

    // If answering duration stage, extract or accept duration before evaluating next stage
    const durFromV2Pre = extractDuration(text);
    if (durFromV2Pre && !activeDraft.slots.duration) {
      activeDraft.slots.duration = durFromV2Pre;
      (activeDraft.fieldSources ??= {}).duration = "citizen";
    } else if (existing.currentQuestionKey === "duration" && !activeDraft.slots.duration) {
      activeDraft.slots.duration = text;
      (activeDraft.fieldSources ??= {}).duration = "citizen";
    }

    const v2Decision = evaluateDynamicTurnV2({
      rawCitizenText: rawText,
      language: lang,
      slots: activeDraft.slots,
      history: messages,
      locationMemory: activeDraft.locationMemory,
      askedKeys: [...activeDraft.askedKeys, ...activeDraft.skippedKeys],
    });
    if (v2Decision.diagnostics) {
      console.info("[interviewer:v2.3]", JSON.stringify(v2Decision.diagnostics));
    }

    if (v2Decision.updated_location_memory) {
      activeDraft.locationMemory = v2Decision.updated_location_memory;
      if (v2Decision.updated_location_memory.locality && !activeDraft.slots.locality) {
        activeDraft.slots.locality = v2Decision.updated_location_memory.locality;
        (activeDraft.fieldSources ??= {}).locality = "citizen";
      }
      if (v2Decision.updated_location_memory.taluka && !activeDraft.slots.taluka) {
        activeDraft.slots.taluka = v2Decision.updated_location_memory.taluka;
        (activeDraft.fieldSources ??= {}).taluka = "citizen";
      }
    }

    // Preserve confirmed category, subtype, impact, and description across turns
    if (v2Decision.grievance_identified) {
      if (v2Decision.grievance_category) {
        activeDraft.slots.issueType = v2Decision.grievance_category;
        (activeDraft.fieldSources ??= {}).issueType = "citizen";
      }
      if (v2Decision.grievance_subtype) {
        activeDraft.slots.categoryClues = v2Decision.grievance_subtype;
      }
      if (v2Decision.impact_noted) {
        activeDraft.slots.impact = v2Decision.impact_noted;
      }
      if (!activeDraft.slots.description) {
        activeDraft.slots.description = v2Decision.confirmed_information.problem_description || text;
        activeDraft.title = activeDraft.slots.description.slice(0, 60);
        (activeDraft.fieldSources ??= {}).description = "citizen";
      } else if (
        text &&
        !activeDraft.slots.description.includes(text) &&
        v2Decision.intent !== "acknowledge_already_provided"
      ) {
        activeDraft.slots.description = `${activeDraft.slots.description}. ${text}`;
      }
    }

    // Handle V2 turns directly so V1 domain-guard/pickNextQuestion never overrides with generic clarification
    const guardCheck = evaluateDomainGuard({
      citizenText: text,
      currentLanguage: lang,
      currentQuestionKey: existing.currentQuestionKey,
      hasActiveDescription: activeDraft.slots.description.trim().length >= 8,
    });
    if (guardCheck.kind !== "LANGUAGE_SWITCH" && guardCheck.kind !== "REPEAT_REQUEST") {
      const replyText = v2Analysis?.directReply || v2Decision.next_question;
      const nextKey =
        v2Decision.next_stage_key ||
        (!v2Decision.grievance_identified
          ? "clarify_problem"
          : v2Decision.next_action === "clarify_location"
            ? "location"
            : v2Decision.next_action === "ask_duration"
              ? "duration"
              : "completed");
      if (nextKey !== "clarify_problem" && nextKey !== "completed" && !activeDraft.askedKeys.includes(nextKey)) {
        activeDraft.askedKeys.push(nextKey);
      }
      if (nextKey === "completed") {
        activeDraft.triage = await previewTriage({
          complaintText: activeDraft.slots.description || text,
          language: lang,
          taluka: activeDraft.slots.taluka || undefined,
          locality: activeDraft.slots.locality || undefined,
        });
      }
      messages.push({
        id: `MSG-${crypto.randomUUID().slice(0, 8)}`,
        role: "assistant",
        text: replyText,
        language: lang,
        timestamp: now,
        questionKey: nextKey,
      });
      const updated = syncCompatibilityMirrors({
        ...existing,
        language: lang,
        grievances,
        activeDraftIndex: activeIdx,
        status: nextKey === "completed" ? "READY_FOR_REVIEW" : existing.status,
        currentQuestionKey: nextKey,
        currentPrompt: replyText,
        messages,
        processedMessageIds,
        lastLatencyMs: Math.max(1, Math.round(performance.now() - t0)),
        updatedAt: now,
      });
      const savedEarly = await saveSessionToDb(updated, {
        userId: params.userId,
        ownerToken: authCheck?.ownerToken,
        expectedVersion,
      });
      if (!savedEarly.ok) throw new Error("CONCURRENT_UPDATE");
      return updated;
    }
  }

  // Layer 1: Application-Level Context-Aware Domain Guard
  if (!params.skip) {
    const guard = evaluateDomainGuard({
      citizenText: text,
      currentLanguage: lang,
      currentQuestionKey: existing.currentQuestionKey,
      hasActiveDescription: activeDraft.slots.description.trim().length >= 8,
    });

    if (guard.kind === "REPEAT_REQUEST") {
      const repeatPrompt = existing.currentPrompt;
      messages.push({
        id: `MSG-${crypto.randomUUID().slice(0, 8)}`,
        role: "assistant",
        text: repeatPrompt,
        language: lang,
        timestamp: now,
        questionKey: existing.currentQuestionKey,
      });
      const updated = syncCompatibilityMirrors({
        ...existing,
        messages,
        processedMessageIds,
        lastLatencyMs: Math.max(1, Math.round(performance.now() - t0)),
        updatedAt: now,
      });
      const savedEarly = await saveSessionToDb(updated, {
      userId: params.userId,
      ownerToken: authCheck?.ownerToken,
      expectedVersion,
    });
    if (!savedEarly.ok) throw new Error("CONCURRENT_UPDATE");
      return updated;
    }

    if (guard.kind === "LANGUAGE_SWITCH") {
      lang = guard.targetLanguage;
      const nextAfterSwitch = pickNextQuestion(
        activeDraft.slots,
        activeDraft.askedKeys,
        activeDraft.skippedKeys,
        lang,
        messages
      );
      const nextKey = nextAfterSwitch?.key ?? existing.currentQuestionKey;
      const nextPrompt = `${guard.confirmationText} ${nextAfterSwitch?.prompt ?? PROMPTS[lang].completed}`;
      messages.push({
        id: `MSG-${crypto.randomUUID().slice(0, 8)}`,
        role: "assistant",
        text: nextPrompt,
        language: lang,
        timestamp: now,
        questionKey: nextKey,
      });
      const updated = syncCompatibilityMirrors({
        ...existing,
        language: lang,
        grievances,
        activeDraftIndex: activeIdx,
        currentQuestionKey: nextKey,
        currentPrompt: nextPrompt,
        messages,
        processedMessageIds,
        lastLatencyMs: Math.max(1, Math.round(performance.now() - t0)),
        updatedAt: now,
      });
      const savedEarly = await saveSessionToDb(updated, {
      userId: params.userId,
      ownerToken: authCheck?.ownerToken,
      expectedVersion,
    });
    if (!savedEarly.ok) throw new Error("CONCURRENT_UPDATE");
      return updated;
    }

    if (guard.kind === "LOCATION_ONLY_OPENING") {
      activeDraft.slots.locality = guard.placeLabel;
      const probe = PROMPTS[lang].farm_problem_probe;
      if (!activeDraft.askedKeys.includes("farm_problem_probe")) {
        activeDraft.askedKeys.push("farm_problem_probe");
      }
      messages.push({
        id: `MSG-${crypto.randomUUID().slice(0, 8)}`,
        role: "assistant",
        text: probe,
        language: lang,
        timestamp: now,
        questionKey: "farm_problem_probe",
      });
      const updated = syncCompatibilityMirrors({
        ...existing,
        language: lang,
        grievances,
        activeDraftIndex: activeIdx,
        currentQuestionKey: "farm_problem_probe",
        currentPrompt: probe,
        messages,
        processedMessageIds,
        lastLatencyMs: Math.max(1, Math.round(performance.now() - t0)),
        updatedAt: now,
      });
      const savedEarly = await saveSessionToDb(updated, {
      userId: params.userId,
      ownerToken: authCheck?.ownerToken,
      expectedVersion,
    });
    if (!savedEarly.ok) throw new Error("CONCURRENT_UPDATE");
      return updated;
    }

    if (guard.kind === "OUT_OF_DOMAIN") {
      const activeQ =
        PROMPTS[lang][existing.currentQuestionKey] ?? existing.currentPrompt;
      const reply = `${guard.redirectMessage} ${activeQ}`;
      messages.push({
        id: `MSG-${crypto.randomUUID().slice(0, 8)}`,
        role: "assistant",
        text: reply,
        language: lang,
        timestamp: now,
        questionKey: existing.currentQuestionKey,
      });
      const updated = syncCompatibilityMirrors({
        ...existing,
        language: lang,
        messages,
        processedMessageIds,
        lastLatencyMs: Math.max(1, Math.round(performance.now() - t0)),
        updatedAt: now,
      });
      const savedEarly = await saveSessionToDb(updated, {
      userId: params.userId,
      ownerToken: authCheck?.ownerToken,
      expectedVersion,
    });
    if (!savedEarly.ok) throw new Error("CONCURRENT_UPDATE");
      return updated;
    }

    if (guard.kind === "NEEDS_CLARIFICATION") {
      messages.push({
        id: `MSG-${crypto.randomUUID().slice(0, 8)}`,
        role: "assistant",
        text: guard.clarificationPrompt,
        language: lang,
        timestamp: now,
        questionKey: existing.currentQuestionKey,
      });
      const updated = syncCompatibilityMirrors({
        ...existing,
        language: lang,
        currentPrompt: guard.clarificationPrompt,
        messages,
        processedMessageIds,
        lastLatencyMs: Math.max(1, Math.round(performance.now() - t0)),
        updatedAt: now,
      });
      const savedEarly = await saveSessionToDb(updated, {
      userId: params.userId,
      ownerToken: authCheck?.ownerToken,
      expectedVersion,
    });
    if (!savedEarly.ok) throw new Error("CONCURRENT_UPDATE");
      return updated;
    }
  }

  // Layer 2: Retrieval-Based Learning (Layer A) + Structured Open-Source LLM + Context-Aware NLU
  const retrievedGuidance =
    !params.skip && text
      ? await findSimilarApprovedExamples(text, lang, {
          sessionId: params.sessionId,
          categoryId: activeDraft.triage?.category?.category_id,
        })
      : [];

  const llmStructured = !params.skip
    ? await callStructuredOpenSourceLlm({
        language: lang,
        history: messages,
        slots: activeDraft.slots,
        askedKeys: activeDraft.askedKeys,
        latestCitizenText: text,
        retrievedGuidance,
      })
    : null;

  if (!params.skip && process.env.LLM_BASE_URL?.trim() && !llmStructured) {
    llmFailures += 1;
  }

  if (llmStructured && !llmStructured.output.domain_allowed) {
    const activeQ = PROMPTS[lang][existing.currentQuestionKey] ?? existing.currentPrompt;
    const reply = `${llmStructured.output.next_question} ${activeQ}`;
    messages.push({
      id: `MSG-${crypto.randomUUID().slice(0, 8)}`,
      role: "assistant",
      text: reply,
      language: lang,
      timestamp: now,
      questionKey: existing.currentQuestionKey,
    });
    const updated = syncCompatibilityMirrors({
      ...existing,
      language: lang,
      messages,
      processedMessageIds,
      llmProviderUsed: llmStructured.provider,
      lastLatencyMs: Math.max(1, Math.round(performance.now() - t0)),
      updatedAt: now,
    });
    const savedEarly = await saveSessionToDb(updated, {
      userId: params.userId,
      ownerToken: authCheck?.ownerToken,
      expectedVersion,
    });
    if (!savedEarly.ok) throw new Error("CONCURRENT_UPDATE");
    return updated;
  }

  const qKey = existing.currentQuestionKey;
  const extractedNow: string[] = [];
  const isCorrection = isCorrectionText(text);
  let multiGrievanceIntro = "";

  const isDontKnow =
    Boolean(text) &&
    /(don'?t know|do not know|not sure|no idea|पता नहीं|मालूम नहीं|माहित नाही|माहीत नाही)/i.test(text);

  if (params.skip || isDontKnow || (text && isSkipOrNo(text) && qKey === "ask_evidence")) {
    if (!activeDraft.skippedKeys.includes(qKey)) activeDraft.skippedKeys.push(qKey);
  } else if (params.skip || (text && isSkipOrNo(text) && qKey !== "affectedPeople")) {
    if (!activeDraft.skippedKeys.includes(qKey)) activeDraft.skippedKeys.push(qKey);
  } else if (text) {
    // Merge structured LLM field_updates if present
    if (llmStructured?.output.field_updates) {
      const fu = llmStructured.output.field_updates;
      const srcMap = (activeDraft.fieldSources ??= {});
      if (fu.description && (!activeDraft.slots.description || isCorrection)) {
        activeDraft.slots.description = fu.description;
        srcMap.description = "llm_inferred";
      }
      if (fu.waterSource && (!activeDraft.slots.waterSource || isCorrection)) {
        activeDraft.slots.waterSource = fu.waterSource;
        srcMap.waterSource = "llm_inferred";
      }
      if (fu.publicOrPrivate && activeDraft.slots.publicOrPrivate === "unknown") {
        activeDraft.slots.publicOrPrivate = fu.publicOrPrivate;
        srcMap.publicOrPrivate = "llm_inferred";
      }
      if (fu.taluka && (!activeDraft.slots.taluka || isCorrection)) {
        activeDraft.slots.taluka = fu.taluka;
        srcMap.taluka = "llm_inferred";
      }
      if (fu.locality && (!activeDraft.slots.locality || isCorrection)) {
        if (v2Enabled) {
          const geo = resolveNandedLocation(fu.locality);
          if (geo.confirmationStatus === "CONFIRMED" && geo.canonicalName) {
            activeDraft.slots.locality = geo.canonicalName;
            if (geo.taluka && !activeDraft.slots.taluka) activeDraft.slots.taluka = geo.taluka;
            srcMap.locality = "llm_inferred";
          }
        } else {
          activeDraft.slots.locality = fu.locality;
          srcMap.locality = "llm_inferred";
        }
      }
      if (fu.duration && (!activeDraft.slots.duration || isCorrection)) {
        activeDraft.slots.duration = fu.duration;
        srcMap.duration = "llm_inferred";
      }
      if (fu.affectedPeople && (!activeDraft.slots.affectedPeople || isCorrection)) {
        activeDraft.slots.affectedPeople = fu.affectedPeople;
        srcMap.affectedPeople = "llm_inferred";
      }
      if (fu.severity && (!activeDraft.slots.severity || isCorrection)) {
        activeDraft.slots.severity = fu.severity;
        srcMap.severity = "llm_inferred";
      }
    }

    const srcMap = (activeDraft.fieldSources ??= {});
    const conflicts = (activeDraft.unresolvedConflicts ??= []);

    // If resolving a pending clarification conflict
    if (existing.status === "AWAITING_CLARIFICATION" && conflicts.length > 0) {
      const activeConflict = conflicts[0];
      const dur = extractDuration(text);
      const loc = extractTalukaAndLocality(text);
      if (activeConflict.field === "duration") {
        activeDraft.slots.duration = dur ?? text;
        srcMap.duration = "citizen";
      } else if (activeConflict.field === "taluka") {
        activeDraft.slots.taluka = loc.taluka ?? text;
        srcMap.taluka = "citizen";
      } else if (activeConflict.field === "locality") {
        activeDraft.slots.locality = loc.locality ?? text;
        srcMap.locality = "citizen";
      } else if (activeConflict.field === "waterSource") {
        const ws = extractWaterSource(text);
        activeDraft.slots.waterSource = ws.waterSource ?? text;
        srcMap.waterSource = "citizen";
      }
      conflicts.shift();
      fieldCorrections += 1;
      extractedNow.push(String(activeDraft.slots[activeConflict.field] ?? text));
    }

    if ((qKey === "greeting" || qKey === "clarify_problem") && !activeDraft.slots.description) {
      const clauses = splitMultipleGrievances(text);
      if (clauses.length >= 2) {
        activeDraft.slots.description = clauses[0];
        srcMap.description = "citizen";
        activeDraft.title = clauses[0].slice(0, 60);
        for (let i = 1; i < clauses.length; i += 1) {
          const extra = createDraft(grievances.length, clauses[i]);
          extra.triage = await previewTriage({ complaintText: clauses[i], language: lang });
          grievances.push(extra);
        }
        multiGrievanceIntro =
          lang === "hi"
            ? `समझ गई। आपने ${clauses.length} अलग समस्याएं बताई हैं। हम दोनों को अलग-अलग दर्ज करेंगे। पहले पहली समस्या पर बात करते हैं।`
            : lang === "mr"
              ? `समजले. तुम्ही ${clauses.length} वेगवेगळ्या समस्या सांगितल्या आहेत. आपण दोन्ही स्वतंत्रपणे नोंदवू. प्रथम पहिल्या समस्येबद्दल बोलूया.`
              : `I understand. You've mentioned ${clauses.length} separate issues. Let's register each properly—starting with the first one.`;
      }
    }

    const loc = extractTalukaAndLocality(text);
    if (loc.taluka) {
      if (!activeDraft.slots.taluka || isCorrection || srcMap.taluka === "llm_inferred") {
        if (isCorrection && activeDraft.slots.taluka && activeDraft.slots.taluka !== loc.taluka) {
          fieldCorrections += 1;
        }
        activeDraft.slots.taluka = loc.taluka;
        srcMap.taluka = "citizen";
        extractedNow.push(loc.taluka);
      } else if (activeDraft.slots.taluka.toLowerCase() !== loc.taluka.toLowerCase()) {
        conflicts.push({
          field: "taluka",
          previousValue: activeDraft.slots.taluka,
          newValue: loc.taluka,
          promptedAt: now,
        });
      }
    }
    if (loc.locality) {
      if (!activeDraft.slots.locality || isCorrection || srcMap.locality === "llm_inferred") {
        if (isCorrection && activeDraft.slots.locality && activeDraft.slots.locality !== loc.locality) {
          fieldCorrections += 1;
        }
        activeDraft.slots.locality = loc.locality;
        srcMap.locality = "citizen";
        extractedNow.push(loc.locality);
      } else if (activeDraft.slots.locality.toLowerCase() !== loc.locality.toLowerCase()) {
        conflicts.push({
          field: "locality",
          previousValue: activeDraft.slots.locality,
          newValue: loc.locality,
          promptedAt: now,
        });
      }
    }

    const dur = extractDuration(text);
    if (dur) {
      if (!activeDraft.slots.duration || isCorrection || srcMap.duration === "llm_inferred") {
        if (isCorrection && activeDraft.slots.duration && activeDraft.slots.duration !== dur) {
          fieldCorrections += 1;
        }
        activeDraft.slots.duration = dur;
        srcMap.duration = "citizen";
        extractedNow.push(dur);
      } else if (activeDraft.slots.duration.toLowerCase() !== dur.toLowerCase()) {
        conflicts.push({
          field: "duration",
          previousValue: activeDraft.slots.duration,
          newValue: dur,
          promptedAt: now,
        });
      }
    }

    const sev = extractSeverity(text);
    if (sev && (!activeDraft.slots.severity || isCorrection)) {
      activeDraft.slots.severity = sev;
      srcMap.severity = "citizen";
    }

    const scope = extractAffectedScope(text);
    if (scope && (!activeDraft.slots.affectedPeople || isCorrection)) {
      activeDraft.slots.affectedPeople = scope;
      srcMap.affectedPeople = "citizen";
      extractedNow.push(scope);
    }

    const ws = extractWaterSource(text);
    if (ws.waterSource) {
      activeDraft.slots.waterSource = ws.waterSource;
      srcMap.waterSource = "citizen";
      extractedNow.push(ws.waterSource);
    }
    if (ws.publicOrPrivate) {
      activeDraft.slots.publicOrPrivate = ws.publicOrPrivate;
      srcMap.publicOrPrivate = "citizen";
    }

    if (qKey === "greeting" || qKey === "clarify_problem" || qKey === "farm_problem_probe") {
      if (!multiGrievanceIntro) {
        activeDraft.slots.description =
          activeDraft.slots.description && !isCorrection
            ? `${activeDraft.slots.description}. ${text}`
            : text;
        srcMap.description = "citizen";
        activeDraft.title = activeDraft.slots.description.slice(0, 60);
      }
      if (extractedNow.length === 0) extractedNow.push(activeDraft.slots.description.slice(0, 48));
    } else if (qKey === "farm_water_source") {
      if (!activeDraft.slots.waterSource) {
        activeDraft.slots.waterSource = text;
        srcMap.waterSource = "citizen";
      }
    } else if (qKey === "water_nature" || qKey === "drainage_nature" || qKey === "road_nature" || qKey === "garbage_nature") {
      activeDraft.slots.categoryClues = text;
      srcMap.categoryClues = "citizen";
    } else if (qKey === "streetlight_scope") {
      activeDraft.slots.affectedPeople = scope ?? text;
      srcMap.affectedPeople = "citizen";
    } else if (qKey === "location") {
      if (!activeDraft.slots.locality || isCorrection || /^(?:माझ्या\s+शेतामध्ये|my\s+farm)[.!?।]*$/i.test(activeDraft.slots.locality.trim())) {
        if (v2Enabled) {
          const geo = resolveNandedLocation(text);
          if (geo.confirmationStatus === "CONFIRMED" && geo.canonicalName && geo.geoLevel !== "DISTRICT") {
            activeDraft.slots.locality = geo.canonicalName;
            if (geo.taluka) activeDraft.slots.taluka = geo.taluka;
            srcMap.locality = "citizen";
            extractedNow.push(geo.canonicalName);
          }
        } else {
          activeDraft.slots.locality = loc.locality ?? text;
          srcMap.locality = "citizen";
          extractedNow.push(activeDraft.slots.locality);
        }
      }
    } else if (qKey === "duration") {
      if (!activeDraft.slots.duration || isCorrection) {
        activeDraft.slots.duration = dur ?? text;
        srcMap.duration = "citizen";
        extractedNow.push(activeDraft.slots.duration);
      }
    } else if (qKey === "affectedPeople") {
      if (!activeDraft.slots.affectedPeople || isCorrection) {
        activeDraft.slots.affectedPeople = scope ?? text;
        srcMap.affectedPeople = "citizen";
        extractedNow.push(activeDraft.slots.affectedPeople);
      }
    } else if (qKey === "ask_evidence") {
      if (!activeDraft.askedKeys.includes("ask_evidence")) {
        activeDraft.askedKeys.push("ask_evidence");
      }
    }
  }

  // Handle Private Irrigation out-of-scope politely (never misclassify as municipal grievance)
  if (activeDraft.slots.publicOrPrivate === "private") {
    const outScopeMsg = PROMPTS[lang].private_out_of_scope;
    messages.push({
      id: `MSG-${crypto.randomUUID().slice(0, 8)}`,
      role: "assistant",
      text: outScopeMsg,
      language: lang,
      timestamp: now,
      questionKey: "greeting",
    });
    const resetDraft = createDraft(0);
    resetDraft.askedKeys = ["greeting"];
    const updated = syncCompatibilityMirrors({
      ...existing,
      language: lang,
      grievances: [resetDraft],
      activeDraftIndex: 0,
      currentQuestionKey: "greeting",
      currentPrompt: outScopeMsg,
      messages,
      processedMessageIds,
      lastLatencyMs: Math.max(1, Math.round(performance.now() - t0)),
      updatedAt: now,
    });
    const savedEarly = await saveSessionToDb(updated, {
      userId: params.userId,
      ownerToken: authCheck?.ownerToken,
      expectedVersion,
    });
    if (!savedEarly.ok) throw new Error("CONCURRENT_UPDATE");
    return updated;
  }

  // Update triage via SamadhanSetu category & department master
  // Note: do NOT overwrite citizen-provided taluka with triage's default guess.
  const combinedDesc = buildCombinedDescription(activeDraft.slots);
  if (combinedDesc.trim().length >= 5) {
    activeDraft.triage = await previewTriage({
      complaintText: combinedDesc,
      language: lang,
      taluka: activeDraft.slots.taluka || undefined,
      locality: activeDraft.slots.locality || undefined,
    });
  }

  // If there is an unresolved conflict, ask for clarification before moving on
  const pendingConflict = activeDraft.unresolvedConflicts?.[0];
  if (pendingConflict) {
    const clarifyPrompt =
      lang === "hi"
        ? `पहले आपने "${pendingConflict.previousValue}" बताया था, और अभी "${pendingConflict.newValue}" कहा है। कृपया स्पष्ट करें कि इनमें से कौन-सी जानकारी सही है?`
        : lang === "mr"
          ? `आधी तुम्ही "${pendingConflict.previousValue}" सांगितले होते, आणि आता "${pendingConflict.newValue}" सांगितले आहे. कृपया यापैकी कोणती माहिती बरोबर आहे ते स्पष्ट करा.`
          : `Earlier you mentioned "${pendingConflict.previousValue}", and now "${pendingConflict.newValue}". Could you clarify which one is accurate?`;
    messages.push({
      id: `MSG-${crypto.randomUUID().slice(0, 8)}`,
      role: "assistant",
      text: clarifyPrompt,
      language: lang,
      timestamp: now,
      questionKey: `clarify_${pendingConflict.field}`,
    });
    const clarifyState = syncCompatibilityMirrors({
      ...existing,
      language: lang,
      status: "AWAITING_CLARIFICATION",
      version: nextVersion,
      expiresAt: nextExpiry,
      grievances,
      activeDraftIndex: activeIdx,
      currentQuestionKey: `clarify_${pendingConflict.field}`,
      lastAskedField: pendingConflict.field,
      lastProcessedMessageId,
      currentPrompt: clarifyPrompt,
      messages,
      processedMessageIds,
      lastLatencyMs: Math.max(1, Math.round(performance.now() - t0)),
      llmFailures,
      fieldCorrections,
      updatedAt: now,
    });
    const saved = await saveSessionToDb(clarifyState, {
      userId: params.userId,
      ownerToken: authCheck?.ownerToken,
      expectedVersion,
    });
    if (!saved.ok) throw new Error("CONCURRENT_UPDATE");
    return clarifyState;
  }

  let next = pickNextQuestion(
    activeDraft.slots,
    activeDraft.askedKeys,
    activeDraft.skippedKeys,
    lang,
    messages
  );
  const progress = computeProgress(activeDraft.slots);
  activeDraft.completionPct = next ? progress.completionPct : 100;
  activeDraft.missingFields = progress.missingFields;

  let transitionNote = "";
  if (!next) {
    activeDraft.status = "READY";
    if (activeIdx + 1 < grievances.length) {
      activeIdx += 1;
      const nextDraft = grievances[activeIdx];
      if (!nextDraft.slots.taluka && activeDraft.slots.taluka) {
        nextDraft.slots.taluka = activeDraft.slots.taluka;
      }
      if (!nextDraft.slots.locality && activeDraft.slots.locality) {
        nextDraft.slots.locality = activeDraft.slots.locality;
      }
      next = pickNextQuestion(
        nextDraft.slots,
        nextDraft.askedKeys,
        nextDraft.skippedKeys,
        lang,
        messages
      );
      transitionNote =
        lang === "hi"
          ? `पहली शिकायत तैयार है। अब आपकी दूसरी समस्या (${nextDraft.slots.description}) पर बात करते हैं।`
          : lang === "mr"
            ? `पहिली तक्रार तयार आहे. आता तुमच्या दुसऱ्या समस्येबद्दल (${nextDraft.slots.description}) बोलूया.`
            : `The first complaint is ready. Now let's cover your second issue (${nextDraft.slots.description}).`;
      if (next && !nextDraft.askedKeys.includes(next.key)) {
        nextDraft.askedKeys.push(next.key);
      }
    }
  } else if (!activeDraft.askedKeys.includes(next.key)) {
    activeDraft.askedKeys.push(next.key);
  }

  let status: InterviewSessionState["status"] = "ACTIVE";
  let currentQuestionKey = next?.key ?? "completed";
  const basePrompt = next?.prompt ?? PROMPTS[lang].completed;

  if (!next) {
    status = "AWAITING_CONFIRMATION";
    currentQuestionKey = "completed";
  }

  const ackPrefix = params.skip
    ? ""
    : buildContextualAck(lang, activeDraft.slots, extractedNow, qKey);
  const deterministicReply = multiGrievanceIntro
    ? `${multiGrievanceIntro} ${basePrompt}`
    : transitionNote
      ? `${transitionNote} ${basePrompt}`
      : next?.key === "farm_water_source" || next?.key === "ask_evidence"
        ? basePrompt
        : ackPrefix
          ? `${ackPrefix} ${basePrompt}`
          : basePrompt;

  // Prefer structured LLM next_question ONLY if it targets an unanswered field and passes repetition protection
  let currentPrompt = deterministicReply;
  let llmProviderUsed =
    retrievedGuidance.length > 0
      ? `CONTEXT_AWARE_NLU+RETRIEVAL(${retrievedGuidance.length})`
      : "CONTEXT_AWARE_NLU";
  const llmTargetField = llmStructured?.output.next_question
    ? inferQuestionTargetField(llmStructured.output.next_question)
    : null;
  const llmTargetsAnsweredField = Boolean(
    llmTargetField && isFieldAnswered(llmTargetField, activeDraft.slots)
  );
  if (
    llmStructured?.output.next_question &&
    next !== null &&
    !llmTargetsAnsweredField &&
    !isSemanticallyRepeatedQuestion({
      candidateKey: currentQuestionKey,
      candidateText: llmStructured.output.next_question,
      askedKeys: activeDraft.askedKeys,
      previousMessages: messages,
      allowRepeat: llmStructured.output.repeat_previous_question,
    })
  ) {
    currentPrompt = llmStructured.output.next_question;
    llmProviderUsed = llmStructured.provider;
  }

  messages.push({
    id: `MSG-${crypto.randomUUID().slice(0, 8)}`,
    role: "assistant",
    text: currentPrompt,
    language: lang,
    timestamp: now,
    questionKey: currentQuestionKey,
  });

  const latencyMs = Math.max(1, Math.round(performance.now() - t0));

  const updated = syncCompatibilityMirrors({
    ...existing,
    language: lang,
    status,
    version: nextVersion,
    expiresAt: nextExpiry,
    grievances,
    activeDraftIndex: activeIdx,
    currentQuestionKey,
    lastAskedField: currentQuestionKey,
    lastProcessedMessageId,
    currentPrompt,
    messages,
    processedMessageIds,
    lastLatencyMs: latencyMs,
    llmFailures,
    fieldCorrections,
    llmProviderUsed,
    updatedAt: now,
  });

  const saved = await saveSessionToDb(updated, {
    userId: params.userId,
    ownerToken: authCheck?.ownerToken,
    expectedVersion,
  });
  if (!saved.ok) throw new Error("CONCURRENT_UPDATE");
  return updated;
}

export async function switchInterviewLanguage(params: {
  sessionId: string;
  language: InterviewLanguage;
  userId?: string | null;
  ownerToken?: string | null;
}): Promise<InterviewSessionState | null> {
  const authCheck =
    params.ownerToken !== undefined
      ? await getAuthorizedInterviewSession(params.sessionId, params.ownerToken)
      : null;
  if (authCheck && !authCheck.ok) {
    if (authCheck.status === 403) throw new Error("FORBIDDEN_SESSION");
    return null;
  }
  const existing = authCheck ? authCheck.state : await getInterviewSession(params.sessionId);
  if (!existing) return null;
  if (isTerminalStatus(existing.status)) {
    throw new Error(`SESSION_${existing.status}`);
  }

  const lang = params.language;
  const translatedPrompt =
    PROMPTS[lang][existing.currentQuestionKey] ?? PROMPTS[lang].greeting;
  const now = new Date().toISOString();

  const updated = syncCompatibilityMirrors({
    ...existing,
    language: lang,
    version: existing.version + 1,
    expiresAt: new Date(Date.now() + getInactivityTimeoutMs()).toISOString(),
    currentPrompt: translatedPrompt,
    messages: [
      ...existing.messages,
      {
        id: `MSG-${crypto.randomUUID().slice(0, 8)}`,
        role: "assistant",
        text: translatedPrompt,
        language: lang,
        timestamp: now,
        questionKey: existing.currentQuestionKey,
      },
    ],
    updatedAt: now,
  });

  const saved = await saveSessionToDb(updated, {
    userId: params.userId,
    ownerToken: authCheck?.ownerToken,
    expectedVersion: existing.version,
  });
  if (!saved.ok) throw new Error("CONCURRENT_UPDATE");
  return updated;
}

export async function cancelInterviewSession(params: {
  sessionId: string;
  userId?: string | null;
  ownerToken?: string | null;
}): Promise<InterviewSessionState | null> {
  const authCheck =
    params.ownerToken !== undefined
      ? await getAuthorizedInterviewSession(params.sessionId, params.ownerToken)
      : null;
  if (authCheck && !authCheck.ok) {
    if (authCheck.status === 403) throw new Error("FORBIDDEN_SESSION");
    return null;
  }
  const existing = authCheck ? authCheck.state : await getInterviewSession(params.sessionId);
  if (!existing) return null;
  if (existing.status === "SUBMITTED") {
    throw new Error("SESSION_SUBMITTED");
  }
  if (existing.status === "CANCELLED") return existing;

  const updated = syncCompatibilityMirrors({
    ...existing,
    status: "CANCELLED",
    version: existing.version + 1,
    updatedAt: new Date().toISOString(),
  });
  await saveSessionToDb(updated, {
    userId: params.userId,
    ownerToken: authCheck?.ownerToken,
    expectedVersion: existing.version,
  });
  return updated;
}

export async function markInterviewSubmitted(
  sessionId: string,
  userId?: string | null,
  draftId?: string,
  submittedGrievanceId?: string,
  ownerToken?: string | null
): Promise<InterviewSessionState | null> {
  const authCheck =
    ownerToken !== undefined
      ? await getAuthorizedInterviewSession(sessionId, ownerToken)
      : null;
  if (authCheck && !authCheck.ok) {
    if (authCheck.status === 403) throw new Error("FORBIDDEN_SESSION");
    return null;
  }
  const existing = authCheck ? authCheck.state : await getInterviewSession(sessionId);
  if (!existing) return null;
  if (existing.status === "CANCELLED" || existing.status === "EXPIRED") {
    throw new Error(`SESSION_${existing.status}`);
  }

  const grievances = existing.grievances.map((g) => {
    if (!draftId || g.draftId === draftId) {
      return {
        ...g,
        status: "SUBMITTED" as const,
        submittedGrievanceId: g.submittedGrievanceId ?? submittedGrievanceId,
      };
    }
    return g;
  });

  const allSubmitted = grievances.every((g) => g.status === "SUBMITTED");

  const updated = syncCompatibilityMirrors({
    ...existing,
    grievances,
    status: allSubmitted ? "SUBMITTED" : existing.status,
    version: existing.version + 1,
    updatedAt: new Date().toISOString(),
  });
  await saveSessionToDb(updated, {
    userId,
    ownerToken: authCheck?.ownerToken,
    expectedVersion: existing.version,
  });
  return updated;
}

export async function submitInterviewComplaint(params: {
  sessionId: string;
  userId: string;
  ownerToken?: string | null;
  draftId?: string;
  complaintText?: string;
  taluka?: string;
  locality?: string;
  categoryId?: string;
  citizenName?: string;
  citizenContact?: string;
  files?: File[];
}): Promise<
  | {
      ok: true;
      state: InterviewSessionState;
      grievanceId: string;
      status: string;
      incidentId: string | null;
      traceId: string | null;
      duplicatePrevented: boolean;
    }
  | { ok: false; status: number; error: string }
> {
  const authCheck = await getAuthorizedInterviewSession(
    params.sessionId,
    params.ownerToken ?? `user:${params.userId}`
  );
  if (!authCheck.ok) {
    return { ok: false, status: authCheck.status, error: authCheck.error };
  }
  const existing = authCheck.state;
  if (existing.status === "EXPIRED" || existing.status === "CANCELLED") {
    return {
      ok: false,
      status: 409,
      error: `Interview session is ${existing.status.toLowerCase()} and cannot be submitted.`,
    };
  }

  const targetDraft =
    existing.grievances.find((g) => g.draftId === params.draftId) ??
    existing.grievances[existing.activeDraftIndex ?? 0];
  if (!targetDraft) {
    return { ok: false, status: 404, error: "Complaint draft not found." };
  }

  if (targetDraft.status === "SUBMITTED" && targetDraft.submittedGrievanceId) {
    return {
      ok: true,
      state: existing,
      grievanceId: targetDraft.submittedGrievanceId,
      status: "Submitted",
      incidentId: null,
      traceId: null,
      duplicatePrevented: true,
    };
  }

  const complaintText = (params.complaintText ?? targetDraft.slots.description ?? "").trim();
  if (complaintText.length < 8) {
    return {
      ok: false,
      status: 400,
      error: "Complaint description is too short to submit.",
    };
  }

  const created = await createConfirmedGrievance({
    complaintText,
    language: existing.language,
    taluka: params.taluka || targetDraft.slots.taluka || "Nanded",
    locality: params.locality || targetDraft.slots.locality || "Reported via Virtual Interviewer",
    categoryId: params.categoryId || targetDraft.triage?.category?.category_id,
    citizenName: params.citizenName,
    citizenContact: params.citizenContact,
    citizenUserId: params.userId,
    files: params.files,
    skipPolicyFieldValidation: true,
  });

  const updated = await markInterviewSubmitted(
    params.sessionId,
    params.userId,
    targetDraft.draftId,
    created.grievanceId,
    authCheck.ownerToken
  );

  return {
    ok: true,
    state: updated ?? existing,
    grievanceId: created.grievanceId,
    status: created.status,
    incidentId: created.incidentId ?? null,
    traceId: created.traceId ?? null,
    duplicatePrevented: false,
  };
}
