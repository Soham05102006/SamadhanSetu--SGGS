import React from "react";
import Link from "next/link";
import { AlertCircle, ChevronLeft, ChevronRight } from "lucide-react";

export function UiCard({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`bg-white rounded-xl border border-slate-200/90 shadow-2xs ${className}`}
    >
      {children}
    </div>
  );
}

export function MetricTile({
  label,
  value,
  sublabel,
  icon: Icon,
  tone = "navy",
  onClick,
}: {
  label: string;
  value: string | number;
  sublabel?: string;
  icon?: React.ComponentType<{ className?: string }>;
  tone?: "navy" | "blue" | "teal" | "amber" | "rose" | "emerald";
  onClick?: () => void;
}) {
  const toneStyles: Record<string, { border: string; iconBg: string; valColor: string }> = {
    navy: {
      border: "border-slate-200 hover:border-[#142B4A]/40",
      iconBg: "bg-slate-100 text-[#142B4A] border-slate-200",
      valColor: "text-[#142B4A]",
    },
    blue: {
      border: "border-blue-200/80 hover:border-[#2563EB]",
      iconBg: "bg-blue-50 text-[#2563EB] border-blue-200",
      valColor: "text-[#172033]",
    },
    teal: {
      border: "border-teal-200/80 hover:border-[#0D9488]",
      iconBg: "bg-teal-50 text-[#0D9488] border-teal-200",
      valColor: "text-[#0D9488]",
    },
    amber: {
      border: "border-amber-200 hover:border-amber-400",
      iconBg: "bg-amber-50 text-amber-700 border-amber-200",
      valColor: "text-amber-800",
    },
    rose: {
      border: "border-rose-200 hover:border-rose-400",
      iconBg: "bg-rose-50 text-rose-700 border-rose-200",
      valColor: "text-rose-800",
    },
    emerald: {
      border: "border-emerald-200 hover:border-emerald-400",
      iconBg: "bg-emerald-50 text-emerald-700 border-emerald-200",
      valColor: "text-emerald-800",
    },
  };
  const s = toneStyles[tone] ?? toneStyles.navy;

  const content = (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0 space-y-1">
        <div className="text-[11px] font-semibold uppercase tracking-wide text-[#64748B] truncate">
          {label}
        </div>
        <div className={`text-2xl font-bold tabular-nums tracking-tight ${s.valColor}`}>
          {value}
        </div>
        {sublabel && <div className="text-[11px] text-[#64748B] truncate">{sublabel}</div>}
      </div>
      {Icon && (
        <div
          className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${s.iconBg}`}
        >
          <Icon className="w-4 h-4" aria-hidden="true" />
        </div>
      )}
    </div>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={`w-full text-left bg-white rounded-xl border p-4 shadow-2xs transition-all cursor-pointer ${s.border}`}
      >
        {content}
      </button>
    );
  }

  return (
    <div className={`bg-white rounded-xl border p-4 shadow-2xs ${s.border}`}>
      {content}
    </div>
  );
}

export function EmptyStateCard({
  icon: Icon = AlertCircle,
  title,
  description,
  actionLabel,
  actionHref,
  onAction,
}: {
  icon?: React.ComponentType<{ className?: string }>;
  title: string;
  description: string;
  actionLabel?: string;
  actionHref?: string;
  onAction?: () => void;
}) {
  return (
    <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-6 py-10 text-center space-y-3">
      <div className="mx-auto w-11 h-11 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-[#142B4A] shadow-2xs">
        <Icon className="w-5 h-5" aria-hidden="true" />
      </div>
      <div className="space-y-1 max-w-md mx-auto">
        <h4 className="text-sm font-semibold text-[#172033]">{title}</h4>
        <p className="text-xs text-[#64748B] leading-relaxed">{description}</p>
      </div>
      {actionLabel && actionHref && (
        <Link
          href={actionHref}
          className="inline-flex items-center justify-center px-4 py-2 rounded-lg bg-[#142B4A] hover:bg-[#1D3B63] text-white text-xs font-semibold transition-colors"
        >
          {actionLabel}
        </Link>
      )}
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="inline-flex items-center justify-center px-4 py-2 rounded-lg bg-[#142B4A] hover:bg-[#1D3B63] text-white text-xs font-semibold transition-colors cursor-pointer"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}

export function PaginationBar({
  page,
  totalPages,
  totalItems,
  onPageChange,
  disabled = false,
}: {
  page: number;
  totalPages: number;
  totalItems?: number;
  onPageChange: (nextPage: number) => void;
  disabled?: boolean;
}) {
  if (totalPages <= 1) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 text-xs pt-2">
      <span className="text-[#64748B] tabular-nums">
        Page {page} of {totalPages}
        {typeof totalItems === "number" ? ` (${totalItems} total)` : ""}
      </span>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          disabled={disabled || page <= 1}
          onClick={() => onPageChange(Math.max(1, page - 1))}
          aria-label="Previous page"
          className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white text-[#172033] hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <button
          type="button"
          disabled={disabled || page >= totalPages}
          onClick={() => onPageChange(Math.min(totalPages, page + 1))}
          aria-label="Next page"
          className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white text-[#172033] hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
