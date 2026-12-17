import React from "react";
import {
  CheckCircle2,
  Droplets,
  Globe,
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
      className="relative rounded-3xl border border-[#124734]/15 bg-gradient-to-br from-[#F2F8F4] via-white to-[#E9F4EE] p-5 sm:p-6 shadow-md overflow-hidden"
      aria-label="SamadhanSetu Smart Civic Governance Visual"
    >
      <div
        className="pointer-events-none absolute inset-0 opacity-35"
        style={{
          backgroundImage: "radial-gradient(#16865B 0.75px, transparent 0.75px)",
          backgroundSize: "18px 18px",
        }}
        aria-hidden="true"
      />

      <div className="relative space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#124734] text-white text-[11px] font-semibold shadow-xs">
            <Sparkles className="w-3.5 h-3.5 text-[#D6B45B]" aria-hidden="true" />
            <span>{c.illusPill}</span>
          </div>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white border border-[#124734]/15 text-[11px] font-semibold text-[#124734]">
            <Globe className="w-3.5 h-3.5 text-[#16865B]" aria-hidden="true" />
            EN • हिंदी • मराठी
          </span>
        </div>

        <div className="rounded-2xl bg-white/95 border border-[#124734]/12 p-4 shadow-2xs">
          <svg
            viewBox="0 0 420 190"
            className="w-full h-auto"
            role="img"
            aria-label="Stylized Nanded civic administration hub connecting citizen services to departments"
          >
            <ellipse cx="210" cy="148" rx="178" ry="18" fill="#F2F8F4" />

            <path
              d="M 210 54 C 140 54, 90 80, 62 115"
              fill="none"
              stroke="#16865B"
              strokeWidth="1.75"
              strokeDasharray="4 4"
              opacity="0.55"
            />
            <path
              d="M 210 54 C 280 54, 330 80, 358 115"
              fill="none"
              stroke="#16865B"
              strokeWidth="1.75"
              strokeDasharray="4 4"
              opacity="0.55"
            />

            <rect x="26" y="102" width="38" height="46" rx="4" fill="#E6F2EB" />
            <rect x="34" y="110" width="8" height="10" rx="1.5" fill="#16865B" opacity="0.35" />
            <rect x="48" y="110" width="8" height="10" rx="1.5" fill="#16865B" opacity="0.35" />

            <rect x="356" y="96" width="38" height="52" rx="4" fill="#E6F2EB" />
            <rect x="364" y="106" width="8" height="10" rx="1.5" fill="#16865B" opacity="0.35" />
            <rect x="378" y="106" width="8" height="10" rx="1.5" fill="#16865B" opacity="0.35" />

            <line x1="210" y1="16" x2="210" y2="34" stroke="#D6B45B" strokeWidth="2.5" strokeLinecap="round" />
            <circle cx="210" cy="15" r="3.5" fill="#D6B45B" />

            <path d="M 164 68 C 164 38, 256 38, 256 68 Z" fill="#124734" />
            <rect x="156" y="66" width="108" height="8" rx="3" fill="#D6B45B" />

            <rect x="128" y="74" width="164" height="74" rx="6" fill="#0B3024" />
            <rect x="138" y="82" width="144" height="58" rx="3" fill="#124734" />

            <rect x="148" y="86" width="10" height="46" rx="2" fill="#F2F8F4" opacity="0.92" />
            <rect x="174" y="86" width="10" height="46" rx="2" fill="#F2F8F4" opacity="0.92" />
            <rect x="236" y="86" width="10" height="46" rx="2" fill="#F2F8F4" opacity="0.92" />
            <rect x="262" y="86" width="10" height="46" rx="2" fill="#F2F8F4" opacity="0.92" />

            <path d="M 196 132 V 104 C 196 95, 224 95, 224 104 V 132 Z" fill="#16865B" />
            <circle cx="210" cy="108" r="5" fill="#D6B45B" />

            <rect x="118" y="146" width="184" height="6" rx="2" fill="#16865B" opacity="0.45" />
            <rect x="108" y="152" width="204" height="6" rx="2" fill="#124734" opacity="0.25" />

            <circle cx="62" cy="115" r="7" fill="#16865B" />
            <circle cx="62" cy="115" r="3" fill="#FFFFFF" />
            <circle cx="358" cy="115" r="7" fill="#16865B" />
            <circle cx="358" cy="115" r="3" fill="#FFFFFF" />

            <text
              x="210"
              y="177"
              textAnchor="middle"
              fontSize="10.5"
              fontWeight="700"
              fill="#172B25"
              letterSpacing="0.6"
            >
              {c.illusHub}
            </text>
          </svg>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          {nodes.map((node) => {
            const Icon = node.icon;
            return (
              <div
                key={node.id}
                className="flex items-center justify-between gap-2 rounded-xl bg-white/95 border border-[#124734]/12 px-3 py-2.5 shadow-2xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-7 h-7 rounded-lg bg-[#F2F8F4] border border-[#124734]/12 flex items-center justify-center text-[#124734] shrink-0">
                    <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                  </div>
                  <span className="text-xs font-semibold text-[#172B25] truncate">
                    {node.label}
                  </span>
                </div>
                <span className="text-[10px] font-mono font-bold text-[#16865B] shrink-0">
                  {node.id}
                </span>
              </div>
            );
          })}
        </div>

        <div className="rounded-xl bg-[#0B3024] text-white px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="inline-flex items-center gap-2 font-medium">
            <CheckCircle2 className="w-4 h-4 text-[#D6B45B] shrink-0" aria-hidden="true" />
            <span>
              {departmentCount} {c.statTotalDepts} • {categoryCount} Categories
            </span>
          </div>
          <span className="text-[11px] font-semibold text-[#F2F8F4]/80">{c.illusCare}</span>
        </div>
      </div>
    </div>
  );
}
