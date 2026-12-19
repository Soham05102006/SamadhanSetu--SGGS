import React from "react";
import Link from "next/link";
import {
  Activity,
  ArrowRight,
  Bot,
  CheckCircle2,
  Droplets,
  Globe,
  HardHat,
  Recycle,
  ShieldCheck,
  UserCheck,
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
    {
      icon: Droplets,
      label: "Water Supply",
      id: "D002",
      scope: "Pipelines & supply",
    },
    {
      icon: HardHat,
      label: "Roads & PWD",
      id: "D001",
      scope: "Roads & drainage",
    },
    {
      icon: Recycle,
      label: "Sanitation",
      id: "D003",
      scope: "Waste & hygiene",
    },
    {
      icon: ShieldCheck,
      label: "Public Safety",
      id: "D017",
      scope: "Protected review",
    },
  ];

  return (
    <div
      className="rounded-2xl border border-[#E2E8F0] bg-white/95 backdrop-blur-sm p-5 shadow-[0_12px_32px_-8px_rgba(20,43,73,0.08)]"
      aria-label="SamadhanSetu Enterprise AI Complaint Routing Dashboard"
    >
      <div className="space-y-4">
        {/* Top Header Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E2E8F0]">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-[#142B49] text-white flex items-center justify-center shrink-0">
              <Bot className="w-3.5 h-3.5 text-[#5EEAD4]" aria-hidden="true" />
            </div>
            <div>
              <div className="font-heading text-xs font-semibold text-[#172B4D] leading-tight">
                AI Complaint Routing Monitor
              </div>
              <div className="text-[11px] text-[#64748B] leading-tight">
                {c.illusPill}
              </div>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#F0FDFA] border border-teal-200/80 text-[11px] font-medium text-[#0D9488]">
            <span className="w-1.5 h-1.5 rounded-full bg-[#0D9488]" aria-hidden="true" />
            Policy Active
          </span>
        </div>

        {/* 3-Stage Enterprise Pipeline Summary */}
        <div className="rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] p-3.5 space-y-3">
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="font-semibold text-[#172B4D] inline-flex items-center gap-1.5">
              <Activity className="w-3.5 h-3.5 text-[#2563EB]" aria-hidden="true" />
              {c.illusHub}
            </span>
            <span className="inline-flex items-center gap-1 text-[#64748B] font-medium">
              <Globe className="w-3 h-3 text-[#0D9488]" aria-hidden="true" />
              EN • हिंदी • मराठी
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2 text-[11px]">
            <div className="rounded-lg bg-white border border-[#E2E8F0] p-2.5 space-y-0.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
                1. Intake
              </div>
              <div className="font-semibold text-[#172B4D] truncate">Multilingual</div>
              <div className="text-[10px] font-medium text-[#2563EB]">Verbatim Log</div>
            </div>
            <div className="rounded-lg bg-white border border-blue-200 p-2.5 space-y-0.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#2563EB]">
                2. Triage
              </div>
              <div className="font-semibold text-[#172B4D] truncate">6-Agent Gate</div>
              <div className="text-[10px] font-medium text-[#0D9488]">SLA &amp; Clusters</div>
            </div>
            <div className="rounded-lg bg-white border border-[#E2E8F0] p-2.5 space-y-0.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
                3. Dispatch
              </div>
              <div className="font-semibold text-[#172B4D] truncate">Dept Queue</div>
              <div className="text-[10px] font-medium text-[#142B49]">Human Review</div>
            </div>
          </div>
        </div>

        {/* 4 Key Department Routing Cards */}
        <div className="grid grid-cols-2 gap-2.5">
          {nodes.map((node) => {
            const Icon = node.icon;
            return (
              <Link
                key={node.id}
                href={`/departments/${node.id}`}
                className="group flex items-center justify-between gap-2 rounded-lg bg-white border border-[#E2E8F0] px-3 py-2.5 hover:border-[#2563EB]/45 hover:bg-[#F8FAFC] transition-colors"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] text-[#142B49] group-hover:border-blue-200 group-hover:text-[#2563EB] flex items-center justify-center shrink-0 transition-colors">
                    <Icon className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[#172B4D] truncate group-hover:text-[#2563EB] transition-colors">
                      {node.label}
                    </div>
                    <div className="text-[10px] text-[#64748B] truncate">{node.scope}</div>
                  </div>
                </div>
                <span className="text-[10px] font-mono font-semibold text-[#0D9488] shrink-0">
                  {node.id}
                </span>
              </Link>
            );
          })}
        </div>

        {/* Bottom Governance & Oversight Footer */}
        <div className="rounded-xl bg-[#142B49] text-white px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="inline-flex items-center gap-2 font-medium">
            <CheckCircle2 className="w-3.5 h-3.5 text-[#5EEAD4] shrink-0" aria-hidden="true" />
            <span className="tabular-nums">
              {departmentCount} {c.statTotalDepts} • {categoryCount} Categories
            </span>
          </div>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-teal-200">
            <UserCheck className="w-3.5 h-3.5" aria-hidden="true" />
            {c.illusCare}
          </span>
        </div>

        <div className="flex items-center justify-between text-[11px] text-[#64748B] px-0.5">
          <span>Select a unit to inspect its live department queue</span>
          <Link
            href="/departments"
            className="inline-flex items-center gap-1 font-semibold text-[#2563EB] hover:underline"
          >
            <span>All {departmentCount}</span>
            <ArrowRight className="w-3 h-3" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </div>
  );
}
