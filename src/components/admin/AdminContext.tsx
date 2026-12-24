"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, X } from "lucide-react";
import { OfficerThemeProvider } from "@/components/officer/OfficerThemeContext";
import { cachedFetchJson } from "@/lib/client-cache";
import type { LangCode } from "@/lib/i18n";
import type {
  CategoryRecord,
  DepartmentRecord,
  SessionContext,
  UserAccountRecord,
} from "@/lib/types";

export interface ToastItem {
  id: string;
  type: "ok" | "err";
  text: string;
}

export interface BadgeCounts {
  totalComplaints: number;
  openComplaints: number;
  overdueComplaints: number;
  quarantinedComplaints: number;
  pendingRequests: number;
  unreadMessages: number;
}

export interface AdminInitialBoot {
  session: SessionContext | null;
  accounts: UserAccountRecord[];
  departments: DepartmentRecord[];
  categories: CategoryRecord[];
  talukas: string[];
  badgeCounts: BadgeCounts | null;
}

interface AdminContextValue {
  booting: boolean;
  session: SessionContext | null;
  setSession: React.Dispatch<React.SetStateAction<SessionContext | null>>;
  accounts: UserAccountRecord[];
  setAccounts: React.Dispatch<React.SetStateAction<UserAccountRecord[]>>;
  departments: DepartmentRecord[];
  categories: CategoryRecord[];
  talukas: string[];
  badgeCounts: BadgeCounts | null;
  lang: LangCode;
  setLang: (lang: LangCode) => void;
  refreshMeta: () => Promise<void>;
  refreshBadgeCounts: () => Promise<void>;
  showToast: (type: "ok" | "err", text: string) => void;
}

const AdminContext = createContext<AdminContextValue | null>(null);

export function AdminProvider({
  children,
  initialData,
}: {
  children: React.ReactNode;
  initialData?: AdminInitialBoot;
}) {
  const [booting, setBooting] = useState(!initialData);
  const [session, setSession] = useState<SessionContext | null>(initialData?.session ?? null);
  const [accounts, setAccounts] = useState<UserAccountRecord[]>(initialData?.accounts ?? []);
  const [departments, setDepartments] = useState<DepartmentRecord[]>(initialData?.departments ?? []);
  const [categories, setCategories] = useState<CategoryRecord[]>(initialData?.categories ?? []);
  const [talukas, setTalukas] = useState<string[]>(initialData?.talukas ?? []);
  const [badgeCounts, setBadgeCounts] = useState<BadgeCounts | null>(
    initialData?.badgeCounts ?? null
  );
  const [lang, setLang] = useState<LangCode>("en");
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const showToast = useCallback((type: "ok" | "err", text: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, type, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const refreshBadgeCounts = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/badge", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setBadgeCounts({
          totalComplaints: Number(data.totalComplaints ?? 0),
          openComplaints: Number(data.openComplaints ?? 0),
          overdueComplaints: Number(data.overdueComplaints ?? 0),
          quarantinedComplaints: Number(data.quarantinedComplaints ?? 0),
          pendingRequests: Number(data.pendingRequests ?? 0),
          unreadMessages: Number(data.unreadMessages ?? 0),
        });
      }
    } catch {
      // ignore transient network errors
    }
  }, []);

  const refreshMeta = useCallback(async () => {
    try {
      const [meta, b] = await Promise.all([
        cachedFetchJson<{
          departments?: DepartmentRecord[];
          categories?: CategoryRecord[];
          talukas?: string[];
          accounts?: UserAccountRecord[];
          session?: SessionContext;
        }>("/api/meta", 60_000).catch(() => ({} as Record<string, undefined>)),
        cachedFetchJson<Partial<BadgeCounts>>("/api/admin/badge", 15_000).catch(() => null),
      ]);
      setDepartments(meta.departments ?? []);
      setCategories(meta.categories ?? []);
      setTalukas(meta.talukas ?? []);
      setAccounts(meta.accounts ?? []);
      const activeSess = (meta?.session as SessionContext | undefined) ?? null;
      setSession(activeSess);
      if (b && activeSess && activeSess.role !== "CITIZEN") {
        setBadgeCounts({
          totalComplaints: Number(b.totalComplaints ?? 0),
          openComplaints: Number(b.openComplaints ?? 0),
          overdueComplaints: Number(b.overdueComplaints ?? 0),
          quarantinedComplaints: Number(b.quarantinedComplaints ?? 0),
          pendingRequests: Number(b.pendingRequests ?? 0),
          unreadMessages: Number(b.unreadMessages ?? 0),
        });
      }
    } finally {
      setBooting(false);
    }
  }, []);

  useEffect(() => {
    if (!initialData) {
      void refreshMeta();
    } else {
      void refreshBadgeCounts();
    }
  }, [initialData, refreshMeta, refreshBadgeCounts]);

  // Live-refresh notification & badge counts on interval, tab focus, and custom events
  useEffect(() => {
    if (!session || session.role === "CITIZEN") return;
    const onFocusOrVisible = () => {
      if (document.visibilityState === "visible") {
        void refreshBadgeCounts();
      }
    };
    const onBadgeEvent = () => {
      void refreshBadgeCounts();
    };
    const timer = window.setInterval(onFocusOrVisible, 10_000);
    window.addEventListener("focus", onFocusOrVisible);
    document.addEventListener("visibilitychange", onFocusOrVisible);
    window.addEventListener("samadhan:badge-refresh", onBadgeEvent);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocusOrVisible);
      document.removeEventListener("visibilitychange", onFocusOrVisible);
      window.removeEventListener("samadhan:badge-refresh", onBadgeEvent);
    };
  }, [session, refreshBadgeCounts]);

  return (
    <OfficerThemeProvider>
      <AdminContext.Provider
        value={{
          booting,
          session,
          setSession,
          accounts,
          setAccounts,
          departments,
          categories,
          talukas,
          badgeCounts,
          lang,
          setLang,
          refreshMeta,
          refreshBadgeCounts,
          showToast,
        }}
      >
        {children}

        {/* Global Toast Notification Stack */}
        {toasts.length > 0 && (
          <div
            className="fixed bottom-4 right-4 z-[60] flex flex-col gap-2 max-w-sm w-full pointer-events-none px-4 sm:px-0"
            role="region"
            aria-label="Notifications"
            aria-live="polite"
          >
            {toasts.map((t) => (
              <div
                key={t.id}
                className={`pointer-events-auto rounded-lg border px-3.5 py-2.5 shadow-lg text-xs font-medium flex items-start gap-2.5 animate-fade-slide-up ${
                  t.type === "ok"
                    ? "bg-[#142B4A] border-[#2563EB] text-white"
                    : "bg-rose-950 border-rose-700 text-rose-50"
                }`}
              >
                {t.type === "ok" ? (
                  <CheckCircle2 className="w-4 h-4 text-[#5EEAD4] shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-rose-300 shrink-0 mt-0.5" />
                )}
                <span className="flex-1 leading-relaxed">{t.text}</span>
                <button
                  type="button"
                  onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}
                  aria-label="Dismiss notification"
                  className="text-white/70 hover:text-white shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </AdminContext.Provider>
    </OfficerThemeProvider>
  );
}

export function useAdminContext() {
  const ctx = useContext(AdminContext);
  if (!ctx) {
    throw new Error("useAdminContext must be used within AdminProvider");
  }
  return ctx;
}
