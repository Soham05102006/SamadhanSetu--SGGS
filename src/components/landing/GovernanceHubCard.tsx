import React from "react";
import Image from "next/image";
import { Droplets, Route, Settings, Shield, Trash2 } from "lucide-react";
import { HOME_COPY, type LangCode } from "@/lib/i18n";

const FEATURED_DEPARTMENTS: Record<
  LangCode,
  Array<{ name: string; code: string; icon: typeof Droplets }>
> = {
  en: [
    { name: "Water Supply", code: "D002", icon: Droplets },
    { name: "Roads & PWD", code: "D001", icon: Route },
    { name: "Sanitation", code: "D003", icon: Trash2 },
    { name: "Public Safety", code: "D017", icon: Shield },
  ],
  hi: [
    { name: "जल आपूर्ति", code: "D002", icon: Droplets },
    { name: "सड़क व लो.नि.वि.", code: "D001", icon: Route },
    { name: "स्वच्छता", code: "D003", icon: Trash2 },
    { name: "जन सुरक्षा", code: "D017", icon: Shield },
  ],
  mr: [
    { name: "पाणी पुरवठा", code: "D002", icon: Droplets },
    { name: "रस्ते व बांधकाम", code: "D001", icon: Route },
    { name: "स्वच्छता", code: "D003", icon: Trash2 },
    { name: "सार्वजनिक सुरक्षा", code: "D017", icon: Shield },
  ],
};

export function GovernanceHubCard({ lang = "en" }: { lang?: LangCode }) {
  const copy = HOME_COPY[lang];
  const featured = FEATURED_DEPARTMENTS[lang];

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

      {/* 2x2 Civic Coverage Tiles */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {featured.map((dept) => {
          const Icon = dept.icon;
          return (
            <div
              key={dept.code}
              className="rounded-xl bg-[#FDF8F3] border border-[#E9DDD0] px-3 py-2.5 flex items-center justify-between gap-2"
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-7 h-7 rounded-lg bg-[#FCEEE5] text-[#A63D12] flex items-center justify-center shrink-0">
                  <Icon className="w-4 h-4" aria-hidden="true" />
                </span>
                <span className="text-[13px] font-medium text-[#15110E] leading-tight">
                  {dept.name}
                </span>
              </div>
              <span className="px-1.5 py-0.5 rounded bg-[#E3EFE6] text-[#2F6B4F] text-[11px] font-semibold tabular-nums shrink-0">
                {dept.code}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
