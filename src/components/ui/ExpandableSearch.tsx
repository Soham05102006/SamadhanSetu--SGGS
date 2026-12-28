"use client";

import React, { useEffect, useRef, useState } from "react";
import { Loader2, Search, X } from "lucide-react";

interface ExpandableSearchProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: (e: React.FormEvent) => void;
  onClear?: () => void;
  placeholder?: string;
  ariaLabel?: string;
  busy?: boolean;
}

/**
 * Compact search trigger that smoothly expands into a focused search field.
 */
export function ExpandableSearch({
  value,
  onChange,
  onSubmit,
  onClear,
  placeholder = "Search ID, officer, locality...",
  ariaLabel = "Search workspace",
  busy = false,
}: ExpandableSearchProps) {
  const [expanded, setExpanded] = useState(Boolean(value));
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (value) setExpanded(true);
  }, [value]);

  const handleOpen = () => {
    setExpanded(true);
    window.setTimeout(() => inputRef.current?.focus(), 20);
  };

  const handleCollapseOrClear = () => {
    if (value) {
      onClear?.();
      onChange("");
      inputRef.current?.focus();
    } else {
      setExpanded(false);
    }
  };

  if (!expanded) {
    return (
      <button
        type="button"
        onClick={handleOpen}
        aria-label={ariaLabel}
        title="Search"
        className="w-9 h-9 inline-flex items-center justify-center rounded-lg border border-slate-200 bg-[#F8FAFC] hover:bg-slate-100 text-[#142B4A] transition-all active:scale-95 cursor-pointer shrink-0"
      >
        <Search className="w-[18px] h-[18px]" aria-hidden="true" />
      </button>
    );
  }

  return (
    <form
      onSubmit={onSubmit}
      className="flex items-center gap-1.5 flex-1 sm:flex-none w-full sm:w-auto min-w-0 animate-fade-slide-up"
    >
      <div className="relative flex items-center flex-1 sm:flex-none min-w-0">
        <Search
          className="w-4 h-4 text-[#64748B] absolute left-2.5 pointer-events-none"
          aria-hidden="true"
        />
        <input
          ref={inputRef}
          type="text"
          aria-label={ariaLabel}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              if (!value) setExpanded(false);
              else handleCollapseOrClear();
            }
          }}
          placeholder={placeholder}
          className="h-9 pl-8 pr-7 rounded-lg border border-slate-300 bg-white text-xs text-[#172033] placeholder:text-[#64748B] w-full sm:w-56 md:w-64 min-w-0 transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-[#173B5E]/20 focus:border-[#173B5E]"
        />
        <button
          type="button"
          onClick={handleCollapseOrClear}
          aria-label={value ? "Clear search" : "Close search"}
          className="absolute right-2 p-0.5 rounded text-[#64748B] hover:text-[#172033] cursor-pointer"
        >
          <X className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>
      <button
        type="submit"
        disabled={busy}
        aria-label="Run search"
        title="Search"
        className="w-9 h-9 rounded-lg bg-[#173B5E] hover:bg-[#102D49] text-white disabled:opacity-60 transition-all active:scale-95 cursor-pointer inline-flex items-center justify-center shrink-0"
      >
        {busy ? (
          <Loader2 className="w-[18px] h-[18px] animate-spin" aria-hidden="true" />
        ) : (
          <Search className="w-[18px] h-[18px]" aria-hidden="true" />
        )}
      </button>
    </form>
  );
}
