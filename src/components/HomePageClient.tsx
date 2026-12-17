"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowRight,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Database,
  FileText,
  GitMerge,
  Globe,
  Inbox,
  Landmark,
  Languages,
  Lock,
  Search,
  ShieldCheck,
  Sparkles,
  Wrench,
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
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const c = HOME_COPY[lang];

  const statCards = [
    {
      label: c.statTotalDepts,
      value: stats.totalDepartments.toLocaleString(),
      sublabel: c.statTotalDeptsSub,
      icon: Building2,
      accent: "text-[#142B4A] bg-slate-100 border-slate-200",
    },
    {
      label: c.statTotalComplaints,
      value: stats.totalComplaints.toLocaleString(),
      sublabel: c.statTotalComplaintsSub,
      icon: Inbox,
      accent: "text-[#2563EB] bg-blue-50 border-blue-200",
    },
    {
      label: c.statResolved,
      value: stats.resolvedComplaints.toLocaleString(),
      sublabel: c.statResolvedSub,
      icon: CheckCircle2,
      accent: "text-emerald-700 bg-emerald-50 border-emerald-200",
    },
    {
      label: c.statProcessing,
      value: stats.processingComplaints.toLocaleString(),
      sublabel: c.statProcessingSub,
      icon: Activity,
      accent: "text-[#0D9488] bg-teal-50 border-teal-200",
    },
  ];

  const agents = [
    {
      name: "Intake Agent",
      role: "EN / HI / MR extraction & completeness",
      icon: Languages,
    },
    {
      name: "Policy Gate Agent",
      role: "Sensitivity, identity & human-review enforcement",
      icon: ShieldCheck,
    },
    {
      name: "Case Memory RAG",
      role: "Advisory historical case retrieval",
      icon: Database,
    },
    {
      name: "Incident Grouping",
      role: "14-day local cluster detection (INC-XXXX)",
      icon: GitMerge,
    },
    {
      name: "SLA Risk Agent",
      role: "Delay risk estimation against SLA targets",
      icon: Activity,
    },
    {
      name: "Action Tools Agent",
      role: "Idempotent mock work orders & notifications",
      icon: Wrench,
    },
  ];

  const faqs = [
    {
      q: "How do I submit and track a complaint on SamadhanSetu?",
      a: "Open Submit Complaint, pick or auto-detect a category, describe your issue in English, Hindi, or Marathi, set your taluka and locality, and confirm the AI-structured summary. You receive a Grievance ID (e.g. GRV-00801) to track every milestone anytime.",
    },
    {
      q: "Does AI automatically close sensitive or disputed complaints?",
      a: "No. Policy Gate enforces Category Master rules so sensitive, identity-protected, disputed, or low-confidence cases are always routed to human Department Officers or Category Grievance Officers and never auto-closed.",
    },
    {
      q: "How is my privacy protected when reporting sensitive issues?",
      a: "Categories marked with identity protection automatically mask your name and contact details in staff queues and maps, keeping only taluka-level aggregates visible.",
    },
    {
      q: "What if I am not satisfied with a resolution?",
      a: "On Track Complaint, any Resolved or Closed complaint includes Dispute Decision and Request Reopen options that escalate the case directly to a Category Grievance Officer.",
    },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-[#172033]">
      <PublicNavbar activePath="home" lang={lang} onChangeLang={setLang} />

      {/* Hero Section */}
      <section className="relative bg-white border-b border-slate-200 overflow-hidden">
        <div
          className="pointer-events-none absolute -top-32 right-0 w-[28rem] h-[28rem] rounded-full bg-blue-50/70 blur-3xl"
          aria-hidden="true"
        />
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 py-12 sm:py-16 lg:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            <div className="lg:col-span-7 space-y-5">
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-100 text-[#142B4A] text-[11px] font-bold tracking-wider uppercase border border-slate-200">
                <span className="w-2 h-2 rounded-full bg-[#0D9488]" aria-hidden="true" />
                <span>{c.heroBadge}</span>
              </div>

              <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold text-[#172033] tracking-tight leading-[1.14]">
                {c.heroTitleLead}{" "}
                <span className="text-[#2563EB]">{c.heroTitleHighlight}</span>
              </h1>

              <p className="text-base sm:text-lg text-[#64748B] leading-relaxed max-w-2xl">
                {c.heroDesc}
              </p>

              <div className="pt-2 flex flex-wrap gap-3">
                <Link
                  href="/citizen?tab=submit"
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-[#142B4A] hover:bg-[#1D3B63] text-white text-sm font-semibold shadow-sm hover:-translate-y-0.5 transition-all"
                >
                  <FileText className="w-4 h-4" aria-hidden="true" />
                  <span>{c.ctaSubmit}</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </Link>

                <Link
                  href="/citizen?tab=track"
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-xl bg-blue-50 hover:bg-blue-100/80 text-[#142B4A] border border-blue-200 text-sm font-semibold transition-all"
                >
                  <Search className="w-4 h-4 text-[#2563EB]" aria-hidden="true" />
                  <span>{c.ctaTrack}</span>
                </Link>

                <Link
                  href="/departments"
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-xl bg-white hover:bg-slate-50 text-[#172033] border border-slate-200 text-sm font-semibold transition-all"
                >
                  <Building2 className="w-4 h-4 text-[#0D9488]" aria-hidden="true" />
                  <span>{c.ctaDepartments}</span>
                </Link>
              </div>
            </div>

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

      {/* Platform Data Snapshot */}
      <section
        aria-label={c.statsHeading}
        className="max-w-7xl w-full mx-auto px-4 sm:px-6 -mt-6 relative z-10"
      >
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#142B4A]">
              <Landmark className="w-4 h-4 text-[#2563EB]" aria-hidden="true" />
              <span>{c.statsHeading}</span>
            </div>
            <span className="text-[11px] font-medium text-[#64748B]">{c.statsNote}</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {statCards.map((card) => {
              const Icon = card.icon;
              return (
                <div
                  key={card.label}
                  className="rounded-xl bg-[#F8FAFC] border border-slate-200 p-4 flex items-start justify-between gap-3 hover:border-[#2563EB]/40 transition-colors"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="text-xs font-semibold text-[#64748B]">{card.label}</div>
                    <div className="text-2xl sm:text-3xl font-bold text-[#172033] tabular-nums tracking-tight">
                      {card.value}
                    </div>
                    <div className="text-[11px] text-[#64748B] truncate">{card.sublabel}</div>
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

      {/* AI-Powered Governance Features (6-Agent Showcase) */}
      <section className="max-w-7xl w-full mx-auto px-4 sm:px-6 pt-12 pb-14">
        <div className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-8 shadow-2xs space-y-6">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
            <div className="max-w-2xl space-y-1.5">
              <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#0D9488]">
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{c.aiSectionTag}</span>
              </div>
              <h2 className="text-xl sm:text-2xl font-bold text-[#172033]">
                {c.aiSectionTitle}
              </h2>
              <p className="text-sm text-[#64748B] leading-relaxed">{c.aiSectionDesc}</p>
            </div>
            <Link
              href="/citizen?tab=submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#142B4A] hover:bg-[#1D3B63] text-white text-xs font-semibold shrink-0 transition-colors"
            >
              <span>Try Live AI Triage</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {agents.map((ag) => {
              const Icon = ag.icon;
              return (
                <div
                  key={ag.name}
                  className="rounded-xl bg-[#F8FAFC] border border-slate-200 p-4 flex items-start gap-3"
                >
                  <div className="w-8 h-8 rounded-lg bg-white border border-slate-200 text-[#142B4A] flex items-center justify-center shrink-0">
                    <Icon className="w-4 h-4 text-[#2563EB]" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[#172033]">{ag.name}</div>
                    <p className="text-xs text-[#64748B] mt-0.5 leading-snug">{ag.role}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Connected District Departments */}
      <section className="max-w-7xl w-full mx-auto px-4 sm:px-6 pb-14 space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="space-y-1">
            <div className="text-xs font-bold uppercase tracking-wider text-[#2563EB]">
              {c.deptTag}
            </div>
            <h2 className="text-xl sm:text-2xl font-bold text-[#172033]">
              {c.deptTitle} ({departments.length})
            </h2>
            <p className="text-xs sm:text-sm text-[#64748B]">{c.deptSubtitle}</p>
          </div>
          <Link
            href="/departments"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-[#142B4A] hover:bg-slate-50 transition-colors"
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
              className="group bg-white rounded-xl border border-slate-200 p-3.5 hover:border-[#2563EB] hover:shadow-xs transition-all flex flex-col justify-between gap-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded bg-slate-100 text-[#142B4A] border border-slate-200">
                  {d.department_id}
                </span>
                <ArrowRight
                  className="w-3.5 h-3.5 text-[#64748B] opacity-0 group-hover:opacity-100 group-hover:text-[#2563EB] transition-opacity"
                  aria-hidden="true"
                />
              </div>
              <div>
                <div className="text-xs font-bold text-[#172033] line-clamp-2">
                  {d.department_name}
                </div>
                <div className="text-[11px] text-[#64748B] line-clamp-1 mt-0.5">
                  {d.service_scope}
                </div>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* About Us, Privacy & Citizen Benefits */}
      <section id="about-us" className="max-w-7xl w-full mx-auto px-4 sm:px-6 pb-14">
        <div className="rounded-2xl bg-[#142B4A] text-white p-6 sm:p-10 shadow-md space-y-8">
          <div className="max-w-3xl space-y-2">
            <div className="text-xs font-bold uppercase tracking-wider text-[#0D9488]">
              {c.aboutTag}
            </div>
            <h2 className="text-2xl font-bold text-white">{c.aboutTitle}</h2>
            <p className="text-sm text-slate-300 leading-relaxed">{c.aboutDesc}</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-[#0B192C] border border-slate-700 flex items-center justify-center shrink-0">
                <Globe className="w-5 h-5 text-[#0D9488]" aria-hidden="true" />
              </div>
              <div>
                <h3 className="font-bold text-sm sm:text-base text-white">{c.trust1Title}</h3>
                <p className="text-xs text-slate-300 mt-1 leading-relaxed">{c.trust1Desc}</p>
              </div>
            </div>

            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-[#0B192C] border border-slate-700 flex items-center justify-center shrink-0">
                <Lock className="w-5 h-5 text-[#0D9488]" aria-hidden="true" />
              </div>
              <div>
                <h3 className="font-bold text-sm sm:text-base text-white">{c.trust2Title}</h3>
                <p className="text-xs text-slate-300 mt-1 leading-relaxed">{c.trust2Desc}</p>
              </div>
            </div>

            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-[#0B192C] border border-slate-700 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5 text-[#0D9488]" aria-hidden="true" />
              </div>
              <div>
                <h3 className="font-bold text-sm sm:text-base text-white">{c.trust3Title}</h3>
                <p className="text-xs text-slate-300 mt-1 leading-relaxed">{c.trust3Desc}</p>
              </div>
            </div>
          </div>

          <div className="pt-6 border-t border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="text-xs text-slate-300">{c.bottomPrompt}</div>
            <div className="flex flex-wrap gap-2.5">
              <Link
                href="/citizen?tab=submit"
                className="px-4 py-2 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold transition-colors"
              >
                {c.bottomCitizenCta}
              </Link>
              <Link
                href="/login"
                className="px-4 py-2 rounded-lg bg-white/10 hover:bg-white/20 text-white border border-white/15 text-xs font-semibold transition-colors"
              >
                {c.bottomStaffCta}
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* FAQ Section */}
      <section className="max-w-7xl w-full mx-auto px-4 sm:px-6 pb-16">
        <div className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-8 shadow-2xs space-y-5">
          <div>
            <h2 className="text-xl font-bold text-[#172033]">{c.faqTitle}</h2>
            <p className="text-xs sm:text-sm text-[#64748B] mt-0.5">{c.faqSubtitle}</p>
          </div>
          <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
            {faqs.map((faq, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={faq.q} className="bg-white">
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    aria-expanded={isOpen}
                    className="w-full px-4 py-3.5 text-left flex items-center justify-between gap-3 hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    <span className="text-xs sm:text-sm font-semibold text-[#172033]">
                      {faq.q}
                    </span>
                    {isOpen ? (
                      <ChevronUp className="w-4 h-4 text-[#2563EB] shrink-0" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-[#64748B] shrink-0" aria-hidden="true" />
                    )}
                  </button>
                  {isOpen && (
                    <div className="px-4 pb-4 pt-3 text-xs sm:text-sm text-[#64748B] leading-relaxed bg-[#F8FAFC] border-t border-slate-100 animate-fade-slide-up">
                      {faq.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <PublicFooter />
    </div>
  );
}
