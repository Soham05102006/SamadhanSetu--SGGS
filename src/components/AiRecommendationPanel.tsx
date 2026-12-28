"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Clock,
  Database,
  Edit3,
  FileCheck2,
  Info,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
} from "lucide-react";
import type { AiRecommendationRecord } from "@/lib/ai-decision-service";
import type { PriorityLevel } from "@/lib/types";

interface AiRecommendationPanelProps {
  grievanceId: string;
  readOnly?: boolean;
  onApplyRecommendation?: (rec: AiRecommendationRecord) => void;
}

export function AiRecommendationPanel({
  grievanceId,
  readOnly = false,
  onApplyRecommendation,
}: AiRecommendationPanelProps) {
  const [rec, setRec] = useState<AiRecommendationRecord | null>(null);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [showReasonBox, setShowReasonBox] = useState<"MODIFY" | "REJECT" | null>(null);
  const [reason, setReason] = useState("");
  const [feedbackMsg, setFeedbackMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const loadRecommendation = useCallback(
    async (refresh = false) => {
      setLoading(true);
      setFeedbackMsg(null);
      try {
        const res = await fetch(
          `/api/grievances/${encodeURIComponent(grievanceId)}/ai-recommendation${refresh ? "?refresh=true" : ""}`
        );
        if (res.ok) {
          const data = await res.json();
          setRec(data.recommendation ?? null);
        }
      } catch {
        setFeedbackMsg({ type: "err", text: "Unable to reach AI decision support endpoint." });
      } finally {
        setLoading(false);
      }
    },
    [grievanceId]
  );

  useEffect(() => {
    setShowReasonBox(null);
    setReason("");
    void loadRecommendation(false);
  }, [grievanceId, loadRecommendation]);

  async function submitDecision(decision: "ACCEPT" | "MODIFY" | "REJECT") {
    if (!rec) return;
    if ((decision === "MODIFY" || decision === "REJECT") && !reason.trim()) {
      setShowReasonBox(decision);
      setFeedbackMsg({ type: "err", text: "Please provide a reason for modifying or rejecting." });
      return;
    }
    setSubmitting(true);
    setFeedbackMsg(null);
    try {
      const res = await fetch(`/api/grievances/${encodeURIComponent(grievanceId)}/ai-recommendation`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          recommendationId: rec.recommendation_id,
          decision,
          reason: reason.trim() || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedbackMsg({ type: "err", text: json.error || "Unable to record AI decision feedback." });
      } else {
        setRec(json.recommendation);
        setShowReasonBox(null);
        setReason("");
        setFeedbackMsg({
          type: "ok",
          text: `Decision (${decision}) saved to database and recorded in audit timeline.`,
        });
        if (decision === "ACCEPT" && onApplyRecommendation) {
          onApplyRecommendation(json.recommendation);
        }
      }
    } catch {
      setFeedbackMsg({ type: "err", text: "Network error submitting AI feedback." });
    } finally {
      setSubmitting(false);
    }
  }

  const priorityColors: Record<PriorityLevel, string> = {
    CRITICAL: "bg-rose-50 text-rose-800 border-rose-200",
    HIGH: "bg-amber-50 text-amber-800 border-amber-200",
    MEDIUM: "bg-blue-50 text-blue-800 border-blue-200",
    LOW: "bg-slate-100 text-slate-700 border-slate-200",
  };

  if (loading && !rec) {
    return (
      <div className="p-6 space-y-3">
        <div className="h-5 w-56 bg-slate-200 rounded animate-pulse" />
        <div className="h-24 bg-slate-100 rounded-lg animate-pulse" />
        <div className="h-24 bg-slate-100 rounded-lg animate-pulse" />
        <div className="text-xs text-[#64748B] flex items-center gap-2">
          <Sparkles className="w-3.5 h-3.5 animate-pulse text-[#E06D2B]" />
          Analyzing complaint record, PostgreSQL historical cases, and AI model synthesis...
        </div>
      </div>
    );
  }

  if (!rec) {
    return (
      <div className="p-6 text-center text-xs text-[#64748B]">
        No AI recommendation available for this complaint yet.
      </div>
    );
  }

  const sa = rec.structured_analysis;

  return (
    <div className="space-y-4">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#142B4A] text-white flex items-center justify-center shrink-0">
            <Bot className="w-4 h-4" />
          </div>
          <div>
            <div className="text-sm font-bold text-[#142B4A] flex flex-wrap items-center gap-2">
              AI Grievance Decision Support
              <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-blue-50 text-blue-800 border border-blue-200">
                Reliability: {Math.round(rec.confidence_score * 100)}%
              </span>
              {rec.status !== "PENDING" && (
                <span
                  className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                    rec.status === "ACCEPTED"
                      ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                      : rec.status === "MODIFIED"
                        ? "bg-amber-50 text-amber-800 border-amber-200"
                        : "bg-rose-50 text-rose-800 border-rose-200"
                  }`}
                >
                  Officer Decision: {rec.status}
                </span>
              )}
            </div>
            <div className="text-[11px] text-[#64748B]">
              Advisory analysis only • Human Grievance Officer retains complete final decision authority
            </div>
          </div>
        </div>
        <button
          type="button"
          disabled={loading}
          onClick={() => void loadRecommendation(true)}
          className="h-8 px-3 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-[#142B4A] hover:bg-slate-50 inline-flex items-center gap-1.5 disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          Re-Analyze
        </button>
      </div>

      {/* 1. AI Complaint Analysis & Problem Assessment */}
      <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 space-y-2.5 text-xs">
        <div className="font-bold text-[#142B4A] uppercase tracking-wide text-[11px]">
          1. AI Complaint Analysis &amp; Problem Assessment (AI-Inferred)
        </div>
        <p className="text-[#172B4D] leading-relaxed">{rec.problem_summary}</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1 text-[11px]">
          <div className="bg-white rounded border border-slate-200 p-2.5">
            <span className="text-[#64748B] font-semibold">Main Problem:</span>{" "}
            <span className="text-[#172B4D]">{sa.main_problem}</span>
          </div>
          <div className="bg-white rounded border border-slate-200 p-2.5">
            <span className="text-[#64748B] font-semibold">Affected People / Infra:</span>{" "}
            <span className="text-[#172B4D]">{sa.affected_population_or_infra}</span>
          </div>
          <div className="bg-white rounded border border-slate-200 p-2.5">
            <span className="text-[#64748B] font-semibold">Urgency Assessment:</span>{" "}
            <span className="text-[#172B4D]">{sa.urgency_assessment}</span>
          </div>
          <div className="bg-white rounded border border-slate-200 p-2.5">
            <span className="text-[#64748B] font-semibold">Possible Consequences:</span>{" "}
            <span className="text-[#172B4D]">{sa.possible_consequences}</span>
          </div>
        </div>
        {sa.key_facts.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {sa.key_facts.map((fact, idx) => (
              <span
                key={idx}
                className="px-2 py-0.5 rounded bg-white border border-slate-200 text-[11px] text-[#334155]"
              >
                {fact}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* 2. Core Recommendations Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
        <div className="rounded-lg border border-slate-200 bg-white p-3">
          <div className="text-[11px] text-[#64748B] font-semibold">Recommended Dept</div>
          <div className="font-bold text-[#142B4A] mt-1">
            {rec.recommended_department_name || rec.recommended_department_id || "—"}
          </div>
          <div className="text-[11px] text-[#475569] mt-0.5">
            {rec.recommended_officer_name ? `Officer: ${rec.recommended_officer_name}` : "Assign via dept roster"}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-3">
          <div className="text-[11px] text-[#64748B] font-semibold">Suggested Priority &amp; SLA</div>
          <div className="mt-1.5 flex items-center gap-1.5 flex-wrap">
            <span
              className={`px-2 py-0.5 rounded text-[10px] font-bold border ${priorityColors[rec.recommended_priority]}`}
            >
              {rec.recommended_priority}
            </span>
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#142B4A]">
              <Clock className="w-3 h-3" /> {sa.suggested_sla_days}d SLA
            </span>
          </div>
          {rec.estimated_resolution_days !== null && (
            <div className="text-[11px] text-[#64748B] mt-1">
              Hist. avg: ~{rec.estimated_resolution_days}d
            </div>
          )}
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-3 sm:col-span-2">
          <div className="text-[11px] text-[#64748B] font-semibold">Risk &amp; Escalation Assessment</div>
          <div className="text-[11px] text-[#172B4D] mt-1 leading-relaxed">
            {sa.risk_and_escalation_assessment}
          </div>
          {rec.escalation_recommended && (
            <div className="text-[11px] text-rose-700 font-bold flex items-center gap-1 mt-1">
              <ShieldAlert className="w-3.5 h-3.5" /> Escalation advised for human review
            </div>
          )}
        </div>
      </div>

      {/* 2b. Department Capacity & Resolution Advisor */}
      {sa.capacity_analysis && (
        <div className="rounded-lg border border-slate-200 bg-white p-3.5 space-y-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold text-[#142B4A]">
              Department Capacity &amp; Resolution Advisor ({sa.capacity_analysis.department_name})
            </span>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                sa.capacity_analysis.capacity_status === "OVERLOADED"
                  ? "bg-rose-50 text-rose-800 border-rose-200"
                  : sa.capacity_analysis.capacity_status === "NEAR_CAPACITY"
                    ? "bg-amber-50 text-amber-800 border-amber-200"
                    : sa.capacity_analysis.capacity_status === "WITHIN_CAPACITY"
                      ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                      : "bg-slate-100 text-slate-700 border-slate-200"
              }`}
            >
              {sa.capacity_analysis.utilization_pct !== null
                ? `${sa.capacity_analysis.utilization_pct}% Utilization • ${sa.capacity_analysis.capacity_status.replaceAll("_", " ")}`
                : "INSUFFICIENT DATA"}
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
            <div className="rounded-md bg-slate-50 border border-slate-200 p-2">
              <div className="text-[#64748B]">Open Complaints</div>
              <div className="font-bold text-[#142B4A] text-sm tabular-nums">
                {sa.capacity_analysis.open_complaints}
                <span className="text-[10px] font-normal text-[#64748B] ml-1">
                  (+{sa.capacity_analysis.received_today} today)
                </span>
              </div>
            </div>
            <div className="rounded-md bg-slate-50 border border-slate-200 p-2">
              <div className="text-[#64748B]">Available Staff</div>
              <div className="font-bold text-[#142B4A] text-sm tabular-nums">
                {sa.capacity_analysis.available_staff} / {sa.capacity_analysis.total_staff}
              </div>
            </div>
            <div className="rounded-md bg-slate-50 border border-slate-200 p-2">
              <div className="text-[#64748B]">Est. Resolution</div>
              <div className="font-bold text-[#142B4A] text-sm tabular-nums">
                {sa.capacity_analysis.estimated_resolution_min_days}–
                {sa.capacity_analysis.estimated_resolution_max_days} days
              </div>
            </div>
            <div className="rounded-md bg-slate-50 border border-slate-200 p-2">
              <div className="text-[#64748B]">Staffing Advice</div>
              <div
                className={`font-bold text-sm tabular-nums ${
                  sa.capacity_analysis.staff_shortfall > 0 ? "text-rose-700" : "text-emerald-700"
                }`}
              >
                {sa.capacity_analysis.staff_shortfall > 0
                  ? `+${sa.capacity_analysis.staff_shortfall} staff needed`
                  : "Within capacity"}
              </div>
            </div>
          </div>
          <p className="text-[11px] text-[#334155] leading-relaxed">
            {sa.capacity_analysis.recommendation_summary}
          </p>
        </div>
      )}

      {/* 3. Recommended Action & Resolution */}
      <div className="rounded-lg border border-slate-200 bg-white p-3.5 space-y-2 text-xs">
        <div>
          <span className="font-bold text-[#142B4A]">Recommended Action: </span>
          <span className="text-[#172B4D]">{rec.suggested_action}</span>
        </div>
        {rec.historical_resolution_approach && (
          <div>
            <span className="font-bold text-[#142B4A]">Suggested Resolution Approach: </span>
            <span className="text-[#334155]">{rec.historical_resolution_approach}</span>
          </div>
        )}
        {rec.required_evidence.length > 0 && (
          <div className="pt-1">
            <div className="font-bold text-[#142B4A] text-[11px] flex items-center gap-1 mb-1">
              <FileCheck2 className="w-3.5 h-3.5 text-[#2563EB]" />
              Recommended Verification Evidence
            </div>
            <ul className="list-disc pl-5 text-[11px] text-[#334155] space-y-0.5">
              {rec.required_evidence.map((ev, i) => (
                <li key={i}>{ev}</li>
              ))}
            </ul>
          </div>
        )}
        {rec.duplicate_or_related_ids.length > 0 && (
          <div className="flex items-center gap-1.5 flex-wrap text-[11px] pt-1">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
            <span className="font-semibold text-amber-800">Related open grievances:</span>
            {rec.duplicate_or_related_ids.map((id) => (
              <span key={id} className="px-2 py-0.5 rounded bg-amber-50 border border-amber-200 font-mono text-amber-900">
                {id}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* 4. Similar Historical Complaints */}
      <div className="rounded-lg border border-slate-200 bg-white p-3.5 space-y-2 text-xs">
        <div className="font-bold text-[#142B4A] flex items-center gap-1.5">
          <Database className="w-3.5 h-3.5 text-[#2563EB]" />
          Similar Historical Complaints (PostgreSQL)
        </div>
        {rec.similar_cases.length === 0 ? (
          <div className="text-[11px] text-[#64748B] bg-slate-50 border border-slate-200 rounded p-2.5">
            No matching historical resolved records were found in PostgreSQL for this grievance.
          </div>
        ) : (
          <div className="space-y-1.5">
            {rec.similar_cases.map((sc) => (
              <div
                key={sc.grievance_id}
                className="p-2.5 rounded border border-slate-200 bg-slate-50/70 text-[11px] space-y-1"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 font-semibold text-[#142B4A]">
                  <span>
                    {sc.grievance_id} • {sc.subcategory} ({sc.department_name || sc.department_id})
                  </span>
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                        sc.was_successful
                          ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                          : "bg-amber-50 text-amber-800 border border-amber-200"
                      }`}
                    >
                      {sc.was_successful ? "Successful" : "Reopened"}
                    </span>
                    <span className="text-[#475569]">
                      {sc.resolution_days ? `${sc.resolution_days}d` : "—"} • {Math.round(sc.similarity_score * 100)}% match
                    </span>
                  </div>
                </div>
                <div className="text-[#475569]">{sc.resolution_excerpt}</div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 5. Officer Decision Controls */}
      {!readOnly && (
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 space-y-2.5">
          <div className="text-xs font-bold text-[#142B4A]">Officer Review of AI Suggestion</div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={submitting}
              onClick={() => void submitDecision("ACCEPT")}
              className="h-8 px-3 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <ThumbsUp className="w-3.5 h-3.5" />
              Accept AI Suggestion
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => setShowReasonBox(showReasonBox === "MODIFY" ? null : "MODIFY")}
              className="h-8 px-3 rounded-lg bg-amber-50 border border-amber-300 hover:bg-amber-100 text-amber-900 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <Edit3 className="w-3.5 h-3.5" />
              Modify Suggestion
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => setShowReasonBox(showReasonBox === "REJECT" ? null : "REJECT")}
              className="h-8 px-3 rounded-lg bg-rose-50 border border-rose-300 hover:bg-rose-100 text-rose-900 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <ThumbsDown className="w-3.5 h-3.5" />
              Reject Suggestion
            </button>
          </div>

          {showReasonBox && (
            <div className="flex flex-col sm:flex-row gap-2 pt-1">
              <input
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder={`Enter reason to ${showReasonBox.toLowerCase()} AI suggestion...`}
                className="h-8 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-[#172B4D]"
              />
              <button
                type="button"
                disabled={submitting}
                onClick={() => void submitDecision(showReasonBox)}
                className="h-8 px-3 rounded-lg bg-[#142B4A] text-white text-xs font-semibold hover:bg-[#1D3B63] disabled:opacity-50"
              >
                Save Feedback
              </button>
            </div>
          )}

          {feedbackMsg && (
            <div
              className={`text-[11px] font-semibold flex items-center gap-1.5 ${
                feedbackMsg.type === "ok" ? "text-emerald-700" : "text-rose-700"
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              {feedbackMsg.text}
            </div>
          )}
        </div>
      )}

      {/* 6. AI Transparency & Provenance */}
      <div className="rounded-lg border border-slate-200 bg-white p-3.5 text-[11px] text-[#475569] space-y-1.5">
        <div className="font-bold text-[#142B4A] flex items-center gap-1.5">
          <Info className="w-3.5 h-3.5 text-[#2563EB]" />
          AI Transparency &amp; Provenance
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
          <div>
            <strong>Provider:</strong> {sa.provider_name}
          </div>
          <div>
            <strong>Model ID:</strong> <span className="font-mono">{sa.model_identifier}</span>
          </div>
          <div>
            <strong>Last Analysis:</strong> {new Date(rec.updated_at).toLocaleString()}
          </div>
          <div>
            <strong>Status:</strong> {rec.status}
            {rec.reviewed_by_name ? ` (by ${rec.reviewed_by_name})` : ""}
          </div>
        </div>
        <div>
          <strong>Data Sources Used:</strong> {sa.data_sources_used.join(" • ")}
        </div>
        <div>
          <strong>Explanation:</strong> {rec.explanation}
        </div>
        <div>
          <strong>Confidence Basis:</strong> {sa.confidence_basis}
        </div>
      </div>
    </div>
  );
}
