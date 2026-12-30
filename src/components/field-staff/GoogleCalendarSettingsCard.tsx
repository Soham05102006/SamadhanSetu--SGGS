"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  CalendarCheck,
  CheckCircle2,
  ExternalLink,
  Loader2,
  RefreshCw,
  Smartphone,
  Unlink,
} from "lucide-react";

interface GcalStatusResponse {
  oauthConfigured: boolean;
  connected: boolean;
  connectionStatus: "CONNECTED" | "REVOKED" | "EXPIRED" | "DISCONNECTED" | "NOT_CONNECTED";
  googleAccountEmail: string | null;
  calendarId: string;
  connectedAt: string | null;
  lastSyncedAt: string | null;
  revokedAt: string | null;
  lastError: string | null;
}

export function GoogleCalendarSettingsCard({
  onSynced,
}: {
  onSynced?: () => void | Promise<void>;
}) {
  const [status, setStatus] = useState<GcalStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const loadStatus = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/google-calendar/status", { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as GcalStatusResponse;
        setStatus(data);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStatus();
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const gcal = params.get("gcal");
      const reason = params.get("reason");
      if (gcal === "connected") {
        setNotice({
          type: "ok",
          text: "Google Calendar connected! Assigned tasks will now sync automatically to your calendar.",
        });
      } else if (gcal === "error") {
        setNotice({
          type: "err",
          text: `Google Calendar connection failed: ${reason || "authorization cancelled"}`,
        });
      }
    }
  }, [loadStatus]);

  async function handleSyncNow() {
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch("/api/google-calendar/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const json = await res.json();
      if (!res.ok) {
        setNotice({ type: "err", text: json.error || "Failed to sync tasks." });
      } else {
        setNotice({
          type: "ok",
          text: `Synced ${json.synced ?? 0} of ${json.total ?? 0} active tasks to Google Calendar.`,
        });
        await loadStatus();
        await onSynced?.();
      }
    } catch {
      setNotice({ type: "err", text: "Network error during Google Calendar sync." });
    } finally {
      setBusy(false);
    }
  }

  async function handleDisconnect() {
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch("/api/google-calendar/disconnect", { method: "POST" });
      if (res.ok) {
        setNotice({
          type: "ok",
          text: "Google Calendar disconnected. Portal tasks remain active in your dashboard.",
        });
        await loadStatus();
      } else {
        setNotice({ type: "err", text: "Unable to disconnect Google Calendar." });
      }
    } catch {
      setNotice({ type: "err", text: "Network error disconnecting Google Calendar." });
    } finally {
      setBusy(false);
    }
  }

  const isRevokedOrExpired =
    status?.connectionStatus === "REVOKED" || status?.connectionStatus === "EXPIRED";

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 space-y-3 shadow-2xs">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <CalendarCheck className="w-4 h-4 text-[#C65325]" />
            <h3 className="text-sm font-bold text-[#142B4A]">
              Google Calendar &amp; Mobile Reminders
            </h3>
            {loading ? (
              <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-[10.5px] font-semibold">
                Checking...
              </span>
            ) : status?.connected ? (
              <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10.5px] font-bold inline-flex items-center gap-1">
                <CheckCircle2 className="w-3 h-3" /> CONNECTED
              </span>
            ) : isRevokedOrExpired ? (
              <span className="px-2 py-0.5 rounded bg-rose-50 text-rose-800 border border-rose-200 text-[10.5px] font-bold inline-flex items-center gap-1">
                <AlertTriangle className="w-3 h-3" /> {status?.connectionStatus}
              </span>
            ) : (
              <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 text-[10.5px] font-bold">
                NOT CONNECTED
              </span>
            )}
          </div>
          <p className="text-xs text-[#64748B]">
            Connect your Google account so assigned field tasks appear automatically in your phone&apos;s Google Calendar with 1-day, 1-hour, and 10-minute reminders.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!status?.connected ? (
            <a
              href="/api/google-calendar/connect?returnTo=/field-staff"
              className="h-9 px-3.5 rounded-lg bg-[#C65325] hover:bg-[#AE451B] text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              {isRevokedOrExpired ? "Reconnect Google Calendar" : "Connect Google Calendar"}
            </a>
          ) : (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSyncNow()}
                className="h-9 px-3 rounded-lg bg-[#142B4A] hover:bg-[#1D3B63] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                Sync Tasks Now
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleDisconnect()}
                className="h-9 px-3 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Unlink className="w-3.5 h-3.5" />
                Disconnect
              </button>
            </>
          )}
        </div>
      </div>

      {notice && (
        <div
          className={`rounded-lg px-3 py-2 text-xs font-medium border ${
            notice.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : "bg-rose-50 border-rose-200 text-rose-900"
          }`}
        >
          {notice.text}
        </div>
      )}

      {!loading && status && !status.oauthConfigured && (
        <div className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-[11.5px] text-amber-900">
          <strong>Admin Setup Needed:</strong> Set <code>GOOGLE_CLIENT_ID</code> and{" "}
          <code>GOOGLE_CLIENT_SECRET</code> in server environment variables to enable Google OAuth.
        </div>
      )}

      {status?.connected && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-[11.5px] bg-slate-50 rounded-lg p-3 border border-slate-200">
          <div>
            <span className="text-slate-500 block">Connected Account</span>
            <strong className="text-[#142B4A]">{status.googleAccountEmail || "—"}</strong>
          </div>
          <div>
            <span className="text-slate-500 block">Last Synchronized</span>
            <strong className="text-[#142B4A]">
              {status.lastSyncedAt ? new Date(status.lastSyncedAt).toLocaleString() : "Not synced yet"}
            </strong>
          </div>
          <div className="flex items-start gap-1.5 text-slate-600">
            <Smartphone className="w-4 h-4 text-[#C65325] shrink-0 mt-0.5" />
            <span>
              Sign in with <strong>{status.googleAccountEmail}</strong> in the Google Calendar mobile app and allow notifications.
            </span>
          </div>
        </div>
      )}

      {status?.lastError && (
        <p className="text-[11px] text-rose-700">
          <strong>Last Sync Notice:</strong> {status.lastError}
        </p>
      )}
    </section>
  );
}
