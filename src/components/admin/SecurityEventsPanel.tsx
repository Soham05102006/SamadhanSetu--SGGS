"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  ShieldX,
} from "lucide-react";
import { AnimatedNumber } from "@/components/core/animated-number";
import type { SecurityEventRecord } from "@/lib/security/security-types";

interface SecurityEventsResponse {
  totalEvents: number;
  blockedAttempts: number;
  flaggedForReview: number;
  byCategory: Array<{ category: string; count: number }>;
  bySeverity: Array<{ riskLevel: string; count: number }>;
  events: SecurityEventRecord[];
}

export function SecurityEventsPanel() {
  const [data, setData] = useState<SecurityEventsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadEvents = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/security-events", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to load security events.");
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load security events.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadEvents();
  }, [loadEvents]);

  if (loading && !data) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-24 rounded-2xl bg-white border border-[#E6D9C9]" />
          ))}
        </div>
        <div className="h-72 rounded-2xl bg-white border border-[#E6D9C9]" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="bg-[#FFFCF7] rounded-2xl border border-[#E6D9C9] p-5 shadow-2xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#FCEEE5] border border-[#F0C8B6] text-[#C65325] flex items-center justify-center shrink-0">
            <ShieldAlert className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-[#25221F]">
              AI Security Events &amp; Prompt Injection Defense
            </h1>
            <p className="text-xs text-[#6B615A] mt-0.5">
              Real-time monitoring of adversarial inputs, privilege escalation blocks, and human-review holds.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void loadEvents()}
          className="h-9 px-3.5 rounded-xl border border-[#E6D9C9] bg-white hover:bg-[#FDF8F3] text-xs font-semibold text-[#25221F] inline-flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 text-[#C65325] ${loading ? "animate-spin" : ""}`} />
          <span>Refresh</span>
        </button>
      </div>

      {error && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-xs text-rose-800">
          {error}
        </div>
      )}

      {data && (
        <>
          {/* KPI Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div className="rounded-2xl bg-gradient-to-br from-white to-[#FDF8F3] border border-[#E6D9C9] p-4 shadow-2xs">
              <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[#6B615A]">
                <span>Total Detected Events</span>
                <ShieldCheck className="w-4 h-4 text-[#C65325]" />
              </div>
              <div className="text-2xl font-bold text-[#25221F] mt-1.5 tabular-nums">
                <AnimatedNumber value={data.totalEvents} />
              </div>
            </div>

            <div className="rounded-2xl bg-gradient-to-br from-white to-[#FFF5F5] border border-rose-200 p-4 shadow-2xs">
              <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-rose-800">
                <span>Blocked Attempts</span>
                <ShieldX className="w-4 h-4 text-rose-700" />
              </div>
              <div className="text-2xl font-bold text-rose-900 mt-1.5 tabular-nums">
                <AnimatedNumber value={data.blockedAttempts} />
              </div>
            </div>

            <div className="rounded-2xl bg-gradient-to-br from-white to-[#FFFBEB] border border-amber-200 p-4 shadow-2xs">
              <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-amber-800">
                <span>Flagged for Human Review</span>
                <AlertTriangle className="w-4 h-4 text-amber-600" />
              </div>
              <div className="text-2xl font-bold text-amber-900 mt-1.5 tabular-nums">
                <AnimatedNumber value={data.flaggedForReview} />
              </div>
            </div>
          </div>

          {/* Category & Severity Breakdown */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white rounded-2xl border border-[#E6D9C9] p-4 shadow-2xs space-y-2.5">
              <h2 className="text-sm font-bold text-[#25221F]">Events by Attack Category</h2>
              {data.byCategory.length === 0 ? (
                <p className="text-xs text-[#6B615A]">No attack categories recorded yet.</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {data.byCategory.map((c) => (
                    <span
                      key={c.category}
                      className="px-2.5 py-1 rounded-lg bg-[#FDF8F3] border border-[#E6D9C9] text-xs font-medium text-[#25221F]"
                    >
                      {c.category}: <strong className="text-[#C65325]">{c.count}</strong>
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white rounded-2xl border border-[#E6D9C9] p-4 shadow-2xs space-y-2.5">
              <h2 className="text-sm font-bold text-[#25221F]">Events by Severity</h2>
              {data.bySeverity.length === 0 ? (
                <p className="text-xs text-[#6B615A]">No severity events recorded yet.</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {data.bySeverity.map((s) => (
                    <span
                      key={s.riskLevel}
                      className={`px-2.5 py-1 rounded-lg border text-xs font-semibold ${
                        s.riskLevel === "CRITICAL"
                          ? "bg-rose-50 text-rose-800 border-rose-200"
                          : s.riskLevel === "HIGH"
                            ? "bg-amber-50 text-amber-800 border-amber-200"
                            : "bg-slate-50 text-slate-700 border-slate-200"
                      }`}
                    >
                      {s.riskLevel}: {s.count}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Recent Events Table */}
          <div className="bg-white rounded-2xl border border-[#E6D9C9] shadow-2xs overflow-hidden">
            <div className="px-4 py-3.5 bg-[#FDF8F3] border-b border-[#E6D9C9] text-sm font-bold text-[#25221F]">
              Recent Security Events ({data.events.length})
            </div>
            {data.events.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#6B615A]">
                No security events recorded yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#FDF8F3] text-[#6B615A] border-b border-[#E6D9C9]">
                    <tr>
                      <th className="px-3.5 py-2.5">Event / Trace</th>
                      <th className="px-3.5 py-2.5">Agent</th>
                      <th className="px-3.5 py-2.5">Attack Category</th>
                      <th className="px-3.5 py-2.5">Risk</th>
                      <th className="px-3.5 py-2.5">Decision</th>
                      <th className="px-3.5 py-2.5">Blocked Action</th>
                      <th className="px-3.5 py-2.5">Grievance</th>
                      <th className="px-3.5 py-2.5">Timestamp</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F3ECE3]">
                    {data.events.map((ev) => (
                      <tr key={ev.eventId} className="hover:bg-[#FDF8F3]/70">
                        <td className="px-3.5 py-2.5 font-mono text-[11px]">
                          <div className="font-semibold text-[#25221F]">{ev.eventId}</div>
                          <div className="text-[#6B615A]">{ev.correlationId}</div>
                        </td>
                        <td className="px-3.5 py-2.5 font-medium text-[#25221F]">{ev.agentName}</td>
                        <td className="px-3.5 py-2.5 font-medium">{ev.attackCategory}</td>
                        <td className="px-3.5 py-2.5">
                          <span
                            className={`px-2 py-0.5 rounded text-[10.5px] font-semibold ${
                              ev.riskLevel === "CRITICAL"
                                ? "bg-rose-100 text-rose-800"
                                : ev.riskLevel === "HIGH"
                                  ? "bg-amber-100 text-amber-800"
                                  : "bg-slate-100 text-slate-700"
                            }`}
                          >
                            {ev.riskLevel}
                          </span>
                        </td>
                        <td className="px-3.5 py-2.5 font-semibold text-[#C65325]">
                          {ev.securityDecision}
                        </td>
                        <td className="px-3.5 py-2.5 text-[#45515C] max-w-xs truncate">
                          {ev.blockedAction || "—"}
                        </td>
                        <td className="px-3.5 py-2.5 font-mono text-[11px]">
                          {ev.grievanceId || "—"}
                        </td>
                        <td className="px-3.5 py-2.5 text-[11px] text-[#6B615A] whitespace-nowrap">
                          {new Date(ev.createdAt).toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
