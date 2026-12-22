import type { InterviewLanguage } from "./types";

export type DomainGuardDecision =
  | { kind: "LANGUAGE_SWITCH"; targetLanguage: InterviewLanguage; confirmationText: string }
  | { kind: "REPEAT_REQUEST" }
  | { kind: "OUT_OF_DOMAIN"; redirectMessage: string }
  | { kind: "LOCATION_ONLY_OPENING"; placeLabel: string }
  | { kind: "NEEDS_CLARIFICATION"; clarificationPrompt: string }
  | { kind: "IN_DOMAIN" };

const LANGUAGE_SWITCH_PATTERNS: Array<{ lang: InterviewLanguage; regex: RegExp }> = [
  {
    lang: "hi",
    regex:
      /(?:speak|talk|reply|chat|switch|change).*?\bhindi\b|hindi\s*(?:me|mein|m|please)|हिंदी\s*(?:में|मे)|हिन्दी/i,
  },
  {
    lang: "mr",
    regex:
      /(?:speak|talk|reply|chat|switch|change).*?\bmarathi\b|marathi\s*(?:madhe|madhye|me|please)|मराठी\s*(?:मध्ये|त)/i,
  },
  {
    lang: "en",
    regex:
      /(?:speak|talk|reply|chat|switch|change).*?\benglish\b|english\s*(?:please|only)|अंग्रेजी|इंग्रजी/i,
  },
];

const REPEAT_PATTERNS =
  /^(?:repeat|say again|pardon|what did you say|come again|again please|फिर से|दोहराएं|पुन्हा सांगा|काय म्हणालात)\b/i;

const OUT_OF_DOMAIN_REGEX =
  /(?:\bjoke\b|\bfunny\b|\bweather\b|\btemperature\b|\bforecast\b|\bcapital of\b|\bprime minister\b|\bpresident of\b|\bcricket\b|\bscore\b|\bmovie\b|\bsong\b|\brecipe\b|\bcook\b|\bpython\b|\bjavascript\b|\bjava\b|\bhtml\b|\bwrite code\b|\bhomework\b|\bmath\b|\bsolve\b|\bpoem\b|\bstory\b|\bwho are you\b|\bwhat is your name\b|\bpolitics\b|\belection\b|मौसम|जोक|चुटकुला|गाना|फिल्म|क्रिकेट|राजधानी|हवामान|विनोद|गाणे)/i;

const CIVIC_DOMAIN_REGEX =
  /(?:water|paani|pani|pipe|pipeline|tap|leak|supply|road|sadak|rasta|pothole|gaddha|khadda|footpath|drain|drainage|naali|nali|gatar|gutter|sewage|garbage|waste|kachra|kuda|dump|streetlight|street light|lamp|diva|light|bijli|electricity|wire|pole|transformer|hospital|clinic|phc|toilet|sanitation|certificate|7\/12|satbara|land|ration|pds|school|bus|canal|kalva|kalwa|irrigation|sinchan|park|garden|safety|harassment|flood|storm|complaint|grievance|ward|taluka|colony|nagar|locality|area|house|home|ghar|farm|khet|shet|kaam nahi|band|kharab|broken|blocked|overflow|dirty|smell|shortage|कमतरता|कमी|पाणी|पानी|रस्ता|सड़क|गड्ढा|खड्डा|कचरा|नाली|गटार|ड्रेनेज|वीज|बिजली|लाईट|लाइट|शौचालय|रुग्णालय|अस्पताल|रेशन|राशन|शाळा|स्कूल|कालवा|सिंचन|शेत|तक्रार|शिकायत)/i;

const LOCATION_OPENING_REGEX =
  /^(?:in\s+my\s+|at\s+my\s+|near\s+my\s+|माझ्या\s+|मेरे\s+)?(?:farm|field|village|gaon|gav|area|locality|ward|house|home|street|शेत|शेतामध्ये|गावात|परिसरात|घराजवळ|घर|खेत|खेत में|गांव|मोहल्ले|इलाके)(?:\s+(?:मध्ये|में|पर|में है|मध्ये आहे))?[.!?।]*$/i;

const LANGUAGE_SWITCH_ACKS: Record<InterviewLanguage, string> = {
  en: "Certainly. I will continue in English and keep all the details you have already shared.",
  hi: "बिल्कुल। अब मैं आपसे हिंदी में बात करूंगी और आपकी पहले दी गई सभी जानकारी सुरक्षित रखूंगी।",
  mr: "नक्कीच. आता मी तुमच्याशी मराठीत बोलेन आणि तुम्ही दिलेली आधीची सर्व माहिती जतन ठेवेन.",
};

const OUT_OF_DOMAIN_REDIRECTS: Record<InterviewLanguage, string> = {
  en: "I'm here specifically to help you register civic grievances through Samadhan Setu.",
  hi: "मैं केवल समाधान सेतु के माध्यम से आपकी नागरिक शिकायतें दर्ज करने में मदद कर सकती हूँ।",
  mr: "मी तुम्हाला नागरी तक्रारी नोंदवण्यासाठी मदत करू शकते.",
};

const CLARIFICATION_PROMPTS: Record<InterviewLanguage, string> = {
  en: "Could you clarify what civic problem you are facing—for example water supply, streetlight, road, drainage, or another public facility?",
  hi: "कृपया स्पष्ट करें कि आपको किस नागरिक समस्या का सामना करना पड़ रहा है—जैसे पानी, स्ट्रीट लाइट, सड़क, नाली या कोई अन्य सार्वजनिक सुविधा?",
  mr: "कृपया स्पष्ट करा की तुम्हाला कोणती नागरी समस्या येत आहे—उदा. पाणीपुरवठा, पथदिवा, रस्ता, गटार किंवा इतर कोणती सार्वजनिक सुविधा?",
};

export function evaluateDomainGuard(params: {
  citizenText: string;
  currentLanguage: InterviewLanguage;
  currentQuestionKey: string;
  hasActiveDescription: boolean;
}): DomainGuardDecision {
  const text = params.citizenText.trim();
  if (!text) {
    return {
      kind: "NEEDS_CLARIFICATION",
      clarificationPrompt: CLARIFICATION_PROMPTS[params.currentLanguage],
    };
  }

  // 1. Repeat question request
  if (REPEAT_PATTERNS.test(text)) {
    return { kind: "REPEAT_REQUEST" };
  }

  // 2. Language switch request
  for (const item of LANGUAGE_SWITCH_PATTERNS) {
    if (item.regex.test(text) && text.length < 90) {
      return {
        kind: "LANGUAGE_SWITCH",
        targetLanguage: item.lang,
        confirmationText: LANGUAGE_SWITCH_ACKS[item.lang],
      };
    }
  }

  // 3. Disallowed / off-topic queries (always preserves active grievance context)
  if (OUT_OF_DOMAIN_REGEX.test(text) && !CIVIC_DOMAIN_REGEX.test(text)) {
    return {
      kind: "OUT_OF_DOMAIN",
      redirectMessage: OUT_OF_DOMAIN_REDIRECTS[params.currentLanguage],
    };
  }

  // 4. Location-only opening (e.g. "माझ्या शेतामध्ये", "In my farm")
  if (
    !params.hasActiveDescription &&
    (params.currentQuestionKey === "greeting" ||
      params.currentQuestionKey === "clarify_problem") &&
    LOCATION_OPENING_REGEX.test(text)
  ) {
    return { kind: "LOCATION_ONLY_OPENING", placeLabel: text };
  }

  // 5. Context-aware short follow-up answers (e.g. "तीन दिवसांपासून", "हो, सगळ्यांनाच", "शाळेजवळ")
  const isFollowUpTurn =
    params.hasActiveDescription &&
    params.currentQuestionKey !== "greeting" &&
    params.currentQuestionKey !== "clarify_problem";

  if (isFollowUpTurn) {
    return { kind: "IN_DOMAIN" };
  }

  // 6. Initial turn: must have recognizable civic context and not be vague "that thing"
  const hasSpecificCivicTerm = CIVIC_DOMAIN_REGEX.test(text);
  const isVagueThing = /\b(?:that thing|something|this thing|kuch|kahi tari)\b/i.test(text);
  if (hasSpecificCivicTerm && !isVagueThing) {
    return { kind: "IN_DOMAIN" };
  }

  return {
    kind: "NEEDS_CLARIFICATION",
    clarificationPrompt: CLARIFICATION_PROMPTS[params.currentLanguage],
  };
}
