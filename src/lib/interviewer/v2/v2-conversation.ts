import type { InterviewLanguage } from "../types";
import { normalizeDisfluentTranscript } from "./disfluency-normalizer";

export type V2ConversationalCategory =
  | "emergency"
  | "humor"
  | "sarcasm"
  | "testing_assistant"
  | "identity_question"
  | "self_correction"
  | "incomplete_fragment"
  | "standard";

export interface V2UtteranceAnalysis {
  rawText: string;
  normalizedText: string;
  category: V2ConversationalCategory;
  empathyPrefix: string | null;
  directReply: string | null;
  shouldPreserveCurrentQuestion: boolean;
}

const EMERGENCY_RE =
  /\b(live wire|electric shock|sparking pole|gas leak|building collapse|fire|flooding inside house|curfew)\b|करंट|आग लागली|आग लग|गॅस गळती|गैस लीक|इमारत कोसळ/i;

const HUMOR_RE =
  /\b(dancing|free dance|sleeping more than me|never wakes up|tourist attraction|climbing competition|swimming pool|google maps.*confuse|chutti par)\b|डान्स|छुट्टी पर|पिकनिक|स्विमिंग पूल/i;

const SARCASM_RE =
  /\b(wonderful system|amazing service|great job|nobody cares|ten times|another week without)\b|किती वेळा|कोणीच लक्ष देत नाही|अद्भुत सेवा/i;

const IDENTITY_RE =
  /^(?:first tell me,?\s*)?(?:are you (?:a )?(?:robot|human|ai|bot)|tum robot ho ya human|तुम रोबोट हो|तू रोबोट आहेस का)\??$/i;

const TESTING_RE =
  /\b(just testing|just checking|whether you understand|biryani place|good biryani|no complaint right now)\b/i;

const CORRECTION_RE =
  /\b(?:actually,?\s*sorry|sorry,?\s*i mean|not the .*?,?\s*the|actually it was|माफ करा|नहीं,?\s*मेरा मतलब|नाही,?\s*त्या ऐवजी)\b/i;

const EMPATHY_BY_LANG: Record<InterviewLanguage, Record<"humor" | "sarcasm" | "stutter" | "correction", string>> = {
  en: {
    humor: "That's quite a way to put it! Let's make sure we get this civic issue logged properly.",
    sarcasm: "I understand how frustrating that must be. Let's record this issue carefully.",
    stutter: "Take your time — I understood you.",
    correction: "No problem, I have updated that detail.",
  },
  hi: {
    humor: "आपने मज़ेदार तरीके से बताया, लेकिन यह सच में जरूरी समस्या है। आइए इसे दर्ज करते हैं।",
    sarcasm: "मैं आपकी परेशानी समझ सकती हूँ। आइए आपकी शिकायत ठीक से दर्ज करते हैं।",
    stutter: "कोई बात नहीं, आराम से बोलिए — मैंने आपकी बात समझ ली है।",
    correction: "कोई बात नहीं, मैंने यह जानकारी अपडेट कर दी है।",
  },
  mr: {
    humor: "तुम्ही खूप छान शब्दांत सांगितलं, पण ही खरंच महत्त्वाची समस्या आहे. चला ती नोंदवूया.",
    sarcasm: "तुमची नाराजी मी समजू शकते. आपण ही तक्रार व्यवस्थित नोंदवूया.",
    stutter: "काळजी करू नका, सावकाश बोला — मला तुमचं म्हणणं समजलं.",
    correction: "काही हरकत नाही, मी ती माहिती बदलली आहे.",
  },
};

const DIRECT_REPLIES: Record<
  InterviewLanguage,
  Record<"emergency" | "identity_question" | "testing_assistant" | "incomplete_fragment", string>
> = {
  en: {
    emergency:
      "If there is an immediate life-safety hazard (like a live wire, gas leak, or fire), please call 112 or local emergency services right away. If you also want to log this civic hazard here, please share the exact location.",
    identity_question:
      "I am Samadhan Setu's AI grievance assistant, here to help you report civic issues. Which area or problem would you like to report?",
    testing_assistant:
      "Of course — you can test me anytime! Whenever you have a civic issue in your area, just tell me and I will help register it.",
    incomplete_fragment:
      "Take your time. Could you tell me a bit more about the civic issue or where it is happening?",
  },
  hi: {
    emergency:
      "यदि बिजली के खुले तार, गैस रिसाव या आग जैसा तत्काल खतरा है, तो कृपया तुरंत 112 या स्थानीय आपातकालीन सेवा पर कॉल करें। यदि आप यहाँ भी शिकायत दर्ज करना चाहते हैं, तो कृपया सटीक स्थान बताएं।",
    identity_question:
      "मैं समाधान सेतु की AI सहायक हूँ, जो नागरिकों की समस्याएँ दर्ज करने में मदद करती है। क्या आपके इलाके में कोई नागरिक समस्या है?",
    testing_assistant:
      "बिल्कुल, आप कभी भी जांच कर सकते हैं! जब भी आपके क्षेत्र में कोई समस्या हो, मुझे बताएं — मैं दर्ज करने में मदद करूँगी।",
    incomplete_fragment:
      "आराम से बताइए। क्या आप थोड़ा और स्पष्ट कर सकते हैं कि समस्या क्या है या कहाँ हो रही है?",
  },
  mr: {
    emergency:
      "जर उघडी वीज तार, गॅस गळती किंवा आगीसारखा तात्काळ धोका असेल, तर कृपया लगेच 112 किंवा स्थानिक आपत्कालीन सेवेला कॉल करा. तुम्हाला ही नागरी तक्रार येथेही नोंदवायची असल्यास कृपया नेमके ठिकाण सांगा.",
    identity_question:
      "मी समाधान सेतूची AI सहाय्यक आहे, जी नागरी तक्रारी नोंदवण्यास मदत करते. तुमच्या परिसरात काही नागरी समस्या आहे का?",
    testing_assistant:
      "नक्कीच, तुम्ही कधीही तपासू शकता! तुमच्या भागात कोणतीही नागरी समस्या असल्यास मला सांगा, मी नोंदवायला मदत करेन.",
    incomplete_fragment:
      "सावकाश सांगा. नेमकी कोणती समस्या आहे किंवा ती कोणत्या भागात आहे, हे थोडे अधिक सांगाल का?",
  },
};

export function analyzeCitizenUtteranceV2(
  rawText: string,
  language: InterviewLanguage
): V2UtteranceAnalysis {
  const { normalizedText, signals } = normalizeDisfluentTranscript(rawText);
  const lang: InterviewLanguage = language === "hi" || language === "mr" ? language : "en";

  if (EMERGENCY_RE.test(normalizedText)) {
    return {
      rawText,
      normalizedText,
      category: "emergency",
      empathyPrefix: null,
      directReply: DIRECT_REPLIES[lang].emergency,
      shouldPreserveCurrentQuestion: true,
    };
  }

  if (IDENTITY_RE.test(normalizedText)) {
    return {
      rawText,
      normalizedText,
      category: "identity_question",
      empathyPrefix: null,
      directReply: DIRECT_REPLIES[lang].identity_question,
      shouldPreserveCurrentQuestion: true,
    };
  }

  if (TESTING_RE.test(normalizedText)) {
    return {
      rawText,
      normalizedText,
      category: "testing_assistant",
      empathyPrefix: null,
      directReply: DIRECT_REPLIES[lang].testing_assistant,
      shouldPreserveCurrentQuestion: true,
    };
  }

  const isLocationOrLandmarkReply =
    /(?:मध्ये|परिसरात|भागात|गावात|तालुका|जवळ|कडे|बाजूला|कॉलेज|शाळा|हॉस्पिटल|स्टेशन|ग्रामपंचायत|पंचायत)/u.test(
      normalizedText
    );

  if (signals.isIncomplete && normalizedText.split(/\s+/).length <= 5 && !isLocationOrLandmarkReply) {
    return {
      rawText,
      normalizedText,
      category: "incomplete_fragment",
      empathyPrefix: null,
      directReply: DIRECT_REPLIES[lang].incomplete_fragment,
      shouldPreserveCurrentQuestion: true,
    };
  }

  if (HUMOR_RE.test(normalizedText)) {
    return {
      rawText,
      normalizedText,
      category: "humor",
      empathyPrefix: EMPATHY_BY_LANG[lang].humor,
      directReply: null,
      shouldPreserveCurrentQuestion: false,
    };
  }

  if (SARCASM_RE.test(normalizedText)) {
    return {
      rawText,
      normalizedText,
      category: "sarcasm",
      empathyPrefix: EMPATHY_BY_LANG[lang].sarcasm,
      directReply: null,
      shouldPreserveCurrentQuestion: false,
    };
  }

  if (CORRECTION_RE.test(normalizedText)) {
    return {
      rawText,
      normalizedText,
      category: "self_correction",
      empathyPrefix: EMPATHY_BY_LANG[lang].correction,
      directReply: null,
      shouldPreserveCurrentQuestion: false,
    };
  }

  if (signals.hasStutter || signals.hasHesitation) {
    return {
      rawText,
      normalizedText,
      category: "standard",
      empathyPrefix: EMPATHY_BY_LANG[lang].stutter,
      directReply: null,
      shouldPreserveCurrentQuestion: false,
    };
  }

  return {
    rawText,
    normalizedText,
    category: "standard",
    empathyPrefix: null,
    directReply: null,
    shouldPreserveCurrentQuestion: false,
  };
}
