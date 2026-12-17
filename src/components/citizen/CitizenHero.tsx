"use client";

import React from "react";
import {
  Building2,
  CheckCircle2,
  FileText,
  Globe,
  HelpCircle,
  Landmark,
  Layers,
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
  departmentCount?: number;
  categoryCount?: number;
}

export function CitizenHero({
  t,
  activeTab,
  onSelectTab,
  submitStage,
  departmentCount = 20,
  categoryCount = 30,
}: CitizenHeroProps) {
  const stages = [
    { step: 1, label: t.stageFill },
    { step: 2, label: t.stageReview },
    { step: 3, label: t.stageDone },
  ] as const;

  const stats = [
    {
      icon: Building2,
      label: "Departments",
      value: `${departmentCount} Connected`,
    },
    {
      icon: Layers,
      label: "Categories",
      value: `${categoryCount} Policy Rules`,
    },
    {
      icon: Globe,
      label: "Languages",
      value: "EN • हिं • मर",
    },
  ];

  return (
    <section className="max-w-7xl w-full mx-auto px-4 sm:px-6 pt-6 pb-5 no-print">
      <div className="relative overflow-hidden rounded-3xl border border-[#cde4d8] bg-gradient-to-br from-white via-[#f5fbf7] to-[#e4f3eb] p-6 sm:p-8 shadow-sm">
        {/* Subtle decorative background accents */}
        <div
          className="pointer-events-none absolute -top-24 -right-24 w-72 h-72 rounded-full bg-emerald-200/35 blur-3xl"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -bottom-20 -left-16 w-56 h-56 rounded-full bg-teal-100/40 blur-2xl"
          aria-hidden="true"
        />

        <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          {/* Left Hero Copy */}
          <div className="max-w-3xl space-y-3.5">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-900/5 border border-emerald-700/20 text-[#143d2b] text-xs font-semibold">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
              <span>{t.heroBadge}</span>
            </div>

            <h1 className="text-2xl sm:text-3xl lg:text-[2rem] font-bold text-[#0d2b1d] tracking-tight leading-[1.2]">
              {t.heroTitle}
            </h1>

            <p className="text-sm sm:text-[15px] text-[#2f4f3f] leading-relaxed max-w-2xl">
              {t.heroSubtitle}
            </p>

            {/* Compact stats row on small/medium viewports */}
            <div className="grid grid-cols-3 gap-2 pt-0.5 lg:hidden">
              {stats.map((st) => {
                const Icon = st.icon;
                return (
                  <div
                    key={st.label}
                    className="rounded-xl bg-white/85 border border-[#cde4d8] px-2.5 py-2 shadow-2xs"
                  >
                    <div className="flex items-center gap-1 text-[10px] font-semibold text-[#527061]">
                      <Icon className="w-3 h-3 text-[#143d2b] shrink-0" aria-hidden="true" />
                      <span className="truncate">{st.label}</span>
                    </div>
                    <div className="text-xs font-bold text-[#143d2b] mt-0.5 truncate">
                      {st.value}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Action Tabs */}
            <div className="pt-1 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => onSelectTab("submit")}
                className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition-all duration-200 flex items-center gap-2 cursor-pointer ${
                  activeTab === "submit"
                    ? "bg-[#143d2b] text-white shadow-md shadow-emerald-950/15 hover:bg-[#1b4d36]"
                    : "bg-white/90 text-[#143d2b] border border-[#cde4d8] hover:bg-[#e8f5ee] hover:border-emerald-400"
                }`}
              >
                <FileText className="w-4 h-4" aria-hidden="true" />
                {t.submitCta}
              </button>

              <button
                type="button"
                onClick={() => onSelectTab("track")}
                className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition-all duration-200 flex items-center gap-2 cursor-pointer ${
                  activeTab === "track"
                    ? "bg-[#143d2b] text-white shadow-md shadow-emerald-950/15 hover:bg-[#1b4d36]"
                    : "bg-white/90 text-[#143d2b] border border-[#cde4d8] hover:bg-[#e8f5ee] hover:border-emerald-400"
                }`}
              >
                <Search className="w-4 h-4" aria-hidden="true" />
                {t.trackCta}
              </button>

              <button
                type="button"
                onClick={() => onSelectTab("help")}
                className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition-all duration-200 flex items-center gap-2 cursor-pointer ${
                  activeTab === "help"
                    ? "bg-[#143d2b] text-white shadow-md shadow-emerald-950/15 hover:bg-[#1b4d36]"
                    : "bg-white/90 text-[#143d2b] border border-[#cde4d8] hover:bg-[#e8f5ee] hover:border-emerald-400"
                }`}
              >
                <HelpCircle className="w-4 h-4" aria-hidden="true" />
                {t.helpCta}
              </button>
            </div>
          </div>

          {/* Right Civic-Service Visual Emblem & Stats Card */}
          <div className="hidden lg:flex shrink-0 items-center justify-center">
            <div className="relative w-64 rounded-2xl bg-white/90 backdrop-blur-sm border border-[#cde4d8] p-4 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <div className="w-10 h-10 rounded-xl bg-[#e8f5ee] border border-[#cde4d8] flex items-center justify-center text-[#143d2b]">
                  <Landmark className="w-5 h-5" aria-hidden="true" />
                </div>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[11px] font-semibold text-emerald-800">
                  <Sparkles className="w-3 h-3" aria-hidden="true" />
                  6-Agent Triage
                </span>
              </div>
              <div className="space-y-2 text-xs">
                {stats.map((st) => {
                  const Icon = st.icon;
                  return (
                    <div
                      key={st.label}
                      className="flex items-center justify-between rounded-lg bg-[#f4f9f6] px-2.5 py-1.5 border border-[#e3f0e9]"
                    >
                      <span className="inline-flex items-center gap-1.5 text-[#2f4f3f]">
                        <Icon className="w-3.5 h-3.5 text-[#143d2b]" aria-hidden="true" />
                        {st.label}
                      </span>
                      <span className="font-bold text-[#143d2b]">{st.value}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* 3-Stage Workflow Stepper (visible in Submit tab) */}
        {activeTab === "submit" && (
          <div className="relative mt-6 pt-5 border-t border-[#cde4d8]/80">
            <ol className="grid grid-cols-1 sm:grid-cols-3 gap-2.5" aria-label="Submission progress">
              {stages.map((s) => {
                const isDone = submitStage > s.step;
                const isCurrent = submitStage === s.step;
                return (
                  <li
                    key={s.step}
                    className={`flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 border text-xs font-semibold transition-colors ${
                      isCurrent
                        ? "bg-[#143d2b] text-white border-[#143d2b] shadow-sm"
                        : isDone
                          ? "bg-[#e8f5ee] text-[#143d2b] border-[#a3d1ba]"
                          : "bg-white/75 text-[#527061] border-[#cde4d8]"
                    }`}
                  >
                    {isDone ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
                    ) : (
                      <span
                        className={`w-5 h-5 rounded-full text-[11px] font-bold flex items-center justify-center shrink-0 ${
                          isCurrent
                            ? "bg-white text-[#143d2b]"
                            : "bg-[#e8f5ee] text-[#527061] border border-[#cde4d8]"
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
