import React from "react";
import Image from "next/image";
import Link from "next/link";
import { Droplets, Route, Settings, Shield, Trash2 } from "lucide-react";

const FEATURED_DEPARTMENTS = [
  {
    name: "Water Supply",
    code: "0002",
    href: "/departments/D002",
    icon: Droplets,
  },
  {
    name: "Roads & PWD",
    code: "0001",
    href: "/departments/D001",
    icon: Route,
  },
  {
    name: "Sanitation",
    code: "D005",
    href: "/departments/D003",
    icon: Trash2,
  },
  {
    name: "Public Safety",
    code: "0017",
    href: "/departments/D017",
    icon: Shield,
  },
] as const;

export function GovernanceHubCard() {
  return (
    <div className="w-full max-w-[425px] rounded-[20px] bg-[#FFFDFB] border border-[#E9DDD0] p-5 shadow-[0_10px_30px_rgba(120,80,40,0.10)] flex flex-col gap-4">
      <h2 className="text-[12px] font-medium uppercase tracking-[0.06em] text-[#15110E]">
        SAMADHANSETU CIVIC GOVERNANCE HUB
      </h2>

      {/* Inner Illustration Panel */}
      <div className="rounded-[14px] bg-[#FDF8F3] border border-[#E9DDD0] p-3 flex flex-col items-center gap-3">
        <Image
          src="/images/landing/governance-hub.jpg"
          alt="SamadhanSetu 6-agent policy-verified civic governance hub"
          width={380}
          height={210}
          className="w-full h-[185px] rounded-[10px] object-contain bg-[#FDF8F3]"
          priority
        />
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F7ECDF] border border-[#E8D7C3] text-[11px] font-semibold text-[#15110E]">
          <Settings className="w-3.5 h-3.5 text-[#C24A18]" aria-hidden="true" />
          <span>6-Agent Policy-Verified Routing</span>
        </span>
      </div>

      {/* 2x2 Department Tiles */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {FEATURED_DEPARTMENTS.map((dept) => {
          const Icon = dept.icon;
          return (
            <Link
              key={dept.name}
              href={dept.href}
              className="rounded-xl bg-[#FDF8F3] border border-[#E9DDD0] hover:border-[#C24A18] px-3 py-2.5 flex items-center justify-between gap-2 transition-colors"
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
            </Link>
          );
        })}
      </div>
    </div>
  );
}
