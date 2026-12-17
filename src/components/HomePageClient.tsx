"use client";

import React from "react";
import Link from "next/link";
import {
  Activity,
  ArrowRight,
  Building2,
  CheckCircle2,
  FileText,
  Globe,
  Inbox,
  Landmark,
  Lock,
  Search,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { CivicGovernanceIllustration } from "@/components/CivicGovernanceIllustration";
import { PublicFooter } from "@/components/PublicFooter";
import { PublicNavbar } from "@/components/PublicNavbar";
import { HOME_COPY } from "@/lib/i18n";
import { usePortalLang } from "@/lib/use-portal-lang";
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
}

export function HomePageClient({ departments, stats }: HomePageClientProps) {
  const [lang, setLang] = usePortalLang();
  const c = HOME_COPY[lang];

  const statCards = [
    {
      label: c.statTotalDepts,
      value: stats.totalDepartments.toLocaleString(),
      sublabel: c.statTotalDeptsSub,
      icon: Building2,
      accent: "text-[#124734] bg-[#F2F8F4] border-[#124734]/15",
    },
    {
      label: c.statTotalComplaints,
      value: stats.totalComplaints.toLocaleString(),
      sublabel: c.statTotalComplaintsSub,
      icon: Inbox,
      accent: "text-[#124734] bg-[#F2F8F4] border-[#124734]/15",
    },
    {
      label: c.statResolved,
      value: stats.resolvedComplaints.toLocaleString(),
      sublabel: c.statResolvedSub,
      icon: CheckCircle2,
      accent: "text-[#16865B] bg-emerald-50 border-emerald-200",
    },
    {
      label: c.statProcessing,
      value: stats.processingComplaints.toLocaleString(),
      sublabel: c.statProcessingSub,
      icon: Activity,
      accent: "text-[#124734] bg-[#F2F8F4] border-[#D6B45B]/50",
    },
  ];

  const steps = [
    {
      num: "01",
      title: c.step1Title,
      icon: FileText,
      description: c.step1Desc,
      ctaLabel: c.step1Cta,
      ctaHref: "/citizen?tab=submit",
    },
    {
      num: "02",
      title: c.step2Title,
      icon: Sparkles,
      description: c.step2Desc,
      ctaLabel: c.step2Cta,
      ctaHref: "/departments",
    },
    {
      num: "03",
      title: c.step3Title,
      icon: Search,
      description: c.step3Desc,
      ctaLabel: c.step3Cta,
      ctaHref: "/citizen?tab=track",
    },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#F7FAF8] text-[#172B25]">
      <PublicNavbar activePath="home" lang={lang} onChangeLang={setLang} />

      {/* Hero Section */}
      <section className="relative bg-white border-b border-[#124734]/12 overflow-hidden">
        <div
          className="pointer-events-none absolute -top-32 right-0 w-96 h-96 rounded-full bg-[#F2F8F4] blur-3xl opacity-80"
          aria-hidden="true"
        />
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 py-12 sm:py-16 lg:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            {/* Left Section */}
            <div className="lg:col-span-7 space-y-5">
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#F2F8F4] text-[#124734] text-[11px] font-bold tracking-wider uppercase border border-[#124734]/15 shadow-2xs">
                <span className="w-2 h-2 rounded-full bg-[#D6B45B]" aria-hidden="true" />
                <span>{c.heroBadge}</span>
              </div>

              <div className="space-y-2.5">
                <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold text-[#172B25] tracking-tight leading-[1.14]">
                  {c.heroTitleLead}{" "}
                  <span className="text-[#124734]">{c.heroTitleHighlight}</span>
                </h1>
                <p className="text-base sm:text-lg font-semibold text-[#16865B]">
                  {c.heroSupport}
                </p>
              </div>

              <p className="text-sm sm:text-base text-[#66766E] leading-relaxed max-w-2xl">
                {c.heroDesc}
              </p>

              <div className="pt-2 flex flex-wrap gap-3">
                <Link
                  href="/citizen?tab=submit"
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-[#124734] hover:bg-[#16865B] text-white text-sm font-bold shadow-sm hover:shadow-md hover:-translate-y-0.5 transition-all duration-200"
                >
                  <FileText className="w-4 h-4" aria-hidden="true" />
                  <span>{c.ctaSubmit}</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </Link>

                <Link
                  href="/citizen?tab=track"
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-xl bg-[#F2F8F4] hover:bg-[#E4F1E9] text-[#124734] border border-[#124734]/20 text-sm font-bold transition-all duration-200"
                >
                  <Search className="w-4 h-4 text-[#16865B]" aria-hidden="true" />
                  <span>{c.ctaTrack}</span>
                </Link>

                <Link
                  href="/departments"
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-xl bg-white hover:bg-[#F2F8F4] text-[#124734] border border-[#124734]/20 text-sm font-bold transition-all duration-200"
                >
                  <Building2 className="w-4 h-4 text-[#124734]" aria-hidden="true" />
                  <span>{c.ctaDepartments}</span>
                </Link>
              </div>
            </div>

            {/* Right Section */}
            <div className="lg:col-span-5">
              <CivicGovernanceIllustration
                departmentCount={stats.totalDepartments}
                categoryCount={stats.totalCategories}
                lang={lang}
              />
            </div>
          </div>
        </div>
      </section>

      {/* Live Statistics Section */}
      <section
        aria-label={c.statsHeading}
        className="max-w-7xl w-full mx-auto px-4 sm:px-6 -mt-6 relative z-10"
      >
        <div className="bg-white rounded-2xl border border-[#124734]/12 shadow-sm p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#124734]">
              <Landmark className="w-4 h-4 text-[#16865B]" aria-hidden="true" />
              <span>{c.statsHeading}</span>
            </div>
            <span className="text-[11px] font-medium text-[#66766E]">{c.statsNote}</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {statCards.map((card) => {
              const Icon = card.icon;
              return (
                <div
                  key={card.label}
                  className="rounded-xl bg-[#F7FAF8] border border-[#124734]/10 p-4 flex items-start justify-between gap-3 hover:border-[#16865B]/40 transition-colors"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="text-xs font-semibold text-[#66766E]">{card.label}</div>
                    <div className="text-2xl sm:text-3xl font-extrabold text-[#172B25] tabular-nums tracking-tight">
                      {card.value}
                    </div>
                    <div className="text-[11px] text-[#66766E] truncate">{card.sublabel}</div>
                  </div>
                  <div
                    className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${card.accent}`}
                  >
                    <Icon className="w-5 h-5" aria-hidden="true" />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section id="how-it-works" className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-14 space-y-7">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div className="max-w-2xl space-y-1.5">
            <div className="text-xs font-bold uppercase tracking-wider text-[#16865B]">
              {c.howTag}
            </div>
            <h2 className="text-2xl sm:text-3xl font-bold text-[#172B25] tracking-tight">
              {c.howTitle}
            </h2>
            <p className="text-sm text-[#66766E]">{c.howSubtitle}</p>
          </div>
          <Link
            href="/citizen?tab=help"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[#124734] hover:text-[#16865B] transition-colors"
          >
            <span>{c.howHelpLink}</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </Link>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {steps.map((step) => {
            const Icon = step.icon;
            return (
              <article
                key={step.num}
                className="group bg-white rounded-2xl border border-[#124734]/12 p-6 shadow-2xs hover:shadow-md hover:border-[#16865B]/45 transition-all duration-200 flex flex-col justify-between gap-5"
              >
                <div className="space-y-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="w-10 h-10 rounded-xl bg-[#F2F8F4] border border-[#124734]/15 text-[#124734] group-hover:bg-[#124734] group-hover:text-white transition-colors flex items-center justify-center">
                      <Icon className="w-5 h-5" aria-hidden="true" />
                    </div>
                    <span className="font-mono text-xs font-bold px-2.5 py-1 rounded-full bg-[#F2F8F4] text-[#124734] border border-[#124734]/12">
                      STEP {step.num}
                    </span>
                  </div>
                  <h3 className="font-bold text-base sm:text-lg text-[#172B25]">{step.title}</h3>
                  <p className="text-sm text-[#66766E] leading-relaxed">{step.description}</p>
                </div>

                <Link
                  href={step.ctaHref}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-[#124734] group-hover:text-[#16865B] transition-colors"
                >
                  <span>{step.ctaLabel}</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </Link>
              </article>
            );
          })}
        </div>
      </section>

      {/* Connected District Departments */}
      <section className="max-w-7xl w-full mx-auto px-4 sm:px-6 pb-14 space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="space-y-1">
            <div className="text-xs font-bold uppercase tracking-wider text-[#16865B]">
              {c.deptTag}
            </div>
            <h2 className="text-xl sm:text-2xl font-bold text-[#172B25]">
              {c.deptTitle} ({departments.length})
            </h2>
            <p className="text-xs sm:text-sm text-[#66766E]">{c.deptSubtitle}</p>
          </div>
          <Link
            href="/departments"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white border border-[#124734]/15 text-xs font-bold text-[#124734] hover:bg-[#F2F8F4] transition-colors"
          >
            <span>{c.deptAllLink}</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 lg:grid-cols-5 gap-3">
          {departments.map((d) => (
            <Link
              key={d.department_id}
              href={`/departments/${d.department_id}`}
              className="group bg-white rounded-xl border border-[#124734]/12 p-3.5 hover:border-[#16865B] hover:bg-[#F2F8F4]/70 hover:shadow-xs transition-all flex flex-col justify-between gap-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded bg-[#F2F8F4] text-[#124734] border border-[#124734]/12">
                  {d.department_id}
                </span>
                <ArrowRight
                  className="w-3.5 h-3.5 text-[#66766E] opacity-0 group-hover:opacity-100 group-hover:text-[#124734] transition-opacity"
                  aria-hidden="true"
                />
              </div>
              <div>
                <div className="text-xs font-bold text-[#172B25] line-clamp-2">
                  {d.department_name}
                </div>
                <div className="text-[11px] text-[#66766E] line-clamp-1 mt-0.5">
                  {d.service_scope}
                </div>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* Governance Trust, Privacy & Portal Access Section */}
      <section className="max-w-7xl w-full mx-auto px-4 sm:px-6 pb-16">
        <div className="rounded-3xl bg-[#0B3024] text-white p-6 sm:p-10 shadow-md space-y-8">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-[#124734] border border-[#16865B]/40 flex items-center justify-center shrink-0">
                <Globe className="w-5 h-5 text-[#D6B45B]" aria-hidden="true" />
              </div>
              <div>
                <h3 className="font-bold text-sm sm:text-base text-white">{c.trust1Title}</h3>
                <p className="text-xs text-[#F2F8F4]/80 mt-1 leading-relaxed">{c.trust1Desc}</p>
              </div>
            </div>

            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-[#124734] border border-[#16865B]/40 flex items-center justify-center shrink-0">
                <Lock className="w-5 h-5 text-[#D6B45B]" aria-hidden="true" />
              </div>
              <div>
                <h3 className="font-bold text-sm sm:text-base text-white">{c.trust2Title}</h3>
                <p className="text-xs text-[#F2F8F4]/80 mt-1 leading-relaxed">{c.trust2Desc}</p>
              </div>
            </div>

            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-[#124734] border border-[#16865B]/40 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5 text-[#D6B45B]" aria-hidden="true" />
              </div>
              <div>
                <h3 className="font-bold text-sm sm:text-base text-white">{c.trust3Title}</h3>
                <p className="text-xs text-[#F2F8F4]/80 mt-1 leading-relaxed">{c.trust3Desc}</p>
              </div>
            </div>
          </div>

          <div className="pt-6 border-t border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="text-xs text-[#F2F8F4]/80">{c.bottomPrompt}</div>
            <div className="flex flex-wrap gap-2.5">
              <Link
                href="/citizen?tab=submit"
                className="px-4 py-2 rounded-xl bg-[#16865B] hover:bg-[#199968] text-white text-xs font-bold transition-colors"
              >
                {c.bottomCitizenCta}
              </Link>
              <Link
                href="/login"
                className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/15 text-xs font-bold transition-colors"
              >
                {c.bottomStaffCta}
              </Link>
            </div>
          </div>
        </div>
      </section>

      <PublicFooter />
    </div>
  );
}

