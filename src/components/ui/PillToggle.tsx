"use client";

import React from "react";

interface PillToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  ariaLabel: string;
  label?: string;
  className?: string;
}

/** Accessible pill-shaped binary switch with smooth thumb glide and subtle press squash. */
export function PillToggle({
  checked,
  onChange,
  disabled = false,
  ariaLabel,
  label,
  className = "",
}: PillToggleProps) {
  return (
    <label
      className={`inline-flex items-center gap-2 select-none ${
        disabled ? "opacity-50 cursor-not-allowed" : "cursor-pointer"
      } ${className}`}
    >
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={() => {
          if (!disabled) onChange(!checked);
        }}
        className={`group relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:ring-offset-1 ${
          checked
            ? "bg-[#173B5E] border-[#173B5E]"
            : "bg-slate-200 border-slate-300 hover:bg-slate-300"
        } ${disabled ? "cursor-not-allowed" : "cursor-pointer"}`}
      >
        <span
          aria-hidden="true"
          className={`pointer-events-none inline-block h-3.5 w-3.5 rounded-full bg-white shadow-xs transition-all duration-200 group-active:w-4 ${
            checked ? "translate-x-[18px] group-active:translate-x-[15px]" : "translate-x-0.5"
          }`}
        />
      </button>
      {label ? <span className="text-xs text-[#172033]">{label}</span> : null}
    </label>
  );
}
