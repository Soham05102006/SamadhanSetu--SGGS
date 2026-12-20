"use client";

import React from "react";
import Link from "next/link";
import { Building2, Clock, FileText, Search } from "lucide-react";
import { GovernanceHubCard } from "@/components/landing/GovernanceHubCard";
import { LandingFooter } from "@/components/landing/LandingFooter";
import { LandingNavbar } from "@/components/landing/LandingNavbar";
import { SkylineSection } from "@/components/landing/SkylineSection";
import { HOME_COPY } from "@/lib/i18n";
import { usePortalLang } from "@/lib/use-portal-lang";
import type { PublicLatestUpdateItem } from "@/lib/grievance-service";
import type { DepartmentRecord } from "@/lib/types";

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
}

export function HomePageClient({ stats }: HomePageClientProps) {
  const [lang, setLang] = usePortalLang();
  const copy = HOME_COPY[lang];

  return (
    <div className="min-h-screen flex flex-col bg-gradient-to-b from-[#FDF8F3] to-[#FAEFE4] text-[#15110E] font-sans antialiased">
      {/* SECTION 1: TOP ACCENT BAR + STICKY NAVBAR */}
      <LandingNavbar lang={lang} onChangeLang={setLang} />

      {/* MAIN HERO + SKYLINE + FLOATING FEATURE BAR */}
      <main className="flex-1 flex flex-col justify-between">
        {/* SECTION 2: HERO SECTION */}
        <section className="max-w-[1440px] w-full mx-auto px-6 md:px-16 xl:px-32 pt-12 lg:pt-[70px] pb-6 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          {/* Left Column (~55%) */}
          <div className="lg:col-span-7 flex flex-col gap-6">
            <div className="self-start inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#F7ECDF] border border-[#E8D7C3] text-[11px] font-semibold uppercase tracking-[0.08em] text-[#15110E]">
              <span className="w-2 h-2 rounded-full bg-[#C24A18] inline-block" aria-hidden="true" />
              <span>{copy.heroBadge}</span>
            </div>

            <h1 className="font-serif text-4xl sm:text-5xl xl:text-[56px] font-bold leading-[1.1] tracking-[-0.5px] text-[#15110E]">
              {copy.heroTitleLead}
              <br />
              <span className="text-[#C24A18]">{copy.heroTitleHighlight}</span>
            </h1>

            <p className="text-[18px] leading-[1.6] text-[#4A423B] max-w-[560px]">
              {copy.heroDesc}
            </p>

            {/* Three Action Buttons */}
            <div className="flex flex-wrap items-center gap-4 pt-1">
              <Link
                href="/citizen?tab=submit"
                className="h-[42px] px-5 rounded-[10px] bg-[#C24A18] hover:bg-[#A63D12] text-white text-[15px] font-semibold shadow-[0_8px_20px_rgba(217,86,31,0.30)] inline-flex items-center gap-2 transition-colors"
              >
                <FileText className="w-4 h-4" aria-hidden="true" />
                <span>{copy.ctaSubmit} →</span>
              </Link>

              <Link
                href="/citizen?tab=track"
                className="h-[42px] px-4 rounded-[10px] bg-[#FBF4EC] border border-[#E5D6C6] hover:border-[#C24A18] text-[#2B2420] text-[15px] font-medium inline-flex items-center gap-2 transition-colors"
              >
                <Search className="w-4 h-4 text-[#6B615A]" aria-hidden="true" />
                <span>{copy.ctaTrack}</span>
              </Link>

              <Link
                href="/departments"
                className="h-[42px] px-4 rounded-[10px] bg-[#FBF4EC] border border-[#E5D6C6] hover:border-[#C24A18] text-[#2B2420] text-[15px] font-medium inline-flex items-center gap-2 transition-colors"
              >
                <Building2 className="w-4 h-4 text-[#C24A18]" aria-hidden="true" />
                <span>{copy.ctaDepartments}</span>
              </Link>
            </div>

            {/* Stats Line */}
            <div className="flex items-center gap-3 pt-2">
              <span className="w-9 h-9 rounded-full bg-[#F7ECDF] border border-[#E8D7C3] text-[#15110E] flex items-center justify-center shrink-0">
                <Clock className="w-4 h-4" aria-hidden="true" />
              </span>
              <div>
                <p className="text-[13px] font-semibold text-[#15110E]">
                  {stats.totalDepartments} Departments • {stats.totalCategories} Categories
                </p>
                <p className="text-[11px] text-[#6B615A]">Human-in-the-Loop Oversight</p>
              </div>
            </div>
          </div>

          {/* Right Column (~425px Civic Governance Hub Card) */}
          <div className="lg:col-span-5 flex lg:justify-end">
            <GovernanceHubCard />
          </div>
        </section>

        {/* SECTION 3: FULL-WIDTH INDIAN SKYLINE + FLOATING FEATURE BAR */}
        <SkylineSection />
      </main>

      {/* SECTION 4: DARK FOOTER (#1B1612) */}
      <LandingFooter />
    </div>
  );
}
