"use client";

import React from "react";
import {
  Activity,
  Building2,
  CheckCircle2,
  GitMerge,
  Languages,
  Layers,
  Loader2,
  Route,
  Sparkles,
} from "lucide-react";
import { PolicyFlagBadge, PriorityBadge } from "@/components/Badges";
import type { UI_COPY } from "@/lib/i18n";
import type { TriagePreviewResult } from "@/lib/types";

type CopyType = (typeof UI_COPY)["en"];

interface SmartAiAssistanceCardProps {
  t: CopyType;
  livePreview: TriagePreviewResult | null;
  analyzingLive: boolean;
}

export function SmartAiAssistanceCard({
  t,
  livePreview,
  analyzingLive,
}: SmartAiAssistanceCardProps) {
  const capabilities = [
    {
      icon: Languages,
      title: "AI Complaint Understanding",
      desc: "Reads English, Hindi, and Marathi complaints while preserving your original words.",
    },
    {
      icon: Layers,
      title: "Automatic Categorization",
      desc: "Maps issues against 30 official Category Master rules with SLA & sensitivity checks.",
    },
    {
      icon: GitMerge,
      title: "Duplicate & Cluster Detection",
      desc: "Detects related complaints in the same taluka & locality within a 14-day window.",
    },
    {
      icon: Building2,
      title: "Department Identification",
      desc: "Matches the responsible Nanded district department across 20 civic units.",
    },
    {
      icon: Activity,
      title: "Priority Assessment",
      desc: "Evaluates severity, urgency, and affected population against SLA targets.",
    },
    {
      icon: Route,
      title: "Transparent Routing",
      desc: "Shows you every decision before submission; sensitive cases route to human officers.",
    },
  ];

  return (
    <section
      aria-label={t.aiCardTitle}
      className="bg-white rounded-2xl border border-[#cde4d8] shadow-sm overflow-hidden"
    >
      {/* Card Header */}
      <div className="bg-gradient-to-r from-[#143d2b] to-[#1d543c] px-5 py-4 text-white flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
            <Sparkles className="w-4 h-4 text-emerald-200" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-bold leading-tight truncate">{t.aiCardTitle}</h2>
            <p className="text-[11px] text-emerald-100/85 truncate">{t.aiCardSubtitle}</p>
          </div>
        </div>
        {analyzingLive && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/15 text-[11px] font-medium text-emerald-100 shrink-0">
            <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
            Live
          </span>
        )}
      </div>

      <div className="p-5 space-y-4">
        {/* Live Triage Telemetry when real API preview is available */}
        {livePreview ? (
          <div className="rounded-xl bg-[#f4f9f6] border border-[#cde4d8] p-3.5 space-y-3 animate-fade-slide-up">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-[#143d2b]">
                <span className="w-2 h-2 rounded-full bg-emerald-600 animate-pulse" aria-hidden="true" />
                {t.liveAiBadge}
              </span>
              <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-white border border-[#cde4d8] text-[#143d2b]">
                {Math.round(livePreview.confidence * 100)}% confidence
              </span>
            </div>

            <div className="space-y-2 text-xs">
              <div className="bg-white rounded-lg p-2.5 border border-[#e0efe7]">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-[#527061]">
                  Category &amp; Department
                </div>
                <div className="font-bold text-[#102a1e] mt-0.5">
                  {livePreview.category.category_id}: {livePreview.category.subcategory}
                </div>
                <div className="text-[#2f4f3f] mt-0.5">
                  → {livePreview.department.department_name}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 bg-white rounded-lg p-2.5 border border-[#e0efe7]">
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-[#527061]">
                    Priority &amp; SLA
                  </div>
                  <div className="mt-1 flex items-center gap-2">
                    <PriorityBadge priority={livePreview.priority} />
                    <span className="text-[11px] font-medium text-[#2f4f3f]">
                      {livePreview.category.sla_days} day(s)
                    </span>
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-[#527061]">
                    Completeness
                  </div>
                  <div
                    className={`mt-1 text-[11px] font-bold ${
                      livePreview.completenessStatus === "COMPLETE"
                        ? "text-emerald-800"
                        : "text-amber-800"
                    }`}
                  >
                    {livePreview.completenessStatus === "COMPLETE" ? "Complete" : "Needs Info"}
                  </div>
                </div>
              </div>

              {(livePreview.incidentMatchStatus !== "NONE" || livePreview.similarCases.length > 0) && (
                <div className="bg-white rounded-lg p-2.5 border border-[#e0efe7] space-y-1">
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-[#527061]">
                    Duplicate / Incident Check
                  </div>
                  {livePreview.incidentMatchStatus === "CONFIRMED_GROUP" ? (
                    <div className="text-[11px] font-semibold text-emerald-900 flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                      <span>
                        Matches{" "}
                        {livePreview.matchedIncident
                          ? `cluster ${livePreview.matchedIncident.incident_id}`
                          : `report ${livePreview.possibleMatchGrievanceId}`}
                      </span>
                    </div>
                  ) : livePreview.incidentMatchStatus === "POSSIBLE_MATCH" ? (
                    <div className="text-[11px] font-medium text-amber-900">
                      Possible match with {livePreview.possibleMatchGrievanceId} (for officer review)
                    </div>
                  ) : (
                    <div className="text-[11px] text-[#2f4f3f]">
                      {livePreview.similarCases.length} related past case(s) found in district memory
                    </div>
                  )}
                </div>
              )}

              {livePreview.policyFlags.length > 0 && (
                <div className="flex flex-wrap gap-1 pt-0.5">
                  {livePreview.policyFlags.map((flag) => (
                    <PolicyFlagBadge key={flag} flag={flag} />
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="rounded-xl bg-[#f4f9f6] border border-dashed border-[#a3d1ba] px-3.5 py-3 text-xs text-[#2f4f3f] leading-relaxed">
            {t.liveAiIdleHint}
          </div>
        )}

        {/* Capability Checklist */}
        <ul className="space-y-2.5">
          {capabilities.map((item) => {
            const Icon = item.icon;
            return (
              <li key={item.title} className="flex items-start gap-2.5">
                <div className="w-7 h-7 rounded-lg bg-[#e8f5ee] border border-[#cde4d8] flex items-center justify-center shrink-0 mt-0.5">
                  <Icon className="w-3.5 h-3.5 text-[#143d2b]" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[#102a1e]">{item.title}</div>
                  <p className="text-[11px] text-[#527061] leading-snug mt-0.5">{item.desc}</p>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

