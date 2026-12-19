import React from "react";

export function PriorityBadge({ priority }: { priority: string }) {
  const styles: Record<string, string> = {
    CRITICAL: "bg-red-50 text-[#DC2626] border-red-200",
    HIGH: "bg-amber-50 text-[#D97706] border-amber-200",
    MEDIUM: "bg-blue-50 text-[#2563EB] border-blue-200",
    LOW: "bg-[#F8FAFC] text-[#64748B] border-[#E2E8F0]",
  };
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold tracking-wide border ${
        styles[priority] ?? styles.MEDIUM
      }`}
    >
      {priority}
    </span>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    Submitted: "bg-blue-50 text-[#2563EB] border-blue-200",
    "Under Operator Review": "bg-indigo-50 text-indigo-700 border-indigo-200",
    "Forwarded to Officer": "bg-sky-50 text-sky-700 border-sky-200",
    "In Progress": "bg-amber-50 text-[#D97706] border-amber-200",
    "Needs Info": "bg-orange-50 text-orange-700 border-orange-200",
    "Returned for Correction": "bg-orange-50 text-orange-700 border-orange-200",
    "Grievance Officer Review": "bg-slate-100 text-[#142B49] border-[#CBD5E1]",
    Disputed: "bg-red-50 text-[#DC2626] border-red-200",
    Reopened: "bg-amber-50 text-[#D97706] border-amber-200",
    "Quarantined for Review": "bg-red-50 text-[#DC2626] border-red-200",
    Resolved: "bg-emerald-50 text-[#059669] border-emerald-200",
    Closed: "bg-[#F8FAFC] text-[#64748B] border-[#E2E8F0]",
  };
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium border ${
        styles[status] ?? "bg-[#F8FAFC] text-[#64748B] border-[#E2E8F0]"
      }`}
    >
      <span className="w-1.5 h-1.5 rounded-full bg-current opacity-80" aria-hidden="true" />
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
      className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium border ${
        isAlert
          ? "bg-red-50 text-[#DC2626] border-red-200"
          : "bg-[#F0FDFA] text-[#0D9488] border-teal-200"
      }`}
    >
      {flag.replace(/_/g, " ")}
    </span>
  );
}
