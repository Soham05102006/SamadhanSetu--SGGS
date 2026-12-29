import React from "react";
import Link from "next/link";
import { AlertCircle, ChevronLeft, ChevronRight } from "lucide-react";
import { AnimatedNumber } from "@/components/core/animated-number";

export function UiCard({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`bg-white rounded-xl border border-[#E1E6EB] shadow-2xs h-full flex flex-col min-w-0 ${className}`}
    >
      {children}
    </div>
  );
}

export function EqualGrid({
  children,
  cols = 2,
  className = "",
}: {
  children: React.ReactNode;
  cols?: 2 | 3 | 4;
  className?: string;
}) {
  const colCls =
    cols === 4
      ? "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4"
      : cols === 3
        ? "grid-cols-1 md:grid-cols-3"
        : "grid-cols-1 lg:grid-cols-2";
  return (
    <div className={`grid ${colCls} gap-4 items-stretch ${className}`}>
      {children}
    </div>
  );
}

export function GovButton({
  variant = "primary",
  size = "md",
  className = "",
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "navy" | "secondary" | "destructive" | "ghost";
  size?: "sm" | "md" | "lg";
}) {
  const variantCls = {
    primary: "bg-[#D96B2B] hover:bg-[#BD5520] text-white border border-transparent shadow-xs",
    navy: "bg-[#173B5E] hover:bg-[#102D49] text-white border border-transparent shadow-xs",
    secondary: "bg-white hover:bg-[#F2F4F6] text-[#17212B] border border-[#D1D9E0]",
    destructive: "bg-rose-600 hover:bg-rose-700 text-white border border-transparent shadow-xs",
    ghost: "bg-transparent hover:bg-[#F2F4F6] text-[#45515C] border border-transparent",
  }[variant];

  const sizeCls = {
    sm: "h-9 px-3 text-xs rounded-lg",
    md: "h-10 px-4 text-[13px] rounded-[8px]",
    lg: "h-11 px-5 text-sm rounded-[10px]",
  }[size];

  return (
    <button
      {...props}
      className={`inline-flex items-center justify-center gap-2 font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-[#173B5E]/25 disabled:opacity-50 cursor-pointer ${variantCls} ${sizeCls} ${className}`}
    >
      {children}
    </button>
  );
}

export function GovTableContainer({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`bg-white rounded-xl border border-[#E1E6EB] shadow-2xs overflow-hidden ${className}`}
    >
      <div className="overflow-x-auto">{children}</div>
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
      border: "border-[#E1E6EB] hover:border-[#173B5E]/40",
      iconBg: "bg-[#EAF0F6] text-[#173B5E] border-[#D1D9E0]",
      valColor: "text-[#173B5E]",
    },
    blue: {
      border: "border-[#E1E6EB] hover:border-[#173B5E]/50",
      iconBg: "bg-[#F2F6FA] text-[#173B5E] border-[#D1D9E0]",
      valColor: "text-[#17212B]",
    },
    teal: {
      border: "border-[#CDE5D5] hover:border-[#287A59]",
      iconBg: "bg-[#E8F3EC] text-[#287A59] border-[#CDE5D5]",
      valColor: "text-[#287A59]",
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
          {typeof value === "number" ? <AnimatedNumber value={value} /> : value}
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
        className={`w-full h-full flex flex-col justify-between text-left bg-white rounded-lg border p-4 shadow-2xs transition-all cursor-pointer ${s.border}`}
      >
        {content}
      </button>
    );
  }

  return (
    <div className={`h-full flex flex-col justify-between bg-white rounded-lg border p-4 shadow-2xs ${s.border}`}>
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
    <div className="rounded-xl border border-dashed border-[#D1D9E0] bg-[#F7F8FA] px-6 py-10 text-center space-y-3">
      <div className="mx-auto w-11 h-11 rounded-lg bg-white border border-[#E1E6EB] flex items-center justify-center text-[#173B5E] shadow-2xs">
        <Icon className="w-5 h-5" aria-hidden="true" />
      </div>
      <div className="space-y-1 max-w-md mx-auto">
        <h4 className="text-sm font-semibold text-[#17212B]">{title}</h4>
        <p className="text-xs text-[#78838D] leading-relaxed">{description}</p>
      </div>
      {actionLabel && actionHref && (
        <Link
          href={actionHref}
          className="inline-flex items-center justify-center px-4 py-2 rounded-lg bg-[#D96B2B] hover:bg-[#BD5520] text-white text-xs font-semibold transition-colors"
        >
          {actionLabel}
        </Link>
      )}
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="inline-flex items-center justify-center px-4 py-2 rounded-lg bg-[#D96B2B] hover:bg-[#BD5520] text-white text-xs font-semibold transition-colors cursor-pointer"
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
