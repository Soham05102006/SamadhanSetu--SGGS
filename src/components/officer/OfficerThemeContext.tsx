"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";

export type OfficerTheme = "light" | "dark";

export const OFFICER_THEME_STORAGE_KEY = "samadhan_officer_theme";
const OFFICER_THEME_EVENT = "samadhan-officer-theme-change";

interface OfficerThemeContextValue {
  theme: OfficerTheme;
  mounted: boolean;
  setTheme: (next: OfficerTheme) => void;
  toggleTheme: () => void;
}

const OfficerThemeContext = createContext<OfficerThemeContextValue | null>(null);

function isOfficerPathname(pathname: string): boolean {
  return /^\/(admin|staff)(\/|$)/.test(pathname);
}

function readStoredOfficerTheme(): OfficerTheme {
  if (typeof window === "undefined") return "light";
  try {
    return window.localStorage.getItem(OFFICER_THEME_STORAGE_KEY) === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

function applyDocumentOfficerTheme(next: OfficerTheme) {
  if (typeof document === "undefined") return;
  if (next === "dark") {
    document.documentElement.dataset.officerTheme = "dark";
  } else {
    delete document.documentElement.dataset.officerTheme;
  }
}

export function OfficerThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<OfficerTheme>("light");
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const initial = readStoredOfficerTheme();
    setThemeState(initial);
    applyDocumentOfficerTheme(initial);
    setMounted(true);

    const syncFromStorage = () => {
      const latest = readStoredOfficerTheme();
      setThemeState(latest);
      if (isOfficerPathname(window.location.pathname)) {
        applyDocumentOfficerTheme(latest);
      }
    };

    window.addEventListener("storage", syncFromStorage);
    window.addEventListener(OFFICER_THEME_EVENT, syncFromStorage);
    return () => {
      window.removeEventListener("storage", syncFromStorage);
      window.removeEventListener(OFFICER_THEME_EVENT, syncFromStorage);
      // Remove html attribute cleanly only if user left officer routes (never leak to Citizen Portal)
      queueMicrotask(() => {
        if (typeof window !== "undefined" && !isOfficerPathname(window.location.pathname)) {
          delete document.documentElement.dataset.officerTheme;
        }
      });
    };
  }, []);

  const setTheme = useCallback((next: OfficerTheme) => {
    setThemeState(next);
    applyDocumentOfficerTheme(next);
    try {
      window.localStorage.setItem(OFFICER_THEME_STORAGE_KEY, next);
      window.dispatchEvent(new Event(OFFICER_THEME_EVENT));
    } catch {
      // Ignore storage access errors
    }
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme(theme === "dark" ? "light" : "dark");
  }, [theme, setTheme]);

  return (
    <OfficerThemeContext.Provider value={{ theme, mounted, setTheme, toggleTheme }}>
      {children}
    </OfficerThemeContext.Provider>
  );
}

export function useOfficerTheme() {
  const ctx = useContext(OfficerThemeContext);
  if (!ctx) {
    return {
      theme: "light" as OfficerTheme,
      mounted: false,
      setTheme: () => {},
      toggleTheme: () => {},
    };
  }
  return ctx;
}
