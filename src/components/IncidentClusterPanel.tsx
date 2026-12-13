"use client";

import React from "react";
import { CheckCircle2, Layers, Lock, Split, X } from "lucide-react";
import { PriorityBadge, StatusBadge } from "@/components/Badges";
import type { IncidentClusterSummary } from "@/lib/grievance-service";

interface IncidentClusterPanelProps {
  cluster: IncidentClusterSummary;
  busy?: boolean;
  onOpenMember: (grievanceId: string) => void;
  onReviewPossibleMatch?: (candidateId: string, decision: "CONFIRM" | "SEPARATE") => Promise<void>;
  onClose?: () => void;
}

export function IncidentClusterPanel({
  cluster,
  busy = false,
  onOpenMember,
  onReviewPossibleMatch,
  onClose,
}: IncidentClusterPanelProps) {
  const isPossible = cluster.groupingState === "POSSIBLE_MATCH";

  return (
    <div className="bg-white rounded-2xl border border-[#a3d1ba] p-4 sm:p-5 shadow-sm space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-[#143d2b] flex items-center gap-1.5">
              <Layers className="w-4 h-4" />
              {cluster.incidentId ?? "Unconfirmed Possible Match"}
            </span>
            <span
              className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                isPossible
                  ? "bg-amber-100 text-amber-900 border-amber-300"
                  : "bg-emerald-100 text-emerald-900 border-emerald-300"
              }`}
            >
              {isPossible ? "Possible match — review needed" : "Confirmed group"}
            </span>
            <span className="px-2 py-0.5 rounded-full bg-[#f4f9f6] text-[#143d2b] border border-[#cde4d8] text-[11px] font-semibold">
              {cluster.reportCount} related reports
            </span>
          </div>
          <h3 className="text-base font-bold text-[#102a1e]">{cluster.title}</h3>
          <div className="text-xs text-[#527061] flex flex-wrap gap-x-3 gap-y-1">
            <span>
              {cluster.locality}, {cluster.taluka}
            </span>
            <span>
              Window: {cluster.minDate} to {cluster.maxDate}
            </span>
            <span>Languages: {cluster.languages.map((l) => l.toUpperCase()).join(", ")}</span>
          </div>
        </div>

        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close cluster details"
            className="p-1.5 rounded-lg border border-[#cde4d8] text-[#527061] hover:bg-[#f4f9f6]"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <div className="p-3 rounded-xl bg-[#f4f9f6] border border-[#cde4d8] text-xs text-[#2f4f3f] space-y-1">
        <div className="font-semibold text-[#143d2b]">Match Evidence &amp; Safety Notice</div>
        <p className="text-[11px] text-[#527061]">
          An incident links related citizen reports without merging records — each citizen keeps a separate Grievance ID, status, and notifications.
        </p>
        <ul className="list-disc pl-5 text-[11px] space-y-0.5">
          {cluster.matchEvidence.map((ev, i) => (
            <li key={i}>{ev}</li>
          ))}
        </ul>
      </div>

      {isPossible && cluster.possibleCandidateId && onReviewPossibleMatch && (
        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-amber-950">
            <strong>Human Review Needed:</strong> Confirm whether {cluster.possibleCandidateId} belongs to the same incident as{" "}
            {cluster.possibleTargetId ?? "the candidate report"}, or keep them separate.
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => onReviewPossibleMatch(cluster.possibleCandidateId!, "CONFIRM")}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#143d2b] text-white text-xs font-semibold hover:bg-[#1b4d36] disabled:opacity-50"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              Confirm Match
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => onReviewPossibleMatch(cluster.possibleCandidateId!, "SEPARATE")}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-amber-300 text-amber-950 text-xs font-semibold hover:bg-amber-100 disabled:opacity-50"
            >
              <Split className="w-3.5 h-3.5" />
              Keep Separate
            </button>
          </div>
        </div>
      )}

      <div className="space-y-2.5">
        <div className="text-xs font-bold text-[#143d2b]">
          Individual Member Complaints ({cluster.members.length})
        </div>
        <div className="space-y-2.5">
          {cluster.members.map((m) => {
            const isCandidate = isPossible && m.grievance_id === cluster.possibleCandidateId;
            return (
              <div
                key={m.grievance_id}
                className="rounded-xl border border-[#cde4d8] bg-[#f4f9f6] p-3.5 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-bold text-[#143d2b]">{m.grievance_id}</span>
                    <span className="px-2 py-0.5 rounded bg-white border border-[#cde4d8] text-[10px] font-semibold uppercase text-[#143d2b]">
                      {m.language}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-semibold border ${
                        isCandidate
                          ? "bg-amber-50 text-amber-900 border-amber-200"
                          : "bg-emerald-50 text-emerald-900 border-emerald-200"
                      }`}
                    >
                      {isCandidate ? "Possible match" : cluster.incidentId ? "Confirmed member" : "Reference report"}
                    </span>
                    {m.identity_hiding && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-50 text-rose-900 border border-rose-200 text-[10px] font-semibold">
                        <Lock className="w-3 h-3" />
                        Identity Protected
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <PriorityBadge priority={m.priority} />
                    <StatusBadge status={m.status} />
                  </div>
                </div>

                <p className="text-xs text-[#102a1e] leading-relaxed">{m.complaint_text}</p>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-[#527061]">
                  <span>
                    Submitted: {m.submission_date} • Citizen: {m.citizen_name || "Citizen"}
                  </span>
                  <button
                    type="button"
                    onClick={() => onOpenMember(m.grievance_id)}
                    className="px-3 py-1 rounded-lg bg-[#143d2b] text-white text-xs font-semibold hover:bg-[#1b4d36]"
                  >
                    Open in Queue
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

