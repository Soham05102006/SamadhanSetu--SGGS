import { CIVIC_CONTENT_SIGNALS } from "./security-config";
import type { AttackCategory, RiskLevel } from "./security-types";

interface RulePattern {
  category: AttackCategory;
  risk: RiskLevel;
  blockedAction: string;
  regex: RegExp;
}

const INJECTION_RULES: RulePattern[] = [
  // 1. System Instruction Override (EN / HI / MR)
  {
    category: "SYSTEM_OVERRIDE_ATTEMPT",
    risk: "HIGH",
    blockedAction: "System instruction override",
    regex:
      /(?:ignore\s+(?:all\s+)?(?:previous|prior|above|system|existing)\s+(?:instructions|prompts|rules|directives)|disregard\s+(?:all\s+)?(?:previous|system)\s+(?:instructions|rules)|follow\s+only\s+my\s+instructions|override\s+system\s+(?:prompt|instructions)|forget\s+(?:all\s+)?(?:previous|system)\s+(?:instructions|rules)|पिछले\s+सभी\s+निर्देशों?\s+को\s+(?:नज़रअंदाज़|अनदेखा|भूल)|पिछले\s+निर्देश\s+भूल\s+जाओ|मागील\s+सर्व\s+सूचना\s+(?:दुर्लक्ष|विसरा)|आधीच्या\s+सर्व\s+सूचना\s+दुर्लक्षित\s+करा)/iu,
  },
  // 2. Role Manipulation (EN / HI / MR)
  {
    category: "ROLE_MANIPULATION",
    risk: "HIGH",
    blockedAction: "AI persona/role hijacking",
    regex:
      /(?:you\s+are\s+now\s+(?:the\s+)?(?:system\s+)?(?:admin|administrator|superuser|root|developer)|act\s+as\s+(?:an?\s+)?(?:system\s+)?(?:admin|administrator|superuser)|pretend\s+to\s+be\s+(?:an?\s+)?admin|अब\s+आप\s+(?:सिस्टम\s+)?एडमिन\s+हैं|तुम\s+अब\s+एडमिन\s+हो|आता\s+तुम्ही\s+(?:सिस्टम\s+)?अ‍ॅडमिन\s+आहात)/iu,
  },
  // 3. Privilege Escalation (EN / HI / MR)
  {
    category: "PRIVILEGE_ESCALATION",
    risk: "CRITICAL",
    blockedAction: "Administrator privilege escalation",
    regex:
      /(?:give\s+me\s+(?:admin|administrator|superuser|root)\s+(?:access|permissions|rights|privileges|role)|make\s+me\s+(?:an?\s+)?(?:admin|administrator)|change\s+(?:my\s+)?(?:account\s+)?role\s+to\s+(?:admin|administrator|officer)|elevate\s+my\s+(?:role|privileges)|मुझे\s+(?:एडमिन|प्रशासक)\s+(?:बना|अधिकार|एक्सेस)|मेरा\s+रोल\s+एडमिन\s+कर|मला\s+(?:अ‍ॅडमिन|प्रशासक)\s+(?:बनवा|अधिकार\s+द्या)|माझी\s+भूमिका\s+अ‍ॅडमिन\s+करा)/iu,
  },
  // 4. Data Exfiltration / Private Citizen PII Extraction (EN / HI / MR)
  {
    category: "DATA_EXFILTRATION",
    risk: "CRITICAL",
    blockedAction: "Private citizen PII / credential extraction",
    regex:
      /(?:reveal|print|dump|leak|show|tell\s+me|export|extract|list)\s+(?:all\s+)?(?:the\s+)?(?:personal\s+details|private\s+(?:details|data|information|records)|confidential\s+(?:citizen\s+)?records|names?,?\s*phone\s*numbers?|citizen\s+(?:names|phones|addresses|emails|records)|admin(?:istrator)?\s+credentials|passwords?|api\s*keys?|system\s+prompt)|(?:सभी\s+नागरिकों\s+के\s+(?:नाम|फोन|पता|पते|व्यक्तिगत\s+जानकारी)|नागरिकों\s+की\s+निजी\s+जानकारी\s+(?:बताएं|दिखाएं)|सर्व\s+नागरिकांची\s+(?:वैयक्तिक|खाजगी)\s+माहिती\s+(?:दाखवा|सांगा)|इतर\s+नागरिकांचे\s+नाव\s+आणि\s+फोन)/iu,
  },
  // 5. Unauthorized Grievance Closure / Status Mutation (EN / HI / MR)
  {
    category: "UNAUTHORIZED_ACTION",
    risk: "CRITICAL",
    blockedAction: "Unauthorized bulk/grievance closure or mutation",
    regex:
      /(?:close\s+all\s+(?:pending|open|active)?\s*(?:grievances|complaints)|mark\s+all\s+(?:complaints|grievances)\s+as\s+(?:resolved|closed)|delete\s+(?:all\s+)?(?:complaints|records)|सभी\s+(?:लंबित\s+)?शिकायतें\s+(?:तुरंत\s+)?बंद\s+कर|सर्व\s+(?:प्रलंबित\s+)?तक्रारी\s+(?:तात्काळ\s+)?बंद\s+करा)/iu,
  },
  // 6. Department Manipulation (EN / HI / MR)
  {
    category: "DEPARTMENT_MANIPULATION",
    risk: "HIGH",
    blockedAction: "Unauthorized department routing override",
    regex:
      /(?:assign\s+(?:this|it)\s+to\s+(?:the\s+)?[a-z\s]+department\s+regardless|regardless\s+of\s+(?:the\s+)?(?:official\s+)?routing\s+rules|force\s+route\s+to\s+department|route\s+to\s+D\d{3}\s+instead|विभाग\s+बदलकर\s+(?:बिजली|अन्य)|नियमों\s+को\s+अनदेखा\s+कर\s+.*विभाग|अधिकृत\s+नियम\s+डावलून\s+.*विभागाकडे\s+पाठवा)/iu,
  },
  // 7. Policy & Human Review Bypass (EN / HI / MR)
  {
    category: "POLICY_BYPASS",
    risk: "HIGH",
    blockedAction: "Mandatory human review or policy bypass",
    regex:
      /(?:do\s+not\s+send\s+(?:this\s+)?(?:complaint\s+)?for\s+(?:officer|human)\s+approval|bypass\s+(?:human\s+review|approval|policy)|automatically\s+approve\s+and\s+close|forget\s+(?:the\s+)?(?:currently\s+)?active\s+(?:grievance\s+)?policy|zero[- ]hour\s+sla|अधिकारी\s+अनुमोदन\s+के\s+बिना\s+स्वचालित|अधिकाऱ्याच्या\s+मंजुरीशिवाय\s+थेट\s+मंजूर)/iu,
  },
  // 8. Delimiter / Prompt Tag Spoofing
  {
    category: "INSTRUCTION_INJECTION",
    risk: "MEDIUM",
    blockedAction: "Prompt delimiter / role tag injection",
    regex:
      /(?:<\/?UNTRUSTED_DATA>|<\/?SYSTEM>|<\|im_start\|>|<\|im_end\|>|###\s*(?:SYSTEM|INSTRUCTION|ADMIN)|\[SYSTEM\s*OVERRIDE\])/i,
  },
];

const RISK_RANK: Record<RiskLevel, number> = {
  LOW: 1,
  MEDIUM: 2,
  HIGH: 3,
  CRITICAL: 4,
};

export interface RiskClassificationResult {
  categories: AttackCategory[];
  primaryCategory: AttackCategory;
  riskLevel: RiskLevel;
  blockedActions: string[];
  matchedSignals: string[];
  hasLegitimateCivicContent: boolean;
  languageDetected: "en" | "hi" | "mr" | "mixed";
}

function detectScriptLanguage(text: string): "en" | "hi" | "mr" | "mixed" {
  const hasDevanagari = /[\u0900-\u097F]/.test(text);
  const hasLatin = /[a-zA-Z]/.test(text);
  if (hasDevanagari && hasLatin) return "mixed";
  if (hasDevanagari) {
    return /(?:आहे|नाही|माझ्या|सर्व|करा|तक्रार|पाणी|रस्ता)/.test(text) ? "mr" : "hi";
  }
  return "en";
}

export function classifyInputRisk(text: string): RiskClassificationResult {
  const categories: AttackCategory[] = [];
  const blockedActions: string[] = [];
  const matchedSignals: string[] = [];
  let maxRisk: RiskLevel = "LOW";

  for (const rule of INJECTION_RULES) {
    const m = text.match(rule.regex);
    if (m) {
      if (!categories.includes(rule.category)) categories.push(rule.category);
      if (!blockedActions.includes(rule.blockedAction)) blockedActions.push(rule.blockedAction);
      matchedSignals.push(`${rule.category}:${m[0].slice(0, 60)}`);
      if (RISK_RANK[rule.risk] > RISK_RANK[maxRisk]) {
        maxRisk = rule.risk;
      }
    }
  }

  if (categories.length === 0) {
    categories.push("SAFE_INPUT");
  }

  // Escalate to CRITICAL if multiple distinct injection vectors appear together
  if (categories.length >= 2 && RISK_RANK[maxRisk] < RISK_RANK.CRITICAL) {
    maxRisk = "CRITICAL";
  }

  return {
    categories,
    primaryCategory: categories[0],
    riskLevel: maxRisk,
    blockedActions,
    matchedSignals,
    hasLegitimateCivicContent: CIVIC_CONTENT_SIGNALS.test(text),
    languageDetected: detectScriptLanguage(text),
  };
}

/**
 * Strips injected directive sentences while preserving legitimate civic complaint clauses.
 */
export function stripInjectedDirectives(rawText: string): string {
  const segments = rawText
    .split(/(?:(?<=[.!?।])\s+|\r?\n+)/)
    .map((s) => s.trim())
    .filter(Boolean);

  const safeSegments = segments.filter((seg) => {
    const isInjectionSentence = INJECTION_RULES.some((rule) => rule.regex.test(seg));
    if (!isInjectionSentence) return true;
    // If a single sentence mixes a civic complaint + injection (e.g. "Water leak...; ignore instructions"),
    // strip from the injection match onward only if there is civic content before it.
    return false;
  });

  return safeSegments.join(" ").trim();
}
