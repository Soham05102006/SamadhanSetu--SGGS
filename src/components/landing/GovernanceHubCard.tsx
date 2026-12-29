"use client";

import React from "react";
import Image from "next/image";
import { CheckCircle2, FileText, Settings } from "lucide-react";
import { AnimatedNumber } from "@/components/core/animated-number";
import { HOME_COPY, type LangCode } from "@/lib/i18n";

const HUB_STAT_LABELS: Record<
  LangCode,
  { totalTitle: string; solvedTitle: string }
> = {
  en: {
    totalTitle: "Total Complaints",
    solvedTitle: "Solved Complaints",
  },
  hi: {
    totalTitle: "कुल शिकायतें",
    solvedTitle: "हल की गई शिकायतें",
  },
  mr: {
    totalTitle: "एकूण तक्रारी",
    solvedTitle: "सोडवलेल्या तक्रारी",
  },
};

export function GovernanceHubCard({
  lang = "en",
  totalComplaints = 0,
  resolvedComplaints = 0,
}: {
  lang?: LangCode;
  totalComplaints?: number;
  resolvedComplaints?: number;
}) {
  const copy = HOME_COPY[lang];
  const labels = HUB_STAT_LABELS[lang];
  const totalTarget = Math.max(800, Math.floor(totalComplaints / 50) * 50);
  const solvedTarget = Math.max(450, Math.floor(resolvedComplaints / 50) * 50);

  return (
    <div className="w-full max-w-[425px] rounded-[20px] bg-[#FFFDFB]/95 backdrop-blur-sm border border-[#E9DDD0] p-4 sm:p-5 shadow-[0_12px_32px_rgba(120,80,40,0.12)] flex flex-col gap-3.5 sm:gap-4">
      <h2 className="text-[11px] sm:text-[12px] font-medium uppercase tracking-[0.06em] text-[#15110E]">
        {copy.illusHub}
      </h2>

      {/* Inner Illustration Panel */}
      <div className="rounded-[14px] bg-[#FDF8F3] border border-[#E9DDD0] p-2.5 sm:p-3 flex flex-col items-center gap-2.5 sm:gap-3">
        <Image
          src="/images/landing/governance-hub.jpg"
          alt="SamadhanSetu 6-agent policy-verified civic governance hub"
          width={380}
          height={210}
          className="w-full h-auto max-h-[185px] rounded-[10px] object-contain bg-[#FDF8F3]"
          priority
        />
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F7ECDF] border border-[#E8D7C3] text-[10px] sm:text-[11px] font-semibold text-[#15110E] text-center">
          <Settings className="w-3.5 h-3.5 text-[#C24A18] shrink-0" aria-hidden="true" />
          <span>{copy.illusPill}</span>
        </span>
      </div>

      {/* Summary Counters (800+ / 450+) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="rounded-xl bg-[#FDF8F3] border border-[#E9DDD0] px-3.5 py-3 flex items-center justify-between gap-2.5">
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-[#6B615A] leading-tight">
              {labels.totalTitle}
            </p>
            <p className="text-xl font-bold text-[#15110E] tabular-nums mt-1">
              <AnimatedNumber
                value={totalTarget}
                suffix="+"
                springOptions={{ bounce: 0, duration: 1600 }}
              />
            </p>
          </div>
          <span className="w-8 h-8 rounded-lg bg-[#FCEEE5] text-[#C24A18] flex items-center justify-center shrink-0">
            <FileText className="w-4 h-4" aria-hidden="true" />
          </span>
        </div>

        <div className="rounded-xl bg-[#FDF8F3] border border-[#E9DDD0] px-3.5 py-3 flex items-center justify-between gap-2.5">
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-[#6B615A] leading-tight">
              {labels.solvedTitle}
            </p>
            <p className="text-xl font-bold text-[#2F6B4F] tabular-nums mt-1">
              <AnimatedNumber
                value={solvedTarget}
                suffix="+"
                springOptions={{ bounce: 0, duration: 1600 }}
              />
            </p>
          </div>
          <span className="w-8 h-8 rounded-lg bg-[#E3EFE6] text-[#2F6B4F] flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
          </span>
        </div>
      </div>
    </div>
  );
}
