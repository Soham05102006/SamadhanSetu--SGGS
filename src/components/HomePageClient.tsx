"use client";

import React from "react";
import Link from "next/link";
import { Clock, FileText, LogIn, Search, User, UserPlus } from "lucide-react";
import { GovernanceHubCard } from "@/components/landing/GovernanceHubCard";
import { LandingFooter } from "@/components/landing/LandingFooter";
import { LandingNavbar } from "@/components/landing/LandingNavbar";
import { SkylineSection } from "@/components/landing/SkylineSection";
import { HOME_COPY, NAV_COPY, type LangCode } from "@/lib/i18n";
import { usePortalLang } from "@/lib/use-portal-lang";
import { usePortalSession } from "@/lib/use-portal-session";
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
  initialSession?: SessionContext | null;
}

export function HomePageClient({ stats, initialSession }: HomePageClientProps) {
  const [lang, setLang] = usePortalLang();
  const { session } = usePortalSession(initialSession);
  const copy = HOME_COPY[lang];
  const navT = NAV_COPY[lang];

  const EXTRA_HOME_LABELS: Record<
    LangCode,
    { createAccount: string; categoriesWord: string }
  > = {
    en: { createAccount: "Create Citizen Account", categoriesWord: "Categories" },
    hi: { createAccount: "नागरिक खाता बनाएँ", categoriesWord: "श्रेणियाँ" },
    mr: { createAccount: "नागरिक खाते तयार करा", categoriesWord: "श्रेणी" },
  };
  const extra = EXTRA_HOME_LABELS[lang];

  const isAuthenticated = Boolean(session.isAuthenticated && session.userId);
  const isCitizen = isAuthenticated && session.role === "CITIZEN";

  return (
    <div className="min-h-screen flex flex-col bg-gradient-to-b from-[#FDF8F3] to-[#FAEFE4] text-[#15110E] font-sans antialiased">
      {/* SECTION 1: TOP ACCENT BAR + STICKY NAVBAR */}
      <LandingNavbar lang={lang} onChangeLang={setLang} initialSession={session} />

      {/* MAIN HERO + SKYLINE + FLOATING FEATURE BAR */}
      <main className="flex-1 flex flex-col justify-between">
        {/* SECTION 2: HERO SECTION */}
        <section
          id="about-us"
          className="max-w-[1440px] w-full mx-auto px-6 md:px-16 xl:px-32 pt-12 lg:pt-[70px] pb-6 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center"
        >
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

            {/* Primary Hero Actions (Departments & public Track Complaint removed) */}
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <Link
                href="/citizen?tab=submit"
                className="h-[42px] px-4 rounded-[10px] bg-[#C24A18] hover:bg-[#A63D12] text-white text-[14px] font-semibold shadow-[0_8px_20px_rgba(217,86,31,0.30)] inline-flex items-center gap-2 transition-colors whitespace-nowrap"
              >
                <FileText className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{copy.ctaSubmit} →</span>
              </Link>

              {isCitizen ? (
                <>
                  <Link
                    href="/citizen?tab=track"
                    className="h-[42px] px-3.5 rounded-[10px] bg-[#FBF4EC] border border-[#E5D6C6] hover:border-[#C24A18] text-[#2B2420] text-[14px] font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap"
                  >
                    <Search className="w-4 h-4 text-[#6B615A] shrink-0" aria-hidden="true" />
                    <span>{copy.ctaTrack}</span>
                  </Link>
                  <Link
                    href="/citizen/profile"
                    className="h-[42px] px-3.5 rounded-[10px] bg-[#FFFDFB] border border-[#E5D6C6] hover:border-[#C24A18] text-[#2B2420] text-[14px] font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap"
                  >
                    <User className="w-4 h-4 text-[#C24A18] shrink-0" aria-hidden="true" />
                    <span>{navT.citizenProfile}</span>
                  </Link>
                </>
              ) : (
                <>
                  <Link
                    href="/login"
                    className="h-[42px] px-3.5 rounded-[10px] bg-[#FBF4EC] border border-[#E5D6C6] hover:border-[#C24A18] text-[#2B2420] text-[14px] font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap"
                  >
                    <LogIn className="w-4 h-4 text-[#C24A18] shrink-0" aria-hidden="true" />
                    <span>{navT.staffLogin}</span>
                  </Link>

                  <Link
                    href="/signup"
                    className="h-[42px] px-3.5 rounded-[10px] bg-[#FFFDFB] border border-[#E5D6C6] hover:border-[#C24A18] text-[#2B2420] text-[14px] font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap"
                  >
                    <UserPlus className="w-4 h-4 text-[#6B615A] shrink-0" aria-hidden="true" />
                    <span>{extra.createAccount}</span>
                  </Link>
                </>
              )}
            </div>

            {/* Stats Line */}
            <div className="flex items-center gap-3 pt-2">
              <span className="w-9 h-9 rounded-full bg-[#F7ECDF] border border-[#E8D7C3] text-[#15110E] flex items-center justify-center shrink-0">
                <Clock className="w-4 h-4" aria-hidden="true" />
              </span>
              <div>
                <p className="text-[13px] font-semibold text-[#15110E]">
                  {stats.totalDepartments} {copy.statTotalDepts} • {stats.totalCategories} {extra.categoriesWord}
                </p>
                <p className="text-[11px] text-[#6B615A]">{copy.illusCare}</p>
              </div>
            </div>
          </div>

          {/* Right Column (~425px Civic Governance Hub Card) */}
          <div className="lg:col-span-5 flex lg:justify-end">
            <GovernanceHubCard lang={lang} />
          </div>
        </section>

        {/* SECTION 3: FULL-WIDTH INDIAN SKYLINE + FLOATING FEATURE BAR */}
        <SkylineSection lang={lang} />
      </main>

      {/* SECTION 4: DARK FOOTER (#1B1612) */}
      <LandingFooter lang={lang} />
    </div>
  );
}
