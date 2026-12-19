"use client";

import React, { useMemo, useState } from "react";
import {
  AlertCircle,
  Clock,
  Loader2,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import type { UI_COPY } from "@/lib/i18n";
import type { GrievanceRecord } from "@/lib/types";

type CopyType = (typeof UI_COPY)["en"];

const SAMPLE_IDS = [
  { id: "GRV-00001", hint: "Sample Demo Record" },
  { id: "GRV-00003", hint: "Sample Demo Record" },
  { id: "GRV-00007", hint: "Sample Demo Record" },
  { id: "GRV-00023", hint: "Sample Demo Record" },
];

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
}: TrackSearchPanelProps) {
  const [validationError, setValidationError] = useState<string | null>(null);
  const [focused, setFocused] = useState(false);

  const suggestions = useMemo(() => {
    const query = trackId.trim().toUpperCase();
    const pool: Array<{ id: string; label: string; source: string }> = [];
    const seen = new Set<string>();

    for (const c of myCases) {
      if (!seen.has(c.grievance_id)) {
        seen.add(c.grievance_id);
        pool.push({
          id: c.grievance_id,
          label: `${c.subcategory} • ${c.status}`,
          source: "My Case",
        });
      }
    }
    for (const rid of recentIds) {
      if (!seen.has(rid)) {
        seen.add(rid);
        pool.push({ id: rid, label: "Recently searched", source: "Recent" });
      }
    }
    for (const s of SAMPLE_IDS) {
      if (!seen.has(s.id)) {
        seen.add(s.id);
        pool.push({ id: s.id, label: s.hint, source: "Demo Sample" });
      }
    }

    if (!query) return pool.slice(0, 5);
    return pool
      .filter(
        (item) =>
          item.id.includes(query) ||
          item.label.toUpperCase().includes(query)
      )
      .slice(0, 6);
  }, [trackId, myCases, recentIds]);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    let clean = trackId.trim().toUpperCase().replace(/\s+/g, "-");
    if (!clean) {
      setValidationError(t.trackSearchValidationEmpty);
      return;
    }
    if (/^\d+$/.test(clean)) {
      clean = `GRV-${clean.padStart(5, "0")}`;
    } else if (/^GRV\d+$/.test(clean)) {
      clean = `GRV-${clean.slice(3).padStart(5, "0")}`;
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
      className="bg-white rounded-xl border border-[#E2E8F0] p-5 sm:p-6 shadow-[0_1px_2px_rgba(20,43,73,0.04)] space-y-5 no-print"
    >
      <div>
        <h2 className="text-lg sm:text-xl font-bold text-[#172B4D]">{t.trackTitle}</h2>
        <p className="text-xs sm:text-sm text-[#64748B] mt-1">{t.trackSubtitle}</p>
      </div>

      <form onSubmit={handleSubmit} className="relative" noValidate>
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search
              className="w-5 h-5 text-[#64748B] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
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
              placeholder={t.trackPlaceholder}
              aria-label={t.trackTitle}
              aria-invalid={Boolean(validationError || trackError)}
              className={`w-full rounded-xl border pl-12 pr-10 py-3.5 text-sm sm:text-base font-medium text-[#172B4D] placeholder:text-slate-400 transition-all focus:bg-white focus:ring-4 focus:outline-none ${
                validationError || trackError
                  ? "border-rose-400 bg-rose-50/40 focus:border-rose-600 focus:ring-rose-500/10"
                  : "border-[#E2E8F0] bg-[#F8FAFC] focus:border-[#2563EB] focus:ring-[#2563EB]/10"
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
                className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-[#64748B] hover:text-[#172B4D] hover:bg-slate-100 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            )}

            {focused && suggestions.length > 0 && (
              <div
                role="listbox"
                aria-label="Complaint ID suggestions"
                className="absolute left-0 right-0 top-full mt-2 z-30 rounded-xl bg-white border border-[#E2E8F0] shadow-lg overflow-hidden animate-fade-slide-up"
              >
                <div className="px-3.5 py-2 bg-slate-50 border-b border-[#E2E8F0] text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                  Suggestions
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
                      className="w-full px-4 py-2.5 text-left hover:bg-slate-50 flex items-center justify-between gap-3 transition-colors cursor-pointer"
                    >
                      <div className="min-w-0">
                        <span className="font-mono font-bold text-xs text-[#142B49]">{s.id}</span>
                        <span className="ml-2 text-xs text-[#64748B] truncate">{s.label}</span>
                      </div>
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-blue-50 text-[#2563EB] shrink-0">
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
            className="px-7 py-3.5 rounded-xl bg-[#142B49] hover:bg-[#1D3B63] text-white text-sm font-semibold shadow-[0_1px_2px_rgba(20,43,73,0.04)] transition-all inline-flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer shrink-0"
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
          className="rounded-xl bg-rose-50 border border-rose-200 text-rose-900 px-4 py-3 text-xs sm:text-sm flex items-start gap-2.5 animate-fade-slide-up"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-700" aria-hidden="true" />
          <div>
            <span className="font-semibold">{validationError ?? trackError}</span>
            {trackError && (
              <p className="text-xs text-rose-700 mt-0.5">
                Verify the Grievance ID (for example, GRV-00001) or choose from your submitted cases or synthetic demo samples below.
              </p>
            )}
          </div>
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-100 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 text-[#64748B] font-semibold">
            <Sparkles className="w-3.5 h-3.5 text-[#2563EB]" aria-hidden="true" />
            {t.sampleIdsLabel}:
          </span>
          {SAMPLE_IDS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setValidationError(null);
                onLookup(item.id);
              }}
              className={`px-2.5 py-1 rounded-md font-mono font-semibold border transition-all cursor-pointer ${
                trackId === item.id
                  ? "bg-[#142B49] text-white border-[#142B49]"
                  : "bg-blue-50 text-[#142B49] border-blue-200 hover:bg-blue-100"
              }`}
            >
              {item.id}
            </button>
          ))}
        </div>

        {recentIds.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 text-[#64748B] font-semibold">
              <Clock className="w-3.5 h-3.5" aria-hidden="true" />
              {t.recentSearchesLabel}:
            </span>
            {recentIds.map((rid) => (
              <button
                key={rid}
                type="button"
                onClick={() => {
                  setValidationError(null);
                  onLookup(rid);
                }}
                className="px-2.5 py-1 rounded-md bg-slate-100 hover:bg-slate-200 text-[#172B4D] font-mono font-semibold border border-[#E2E8F0] transition-colors cursor-pointer"
              >
                {rid}
              </button>
            ))}
            <button
              type="button"
              onClick={onClearRecent}
              className="text-[11px] text-[#64748B] hover:text-rose-700 underline cursor-pointer"
            >
              Clear
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
