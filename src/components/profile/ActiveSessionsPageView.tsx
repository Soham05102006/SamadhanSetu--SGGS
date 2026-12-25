"use client";

import React, { useCallback, useEffect, useState } from "react";
import { ActiveSessionsCard } from "@/components/profile/ActiveSessionsCard";
import type { StaffProfileSessionRecord } from "@/lib/types";

export function ActiveSessionsPageView({ readOnly = false }: { readOnly?: boolean }) {
  const [sessions, setSessions] = useState<StaffProfileSessionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const loadSessions = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/profile/sessions", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setSessions(data.sessions ?? []);
      } else {
        const data = await res.json().catch(() => ({}));
        setNotice({ type: "err", text: data.error ?? "Failed to load active sessions." });
      }
    } catch {
      setNotice({ type: "err", text: "Network error loading active sessions." });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSessions();
  }, [loadSessions]);

  async function handleRevokeOne(sessionId: string) {
    setNotice(null);
    const res = await fetch(`/api/profile/sessions?sessionId=${encodeURIComponent(sessionId)}`, {
      method: "DELETE",
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setNotice({ type: "err", text: data.error ?? "Failed to revoke session." });
      return;
    }
    setNotice({ type: "ok", text: "Session revoked." });
    if (Array.isArray(data.sessions)) {
      setSessions(data.sessions);
    } else {
      await loadSessions();
    }
  }

  async function handleRevokeAllOthers() {
    setNotice(null);
    const res = await fetch("/api/profile/sessions", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "ALL_OTHERS" }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setNotice({ type: "err", text: data.error ?? "Failed to sign out of other sessions." });
      return;
    }
    setNotice({
      type: "ok",
      text:
        typeof data.revokedCount === "number"
          ? `Signed out of ${data.revokedCount} other session(s).`
          : "Signed out of all other sessions.",
    });
    if (Array.isArray(data.sessions)) {
      setSessions(data.sessions);
    } else {
      await loadSessions();
    }
  }

  if (loading) {
    return (
      <div className="bg-white rounded-xl border border-[#E2E8F0] p-6 animate-pulse space-y-3">
        <div className="h-5 w-48 bg-slate-200 rounded" />
        <div className="h-16 bg-slate-100 rounded" />
      </div>
    );
  }

  return (
    <div className="space-y-4 max-w-5xl w-full mx-auto">
      {notice && (
        <div
          className={`px-4 py-2.5 rounded-lg border text-xs font-semibold ${
            notice.type === "err"
              ? "bg-red-50 border-red-200 text-red-800"
              : "bg-emerald-50 border-emerald-200 text-emerald-800"
          }`}
        >
          {notice.text}
        </div>
      )}
      <ActiveSessionsCard
        sessions={sessions}
        readOnly={readOnly}
        labels={{
          sessionsTitle: "Active Sessions",
          sessionsSubtitle: "Monitor active devices signed into your account and revoke unfamiliar sessions.",
          currentSessionBadge: "Current Session",
          signOutOthers: "Sign Out Other Devices",
          revokeSession: "Revoke",
          noOtherSessions: "No other active sessions found.",
        }}
        onRevokeOne={handleRevokeOne}
        onRevokeAllOthers={handleRevokeAllOthers}
      />
    </div>
  );
}
