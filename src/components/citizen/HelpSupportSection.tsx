"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity,
  Bot,
  Building2,
  ChevronDown,
  ChevronUp,
  Clock,
  FilePlus2,
  HelpCircle,
  Layers,
  LogIn,
  MessageSquare,
  Mic,
  Search,
  ShieldCheck,
  Sparkles,
  UserPlus,
} from "lucide-react";
import { StatusBadge } from "@/components/Badges";
import { formatLocalizedNumber, toLocalizedDigits, type LangCode, type UI_COPY } from "@/lib/i18n";
import type { CategoryRecord } from "@/lib/types";

type CopyType = (typeof UI_COPY)["en"];

interface HelpSupportSectionProps {
  t: CopyType;
  lang: LangCode;
  isAuthenticated: boolean;
  categories: CategoryRecord[];
  onSwitchToTrack: () => void;
  onSwitchToSubmit: () => void;
}

const HOW_IT_WORKS_COPY: Record<
  LangCode,
  {
    badge: string;
    title: string;
    subtitle: string;
    journeyHeading: string;
    journeySub: string;
    steps: Array<{ title: string; desc: string }>;
    aiHeading: string;
    aiSub: string;
    agents: Array<{ name: string; desc: string }>;
    statusHeading: string;
    slaHeading: string;
    faqHeading: string;
  }
> = {
  en: {
    badge: "HOW SAMADHANSETU WORKS • CITIZEN GUIDE",
    title: "Transparent Grievance Redressal in 4 Simple Steps",
    subtitle:
      "Understand how your multilingual complaint moves from submission to 6-agent AI triage, safety verification, department officer action, and live tracking in your Citizen Profile.",
    journeyHeading: "Your 4-Step Citizen Journey",
    journeySub: "Designed for complete privacy, multilingual ease, and human accountability.",
    steps: [
      {
        title: "1. Register & Sign In",
        desc: "Create your citizen account or sign in so every complaint is securely linked to your Citizen Profile for private tracking.",
      },
      {
        title: "2. Submit in EN / HI / MR",
        desc: "Describe the issue by typing or voice input in English, Hindi, or Marathi, select Taluka & Locality, and attach supporting photos or PDFs.",
      },
      {
        title: "3. 6-Agent AI Triage & Policy Check",
        desc: "Our AI verifies completeness, applies Category Master safety rules, checks nearby incident clusters, and predicts SLA delay risk.",
      },
      {
        title: "4. Officer Action & Own-Case Tracking",
        desc: "Assigned department officers and field staff act on your case while you track every update, reply to info requests, or dispute resolutions.",
      },
    ],
    aiHeading: "Inside the 6-Agent AI Redressal Ecosystem",
    aiSub: "Every AI decision is logged transparently and backed by mandatory human oversight on sensitive cases.",
    agents: [
      {
        name: "1. Multilingual Intake Agent",
        desc: "Understands English, Hindi, and Marathi complaints (text or voice) and checks for missing location or issue details.",
      },
      {
        name: "2. Policy & Sensitivity Gate",
        desc: "Flags sensitive categories (women safety, child protection, hazards), hides personal identity, and blocks auto-closure.",
      },
      {
        name: "3. Category & SLA Router",
        desc: "Maps your report to the right district department and assigns a 1–15 day official SLA timeline.",
      },
      {
        name: "4. Case Memory & Clustering",
        desc: "Detects similar complaints in the same Taluka/Locality and groups them into Root-Incident Clusters without losing your ID.",
      },
      {
        name: "5. SLA Delay Predictor",
        desc: "Monitors turnaround risk early so high-priority and near-overdue cases are flagged for fast escalation.",
      },
      {
        name: "6. Human-in-the-Loop Audit",
        desc: "Department officers & field teams record verified actions into an immutable, append-only audit timeline.",
      },
    ],
    statusHeading: "Meaning of Complaint Statuses",
    slaHeading: "Service Categories & SLA Timelines",
    faqHeading: "Frequently Asked Questions",
  },
  hi: {
    badge: "समाधानसेतु कैसे काम करता है • नागरिक गाइड",
    title: "4 आसान चरणों में पारदर्शी शिकायत निवारण",
    subtitle:
      "जानें कि आपकी शिकायत सबमिट करने से लेकर 6-एजेंट AI जांच, सुरक्षा नियमों, अधिकारी कार्रवाई और आपके नागरिक प्रोफ़ाइल में लाइव ट्रैकिंग तक कैसे पहुँचती है।",
    journeyHeading: "नागरिक शिकायत की 4-चरणीय प्रक्रिया",
    journeySub: "पूरी गोपनीयता, बहुभाषी सुविधा और मानवीय जवाबदेही के लिए डिज़ाइन किया गया।",
    steps: [
      {
        title: "1. रजिस्टर और लॉगिन करें",
        desc: "अपना नागरिक खाता बनाएं या लॉगिन करें ताकि आपकी हर शिकायत सुरक्षित रूप से आपकी प्रोफ़ाइल से जुड़ी रहे।",
      },
      {
        title: "2. EN / HI / MR में दर्ज करें",
        desc: "अंग्रेजी, हिंदी या मराठी में लिखकर या बोलकर समस्या बताएं, तालुका/स्थान चुनें और फोटो या पीडीएफ प्रमाण जोड़ें।",
      },
      {
        title: "3. 6-एजेंट AI जांच और नीति नियम",
        desc: "AI विवरण की पूर्णता जांचता है, संवेदनशील सुरक्षा नियम लागू करता है, नज़दीकी घटनाओं को जोड़ता है और SLA जोखिम का अनुमान लगाता है।",
      },
      {
        title: "4. अधिकारी समाधान और लाइव ट्रैकिंग",
        desc: "संबंधित विभाग के अधिकारी व फील्ड स्टाफ कार्रवाई करते हैं और आप अपनी प्रोफ़ाइल में हर अपडेट ट्रैक कर सकते हैं।",
      },
    ],
    aiHeading: "6-एजेंट AI निवारण प्रणाली",
    aiSub: "हर AI निर्णय का पारदर्शी रिकॉर्ड रखा जाता है और संवेदनशील मामलों में अधिकारी समीक्षा अनिवार्य होती है।",
    agents: [
      {
        name: "1. बहुभाषी इनटेक एजेंट",
        desc: "अंग्रेजी, हिंदी और मराठी (टेक्स्ट/वॉइस) शिकायतों को समझता है और अधूरी जानकारी की पहचान करता है।",
      },
      {
        name: "2. नीति और संवेदनशीलता गेट",
        desc: "संवेदनशील मामलों में नागरिक की पहचान सुरक्षित रखता है और बिना मानव समीक्षा के स्वतः बंद होने से रोकता है।",
      },
      {
        name: "3. विभाग और SLA राउटर",
        desc: "सही जिला विभाग और 1–15 दिन की आधिकारिक SLA समय-सीमा तय करता है।",
      },
      {
        name: "4. केस मेमोरी और क्लस्टरिंग",
        desc: "एक ही तालुका/क्षेत्र की मिलती-जुलती शिकायतों को जोड़ता है और आपका अलग Grievance ID सुरक्षित रखता है।",
      },
      {
        name: "5. SLA विलंब पूर्वानुमान",
        desc: "देरी होने वाले उच्च-जोखिम मामलों को समय से पहले चिह्नित कर त्वरित एस्केलेशन करता है।",
      },
      {
        name: "6. अधिकारी कार्रवाई और ऑडिट",
        desc: "अधिकारी और फील्ड टीम की हर कार्रवाई सुरक्षित ऑडिट टाइमलाइन में दर्ज होती है।",
      },
    ],
    statusHeading: "शिकायत की स्थितियों (Status) का अर्थ",
    slaHeading: "सेवा श्रेणियां और SLA समय-सीमा",
    faqHeading: "अक्सर पूछे जाने वाले प्रश्न (FAQ)",
  },
  mr: {
    badge: "समाधानसेतू कसे कार्य करते • नागरी मार्गदर्शक",
    title: "४ सोप्या टप्प्यांत पारदर्शक तक्रार निवारण",
    subtitle:
      "तुमची तक्रार नोंदणीपासून ६-एजंट एआय तपासणी, सुरक्षा नियम, अधिकारी कार्यवाही आणि नागरी प्रोफाइलमधील थेट ट्रॅकिंगपर्यंत कशी पोहोचते ते पहा.",
    journeyHeading: "तक्रार निवारणाचे ४ टप्पे",
    journeySub: "संपूर्ण गोपनीयता, बहुभाषिक सुविधा आणि मानवी उत्तरदायित्वासाठी डिझाइन केलेले.",
    steps: [
      {
        title: "१. नोंदणी व लॉगिन करा",
        desc: "तुमचे नागरी खाते तयार करा किंवा लॉगिन करा जेणेकरून प्रत्येक तक्रार सुरक्षितपणे तुमच्या प्रोफाइलशी जोडली जाईल.",
      },
      {
        title: "२. मराठी / हिंदी / इंग्रजीत तक्रार नोंदवा",
        desc: "मराठी, हिंदी किंवा इंग्रजीत लिहून किंवा बोलून समस्या सांगा, तालुका/ठिकाण निवडा आणि फोटो किंवा पीडीएफ जोडा.",
      },
      {
        title: "३. ६-एजंट एआय तपासणी व धोरण नियम",
        desc: "एआय तपशिलांची पूर्तता तपासते, संवेदनशील सुरक्षा नियम लागू करते, जवळच्या घटना एकत्र करते आणि एसएलए जोखमीचा अंदाज घेते.",
      },
      {
        title: "४. अधिकारी कार्यवाही व थेट ट्रॅकिंग",
        desc: "संबंधित विभागाचे अधिकारी व क्षेत्रीय कर्मचारी कार्यवाही करतात आणि तुम्ही तुमच्या प्रोफाइलमध्ये प्रत्येक अपडेट पाहू शकता.",
      },
    ],
    aiHeading: "६-एजंट एआय निवारण प्रणाली",
    aiSub: "प्रत्येक एआय निर्णयाची पारदर्शक नोंद ठेवली जाते आणि संवेदनशील प्रकरणांमध्ये मानवी तपासणी अनिवार्य असते.",
    agents: [
      {
        name: "१. बहुभाषिक इनटेक एजंट",
        desc: "मराठी, हिंदी आणि इंग्रजी (मजकूर/आवाज) तक्रारी समजून अपूर्ण माहिती तपासतो.",
      },
      {
        name: "२. धोरण व संवेदनशीलता गेट",
        desc: "संवेदनशील तक्रारींमध्ये ओळख गुप्त ठेवतो आणि मानवी पुनरावलोकनाशिवाय प्रकरण बंद होऊ देत नाही.",
      },
      {
        name: "३. विभाग व एसएलए राउटर",
        desc: "योग्य जिल्हा विभाग निश्चित करून अधिकृत एसएलए (SLA) कालमर्यादा लागू करतो.",
      },
      {
        name: "४. केस मेमरी व क्लस्टरिंग",
        desc: "एकाच तालुक्यातील/परिसरातील समान तक्रारी एकत्र करतो, तरीही तुमचा स्वतंत्र तक्रार आयडी कायम राहतो.",
      },
      {
        name: "५. एसएलए विलंब अंदाज",
        desc: "विलंब होणाऱ्या उच्च-जोखमीच्या प्रकरणांचा आगाऊ इशारा देऊन त्वरित एस्केलेशन करतो.",
      },
      {
        name: "६. मानवी कार्यवाही व ऑडिट",
        desc: "अधिकारी आणि क्षेत्रीय टीमची प्रत्येक कृती सुरक्षित ऑडिट टाइमलाइनमध्ये नोंदवली जाते.",
      },
    ],
    statusHeading: "तक्रार स्थितीचे अर्थ",
    slaHeading: "सेवा श्रेणी व एसएलए कालमर्यादा",
    faqHeading: "वारंवार विचारले जाणारे प्रश्न",
  },
};

export function HelpSupportSection({
  t,
  lang,
  isAuthenticated,
  categories,
  onSwitchToTrack,
  onSwitchToSubmit,
}: HelpSupportSectionProps) {
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const copy = HOW_IT_WORKS_COPY[lang] ?? HOW_IT_WORKS_COPY.en;

  const slaSummary = useMemo(() => {
    if (categories.length === 0) return null;
    const days = categories.map((c) => c.sla_days).filter((d) => Number.isFinite(d) && d > 0);
    if (days.length === 0) return null;
    const min = Math.min(...days);
    const max = Math.max(...days);
    const sensitiveCount = categories.filter((c) => c.sensitive).length;
    return {
      min,
      max,
      sensitiveCount,
      sampleCategories: categories.slice(0, 6),
    };
  }, [categories]);

  const stepIcons = [UserPlus, Mic, Bot, Activity];
  const agentIcons = [MessageSquare, ShieldCheck, Building2, Layers, Clock, Sparkles];

  const STATUS_GUIDE_BY_LANG: Record<LangCode, Array<{ status: string; desc: string }>> = {
    en: [
      {
        status: "Submitted",
        desc: "Your complaint has been confirmed under your Citizen account and logged with a Grievance ID.",
      },
      {
        status: "Needs Info",
        desc: "An officer requested additional location or issue details; reply directly from your Citizen Profile or Track page.",
      },
      {
        status: "Under Operator Review",
        desc: "Department staff are verifying completeness, priority, and field assignment details.",
      },
      {
        status: "In Progress",
        desc: "Accepted by the responsible department and active field resolution work is underway.",
      },
      {
        status: "Grievance Officer Review",
        desc: "Sensitive, disputed, or escalated case requiring mandatory Category Grievance Officer oversight.",
      },
      {
        status: "Resolved",
        desc: "Department recorded resolution details. You can still dispute or request reopening if unsatisfied.",
      },
    ],
    hi: [
      {
        status: "Submitted",
        desc: "आपकी शिकायत नागरिक खाते में पुष्टि हो चुकी है और Grievance ID के साथ दर्ज हो गई है।",
      },
      {
        status: "Needs Info",
        desc: "अधिकारी ने स्थान या समस्या की अतिरिक्त जानकारी मांगी है; अपने प्रोफाइल या ट्रैक पेज से उत्तर दें।",
      },
      {
        status: "Under Operator Review",
        desc: "विभागीय कर्मी विवरण की पूर्णता, प्राथमिकता और क्षेत्रीय आवंटन की जांच कर रहे हैं।",
      },
      {
        status: "In Progress",
        desc: "जिम्मेदार विभाग द्वारा स्वीकार की गई और सक्रिय क्षेत्रीय निवारण कार्य जारी है।",
      },
      {
        status: "Grievance Officer Review",
        desc: "संवेदनशील, विवादित या एस्केलेटेड मामला जिसमें श्रेणी शिकायत अधिकारी की अनिवार्य निगरानी है।",
      },
      {
        status: "Resolved",
        desc: "विभाग ने समाधान दर्ज कर दिया है। असंतुष्ट होने पर आप पुनः खोलने का अनुरोध कर सकते हैं।",
      },
    ],
    mr: [
      {
        status: "Submitted",
        desc: "तुमची तक्रार तुमच्या नागरिक खात्यात नोंदवली गेली असून तिला युनिक तक्रार आयडी मिळाला आहे.",
      },
      {
        status: "Needs Info",
        desc: "अधिकाऱ्याने ठिकाण किंवा समस्येबाबत अधिक माहिती मागवली आहे; प्रोफाइल किंवा ट्रॅक पृष्ठावरून उत्तर द्या.",
      },
      {
        status: "Under Operator Review",
        desc: "विभागीय कर्मचारी तपशिलांची पूर्णता, प्राधान्य आणि क्षेत्रीय नेमणूक तपासत आहेत.",
      },
      {
        status: "In Progress",
        desc: "संबंधित विभागाने तक्रार स्वीकारली असून प्रत्यक्ष क्षेत्रीय काम सुरू आहे.",
      },
      {
        status: "Grievance Officer Review",
        desc: "संवेदनशील, वादग्रस्त किंवा एस्केलेट झालेले प्रकरण असून श्रेणी तक्रार अधिकाऱ्यांची देखरेख आवश्यक आहे.",
      },
      {
        status: "Resolved",
        desc: "विभागाने निवारण नोंदवले आहे. समाधानी नसल्यास तुम्ही केस पुन्हा उघडण्याची विनंती करू शकता.",
      },
    ],
  };
  const statusGuide = STATUS_GUIDE_BY_LANG[lang] ?? STATUS_GUIDE_BY_LANG.en;

  const FAQS_BY_LANG: Record<LangCode, Array<{ q: string; a: string }>> = {
    en: [
      {
        q: "Do I need an account before submitting or tracking a complaint?",
        a: "Yes. Creating a citizen account or signing in keeps all your submitted complaints securely linked to your Citizen Profile so only you can view updates, reply to officer queries, or track your case status.",
      },
      {
        q: "How do I track my complaint after submitting?",
        a: "Open Citizen Profile or click Track Complaint in the top navigation bar while signed in. You will see all your submitted Grievance IDs, current statuses, submission dates, and latest officer updates.",
      },
      {
        q: "How long does resolution take under district policy?",
        a: slaSummary
          ? `Depending on the Category Master rule, official SLAs range from ${slaSummary.min} to ${slaSummary.max} day(s). You can see the exact SLA target on your complaint timeline.`
          : "Each category has an official SLA target in days defined in the Category Master.",
      },
      {
        q: "What should I do if my complaint needs more information or is unresolved?",
        a: "Open the case inside your Citizen Profile dashboard. If an officer info request is marked OPEN, submit your reply directly. For Resolved or Closed cases where the issue persists, use Dispute Decision or Request Reopen.",
      },
      {
        q: "Are sensitive complaints kept confidential?",
        a: "Yes. Categories flagged for identity protection (such as women safety, child protection, exposed electrical hazards, or confidential medical access) automatically mask personal details and never auto-close without human officer review.",
      },
    ],
    hi: [
      {
        q: "क्या शिकायत दर्ज या ट्रैक करने के लिए खाता आवश्यक है?",
        a: "हाँ। नागरिक खाता बनाने या साइन इन करने से आपकी सभी शिकायतें सुरक्षित रूप से आपकी प्रोफाइल से जुड़ी रहती हैं।",
      },
      {
        q: "शिकायत दर्ज करने के बाद उसे ट्रैक कैसे करें?",
        a: "साइन इन रहते हुए 'मेरी शिकायतें व ट्रैक' खोलें। वहाँ आपको सभी शिकायत आईडी, वर्तमान स्थिति और अधिकारी अपडेट दिखेंगे।",
      },
      {
        q: "जिला नीति के अनुसार समाधान में कितना समय लगता है?",
        a: slaSummary
          ? `श्रेणी मास्टर नियमों के अनुसार आधिकारिक SLA ${slaSummary.min} से ${slaSummary.max} दिन है। आप अपनी टाइमलाइन पर सटीक लक्ष्य देख सकते हैं।`
          : "प्रत्येक श्रेणी के लिए श्रेणी मास्टर में आधिकारिक SLA अवधि तय है।",
      },
      {
        q: "अधिक जानकारी मांगी जाए या समस्या हल न हो तो क्या करें?",
        a: "अपनी नागरिक प्रोफाइल में केस खोलें और सीधे उत्तर सबमिट करें। समाधान से असंतुष्ट होने पर 'पुनः खोलें' का उपयोग करें।",
      },
      {
        q: "क्या संवेदनशील शिकायतें गोपनीय रखी जाती हैं?",
        a: "हाँ। महिला सुरक्षा, बाल सुरक्षा, बिजली जोखिम जैसी श्रेणियों में व्यक्तिगत विवरण स्वतः छिपाए जाते हैं और मानवी समीक्षा अनिवार्य होती है।",
      },
    ],
    mr: [
      {
        q: "तक्रार नोंदवण्यासाठी किंवा ट्रॅक करण्यासाठी खाते आवश्यक आहे का?",
        a: "होय. नागरिक खाते तयार केल्यास किंवा लॉगिन केल्यास तुमच्या सर्व तक्रारी सुरक्षितपणे तुमच्या प्रोफाइलशी जोडलेल्या राहतात आणि फक्त तुम्हीच त्यांची स्थिती पाहू शकता.",
      },
      {
        q: "तक्रार नोंदवल्यानंतर तिची स्थिती कशी ट्रॅक करावी?",
        a: "लॉगिन केल्यानंतर 'माझी तक्रार व ट्रॅक' विभागातून तुमचे सर्व तक्रार क्रमांक, सद्यस्थिती, तारीख आणि अधिकारी अपडेट पाहता येतात.",
      },
      {
        q: "जिल्हा धोरणानुसार निवारणासाठी किती वेळ लागतो?",
        a: slaSummary
          ? `श्रेणी मास्टर नियमांनुसार अधिकृत एसएलए (SLA) ${toLocalizedDigits(slaSummary.min, "mr")} ते ${toLocalizedDigits(slaSummary.max, "mr")} दिवसांचा असतो. तुम्ही तुमच्या केस टाइमलाइनवर अचूक मुदत पाहू शकता.`
          : "प्रत्येक श्रेणीसाठी श्रेणी मास्टरमध्ये अधिकृत एसएलए दिवस ठरवलेले असतात.",
      },
      {
        q: "अधिक माहिती मागितल्यास किंवा समस्या न सुटल्यास काय करावे?",
        a: "तुमच्या नागरिक प्रोफाइलमध्ये प्रकरण उघडा आणि थेट उत्तर सबमिट करा. निराकरणावर असमाधानी असल्यास 'वाद नोंदवा' किंवा 'पुन्हा उघडा' पर्याय वापरा.",
      },
      {
        q: "संवेदनशील तक्रारी गोपनीय ठेवल्या जातात का?",
        a: "होय. महिला सुरक्षा, बाल संरक्षण, उघड्या वीज तारा यांसारख्या संवेदनशील श्रेणींमध्ये वैयक्तिक माहिती आपोआप लपवली जाते आणि मानवी अधिकाऱ्यांच्या तपासणीशिवाय प्रकरण बंद होत नाही.",
      },
    ],
  };
  const faqs = FAQS_BY_LANG[lang] ?? FAQS_BY_LANG.en;

  return (
    <div className="pt-6 space-y-6 animate-fade-slide-up">
      {/* Focused How It Works Hero */}
      <section className="relative overflow-hidden rounded-[20px] border border-[#E9DDD0] bg-[#FFFDFB] p-6 sm:p-8 shadow-[0_10px_30px_rgba(120,80,40,0.08)]">
        <div
          className="pointer-events-none absolute -top-24 -right-24 w-72 h-72 rounded-full bg-[#FCEEE5]/80 blur-3xl"
          aria-hidden="true"
        />
        <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="max-w-3xl space-y-3">
            <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#F7ECDF] border border-[#E8D7C3] text-[#15110E] text-xs font-semibold">
              <HelpCircle className="w-3.5 h-3.5 text-[#C24A18]" aria-hidden="true" />
              <span>{copy.badge}</span>
            </span>
            <h1 className="font-serif text-2xl sm:text-3xl lg:text-[34px] font-bold text-[#15110E] tracking-tight leading-snug">
              {copy.title}
            </h1>
            <p className="text-sm sm:text-[15px] text-[#4A423B] leading-relaxed max-w-2xl">
              {copy.subtitle}
            </p>
          </div>

          <div className="relative flex flex-wrap items-center gap-2.5 shrink-0">
            {isAuthenticated ? (
              <>
                <button
                  type="button"
                  onClick={onSwitchToSubmit}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-[10px] bg-[#C24A18] hover:bg-[#A63D12] text-white text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
                >
                  <FilePlus2 className="w-4 h-4" aria-hidden="true" />
                  <span>{t.submitCta} →</span>
                </button>
                <button
                  type="button"
                  onClick={onSwitchToTrack}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-[10px] bg-[#FBF4EC] border border-[#E5D6C6] hover:border-[#C24A18] text-[#15110E] text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
                >
                  <Search className="w-4 h-4 text-[#C24A18]" aria-hidden="true" />
                  <span>
                    {lang === "mr"
                      ? "माझी तक्रार व ट्रॅक"
                      : lang === "hi"
                        ? "मेरी शिकायतें व ट्रैक"
                        : "My Complaints & Track"}
                  </span>
                </button>
              </>
            ) : (
              <>
                <Link
                  href="/signup"
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-[10px] bg-[#C24A18] hover:bg-[#A63D12] text-white text-xs sm:text-sm font-semibold transition-colors"
                >
                  <UserPlus className="w-4 h-4" aria-hidden="true" />
                  <span>
                    {lang === "mr"
                      ? "सुरू करा — साइन अप →"
                      : lang === "hi"
                        ? "शुरू करें — साइन अप →"
                        : "Get Started — Sign Up →"}
                  </span>
                </Link>
                <Link
                  href="/login"
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-[10px] bg-[#FBF4EC] border border-[#E5D6C6] hover:border-[#C24A18] text-[#15110E] text-xs sm:text-sm font-semibold transition-colors"
                >
                  <LogIn className="w-4 h-4 text-[#C24A18]" aria-hidden="true" />
                  <span>{lang === "mr" ? "लॉगिन" : lang === "hi" ? "लॉगिन" : "Login"}</span>
                </Link>
              </>
            )}
          </div>
        </div>
      </section>

      {/* 4-Step Citizen Journey */}
      <section className="bg-[#FFFDFB] rounded-[16px] border border-[#E9DDD0] p-6 shadow-2xs space-y-4">
        <div>
          <h2 className="font-serif text-lg sm:text-xl font-bold text-[#15110E]">
            {copy.journeyHeading}
          </h2>
          <p className="text-xs sm:text-sm text-[#6B615A] mt-0.5">{copy.journeySub}</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {copy.steps.map((step, idx) => {
            const Icon = stepIcons[idx] ?? Sparkles;
            return (
              <div
                key={step.title}
                className="rounded-xl bg-[#FDF8F3] border border-[#E9DDD0] p-4 space-y-2.5 flex flex-col justify-between"
              >
                <div className="space-y-2">
                  <div className="w-9 h-9 rounded-lg bg-[#FCEEE5] border border-[#E8D7C3] flex items-center justify-center text-[#C24A18]">
                    <Icon className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <h3 className="font-bold text-sm text-[#15110E]">{step.title}</h3>
                  <p className="text-xs text-[#6B615A] leading-relaxed">{step.desc}</p>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 6-Agent AI Pipeline */}
      <section className="bg-[#FFFDFB] rounded-[16px] border border-[#E9DDD0] p-6 shadow-2xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-serif text-lg sm:text-xl font-bold text-[#15110E] flex items-center gap-2">
              <Bot className="w-5 h-5 text-[#173B5E]" aria-hidden="true" />
              <span>{copy.aiHeading}</span>
            </h2>
            <p className="text-xs sm:text-sm text-[#6B615A] mt-0.5">{copy.aiSub}</p>
          </div>
          {slaSummary && (
            <span className="px-3 py-1 rounded-full bg-[#E3EFE6] border border-[#CBE0D1] text-[11px] font-semibold text-[#2F6B4F]">
              {lang === "mr"
                ? `${formatLocalizedNumber(categories.length, lang)} श्रेणी • ${toLocalizedDigits(slaSummary.min, lang)}–${toLocalizedDigits(slaSummary.max, lang)} दिवस SLA (${formatLocalizedNumber(slaSummary.sensitiveCount, lang)} संवेदनशील नियम)`
                : lang === "hi"
                  ? `${formatLocalizedNumber(categories.length, lang)} श्रेणियाँ • ${toLocalizedDigits(slaSummary.min, lang)}–${toLocalizedDigits(slaSummary.max, lang)} दिन SLA (${formatLocalizedNumber(slaSummary.sensitiveCount, lang)} संवेदनशील नियम)`
                  : `${categories.length} Categories • ${slaSummary.min}–${slaSummary.max}d SLA (${slaSummary.sensitiveCount} Sensitive Policy Rules)`}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {copy.agents.map((ag, idx) => {
            const Icon = agentIcons[idx] ?? Bot;
            return (
              <div
                key={ag.name}
                className="rounded-xl bg-[#FDF8F3] border border-[#E9DDD0] p-4 space-y-1.5"
              >
                <div className="flex items-center gap-2">
                  <span className="w-7 h-7 rounded-md bg-[#EAF0F6] text-[#173B5E] flex items-center justify-center shrink-0">
                    <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                  </span>
                  <h3 className="text-xs sm:text-sm font-bold text-[#15110E]">{ag.name}</h3>
                </div>
                <p className="text-xs text-[#6B615A] leading-relaxed">{ag.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Status Guide */}
      <section className="bg-[#FFFDFB] rounded-[16px] border border-[#E9DDD0] p-6 shadow-2xs space-y-4">
        <h3 className="font-serif text-base font-bold text-[#15110E]">{copy.statusHeading}</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {statusGuide.map((item) => (
            <div
              key={item.status}
              className="rounded-lg bg-[#FDF8F3] border border-[#E9DDD0] p-3.5 space-y-1.5"
            >
              <StatusBadge status={item.status} />
              <p className="text-xs text-[#6B615A] leading-relaxed">{item.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Interactive FAQs */}
      <section className="bg-[#FFFDFB] rounded-[16px] border border-[#E9DDD0] p-6 shadow-2xs space-y-4">
        <h3 className="font-serif text-base font-bold text-[#15110E]">{copy.faqHeading}</h3>
        <div className="divide-y divide-slate-200 border border-[#E9DDD0] rounded-lg overflow-hidden">
          {faqs.map((faq, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div key={faq.q} className="bg-[#FFFDFB]">
                <button
                  type="button"
                  onClick={() => setOpenFaq(isOpen ? null : idx)}
                  aria-expanded={isOpen}
                  className="w-full px-4 py-3.5 text-left flex items-center justify-between gap-3 hover:bg-[#FBF4EC] transition-colors cursor-pointer"
                >
                  <span className="text-xs sm:text-sm font-bold text-[#15110E]">{faq.q}</span>
                  {isOpen ? (
                    <ChevronUp className="w-4 h-4 text-[#C24A18] shrink-0" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-[#6B615A] shrink-0" aria-hidden="true" />
                  )}
                </button>
                {isOpen && (
                  <div className="px-4 pb-4 text-xs sm:text-sm text-[#6B615A] leading-relaxed bg-[#FDF8F3] border-t border-[#EFE5DA] pt-3 animate-fade-slide-up">
                    {faq.a}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
