import crypto from "node:crypto";
import { getDb } from "@/lib/db";
import { previewTriage, SAMPLE_TALUKAS } from "@/lib/triage";
import {
  callStructuredOpenSourceLlm,
  isSemanticallyRepeatedQuestion,
} from "./conversation-planner";
import { evaluateDomainGuard } from "./domain-guard";
import { findSimilarApprovedExamples } from "./learning-service";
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

  // Extract village ("माझं गाव नांदगाव आहे"), ward, or locality
  const villageMatch = text.match(
    /(?:माझं\s+गाव|माझे\s+गाव|मेरा\s+गांव|village\s+(?:is\s+)?)\s*([^\s,.!?।]+)/i
  );
  if (villageMatch?.[1]) {
    return { taluka: foundTaluka, locality: villageMatch[1].trim() };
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

function computeProgress(slots: InterviewSlots): {
  completionPct: number;
  missingFields: string[];
} {
  const checks: Array<[string, boolean]> = [
    ["Problem description", slots.description.trim().length >= 8],
    ["Taluka / Locality", Boolean(slots.taluka || slots.locality)],
    ["Duration", Boolean(slots.duration)],
    ["Affected scope", Boolean(slots.affectedPeople)],
  ];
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

  const candidates: Array<{ key: string; prompt: string }> = [];

  if (!slots.description || slots.description.trim().length < 8) {
    candidates.push({ key: "clarify_problem", prompt: p.clarify_problem });
  } else {
    const lowerDesc = `${slots.description} ${slots.categoryClues}`.toLowerCase();
    const farm = isFarmContext(slots);
    const isWaterTopic = /(water|paani|pani|pipeline|tap|पाणी|पाण्या|पानी|पाईप|पाइप|नल|कालवा|canal)/i.test(
      lowerDesc
    );

    if (farm && isWaterTopic && !slots.waterSource && !done.has("farm_water_source")) {
      candidates.push({ key: "farm_water_source", prompt: p.farm_water_source });
    } else if (isWaterTopic && !farm) {
      const hasWaterDetail =
        /(unavailable|no water|low pressure|leak|burst|dirty|smell|बंद|कमी|गळती|रिसाव|गंदा|नहीं आ रहा|येत नाही)/i.test(
          lowerDesc
        );
      if (!hasWaterDetail && !done.has("water_nature")) {
        candidates.push({ key: "water_nature", prompt: p.water_nature });
      }
    }

    const isStreetlightTopic =
      /(streetlight|street light|lamp|पथदिवे|स्ट्रीट लाइट|लाइट|diva)/i.test(lowerDesc);
    if (isStreetlightTopic && !slots.affectedPeople && !done.has("streetlight_scope")) {
      candidates.push({ key: "streetlight_scope", prompt: p.streetlight_scope });
    }

    const isDrainageTopic = /(drain|drainage|naali|nali|gatar|gutter|नाली|गटार|ड्रेनेज)/i.test(
      lowerDesc
    );
    if (isDrainageTopic && !/(blocked|overflow|stagnat|जाम|तुंब|बह|साच|वाहत)/i.test(lowerDesc) && !done.has("drainage_nature")) {
      candidates.push({ key: "drainage_nature", prompt: p.drainage_nature });
    }

    const isRoadTopic = /(road|pothole|rasta|sadak|रस्ता|सड़क|खड्डे|गड्ढे)/i.test(lowerDesc);
    if (isRoadTopic && !/(pothole|broken|traffic|accident|खड्डे|गड्ढे|टूट|खच|वाहतुक|यातायात)/i.test(lowerDesc) && !done.has("road_nature")) {
      candidates.push({ key: "road_nature", prompt: p.road_nature });
    }

    const isGarbageTopic = /(garbage|waste|kachra|कचरा|साफ|सफाई)/i.test(lowerDesc);
    if (isGarbageTopic && !/(stopped|irregular|overflow|spread|बंद|उचल|नहीं आई|पसर|फैल)/i.test(lowerDesc) && !done.has("garbage_nature")) {
      candidates.push({ key: "garbage_nature", prompt: p.garbage_nature });
    }

    if (!slots.duration && !done.has("duration")) {
      candidates.push({ key: "duration", prompt: p.duration });
    }

    if (!slots.affectedPeople && !done.has("affectedPeople")) {
      candidates.push({
        key: "affectedPeople",
        prompt: farm ? p.affectedPeople_farm : p.affectedPeople,
      });
    }

    if (
      (!slots.taluka && !slots.locality && !done.has("location")) ||
      (slots.locality &&
        /^(?:माझ्या\s+शेतामध्ये|in\s+my\s+farm|my\s+farm)[.!?।]*$/i.test(slots.locality.trim()) &&
        !done.has("location"))
    ) {
      candidates.push({ key: "location", prompt: p.location });
    }

    if (!done.has("ask_evidence")) {
      candidates.push({ key: "ask_evidence", prompt: p.ask_evidence });
    }
  }

  for (const cand of candidates) {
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

async function saveSessionToDb(state: InterviewSessionState, userId?: string | null): Promise<void> {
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
  await db.prepare(
    `INSERT INTO interviewer_sessions (session_id, user_id, language, status, state_json, questions_asked, repeated_questions, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(session_id) DO UPDATE SET
       language = excluded.language,
       status = excluded.status,
       state_json = excluded.state_json,
       questions_asked = excluded.questions_asked,
       repeated_questions = excluded.repeated_questions,
       updated_at = excluded.updated_at`
  ).run(
    state.sessionId,
    userId ?? null,
    state.language,
    state.status,
    JSON.stringify(state),
    assistantMsgs.length,
    repeatedQuestions,
    now,
    now
  );
}

export async function getInterviewSession(sessionId: string): Promise<InterviewSessionState | null> {
  const db = await getDb();
  const row = (await db
    .prepare("SELECT state_json FROM interviewer_sessions WHERE session_id = ?")
    .get(sessionId)) as { state_json: string } | undefined;
  if (!row) return null;
  try {
    const parsed = JSON.parse(row.state_json) as InterviewSessionState;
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
    return syncCompatibilityMirrors(parsed);
  } catch {
    return null;
  }
}

export async function startInterviewSession(params: {
  language: InterviewLanguage;
  userId?: string | null;
}): Promise<InterviewSessionState> {
  const sessionId = `INT-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
  const lang = params.language;
  const greeting = PROMPTS[lang].greeting;
  const now = new Date().toISOString();
  const initialDraft = createDraft(0);
  initialDraft.askedKeys = ["greeting"];

  const state = syncCompatibilityMirrors({
    sessionId,
    language: lang,
    status: "IN_PROGRESS",
    grievances: [initialDraft],
    activeDraftIndex: 0,
    slots: initialDraft.slots,
    askedKeys: initialDraft.askedKeys,
    skippedKeys: [],
    triage: null,
    completionPct: 10,
    missingFields: initialDraft.missingFields,
    currentQuestionKey: "greeting",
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
    llmProviderUsed: process.env.LLM_BASE_URL ? `OPEN_SOURCE_LLM:${process.env.LLM_MODEL || "qwen3:8b"}` : "CONTEXT_AWARE_NLU",
    updatedAt: now,
  });

  await saveSessionToDb(state, params.userId);
  return state;
}

export async function processInterviewTurn(params: {
  sessionId: string;
  citizenText: string;
  messageId?: string;
  skip?: boolean;
  language?: InterviewLanguage;
  userId?: string | null;
}): Promise<InterviewSessionState | null> {
  const t0 = performance.now();
  const existing = await getInterviewSession(params.sessionId);
  if (!existing) return null;

  if (params.messageId && existing.processedMessageIds?.includes(params.messageId)) {
    return existing;
  }

  let lang: InterviewLanguage = params.language ?? existing.language;
  const text = params.citizenText.trim();
  const now = new Date().toISOString();

  const grievances = existing.grievances.map((g) => ({
    ...g,
    slots: { ...g.slots },
    askedKeys: [...g.askedKeys],
    skippedKeys: [...g.skippedKeys],
  }));
  let activeIdx = existing.activeDraftIndex ?? 0;
  const activeDraft = grievances[activeIdx] ?? grievances[0];
  const messages = [...existing.messages];
  const processedMessageIds = [...(existing.processedMessageIds ?? [])];
  if (params.messageId) processedMessageIds.push(params.messageId);

  if (text) {
    messages.push({
      id: params.messageId || `MSG-${crypto.randomUUID().slice(0, 8)}`,
      role: "citizen",
      text,
      language: lang,
      timestamp: now,
    });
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
      await saveSessionToDb(updated, params.userId);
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
      await saveSessionToDb(updated, params.userId);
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
      await saveSessionToDb(updated, params.userId);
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
      await saveSessionToDb(updated, params.userId);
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
      await saveSessionToDb(updated, params.userId);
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
    await saveSessionToDb(updated, params.userId);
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
      if (fu.description && (!activeDraft.slots.description || isCorrection)) {
        activeDraft.slots.description = fu.description;
      }
      if (fu.waterSource) activeDraft.slots.waterSource = fu.waterSource;
      if (fu.publicOrPrivate) activeDraft.slots.publicOrPrivate = fu.publicOrPrivate;
      if (fu.taluka) activeDraft.slots.taluka = fu.taluka;
      if (fu.locality) activeDraft.slots.locality = fu.locality;
      if (fu.duration) activeDraft.slots.duration = fu.duration;
      if (fu.affectedPeople) activeDraft.slots.affectedPeople = fu.affectedPeople;
      if (fu.severity) activeDraft.slots.severity = fu.severity;
    }

    if ((qKey === "greeting" || qKey === "clarify_problem") && !activeDraft.slots.description) {
      const clauses = splitMultipleGrievances(text);
      if (clauses.length >= 2) {
        activeDraft.slots.description = clauses[0];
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
    if (loc.taluka && (!activeDraft.slots.taluka || isCorrection)) {
      activeDraft.slots.taluka = loc.taluka;
      extractedNow.push(loc.taluka);
    }
    if (loc.locality && (!activeDraft.slots.locality || isCorrection)) {
      activeDraft.slots.locality = loc.locality;
      extractedNow.push(loc.locality);
    }

    const dur = extractDuration(text);
    if (dur && (!activeDraft.slots.duration || isCorrection)) {
      activeDraft.slots.duration = dur;
      extractedNow.push(dur);
    }

    const sev = extractSeverity(text);
    if (sev && (!activeDraft.slots.severity || isCorrection)) {
      activeDraft.slots.severity = sev;
    }

    const scope = extractAffectedScope(text);
    if (scope && (!activeDraft.slots.affectedPeople || isCorrection)) {
      activeDraft.slots.affectedPeople = scope;
      extractedNow.push(scope);
    }

    const ws = extractWaterSource(text);
    if (ws.waterSource) {
      activeDraft.slots.waterSource = ws.waterSource;
      extractedNow.push(ws.waterSource);
    }
    if (ws.publicOrPrivate) {
      activeDraft.slots.publicOrPrivate = ws.publicOrPrivate;
    }

    if (qKey === "greeting" || qKey === "clarify_problem" || qKey === "farm_problem_probe") {
      if (!multiGrievanceIntro) {
        activeDraft.slots.description =
          activeDraft.slots.description && !isCorrection
            ? `${activeDraft.slots.description}. ${text}`
            : text;
        activeDraft.title = activeDraft.slots.description.slice(0, 60);
      }
      if (extractedNow.length === 0) extractedNow.push(activeDraft.slots.description.slice(0, 48));
    } else if (qKey === "farm_water_source") {
      if (!activeDraft.slots.waterSource) activeDraft.slots.waterSource = text;
    } else if (qKey === "water_nature" || qKey === "drainage_nature") {
      activeDraft.slots.categoryClues = text;
    } else if (qKey === "streetlight_scope") {
      activeDraft.slots.affectedPeople = scope ?? text;
    } else if (qKey === "location") {
      if (!activeDraft.slots.locality || isCorrection || /^(?:माझ्या\s+शेतामध्ये|my\s+farm)[.!?।]*$/i.test(activeDraft.slots.locality.trim())) {
        activeDraft.slots.locality = loc.locality ?? text;
        extractedNow.push(activeDraft.slots.locality);
      }
    } else if (qKey === "duration") {
      if (!activeDraft.slots.duration || isCorrection) {
        activeDraft.slots.duration = dur ?? text;
        extractedNow.push(activeDraft.slots.duration);
      }
    } else if (qKey === "affectedPeople") {
      if (!activeDraft.slots.affectedPeople || isCorrection) {
        activeDraft.slots.affectedPeople = scope ?? text;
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
    await saveSessionToDb(updated, params.userId);
    return updated;
  }

  // Update triage via SamadhanSetu category & department master
  const combinedDesc = buildCombinedDescription(activeDraft.slots);
  if (combinedDesc.trim().length >= 5) {
    activeDraft.triage = await previewTriage({
      complaintText: combinedDesc,
      language: lang,
      taluka: activeDraft.slots.taluka || undefined,
      locality: activeDraft.slots.locality || undefined,
    });
    if (!activeDraft.slots.taluka && activeDraft.triage?.taluka) {
      activeDraft.slots.taluka = activeDraft.triage.taluka;
    }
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

  let status: InterviewSessionState["status"] = "IN_PROGRESS";
  let currentQuestionKey = next?.key ?? "completed";
  const basePrompt = next?.prompt ?? PROMPTS[lang].completed;

  if (!next) {
    status = "READY_FOR_REVIEW";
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

  // Prefer structured LLM next_question ONLY if it passes semantic repetition protection
  let currentPrompt = deterministicReply;
  let llmProviderUsed =
    retrievedGuidance.length > 0
      ? `CONTEXT_AWARE_NLU+RETRIEVAL(${retrievedGuidance.length})`
      : "CONTEXT_AWARE_NLU";
  if (
    llmStructured?.output.next_question &&
    !isSemanticallyRepeatedQuestion({
      candidateKey: currentQuestionKey,
      candidateText: llmStructured.output.next_question,
      askedKeys: [],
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
    grievances,
    activeDraftIndex: activeIdx,
    currentQuestionKey,
    currentPrompt,
    messages,
    processedMessageIds,
    lastLatencyMs: latencyMs,
    llmProviderUsed,
    updatedAt: now,
  });

  await saveSessionToDb(updated, params.userId);
  return updated;
}

export async function switchInterviewLanguage(params: {
  sessionId: string;
  language: InterviewLanguage;
  userId?: string | null;
}): Promise<InterviewSessionState | null> {
  const existing = await getInterviewSession(params.sessionId);
  if (!existing) return null;

  const lang = params.language;
  const translatedPrompt =
    PROMPTS[lang][existing.currentQuestionKey] ?? PROMPTS[lang].greeting;
  const now = new Date().toISOString();

  const updated = syncCompatibilityMirrors({
    ...existing,
    language: lang,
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

  await saveSessionToDb(updated, params.userId);
  return updated;
}

export async function markInterviewSubmitted(
  sessionId: string,
  userId?: string | null,
  draftId?: string,
  submittedGrievanceId?: string
): Promise<InterviewSessionState | null> {
  const existing = await getInterviewSession(sessionId);
  if (!existing) return null;

  const grievances = existing.grievances.map((g) => {
    if (!draftId || g.draftId === draftId) {
      return {
        ...g,
        status: "SUBMITTED" as const,
        submittedGrievanceId: submittedGrievanceId ?? g.submittedGrievanceId,
      };
    }
    return g;
  });

  const allSubmitted = grievances.every((g) => g.status === "SUBMITTED");

  const updated = syncCompatibilityMirrors({
    ...existing,
    grievances,
    status: allSubmitted ? "SUBMITTED" : existing.status,
    updatedAt: new Date().toISOString(),
  });
  await saveSessionToDb(updated, userId);
  return updated;
}
