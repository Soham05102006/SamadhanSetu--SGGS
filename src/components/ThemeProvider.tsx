"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";

export type AppTheme = "light" | "dark";

export const APP_THEME_STORAGE_KEY = "samadhansetu_theme";
const OFFICER_THEME_STORAGE_KEY = "samadhan_officer_theme";
const THEME_EVENT = "samadhansetu-theme-change";
const OFFICER_THEME_EVENT = "samadhan-officer-theme-change";

interface ThemeContextValue {
  theme: AppTheme;
  mounted: boolean;
  setTheme: (next: AppTheme) => void;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function isOfficerPathname(pathname: string): boolean {
  return /^\/(admin|staff)(\/|$)/.test(pathname);
}

function readStoredTheme(): AppTheme {
  if (typeof window === "undefined") return "light";
  try {
    const val = window.localStorage.getItem(APP_THEME_STORAGE_KEY);
    if (val === "dark" || val === "light") return val;
    // Fallback to officer theme if already set by an existing user
    if (window.localStorage.getItem(OFFICER_THEME_STORAGE_KEY) === "dark") {
      return "dark";
    }
    return "light";
  } catch {
    return "light";
  }
}

function applyDocumentTheme(next: AppTheme) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  if (next === "dark") {
    root.dataset.theme = "dark";
    root.style.colorScheme = "dark";
    if (isOfficerPathname(window.location.pathname)) {
      root.dataset.officerTheme = "dark";
    }
  } else {
    delete root.dataset.theme;
    root.style.colorScheme = "light";
    if (isOfficerPathname(window.location.pathname)) {
      delete root.dataset.officerTheme;
    }
  }
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<AppTheme>("light");
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const initial = readStoredTheme();
    setThemeState(initial);
    applyDocumentTheme(initial);
    setMounted(true);

    const syncFromStorage = () => {
      const latest = readStoredTheme();
      setThemeState(latest);
      applyDocumentTheme(latest);
    };

    const syncFromOfficer = () => {
      try {
        const officerVal = window.localStorage.getItem(OFFICER_THEME_STORAGE_KEY);
        if (officerVal === "dark" || officerVal === "light") {
          window.localStorage.setItem(APP_THEME_STORAGE_KEY, officerVal);
          setThemeState(officerVal);
          applyDocumentTheme(officerVal);
        }
      } catch {
        // Ignore storage errors
      }
    };

    window.addEventListener("storage", syncFromStorage);
    window.addEventListener(THEME_EVENT, syncFromStorage);
    window.addEventListener(OFFICER_THEME_EVENT, syncFromOfficer);
    return () => {
      window.removeEventListener("storage", syncFromStorage);
      window.removeEventListener(THEME_EVENT, syncFromStorage);
      window.removeEventListener(OFFICER_THEME_EVENT, syncFromOfficer);
    };
  }, []);

  const setTheme = useCallback((next: AppTheme) => {
    setThemeState(next);
    applyDocumentTheme(next);
    try {
      window.localStorage.setItem(APP_THEME_STORAGE_KEY, next);
      window.localStorage.setItem(OFFICER_THEME_STORAGE_KEY, next);
      window.dispatchEvent(new Event(THEME_EVENT));
      window.dispatchEvent(new Event(OFFICER_THEME_EVENT));
    } catch {
      // Ignore storage access errors
    }
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeState((prev) => {
      const next: AppTheme = prev === "dark" ? "light" : "dark";
      applyDocumentTheme(next);
      try {
        window.localStorage.setItem(APP_THEME_STORAGE_KEY, next);
        window.localStorage.setItem(OFFICER_THEME_STORAGE_KEY, next);
        window.dispatchEvent(new Event(THEME_EVENT));
        window.dispatchEvent(new Event(OFFICER_THEME_EVENT));
      } catch {
        // Ignore storage access errors
      }
      return next;
    });
  }, []);

  return (
    <ThemeContext.Provider value={{ theme, mounted, setTheme, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useAppTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    return {
      theme: "light",
      mounted: false,
      setTheme: () => {},
      toggleTheme: () => {},
    };
  }
  return ctx;
}
