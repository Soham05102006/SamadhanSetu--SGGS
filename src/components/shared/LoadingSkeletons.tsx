"use client";

import React from "react";
import { AlertCircle, RefreshCw } from "lucide-react";

export function InlineRefreshIndicator({
  active,
  label = "Refreshing...",
}: {
  active: boolean;
  label?: string;
}) {
  if (!active) return null;
  return (
    <span
      role="status"
      aria-live="polite"
      className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#64748B] dark:text-slate-400"
    >
      <RefreshCw className="w-3 h-3 animate-spin text-[#C24A18]" />
      <span>{label}</span>
    </span>
  );
}

export function DashboardCardSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3" aria-busy="true" aria-label="Loading summary metrics">
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="rounded-xl border border-[#E2E8F0] dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2.5 animate-pulse"
        >
          <div className="h-3 w-24 rounded bg-slate-200 dark:bg-slate-700" />
          <div className="h-7 w-14 rounded bg-slate-200 dark:bg-slate-700" />
        </div>
      ))}
    </div>
  );
}

export function TableSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="space-y-2 p-3" aria-busy="true" aria-label="Loading table rows">
      {Array.from({ length: rows }).map((_, idx) => (
        <div
          key={idx}
          className="h-12 rounded-lg border border-[#E2E8F0] dark:border-slate-800 bg-slate-100/80 dark:bg-slate-800/60 animate-pulse"
        />
      ))}
    </div>
  );
}

export function DetailPanelSkeleton() {
  return (
    <div
      className="rounded-xl border border-[#E2E8F0] dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 animate-pulse"
      aria-busy="true"
      aria-label="Loading details"
    >
      <div className="space-y-2">
        <div className="h-3.5 w-32 rounded bg-slate-200 dark:bg-slate-700" />
        <div className="h-5 w-3/4 rounded bg-slate-200 dark:bg-slate-700" />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="h-20 rounded-lg bg-slate-100 dark:bg-slate-800" />
        <div className="h-20 rounded-lg bg-slate-100 dark:bg-slate-800" />
      </div>
      <div className="h-28 rounded-lg bg-slate-100 dark:bg-slate-800" />
    </div>
  );
}

export function DataErrorState({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 p-4 flex flex-wrap items-center justify-between gap-3 text-xs text-rose-900 dark:text-rose-200"
    >
      <div className="flex items-center gap-2">
        <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
        <span className="font-medium">{message}</span>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="h-8 px-3 rounded-lg bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 font-semibold inline-flex items-center gap-1.5 hover:bg-rose-100 dark:hover:bg-rose-900/40 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Retry
        </button>
      )}
    </div>
  );
}
