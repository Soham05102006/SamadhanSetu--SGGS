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
    <div className="bg-white rounded-xl border border-[#cde4d8] p-3.5" aria-label="Complaint progress timeline">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        {steps.map((label, idx) => {
          const done = idx <= stage;
          const current = idx === stage;
          return (
            <div
              key={label}
              className={`flex items-center gap-2 rounded-lg px-2.5 py-2 border text-xs ${
                current
                  ? "bg-[#e8f5ee] border-[#143d2b] text-[#143d2b] font-bold"
                  : done
                    ? "bg-[#f4f9f6] border-[#cde4d8] text-[#143d2b] font-medium"
                    : "bg-white border-[#e8f5ee] text-[#527061]"
              }`}
            >
              {done ? (
                <CheckCircle2 className="w-4 h-4 text-[#143d2b] shrink-0" />
              ) : (
                <Circle className="w-4 h-4 text-[#a3d1ba] shrink-0" />
              )}
              <span className="truncate">{label}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

