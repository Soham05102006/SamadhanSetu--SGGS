"use client";

import React from "react";
import { ShieldCheck, UserCircle2 } from "lucide-react";
import type { LangCode } from "@/lib/i18n";

interface ProfileHeaderProps {
  title: string;
  subtitle: string;
  roleLabel: string;
  lang: LangCode;
  onChangeLang?: (lang: LangCode) => void;
}

export function ProfileHeader({
  title,
  subtitle,
  roleLabel,
  lang,
  onChangeLang,
}: ProfileHeaderProps) {
  return (
    <div className="bg-white rounded-xl border border-[#E2E8F0] px-5 py-4 shadow-[0_1px_2px_rgba(20,43,73,0.04)] flex flex-wrap items-center justify-between gap-4">
      <div className="flex items-center gap-3.5 min-w-0">
        <div className="w-11 h-11 rounded-xl bg-[#142B49] text-white flex items-center justify-center shrink-0">
          <UserCircle2 className="w-6 h-6 text-[#5EEAD4]" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <h1 className="font-heading text-xl sm:text-2xl font-bold text-[#142B49] leading-tight truncate">
            {title}
          </h1>
          <p className="text-xs sm:text-sm text-[#64748B] mt-0.5 truncate">{subtitle}</p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F0FDFA] text-[#0D9488] border border-teal-200 text-xs font-semibold">
          <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{roleLabel}</span>
        </span>

        {onChangeLang && (
          <div
            className="h-9 inline-flex items-center rounded-lg bg-[#F8FAFC] p-0.5 border border-[#E2E8F0]"
            role="group"
            aria-label="Profile language"
          >
            {(["en", "hi", "mr"] as LangCode[]).map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => onChangeLang(code)}
                className={`h-7.5 px-2.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                  lang === code
                    ? "bg-[#142B49] text-white"
                    : "text-[#64748B] hover:text-[#142B49]"
                }`}
              >
                {code === "en" ? "EN" : code === "hi" ? "हिन्दी" : "मराठी"}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
