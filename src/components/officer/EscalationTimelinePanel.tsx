"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertOctagon,
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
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
  return { label: "Missed SLA Deadline", cls: "bg-indigo-50 text-indigo-800 border-indigo-200" };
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
        setFeedback({ type: "err", text: json.error || "Clock action failed." });
        return;
      }

      await loadOverview();
      if (action === "RESET") {
        setFeedback({ type: "ok", text: "Simulated clock reset to real server time." });
      } else {
        const ev = action === "EVALUATE" ? json : json.evaluation;
        const escCount = Number(ev?.escalatedCount ?? 0);
        const flagCount = Number(ev?.humanFlaggedCount ?? 0);
        setFeedback({
          type: "ok",
          text:
            escCount > 0 || flagCount > 0
              ? `Clock updated & SLA evaluated: ${escCount} escalation(s), ${flagCount} human intervention flag(s).`
              : "Clock updated & SLA evaluated (no missed deadline triggers needed).",
        });
      }
      onEscalationChanged?.();
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <TrendingUp className="w-4 h-4 text-[#C24A18]" />
          <h4 className="text-sm font-bold text-slate-900">
            SLA Escalation &amp; Reopening Ladder
          </h4>
          {data?.current && (
            <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
              {data.current.levelLabel}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {!isReadOnly && (
            <div className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1">
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 pr-1">
                <FlaskConical className="w-3 h-3 text-[#C24A18]" />
                Demo Clock:
              </span>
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
                {busyAction === "EVALUATE" ? "Checking..." : "Evaluate SLA"}
              </button>
              {data?.clock?.isSimulated && (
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
          )}

          <button
            type="button"
            disabled={loading}
            onClick={() => loadOverview()}
            className="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-50 cursor-pointer"
            title="Refresh escalation timeline"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {data?.clock?.isSimulated && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs text-indigo-900">
          <div className="inline-flex items-center gap-1.5 font-medium">
            <Clock className="w-3.5 h-3.5 text-indigo-700" />
            <span>
              Simulated Clock Active (+{Math.round(data.clock.offsetHours)}h /{" "}
              {(data.clock.offsetHours / 24).toFixed(1)}d ahead)
            </span>
          </div>
          <span className="font-mono text-[11px] font-semibold">
            Effective Date: {formatShortDate(data.clock.effectiveNowIso)}
          </span>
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

      {loading && !data ? (
        <div className="flex items-center gap-2 py-4 text-xs text-slate-500">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Loading escalation ladder &amp; deadline tracking...</span>
        </div>
      ) : data ? (
        <>
          {data.current.humanInterventionRequired && (
            <div className="flex items-start gap-2.5 rounded-lg border border-rose-300 bg-rose-50 p-3 text-rose-900">
              <AlertOctagon className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
              <div className="text-xs space-y-0.5">
                <div className="font-bold">
                  Human Intervention Required — Senior Officer Deadline Missed
                </div>
                <p className="text-rose-800">
                  {data.current.humanInterventionReason ||
                    "Level 3 Senior Officer SLA deadline passed without resolution. Flagged for immediate Super Admin review."}
                </p>
              </div>
            </div>
          )}

          {/* Preserved Case Metrics & Current Owner */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                Original Age Preserved
              </div>
              <div className="text-xs font-bold text-slate-900 mt-0.5">
                {data.current.originalAgeDays} day(s)
              </div>
              <div className="text-[10px] text-slate-500">
                Since {formatShortDate(data.current.originalSubmissionDate)}
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                Current Owner
              </div>
              <div className="text-xs font-bold text-slate-900 mt-0.5 truncate">
                {data.current.ownerName || "Department Desk"}
              </div>
              <div className="text-[10px] text-slate-500">
                Reopens: {data.current.reopenCount}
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
                Current SLA Deadline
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
                Baseline: {formatShortDate(data.current.baselineDeadlineAt)}
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                Preserved Evidence
              </div>
              <div className="text-xs font-bold text-slate-900 mt-0.5 inline-flex items-center gap-1">
                <FileCheck2 className="w-3.5 h-3.5 text-emerald-700" />
                {data.current.evidenceCount} attachment(s)
              </div>
              <div className="text-[10px] text-slate-500">
                Same ID: {data.grievanceId}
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

          {/* Escalation & Reopen History Timeline */}
          <div className="space-y-2">
            <div className="text-xs font-bold text-slate-700">
              Escalation &amp; Reopen History ({data.escalations.length})
            </div>
            {data.escalations.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50 px-3 py-3 text-xs text-slate-500">
                No escalations triggered yet. Case is currently on baseline{" "}
                <span className="font-semibold text-slate-700">{data.current.levelLabel}</span>{" "}
                with deadline {formatShortDate(data.current.currentDeadlineAt)}.
              </div>
            ) : (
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
                              HUMAN INTERVENTION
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
                          Owner:{" "}
                          <strong className="text-slate-700">
                            {esc.from_owner_name || "Previous Desk"}
                          </strong>{" "}
                          →{" "}
                          <strong className="text-slate-900">
                            {esc.to_owner_name || "Escalation Authority"}
                          </strong>
                        </span>
                        <span>
                          Deadline: {formatShortDate(esc.previous_deadline_at)} →{" "}
                          <strong className="text-slate-800">
                            {formatShortDate(esc.next_deadline_at)}
                          </strong>
                        </span>
                        <span>Preserved age: {esc.original_age_days}d</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      ) : null}
    </div>
  );
}
