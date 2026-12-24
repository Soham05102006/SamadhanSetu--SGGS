"use client";

import React, { useMemo, useState } from "react";
import {
  AlertCircle,
  Clock,
  Loader2,
  Search,
  ShieldCheck,
  X,
} from "lucide-react";
import type { UI_COPY } from "@/lib/i18n";
import { guardFormKeyDown } from "@/lib/keyboard";
import type { GrievanceRecord } from "@/lib/types";

type CopyType = (typeof UI_COPY)["en"];

interface TrackSearchPanelProps {
  t: CopyType;
  trackId: string;
  onChangeTrackId: (val: string) => void;
  tracking: boolean;
  trackError: string | null;
  recentIds: string[];
  onClearRecent: () => void;
  myCases: GrievanceRecord[];
  onLookup: (id: string) => void;
  isAuthenticated?: boolean;
}

export function TrackSearchPanel({
  t,
  trackId,
  onChangeTrackId,
  tracking,
  trackError,
  recentIds,
  onClearRecent,
  myCases,
  onLookup,
  isAuthenticated = true,
}: TrackSearchPanelProps) {
  const [validationError, setValidationError] = useState<string | null>(null);
  const [focused, setFocused] = useState(false);

  const myCaseIdSet = useMemo(
    () => new Set(myCases.map((c) => c.grievance_id)),
    [myCases]
  );

  // When authenticated, filter recent IDs to own cases; when guest, keep public session searches
  const visibleRecentIds = useMemo(
    () => (isAuthenticated ? recentIds.filter((rid) => myCaseIdSet.has(rid)) : recentIds),
    [isAuthenticated, recentIds, myCaseIdSet]
  );

  const suggestions = useMemo(() => {
    const query = trackId.trim().toUpperCase();
    const pool = myCases.map((c) => ({
      id: c.grievance_id,
      label: `${c.subcategory} • ${c.status}`,
      source: "My Case",
    }));

    if (!query) return pool.slice(0, 5);
    return pool
      .filter(
        (item) =>
          item.id.includes(query) ||
          item.label.toUpperCase().includes(query)
      )
      .slice(0, 6);
  }, [trackId, myCases]);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const clean = trackId.trim().toUpperCase();
    if (!clean) {
      setValidationError(t.trackSearchValidationEmpty);
      return;
    }
    if (!/^[A-Z0-9-]{4,24}$/.test(clean)) {
      setValidationError(t.trackSearchValidationFormat);
      return;
    }
    setValidationError(null);
    setFocused(false);
    onLookup(clean);
  }

  return (
    <section
      aria-label={t.trackTitle}
      className="bg-[#FFFDFB] rounded-lg border border-[#E9DDD0] p-4 sm:p-6 shadow-2xs space-y-4 sm:space-y-5 no-print"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="font-serif text-lg sm:text-xl font-bold text-[#15110E]">
            {isAuthenticated ? "Track My Submitted Complaints" : t.trackTitle}
          </h2>
          <p className="text-xs sm:text-sm text-[#6B615A] mt-1">
            {isAuthenticated
              ? "Enter a Grievance ID from your own submitted complaints to view real-time status and updates."
              : "Enter your Grievance ID (e.g. GRV-00801) to view real-time status, department routing, and audit updates."}
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#E3EFE6] border border-[#CBE0D1] text-[11px] font-semibold text-[#2F6B4F]">
          <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
          {isAuthenticated ? "Own Cases Only" : "Public ID Lookup"}
        </span>
      </div>

      <form
        onSubmit={handleSubmit}
        onKeyDown={(e) => guardFormKeyDown(e, tracking)}
        className="relative"
        noValidate
      >
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search
              className="w-5 h-5 text-[#6B615A] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              value={trackId}
              onFocus={() => setFocused(true)}
              onBlur={() => setTimeout(() => setFocused(false), 160)}
              onChange={(e) => {
                setValidationError(null);
                onChangeTrackId(e.target.value);
              }}
              placeholder="Enter your Grievance ID (e.g. GRV-00801)"
              aria-label={t.trackTitle}
              aria-invalid={Boolean(validationError || trackError)}
              className={`w-full rounded-lg border pl-12 pr-10 py-3.5 text-sm sm:text-base font-medium text-[#15110E] placeholder:text-slate-400 transition-all focus:bg-[#FFFDFB] focus:ring-4 focus:outline-none ${
                validationError || trackError
                  ? "border-rose-400 bg-rose-50/40 focus:border-rose-600 focus:ring-rose-500/10"
                  : "border-[#E9DDD0] bg-[#FDF8F3] focus:border-[#C24A18] focus:ring-[#C24A18]/10"
              }`}
            />
            {trackId && (
              <button
                type="button"
                onClick={() => {
                  onChangeTrackId("");
                  setValidationError(null);
                }}
                aria-label="Clear search"
                className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-[#6B615A] hover:text-[#15110E] hover:bg-[#F7ECDF] transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            )}

            {focused && suggestions.length > 0 && (
              <div
                role="listbox"
                aria-label="Your complaint ID suggestions"
                className="absolute left-0 right-0 top-full mt-2 z-30 rounded-lg bg-[#FFFDFB] border border-[#E9DDD0] shadow-lg overflow-hidden animate-fade-slide-up"
              >
                <div className="px-3.5 py-2 bg-[#FBF4EC] border-b border-[#E9DDD0] text-[11px] font-semibold uppercase tracking-wider text-[#6B615A]">
                  My Submitted Complaints
                </div>
                <div className="divide-y divide-slate-100 max-h-60 overflow-y-auto">
                  {suggestions.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        setValidationError(null);
                        setFocused(false);
                        onLookup(s.id);
                      }}
                      className="w-full px-4 py-2.5 text-left hover:bg-[#FBF4EC] flex items-center justify-between gap-3 transition-colors cursor-pointer"
                    >
                      <div className="min-w-0">
                        <span className="font-mono font-bold text-xs text-[#C24A18]">{s.id}</span>
                        <span className="ml-2 text-xs text-[#6B615A] truncate">{s.label}</span>
                      </div>
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-[#FCEEE5] text-[#C24A18] shrink-0">
                        {s.source}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={tracking}
            className="px-7 py-3.5 rounded-lg bg-[#C24A18] hover:bg-[#A63D12] text-white text-sm font-semibold shadow-2xs transition-all inline-flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer shrink-0"
          >
            {tracking ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                <span>Searching...</span>
              </>
            ) : (
              <>
                <Search className="w-4 h-4" aria-hidden="true" />
                <span>{t.trackBtn}</span>
              </>
            )}
          </button>
        </div>
      </form>

      {(validationError || trackError) && (
        <div
          role="alert"
          className="rounded-lg bg-rose-50 border border-rose-200 text-rose-900 px-4 py-3 text-xs sm:text-sm flex items-start gap-2.5 animate-fade-slide-up"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-700" aria-hidden="true" />
          <div>
            <span className="font-semibold">{validationError ?? trackError}</span>
            {trackError && (
              <p className="text-xs text-rose-700 mt-0.5">
                {isAuthenticated
                  ? "Verify the Grievance ID from your submitted cases below. You can only track complaints submitted from your account."
                  : "Verify the Grievance ID (e.g. GRV-00801) and try again."}
              </p>
            )}
          </div>
        </div>
      )}

      {visibleRecentIds.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#EFE5DA] text-xs">
          <span className="inline-flex items-center gap-1 text-[#6B615A] font-semibold">
            <Clock className="w-3.5 h-3.5" aria-hidden="true" />
            {t.recentSearchesLabel}:
          </span>
          {visibleRecentIds.map((rid) => (
            <button
              key={rid}
              type="button"
              onClick={() => {
                setValidationError(null);
                onLookup(rid);
              }}
              className="px-2.5 py-1 rounded-md bg-[#F7ECDF] hover:bg-[#FCEEE5] text-[#15110E] font-mono font-semibold border border-[#E9DDD0] transition-colors cursor-pointer"
            >
              {rid}
            </button>
          ))}
          <button
            type="button"
            onClick={onClearRecent}
            className="text-[11px] text-[#6B615A] hover:text-rose-700 underline cursor-pointer"
          >
            Clear
          </button>
        </div>
      )}
    </section>
  );
}
