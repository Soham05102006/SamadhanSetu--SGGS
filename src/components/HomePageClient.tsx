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
  Clock,
  Database,
  FileText,
  GitMerge,
  Globe,
  HelpCircle,
  Inbox,
  Landmark,
  Languages,
  Lock,
  Mail,
  MapPin,
  Phone,
  Search,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Wrench,
} from "lucide-react";
import { PriorityBadge, StatusBadge } from "@/components/Badges";
import { CivicGovernanceIllustration } from "@/components/CivicGovernanceIllustration";
import { PublicFooter } from "@/components/PublicFooter";
import { PublicNavbar } from "@/components/PublicNavbar";
import { AnimatedCounter } from "@/components/ui/AnimatedCounter";
import type { PublicLatestUpdateItem } from "@/lib/grievance-service";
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
  latestUpdates?: PublicLatestUpdateItem[];
}

export function HomePageClient({
  departments,
  stats,
  latestUpdates = [],
}: HomePageClientProps) {
  const [lang, setLang] = usePortalLang();
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const c = HOME_COPY[lang];

  const statCards = [
    {
      label: c.statTotalDepts,
      value: stats.totalDepartments,
      sublabel: c.statTotalDeptsSub,
      icon: Building2,
      iconTone: "text-[#142B49] bg-[#F8FAFC] border-[#E2E8F0]",
      valueTone: "text-[#142B49]",
    },
    {
      label: c.statTotalComplaints,
      value: stats.totalComplaints,
      sublabel: c.statTotalComplaintsSub,
      icon: Inbox,
      iconTone: "text-[#2563EB] bg-blue-50/70 border-blue-200/80",
      valueTone: "text-[#172B4D]",
    },
    {
      label: c.statResolved,
      value: stats.resolvedComplaints,
      sublabel: c.statResolvedSub,
      icon: CheckCircle2,
      iconTone: "text-[#059669] bg-emerald-50/70 border-emerald-200/80",
      valueTone: "text-[#059669]",
    },
    {
      label: c.statProcessing,
      value: stats.processingComplaints,
      sublabel: c.statProcessingSub,
      icon: Activity,
      iconTone: "text-[#0D9488] bg-[#F0FDFA] border-teal-200/80",
      valueTone: "text-[#0D9488]",
    },
  ];

  const workflowSteps = [
    {
      step: "01",
      title: c.step1Title.replace(/^\d+\.\s*/, ""),
      desc: c.step1Desc,
      icon: Languages,
      badge: "EN • HI • MR",
    },
    {
      step: "02",
      title: c.step2Title.replace(/^\d+\.\s*/, ""),
      desc: c.step2Desc,
      icon: Sparkles,
      badge: "6-Agent Pipeline",
    },
    {
      step: "03",
      title: c.step3Title.replace(/^\d+\.\s*/, ""),
      desc: c.step3Desc,
      icon: UserCheck,
      badge: "Citizen Control",
    },
    {
      step: "04",
      title: c.step4Title.replace(/^\d+\.\s*/, ""),
      desc: c.step4Desc,
      icon: CheckCircle2,
      badge: "Live Milestones",
    },
  ];

  const agents = [
    {
      name: "Intake Agent",
      tag: "Language & Completeness",
      role: "EN / HI / MR extraction, verbatim text preservation, and missing-detail prompts.",
      icon: Languages,
    },
    {
      name: "Policy Gate Agent",
      tag: "Human-in-the-Loop",
      role: "Enforces sensitivity, identity masking, and never auto-closes disputed cases.",
      icon: ShieldCheck,
    },
    {
      name: "Case Memory RAG",
      tag: "Historical Context",
      role: "Retrieves similar past district resolutions as advisory evidence for officers.",
      icon: Database,
    },
    {
      name: "Incident Grouping",
      tag: "Cluster Detection",
      role: "Links recurring local issues over a 14-day window under INC-XXXX IDs.",
      icon: GitMerge,
    },
    {
      name: "SLA Risk Agent",
      tag: "Delay Prediction",
      role: "Estimates delay risk (LOW / MEDIUM / HIGH) against Category Master SLA targets.",
      icon: Activity,
    },
    {
      name: "Action Tools Agent",
      tag: "Audit Dispatch",
      role: "Creates idempotent mock work orders and localized citizen status notifications.",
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
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-[#172B4D]">
      <PublicNavbar activePath="home" lang={lang} onChangeLang={setLang} />

      {/* Hero Section */}
      <section className="relative bg-white border-b border-[#E2E8F0] overflow-hidden">
        <div
          className="pointer-events-none absolute -top-24 right-0 w-[26rem] h-[26rem] rounded-full bg-blue-50/70 blur-3xl"
          aria-hidden="true"
        />

        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 py-10 sm:py-12 lg:py-14">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
            <div className="lg:col-span-7 space-y-5">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#F8FAFC] text-[#142B49] text-[11px] font-semibold tracking-wider uppercase border border-[#E2E8F0]">
                <span className="w-1.5 h-1.5 rounded-full bg-[#0D9488]" aria-hidden="true" />
                <span>{c.heroBadge}</span>
              </div>

              <h1 className="font-heading text-3xl sm:text-4xl lg:text-[44px] font-bold text-[#142B49] tracking-[-0.025em] leading-[1.15]">
                {c.heroTitleLead}
                <span className="block text-[#2563EB] mt-1">{c.heroTitleHighlight}</span>
              </h1>

              <p className="text-[15px] sm:text-base text-[#64748B] leading-relaxed max-w-xl">
                {c.heroDesc}
              </p>

              <div className="pt-1 flex flex-wrap items-center gap-2.5">
                <Link
                  href="/citizen?tab=submit"
                  className="w-full sm:w-auto h-11 inline-flex items-center justify-center gap-2 px-5 rounded-lg bg-[#142B49] hover:bg-[#1D3B63] text-white text-sm font-semibold shadow-xs transition-colors"
                >
                  <FileText className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{c.ctaSubmit}</span>
                  <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                </Link>

                <Link
                  href="/citizen?tab=track"
                  className="w-full sm:w-auto h-11 inline-flex items-center justify-center gap-2 px-5 rounded-lg bg-white hover:bg-[#F8FAFC] text-[#142B49] border border-[#E2E8F0] hover:border-[#CBD5E1] text-sm font-semibold transition-colors"
                >
                  <Search className="w-4 h-4 text-[#2563EB] shrink-0" aria-hidden="true" />
                  <span>{c.ctaTrack}</span>
                </Link>

                <Link
                  href="/departments"
                  className="w-full sm:w-auto h-11 inline-flex items-center justify-center gap-2 px-5 rounded-lg bg-[#F0FDFA] hover:bg-teal-100/70 text-[#0D9488] border border-teal-200/80 text-sm font-semibold transition-colors"
                >
                  <Building2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{c.ctaDepartments}</span>
                </Link>
              </div>

              {/* Trust Highlights Strip */}
              <div className="pt-1 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-medium text-[#64748B]">
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#0D9488]" aria-hidden="true" />
                  <span>English, हिन्दी &amp; मराठी</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#2563EB]" aria-hidden="true" />
                  <span>Policy-Gated Human Review</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-[#142B49]" aria-hidden="true" />
                  <span>Traceable Grievance IDs</span>
                </span>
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
        className="max-w-7xl w-full mx-auto px-4 sm:px-6 pt-8"
      >
        <div className="bg-white rounded-xl border border-[#E2E8F0] shadow-[0_1px_2px_rgba(20,43,73,0.04)] p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#142B49]">
              <Landmark className="w-4 h-4 text-[#2563EB]" aria-hidden="true" />
              <span>{c.statsHeading}</span>
            </div>
            <span className="text-xs text-[#64748B]">{c.statsNote}</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {statCards.map((card) => {
              const Icon = card.icon;
              return (
                <div
                  key={card.label}
                  className="rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] p-4 flex items-start justify-between gap-3 ss-card-hover"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="text-xs font-medium text-[#64748B]">{card.label}</div>
                    <div className={`font-heading text-2xl sm:text-3xl font-bold tracking-tight ${card.valueTone}`}>
                      <AnimatedCounter value={card.value} />
                    </div>
                    <div className="text-[11px] text-[#64748B] truncate">{card.sublabel}</div>
                  </div>
                  <div
                    className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${card.iconTone}`}
                  >
                    <Icon className="w-4.5 h-4.5" aria-hidden="true" />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* How SamadhanSetu Works */}
      <section className="max-w-7xl w-full mx-auto px-4 sm:px-6 pt-12 pb-6 space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1 max-w-2xl">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#0D9488]">
              <Clock className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{c.howTag}</span>
            </div>
            <h2 className="font-heading text-xl sm:text-2xl font-bold text-[#142B49]">
              {c.howTitle}
            </h2>
            <p className="text-sm text-[#64748B] leading-relaxed">{c.howSubtitle}</p>
          </div>
          <Link
            href="/citizen?tab=help"
            className="h-9 inline-flex items-center gap-1.5 px-3.5 rounded-lg bg-white border border-[#E2E8F0] text-xs font-semibold text-[#142B49] hover:border-[#CBD5E1] hover:bg-[#F8FAFC] transition-colors"
          >
            <HelpCircle className="w-3.5 h-3.5 text-[#2563EB]" aria-hidden="true" />
            <span>{c.howHelpLink}</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {workflowSteps.map((ws) => {
            const Icon = ws.icon;
            return (
              <div
                key={ws.step}
                className="bg-white rounded-xl border border-[#E2E8F0] p-5 shadow-[0_1px_2px_rgba(20,43,73,0.04)] ss-card-hover flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="w-9 h-9 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] text-[#142B49] flex items-center justify-center">
                      <Icon className="w-4.5 h-4.5 text-[#2563EB]" aria-hidden="true" />
                    </div>
                    <span className="text-[11px] font-mono font-semibold px-2 py-0.5 rounded bg-[#F8FAFC] text-[#64748B] border border-[#E2E8F0]">
                      STEP {ws.step}
                    </span>
                  </div>
                  <h3 className="font-heading text-[15px] font-semibold text-[#172B4D] leading-snug">
                    {ws.title}
                  </h3>
                  <p className="text-xs text-[#64748B] leading-relaxed">{ws.desc}</p>
                </div>
                <div className="pt-3 border-t border-[#E2E8F0] flex items-center justify-between text-[11px] font-medium text-[#142B49]">
                  <span>{ws.badge}</span>
                  <span className="w-1.5 h-1.5 rounded-full bg-[#0D9488]" aria-hidden="true" />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* How AI Helps in Complaint Routing */}
      <section className="max-w-7xl w-full mx-auto px-4 sm:px-6 pt-8 pb-12">
        <div className="bg-white rounded-xl border border-[#E2E8F0] p-6 sm:p-8 shadow-[0_1px_2px_rgba(20,43,73,0.04)] space-y-6">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
            <div className="max-w-2xl space-y-1">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#0D9488]">
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{c.aiSectionTag}</span>
              </div>
              <h2 className="font-heading text-xl sm:text-2xl font-bold text-[#142B49]">
                {c.aiSectionTitle}
              </h2>
              <p className="text-sm text-[#64748B] leading-relaxed">{c.aiSectionDesc}</p>
            </div>
            <Link
              href="/citizen?tab=submit"
              className="h-9 inline-flex items-center justify-center gap-1.5 px-4 rounded-lg bg-[#142B49] hover:bg-[#1D3B63] text-white text-xs font-semibold shrink-0 transition-colors"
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
                  className="rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] p-4 flex items-start gap-3 ss-card-hover"
                >
                  <div className="w-9 h-9 rounded-lg bg-white border border-[#E2E8F0] text-[#2563EB] flex items-center justify-center shrink-0">
                    <Icon className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-heading text-xs font-semibold text-[#172B4D]">
                        {ag.name}
                      </span>
                      <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-white border border-[#E2E8F0] text-[#64748B]">
                        {ag.tag}
                      </span>
                    </div>
                    <p className="text-xs text-[#64748B] leading-relaxed">{ag.role}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Explore Government Departments */}
      <section className="max-w-7xl w-full mx-auto px-4 sm:px-6 pb-12 space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="space-y-1">
            <div className="text-xs font-semibold uppercase tracking-wider text-[#2563EB]">
              {c.deptTag}
            </div>
            <h2 className="font-heading text-xl sm:text-2xl font-bold text-[#142B49]">
              {c.deptTitle} ({departments.length})
            </h2>
            <p className="text-xs sm:text-sm text-[#64748B]">{c.deptSubtitle}</p>
          </div>
          <Link
            href="/departments"
            className="h-9 inline-flex items-center gap-1.5 px-3.5 rounded-lg bg-white border border-[#E2E8F0] text-xs font-semibold text-[#142B49] hover:border-[#CBD5E1] hover:bg-[#F8FAFC] transition-colors"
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
              className="group bg-white rounded-xl border border-[#E2E8F0] p-3.5 ss-card-hover flex flex-col justify-between gap-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-mono font-semibold px-2 py-0.5 rounded bg-[#F8FAFC] text-[#142B49] border border-[#E2E8F0]">
                  {d.department_id}
                </span>
                <ArrowRight
                  className="w-3.5 h-3.5 text-[#64748B] opacity-0 group-hover:opacity-100 group-hover:text-[#2563EB] transition-opacity"
                  aria-hidden="true"
                />
              </div>
              <div>
                <div className="text-xs font-semibold text-[#172B4D] group-hover:text-[#2563EB] transition-colors line-clamp-2">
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

      {/* Why Choose SamadhanSetu? */}
      <section id="about-us" className="max-w-7xl w-full mx-auto px-4 sm:px-6 pb-12">
        <div className="rounded-xl bg-[#142B49] text-white p-6 sm:p-9 shadow-sm space-y-7">
          <div className="max-w-3xl space-y-2">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-teal-300">
              <ShieldCheck className="w-4 h-4" aria-hidden="true" />
              <span>{c.aboutTag}</span>
            </div>
            <h2 className="font-heading text-xl sm:text-2xl font-bold text-white">
              {c.aboutTitle}
            </h2>
            <p className="text-sm text-slate-300 leading-relaxed">{c.aboutDesc}</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="rounded-xl bg-[#0F213A] border border-white/10 p-4 flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-[#142B49] border border-white/15 flex items-center justify-center shrink-0">
                <Globe className="w-4.5 h-4.5 text-teal-300" aria-hidden="true" />
              </div>
              <div>
                <h3 className="font-heading font-semibold text-sm text-white">{c.trust1Title}</h3>
                <p className="text-xs text-slate-300 mt-1 leading-relaxed">{c.trust1Desc}</p>
              </div>
            </div>

            <div className="rounded-xl bg-[#0F213A] border border-white/10 p-4 flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-[#142B49] border border-white/15 flex items-center justify-center shrink-0">
                <Lock className="w-4.5 h-4.5 text-teal-300" aria-hidden="true" />
              </div>
              <div>
                <h3 className="font-heading font-semibold text-sm text-white">{c.trust2Title}</h3>
                <p className="text-xs text-slate-300 mt-1 leading-relaxed">{c.trust2Desc}</p>
              </div>
            </div>

            <div className="rounded-xl bg-[#0F213A] border border-white/10 p-4 flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-[#142B49] border border-white/15 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-4.5 h-4.5 text-teal-300" aria-hidden="true" />
              </div>
              <div>
                <h3 className="font-heading font-semibold text-sm text-white">{c.trust3Title}</h3>
                <p className="text-xs text-slate-300 mt-1 leading-relaxed">{c.trust3Desc}</p>
              </div>
            </div>
          </div>

          <div className="pt-5 border-t border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="text-xs text-slate-300">{c.bottomPrompt}</div>
            <div className="flex flex-wrap gap-2.5">
              <Link
                href="/citizen?tab=submit"
                className="h-9 inline-flex items-center px-4 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold transition-colors"
              >
                {c.bottomCitizenCta}
              </Link>
              <Link
                href="/login"
                className="h-9 inline-flex items-center px-4 rounded-lg bg-white/10 hover:bg-white/20 text-white border border-white/15 text-xs font-semibold transition-colors"
              >
                {c.bottomStaffCta}
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Latest Complaint Updates */}
      {latestUpdates.length > 0 && (
        <section className="max-w-7xl w-full mx-auto px-4 sm:px-6 pb-12">
          <div className="bg-white rounded-xl border border-[#E2E8F0] p-6 sm:p-8 shadow-[0_1px_2px_rgba(20,43,73,0.04)] space-y-5">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#0D9488]">
                  <Activity className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Live SQLite Feed</span>
                </div>
                <h2 className="font-heading text-xl sm:text-2xl font-bold text-[#142B49]">
                  Latest Complaint Updates
                </h2>
                <p className="text-xs sm:text-sm text-[#64748B]">
                  Recent public status updates across Nanded talukas. Sensitive cases automatically mask personal and locality details.
                </p>
              </div>
              <Link
                href="/citizen?tab=track"
                className="h-9 inline-flex items-center gap-1.5 px-3.5 rounded-lg bg-[#F8FAFC] hover:bg-[#F1F5F9] border border-[#E2E8F0] text-xs font-semibold text-[#142B49] transition-colors"
              >
                <Search className="w-3.5 h-3.5 text-[#2563EB]" aria-hidden="true" />
                <span>Track by ID</span>
              </Link>
            </div>

            <div className="overflow-x-auto border border-[#E2E8F0] rounded-xl">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F8FAFC] text-[#64748B] border-b border-[#E2E8F0]">
                  <tr>
                    <th className="py-3 px-4 font-semibold">Grievance ID</th>
                    <th className="py-3 px-4 font-semibold">Category &amp; Department</th>
                    <th className="py-3 px-4 font-semibold">Taluka</th>
                    <th className="py-3 px-4 font-semibold">Priority</th>
                    <th className="py-3 px-4 font-semibold">Status</th>
                    <th className="py-3 px-4 font-semibold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {latestUpdates.map((item) => (
                    <tr
                      key={item.grievance_id}
                      className="hover:bg-[#F8FAFC] transition-colors"
                    >
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="font-mono font-semibold text-[#142B49]">
                          {item.grievance_id}
                        </div>
                        <div className="text-[11px] text-[#64748B]">{item.submission_date}</div>
                      </td>
                      <td className="py-3 px-4 min-w-[200px]">
                        <div className="font-semibold text-[#172B4D] flex items-center gap-1.5">
                          <span>{item.subcategory}</span>
                          {item.sensitive && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#F0FDFA] text-[#0D9488] border border-teal-200 text-[10px] font-semibold">
                              <Lock className="w-2.5 h-2.5" aria-hidden="true" />
                              Protected
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-[#64748B] mt-0.5">
                          {item.department_name} ({item.department_id})
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-[#334155] font-medium">
                        {item.taluka}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <PriorityBadge priority={item.priority} />
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <StatusBadge status={item.status} />
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-right">
                        <Link
                          href={`/citizen?tab=track&id=${encodeURIComponent(item.grievance_id)}`}
                          className="h-7 inline-flex items-center gap-1 px-2.5 rounded-md bg-blue-50 hover:bg-[#2563EB] text-[#2563EB] hover:text-white font-semibold transition-colors"
                        >
                          <span>Inspect</span>
                          <ArrowRight className="w-3 h-3" aria-hidden="true" />
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}

      {/* FAQ Section */}
      <section className="max-w-7xl w-full mx-auto px-4 sm:px-6 pb-12">
        <div className="bg-white rounded-xl border border-[#E2E8F0] p-6 sm:p-8 shadow-[0_1px_2px_rgba(20,43,73,0.04)] space-y-5">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-[#2563EB] mb-1">
              Citizen Guidance
            </div>
            <h2 className="font-heading text-xl sm:text-2xl font-bold text-[#142B49]">
              {c.faqTitle}
            </h2>
            <p className="text-xs sm:text-sm text-[#64748B] mt-0.5">{c.faqSubtitle}</p>
          </div>
          <div className="divide-y divide-[#E2E8F0] border border-[#E2E8F0] rounded-xl overflow-hidden">
            {faqs.map((faq, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={faq.q} className="bg-white">
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    aria-expanded={isOpen}
                    className="w-full px-4 py-3.5 text-left flex items-center justify-between gap-3 hover:bg-[#F8FAFC] transition-colors cursor-pointer"
                  >
                    <span className="text-xs sm:text-sm font-semibold text-[#172B4D]">
                      {faq.q}
                    </span>
                    {isOpen ? (
                      <ChevronUp className="w-4 h-4 text-[#2563EB] shrink-0" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-[#64748B] shrink-0" aria-hidden="true" />
                    )}
                  </button>
                  {isOpen && (
                    <div className="px-4 pb-4 pt-3 text-xs sm:text-sm text-[#64748B] leading-relaxed bg-[#F8FAFC] border-t border-[#E2E8F0] animate-fade-slide-up">
                      {faq.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Contact Information */}
      <section className="max-w-7xl w-full mx-auto px-4 sm:px-6 pb-14">
        <div className="bg-white rounded-xl border border-[#E2E8F0] p-6 sm:p-8 shadow-[0_1px_2px_rgba(20,43,73,0.04)] space-y-5">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="space-y-1">
              <div className="text-xs font-semibold uppercase tracking-wider text-[#0D9488]">
                Helpdesk &amp; Support
              </div>
              <h2 className="font-heading text-xl sm:text-2xl font-bold text-[#142B49]">
                Contact Information
              </h2>
              <p className="text-xs sm:text-sm text-[#64748B]">
                Synthetic hackathon demo helpdesk channels for Nanded District citizen support and officer escalation.
              </p>
            </div>
            <Link
              href="/citizen?tab=help"
              className="h-9 inline-flex items-center gap-1.5 px-4 rounded-lg bg-[#142B49] hover:bg-[#1D3B63] text-white text-xs font-semibold transition-colors"
            >
              <span>Open Citizen Help Center</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] p-4 flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-white border border-[#E2E8F0] text-[#2563EB] flex items-center justify-center shrink-0">
                <MapPin className="w-4.5 h-4.5" aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <div className="text-sm font-semibold text-[#172B4D]">District Grievance Cell (Demo)</div>
                <p className="text-xs text-[#64748B] leading-relaxed">
                  Nanded Civic Facilitation Hub, Vazirabad Road, Nanded – 431601 (Synthetic Demo Office)
                </p>
              </div>
            </div>

            <div className="rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] p-4 flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-white border border-[#E2E8F0] text-[#0D9488] flex items-center justify-center shrink-0">
                <Phone className="w-4.5 h-4.5" aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <div className="text-sm font-semibold text-[#172B4D]">Citizen Helpline (Demo)</div>
                <p className="text-xs font-mono font-semibold text-[#142B49]">
                  1800-000-0000 (Synthetic)
                </p>
                <p className="text-[11px] text-[#64748B]">Mon – Sat • 09:30 AM to 06:00 PM IST</p>
              </div>
            </div>

            <div className="rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] p-4 flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-white border border-[#E2E8F0] text-[#142B49] flex items-center justify-center shrink-0">
                <Mail className="w-4.5 h-4.5" aria-hidden="true" />
              </div>
              <div className="space-y-1 min-w-0">
                <div className="text-sm font-semibold text-[#172B4D]">Digital Redressal Desk</div>
                <p className="text-xs font-mono text-[#2563EB] truncate">
                  demo-helpdesk@example.invalid
                </p>
                <p className="text-[11px] text-[#64748B]">
                  For demo inquiries, use Track Case or Dispute Decision online.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      <PublicFooter />
    </div>
  );
}
