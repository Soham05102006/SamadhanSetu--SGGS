"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Bot,
  CheckCircle2,
  Clock,
  FileText,
  HelpCircle,
  Inbox,
  LogIn,
  Search,
  ShieldCheck,
  Sparkles,
  UserPlus,
} from "lucide-react";
import { AnimatedBackground } from "@/components/core/animated-background";
import { AnimatedNumber } from "@/components/core/animated-number";
import { toLocalizedDigits, type UI_COPY } from "@/lib/i18n";
import { usePortalLang } from "@/lib/use-portal-lang";

type CopyType = (typeof UI_COPY)["en"];

interface CitizenHeroProps {
  t: CopyType;
  activeTab: "submit" | "interview" | "track" | "help" | "guide";
  onSelectTab: (tab: "submit" | "interview" | "track" | "help" | "guide") => void;
  submitStage: 1 | 2 | 3;
  isAuthenticated?: boolean;
  actorName?: string;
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
  isAuthenticated = false,
  actorName = "Guest User",
  citizenStats = { total: 0, pending: 0, resolved: 0 },
}: CitizenHeroProps) {
  const [lang] = usePortalLang();
  const [aiRipple, setAiRipple] = useState<{ x: number; y: number; key: number } | null>(null);

  const handleAiButtonClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    setAiRipple({
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
      key: Date.now(),
    });
    onSelectTab("interview");
  };
  const stages = [
    {
      step: 1,
      label:
        lang === "mr"
          ? "१. श्रेणी, तपशील व कागदपत्रे"
          : lang === "hi"
            ? "1. श्रेणी, विवरण और दस्तावेज़"
            : "1. Category, Details & Docs",
    },
    {
      step: 2,
      label: `${toLocalizedDigits(2, lang)}. ${t.stageReview.replace(/^[0-9०-९]+\.\s*/, "")}`,
    },
    {
      step: 3,
      label: `${toLocalizedDigits(3, lang)}. ${t.stageDone.replace(/^[0-9०-९]+\.\s*/, "")}`,
    },
  ] as const;

  const stats = [
    {
      icon: Inbox,
      label: lang === "mr" ? "एकूण तक्रारी" : lang === "hi" ? "कुल मामले" : "Total Cases",
      value: citizenStats.total,
      tone: "text-[#15110E]",
    },
    {
      icon: Clock,
      label: lang === "mr" ? "प्रलंबित" : lang === "hi" ? "लंबित" : "Pending",
      value: citizenStats.pending,
      tone: "text-[#C24A18]",
    },
    {
      icon: CheckCircle2,
      label: lang === "mr" ? "निराकरण" : lang === "hi" ? "हल किए गए" : "Resolved",
      value: citizenStats.resolved,
      tone: "text-[#2F6B4F]",
    },
  ];

  return (
    <section className="max-w-7xl w-full mx-auto px-3.5 sm:px-6 pt-4 sm:pt-6 pb-4 sm:pb-5 no-print">
      <div className="relative overflow-hidden rounded-[16px] sm:rounded-[20px] border border-[#E9DDD0] bg-[#FFFDFB] p-4 sm:p-6 lg:p-8 shadow-[0_10px_30px_rgba(120,80,40,0.08)]">
        <div
          className="pointer-events-none absolute -top-24 -right-24 w-72 h-72 rounded-full bg-[#FCEEE5]/80 blur-3xl"
          aria-hidden="true"
        />

        <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-5 sm:gap-6">
          <div className="max-w-3xl space-y-3 sm:space-y-3.5 min-w-0">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#F7ECDF] border border-[#E8D7C3] text-[#15110E] text-[11px] sm:text-xs font-semibold max-w-full">
              <ShieldCheck className="w-3.5 h-3.5 text-[#C24A18] shrink-0" aria-hidden="true" />
              <span className="truncate">{t.heroBadge}</span>
            </div>

            <h1 className="font-serif text-[22px] sm:text-3xl lg:text-[34px] font-bold text-[#15110E] tracking-tight leading-snug">
              {t.heroTitle}
            </h1>

            <p className="text-[13px] sm:text-[15px] text-[#4A423B] leading-relaxed max-w-2xl">
              {t.heroSubtitle}
            </p>

            <AnimatedBackground
              value={activeTab}
              onValueChange={(id) => {
                if (id) onSelectTab(id as CitizenHeroProps["activeTab"]);
              }}
              className="rounded-[10px] bg-[#C24A18] shadow-[0_6px_16px_rgba(217,86,31,0.28)]"
              transition={{ type: "spring", bounce: 0.2, duration: 0.3 }}
              wrapperClassName="pt-1 relative flex flex-col xs:flex-row xs:flex-wrap items-stretch xs:items-center gap-2 sm:gap-2.5"
            >
              <button
                type="button"
                data-id="submit"
                className={`px-4 py-2.5 rounded-[10px] text-xs sm:text-sm font-semibold transition-colors duration-300 flex items-center justify-center gap-2 cursor-pointer ${
                  activeTab === "submit"
                    ? "text-white"
                    : "bg-[#FBF4EC]/70 text-[#2B2420] border border-[#E5D6C6] hover:border-[#C24A18]"
                }`}
              >
                <FileText className="w-4 h-4 shrink-0" aria-hidden="true" />
                {t.submitCta}
              </button>

              <button
                type="button"
                data-id="interview"
                onClick={handleAiButtonClick}
                className="group relative inline-flex rounded-[11px] p-[1.5px] bg-gradient-to-r from-[#F6C878] via-[#C65325] to-[#F6C878] ss-ai-border-shimmer ss-ai-glow-breathe transition-all duration-200 hover:-translate-y-0.5 hover:scale-[1.02] active:scale-[0.98] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C65325] focus-visible:ring-offset-2"
              >
                <span className="relative overflow-hidden w-full px-4 py-2.5 rounded-[9.5px] bg-gradient-to-r from-[#C65325] via-[#D96B2B] to-[#E59A33] text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-2">
                  {/* Hover Shine Sweep */}
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-0 -left-1/2 w-1/2 -skew-x-12 bg-gradient-to-r from-transparent via-white/35 to-transparent -translate-x-full group-hover:translate-x-[320%] transition-transform duration-700 ease-out motion-reduce:hidden"
                  />

                  {/* Click Ripple */}
                  {aiRipple && (
                    <span
                      key={aiRipple.key}
                      aria-hidden="true"
                      style={{ left: aiRipple.x, top: aiRipple.y }}
                      className="pointer-events-none absolute w-12 h-12 rounded-full bg-white/40 ss-ai-ripple"
                    />
                  )}

                  <span className="relative z-10 inline-flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-[#FFF3D6] shrink-0" aria-hidden="true" />
                    <Bot className="w-4 h-4 shrink-0" aria-hidden="true" />
                  </span>
                  <span className="relative z-10">
                    {lang === "mr"
                      ? "एआय व्हर्च्युअल इंटरव्ह्यूअर"
                      : lang === "hi"
                        ? "एआई वर्चुअल इंटरव्यूअर"
                        : "AI Virtual Interviewer"}
                  </span>
                  <ArrowRight
                    className="relative z-10 w-3.5 h-3.5 shrink-0 transition-transform duration-200 group-hover:translate-x-1"
                    aria-hidden="true"
                  />
                </span>
              </button>

              <button
                type="button"
                data-id="track"
                className={`px-4 py-2.5 rounded-[10px] text-xs sm:text-sm font-semibold transition-colors duration-300 flex items-center justify-center gap-2 cursor-pointer ${
                  activeTab === "track"
                    ? "text-white"
                    : "bg-[#FBF4EC]/70 text-[#2B2420] border border-[#E5D6C6] hover:border-[#C24A18]"
                }`}
              >
                <Search className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>
                  {isAuthenticated
                    ? lang === "mr"
                      ? "माझ्या तक्रारी व ट्रॅक"
                      : lang === "hi"
                        ? "मेरी शिकायतें व ट्रैक"
                        : "My Complaints & Track"
                    : t.trackCta}
                </span>
              </button>

              <button
                type="button"
                data-id="guide"
                className={`px-4 py-2.5 rounded-[10px] text-xs sm:text-sm font-semibold transition-colors duration-300 flex items-center justify-center gap-2 cursor-pointer ${
                  activeTab === "guide"
                    ? "text-white"
                    : "bg-[#FBF4EC]/70 text-[#2B2420] border border-[#E5D6C6] hover:border-[#C24A18]"
                }`}
              >
                <HelpCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                {t.helpCta}
              </button>
            </AnimatedBackground>
          </div>

          {/* Right Summary Card: Own Stats (Authenticated) or Login/Signup Access (Guest) */}
          {isAuthenticated ? (
            <div className="shrink-0 w-full lg:w-72 rounded-[16px] bg-[#FDF8F3] border border-[#E9DDD0] p-4 space-y-3">
              <div className="flex items-center justify-between text-xs gap-2">
                <span className="font-bold text-[#15110E] truncate">{actorName}</span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#E3EFE6] border border-[#CBE0D1] text-[11px] font-semibold text-[#2F6B4F] shrink-0">
                  <Sparkles className="w-3 h-3" aria-hidden="true" />
                  {lang === "mr" ? "साइन इन" : lang === "hi" ? "साइन इन" : "Signed In"}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {stats.map((st) => {
                  const Icon = st.icon;
                  return (
                    <div
                      key={st.label}
                      className="rounded-xl bg-[#FFFDFB] border border-[#E9DDD0] p-2.5 text-center"
                    >
                      <Icon className={`w-3.5 h-3.5 mx-auto ${st.tone}`} aria-hidden="true" />
                      <div className={`text-lg font-bold mt-0.5 tabular-nums ${st.tone}`}>
                        <AnimatedNumber
                          value={st.value}
                          springOptions={{ bounce: 0, duration: 1400 }}
                        />
                      </div>
                      <div className="text-[10px] font-medium text-[#6B615A] truncate">
                        {st.label}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="shrink-0 w-full lg:w-72 rounded-[16px] bg-[#FDF8F3] border border-[#E9DDD0] p-4 space-y-3">
              <div className="text-xs font-bold text-[#15110E]">
                {lang === "mr"
                  ? "नागरिक खाते प्रवेश"
                  : lang === "hi"
                    ? "नागरिक खाता प्रवेश"
                    : "Citizen Account Access"}
              </div>
              <p className="text-[11px] text-[#6B615A] leading-relaxed">
                {lang === "mr"
                  ? "तक्रारी नोंदवण्यासाठी, अद्यतने पाहण्यासाठी आणि तुमच्या तक्रारी ट्रॅक करण्यासाठी साइन इन करा किंवा नवीन खाते तयार करा."
                  : lang === "hi"
                    ? "शिकायतें दर्ज करने, अपडेट देखने और अपने मामलों को ट्रैक करने के लिए साइन इन करें या खाता बनाएँ।"
                    : "Sign in or create a citizen account to submit complaints, view updates, and track your own cases."}
              </p>
              <div className="grid grid-cols-2 gap-2">
                <Link
                  href="/login"
                  className="h-9 px-3 rounded-lg bg-[#C24A18] hover:bg-[#A63D12] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                >
                  <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{lang === "mr" ? "लॉगिन" : lang === "hi" ? "लॉगिन" : "Login"}</span>
                </Link>
                <Link
                  href="/signup"
                  className="h-9 px-3 rounded-lg bg-white hover:bg-[#F7ECDF] border border-[#E5D6C6] text-[#15110E] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                >
                  <UserPlus className="w-3.5 h-3.5 text-[#C24A18]" aria-hidden="true" />
                  <span>{lang === "mr" ? "साइन अप" : lang === "hi" ? "साइन अप" : "Sign Up"}</span>
                </Link>
              </div>
            </div>
          )}
        </div>

        {/* Workflow Progress Bar (Submit tab, authenticated) */}
        {activeTab === "submit" && isAuthenticated && (
          <div className="relative mt-6 pt-5 border-t border-[#E9DDD0]">
            <ol className="grid grid-cols-1 sm:grid-cols-3 gap-2.5" aria-label="Submission progress">
              {stages.map((s) => {
                const isDone = submitStage > s.step;
                const isCurrent = submitStage === s.step;
                return (
                  <li
                    key={s.step}
                    className={`flex items-center gap-2.5 rounded-[10px] px-3.5 py-2.5 border text-xs font-semibold transition-colors ${
                      isCurrent
                        ? "bg-[#1B1612] text-[#FDF8F3] border-[#1B1612]"
                        : isDone
                          ? "bg-[#E3EFE6] text-[#2F6B4F] border-[#CBE0D1]"
                          : "bg-[#FBF4EC] text-[#6B615A] border-[#E9DDD0]"
                    }`}
                  >
                    {isDone ? (
                      <CheckCircle2 className="w-4 h-4 text-[#2F6B4F] shrink-0" aria-hidden="true" />
                    ) : (
                      <span
                        className={`w-5 h-5 rounded-full text-[11px] font-bold flex items-center justify-center shrink-0 ${
                          isCurrent
                            ? "bg-[#C24A18] text-white"
                            : "bg-[#FFFDFB] text-[#6B615A] border border-[#E9DDD0]"
                        }`}
                      >
                        {toLocalizedDigits(s.step, lang)}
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
