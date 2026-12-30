"use client";

import React from "react";
import {
  Building2,
  CheckCircle2,
  Clock,
  FileCheck2,
  SearchCheck,
  ShieldCheck,
} from "lucide-react";
import { toLocalizedDigits, type LangCode } from "@/lib/i18n";
import type { CategoryRecord } from "@/lib/types";

interface WhatHappensNextTimelineProps {
  lang: LangCode;
  categories: CategoryRecord[];
  selectedCategoryId?: string;
}

const COPY: Record<
  LangCode,
  {
    title: string;
    subtitle: string;
    slaBadgePrefix: string;
    disclaimer: string;
    stages: Array<{ title: string; desc: string }>;
  }
> = {
  en: {
    title: "What Happens Next?",
    subtitle: "Transparent 5-stage redressal lifecycle after you submit your grievance.",
    slaBadgePrefix: "Configured Category SLA",
    disclaimer:
      "Shown timelines are expected estimates from configured category SLA targets, not guaranteed deadlines.",
    stages: [
      {
        title: "1. Complaint Submitted",
        desc: "You receive a unique Grievance ID and tracking link immediately upon confirmation.",
      },
      {
        title: "2. Initial Verification",
        desc: "Intake & AI-assisted classification checks completeness, sensitive flags, and duplicate incidents.",
      },
      {
        title: "3. Assigned to Relevant Department",
        desc: "Routed to the responsible district department and concerned officer for action.",
      },
      {
        title: "4. Investigation & Action",
        desc: "Departmental or field staff inspect the site, request clarification if needed, and record work updates.",
      },
      {
        title: "5. Resolution & Citizen Feedback",
        desc: "Officer posts resolution remarks and evidence; you can review, give feedback, or request reopening.",
      },
    ],
  },
  hi: {
    title: "आगे क्या होगा?",
    subtitle: "शिकायत दर्ज करने के बाद 5-चरणीय पारदर्शी निवारण प्रक्रिया।",
    slaBadgePrefix: "निर्धारित श्रेणी SLA",
    disclaimer:
      "दिखाई गई समय-सीमा निर्धारित श्रेणी SLA लक्ष्यों पर आधारित अनुमानित अवधि है, गारंटीकृत समय-सीमा नहीं।",
    stages: [
      {
        title: "1. शिकायत दर्ज",
        desc: "पुष्टि के तुरंत बाद आपको एक यूनिक शिकायत आईडी और ट्रैकिंग लिंक प्राप्त होता है।",
      },
      {
        title: "2. प्रारंभिक सत्यापन",
        desc: "प्राथमिक जांच और एआई-सहायता प्राप्त वर्गीकरण से विवरण, संवेदनशीलता और डुप्लिकेट की जांच होती है।",
      },
      {
        title: "3. संबंधित विभाग को आवंटन",
        desc: "कार्रवाई के लिए शिकायत को जिम्मेदार जिला विभाग और अधिकारी को भेजा जाता है।",
      },
      {
        title: "4. जांच और कार्रवाई",
        desc: "विभागीय या फील्ड स्टाफ स्थल का निरीक्षण करता है, आवश्यकता होने पर जानकारी मांगता है और प्रगति दर्ज करता है।",
      },
      {
        title: "5. समाधान और नागरिक प्रतिक्रिया",
        desc: "अधिकारी समाधान विवरण और प्रमाण साझा करते हैं; आप समीक्षा, फीडबैक या पुनः खोलने का अनुरोध कर सकते हैं।",
      },
    ],
  },
  mr: {
    title: "पुढे काय होईल?",
    subtitle: "तक्रार नोंदवल्यानंतरची ५-टप्प्यांची पारदर्शक निवारण प्रक्रिया.",
    slaBadgePrefix: "निश्चित प्रवर्ग SLA",
    disclaimer:
      "दाखवलेली कालमर्यादा प्रवर्ग SLA लक्ष्यांवर आधारित अपेक्षित अंदाज आहे, हमी दिलेली अंतिम मुदत नाही.",
    stages: [
      {
        title: "१. तक्रार नोंदवली",
        desc: "पुष्टीनंतर तुम्हाला तात्काळ युनिक तक्रार क्रमांक आणि ट्रॅकिंग लिंक मिळते.",
      },
      {
        title: "२. प्राथमिक पडताळणी",
        desc: "प्राथमिक तपासणी व एआय-सहाय्यित वर्गीकरणाद्वारे तपशील, संवेदनशीलता आणि डुप्लिकेट तपासले जातात.",
      },
      {
        title: "३. संबंधित विभागाकडे नेमणूक",
        desc: "पुढील कार्यवाहीसाठी तक्रार जबाबदार जिल्हा विभाग आणि अधिकाऱ्याकडे पाठवली जाते.",
      },
      {
        title: "४. तपासणी आणि कार्यवाही",
        desc: "विभागीय किंवा क्षेत्रीय कर्मचारी पाहणी करतात, आवश्यक असल्यास माहिती मागवतात आणि कामाची नोंद करतात.",
      },
      {
        title: "५. निवारण आणि नागरिक अभिप्राय",
        desc: "अधिकारी निवारण तपशील व पुरावे नोंदवतात; तुम्ही अभिप्राय देऊ शकता किंवा पुनर्विचारणाची विनंती करू शकता.",
      },
    ],
  },
};

const STAGE_ICONS = [FileCheck2, ShieldCheck, Building2, SearchCheck, CheckCircle2];

export function WhatHappensNextTimeline({
  lang,
  categories,
  selectedCategoryId,
}: WhatHappensNextTimelineProps) {
  const c = COPY[lang];
  const selectedCat = selectedCategoryId
    ? categories.find((cat) => cat.category_id === selectedCategoryId)
    : undefined;

  const slaDaysList = categories
    .map((cat) => Number(cat.sla_days))
    .filter((n) => Number.isFinite(n) && n > 0);
  const minSla = slaDaysList.length ? Math.min(...slaDaysList) : null;
  const maxSla = slaDaysList.length ? Math.max(...slaDaysList) : null;

  const expectedSlaLabel = selectedCat?.sla_days
    ? lang === "mr"
      ? `${toLocalizedDigits(selectedCat.sla_days, lang)} दिवस (${selectedCat.subcategory})`
      : lang === "hi"
        ? `${toLocalizedDigits(selectedCat.sla_days, lang)} दिन (${selectedCat.subcategory})`
        : `${selectedCat.sla_days} day(s) (${selectedCat.subcategory})`
    : minSla !== null && maxSla !== null
      ? minSla === maxSla
        ? lang === "mr"
          ? `${toLocalizedDigits(minSla, lang)} दिवस`
          : lang === "hi"
            ? `${toLocalizedDigits(minSla, lang)} दिन`
            : `${minSla} day(s)`
        : lang === "mr"
          ? `${toLocalizedDigits(minSla, lang)}–${toLocalizedDigits(maxSla, lang)} दिवस (प्रवर्गानुसार)`
          : lang === "hi"
            ? `${toLocalizedDigits(minSla, lang)}–${toLocalizedDigits(maxSla, lang)} दिन (श्रेणी के अनुसार)`
            : `${minSla}–${maxSla} days (by category)`
      : null;

  return (
    <section
      aria-labelledby="what-happens-next-heading"
      className="bg-[#FFFDFB] rounded-lg border border-[#E9DDD0] p-4 sm:p-5 shadow-2xs space-y-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-2.5 border-b border-[#EFE5DA] pb-3">
        <div>
          <h2
            id="what-happens-next-heading"
            className="font-serif text-base sm:text-lg font-bold text-[#15110E]"
          >
            {c.title}
          </h2>
          <p className="text-xs text-[#5D534A] mt-0.5">{c.subtitle}</p>
        </div>
        {expectedSlaLabel && (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#F7ECDF] border border-[#E8D7C3] text-[11px] font-semibold text-[#6B4A35]">
            <Clock className="w-3.5 h-3.5 text-[#C24A18] shrink-0" aria-hidden="true" />
            <span>
              {c.slaBadgePrefix}: {expectedSlaLabel}
            </span>
          </span>
        )}
      </div>

      <ol className="space-y-3">
        {c.stages.map((stage, idx) => {
          const Icon = STAGE_ICONS[idx];
          return (
            <li key={stage.title} className="flex items-start gap-3">
              <div className="w-7 h-7 rounded-full bg-[#FCEEE5] border border-[#E5B89B] flex items-center justify-center shrink-0 mt-0.5">
                <Icon className="w-3.5 h-3.5 text-[#C24A18]" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="text-xs sm:text-sm font-bold text-[#15110E]">{stage.title}</p>
                <p className="text-xs text-[#5D534A] leading-relaxed mt-0.5">{stage.desc}</p>
              </div>
            </li>
          );
        })}
      </ol>

      <p className="text-[11px] text-[#6B615A] bg-[#FDF8F3] border border-[#EFE5DA] rounded-md px-3 py-2">
        {c.disclaimer}
      </p>
    </section>
  );
}
