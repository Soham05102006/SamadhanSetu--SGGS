"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Bot,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Database,
  Edit3,
  FileCheck2,
  History,
  Info,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  UserCheck,
} from "lucide-react";
import type {
  ActualGrievanceSnapshot,
  AiRecommendationRecord,
} from "@/lib/ai-decision-service";
import type { PriorityLevel } from "@/lib/types";

interface AiRecommendationPanelProps {
  grievanceId: string;
  /** Changes whenever the underlying grievance updates so the panel stays in sync */
  grievanceVersionKey?: string;
  readOnly?: boolean;
  onApplyRecommendation?: (rec: AiRecommendationRecord) => Promise<void> | void;
}

export function AiRecommendationPanel({
  grievanceId,
  grievanceVersionKey = "",
  readOnly = false,
  onApplyRecommendation,
}: AiRecommendationPanelProps) {
  const [rec, setRec] = useState<AiRecommendationRecord | null>(null);
  const [actualState, setActualState] = useState<ActualGrievanceSnapshot | null>(null);
  const [history, setHistory] = useState<AiRecommendationRecord[]>([]);
  const [showOriginalAdvisory, setShowOriginalAdvisory] = useState(false);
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
          `/api/grievances/${encodeURIComponent(grievanceId)}/ai-recommendation${refresh ? "?refresh=true" : ""}`,
          { cache: "no-store" }
        );
        if (res.ok) {
          const data = await res.json();
          setRec(data.recommendation ?? null);
          setActualState(data.actualGrievanceState ?? null);
          setHistory(Array.isArray(data.history) ? data.history : []);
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
    setShowOriginalAdvisory(false);
    void loadRecommendation(false);
  }, [grievanceId, grievanceVersionKey, loadRecommendation]);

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
        if (json.actualGrievanceState) setActualState(json.actualGrievanceState);
        if (Array.isArray(json.history)) setHistory(json.history);
        setShowReasonBox(null);
        setReason("");
        setFeedbackMsg({
          type: "ok",
          text:
            decision === "ACCEPT"
              ? "Recommendation accepted, applied to grievance record, and logged in audit history."
              : `Decision (${decision}) saved to database and recorded in audit timeline.`,
        });
        if (decision === "ACCEPT" && onApplyRecommendation) {
          await onApplyRecommendation(json.recommendation);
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
  const isImplemented = rec.status === "ACCEPTED";
  const implementedActions = sa.implemented_actions ?? [];
  const implementedAt = sa.implemented_at || rec.reviewed_at || rec.updated_at;

  return (
    <div className="space-y-4">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">
        <div className="flex items-center gap-2.5">
          <div
            className={`w-8 h-8 rounded-lg text-white flex items-center justify-center shrink-0 ${
              isImplemented ? "bg-emerald-700" : "bg-[#142B4A]"
            }`}
          >
            {isImplemented ? <UserCheck className="w-4 h-4" /> : <Bot className="w-4 h-4" />}
          </div>
          <div>
            <div className="text-sm font-bold text-[#142B4A] flex flex-wrap items-center gap-2">
              AI Grievance Decision Support
              <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-blue-50 text-blue-800 border border-blue-200">
                Reliability: {Math.round(rec.confidence_score * 100)}%
              </span>
              {rec.status === "PENDING" ? (
                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                  AI Suggested • Awaiting Human Review
                </span>
              ) : (
                <span
                  className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                    rec.status === "ACCEPTED"
                      ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                      : rec.status === "MODIFIED"
                        ? "bg-amber-50 text-amber-800 border-amber-200"
                        : rec.status === "SUPERSEDED"
                          ? "bg-slate-100 text-slate-700 border-slate-200"
                          : "bg-rose-50 text-rose-800 border-rose-200"
                  }`}
                >
                  {rec.status === "ACCEPTED"
                    ? "ACCEPTED AND IMPLEMENTED"
                    : `Officer Decision: ${rec.status}`}
                </span>
              )}
            </div>
            <div className="text-[11px] text-[#64748B]">
              {isImplemented
                ? `Implemented by ${rec.reviewed_by_name || "Authorized Officer"} • Last updated ${new Date(rec.updated_at).toLocaleString()}`
                : "Advisory analysis only • Human Grievance Officer retains complete final decision authority"}
            </div>
          </div>
        </div>
        <button
          type="button"
          disabled={loading}
          onClick={() => void loadRecommendation(true)}
          className="h-8 px-3 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-[#142B4A] hover:bg-slate-50 inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          Re-Analyze
        </button>
      </div>

      {/* ACCEPTED & IMPLEMENTED SUMMARY VIEW */}
      {isImplemented && actualState && (
        <div className="rounded-xl border border-emerald-200 bg-gradient-to-br from-emerald-50/80 to-white p-4 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-emerald-900">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>Recommendation Status: ACCEPTED AND IMPLEMENTED</span>
            </div>
            <span className="text-[11px] text-emerald-800 font-medium">
              Implemented: {new Date(implementedAt).toLocaleString()}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
            <div className="rounded-lg bg-white border border-emerald-200/80 p-3">
              <div className="text-[10.5px] font-semibold uppercase text-[#64748B]">
                Actual Assigned Dept
              </div>
              <div className="font-bold text-[#142B4A] mt-1">
                {actualState.department_id} • {actualState.department_name}
              </div>
            </div>

            <div className="rounded-lg bg-white border border-emerald-200/80 p-3">
              <div className="text-[10.5px] font-semibold uppercase text-[#64748B]">
                Actual Assigned Officer
              </div>
              <div className="font-bold text-[#142B4A] mt-1">
                {actualState.assigned_officer_name || "Department Queue"}
              </div>
              <div className="text-[10.5px] text-[#64748B] mt-0.5">
                Status: <strong>{actualState.status}</strong>
              </div>
            </div>

            <div className="rounded-lg bg-white border border-emerald-200/80 p-3">
              <div className="text-[10.5px] font-semibold uppercase text-[#64748B]">
                Applied Priority
              </div>
              <div className="mt-1.5">
                <span
                  className={`px-2 py-0.5 rounded text-[10.5px] font-bold border ${priorityColors[actualState.priority]}`}
                >
                  {actualState.priority}
                </span>
              </div>
            </div>

            <div className="rounded-lg bg-white border border-emerald-200/80 p-3">
              <div className="text-[10.5px] font-semibold uppercase text-[#64748B]">
                Applied SLA &amp; Deadline
              </div>
              <div className="font-bold text-[#142B4A] mt-1 flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-emerald-700" />
                <span>{actualState.sla_days} day(s)</span>
              </div>
              {actualState.deadline_iso && (
                <div className="text-[10.5px] text-[#64748B] mt-0.5 flex items-center gap-1">
                  <Calendar className="w-3 h-3" />
                  Due: {actualState.deadline_iso}
                </div>
              )}
            </div>
          </div>

          {implementedActions.length > 0 && (
            <div className="rounded-lg bg-white border border-emerald-200/80 p-3 space-y-1.5 text-xs">
              <div className="text-[11px] font-bold text-[#142B4A] uppercase tracking-wide">
                Implemented Actions &amp; Timeline
              </div>
              <ul className="list-disc pl-5 text-[11.5px] text-[#334155] space-y-0.5">
                {implementedActions.map((act, i) => (
                  <li key={i}>{act}</li>
                ))}
              </ul>
            </div>
          )}

          <button
            type="button"
            onClick={() => setShowOriginalAdvisory((v) => !v)}
            className="text-xs font-semibold text-[#142B4A] hover:underline inline-flex items-center gap-1 cursor-pointer"
          >
            {showOriginalAdvisory ? (
              <>
                <ChevronUp className="w-3.5 h-3.5" /> Hide Original AI Advisory Details
              </>
            ) : (
              <>
                <ChevronDown className="w-3.5 h-3.5" /> View Original AI Advisory Details
              </>
            )}
          </button>
        </div>
      )}

      {/* LIVE ACTUAL STATE BAR (when PENDING / REJECTED / MODIFIED) */}
      {!isImplemented && actualState && (
        <div className="rounded-lg border border-slate-200 bg-[#FDF8F3] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <span className="font-semibold text-[#25221F]">
            Current Actual Grievance State:
          </span>
          <div className="flex flex-wrap items-center gap-3 text-[#45515C]">
            <span>
              <strong>Dept:</strong> {actualState.department_id} ({actualState.department_name})
            </span>
            <span>
              <strong>Priority:</strong> {actualState.priority}
            </span>
            <span>
              <strong>SLA:</strong> {actualState.sla_days}d
              {actualState.deadline_iso ? ` (Due ${actualState.deadline_iso})` : ""}
            </span>
            <span>
              <strong>Status:</strong> {actualState.status}
            </span>
          </div>
        </div>
      )}

      {/* ADVISORY RECOMMENDATION SECTIONS (Shown when not implemented, or toggled open after implementation) */}
      {(!isImplemented || showOriginalAdvisory) && (
        <>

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

      {/* 5. Officer Decision Controls (only when PENDING / MODIFIED / REJECTED) */}
      {!readOnly && !isImplemented && (
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 space-y-2.5">
          <div className="text-xs font-bold text-[#142B4A]">Officer Review of AI Suggestion</div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={submitting}
              onClick={() => void submitDecision("ACCEPT")}
              className="h-8 px-3 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
            >
              <ThumbsUp className="w-3.5 h-3.5" />
              Accept &amp; Implement Recommendation
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => setShowReasonBox(showReasonBox === "MODIFY" ? null : "MODIFY")}
              className="h-8 px-3 rounded-lg bg-amber-50 border border-amber-300 hover:bg-amber-100 text-amber-900 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5" />
              Modify Suggestion
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => setShowReasonBox(showReasonBox === "REJECT" ? null : "REJECT")}
              className="h-8 px-3 rounded-lg bg-rose-50 border border-rose-300 hover:bg-rose-100 text-rose-900 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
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
        </>
      )}

      {/* 7. Recommendation History */}
      {history.length > 1 && (
        <div className="rounded-lg border border-slate-200 bg-white p-3.5 space-y-2 text-[11px]">
          <div className="font-bold text-[#142B4A] flex items-center gap-1.5">
            <History className="w-3.5 h-3.5 text-[#C65325]" />
            Previous Recommendation History ({history.length})
          </div>
          <div className="divide-y divide-slate-100">
            {history.map((h) => (
              <div key={h.recommendation_id} className="py-1.5 flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-[#334155]">
                  {h.recommendation_id} • {h.recommended_department_id || "—"} ({h.recommended_priority})
                </span>
                <span className="text-[#64748B]">
                  <strong>{h.status}</strong> • {new Date(h.updated_at).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
