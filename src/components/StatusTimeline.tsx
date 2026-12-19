import React from "react";
import { CheckCircle2, Circle } from "lucide-react";

interface StatusTimelineProps {
  status: string;
  labels?: {
    submitted: string;
    review: string;
    action: string;
    resolved: string;
  };
}

function resolveStageIndex(status: string): number {
  if (["Resolved", "Closed"].includes(status)) return 3;
  if (["In Progress", "Forwarded to Officer", "Reopened"].includes(status)) return 2;
  if (
    [
      "Under Operator Review",
      "Grievance Officer Review",
      "Needs Info",
      "Returned for Correction",
      "Disputed",
      "Quarantined for Review",
    ].includes(status)
  ) {
    return 1;
  }
  return 0;
}

export function StatusTimeline({
  status,
  labels = {
    submitted: "Submitted",
    review: "In Review",
    action: "In Progress",
    resolved: "Resolved",
  },
}: StatusTimelineProps) {
  const stage = resolveStageIndex(status);
  const steps = [labels.submitted, labels.review, labels.action, labels.resolved];

  return (
    <div
      className="bg-white rounded-lg border border-slate-200 p-3.5"
      aria-label="Complaint progress timeline"
    >
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        {steps.map((label, idx) => {
          const done = idx <= stage;
          const current = idx === stage;
          return (
            <div
              key={label}
              className={`flex items-center gap-2 rounded-lg px-2.5 py-2 border text-xs transition-colors ${
                current
                  ? "bg-blue-50 border-[#2563EB] text-[#142B4A] font-semibold"
                  : done
                    ? "bg-teal-50/70 border-teal-200 text-[#0D9488] font-medium"
                    : "bg-slate-50 border-slate-200 text-slate-500"
              }`}
            >
              {done ? (
                <CheckCircle2
                  className={`w-4 h-4 shrink-0 ${current ? "text-[#2563EB]" : "text-[#0D9488]"}`}
                  aria-hidden="true"
                />
              ) : (
                <Circle className="w-4 h-4 text-slate-300 shrink-0" aria-hidden="true" />
              )}
              <span className="truncate">{label}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
