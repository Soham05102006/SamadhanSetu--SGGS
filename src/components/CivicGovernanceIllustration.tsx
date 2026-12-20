import React from "react";
import {
  Droplets,
  HardHat,
  Recycle,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { HOME_COPY, type LangCode } from "@/lib/i18n";

interface CivicGovernanceIllustrationProps {
  departmentCount: number;
  categoryCount: number;
  lang?: LangCode;
}

export function CivicGovernanceIllustration({
  departmentCount,
  categoryCount,
  lang = "en",
}: CivicGovernanceIllustrationProps) {
  const c = HOME_COPY[lang];

  const nodes = [
    { icon: Droplets, label: "Water Supply", id: "D002" },
    { icon: HardHat, label: "Roads & PWD", id: "D001" },
    { icon: Recycle, label: "Sanitation", id: "D003" },
    { icon: ShieldCheck, label: "Public Safety", id: "D017" },
  ];

  return (
    <div
      className="relative w-full max-w-[440px] ml-auto rounded-[16px] border border-[#E1E6EB] bg-white p-5 shadow-sm overflow-hidden"
      aria-label="SamadhanSetu Civic Governance Hub"
    >
      <div className="space-y-4">
        {/* Card Header */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#173B5E]">
            SAMADHANSETU CIVIC GOVERNANCE HUB
          </span>
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#EAF0F6] border border-[#D1D9E0] text-[10px] font-semibold text-[#173B5E]">
            EN • HI • MR
          </span>
        </div>

        {/* Central Civic Building Vector Card */}
        <div className="rounded-[12px] bg-[#F2F6FA] border border-[#E1E6EB] p-4 space-y-3">
          <svg
            viewBox="0 0 380 165"
            className="w-full h-auto"
            role="img"
            aria-label="Stylized Indian civic governance building connected to AI triage nodes"
          >
            {/* Thin orange connector lines */}
            <path
              d="M 190 78 C 130 78, 95 62, 68 48"
              fill="none"
              stroke="#D9561F"
              strokeWidth="1.25"
              strokeDasharray="3 3"
              opacity="0.65"
            />
            <path
              d="M 190 78 C 130 92, 95 106, 68 118"
              fill="none"
              stroke="#D9561F"
              strokeWidth="1.25"
              strokeDasharray="3 3"
              opacity="0.65"
            />
            <path
              d="M 190 78 C 250 78, 285 62, 312 48"
              fill="none"
              stroke="#D9561F"
              strokeWidth="1.25"
              strokeDasharray="3 3"
              opacity="0.65"
            />
            <path
              d="M 190 78 C 250 92, 285 106, 312 118"
              fill="none"
              stroke="#D9561F"
              strokeWidth="1.25"
              strokeDasharray="3 3"
              opacity="0.65"
            />

            {/* Floating UI Nodes */}
            <g transform="translate(22, 28)">
              <rect width="54" height="32" rx="6" fill="#FFFDFB" stroke="#E9DDD0" strokeWidth="1" />
              <rect x="8" y="8" width="22" height="4" rx="2" fill="#D9561F" opacity="0.7" />
              <rect x="8" y="16" width="38" height="3" rx="1.5" fill="#B9C4C9" />
              <rect x="8" y="22" width="28" height="3" rx="1.5" fill="#B9C4C9" />
            </g>

            <g transform="translate(26, 102)">
              <rect width="46" height="30" rx="6" fill="#FFFDFB" stroke="#E9DDD0" strokeWidth="1" />
              <circle cx="15" cy="15" r="7" fill="#FCEEE5" />
              <circle cx="15" cy="15" r="3" fill="#D9561F" />
              <rect x="26" y="11" width="14" height="3" rx="1.5" fill="#4A423B" opacity="0.5" />
              <rect x="26" y="17" width="10" height="3" rx="1.5" fill="#B9C4C9" />
            </g>

            <g transform="translate(302, 28)">
              <rect width="54" height="32" rx="6" fill="#FFFDFB" stroke="#E9DDD0" strokeWidth="1" />
              <circle cx="15" cy="16" r="7" fill="#E3EFE6" />
              <circle cx="15" cy="16" r="3" fill="#2F6B4F" />
              <rect x="26" y="11" width="20" height="3" rx="1.5" fill="#4A423B" opacity="0.5" />
              <rect x="26" y="18" width="15" height="3" rx="1.5" fill="#B9C4C9" />
            </g>

            <g transform="translate(306, 102)">
              <rect width="50" height="30" rx="6" fill="#FFFDFB" stroke="#E9DDD0" strokeWidth="1" />
              <rect x="8" y="8" width="34" height="4" rx="2" fill="#E2A93B" />
              <rect x="8" y="16" width="24" height="3" rx="1.5" fill="#B9C4C9" />
              <rect x="8" y="22" width="18" height="3" rx="1.5" fill="#B9C4C9" />
            </g>

            {/* Ground Shadow */}
            <ellipse cx="190" cy="146" rx="126" ry="10" fill="#E9DDD0" opacity="0.65" />

            {/* Flag */}
            <line x1="190" y1="12" x2="190" y2="30" stroke="#15110E" strokeWidth="1.8" />
            <rect x="190" y="12" width="16" height="9" rx="1" fill="#D9561F" />

            {/* Dome */}
            <path d="M 152 56 C 152 28, 228 28, 228 56 Z" fill="#F3E9D8" stroke="#15110E" strokeWidth="1.4" />
            <rect x="144" y="56" width="92" height="7" rx="2" fill="#D9B98A" stroke="#15110E" strokeWidth="1.2" />

            {/* Main Building Facade */}
            <rect x="116" y="63" width="148" height="78" rx="4" fill="#FFFDFB" stroke="#15110E" strokeWidth="1.5" />
            <rect x="128" y="72" width="124" height="60" fill="#FBF4EC" />

            {/* Pillars */}
            <rect x="134" y="74" width="9" height="58" fill="#F3E9D8" stroke="#D9B98A" strokeWidth="1" />
            <rect x="154" y="74" width="9" height="58" fill="#F3E9D8" stroke="#D9B98A" strokeWidth="1" />
            <rect x="217" y="74" width="9" height="58" fill="#F3E9D8" stroke="#D9B98A" strokeWidth="1" />
            <rect x="237" y="74" width="9" height="58" fill="#F3E9D8" stroke="#D9B98A" strokeWidth="1" />

            {/* Central Arch */}
            <path d="M 176 132 V 100 C 176 90, 204 90, 204 100 V 132 Z" fill="#C8553D" stroke="#15110E" strokeWidth="1.3" />
            <circle cx="190" cy="102" r="4" fill="#E2A93B" />

            {/* Steps */}
            <rect x="108" y="141" width="164" height="5" rx="1.5" fill="#D9B98A" stroke="#15110E" strokeWidth="1" />
          </svg>

          <div className="flex justify-center">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FCEDE3] border border-[#D96B2B]/30 text-[11px] font-semibold text-[#D96B2B]">
              <Sparkles className="w-3 h-3" aria-hidden="true" />
              <span>{c.illusPill || "6-Agent Policy-Verified Routing"}</span>
            </span>
          </div>
        </div>

        {/* 2x2 Department Tile Grid */}
        <div className="grid grid-cols-2 gap-2.5">
          {nodes.map((node) => {
            const Icon = node.icon;
            return (
              <div
                key={node.id}
                className="rounded-[10px] bg-white border border-[#E1E6EB] px-3 py-2.5 flex items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-7 h-7 rounded-lg bg-[#EAF0F6] text-[#173B5E] flex items-center justify-center shrink-0">
                    <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                  </div>
                  <span className="text-xs font-semibold text-[#17212B] truncate">
                    {node.label}
                  </span>
                </div>
                <span className="font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#E8F3EC] text-[#287A59] shrink-0">
                  {node.id}
                </span>
              </div>
            );
          })}
        </div>

        {/* Bottom Dark Pill Strip */}
        <div className="rounded-[10px] bg-[#142B40] text-[#F6F8FA] px-3.5 py-2 flex items-center justify-between text-[11px]">
          <span className="font-semibold">
            {departmentCount} Departments • {categoryCount} Categories
          </span>
          <span className="text-[#E59866] font-medium">Human-in-the-Loop Oversight</span>
        </div>
      </div>
    </div>
  );
}
