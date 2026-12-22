"use client";

import React, { useCallback, useEffect, useState } from "react";
import { ActiveSessionsCard } from "@/components/profile/ActiveSessionsCard";
import type { StaffProfileSessionRecord } from "@/lib/types";

export function ActiveSessionsPageView({ readOnly = false }: { readOnly?: boolean }) {
  const [sessions, setSessions] = useState<StaffProfileSessionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);

  const loadSessions = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/profile/sessions", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setSessions(data.sessions ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSessions();
  }, [loadSessions]);

  async function handleRevokeOne(sessionId: string) {
    const res = await fetch("/api/profile/sessions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "REVOKE_ONE", sessionId }),
    });
    if (res.ok) {
      setMsg("Session revoked.");
      await loadSessions();
    }
  }

  async function handleRevokeAllOthers() {
    const res = await fetch("/api/profile/sessions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "REVOKE_OTHERS" }),
    });
    if (res.ok) {
      setMsg("Signed out of all other sessions.");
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
      {msg && (
        <div className="px-4 py-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800">
          {msg}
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
