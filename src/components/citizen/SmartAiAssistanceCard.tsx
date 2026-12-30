"use client";

import React from "react";
import {
  Activity,
  Building2,
  CheckCircle2,
  GitMerge,
  Languages,
  Layers,
  Loader2,
  Route,
  Sparkles,
} from "lucide-react";
import { PolicyFlagBadge, PriorityBadge } from "@/components/Badges";
import { toLocalizedDigits, type LangCode, type UI_COPY } from "@/lib/i18n";
import { usePortalLang } from "@/lib/use-portal-lang";
import type { TriagePreviewResult } from "@/lib/types";

type CopyType = (typeof UI_COPY)["en"];

interface SmartAiAssistanceCardProps {
  t: CopyType;
  livePreview: TriagePreviewResult | null;
  analyzingLive: boolean;
}

export function SmartAiAssistanceCard({
  t,
  livePreview,
  analyzingLive,
}: SmartAiAssistanceCardProps) {
  const [lang] = usePortalLang();
  const CAPABILITIES_BY_LANG: Record<LangCode, Array<{ icon: typeof Languages; title: string; desc: string }>> = {
    en: [
      {
        icon: Languages,
        title: "AI Complaint Understanding",
        desc: "Reads English, Hindi, and Marathi complaints while preserving your original words.",
      },
      {
        icon: Layers,
        title: "Automatic Categorization",
        desc: "Maps issues against 30 official Category Master rules with SLA & sensitivity checks.",
      },
      {
        icon: GitMerge,
        title: "Duplicate & Cluster Detection",
        desc: "Detects related complaints in the same taluka & locality within a 14-day window.",
      },
      {
        icon: Building2,
        title: "Department Identification",
        desc: "Matches the responsible Nanded district department across 20 civic units.",
      },
      {
        icon: Activity,
        title: "Priority Assessment",
        desc: "Evaluates severity, urgency, and affected population against SLA targets.",
      },
      {
        icon: Route,
        title: "Transparent Routing",
        desc: "Shows you every decision before submission; sensitive cases route to human officers.",
      },
    ],
    hi: [
      {
        icon: Languages,
        title: "AI शिकायत समझ",
        desc: "अंग्रेज़ी, हिंदी और मराठी शिकायतों को आपके मूल शब्दों को सुरक्षित रखते हुए समझता है।",
      },
      {
        icon: Layers,
        title: "स्वचालित वर्गीकरण",
        desc: "SLA और संवेदनशीलता जांच के साथ 30 आधिकारिक श्रेणी मास्टर नियमों से मिलान करता है।",
      },
      {
        icon: GitMerge,
        title: "डुप्लिकेट और क्लस्टर पहचान",
        desc: "14 दिनों की अवधि में एक ही तालुका व क्षेत्र की समान शिकायतों को पहचानता है।",
      },
      {
        icon: Building2,
        title: "विभाग की पहचान",
        desc: "20 जिला इकाइयों में से जिम्मेदार नांदेड़ विभाग से त्वरित मिलान करता है।",
      },
      {
        icon: Activity,
        title: "प्राथमिकता मूल्यांकन",
        desc: "गंभीरता, तात्कालिकता और प्रभावित आबादी के आधार पर SLA लक्ष्य तय करता है।",
      },
      {
        icon: Route,
        title: "पारदर्शी रूटिंग",
        desc: "सबमिशन से पहले हर निर्णय दिखाता है; संवेदनशील मामले मानव अधिकारियों को जाते हैं।",
      },
    ],
    mr: [
      {
        icon: Languages,
        title: "एआय तक्रार आकलन",
        desc: "तुमचे मूळ शब्द जतन करून इंग्रजी, हिंदी आणि मराठी तक्रारी अचूक समजते.",
      },
      {
        icon: Layers,
        title: "स्वयंचलित श्रेणी वर्गीकरण",
        desc: "SLA आणि संवेदनशीलता तपासणीसह ३० अधिकृत श्रेणी मास्टर नियमांनुसार वर्गीकरण.",
      },
      {
        icon: GitMerge,
        title: "डुप्लिकेट व समूह ओळख",
        desc: "१४ दिवसांच्या कालावधीत एकाच तालुक्यातील व परिसरातील संबंधित तक्रारी शोधते.",
      },
      {
        icon: Building2,
        title: "जबाबदार विभाग निश्चिती",
        desc: "२० नागरी विभागांपैकी नांदेड जिल्ह्यातील योग्य विभागाशी त्वरित जोडणी.",
      },
      {
        icon: Activity,
        title: "प्राधान्यक्रम मूल्यमापन",
        desc: "तीव्रता, निकड आणि प्रभावित नागरिकांच्या आधारे SLA लक्ष्यांनुसार प्राधान्य ठरवते.",
      },
      {
        icon: Route,
        title: "पारदर्शक मार्गनिर्देशन",
        desc: "सबमिट करण्यापूर्वी प्रत्येक निर्णय दाखवते; संवेदनशील प्रकरणे मानवी अधिकाऱ्यांकडे जातात.",
      },
    ],
  };
  const capabilities = CAPABILITIES_BY_LANG[lang];

  return (
    <section
      aria-label={t.aiCardTitle}
      className="bg-[#FFFDFB] rounded-lg border border-[#E9DDD0] shadow-2xs overflow-hidden"
    >
      <div className="bg-[#C24A18] px-5 py-4 text-white flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-[#FFFDFB]/10 border border-white/15 flex items-center justify-center shrink-0">
            <Sparkles className="w-4 h-4 text-[#2F6B4F]" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 className="font-serif text-sm font-bold leading-tight truncate">{t.aiCardTitle}</h2>
            <p className="text-[11px] text-slate-300 truncate">{t.aiCardSubtitle}</p>
          </div>
        </div>
        {analyzingLive && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#FFFDFB]/15 text-[11px] font-medium text-blue-100 shrink-0">
            <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
            {lang === "mr" ? "थेट" : lang === "hi" ? "लाइव" : "Live"}
          </span>
        )}
      </div>

      <div className="p-5 space-y-4">
        {livePreview ? (
          <div className="rounded-lg bg-[#FDF8F3] border border-[#E9DDD0] p-3.5 space-y-3 animate-fade-slide-up">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-[#C24A18]">
                <span className="w-2 h-2 rounded-full bg-[#2F6B4F] animate-pulse" aria-hidden="true" />
                {t.liveAiBadge}
              </span>
              <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-[#FFFDFB] border border-[#E9DDD0] text-[#C24A18]">
                {toLocalizedDigits(Math.round(livePreview.confidence * 100), lang)}%{" "}
                {lang === "mr" ? "खात्री" : lang === "hi" ? "विश्वास" : "confidence"}
              </span>
            </div>

            <div className="space-y-2 text-xs">
              <div className="bg-[#FFFDFB] rounded-lg p-2.5 border border-[#E9DDD0]">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-[#6B615A]">
                  {lang === "mr" ? "श्रेणी व विभाग" : lang === "hi" ? "श्रेणी और विभाग" : "Category & Department"}
                </div>
                <div className="font-bold text-[#15110E] mt-0.5">
                  {livePreview.category.category_id}: {livePreview.category.subcategory}
                </div>
                <div className="text-[#2B2420] mt-0.5">
                  → {livePreview.department.department_name}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 bg-[#FFFDFB] rounded-lg p-2.5 border border-[#E9DDD0]">
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-[#6B615A]">
                    {lang === "mr" ? "प्राधान्य व SLA" : lang === "hi" ? "प्राथमिकता व SLA" : "Priority & SLA"}
                  </div>
                  <div className="mt-1 flex items-center gap-2">
                    <PriorityBadge priority={livePreview.priority} />
                    <span className="text-[11px] font-medium text-[#2B2420]">
                      {lang === "mr"
                        ? `${toLocalizedDigits(livePreview.category.sla_days, lang)} दिवस`
                        : lang === "hi"
                          ? `${toLocalizedDigits(livePreview.category.sla_days, lang)} दिन`
                          : `${livePreview.category.sla_days} day(s)`}
                    </span>
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-[#6B615A]">
                    {lang === "mr" ? "पूर्णता" : lang === "hi" ? "पूर्णता" : "Completeness"}
                  </div>
                  <div
                    className={`mt-1 text-[11px] font-bold ${
                      livePreview.completenessStatus === "COMPLETE"
                        ? "text-[#2F6B4F]"
                        : "text-amber-700"
                    }`}
                  >
                    {livePreview.completenessStatus === "COMPLETE"
                      ? lang === "mr"
                        ? "पूर्ण"
                        : lang === "hi"
                          ? "पूर्ण"
                          : "Complete"
                      : lang === "mr"
                        ? "अधिक माहिती हवी"
                        : lang === "hi"
                          ? "अतिरिक्त जानकारी"
                          : "Needs Info"}
                  </div>
                </div>
              </div>

              {(livePreview.incidentMatchStatus !== "NONE" || livePreview.similarCases.length > 0) && (
                <div className="bg-[#FFFDFB] rounded-lg p-2.5 border border-[#E9DDD0] space-y-1">
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-[#6B615A]">
                    {lang === "mr"
                      ? "डुप्लिकेट / घटना तपासणी"
                      : lang === "hi"
                        ? "डुप्लिकेट / घटना जांच"
                        : "Duplicate / Incident Check"}
                  </div>
                  {livePreview.incidentMatchStatus === "CONFIRMED_GROUP" ? (
                    <div className="text-[11px] font-semibold text-[#2F6B4F] flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {lang === "mr" ? "जुळते:" : lang === "hi" ? "मेल:" : "Matches"}{" "}
                        {livePreview.matchedIncident
                          ? `${livePreview.matchedIncident.incident_id}`
                          : `${livePreview.possibleMatchGrievanceId}`}
                      </span>
                    </div>
                  ) : livePreview.incidentMatchStatus === "POSSIBLE_MATCH" ? (
                    <div className="text-[11px] font-medium text-amber-800">
                      {lang === "mr"
                        ? `${livePreview.possibleMatchGrievanceId} शी संभाव्य जुळणी (अधिकारी पुनरावलोकनासाठी)`
                        : lang === "hi"
                          ? `${livePreview.possibleMatchGrievanceId} से संभावित मेल (अधिकारी समीक्षा हेतु)`
                          : `Possible match with ${livePreview.possibleMatchGrievanceId} (for officer review)`}
                    </div>
                  ) : (
                    <div className="text-[11px] text-[#6B615A]">
                      {lang === "mr"
                        ? `जिल्हा नोंदींमध्ये ${toLocalizedDigits(livePreview.similarCases.length, lang)} संबंधित मागील प्रकरणे आढळली`
                        : lang === "hi"
                          ? `जिला रिकॉर्ड में ${toLocalizedDigits(livePreview.similarCases.length, lang)} संबंधित पिछले मामले मिले`
                          : `${livePreview.similarCases.length} related past case(s) found in district memory`}
                    </div>
                  )}
                </div>
              )}

              {livePreview.policyFlags.length > 0 && (
                <div className="flex flex-wrap gap-1 pt-0.5">
                  {livePreview.policyFlags.map((flag) => (
                    <PolicyFlagBadge key={flag} flag={flag} />
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="rounded-lg bg-[#FDF8F3] border border-dashed border-slate-300 px-3.5 py-3 text-xs text-[#6B615A] leading-relaxed">
            {t.liveAiIdleHint}
          </div>
        )}

        <ul className="space-y-2.5">
          {capabilities.map((item) => {
            const Icon = item.icon;
            return (
              <li key={item.title} className="flex items-start gap-2.5">
                <div className="w-7 h-7 rounded-md bg-[#FCEEE5] border border-blue-100 flex items-center justify-center shrink-0 mt-0.5">
                  <Icon className="w-3.5 h-3.5 text-[#C24A18]" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[#15110E]">{item.title}</div>
                  <p className="text-[11px] text-[#6B615A] leading-snug mt-0.5">{item.desc}</p>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
