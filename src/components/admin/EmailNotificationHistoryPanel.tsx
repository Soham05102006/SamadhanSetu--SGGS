"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Mail, RefreshCw } from "lucide-react";

interface NotificationLogItem {
  notification_id: string;
  grievance_id: string;
  recipient_email: string;
  language: string;
  event_type: string;
  subject: string;
  status: string;
  attempts: number;
  max_attempts: number;
  provider_message_id: string | null;
  failure_reason: string | null;
  triggered_at: string;
  sent_at: string | null;
}

export function EmailNotificationHistoryPanel() {
  const [items, setItems] = useState<NotificationLogItem[]>([]);
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [grievanceFilter, setGrievanceFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [retryingId, setRetryingId] = useState<string | null>(null);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (statusFilter !== "ALL") qs.set("status", statusFilter);
      if (grievanceFilter.trim()) qs.set("grievanceId", grievanceFilter.trim());
      const res = await fetch(`/api/admin/notifications?${qs.toString()}`, { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setItems(data.items ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [statusFilter, grievanceFilter]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  async function handleRetry(notificationId: string) {
    setRetryingId(notificationId);
    try {
      await fetch("/api/admin/notifications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "RETRY", notificationId }),
      });
      await loadHistory();
    } finally {
      setRetryingId(null);
    }
  }

  return (
    <section className="bg-white rounded-xl border border-[#E2E8F0] p-5 space-y-4 mt-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] pb-3">
        <div className="flex items-center gap-2">
          <Mail className="w-4 h-4 text-[#C24A18]" />
          <div>
            <h2 className="text-sm font-bold text-[#142B49]">
              Citizen Email Notification History ({items.length})
            </h2>
            <p className="text-xs text-[#64748B]">
              Asynchronous status-change notifications, delivery status, retry attempts, and failure reasons.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={grievanceFilter}
            onChange={(e) => setGrievanceFilter(e.target.value)}
            placeholder="Filter GRV-XXXXX..."
            className="h-8 px-2.5 rounded-lg border border-[#E2E8F0] text-xs"
          />
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-8 px-2.5 rounded-lg border border-[#E2E8F0] text-xs bg-white"
          >
            <option value="ALL">All Statuses</option>
            <option value="SENT">SENT</option>
            <option value="PENDING">PENDING</option>
            <option value="RETRY_SCHEDULED">RETRY_SCHEDULED</option>
            <option value="FAILED">FAILED</option>
            <option value="SKIPPED_NO_EMAIL">SKIPPED_NO_EMAIL</option>
          </select>
          <button
            type="button"
            onClick={() => void loadHistory()}
            className="h-8 px-3 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] hover:bg-[#F1F5F9] text-xs font-semibold text-[#142B49] inline-flex items-center gap-1"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
        </div>
      </div>

      {loading ? (
        <div className="h-24 rounded-lg bg-slate-100 animate-pulse" />
      ) : items.length === 0 ? (
        <div className="text-xs text-[#64748B] p-4 bg-[#F8FAFC] rounded-lg border border-[#E2E8F0]">
          No email notifications recorded matching your filter.
        </div>
      ) : (
        <div className="overflow-x-auto border border-[#E2E8F0] rounded-lg">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F8FAFC] text-[#64748B] border-b border-[#E2E8F0]">
              <tr>
                <th className="p-2.5">Grievance / Event</th>
                <th className="p-2.5">Citizen Email</th>
                <th className="p-2.5">Subject</th>
                <th className="p-2.5">Status / Attempts</th>
                <th className="p-2.5">Triggered / Failure</th>
                <th className="p-2.5">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9]">
              {items.map((item) => (
                <tr key={item.notification_id} className="bg-white">
                  <td className="p-2.5 font-mono">
                    <div className="font-bold text-[#142B49]">{item.grievance_id}</div>
                    <div className="text-[10px] text-[#64748B]">{item.event_type}</div>
                  </td>
                  <td className="p-2.5 text-[#334155]">{item.recipient_email}</td>
                  <td className="p-2.5 text-[#334155] max-w-xs truncate">{item.subject}</td>
                  <td className="p-2.5">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                        item.status === "SENT"
                          ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                          : item.status === "FAILED"
                            ? "bg-rose-50 text-rose-800 border border-rose-200"
                            : "bg-amber-50 text-amber-800 border border-amber-200"
                      }`}
                    >
                      {item.status} ({item.attempts}/{item.max_attempts})
                    </span>
                  </td>
                  <td className="p-2.5 text-[11px] text-[#64748B] max-w-xs">
                    <div>{new Date(item.triggered_at).toLocaleString()}</div>
                    {item.failure_reason && (
                      <div className="text-rose-700 truncate" title={item.failure_reason}>
                        {item.failure_reason}
                      </div>
                    )}
                  </td>
                  <td className="p-2.5">
                    {(item.status === "FAILED" || item.status === "RETRY_SCHEDULED") && (
                      <button
                        type="button"
                        disabled={retryingId === item.notification_id}
                        onClick={() => void handleRetry(item.notification_id)}
                        className="px-2.5 py-1 rounded bg-[#142B49] hover:bg-[#1D3B63] text-white text-[11px] font-semibold disabled:opacity-50"
                      >
                        {retryingId === item.notification_id ? "..." : "Retry"}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
