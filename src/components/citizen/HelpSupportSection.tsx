"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Building2,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  HelpCircle,
  Search,
  ShieldCheck,
} from "lucide-react";
import { StatusBadge } from "@/components/Badges";
import type { UI_COPY } from "@/lib/i18n";
import type { CategoryRecord } from "@/lib/types";

type CopyType = (typeof UI_COPY)["en"];

interface HelpSupportSectionProps {
  t: CopyType;
  categories: CategoryRecord[];
  onSwitchToTrack: () => void;
}

export function HelpSupportSection({
  t,
  categories,
  onSwitchToTrack,
}: HelpSupportSectionProps) {
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const slaSummary = useMemo(() => {
    if (categories.length === 0) return null;
    const days = categories.map((c) => c.sla_days).filter((d) => Number.isFinite(d) && d > 0);
    if (days.length === 0) return null;
    const min = Math.min(...days);
    const max = Math.max(...days);
    const sensitiveCount = categories.filter((c) => c.sensitive).length;
    return {
      min,
      max,
      sensitiveCount,
      sampleCategories: categories.slice(0, 6),
    };
  }, [categories]);

  const statusGuide = [
    {
      status: "Submitted",
      desc: "Your complaint has been confirmed and logged with a Grievance ID.",
    },
    {
      status: "Needs Info",
      desc: "An officer or intake check requested missing location or issue details; reply in Track Complaint.",
    },
    {
      status: "Under Operator Review",
      desc: "Department intake staff are verifying completeness and routing details.",
    },
    {
      status: "In Progress",
      desc: "Accepted by the responsible department and active resolution work is underway.",
    },
    {
      status: "Grievance Officer Review",
      desc: "Sensitive, disputed, or escalated case requiring mandatory Category Grievance Officer oversight.",
    },
    {
      status: "Resolved",
      desc: "Department recorded resolution details. You can still dispute or request reopening if unsatisfied.",
    },
  ];

  const faqs = [
    {
      q: "How do I find my complaint using the Grievance ID?",
      a: "After confirming your complaint, SamadhanSetu generates an ID like GRV-00801. Open the Track Complaint tab, enter the ID in the search box, and click Track Case. Cases submitted in your current session also appear automatically under My Submitted Cases.",
    },
    {
      q: "How long does resolution take under district policy?",
      a: slaSummary
        ? `Depending on the Category Master rule, official demo SLAs range from ${slaSummary.min} to ${slaSummary.max} day(s). You can see the exact SLA target on your complaint dashboard.`
        : "Each category has an official SLA target in days defined in the Category Master.",
    },
    {
      q: "What should I do if my complaint is delayed or needs more information?",
      a: "Check your complaint timeline and Officer Information Requests in Track Complaint. If a request is marked OPEN, submit your response directly on the page. For Resolved or Closed cases where the problem persists, use Dispute Decision or Request Reopen.",
    },
    {
      q: "How do I contact the responsible department?",
      a: "Every tracked complaint displays a Dedicated Department Information Card with a direct link to the department's directory page (/departments). Note that email/webhook channels in this hackathon demo are synthetic.",
    },
    {
      q: "Are sensitive complaints kept confidential?",
      a: "Yes. Categories flagged for identity protection (such as women safety, child protection, exposed electrical hazards, or confidential medical access) automatically mask personal details and never auto-close without human officer review.",
    },
  ];

  return (
    <div className="space-y-6 animate-fade-slide-up">
      <section className="bg-white rounded-xl border border-[#E2E8F0] p-6 shadow-[0_1px_2px_rgba(20,43,73,0.04)] space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg sm:text-xl font-bold text-[#172B4D] flex items-center gap-2">
              <HelpCircle className="w-5 h-5 text-[#2563EB]" aria-hidden="true" />
              <span>{t.helpSectionTitle}</span>
            </h2>
            <p className="text-xs sm:text-sm text-[#64748B] mt-1">{t.helpSectionSubtitle}</p>
          </div>
          <button
            type="button"
            onClick={onSwitchToTrack}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#142B49] hover:bg-[#1D3B63] text-white text-xs font-semibold transition-colors cursor-pointer shrink-0"
          >
            <Search className="w-4 h-4" aria-hidden="true" />
            <span>Open Track Complaint</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="p-4 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-2">
            <div className="w-8 h-8 rounded-lg bg-white border border-[#E2E8F0] flex items-center justify-center text-[#2563EB]">
              <Search className="w-4 h-4" aria-hidden="true" />
            </div>
            <h3 className="font-bold text-sm text-[#172B4D]">1. Track by Grievance ID</h3>
            <p className="text-xs text-[#64748B] leading-relaxed">
              Enter your <span className="font-mono font-semibold text-[#142B49]">GRV-XXXXX</span> reference ID to inspect live milestones, AI routing rationale, and department actions.
            </p>
          </div>

          <div className="p-4 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-2">
            <div className="w-8 h-8 rounded-lg bg-white border border-[#E2E8F0] flex items-center justify-center text-[#0D9488]">
              <Clock className="w-4 h-4" aria-hidden="true" />
            </div>
            <h3 className="font-bold text-sm text-[#172B4D]">2. Official Demo SLA Policy</h3>
            <p className="text-xs text-[#64748B] leading-relaxed">
              {slaSummary
                ? `Configured across ${categories.length} categories with ${slaSummary.min}–${slaSummary.max} day SLA targets (${slaSummary.sensitiveCount} sensitive categories require human review).`
                : "Configured SLA timelines vary by category and urgency in the district Category Master."}
            </p>
          </div>

          <div className="p-4 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-2">
            <div className="w-8 h-8 rounded-lg bg-white border border-[#E2E8F0] flex items-center justify-center text-amber-600">
              <AlertTriangle className="w-4 h-4" aria-hidden="true" />
            </div>
            <h3 className="font-bold text-sm text-[#172B4D]">3. Delayed or Unresolved Cases</h3>
            <p className="text-xs text-[#64748B] leading-relaxed">
              Reply promptly to any open officer information requests, or use Dispute / Request Reopen on resolved complaints to escalate to a Category Grievance Officer.
            </p>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-7 bg-white rounded-xl border border-[#E2E8F0] p-6 shadow-[0_1px_2px_rgba(20,43,73,0.04)] space-y-4">
          <h3 className="text-base font-bold text-[#172B4D]">Meaning of Complaint Statuses</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {statusGuide.map((item) => (
              <div
                key={item.status}
                className="rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] p-3.5 space-y-1.5"
              >
                <StatusBadge status={item.status} />
                <p className="text-xs text-[#64748B] leading-relaxed">{item.desc}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="lg:col-span-5 bg-white rounded-xl border border-[#E2E8F0] p-6 shadow-[0_1px_2px_rgba(20,43,73,0.04)] space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-base font-bold text-[#172B4D] flex items-center gap-2">
              <Building2 className="w-4 h-4 text-[#2563EB]" aria-hidden="true" />
              <span>Departments &amp; Sample SLAs</span>
            </h3>
            <Link
              href="/departments"
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#2563EB] hover:underline"
            >
              <span>All 20</span>
              <ExternalLink className="w-3 h-3" aria-hidden="true" />
            </Link>
          </div>

          {slaSummary && (
            <div className="divide-y divide-slate-100 border border-[#E2E8F0] rounded-xl overflow-hidden text-xs">
              {slaSummary.sampleCategories.map((cat) => (
                <div
                  key={cat.category_id}
                  className="px-3.5 py-2.5 bg-[#F8FAFC] flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-[#172B4D] truncate">{cat.subcategory}</div>
                    <div className="text-[11px] text-[#64748B] truncate">
                      {cat.responsible_department}
                    </div>
                  </div>
                  <span className="font-bold text-[#142B49] bg-white px-2 py-0.5 rounded border border-[#E2E8F0] shrink-0 tabular-nums">
                    {cat.sla_days}d SLA
                  </span>
                </div>
              ))}
            </div>
          )}

          <div className="rounded-xl bg-blue-50/70 border border-blue-200 p-3.5 text-xs text-[#142B49] flex items-start gap-2">
            <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-[#2563EB]" aria-hidden="true" />
            <span>
              Explore all 20 Nanded district departments, service scopes, and synthetic demo contact channels in the{" "}
              <Link href="/departments" className="font-bold text-[#2563EB] underline">
                Department Directory
              </Link>
              .
            </span>
          </div>
        </section>
      </div>

      <section className="bg-white rounded-xl border border-[#E2E8F0] p-6 shadow-[0_1px_2px_rgba(20,43,73,0.04)] space-y-4">
        <h3 className="text-base font-bold text-[#172B4D]">Frequently Asked Questions</h3>
        <div className="divide-y divide-slate-200 border border-[#E2E8F0] rounded-xl overflow-hidden">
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
                  <span className="text-xs sm:text-sm font-bold text-[#172B4D]">{faq.q}</span>
                  {isOpen ? (
                    <ChevronUp className="w-4 h-4 text-[#2563EB] shrink-0" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-[#64748B] shrink-0" aria-hidden="true" />
                  )}
                </button>
                {isOpen && (
                  <div className="px-4 pb-4 text-xs sm:text-sm text-[#64748B] leading-relaxed bg-[#F8FAFC] border-t border-slate-100 pt-3 animate-fade-slide-up">
                    {faq.a}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
