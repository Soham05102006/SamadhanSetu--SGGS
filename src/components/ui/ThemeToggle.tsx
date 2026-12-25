"use client";

import React from "react";
import { Moon, Sun } from "lucide-react";
import { useAppTheme } from "@/components/ThemeProvider";

interface ThemeToggleProps {
  variant?: "icon" | "segmented";
  minimal?: boolean;
  className?: string;
}

export function ThemeToggle({
  variant = "icon",
  minimal = false,
  className = "",
}: ThemeToggleProps) {
  const { theme, mounted, setTheme, toggleTheme } = useAppTheme();
  const isDark = mounted && theme === "dark";

  if (variant === "segmented") {
    return (
      <div
        role="group"
        aria-label="Color theme"
        className={`grid grid-cols-2 gap-1.5 bg-[#F4ECE2] p-1 rounded-xl theme-segmented ${className}`}
      >
        <button
          type="button"
          onClick={() => setTheme("light")}
          aria-pressed={!isDark}
          className={`min-h-[38px] px-2.5 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
            !isDark
              ? "bg-white text-[#C24A18] shadow-xs"
              : "text-[#5C524A] hover:text-[#15110E]"
          }`}
        >
          <Sun className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Light</span>
        </button>

        <button
          type="button"
          onClick={() => setTheme("dark")}
          aria-pressed={isDark}
          className={`min-h-[38px] px-2.5 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
            isDark
              ? "bg-[#1e2733] text-[#f8fafc] shadow-xs ring-1 ring-white/10"
              : "text-[#5C524A] hover:text-[#15110E]"
          }`}
        >
          <Moon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Dark</span>
        </button>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-pressed={isDark}
      aria-label={isDark ? "Switch to Light Mode" : "Switch to Dark Mode"}
      title={isDark ? "Light Mode (click to switch)" : "Dark Mode (click to switch)"}
      className={`h-9 w-9 inline-flex items-center justify-center rounded-lg transition-all cursor-pointer shrink-0 active:scale-95 ${
        minimal
          ? "text-[#4A4039] hover:text-[#C24A18] hover:bg-[#F5E8D9]/80"
          : "border border-[#E9DDD0] bg-[#FFFDFB] text-[#15110E] hover:border-[#C24A18] hover:text-[#C24A18]"
      } ${className}`}
    >
      {isDark ? (
        <Sun className="w-4 h-4 text-amber-400 transition-transform duration-200" aria-hidden="true" />
      ) : (
        <Moon className="w-4 h-4 transition-transform duration-200" aria-hidden="true" />
      )}
    </button>
  );
}
