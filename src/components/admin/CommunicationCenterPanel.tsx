"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Bell,
  CheckCircle2,
  Info,
  Mail,
  Megaphone,
  MessageSquare,
  RefreshCw,
  Send,
  ShieldAlert,
} from "lucide-react";
import { CommsPortalPanel } from "@/components/CommsPortalPanel";
import { EmailThreadsPanel } from "@/components/admin/EmailThreadsPanel";
import { useAdminContext } from "@/components/admin/AdminContext";
import { AnimatedBackground } from "@/components/core/animated-background";
import { EmptyStateCard } from "@/components/ui/DesignSystem";
import type { CommunicationDispatchRecord } from "@/lib/types";

interface IntegrationStatusItem {
  configured: boolean;
  label: string;
  detail: string;
}

interface RecipientPrefRow {
  user_id: string;
  full_name: string;
  role: string;
  account_status: string;
  preferences: {
    portal_inbox_enabled: boolean;
    email_enabled: boolean;
    whatsapp_enabled: boolean;
    sla_alerts_enabled: boolean;
    announcements_enabled: boolean;
  };
}

interface CommsApiPayload {
  ok: true;
  scope: "ADMIN" | "STAFF";
  integrationStatus: {
    portalInbox: IntegrationStatusItem;
    email: IntegrationStatusItem;
    whatsapp: IntegrationStatusItem;
  };
  dispatches: CommunicationDispatchRecord[];
  announcements: Array<Record<string, unknown>>;
  recipients: RecipientPrefRow[];
  policies: Record<string, string>;
}

const DELIVERY_STATUS_COLORS: Record<string, string> = {
  DELIVERED_IN_PORTAL: "bg-emerald-50 text-emerald-800 border-emerald-200",
  PUBLISHED: "bg-emerald-50 text-emerald-800 border-emerald-200",
  FAILED_NOT_CONFIGURED: "bg-rose-50 text-rose-800 border-rose-200",
  BLOCKED_OPT_OUT: "bg-amber-50 text-amber-800 border-amber-200",
  BLOCKED_POLICY: "bg-slate-100 text-slate-700 border-slate-300",
};

export function CommunicationCenterPanel() {
  const { session, accounts, showToast } = useAdminContext();
  const isAdmin = session?.role === "ADMIN";

  const [tab, setTab] = useState<"compose" | "email_threads" | "history" | "announcements" | "preferences" | "portal">(
    "compose"
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<CommsApiPayload | null>(null);

  // Compose state
  const [audienceType, setAudienceType] = useState<
    "ANNOUNCEMENT" | "CITIZEN" | "CATEGORY_OFFICER" | "DEPT_OFFICER" | "ALL_STAFF"
  >("ANNOUNCEMENT");
  const [recipientUserId, setRecipientUserId] = useState("");
  const [channel, setChannel] = useState<"PORTAL_INBOX" | "EMAIL" | "WHATSAPP">("PORTAL_INBOX");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [relatedGrievanceId, setRelatedGrievanceId] = useState("");
  const [sending, setSending] = useState(false);

  // History filters
  const [histChannel, setHistChannel] = useState("ALL");
  const [histStatus, setHistStatus] = useState("ALL");
  const [histSearch, setHistSearch] = useState("");
  const [prefSavingId, setPrefSavingId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/communications", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Unable to load communications data.");
      } else {
        setData(json as CommsApiPayload);
      }
    } catch {
      setError("Network error while loading communications center.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (session && session.role !== "CITIZEN") {
      void loadData();
    }
  }, [session, loadData]);

  const filteredRecipients = useMemo(() => {
    const list = data?.recipients ?? [];
    if (audienceType === "CITIZEN") return list.filter((u) => u.role === "CITIZEN");
    if (audienceType === "CATEGORY_OFFICER") return list.filter((u) => u.role === "CATEGORY_OFFICER");
    if (audienceType === "DEPT_OFFICER") return list.filter((u) => u.role === "DEPT_OFFICER");
    if (audienceType === "ALL_STAFF") return list.filter((u) => u.role !== "CITIZEN");
    return list.filter((u) => u.role !== "CITIZEN");
  }, [data?.recipients, audienceType]);

  const filteredDispatches = useMemo(() => {
    const q = histSearch.trim().toLowerCase();
    return (data?.dispatches ?? []).filter((d) => {
      if (histChannel !== "ALL" && d.channel !== histChannel) return false;
      if (histStatus !== "ALL" && d.delivery_status !== histStatus) return false;
      if (
        q &&
        !`${d.subject} ${d.body} ${d.recipient_label} ${d.audience_type} ${d.related_grievance_id ?? ""}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [data?.dispatches, histChannel, histStatus, histSearch]);

  async function handleDispatch(e: React.FormEvent) {
    e.preventDefault();
    if (!subject.trim() || !body.trim()) {
      showToast("err", "Subject and message body are required.");
      return;
    }
    setSending(true);
    try {
      const res = await fetch("/api/admin/communications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          audienceType,
          recipientUserId: recipientUserId || undefined,
          channel,
          subject: subject.trim(),
          body: body.trim(),
          relatedGrievanceId: relatedGrievanceId.trim() || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        showToast("err", json.error || "Dispatch failed.");
      } else {
        if (json.warning) {
          showToast("err", json.warning);
        } else {
          showToast("ok", `Recorded ${json.results?.length ?? 0} notification dispatch(es).`);
        }
        setSubject("");
        setBody("");
        setRelatedGrievanceId("");
        await loadData();
        setTab("history");
      }
    } catch {
      showToast("err", "Network error while sending communication.");
    } finally {
      setSending(false);
    }
  }

  async function handleQuickTogglePolicy(
    settingKey: "email_gateway_enabled" | "whatsapp_gateway_enabled",
    nextVal: boolean
  ) {
    const res = await fetch("/api/admin/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        settings: [{ setting_key: settingKey, setting_value: nextVal ? "true" : "false" }],
      }),
    });
    if (res.ok) {
      showToast(
        "ok",
        `${settingKey === "email_gateway_enabled" ? "Email Gateway" : "WhatsApp Gateway"} ${nextVal ? "enabled" : "disabled"}.`
      );
      await loadData();
    } else {
      showToast("err", "Unable to update gateway policy.");
    }
  }

  async function handleTogglePreference(
    userId: string,
    key: keyof RecipientPrefRow["preferences"],
    currentPrefs: RecipientPrefRow["preferences"]
  ) {
    setPrefSavingId(userId);
    try {
      const updated = {
        ...currentPrefs,
        [key]: !currentPrefs[key],
      };
      const res = await fetch("/api/admin/communications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId,
          ...updated,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        showToast("err", json.error || "Unable to update notification preference.");
      } else {
        showToast("ok", "Notification preference updated.");
        await loadData();
      }
    } catch {
      showToast("err", "Network error saving notification preference.");
    } finally {
      setPrefSavingId(null);
    }
  }

  if (!session) return null;

  if (!isAdmin) {
    return (
      <div className="space-y-5">
        <div className="bg-white rounded-lg border border-[#E2E8F0] p-5 shadow-sm">
          <h1 className="text-xl font-bold text-[#142B4A]">Communication &amp; Announcements</h1>
          <p className="text-xs text-[#64748B] mt-1">
            View portal messages, system announcements, and manage your personal notification preferences.
          </p>
        </div>

        {data?.recipients && data.recipients.length > 0 && (
          <div className="bg-white rounded-lg border border-[#E2E8F0] p-5 shadow-sm space-y-3">
            <h2 className="text-sm font-bold text-[#142B4A]">My Notification Channel Preferences</h2>
            {data.recipients.map((u) => (
              <div key={u.user_id} className="flex flex-wrap items-center gap-4 text-xs">
                {(
                  [
                    ["portal_inbox_enabled", "Portal Inbox"],
                    ["email_enabled", "Email"],
                    ["whatsapp_enabled", "WhatsApp"],
                    ["sla_alerts_enabled", "SLA Alerts"],
                    ["announcements_enabled", "Announcements"],
                  ] as const
                ).map(([k, label]) => (
                  <label key={k} className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={u.preferences[k]}
                      disabled={prefSavingId === u.user_id}
                      onChange={() => void handleTogglePreference(u.user_id, k, u.preferences)}
                    />
                    <span className="font-medium text-[#334155]">{label}</span>
                  </label>
                ))}
              </div>
            ))}
          </div>
        )}

        <CommsPortalPanel session={session} accounts={accounts} initialTab="communications" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="bg-white rounded-lg border border-[#E2E8F0] p-5 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#142B4A] flex items-center gap-2">
            <MessageSquare className="w-5 h-5 text-[#2563EB]" />
            Centralized Communication Management
          </h1>
          <p className="text-xs text-[#64748B] mt-1">
            Dispatch portal notifications, publish announcements, inspect delivery statuses, and enforce user channel opt-outs.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadData()}
          className="h-9 inline-flex items-center gap-1.5 px-3.5 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] text-xs font-semibold text-[#142B4A] cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      {/* Integration & Policy Status Cards */}
      {data && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[
            data.integrationStatus.portalInbox,
            data.integrationStatus.email,
            data.integrationStatus.whatsapp,
          ].map((item) => (
            <div
              key={item.label}
              className="bg-white rounded-lg border border-[#E2E8F0] p-4 shadow-sm flex flex-col justify-between gap-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#142B4A]">{item.label}</span>
                <span
                  className={`px-2 py-0.5 rounded-[4px] text-[10px] font-bold border ${
                    item.configured
                      ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                      : "bg-amber-50 text-amber-800 border-amber-200"
                  }`}
                >
                  {item.configured ? "OPERATIONAL" : "NOT CONFIGURED"}
                </span>
              </div>
              <p className="text-[11px] text-[#64748B] leading-relaxed">{item.detail}</p>
            </div>
          ))}
        </div>
      )}

      {data && (
        <div className="rounded-lg bg-[#F0FDFA] border border-teal-200 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-[#142B4A]">
          <div className="flex flex-wrap items-center gap-3">
            <Info className="w-4 h-4 shrink-0 text-[#0D9488]" />
            <span>
              <strong>Active Communication Policies:</strong> Portal Inbox=
              <strong>{data.policies.portal_inbox_notifications ?? "true"}</strong>
            </span>
            <button
              type="button"
              onClick={() =>
                void handleQuickTogglePolicy(
                  "email_gateway_enabled",
                  data.policies.email_gateway_enabled !== "true"
                )
              }
              className={`px-2.5 py-1 rounded-md border text-[11px] font-semibold cursor-pointer ${
                data.policies.email_gateway_enabled === "true"
                  ? "bg-emerald-50 border-emerald-300 text-emerald-800"
                  : "bg-white border-slate-300 text-slate-700"
              }`}
            >
              Email Gateway: {data.policies.email_gateway_enabled === "true" ? "ON" : "OFF"}
            </button>
            <button
              type="button"
              onClick={() =>
                void handleQuickTogglePolicy(
                  "whatsapp_gateway_enabled",
                  data.policies.whatsapp_gateway_enabled !== "true"
                )
              }
              className={`px-2.5 py-1 rounded-md border text-[11px] font-semibold cursor-pointer ${
                data.policies.whatsapp_gateway_enabled === "true"
                  ? "bg-emerald-50 border-emerald-300 text-emerald-800"
                  : "bg-white border-slate-300 text-slate-700"
              }`}
            >
              WhatsApp Gateway: {data.policies.whatsapp_gateway_enabled === "true" ? "ON" : "OFF"}
            </button>
          </div>
          <Link
            href="/admin/audit-settings"
            className="font-semibold text-[#2563EB] underline hover:text-[#1D4ED8]"
          >
            Configure Policies in Settings
          </Link>
        </div>
      )}

      {error && (
        <div className="p-4 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-900">
          {error}
        </div>
      )}

      {/* Navigation Tabs */}
      <AnimatedBackground
        value={tab}
        onValueChange={(id) => {
          if (id) setTab(id as typeof tab);
        }}
        className="rounded-lg bg-[#142B4A]"
        transition={{ type: "spring", bounce: 0.2, duration: 0.3 }}
        wrapperClassName="relative flex flex-wrap gap-2"
      >
        {(
          [
            ["compose", "Send Notification / Announcement", Megaphone],
            ["email_threads", "Email Threads & Replies", Mail],
            ["history", `Delivery History (${data?.dispatches.length ?? 0})`, Mail],
            ["announcements", `Announcements (${data?.announcements.length ?? 0})`, Bell],
            ["preferences", `Notification Preferences (${data?.recipients.length ?? 0})`, CheckCircle2],
            ["portal", "Staff Direct Inbox", MessageSquare],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            data-id={id}
            className={`h-9 inline-flex items-center gap-1.5 px-3.5 rounded-lg text-xs font-semibold transition-colors duration-300 cursor-pointer ${
              tab === id
                ? "text-white"
                : "text-[#142B4A] border border-[#E2E8F0] hover:bg-[#F8FAFC]/60"
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
            {label}
          </button>
        ))}
      </AnimatedBackground>

      {tab === "compose" && (
        <form
          onSubmit={(e) => void handleDispatch(e)}
          className="w-full bg-white dark:bg-slate-900 rounded-lg border border-[#E2E8F0] dark:border-slate-700 p-6 sm:p-7 shadow-sm space-y-6"
        >
          <div className="flex items-center justify-between border-b border-[#E2E8F0] dark:border-slate-800 pb-4">
            <div className="space-y-1">
              <h2 className="text-[22px] leading-tight font-bold text-[#142B4A] dark:text-slate-100">
                Compose Dispatch
              </h2>
              <p className="text-[14.5px] text-[#64748B] dark:text-slate-400">
                Target citizens, grievance officers, department officers, or publish a system announcement.
              </p>
            </div>
          </div>

          {/* Row 1 – Recipient Configuration (3 balanced columns) */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <label className="block space-y-2">
              <span className="block text-[14px] font-semibold text-[#334155] dark:text-slate-200">
                Audience Type
              </span>
              <select
                value={audienceType}
                onChange={(e) => {
                  setAudienceType(e.target.value as typeof audienceType);
                  setRecipientUserId("");
                }}
                className="w-full h-11 px-3.5 rounded-md border border-[#CBD5E1] dark:border-slate-700 bg-white dark:bg-slate-800 text-[14.5px] text-[#172033] dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#142B4A]/20 dark:focus:ring-blue-500/30"
              >
                <option value="ANNOUNCEMENT">System Announcement (All Staff)</option>
                <option value="CITIZEN">Citizen Notification</option>
                <option value="CATEGORY_OFFICER">Grievance Officers</option>
                <option value="DEPT_OFFICER">Department Officers</option>
                <option value="ALL_STAFF">All Active Officers</option>
              </select>
            </label>

            <label className="block space-y-2">
              <span className="block text-[14px] font-semibold text-[#334155] dark:text-slate-200">
                Target Recipient
              </span>
              <select
                value={recipientUserId}
                onChange={(e) => setRecipientUserId(e.target.value)}
                className="w-full h-11 px-3.5 rounded-md border border-[#CBD5E1] dark:border-slate-700 bg-white dark:bg-slate-800 text-[14.5px] text-[#172033] dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#142B4A]/20 dark:focus:ring-blue-500/30"
              >
                <option value="">All active matching accounts ({filteredRecipients.length})</option>
                {filteredRecipients.map((u) => (
                  <option key={u.user_id} value={u.user_id}>
                    {u.full_name} ({u.role})
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-2">
              <span className="block text-[14px] font-semibold text-[#334155] dark:text-slate-200">
                Delivery Channel
              </span>
              <select
                value={channel}
                onChange={(e) => setChannel(e.target.value as typeof channel)}
                className="w-full h-11 px-3.5 rounded-md border border-[#CBD5E1] dark:border-slate-700 bg-white dark:bg-slate-800 text-[14.5px] text-[#172033] dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#142B4A]/20 dark:focus:ring-blue-500/30"
              >
                <option value="PORTAL_INBOX">Portal Inbox (Database)</option>
                <option value="EMAIL">Email (SMTP Gateway)</option>
                <option value="WHATSAPP">WhatsApp Business API</option>
              </select>
            </label>
          </div>

          {channel !== "PORTAL_INBOX" && (
            <div className="p-3.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-[14px] text-amber-900 dark:text-amber-200 flex items-start gap-2.5">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-1 text-amber-700 dark:text-amber-400" />
              <span>
                {channel === "EMAIL"
                  ? data?.integrationStatus.email.configured
                    ? "Email SMTP credentials are present, and gateway policy will be evaluated before queuing."
                    : "Email SMTP is NOT configured on this server. Dispatch attempts are honestly recorded as FAILED_NOT_CONFIGURED or BLOCKED_POLICY — delivery will never be faked."
                  : data?.integrationStatus.whatsapp.configured
                    ? "WhatsApp credentials are present, and gateway policy will be evaluated."
                    : "WhatsApp Business API is NOT configured on this server. Dispatch attempts are honestly recorded as FAILED_NOT_CONFIGURED or BLOCKED_POLICY — delivery will never be faked."}
              </span>
            </div>
          )}

          {/* Row 2 – Message Information (~65% Subject / ~35% Grievance ID) */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
            <label className="block md:col-span-8 space-y-2">
              <span className="block text-[14px] font-semibold text-[#334155] dark:text-slate-200">
                Subject
              </span>
              <input
                type="text"
                required
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="e.g., SLA Escalation Protocol Reminder / Complaint Update"
                className="w-full h-11 px-3.5 rounded-md border border-[#CBD5E1] dark:border-slate-700 bg-white dark:bg-slate-800 text-[14.5px] text-[#172033] dark:text-slate-100 placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#142B4A]/20 dark:focus:ring-blue-500/30"
              />
            </label>
            <label className="block md:col-span-4 space-y-2">
              <span className="block text-[14px] font-semibold text-[#334155] dark:text-slate-200">
                Related Grievance ID (Optional)
              </span>
              <input
                type="text"
                value={relatedGrievanceId}
                onChange={(e) => setRelatedGrievanceId(e.target.value)}
                placeholder="e.g., GRV-2026-0001"
                className="w-full h-11 px-3.5 rounded-md border border-[#CBD5E1] dark:border-slate-700 bg-white dark:bg-slate-800 text-[14.5px] text-[#172033] dark:text-slate-100 placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#142B4A]/20 dark:focus:ring-blue-500/30"
              />
            </label>
          </div>

          {/* Row 3 – Full-width Message Body */}
          <label className="block space-y-2">
            <span className="block text-[14px] font-semibold text-[#334155] dark:text-slate-200">
              Message Body
            </span>
            <textarea
              required
              rows={6}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Write official communication or citizen notification text..."
              className="w-full min-h-[165px] p-3.5 rounded-lg border border-[#CBD5E1] dark:border-slate-700 bg-white dark:bg-slate-800 text-[14.5px] leading-relaxed text-[#172033] dark:text-slate-100 placeholder:text-[#94A3B8] resize-y focus:outline-none focus:ring-2 focus:ring-[#142B4A]/20 dark:focus:ring-blue-500/30"
            />
          </label>

          {/* Row 4 – Action Area */}
          <div className="pt-3 border-t border-[#F1F5F9] dark:border-slate-800 flex justify-end">
            <button
              type="submit"
              disabled={sending}
              className="h-11 inline-flex items-center gap-2.5 px-6 rounded-md bg-[#142B4A] hover:bg-[#1D3B63] focus:outline-none focus:ring-2 focus:ring-[#142B4A]/40 disabled:opacity-60 text-white text-[14.5px] font-semibold transition-colors cursor-pointer"
            >
              <Send className="w-4 h-4" />
              {sending ? "Recording Dispatch..." : "Send Notification"}
            </button>
          </div>
        </form>
      )}

      {tab === "history" && (
        <div className="bg-white rounded-lg border border-[#E2E8F0] p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <input
              type="search"
              value={histSearch}
              onChange={(e) => setHistSearch(e.target.value)}
              placeholder="Search subject, recipient, grievance ID..."
              className="h-9 px-3 rounded-lg border border-[#CBD5E1] w-full sm:w-auto sm:min-w-[220px] sm:flex-1"
            />
            <select
              value={histChannel}
              onChange={(e) => setHistChannel(e.target.value)}
              className="h-9 px-3 rounded-lg border border-[#CBD5E1] bg-white"
            >
              <option value="ALL">All Channels</option>
              <option value="PORTAL_INBOX">Portal Inbox</option>
              <option value="EMAIL">Email</option>
              <option value="WHATSAPP">WhatsApp</option>
            </select>
            <select
              value={histStatus}
              onChange={(e) => setHistStatus(e.target.value)}
              className="h-9 px-3 rounded-lg border border-[#CBD5E1] bg-white"
            >
              <option value="ALL">All Delivery Statuses</option>
              <option value="DELIVERED_IN_PORTAL">Delivered in Portal</option>
              <option value="PUBLISHED">Published</option>
              <option value="FAILED_NOT_CONFIGURED">Failed (Not Configured)</option>
              <option value="BLOCKED_OPT_OUT">Blocked (Opt-Out)</option>
              <option value="BLOCKED_POLICY">Blocked (Policy)</option>
            </select>
          </div>

          {filteredDispatches.length === 0 ? (
            <EmptyStateCard
              icon={Mail}
              title="No dispatches found"
              description="Send a portal notification or adjust your delivery filters."
            />
          ) : (
            <div className="overflow-x-auto border border-[#E2E8F0] rounded-md">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F8FAFC] text-[#64748B] border-b border-[#E2E8F0]">
                  <tr>
                    <th className="p-3">Time</th>
                    <th className="p-3">Audience / Recipient</th>
                    <th className="p-3">Channel</th>
                    <th className="p-3">Subject &amp; Message</th>
                    <th className="p-3">Delivery Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {filteredDispatches.map((d) => (
                    <tr key={d.dispatch_id} className="hover:bg-[#F8FAFC]">
                      <td className="p-3 whitespace-nowrap text-[#64748B]">
                        <div>{new Date(d.created_at).toLocaleString("en-IN")}</div>
                        <div className="font-mono text-[10px]">{d.dispatch_id}</div>
                      </td>
                      <td className="p-3">
                        <div className="font-semibold text-[#142B4A]">{d.recipient_label}</div>
                        <div className="text-[11px] text-[#64748B]">
                          {d.audience_type}
                          {d.related_grievance_id ? ` • ${d.related_grievance_id}` : ""}
                        </div>
                      </td>
                      <td className="p-3 whitespace-nowrap">
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-[#142B4A] font-semibold">
                          {d.channel}
                        </span>
                      </td>
                      <td className="p-3 max-w-md">
                        <div className="font-semibold text-[#142B4A]">{d.subject}</div>
                        <div className="text-[#475569] line-clamp-2 mt-0.5">{d.body}</div>
                      </td>
                      <td className="p-3">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-[4px] text-[10px] font-bold border ${
                            DELIVERY_STATUS_COLORS[d.delivery_status] ??
                            "bg-slate-100 text-slate-700 border-slate-300"
                          }`}
                        >
                          {d.delivery_status}
                        </span>
                        <div className="text-[11px] text-[#64748B] mt-1">{d.status_detail}</div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === "announcements" && (
        <div className="bg-white rounded-lg border border-[#E2E8F0] p-5 shadow-sm space-y-3">
          <h2 className="text-sm font-bold text-[#142B4A]">Published System Announcements</h2>
          {(data?.announcements.length ?? 0) === 0 ? (
            <EmptyStateCard
              icon={Bell}
              title="No announcements yet"
              description="Use the Compose tab with Audience = System Announcement to broadcast platform notices."
            />
          ) : (
            <div className="divide-y divide-[#F1F5F9] border border-[#E2E8F0] rounded-lg">
              {data?.announcements.map((a) => (
                <div key={String(a.comm_id)} className="p-4 space-y-1 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-[#142B4A]">{String(a.subject)}</span>
                    <span className="text-[11px] text-[#64748B]">
                      {new Date(String(a.created_at)).toLocaleString("en-IN")} • {String(a.sender_name)}
                    </span>
                  </div>
                  <p className="text-[#334155] whitespace-pre-wrap">{String(a.body)}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "preferences" && (
        <div className="bg-white rounded-lg border border-[#E2E8F0] p-5 shadow-sm space-y-3">
          <div>
            <h2 className="text-sm font-bold text-[#142B4A]">User &amp; Officer Notification Preferences</h2>
            <p className="text-xs text-[#64748B]">
              Dispatches respect recipient opt-out choices before delivery. Toggle switches below update database preferences live.
            </p>
          </div>
          <div className="overflow-x-auto border border-[#E2E8F0] rounded-md">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8FAFC] text-[#64748B] border-b border-[#E2E8F0]">
                <tr>
                  <th className="p-3">Account</th>
                  <th className="p-3">Role</th>
                  <th className="p-3">Portal Inbox</th>
                  <th className="p-3">Email</th>
                  <th className="p-3">WhatsApp</th>
                  <th className="p-3">SLA Alerts</th>
                  <th className="p-3">Announcements</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {data?.recipients.map((u) => (
                  <tr key={u.user_id} className="hover:bg-[#F8FAFC]">
                    <td className="p-3">
                      <div className="font-semibold text-[#142B4A]">{u.full_name}</div>
                      <div className="font-mono text-[10px] text-[#64748B]">{u.user_id}</div>
                    </td>
                    <td className="p-3 text-[#475569]">{u.role}</td>
                    {(
                      [
                        "portal_inbox_enabled",
                        "email_enabled",
                        "whatsapp_enabled",
                        "sla_alerts_enabled",
                        "announcements_enabled",
                      ] as const
                    ).map((key) => (
                      <td key={key} className="p-3">
                        <input
                          type="checkbox"
                          aria-label={`${key} for ${u.full_name}`}
                          checked={u.preferences[key]}
                          disabled={prefSavingId === u.user_id}
                          onChange={() => void handleTogglePreference(u.user_id, key, u.preferences)}
                          className="w-4 h-4 accent-[#2563EB] cursor-pointer"
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "email_threads" && <EmailThreadsPanel onToast={showToast} />}

      {tab === "portal" && <CommsPortalPanel session={session} accounts={accounts} initialTab="communications" />}
    </div>
  );
}
