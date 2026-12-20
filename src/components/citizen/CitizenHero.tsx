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
    { step: 1, label: "1. Category, Details & Docs" },
    { step: 2, label: `2. ${t.stageReview.replace(/^\d+\.\s*/, "")}` },
    { step: 3, label: `3. ${t.stageDone.replace(/^\d+\.\s*/, "")}` },
  ] as const;

  const stats = [
    {
      icon: Inbox,
      label: "My Total Cases",
      value: citizenStats.total,
      tone: "text-[#142B4A]",
    },
    {
      icon: Clock,
      label: "Pending / Open",
      value: citizenStats.pending,
      tone: "text-[#2563EB]",
    },
    {
      icon: CheckCircle2,
      label: "Resolved",
      value: citizenStats.resolved,
      tone: "text-[#0D9488]",
    },
  ];

  return (
    <section className="max-w-7xl w-full mx-auto px-4 sm:px-6 pt-6 pb-5 no-print">
      <div className="relative overflow-hidden rounded-lg border border-slate-200 bg-white p-6 sm:p-8 shadow-2xs">
        <div
          className="pointer-events-none absolute -top-24 -right-24 w-72 h-72 rounded-full bg-blue-50/80 blur-3xl"
          aria-hidden="true"
        />

        <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="max-w-3xl space-y-3.5">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-lg bg-slate-100 border border-slate-200 text-[#142B4A] text-xs font-semibold">
              <ShieldCheck className="w-3.5 h-3.5 text-[#0D9488]" aria-hidden="true" />
              <span>{t.heroBadge}</span>
            </div>

            <h1 className="text-2xl sm:text-3xl font-bold text-[#172033] tracking-tight leading-snug">
              {t.heroTitle}
            </h1>

            <p className="text-sm sm:text-[15px] text-[#64748B] leading-relaxed max-w-2xl">
              {t.heroSubtitle}
            </p>

            <div className="pt-1 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => onSelectTab("submit")}
                className={`px-4 py-2.5 rounded-lg text-xs sm:text-sm font-semibold transition-all flex items-center gap-2 cursor-pointer ${
                  activeTab === "submit"
                    ? "bg-[#142B4A] text-white shadow-xs hover:bg-[#1D3B63]"
                    : "bg-slate-50 text-[#172033] border border-slate-200 hover:bg-slate-100"
                }`}
              >
                <FileText className="w-4 h-4" aria-hidden="true" />
                {t.submitCta}
              </button>

              <button
                type="button"
                onClick={() => onSelectTab("track")}
                className={`px-4 py-2.5 rounded-lg text-xs sm:text-sm font-semibold transition-all flex items-center gap-2 cursor-pointer ${
                  activeTab === "track"
                    ? "bg-[#142B4A] text-white shadow-xs hover:bg-[#1D3B63]"
                    : "bg-slate-50 text-[#172033] border border-slate-200 hover:bg-slate-100"
                }`}
              >
                <Search className="w-4 h-4" aria-hidden="true" />
                {t.trackCta}
              </button>

              <button
                type="button"
                onClick={() => onSelectTab("help")}
                className={`px-4 py-2.5 rounded-lg text-xs sm:text-sm font-semibold transition-all flex items-center gap-2 cursor-pointer ${
                  activeTab === "help"
                    ? "bg-[#142B4A] text-white shadow-xs hover:bg-[#1D3B63]"
                    : "bg-slate-50 text-[#172033] border border-slate-200 hover:bg-slate-100"
                }`}
              >
                <HelpCircle className="w-4 h-4" aria-hidden="true" />
                {t.helpCta}
              </button>
            </div>
          </div>

          {/* Citizen Dashboard Summary Stats Card */}
          <div className="shrink-0 w-full lg:w-72 rounded-lg bg-[#F8FAFC] border border-slate-200 p-4 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-[#142B4A]">Citizen Dashboard</span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-50 border border-blue-200 text-[11px] font-semibold text-[#2563EB]">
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
                    className="rounded-lg bg-white border border-slate-200 p-2.5 text-center"
                  >
                    <Icon className={`w-3.5 h-3.5 mx-auto ${st.tone}`} aria-hidden="true" />
                    <div className={`text-lg font-bold mt-0.5 tabular-nums ${st.tone}`}>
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
          <div className="relative mt-6 pt-5 border-t border-slate-200">
            <ol className="grid grid-cols-1 sm:grid-cols-3 gap-2.5" aria-label="Submission progress">
              {stages.map((s) => {
                const isDone = submitStage > s.step;
                const isCurrent = submitStage === s.step;
                return (
                  <li
                    key={s.step}
                    className={`flex items-center gap-2.5 rounded-lg px-3.5 py-2.5 border text-xs font-semibold transition-colors ${
                      isCurrent
                        ? "bg-[#142B4A] text-white border-[#142B4A]"
                        : isDone
                          ? "bg-teal-50 text-[#0D9488] border-teal-200"
                          : "bg-[#F8FAFC] text-[#64748B] border-slate-200"
                    }`}
                  >
                    {isDone ? (
                      <CheckCircle2 className="w-4 h-4 text-[#0D9488] shrink-0" aria-hidden="true" />
                    ) : (
                      <span
                        className={`w-5 h-5 rounded-full text-[11px] font-bold flex items-center justify-center shrink-0 ${
                          isCurrent
                            ? "bg-white text-[#142B4A]"
                            : "bg-white text-[#64748B] border border-slate-200"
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
