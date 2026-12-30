"use client";

import { useCallback, useEffect, useState } from "react";
import type { LangCode } from "@/lib/i18n";

const LANG_STORAGE_KEY = "samadhansetu_lang_v3";
const LEGACY_LANG_STORAGE_KEYS = ["samadhansetu_lang", "samadhansetu_lang_v2"];
const LANG_EVENT = "samadhansetu:lang-change";

function isLangCode(value: string | null): value is LangCode {
  return value === "en" || value === "hi" || value === "mr";
}

export function usePortalLang(): [LangCode, (next: LangCode) => void] {
  const [lang, setLangState] = useState<LangCode>("mr");

  useEffect(() => {
    try {
      for (const oldKey of LEGACY_LANG_STORAGE_KEYS) {
        window.localStorage.removeItem(oldKey);
      }
      const saved = window.localStorage.getItem(LANG_STORAGE_KEY);
      if (isLangCode(saved)) {
        setLangState(saved);
        document.documentElement.lang = saved;
      } else {
        document.documentElement.lang = "mr";
      }
    } catch {
      // Ignore storage access errors
    }

    function handleCustomEvent(ev: Event) {
      const detail = (ev as CustomEvent<LangCode>).detail;
      if (isLangCode(detail)) {
        setLangState(detail);
      }
    }

    function handleStorageEvent(ev: StorageEvent) {
      if (ev.key === LANG_STORAGE_KEY && isLangCode(ev.newValue)) {
        setLangState(ev.newValue);
      }
    }

    window.addEventListener(LANG_EVENT, handleCustomEvent);
    window.addEventListener("storage", handleStorageEvent);
    return () => {
      window.removeEventListener(LANG_EVENT, handleCustomEvent);
      window.removeEventListener("storage", handleStorageEvent);
    };
  }, []);

  const setLang = useCallback((next: LangCode) => {
    setLangState(next);
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, next);
      document.documentElement.lang = next;
      window.dispatchEvent(new CustomEvent<LangCode>(LANG_EVENT, { detail: next }));
    } catch {
      // Ignore storage access errors
    }
  }, []);

  return [lang, setLang];
}

