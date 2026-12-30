"use client";

import React from "react";
import Link from "next/link";
import { Clock, FileText, Search } from "lucide-react";
import { BrandedLoadingScreen } from "@/components/landing/BrandedLoadingScreen";
import { AnimatedNumber } from "@/components/core/animated-number";
import { GovernanceHubCard } from "@/components/landing/GovernanceHubCard";
import { LandingFooter } from "@/components/landing/LandingFooter";
import { LandingNavbar } from "@/components/landing/LandingNavbar";
import { LatestUpdatesSidebar } from "@/components/landing/LatestUpdatesSidebar";
import { SkylineSection } from "@/components/landing/SkylineSection";
import { HOME_COPY, type LangCode } from "@/lib/i18n";
import { usePortalLang } from "@/lib/use-portal-lang";
import { usePortalSession } from "@/lib/use-portal-session";
import type { MunicipalAnnouncement } from "@/lib/announcements";
import type { PublicLatestUpdateItem } from "@/lib/grievance-service";
import type { DepartmentRecord, SessionContext } from "@/lib/types";

interface HomePageClientProps {
  departments: DepartmentRecord[];
  stats: {
    totalDepartments: number;
    totalCategories: number;
    totalComplaints: number;
    resolvedComplaints: number;
    processingComplaints: number;
  };
  latestUpdates?: PublicLatestUpdateItem[];
  announcements?: MunicipalAnnouncement[];
  initialSession?: SessionContext | null;
}

export function HomePageClient({ stats, announcements, initialSession }: HomePageClientProps) {
  const [lang, setLang] = usePortalLang();
  const { session } = usePortalSession(initialSession);
  const copy = HOME_COPY[lang];

  const EXTRA_HOME_LABELS: Record<LangCode, { categoriesWord: string }> = {
    en: { categoriesWord: "Categories" },
    hi: { categoriesWord: "श्रेणियाँ" },
    mr: { categoriesWord: "श्रेणी" },
  };
  const extra = EXTRA_HOME_LABELS[lang];

  return (
    <div className="min-h-screen flex flex-col bg-gradient-to-b from-[#FDF8F3] to-[#FAEFE4] text-[#15110E] font-sans antialiased overflow-x-hidden">
      <BrandedLoadingScreen mode="overlay" />
      {/* SECTION 1: TOP ACCENT BAR + STICKY NAVBAR */}
      <LandingNavbar lang={lang} onChangeLang={setLang} initialSession={session} />

      {/* MAIN HERO + FULL-SCREEN HERITAGE BACKGROUND + FLOATING FEATURE BAR */}
      <main className="relative isolate flex-1 flex flex-col justify-between overflow-x-clip">
        {/* Full-screen heritage illustration background (Home Page only) */}
        <div
          aria-hidden="true"
          className="home-heritage-bg pointer-events-none absolute inset-0 -z-20"
        />
        {/* Theme-aware subtle translucent overlay for crisp readability */}
        <div
          aria-hidden="true"
          className="home-heritage-overlay pointer-events-none absolute inset-0 -z-10"
        />

        {/* SECTION 2: HERO SECTION */}
        <section
          id="about-us"
          className="relative z-10 w-full max-w-[1760px] mx-auto px-4 sm:px-6 md:px-12 xl:px-16 2xl:px-20 pt-16 sm:pt-12 lg:pt-[70px] pb-10 sm:pb-16 lg:pb-24 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center"
        >
          {/* Left Column (~55%) */}
          <div className="lg:col-span-7 flex flex-col gap-5 sm:gap-6 min-w-0">
            <div className="self-start inline-flex items-center gap-2 px-3 sm:px-3.5 py-1.5 rounded-full bg-[#F7ECDF] border border-[#E8D7C3] text-[10px] sm:text-[11px] font-semibold uppercase tracking-[0.06em] sm:tracking-[0.08em] text-[#15110E] max-w-full">
              <span className="w-2 h-2 rounded-full bg-[#C24A18] inline-block shrink-0" aria-hidden="true" />
              <span className="truncate">{copy.heroBadge}</span>
            </div>

            <h1 className="font-serif text-[26px] xs:text-[30px] sm:text-4xl md:text-5xl xl:text-[56px] font-bold leading-[1.15] sm:leading-[1.1] tracking-[-0.4px] sm:tracking-[-0.5px] text-[#15110E] break-words">
              {copy.heroTitleLead}
              <br />
              <span className="text-[#C24A18]">{copy.heroTitleHighlight}</span>
            </h1>

            <p className="text-[14px] sm:text-[17px] lg:text-[18px] leading-[1.6] text-[#4A423B] max-w-[560px]">
              {copy.heroDesc}
            </p>

            {/* Primary Hero Actions: Separate Submit & Cream-Themed Track Buttons */}
            <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5 sm:gap-3 pt-1">
              <Link
                href="/citizen?tab=submit"
                className="min-h-[44px] sm:h-[42px] px-4 py-2 rounded-[10px] bg-[#C24A18] hover:bg-[#A63D12] text-white text-[13px] sm:text-[14px] font-semibold shadow-[0_8px_20px_rgba(217,86,31,0.30)] inline-flex items-center justify-center gap-2 transition-colors text-center sm:whitespace-nowrap"
              >
                <FileText className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{copy.ctaSubmit} →</span>
              </Link>

              <Link
                href="/citizen?tab=track"
                className="min-h-[44px] sm:h-[42px] px-4 py-2 rounded-[10px] bg-transparent hover:bg-[#F7ECDF]/70 border border-[#DFCBB5] hover:border-[#C24A18] text-[#2B2420] text-[13px] sm:text-[14px] font-medium inline-flex items-center justify-center gap-2 transition-colors text-center sm:whitespace-nowrap"
              >
                <Search className="w-4 h-4 text-[#6B615A] shrink-0" aria-hidden="true" />
                <span>{copy.ctaTrack}</span>
              </Link>
            </div>

            {/* Stats Line */}
            <div className="flex items-center gap-3 pt-1 sm:pt-2">
              <span className="w-9 h-9 rounded-full bg-[#F7ECDF] border border-[#E8D7C3] text-[#15110E] flex items-center justify-center shrink-0">
                <Clock className="w-4 h-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-[13px] font-semibold text-[#15110E]">
                  <AnimatedNumber value={stats.totalDepartments} springOptions={{ bounce: 0, duration: 1200 }} />{" "}
                  {copy.statTotalDepts} •{" "}
                  <AnimatedNumber value={stats.totalCategories} springOptions={{ bounce: 0, duration: 1200 }} />{" "}
                  {extra.categoriesWord}
                </p>
                <p className="text-[11px] text-[#6B615A]">{copy.illusCare}</p>
              </div>
            </div>
          </div>

          {/* Right Column (~425px Civic Governance Hub Card) */}
          <div className="lg:col-span-5 flex justify-center lg:justify-end">
            <GovernanceHubCard
              lang={lang}
              totalComplaints={stats.totalComplaints}
              resolvedComplaints={stats.resolvedComplaints}
            />
          </div>
        </section>

        {/* SECTION 3: FULL-WIDTH INDIAN SKYLINE + FLOATING FEATURE BAR */}
        <SkylineSection lang={lang} />
      </main>

      {/* SECTION 4: DARK FOOTER (#1B1612) */}
      <LandingFooter lang={lang} />

      {/* FLOATING RIGHT-SIDE NEWS & UPDATES SIDEBAR */}
      <LatestUpdatesSidebar
        lang={lang}
        announcements={announcements}
        isAuthenticated={Boolean(session?.isAuthenticated && session?.userId)}
      />
    </div>
  );
}
