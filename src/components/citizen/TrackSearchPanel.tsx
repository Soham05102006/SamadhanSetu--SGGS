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
      className="bg-white rounded-2xl border border-[#cde4d8] p-5 sm:p-7 shadow-sm space-y-5 no-print"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h2 className="text-lg sm:text-xl font-bold text-[#102a1e]">{t.trackTitle}</h2>
          <p className="text-xs sm:text-sm text-[#527061] mt-1">{t.trackSubtitle}</p>
        </div>
      </div>

      {/* Search Form + Autocomplete Suggestions */}
      <form onSubmit={handleSubmit} className="relative" noValidate>
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search
              className="w-5 h-5 text-[#527061] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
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
              className={`w-full rounded-2xl border pl-12 pr-10 py-3.5 text-sm sm:text-base font-medium text-[#102a1e] placeholder:text-[#739182] transition-all focus:bg-white focus:ring-4 focus:outline-none ${
                validationError || trackError
                  ? "border-rose-400 bg-rose-50/40 focus:border-rose-600 focus:ring-rose-500/10"
                  : "border-[#cde4d8] bg-[#f8fcfa] focus:border-[#143d2b] focus:ring-emerald-600/10"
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
                className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-[#527061] hover:text-[#102a1e] hover:bg-[#e8f5ee] transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            )}

            {/* Suggestions Dropdown */}
            {focused && suggestions.length > 0 && (
              <div
                role="listbox"
                aria-label="Complaint ID suggestions"
                className="absolute left-0 right-0 top-full mt-2 z-30 rounded-2xl bg-white border border-[#cde4d8] shadow-lg overflow-hidden animate-fade-slide-up"
              >
                <div className="px-3.5 py-2 bg-[#f4f9f6] border-b border-[#e0efe7] text-[11px] font-semibold uppercase tracking-wider text-[#527061]">
                  Suggestions
                </div>
                <div className="divide-y divide-[#eef6f1] max-h-60 overflow-y-auto">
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
                      className="w-full px-4 py-2.5 text-left hover:bg-[#f4f9f6] flex items-center justify-between gap-3 transition-colors cursor-pointer"
                    >
                      <div className="min-w-0">
                        <span className="font-mono font-bold text-xs text-[#143d2b]">{s.id}</span>
                        <span className="ml-2 text-xs text-[#527061] truncate">{s.label}</span>
                      </div>
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#e8f5ee] text-[#143d2b] shrink-0">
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
            className="px-7 py-3.5 rounded-2xl bg-gradient-to-r from-[#143d2b] to-[#1e573e] hover:from-[#194b35] hover:to-[#24684a] text-white text-sm font-bold shadow-md shadow-emerald-950/15 hover:shadow-lg hover:-translate-y-0.5 transition-all duration-200 inline-flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer shrink-0"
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

      {/* Validation or Not-Found Alert */}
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

      {/* Recent Searches & Sample IDs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1 border-t border-[#eef6f1] text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 text-[#527061] font-semibold">
            <Sparkles className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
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
              className={`px-2.5 py-1 rounded-lg font-mono font-semibold border transition-all cursor-pointer ${
                trackId === item.id
                  ? "bg-[#143d2b] text-white border-[#143d2b]"
                  : "bg-[#e8f5ee] text-[#143d2b] border-[#cde4d8] hover:bg-[#d7ede1]"
              }`}
            >
              {item.id}
            </button>
          ))}
        </div>

        {recentIds.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 text-[#527061] font-semibold">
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
                className="px-2.5 py-1 rounded-lg bg-[#f4f9f6] hover:bg-[#e8f5ee] text-[#102a1e] font-mono font-semibold border border-[#cde4d8] transition-colors cursor-pointer"
              >
                {rid}
              </button>
            ))}
            <button
              type="button"
              onClick={onClearRecent}
              className="text-[11px] text-[#527061] hover:text-rose-700 underline cursor-pointer"
            >
              Clear
            </button>
          </div>
        )}
      </div>
    </section>
  );
}

