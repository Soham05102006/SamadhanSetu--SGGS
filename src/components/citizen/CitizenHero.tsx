"use client";

import React from "react";
import {
  CheckCircle2,
  Clock,
  FileText,
  HelpCircle,
  Inbox,
  Search,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import type { UI_COPY } from "@/lib/i18n";

type CopyType = (typeof UI_COPY)["en"];

interface CitizenHeroProps {
  t: CopyType;
  activeTab: "submit" | "track" | "help";
  onSelectTab: (tab: "submit" | "track" | "help") => void;
  submitStage: 1 | 2 | 3;
  citizenStats?: {
    total: number;
    pending: number;
    resolved: number;
  };
}

export function CitizenHero({
  t,
  activeTab,
  onSelectTab,
  submitStage,
  citizenStats = { total: 0, pending: 0, resolved: 0 },
}: CitizenHeroProps) {
  const stages = [
    { step: 1, label: "1–4. Category, Details, Location & Docs" },
    { step: 2, label: `5. ${t.stageReview.replace(/^\d+\.\s*/, "")}` },
    { step: 3, label: t.stageDone },
  ] as const;

  const stats = [
    {
      icon: Inbox,
      label: "My Total Cases",
      value: citizenStats.total,
      tone: "text-[#142B49]",
      iconBg: "bg-[#F8FAFC] border-[#E2E8F0]",
    },
    {
      icon: Clock,
      label: "Pending / Open",
      value: citizenStats.pending,
      tone: "text-[#2563EB]",
      iconBg: "bg-blue-50/70 border-blue-200/80",
    },
    {
      icon: CheckCircle2,
      label: "Resolved",
      value: citizenStats.resolved,
      tone: "text-[#0D9488]",
      iconBg: "bg-[#F0FDFA] border-teal-200/80",
    },
  ];

  return (
    <section className="max-w-7xl w-full mx-auto px-4 sm:px-6 pt-6 pb-4 no-print">
      <div className="relative overflow-hidden rounded-xl border border-[#E2E8F0] bg-white p-5 sm:p-7 shadow-[0_1px_2px_rgba(20,43,73,0.04)]">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="max-w-3xl space-y-3">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#F8FAFC] border border-[#E2E8F0] text-[#142B49] text-xs font-semibold">
              <ShieldCheck className="w-3.5 h-3.5 text-[#0D9488]" aria-hidden="true" />
              <span>{t.heroBadge}</span>
            </div>

            <h1 className="font-heading text-2xl sm:text-3xl font-bold text-[#142B49] tracking-tight leading-snug">
              {t.heroTitle}
            </h1>

            <p className="text-sm sm:text-[15px] text-[#64748B] leading-relaxed max-w-2xl">
              {t.heroSubtitle}
            </p>

            <div className="pt-1 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onSelectTab("submit")}
                className={`h-10 px-4 rounded-lg text-xs sm:text-sm font-semibold transition-colors flex items-center gap-2 cursor-pointer ${
                  activeTab === "submit"
                    ? "bg-[#142B49] text-white hover:bg-[#1D3B63]"
                    : "bg-[#F8FAFC] text-[#172B4D] border border-[#E2E8F0] hover:bg-white hover:border-[#CBD5E1]"
                }`}
              >
                <FileText className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{t.submitCta}</span>
              </button>

              <button
                type="button"
                onClick={() => onSelectTab("track")}
                className={`h-10 px-4 rounded-lg text-xs sm:text-sm font-semibold transition-colors flex items-center gap-2 cursor-pointer ${
                  activeTab === "track"
                    ? "bg-[#142B49] text-white hover:bg-[#1D3B63]"
                    : "bg-[#F8FAFC] text-[#172B4D] border border-[#E2E8F0] hover:bg-white hover:border-[#CBD5E1]"
                }`}
              >
                <Search className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{t.trackCta}</span>
              </button>

              <button
                type="button"
                onClick={() => onSelectTab("help")}
                className={`h-10 px-4 rounded-lg text-xs sm:text-sm font-semibold transition-colors flex items-center gap-2 cursor-pointer ${
                  activeTab === "help"
                    ? "bg-[#142B49] text-white hover:bg-[#1D3B63]"
                    : "bg-[#F8FAFC] text-[#172B4D] border border-[#E2E8F0] hover:bg-white hover:border-[#CBD5E1]"
                }`}
              >
                <HelpCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{t.helpCta}</span>
              </button>
            </div>
          </div>

          {/* Citizen Dashboard Summary Stats Card */}
          <div className="shrink-0 w-full lg:w-80 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] p-4 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-heading font-semibold text-[#142B49]">Citizen Dashboard</span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-50 border border-blue-200/80 text-[11px] font-medium text-[#2563EB]">
                <Sparkles className="w-3 h-3" aria-hidden="true" />
                Session Live
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {stats.map((st) => {
                const Icon = st.icon;
                return (
                  <div
                    key={st.label}
                    className="rounded-lg bg-white border border-[#E2E8F0] p-2.5 text-center"
                  >
                    <div
                      className={`w-7 h-7 mx-auto rounded-md border flex items-center justify-center ${st.iconBg}`}
                    >
                      <Icon className={`w-3.5 h-3.5 ${st.tone}`} aria-hidden="true" />
                    </div>
                    <div className={`font-heading text-lg font-bold mt-1 tabular-nums ${st.tone}`}>
                      {st.value}
                    </div>
                    <div className="text-[10px] font-medium text-[#64748B] truncate">
                      {st.label}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Workflow Progress Bar (Submit tab) */}
        {activeTab === "submit" && (
          <div className="mt-5 pt-4 border-t border-[#E2E8F0]">
            <ol className="grid grid-cols-1 sm:grid-cols-3 gap-2.5" aria-label="Submission progress">
              {stages.map((s) => {
                const isDone = submitStage > s.step;
                const isCurrent = submitStage === s.step;
                return (
                  <li
                    key={s.step}
                    className={`flex items-center gap-2.5 rounded-lg px-3.5 py-2.5 border text-xs font-semibold transition-colors ${
                      isCurrent
                        ? "bg-[#142B49] text-white border-[#142B49]"
                        : isDone
                          ? "bg-[#F0FDFA] text-[#0D9488] border-teal-200"
                          : "bg-[#F8FAFC] text-[#64748B] border-[#E2E8F0]"
                    }`}
                  >
                    {isDone ? (
                      <CheckCircle2 className="w-4 h-4 text-[#0D9488] shrink-0" aria-hidden="true" />
                    ) : (
                      <span
                        className={`w-5 h-5 rounded-full text-[11px] font-bold flex items-center justify-center shrink-0 ${
                          isCurrent
                            ? "bg-white text-[#142B49]"
                            : "bg-white text-[#64748B] border border-[#E2E8F0]"
                        }`}
                      >
                        {s.step}
                      </span>
                    )}
                    <span className="truncate">{s.label}</span>
                  </li>
                );
              })}
            </ol>
          </div>
        )}
      </div>
    </section>
  );
}
