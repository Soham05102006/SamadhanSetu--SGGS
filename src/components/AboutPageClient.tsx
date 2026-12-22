"use client";

import React from "react";
import Link from "next/link";
import {
  ArrowRight,
  Bot,
  Building2,
  CheckCircle2,
  FileText,
  HelpCircle,
  Languages,
  Lock,
  ShieldCheck,
  UserCheck,
} from "lucide-react";
import { LandingFooter } from "@/components/landing/LandingFooter";
import { LandingNavbar } from "@/components/landing/LandingNavbar";
import type { LangCode } from "@/lib/i18n";
import type { SessionContext } from "@/lib/types";
import { usePortalLang } from "@/lib/use-portal-lang";
import { usePortalSession } from "@/lib/use-portal-session";

interface AboutPageClientProps {
  stats: {
    totalDepartments: number;
    totalCategories: number;
    totalComplaints: number;
    resolvedComplaints: number;
    processingComplaints: number;
  };
  initialSession?: SessionContext | null;
}

interface AboutCopy {
  badge: string;
  heroTitle: string;
  heroHighlight: string;
  heroDesc: string;
  snapshotTitle: string;
  snapshotSub: string;
  statDepts: string;
  statCats: string;
  statCases: string;
  statResolved: string;
  pillarsTag: string;
  pillarsTitle: string;
  pillarsSub: string;
  pillars: Array<{ title: string; desc: string }>;
  governanceTag: string;
  governanceTitle: string;
  governanceSub: string;
  aiCardTitle: string;
  aiPoints: string[];
  humanCardTitle: string;
  humanPoints: string[];
  demoNoteTitle: string;
  demoNoteBody: string;
  ctaTitle: string;
  ctaSub: string;
  ctaSubmit: string;
  ctaHelp: string;
  ctaLogin: string;
  ctaProfile: string;
}

const ABOUT_COPY: Record<LangCode, AboutCopy> = {
  en: {
    badge: "About SamadhanSetu • Nanded District",
    heroTitle: "Bridging Citizens & Civic Governance with ",
    heroHighlight: "Trust & Accountability",
    heroDesc:
      "SamadhanSetu is a multilingual civic grievance redressal platform built for Nanded District. It pairs responsible AI triage with mandatory human officer review so every citizen voice is heard, routed accurately, and tracked end-to-end.",
    snapshotTitle: "District Platform Snapshot",
    snapshotSub: "Configured civic workflows in synthetic Nanded demo mode",
    statDepts: "Civic Departments",
    statCats: "Service Categories",
    statCases: "Tracked Grievances",
    statResolved: "Resolved Cases",
    pillarsTag: "Citizen Protection First",
    pillarsTitle: "Built on Three Core Commitments",
    pillarsSub:
      "Every design choice prioritizes citizen dignity, data privacy, and transparent resolution.",
    pillars: [
      {
        title: "Multilingual & Verbatim Preservation",
        desc: "Submit grievances in English, Hindi, or Marathi. Your original wording is stored verbatim alongside structured summaries—never silently altered.",
      },
      {
        title: "Privacy & Sensitive Case Safeguards",
        desc: "Complaints in sensitive categories automatically mask citizen identity details and bypass auto-actions for mandatory human officer review.",
      },
      {
        title: "Individual Traceability & Audit Trail",
        desc: "Even when similar issues are grouped into a district incident cluster, each citizen keeps an independent Grievance ID and timeline.",
      },
    ],
    governanceTag: "Responsible AI + Human Oversight",
    governanceTitle: "How AI Assists & Officers Decide",
    governanceSub:
      "AI accelerates triage and reduces misrouting, while accountable municipal officers stay in full control of decisions.",
    aiCardTitle: "What the 6-Agent AI Assists With",
    aiPoints: [
      "Extracts structured location, urgency, and category in EN / HI / MR.",
      "Flags incomplete submissions early with clear citizen prompts.",
      "Detects related neighborhood incidents and SLA breach risks.",
      "Checks department policy boundaries before suggesting routing.",
    ],
    humanCardTitle: "What Human Officers Always Control",
    humanPoints: [
      "Mandatory review for sensitive, low-confidence, and disputed cases.",
      "Field inspection, work order assignment, and citizen follow-ups.",
      "Verified closure remarks and evidence updates on the complaint.",
      "Escalation and reopen review whenever a citizen disputes resolution.",
    ],
    demoNoteTitle: "Academic & Hackathon Demo Transparency",
    demoNoteBody:
      "This SamadhanSetu environment runs in hackathon demonstration mode using synthetic Nanded district departments, sample officer queues, and simulated notification logs. No live government portals or external citizen records are modified.",
    ctaTitle: "Need to raise an issue or understand the process?",
    ctaSub: "Submit a grievance in your preferred language or inspect the 4-step workflow.",
    ctaSubmit: "Submit a Complaint",
    ctaHelp: "How It Works",
    ctaLogin: "Login / Sign Up",
    ctaProfile: "My Profile & Cases",
  },
  hi: {
    badge: "समाधानसेतु के बारे में • नांदेड़ जिला",
    heroTitle: "नागरिकों और प्रशासन के बीच ",
    heroHighlight: "विश्वास और जवाबदेही का सेतु",
    heroDesc:
      "समाधानसेतु नांदेड़ जिले के लिए तैयार एक बहुभाषी जन-शिकायत निवारण मंच है। यह ज़िम्मेदार एआई रूटिंग को अनिवार्य मानवीय अधिकारी समीक्षा के साथ जोड़ता है ताकि हर नागरिक की आवाज़ सही विभाग तक पहुँचे और ट्रैक की जा सके।",
    snapshotTitle: "जिला मंच सारांश",
    snapshotSub: "नांदेड़ डेमो मोड में कॉन्फ़िगर किए गए नागरिक सेवा कार्यप्रवाह",
    statDepts: "नागरिक विभाग",
    statCats: "सेवा श्रेणियाँ",
    statCases: "दर्ज शिकायतें",
    statResolved: "समाधान मामले",
    pillarsTag: "नागरिक सुरक्षा सर्वोपरि",
    pillarsTitle: "तीन मुख्य प्रतिबद्धताएँ",
    pillarsSub: "हर निर्णय में नागरिक सम्मान, गोपनीयता और पारदर्शिता को प्राथमिकता दी गई है।",
    pillars: [
      {
        title: "बहुभाषी और मूल पाठ संरक्षण",
        desc: "अंग्रेजी, हिंदी या मराठी में शिकायत दर्ज करें। आपका मूल विवरण बिना किसी बदलाव के सुरक्षित रखा जाता है।",
      },
      {
        title: "गोपनीयता और संवेदनशील सुरक्षा",
        desc: "संवेदनशील श्रेणियों में नागरिक की पहचान स्वतः छुपाई जाती है और ऐसे मामले सीधे मानव अधिकारी समीक्षा के लिए जाते हैं।",
      },
      {
        title: "व्यक्तिगत ट्रैकिंग और ऑडिट लॉग",
        desc: "एक जैसे मामलों का समूह बनने पर भी हर नागरिक के पास अपनी अलग शिकायत आईडी और पूरा टाइमलाइन इतिहास रहता है।",
      },
    ],
    governanceTag: "ज़िम्मेदार एआई + मानवीय निगरानी",
    governanceTitle: "एआई सहायता और अधिकारी निर्णय",
    governanceSub: "एआई जांच और रूटिंग तेज़ करता है, जबकि अंतिम निर्णय हमेशा जिम्मेदार अधिकारियों के पास रहता है।",
    aiCardTitle: "6-एजेंट एआई क्या सहायता करता है",
    aiPoints: [
      "अंग्रेजी, हिंदी और मराठी में स्थान, तात्कालिकता और श्रेणी निकालता है।",
      "अधूरी जानकारी होने पर नागरिक को स्पष्ट सुधार संकेत देता है।",
      "आस-पास की मिलती-जुलती घटनाओं और SLA जोखिम की पहचान करता है।",
      "विभाग सुझाव से पहले नीति नियमों की जांच करता है।",
    ],
    humanCardTitle: "मानव अधिकारी क्या नियंत्रित करते हैं",
    humanPoints: [
      "संवेदनशील, कम-विश्वास और विवादित मामलों की अनिवार्य समीक्षा।",
      "मैदानी निरीक्षण, कार्य आवंटन और नागरिक से अतिरिक्त जानकारी मांगना।",
      "सत्यापित समाधान टिप्पणी और कार्य प्रगति अपडेट।",
      "नागरिक द्वारा असहमति जताने पर पुनः खोलने और उच्च अधिकारी को भेजने की समीक्षा।",
    ],
    demoNoteTitle: "डेमो पारदर्शिता सूचना",
    demoNoteBody:
      "यह समाधानसेतु पोर्टल सिंथेटिक नांदेड़ जिला विभागों, नमूना अधिकारी कतारों और मॉक सूचनाओं के साथ डेमो मोड में चलता है। किसी भी वास्तविक सरकारी प्रणाली से संपर्क नहीं किया जाता है।",
    ctaTitle: "क्या आप कोई समस्या दर्ज करना या प्रक्रिया समझना चाहते हैं?",
    ctaSub: "अपनी पसंदीदा भाषा में शिकायत दर्ज करें या 4-चरणीय प्रक्रिया देखें।",
    ctaSubmit: "शिकायत दर्ज करें",
    ctaHelp: "यह कैसे काम करता है",
    ctaLogin: "लॉगिन / साइन अप",
    ctaProfile: "मेरी प्रोफ़ाइल व मामले",
  },
  mr: {
    badge: "समाधानसेतू विषयी • नांदेड जिल्हा",
    heroTitle: "नागरिक आणि प्रशासनादरम्यान ",
    heroHighlight: "विश्वास आणि उत्तरदायित्वाचा सेतू",
    heroDesc:
      "समाधानसेतू हे नांदेड जिल्ह्यासाठी तयार केलेले बहुभाषिक नागरी तक्रार निवारण व्यासपीठ आहे. यात जबाबदार AI वर्गीकरण आणि अनिवार्य मानवी अधिकारी पडताळणी यांचा समन्वय आहे, ज्यामुळे प्रत्येक तक्रार योग्य विभागाकडे पोहोचते.",
    snapshotTitle: "जिल्हा पोर्टल आढावा",
    snapshotSub: "नांदेड डेमो मोडमधील कॉन्फिगर केलेली नागरी सेवा प्रणाली",
    statDepts: "नागरी विभाग",
    statCats: "सेवा श्रेणी",
    statCases: "नोंदवलेल्या तक्रारी",
    statResolved: "सोडवलेली प्रकरणे",
    pillarsTag: "नागरिक संरक्षण प्रथम",
    pillarsTitle: "आमची तीन मुख्य तत्त्वे",
    pillarsSub: "प्रत्येक रचनेत नागरिकांचा सन्मान, गोपनीयता आणि पारदर्शकता केंद्रस्थानी आहे.",
    pillars: [
      {
        title: "बहुभाषिक व मूळ मजकूर जतन",
        desc: "इंग्रजी, हिंदी किंवा मराठीत तक्रार नोंदवा. तुमचा मूळ मजकूर कोणत्याही बदलाशिवाय जसाच्या तसा जतन केला जातो.",
      },
      {
        title: "गोपनीयता व संवेदनशील संरक्षण",
        desc: "संवेदनशील तक्रारींमध्ये नागरिकाची ओळख आपोआप झाकली जाते आणि अशी प्रकरणे थेट मानवी अधिकारी पुनरावलोकनाकडे पाठवली जातात.",
      },
      {
        title: "स्वतंत्र ट्रॅकिंग व ऑडिट नोंद",
        desc: "समान तक्रारींचा समूह तयार झाला तरी प्रत्येक नागरिकाकडे स्वतःचा स्वतंत्र तक्रार क्रमांक आणि संपूर्ण टप्पे राहतात.",
      },
    ],
    governanceTag: "जबाबदार AI + मानवी नियंत्रण",
    governanceTitle: "AI सहाय्य आणि अधिकारी निर्णय",
    governanceSub: "AI तक्रार वर्गीकरण जलद करते, तर अंतिम निर्णय नेहमी जबाबदार अधिकाऱ्यांच्या नियंत्रणात राहतात.",
    aiCardTitle: "6-एजंट AI कशी मदत करते",
    aiPoints: [
      "इंग्रजी, हिंदी आणि मराठीतून ठिकाण, निकड आणि श्रेणी ओळखते.",
      "अपूर्ण तक्रारींसाठी नागरिकाला लगेच स्पष्ट सूचना देते.",
      "परिसरातील संबंधित घटना आणि SLA वेळेचा धोका ओळखते.",
      "विभाग सुचवण्यापूर्वी धोरण व नियमांची तपासणी करते.",
    ],
    humanCardTitle: "मानवी अधिकाऱ्यांचे नियंत्रण",
    humanPoints: [
      "संवेदनशील, कमी खात्रीच्या आणि वादग्रस्त प्रकरणांची अनिवार्य तपासणी.",
      "क्षेत्रीय पाहणी, कामाचे वाटप आणि नागरिकांकडे अधिक माहितीची मागणी.",
      "पडताळलेले निवारण शेरे आणि अद्ययावत स्थिती नोंदवणे.",
      "नागरिकाने असमाधान नोंदवल्यास प्रकरण पुन्हा उघडण्याचा आढावा.",
    ],
    demoNoteTitle: "डेमो पारदर्शकता सूचना",
    demoNoteBody:
      "हे समाधानसेतू पोर्टल सिंथेटिक नांदेड जिल्हा विभाग, नमुना अधिकारी रांगा आणि मॉक सूचनांसह डेमो मोडमध्ये कार्यरत आहे. कोणत्याही प्रत्यक्ष सरकारी प्रणालीशी संपर्क साधला जात नाही.",
    ctaTitle: "तक्रार नोंदवायची आहे किंवा प्रक्रिया समजून घ्यायची आहे?",
    ctaSub: "तुमच्या पसंतीच्या भाषेत तक्रार नोंदवा किंवा 4-टप्प्यांची कार्यपद्धती पहा.",
    ctaSubmit: "तक्रार नोंदवा",
    ctaHelp: "हे कसे कार्य करते",
    ctaLogin: "लॉगिन / साइन अप",
    ctaProfile: "माझी प्रोफाइल व तक्रारी",
  },
};

export function AboutPageClient({ stats, initialSession }: AboutPageClientProps) {
  const [lang, setLang] = usePortalLang();
  const { session } = usePortalSession(initialSession);
  const copy = ABOUT_COPY[lang];

  const isAuthenticated = Boolean(session.isAuthenticated && session.userId);
  const isCitizen = isAuthenticated && session.role === "CITIZEN";

  const pillarIcons = [Languages, Lock, ShieldCheck] as const;

  return (
    <div className="min-h-screen flex flex-col bg-gradient-to-b from-[#FDF8F3] to-[#FAEFE4] text-[#15110E] font-sans antialiased">
      <LandingNavbar
        activePath="about"
        lang={lang}
        onChangeLang={setLang}
        initialSession={session}
      />

      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 lg:px-12 py-10 space-y-10">
        {/* Hero / Mission Section */}
        <section className="rounded-[24px] bg-[#FFFDFB] border border-[#E9DDD0] p-7 sm:p-10 shadow-2xs grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-7 space-y-5">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#FCEEE5] border border-[#E9DDD0] text-[#C24A18] text-xs font-semibold uppercase tracking-wide">
              <Building2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{copy.badge}</span>
            </div>

            <h1 className="font-serif text-3xl sm:text-4xl lg:text-[42px] font-bold leading-[1.15] text-[#15110E]">
              {copy.heroTitle}
              <span className="text-[#C24A18]">{copy.heroHighlight}</span>
            </h1>

            <p className="text-sm sm:text-base text-[#4A423B] leading-relaxed max-w-2xl">
              {copy.heroDesc}
            </p>
          </div>

          <div className="lg:col-span-5">
            <div className="rounded-[18px] bg-[#FDF8F3] border border-[#E9DDD0] p-6 space-y-4">
              <div>
                <h2 className="font-serif text-lg font-bold text-[#15110E]">{copy.snapshotTitle}</h2>
                <p className="text-xs text-[#6B615A] mt-0.5">{copy.snapshotSub}</p>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl bg-[#FFFDFB] border border-[#E9DDD0] p-3.5">
                  <div className="text-2xl font-bold text-[#C24A18]">{stats.totalDepartments}</div>
                  <div className="text-xs text-[#4A423B] font-medium mt-0.5">{copy.statDepts}</div>
                </div>
                <div className="rounded-xl bg-[#FFFDFB] border border-[#E9DDD0] p-3.5">
                  <div className="text-2xl font-bold text-[#15110E]">{stats.totalCategories}</div>
                  <div className="text-xs text-[#4A423B] font-medium mt-0.5">{copy.statCats}</div>
                </div>
                <div className="rounded-xl bg-[#FFFDFB] border border-[#E9DDD0] p-3.5">
                  <div className="text-2xl font-bold text-[#15110E]">{stats.totalComplaints}</div>
                  <div className="text-xs text-[#4A423B] font-medium mt-0.5">{copy.statCases}</div>
                </div>
                <div className="rounded-xl bg-[#FFFDFB] border border-[#E9DDD0] p-3.5">
                  <div className="text-2xl font-bold text-[#1F7A52]">{stats.resolvedComplaints}</div>
                  <div className="text-xs text-[#4A423B] font-medium mt-0.5">{copy.statResolved}</div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Three Citizen Protection Pillars */}
        <section className="space-y-5">
          <div className="space-y-1.5">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#C24A18]">
              {copy.pillarsTag}
            </span>
            <h2 className="font-serif text-2xl sm:text-3xl font-bold text-[#15110E]">
              {copy.pillarsTitle}
            </h2>
            <p className="text-sm text-[#6B615A] max-w-2xl">{copy.pillarsSub}</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {copy.pillars.map((pillar, index) => {
              const Icon = pillarIcons[index] ?? ShieldCheck;
              return (
                <div
                  key={pillar.title}
                  className="rounded-[18px] bg-[#FFFDFB] border border-[#E9DDD0] p-6 shadow-2xs space-y-3"
                >
                  <div className="w-10 h-10 rounded-xl bg-[#FCEEE5] border border-[#E9DDD0] text-[#C24A18] flex items-center justify-center">
                    <Icon className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <h3 className="font-serif text-lg font-bold text-[#15110E]">{pillar.title}</h3>
                  <p className="text-sm text-[#6B615A] leading-relaxed">{pillar.desc}</p>
                </div>
              );
            })}
          </div>
        </section>

        {/* Responsible AI vs Human Oversight */}
        <section className="rounded-[20px] bg-[#FFFDFB] border border-[#E9DDD0] p-7 sm:p-9 shadow-2xs space-y-6">
          <div className="space-y-1.5">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#C24A18]">
              {copy.governanceTag}
            </span>
            <h2 className="font-serif text-2xl font-bold text-[#15110E]">
              {copy.governanceTitle}
            </h2>
            <p className="text-sm text-[#6B615A] max-w-2xl">{copy.governanceSub}</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="rounded-2xl bg-[#FDF8F3] border border-[#E9DDD0] p-6 space-y-4">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-lg bg-[#FCEEE5] text-[#C24A18] flex items-center justify-center shrink-0">
                  <Bot className="w-4 h-4" aria-hidden="true" />
                </span>
                <h3 className="font-serif text-base font-bold text-[#15110E]">
                  {copy.aiCardTitle}
                </h3>
              </div>
              <ul className="space-y-2.5 text-sm text-[#4A423B]">
                {copy.aiPoints.map((pt) => (
                  <li key={pt} className="flex items-start gap-2.5">
                    <CheckCircle2
                      className="w-4 h-4 text-[#C24A18] shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <span>{pt}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-2xl bg-[#FDF8F3] border border-[#E9DDD0] p-6 space-y-4">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-lg bg-[#E6F4EC] text-[#1F7A52] flex items-center justify-center shrink-0">
                  <UserCheck className="w-4 h-4" aria-hidden="true" />
                </span>
                <h3 className="font-serif text-base font-bold text-[#15110E]">
                  {copy.humanCardTitle}
                </h3>
              </div>
              <ul className="space-y-2.5 text-sm text-[#4A423B]">
                {copy.humanPoints.map((pt) => (
                  <li key={pt} className="flex items-start gap-2.5">
                    <CheckCircle2
                      className="w-4 h-4 text-[#1F7A52] shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <span>{pt}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="rounded-xl bg-[#FDF5ED] border border-[#E9DDD0] px-4 py-3.5 text-xs text-[#6B615A] leading-relaxed">
            <span className="font-semibold text-[#15110E]">{copy.demoNoteTitle}: </span>
            {copy.demoNoteBody}
          </div>
        </section>

        {/* Bottom CTA */}
        <section className="rounded-[20px] bg-[#1B1612] text-[#FDF8F3] p-7 sm:p-9 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
          <div className="space-y-1.5">
            <h2 className="font-serif text-xl sm:text-2xl font-bold">{copy.ctaTitle}</h2>
            <p className="text-sm text-[#C8BDB2]">{copy.ctaSub}</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Link
              href="/citizen?tab=submit"
              className="h-10 px-4 rounded-xl bg-[#C24A18] hover:bg-[#A63D12] text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors"
            >
              <FileText className="w-4 h-4" aria-hidden="true" />
              <span>{copy.ctaSubmit}</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
            <Link
              href="/citizen?tab=help"
              className="h-10 px-4 rounded-xl bg-[#2B231D] hover:bg-[#3A3028] border border-[#453A31] text-[#FDF8F3] text-sm font-medium inline-flex items-center gap-2 transition-colors"
            >
              <HelpCircle className="w-4 h-4" aria-hidden="true" />
              <span>{copy.ctaHelp}</span>
            </Link>
            {isCitizen ? (
              <Link
                href="/citizen/profile"
                className="h-10 px-4 rounded-xl bg-[#FFFDFB] hover:bg-[#F7ECDF] text-[#15110E] text-sm font-semibold inline-flex items-center gap-2 transition-colors"
              >
                <span>{copy.ctaProfile}</span>
              </Link>
            ) : !isAuthenticated ? (
              <Link
                href="/login"
                className="h-10 px-4 rounded-xl bg-[#FFFDFB] hover:bg-[#F7ECDF] text-[#15110E] text-sm font-semibold inline-flex items-center gap-2 transition-colors"
              >
                <span>{copy.ctaLogin}</span>
              </Link>
            ) : null}
          </div>
        </section>
      </main>

      <LandingFooter />
    </div>
  );
}
