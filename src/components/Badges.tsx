import React from "react";

export function PriorityBadge({ priority }: { priority: string }) {
  const styles: Record<string, string> = {
    CRITICAL: "bg-red-100 text-red-900 border-red-300",
    HIGH: "bg-amber-100 text-amber-900 border-amber-300",
    MEDIUM: "bg-emerald-100 text-emerald-900 border-emerald-300",
    LOW: "bg-slate-100 text-slate-800 border-slate-300",
  };
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
        styles[priority] ?? styles.MEDIUM
      }`}
    >
      {priority}
    </span>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    Submitted: "bg-sky-100 text-sky-900 border-sky-300",
    "Under Operator Review": "bg-indigo-100 text-indigo-900 border-indigo-300",
    "Forwarded to Officer": "bg-purple-100 text-purple-900 border-purple-300",
    "In Progress": "bg-amber-100 text-amber-900 border-amber-300",
    "Needs Info": "bg-orange-100 text-orange-900 border-orange-300",
    "Returned for Correction": "bg-orange-100 text-orange-900 border-orange-300",
    "Grievance Officer Review": "bg-purple-100 text-purple-900 border-purple-300",
    Disputed: "bg-rose-100 text-rose-900 border-rose-300",
    Reopened: "bg-amber-100 text-amber-900 border-amber-300",
    "Quarantined for Review": "bg-rose-100 text-rose-900 border-rose-300",
    Resolved: "bg-emerald-100 text-emerald-900 border-emerald-300",
    Closed: "bg-slate-200 text-slate-800 border-slate-300",
  };
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
        styles[status] ?? "bg-slate-100 text-slate-800 border-slate-300"
      }`}
    >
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
      className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium border ${
        isAlert
          ? "bg-rose-50 text-rose-900 border-rose-200"
          : "bg-[#e8f5ee] text-[#143d2b] border-[#cde4d8]"
      }`}
    >
      {flag.replace(/_/g, " ")}
    </span>
  );
}

