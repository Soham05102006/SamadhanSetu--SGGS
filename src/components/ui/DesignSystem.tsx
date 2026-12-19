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
      className={`bg-white rounded-xl border border-[#E2E8F0] shadow-[0_1px_2px_rgba(20,43,73,0.04)] ${className}`}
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
      border: "border-[#E2E8F0] hover:border-[#CBD5E1]",
      iconBg: "bg-[#F8FAFC] text-[#142B49] border-[#E2E8F0]",
      valColor: "text-[#142B49]",
    },
    blue: {
      border: "border-[#E2E8F0] hover:border-[#2563EB]/40",
      iconBg: "bg-blue-50/70 text-[#2563EB] border-blue-200/80",
      valColor: "text-[#172B4D]",
    },
    teal: {
      border: "border-[#E2E8F0] hover:border-[#0D9488]/40",
      iconBg: "bg-[#F0FDFA] text-[#0D9488] border-teal-200/80",
      valColor: "text-[#0D9488]",
    },
    amber: {
      border: "border-[#E2E8F0] hover:border-[#D97706]/40",
      iconBg: "bg-amber-50/80 text-[#D97706] border-amber-200/80",
      valColor: "text-[#172B4D]",
    },
    rose: {
      border: "border-[#E2E8F0] hover:border-[#DC2626]/40",
      iconBg: "bg-red-50/80 text-[#DC2626] border-red-200/80",
      valColor: "text-[#DC2626]",
    },
    emerald: {
      border: "border-[#E2E8F0] hover:border-[#059669]/40",
      iconBg: "bg-emerald-50/80 text-[#059669] border-emerald-200/80",
      valColor: "text-[#059669]",
    },
  };
  const s = toneStyles[tone] ?? toneStyles.navy;

  const content = (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0 space-y-1">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B] truncate">
          {label}
        </div>
        <div className={`font-heading text-2xl font-bold tabular-nums tracking-tight ${s.valColor}`}>
          {value}
        </div>
        {sublabel && <div className="text-xs text-[#64748B] truncate">{sublabel}</div>}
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
        className={`w-full text-left bg-white rounded-xl border p-4 shadow-[0_1px_2px_rgba(20,43,73,0.04)] ss-card-hover cursor-pointer ${s.border}`}
      >
        {content}
      </button>
    );
  }

  return (
    <div
      className={`bg-white rounded-xl border p-4 shadow-[0_1px_2px_rgba(20,43,73,0.04)] ${s.border}`}
    >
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
    <div className="rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] px-6 py-10 text-center space-y-3">
      <div className="mx-auto w-11 h-11 rounded-lg bg-white border border-[#E2E8F0] flex items-center justify-center text-[#142B49] shadow-xs">
        <Icon className="w-5 h-5" aria-hidden="true" />
      </div>
      <div className="space-y-1 max-w-md mx-auto">
        <h4 className="text-sm font-semibold text-[#172B4D]">{title}</h4>
        <p className="text-xs text-[#64748B] leading-relaxed">{description}</p>
      </div>
      {actionLabel && actionHref && (
        <Link
          href={actionHref}
          className="inline-flex items-center justify-center h-9 px-4 rounded-lg bg-[#142B49] hover:bg-[#1D3B63] text-white text-xs font-semibold transition-colors"
        >
          {actionLabel}
        </Link>
      )}
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="inline-flex items-center justify-center h-9 px-4 rounded-lg bg-[#142B49] hover:bg-[#1D3B63] text-white text-xs font-semibold transition-colors cursor-pointer"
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
          className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-[#E2E8F0] bg-white text-[#172B4D] hover:bg-[#F8FAFC] disabled:opacity-40 cursor-pointer transition-colors"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <button
          type="button"
          disabled={disabled || page >= totalPages}
          onClick={() => onPageChange(Math.min(totalPages, page + 1))}
          aria-label="Next page"
          className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-[#E2E8F0] bg-white text-[#172B4D] hover:bg-[#F8FAFC] disabled:opacity-40 cursor-pointer transition-colors"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
