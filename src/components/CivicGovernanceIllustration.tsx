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
      className="relative rounded-2xl border border-slate-200 bg-gradient-to-br from-white via-slate-50 to-blue-50/60 p-5 sm:p-6 shadow-md overflow-hidden"
      aria-label="SamadhanSetu Smart Civic Governance Visual"
    >
      <div
        className="pointer-events-none absolute inset-0 opacity-35"
        style={{
          backgroundImage: "radial-gradient(#2563EB 0.7px, transparent 0.7px)",
          backgroundSize: "18px 18px",
        }}
        aria-hidden="true"
      />

      <div className="relative space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-lg bg-[#142B4A] text-white text-[11px] font-semibold shadow-2xs">
            <Sparkles className="w-3.5 h-3.5 text-[#0D9488]" aria-hidden="true" />
            <span>{c.illusPill}</span>
          </div>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-[11px] font-semibold text-[#142B4A]">
            <Globe className="w-3.5 h-3.5 text-[#2563EB]" aria-hidden="true" />
            EN • हिंदी • मराठी
          </span>
        </div>

        <div className="rounded-xl bg-white border border-slate-200 p-4 shadow-2xs">
          <svg
            viewBox="0 0 420 190"
            className="w-full h-auto"
            role="img"
            aria-label="Stylized Nanded civic governance hub connecting citizen services to departments"
          >
            <ellipse cx="210" cy="148" rx="178" ry="18" fill="#F1F5F9" />

            <path
              d="M 210 54 C 140 54, 90 80, 62 115"
              fill="none"
              stroke="#2563EB"
              strokeWidth="1.75"
              strokeDasharray="4 4"
              opacity="0.5"
            />
            <path
              d="M 210 54 C 280 54, 330 80, 358 115"
              fill="none"
              stroke="#0D9488"
              strokeWidth="1.75"
              strokeDasharray="4 4"
              opacity="0.55"
            />

            <rect x="26" y="102" width="38" height="46" rx="4" fill="#E2E8F0" />
            <rect x="34" y="110" width="8" height="10" rx="1.5" fill="#2563EB" opacity="0.35" />
            <rect x="48" y="110" width="8" height="10" rx="1.5" fill="#2563EB" opacity="0.35" />

            <rect x="356" y="96" width="38" height="52" rx="4" fill="#E2E8F0" />
            <rect x="364" y="106" width="8" height="10" rx="1.5" fill="#0D9488" opacity="0.35" />
            <rect x="378" y="106" width="8" height="10" rx="1.5" fill="#0D9488" opacity="0.35" />

            <line x1="210" y1="16" x2="210" y2="34" stroke="#0D9488" strokeWidth="2.5" strokeLinecap="round" />
            <circle cx="210" cy="15" r="3.5" fill="#0D9488" />

            <path d="M 164 68 C 164 38, 256 38, 256 68 Z" fill="#142B4A" />
            <rect x="156" y="66" width="108" height="8" rx="3" fill="#2563EB" />

            <rect x="128" y="74" width="164" height="74" rx="6" fill="#0B192C" />
            <rect x="138" y="82" width="144" height="58" rx="3" fill="#142B4A" />

            <rect x="148" y="86" width="10" height="46" rx="2" fill="#F8FAFC" opacity="0.92" />
            <rect x="174" y="86" width="10" height="46" rx="2" fill="#F8FAFC" opacity="0.92" />
            <rect x="236" y="86" width="10" height="46" rx="2" fill="#F8FAFC" opacity="0.92" />
            <rect x="262" y="86" width="10" height="46" rx="2" fill="#F8FAFC" opacity="0.92" />

            <path d="M 196 132 V 104 C 196 95, 224 95, 224 104 V 132 Z" fill="#2563EB" />
            <circle cx="210" cy="108" r="5" fill="#0D9488" />

            <rect x="118" y="146" width="184" height="6" rx="2" fill="#2563EB" opacity="0.4" />
            <rect x="108" y="152" width="204" height="6" rx="2" fill="#142B4A" opacity="0.2" />

            <circle cx="62" cy="115" r="7" fill="#2563EB" />
            <circle cx="62" cy="115" r="3" fill="#FFFFFF" />
            <circle cx="358" cy="115" r="7" fill="#0D9488" />
            <circle cx="358" cy="115" r="3" fill="#FFFFFF" />

            <text
              x="210"
              y="177"
              textAnchor="middle"
              fontSize="10.5"
              fontWeight="700"
              fill="#172033"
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
                className="flex items-center justify-between gap-2 rounded-lg bg-white border border-slate-200 px-3 py-2 shadow-2xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-7 h-7 rounded-md bg-blue-50 border border-blue-100 flex items-center justify-center text-[#2563EB] shrink-0">
                    <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                  </div>
                  <span className="text-xs font-semibold text-[#172033] truncate">
                    {node.label}
                  </span>
                </div>
                <span className="text-[10px] font-mono font-bold text-[#0D9488] shrink-0">
                  {node.id}
                </span>
              </div>
            );
          })}
        </div>

        <div className="rounded-xl bg-[#142B4A] text-white px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="inline-flex items-center gap-2 font-medium">
            <CheckCircle2 className="w-4 h-4 text-[#0D9488] shrink-0" aria-hidden="true" />
            <span>
              {departmentCount} {c.statTotalDepts} • {categoryCount} Categories
            </span>
          </div>
          <span className="text-[11px] font-semibold text-slate-300">{c.illusCare}</span>
        </div>
      </div>
    </div>
  );
}
