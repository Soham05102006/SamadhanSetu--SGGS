import React from "react";

export function PriorityBadge({ priority }: { priority: string }) {
  const styles: Record<string, string> = {
    CRITICAL: "bg-rose-50 text-rose-800 border-rose-200",
    HIGH: "bg-amber-50 text-amber-800 border-amber-200",
    MEDIUM: "bg-blue-50 text-blue-800 border-blue-200",
    LOW: "bg-slate-100 text-slate-700 border-slate-200",
  };
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-[4px] text-[11px] font-semibold tracking-wide border ${
        styles[priority] ?? styles.MEDIUM
      }`}
    >
      {priority}
    </span>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    Submitted: "bg-blue-50 text-blue-800 border-blue-200",
    "Under Operator Review": "bg-indigo-50 text-indigo-800 border-indigo-200",
    "Forwarded to Officer": "bg-violet-50 text-violet-800 border-violet-200",
    "In Progress": "bg-amber-50 text-amber-800 border-amber-200",
    "Needs Info": "bg-orange-50 text-orange-800 border-orange-200",
    "Returned for Correction": "bg-orange-50 text-orange-800 border-orange-200",
    "Grievance Officer Review": "bg-purple-50 text-purple-800 border-purple-200",
    Disputed: "bg-rose-50 text-rose-800 border-rose-200",
    Reopened: "bg-amber-50 text-amber-800 border-amber-200",
    "Quarantined for Review": "bg-rose-50 text-rose-800 border-rose-200",
    Resolved: "bg-emerald-50 text-emerald-800 border-emerald-200",
    Closed: "bg-slate-100 text-slate-700 border-slate-200",
  };
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-[4px] text-[11px] font-semibold border ${
        styles[status] ?? "bg-slate-100 text-slate-700 border-slate-200"
      }`}
    >
      <span className="w-1.5 h-1.5 rounded-full bg-current opacity-75" aria-hidden="true" />
      {status}
    </span>
  );
}

export function PolicyFlagBadge({ flag }: { flag: string }) {
  const isAlert =
    flag.includes("SENSITIVE") ||
    flag.includes("IDENTITY") ||
    flag.includes("SPAM") ||
    flag.includes("NO_AUTO_CLOSE");
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-[4px] text-[11px] font-medium border ${
        isAlert
          ? "bg-rose-50 text-rose-800 border-rose-200"
          : "bg-teal-50 text-teal-800 border-teal-200"
      }`}
    >
      {flag.replace(/_/g, " ")}
    </span>
  );
}
