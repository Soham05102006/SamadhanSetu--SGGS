"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertOctagon,
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  FileCheck2,
  FlaskConical,
  Loader2,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  TrendingUp,
} from "lucide-react";
import type {
  GrievanceEscalationRecord,
  SimulatedClockState,
} from "@/lib/escalation-service";
import type { SessionContext } from "@/lib/types";

interface EscalationOverviewResponse {
  ok: boolean;
  grievanceId: string;
  clock: SimulatedClockState;
  current: {
    status: string;
    level: number;
    levelLabel: string;
    ownerUserId: string | null;
    ownerName: string | null;
    currentDeadlineAt: string;
    baselineDeadlineAt: string;
    originalSubmissionDate: string;
    originalAgeDays: number;
    evidenceCount: number;
    reopenCount: number;
    humanInterventionRequired: boolean;
    humanInterventionReason: string | null;
    isDeadlineMissed: boolean;
  };
  escalations: GrievanceEscalationRecord[];
}

const LADDER_STEPS = [
  { level: 1, title: "Duty Officer" },
  { level: 2, title: "Supervisor" },
  { level: 3, title: "Senior Officer" },
];

function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return d.toISOString().slice(0, 10);
}

function formatTriggerBadge(type: GrievanceEscalationRecord["trigger_type"]): {
  label: string;
  cls: string;
} {
  if (type === "DISPUTE") {
    return { label: "Citizen Dispute", cls: "bg-rose-50 text-rose-800 border-rose-200" };
  }
  if (type === "REOPEN") {
    return { label: "Citizen Reopen", cls: "bg-amber-50 text-amber-800 border-amber-200" };
  }
  return { label: "Overdue Escalation", cls: "bg-indigo-50 text-indigo-800 border-indigo-200" };
}

export function EscalationTimelinePanel({
  grievanceId,
  session,
  onEscalationChanged,
}: {
  grievanceId: string;
  session: SessionContext;
  onEscalationChanged?: () => void;
}) {
  const [data, setData] = useState<EscalationOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [manualExpanded, setManualExpanded] = useState(false);
  const [showDemoClock, setShowDemoClock] = useState(false);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/grievances/${encodeURIComponent(grievanceId)}/escalations`, {
        cache: "no-store",
      });
      if (res.ok) {
        const json = (await res.json()) as EscalationOverviewResponse;
        setData(json);
      }
    } finally {
      setLoading(false);
    }
  }, [grievanceId]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const isReadOnly = Boolean(session.isSupervisory && session.readOnly);

  async function runClockAction(
    action: "ADVANCE" | "RESET" | "EVALUATE",
    addHours?: number
  ) {
    setBusyAction(action === "ADVANCE" ? `ADVANCE_${addHours}` : action);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/simulated-clock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          addHours,
          grievanceId,
          evaluateNow: action === "ADVANCE",
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", text: json.error || "Action failed." });
        return;
      }

      await loadOverview();
      if (action === "RESET") {
        setFeedback({ type: "ok", text: "Test clock reset back to normal time." });
      } else {
        const ev = action === "EVALUATE" ? json : json.evaluation;
        const escCount = Number(ev?.escalatedCount ?? 0);
        const flagCount = Number(ev?.humanFlaggedCount ?? 0);
        setFeedback({
          type: "ok",
          text:
            escCount > 0 || flagCount > 0
              ? `Updated: moved ${escCount} level(s), ${flagCount} admin alert(s).`
              : "Checked due date — no new escalation needed right now.",
        });
      }
      onEscalationChanged?.();
    } finally {
      setBusyAction(null);
    }
  }

  const hasEscalations = (data?.escalations.length ?? 0) > 0;
  const needsAttention = Boolean(
    data?.current.humanInterventionRequired ||
      data?.current.isDeadlineMissed ||
      (data?.current.level ?? 1) > 1 ||
      hasEscalations ||
      data?.clock.isSimulated
  );
  const isExpanded = manualExpanded || needsAttention || Boolean(feedback);

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <TrendingUp className="w-4 h-4 text-[#C24A18]" />
          <h4 className="text-sm font-bold text-slate-900">
            Deadline &amp; Escalation Status
          </h4>
          {data?.current && (
            <span
              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                data.current.humanInterventionRequired || data.current.isDeadlineMissed
                  ? "border-rose-200 bg-rose-50 text-rose-800"
                  : data.current.level > 1
                    ? "border-amber-200 bg-amber-50 text-amber-800"
                    : "border-slate-200 bg-slate-100 text-slate-700"
              }`}
            >
              Level {data.current.level} ({LADDER_STEPS[data.current.level - 1]?.title ?? "Officer"})
              {data.current.isDeadlineMissed && !data.current.humanInterventionRequired ? " • Overdue" : ""}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {!isReadOnly && data?.current.isDeadlineMissed && !data.current.humanInterventionRequired && (
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => runClockAction("EVALUATE")}
              className="h-7 rounded-lg bg-[#C24A18] hover:bg-[#A63D12] px-2.5 text-[11px] font-semibold text-white disabled:opacity-50 cursor-pointer"
            >
              {busyAction === "EVALUATE" ? "Escalating..." : "Escalate Overdue Case"}
            </button>
          )}

          {!isReadOnly && isExpanded && (
            <button
              type="button"
              onClick={() => setShowDemoClock((v) => !v)}
              className="h-7 inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 text-[11px] font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
              title="Simulate missed deadlines for demo testing"
            >
              <FlaskConical className="w-3 h-3 text-[#C24A18]" />
              Demo Clock
              {showDemoClock || data?.clock?.isSimulated ? (
                <ChevronUp className="w-3 h-3" />
              ) : (
                <ChevronDown className="w-3 h-3" />
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => setManualExpanded((v) => !v)}
            className="h-7 px-2 rounded-lg border border-slate-200 text-[11px] font-medium text-slate-600 hover:bg-slate-50 inline-flex items-center gap-1 cursor-pointer"
            title={isExpanded ? "Hide details" : "Show details"}
          >
            {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>

          {isExpanded && (
            <button
              type="button"
              disabled={loading}
              onClick={() => loadOverview()}
              className="h-7 w-7 inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 cursor-pointer"
              title="Refresh escalation status"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            </button>
          )}
        </div>
      </div>

      {loading && !data ? (
        <div className="flex items-center gap-2 py-2 text-xs text-slate-500">
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
          <span>Checking deadline &amp; escalation status...</span>
        </div>
      ) : data && !isExpanded ? (
        <div className="text-xs text-slate-600">
          Assigned to <strong className="text-slate-800">{data.current.ownerName || "Department Desk"}</strong> • Due{" "}
          <strong className="text-slate-800">{formatShortDate(data.current.currentDeadlineAt)}</strong> • On schedule (0 escalations).
        </div>
      ) : data ? (
        <>
          {!isReadOnly && (showDemoClock || data.clock.isSimulated) && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-2 text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1 font-semibold text-slate-700">
                  <Clock className="w-3.5 h-3.5 text-indigo-700" />
                  {data.clock.isSimulated
                    ? `Test Clock (+${Math.round(data.clock.offsetHours)}h • ${formatShortDate(data.clock.effectiveNowIso)})`
                    : "Test Clock (simulate missed deadline):"}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => runClockAction("ADVANCE", 24)}
                  className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 cursor-pointer"
                >
                  {busyAction === "ADVANCE_24" ? "..." : "+1d"}
                </button>
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => runClockAction("ADVANCE", 72)}
                  className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 cursor-pointer"
                >
                  {busyAction === "ADVANCE_72" ? "..." : "+3d"}
                </button>
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => runClockAction("EVALUATE")}
                  className="rounded border border-[#E9DDD0] bg-[#FCEEE5] px-2 py-0.5 text-[11px] font-semibold text-[#C24A18] hover:bg-[#F9DFCF] disabled:opacity-50 cursor-pointer"
                >
                  {busyAction === "EVALUATE" ? "Checking..." : "Check Now"}
                </button>
                {data.clock.isSimulated && (
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => runClockAction("RESET")}
                    className="inline-flex items-center gap-1 rounded border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Reset
                  </button>
                )}
              </div>
            </div>
          )}

          {feedback && (
            <div
              className={`rounded-lg border px-3 py-2 text-xs font-medium ${
                feedback.type === "ok"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                  : "border-rose-200 bg-rose-50 text-rose-800"
              }`}
            >
              {feedback.text}
            </div>
          )}

          {data.current.humanInterventionRequired && (
            <div className="flex items-start gap-2.5 rounded-lg border border-rose-300 bg-rose-50 p-3 text-rose-900">
              <AlertOctagon className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
              <div className="text-xs space-y-0.5">
                <div className="font-bold">
                  Admin Attention Needed — Senior Officer Deadline Missed
                </div>
                <p className="text-rose-800">
                  {data.current.humanInterventionReason ||
                    "Level 3 Senior Officer deadline passed without resolution."}
                </p>
              </div>
            </div>
          )}

          {/* Officer-friendly Metrics */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                Complaint Age
              </div>
              <div className="text-xs font-bold text-slate-900 mt-0.5">
                {data.current.originalAgeDays} day(s)
              </div>
              <div className="text-[10px] text-slate-500">
                Filed {formatShortDate(data.current.originalSubmissionDate)}
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                Assigned To
              </div>
              <div className="text-xs font-bold text-slate-900 mt-0.5 truncate">
                {data.current.ownerName || "Department Desk"}
              </div>
              <div className="text-[10px] text-slate-500">
                Reopened: {data.current.reopenCount} time(s)
              </div>
            </div>

            <div
              className={`rounded-lg border px-3 py-2 ${
                data.current.isDeadlineMissed
                  ? "border-rose-200 bg-rose-50"
                  : "border-slate-200 bg-slate-50"
              }`}
            >
              <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                Due Date
              </div>
              <div
                className={`text-xs font-bold mt-0.5 inline-flex items-center gap-1 ${
                  data.current.isDeadlineMissed ? "text-rose-700" : "text-slate-900"
                }`}
              >
                <CalendarClock className="w-3.5 h-3.5" />
                {formatShortDate(data.current.currentDeadlineAt)}
              </div>
              <div className="text-[10px] text-slate-500">
                {data.current.isDeadlineMissed ? "Past due date" : "Active deadline"}
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                Attachments
              </div>
              <div className="text-xs font-bold text-slate-900 mt-0.5 inline-flex items-center gap-1">
                <FileCheck2 className="w-3.5 h-3.5 text-emerald-700" />
                {data.current.evidenceCount} file(s)
              </div>
              <div className="text-[10px] text-slate-500">
                ID: {data.grievanceId}
              </div>
            </div>
          </div>

          {/* 3-Step Authority Ladder */}
          <div className="grid grid-cols-3 gap-2">
            {LADDER_STEPS.map((step) => {
              const isCurrent = data.current.level === step.level;
              const isPassed = data.current.level > step.level;
              return (
                <div
                  key={step.level}
                  className={`rounded-lg border px-2.5 py-2 text-xs transition ${
                    isCurrent
                      ? "border-[#C24A18] bg-[#FCEEE5] text-[#9A3412]"
                      : isPassed
                        ? "border-emerald-200 bg-emerald-50/70 text-emerald-800"
                        : "border-slate-200 bg-white text-slate-500"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 font-bold">
                    <span>Level {step.level}</span>
                    {isPassed ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                    ) : isCurrent ? (
                      <ShieldAlert className="w-3.5 h-3.5 text-[#C24A18]" />
                    ) : null}
                  </div>
                  <div className="font-semibold text-[11px] mt-0.5">{step.title}</div>
                </div>
              );
            })}
          </div>

          {/* Escalation History (only displayed when escalations exist) */}
          {data.escalations.length > 0 && (
            <div className="space-y-2 pt-1">
              <div className="text-xs font-bold text-slate-700">
                Escalation History ({data.escalations.length})
              </div>
              <div className="space-y-2">
                {data.escalations.map((esc) => {
                  const badge = formatTriggerBadge(esc.trigger_type);
                  return (
                    <div
                      key={esc.escalation_id}
                      className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 text-xs space-y-1"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`inline-flex items-center rounded border px-2 py-0.5 text-[10px] font-bold ${badge.cls}`}
                          >
                            {badge.label}
                          </span>
                          <span className="font-semibold text-slate-800 inline-flex items-center gap-1">
                            Level {esc.from_level}
                            <ArrowUpRight className="w-3 h-3 text-[#C24A18]" />
                            Level {esc.to_level}
                          </span>
                          {esc.flagged_human_intervention && (
                            <span className="inline-flex items-center rounded bg-rose-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                              ADMIN ALERT
                            </span>
                          )}
                        </div>
                        <span className="font-mono text-[10px] text-slate-500">
                          {formatShortDate(esc.triggered_at)}
                        </span>
                      </div>
                      <p className="text-slate-700">{esc.reason}</p>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-500">
                        <span>
                          Moved:{" "}
                          <strong className="text-slate-700">
                            {esc.from_owner_name || "Previous Desk"}
                          </strong>{" "}
                          →{" "}
                          <strong className="text-slate-900">
                            {esc.to_owner_name || "Escalation Officer"}
                          </strong>
                        </span>
                        <span>
                          New due date:{" "}
                          <strong className="text-slate-800">
                            {formatShortDate(esc.next_deadline_at)}
                          </strong>
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </>
      ) : null}
    </div>
  );
}
