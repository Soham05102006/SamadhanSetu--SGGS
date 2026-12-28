"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Clock,
  RefreshCw,
  ShieldAlert,
  TrendingUp,
} from "lucide-react";
import { IntakeResolvedChart, StatusDonutChart } from "@/components/ui/IntakeResolvedChart";
import { DEFAULT_SUPPORTED_CITIES } from "@/lib/locations";
import type { CategoryRecord, DepartmentRecord, SessionContext } from "@/lib/types";

interface ScopedAnalyticsPayload {
  ok: true;
  scope: string;
  granularity: "daily" | "weekly" | "monthly" | "yearly";
  overview: {
    total: number;
    pending: number;
    inProgress: number;
    resolved: number;
    closed: number;
    overdue: number;
    critical: number;
    reopened: number;
    escalated: number;
  };
  categoryBreakdown: Array<{
    category_id: string;
    category: string;
    subcategory: string;
    total: number;
    pending: number;
    resolved: number;
    pct: number;
    resolutionRatePct: number;
  }>;
  trends: Array<{ period: string; intake: number; resolved: number; breached: number }>;
  regionalStats: Array<{
    taluka: string;
    total: number;
    openCount: number;
    resolvedCount: number;
    breachedCount: number;
    highRiskCount: number;
  }>;
  localityBreakdown: Array<{
    locality: string;
    taluka: string;
    total: number;
    open_count: number;
  }>;
  officerWorkload: Array<{
    officerName: string;
    assigned: number;
    resolved: number;
    pending: number;
    avgDays: number;
  }>;
  slaSummary: {
    totalEvaluated: number;
    withinSla: number;
    breached: number;
    atRisk: number;
    avgResolutionDays: number;
    overallCompliancePct: number;
  };
}

export function StaffAnalyticsPanel({
  session,
  departments,
  categories,
  talukas,
}: {
  session: SessionContext;
  departments: DepartmentRecord[];
  categories: CategoryRecord[];
  talukas: string[];
}) {
  const isCatOfficer = session.role === "CATEGORY_OFFICER";
  const isDeptOfficer = session.role === "DEPT_OFFICER";

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<ScopedAnalyticsPayload | null>(null);

  const [granularity, setGranularity] = useState<"daily" | "weekly" | "monthly" | "yearly">("monthly");
  const [categoryId, setCategoryId] = useState("ALL");
  const [priority, setPriority] = useState("ALL");
  const [status, setStatus] = useState("ALL");
  const [slaStatus, setSlaStatus] = useState("ALL");
  const [city, setCity] = useState("ALL");
  const [taluka, setTaluka] = useState("ALL");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [datePreset, setDatePreset] = useState<"all" | "today" | "7d" | "30d" | "6m" | "year" | "custom">("all");

  function applyDatePreset(preset: "all" | "today" | "7d" | "30d" | "6m" | "year" | "custom") {
    setDatePreset(preset);
    if (preset === "custom") return;
    if (preset === "all") {
      setDateFrom("");
      setDateTo("");
      return;
    }
    const now = new Date();
    const fmt = (d: Date) => d.toISOString().slice(0, 10);
    setDateTo(fmt(now));
    if (preset === "today") {
      setDateFrom(fmt(now));
      setGranularity("daily");
    } else if (preset === "7d") {
      const start = new Date(now);
      start.setDate(start.getDate() - 7);
      setDateFrom(fmt(start));
      setGranularity("daily");
    } else if (preset === "30d") {
      const start = new Date(now);
      start.setDate(start.getDate() - 30);
      setDateFrom(fmt(start));
      setGranularity("weekly");
    } else if (preset === "6m") {
      const start = new Date(now);
      start.setMonth(start.getMonth() - 6);
      setDateFrom(fmt(start));
      setGranularity("monthly");
    } else if (preset === "year") {
      setDateFrom(`${now.getFullYear()}-01-01`);
      setGranularity("monthly");
    }
  }

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ granularity });
      if (categoryId !== "ALL") params.set("categoryId", categoryId);
      if (priority !== "ALL") params.set("priority", priority);
      if (status !== "ALL") params.set("status", status);
      if (slaStatus !== "ALL") params.set("slaStatus", slaStatus);
      if (city !== "ALL") params.set("city", city);
      if (taluka !== "ALL") params.set("taluka", taluka);
      if (dateFrom) params.set("dateFrom", dateFrom);
      if (dateTo) params.set("dateTo", dateTo);

      const res = await fetch(`/api/staff/analytics?${params.toString()}`, { cache: "no-store" });
      const json = (await res.json().catch(() => ({}))) as ScopedAnalyticsPayload & { error?: string };
      if (!res.ok) {
        throw new Error(json.error ?? "Failed to load role-scoped analytics.");
      }
      setData(json);
    } catch (e) {
      setData(null);
      setError(e instanceof Error ? e.message : "Failed to load role-scoped analytics.");
    } finally {
      setLoading(false);
    }
  }, [granularity, categoryId, priority, status, slaStatus, city, taluka, dateFrom, dateTo]);

  useEffect(() => {
    void loadAnalytics();
  }, [loadAnalytics]);

  const scopeTitle = isCatOfficer
    ? "Category Grievance Officer Analytics"
    : isDeptOfficer
      ? `Departmental Analytics (${departments[0]?.department_name || session.departmentIds?.join(", ") || "Department"})`
      : "Staff Analytics";

  const scopeSubtitle = isCatOfficer
    ? `Strictly scoped to your ${categories.length} assigned grievance category(ies).`
    : isDeptOfficer
      ? "Strictly scoped to complaints assigned to your department."
      : "Role-scoped operational analytics.";

  const maxTrend = Math.max(1, ...(data?.trends.map((t) => Math.max(t.intake, t.resolved)) ?? [1]));

  return (
    <div className="space-y-5">
      {/* Header & Filters */}
      <div className="bg-white rounded-xl border border-[#E2E8F0] p-4 sm:p-5 shadow-2xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-[#142B4A] flex items-center gap-2">
              <BarChart3 className="w-5 h-5 text-[#2563EB]" />
              {scopeTitle}
            </h2>
            <p className="text-xs text-[#64748B] mt-0.5">{scopeSubtitle}</p>
          </div>
          <div className="flex items-center gap-2">
            <select
              aria-label="Trend granularity"
              value={granularity}
              onChange={(e) => setGranularity(e.target.value as "daily" | "weekly" | "monthly" | "yearly")}
              className="h-9 rounded-lg border border-[#CBD5E1] bg-white px-3 text-xs font-semibold text-[#142B4A]"
            >
              <option value="daily">Daily Trends</option>
              <option value="weekly">Weekly Trends</option>
              <option value="monthly">Monthly Trends</option>
              <option value="yearly">Yearly Trends</option>
            </select>
            <button
              type="button"
              onClick={() => void loadAnalytics()}
              className="h-9 px-3 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] text-xs font-semibold text-[#142B4A] inline-flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              Refresh
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-2.5 text-xs">
          <select
            aria-label="Filter by assigned category"
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            className="w-full h-9 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 text-[#172B4D]"
          >
            <option value="ALL">All Scoped Categories ({categories.length})</option>
            {categories.map((c) => (
              <option key={c.category_id} value={c.category_id}>
                {c.category_id}: {c.subcategory}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by priority"
            value={priority}
            onChange={(e) => setPriority(e.target.value)}
            className="w-full h-9 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 text-[#172B4D]"
          >
            <option value="ALL">All Priorities</option>
            <option value="CRITICAL">CRITICAL</option>
            <option value="HIGH">HIGH</option>
            <option value="MEDIUM">MEDIUM</option>
            <option value="LOW">LOW</option>
          </select>

          <select
            aria-label="Filter by status"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="w-full h-9 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 text-[#172B4D]"
          >
            <option value="ALL">All Statuses</option>
            <option value="Submitted">Submitted</option>
            <option value="In Progress">In Progress</option>
            <option value="Grievance Officer Review">Grievance Officer Review</option>
            <option value="Needs Info">Needs Info</option>
            <option value="Disputed">Disputed</option>
            <option value="Reopened">Reopened</option>
            <option value="Resolved">Resolved</option>
            <option value="Closed">Closed</option>
          </select>

          <select
            aria-label="Filter by SLA status"
            value={slaStatus}
            onChange={(e) => setSlaStatus(e.target.value)}
            className="w-full h-9 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 text-[#172B4D]"
          >
            <option value="ALL">All SLA States</option>
            <option value="BREACHED">SLA Breached</option>
            <option value="AT_RISK">Approaching / At Risk</option>
            <option value="ON_TRACK">Within SLA</option>
          </select>

          <select
            aria-label="Filter by city"
            value={city}
            onChange={(e) => {
              setCity(e.target.value);
              setTaluka("ALL");
            }}
            className="w-full h-9 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 text-[#172B4D]"
          >
            <option value="ALL">All Cities</option>
            {DEFAULT_SUPPORTED_CITIES.map((c) => (
              <option key={c.city} value={c.city}>
                {c.city}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by taluka"
            value={taluka}
            onChange={(e) => setTaluka(e.target.value)}
            className="w-full h-9 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 text-[#172B4D]"
          >
            <option value="ALL">All Talukas</option>
            {(city === "ALL"
              ? talukas
              : DEFAULT_SUPPORTED_CITIES.find((c) => c.city === city)?.talukas ?? talukas
            )
              .slice()
              .sort((a, b) => a.localeCompare(b))
              .map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>

          <input
            type="date"
            aria-label="Date from"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="w-full h-9 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 text-[#172B4D]"
          />
          <input
            type="date"
            aria-label="Date to"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="w-full h-9 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 text-[#172B4D]"
          />
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">{error}</div>
      )}

      {loading && !data ? (
        <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="h-20 rounded-lg bg-white border border-slate-200 animate-pulse" />
          ))}
        </div>
      ) : data && (
        <>
          {/* Overview KPIs */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
            <div className="h-full bg-white rounded-lg border border-slate-200 p-3.5 flex flex-col justify-between">
              <div className="text-[11px] font-semibold text-[#64748B]">Total Scoped</div>
              <div className="text-2xl font-bold text-[#142B4A] mt-1 tabular-nums">{data.overview.total}</div>
            </div>
            <div className="h-full bg-white rounded-lg border border-amber-200 p-3.5 flex flex-col justify-between">
              <div className="text-[11px] font-semibold text-amber-800">Pending / Review</div>
              <div className="text-2xl font-bold text-amber-900 mt-1 tabular-nums">{data.overview.pending}</div>
            </div>
            <div className="h-full bg-white rounded-lg border border-blue-200 p-3.5 flex flex-col justify-between">
              <div className="text-[11px] font-semibold text-blue-800">In Progress</div>
              <div className="text-2xl font-bold text-blue-900 mt-1 tabular-nums">{data.overview.inProgress}</div>
            </div>
            <div className="h-full bg-white rounded-lg border border-emerald-200 p-3.5 flex flex-col justify-between">
              <div className="text-[11px] font-semibold text-emerald-800 flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" /> Resolved / Closed
              </div>
              <div className="text-2xl font-bold text-emerald-800 mt-1 tabular-nums">
                {data.overview.resolved + data.overview.closed}
              </div>
            </div>
            <div className="h-full bg-white rounded-lg border border-rose-200 p-3.5 flex flex-col justify-between">
              <div className="text-[11px] font-semibold text-rose-800 flex items-center gap-1">
                <AlertTriangle className="w-3.5 h-3.5" /> Overdue / Critical
              </div>
              <div className="text-2xl font-bold text-rose-800 mt-1 tabular-nums">
                {data.overview.overdue} / {data.overview.critical}
              </div>
            </div>
            <div className="h-full bg-white rounded-lg border border-teal-200 p-3.5 flex flex-col justify-between">
              <div className="text-[11px] font-semibold text-teal-800 flex items-center gap-1">
                <Clock className="w-3.5 h-3.5" /> SLA Compliance
              </div>
              <div className="text-2xl font-bold text-teal-900 mt-1 tabular-nums">
                {data.slaSummary.overallCompliancePct}%
              </div>
              <div className="text-[10px] text-[#64748B]">Avg {data.slaSummary.avgResolutionDays}d</div>
            </div>
          </div>

          {/* Quick Date Range Preset Pills */}
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            {(
              [
                { id: "today", label: "Today" },
                { id: "7d", label: "Last 7 Days" },
                { id: "30d", label: "Last 30 Days" },
                { id: "6m", label: "Last 6 Months" },
                { id: "year", label: "This Year" },
                { id: "all", label: "All Time" },
                { id: "custom", label: "Custom" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => applyDatePreset(opt.id)}
                className={`px-3 py-1.5 rounded-lg font-semibold transition cursor-pointer ${
                  datePreset === opt.id
                    ? "bg-[#2563EB] text-white"
                    : "bg-white text-[#334155] border border-[#E2E8F0] hover:bg-[#F1F5F9]"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Time Trends + Donut Status Distribution + SLA Summary */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
            <div className="xl:col-span-8 min-w-0 h-full">
              <IntakeResolvedChart trends={data.trends} granularity={granularity} />
            </div>

            <div className="xl:col-span-4 min-w-0 h-full bg-white rounded-xl border border-[#E2E8F0] p-4 flex flex-col justify-between space-y-4 text-xs shadow-2xs">
              <h3 className="text-sm font-bold text-[#0F172A] flex items-center gap-1.5">
                <ShieldAlert className="w-4 h-4 text-[#2563EB]" />
                Status Distribution &amp; SLA
              </h3>
              <StatusDonutChart
                loading={loading}
                error={error}
                segments={[
                  { label: "Resolved / Closed", value: data.overview.resolved + data.overview.closed, color: "#059669" },
                  { label: "In Progress", value: data.overview.inProgress, color: "#2563EB" },
                  { label: "Pending", value: data.overview.pending, color: "#F59E0B" },
                  { label: "Reopened", value: data.overview.reopened, color: "#7C3AED" },
                  { label: "Escalated", value: data.overview.escalated, color: "#DC2626" },
                ]}
              />
              <div className="space-y-1.5 pt-2 border-t border-[#E2E8F0]">
                <div className="flex justify-between p-2 rounded bg-emerald-50 text-emerald-900">
                  <span>Within SLA</span>
                  <strong>{data.slaSummary.withinSla}</strong>
                </div>
                <div className="flex justify-between p-2 rounded bg-rose-50 text-rose-900">
                  <span>SLA Breached</span>
                  <strong>{data.slaSummary.breached}</strong>
                </div>
                <div className="flex justify-between p-2 rounded bg-amber-50 text-amber-900">
                  <span>At Risk</span>
                  <strong>{data.slaSummary.atRisk}</strong>
                </div>
              </div>
              <div className="text-[11px] text-[#64748B]">
                Avg Resolution Time: <strong>{data.slaSummary.avgResolutionDays} days</strong>
              </div>
            </div>
          </div>

          {/* Category Breakdown + Taluka / Officer Tables */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 items-stretch">
            <div className="min-w-0 h-full bg-white rounded-xl border border-[#E2E8F0] overflow-hidden flex flex-col">
              <div className="px-4 py-3 bg-[#F8FAFC] border-b border-[#E2E8F0] text-sm font-bold text-[#142B4A]">
                Category Breakdown ({data.categoryBreakdown.length})
              </div>
              <div className="overflow-x-auto flex-1 max-h-80">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F8FAFC] text-[#64748B] border-b border-[#E2E8F0] sticky top-0">
                    <tr>
                      <th className="px-3 py-2">Category</th>
                      <th className="px-3 py-2 text-right">Total</th>
                      <th className="px-3 py-2 text-right">Share</th>
                      <th className="px-3 py-2 text-right">Pending</th>
                      <th className="px-3 py-2 text-right">Resolved</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.categoryBreakdown.map((c) => (
                      <tr key={c.category_id} className="hover:bg-slate-50">
                        <td className="px-3 py-2 font-medium text-[#172B4D]">
                          {c.category_id} • {c.subcategory}
                        </td>
                        <td className="px-3 py-2 text-right font-bold tabular-nums">{c.total}</td>
                        <td className="px-3 py-2 text-right tabular-nums text-[#64748B]">{c.pct}%</td>
                        <td className="px-3 py-2 text-right tabular-nums text-amber-700">{c.pending}</td>
                        <td className="px-3 py-2 text-right tabular-nums text-emerald-700">{c.resolved}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="min-w-0 h-full bg-white rounded-xl border border-[#E2E8F0] overflow-hidden flex flex-col">
              <div className="px-4 py-3 bg-[#F8FAFC] border-b border-[#E2E8F0] text-sm font-bold text-[#142B4A]">
                {isDeptOfficer && data.officerWorkload.length > 0
                  ? `Departmental Officer Workload (${data.officerWorkload.length})`
                  : `Taluka Distribution (${data.regionalStats.length})`}
              </div>
              <div className="overflow-x-auto flex-1 max-h-80">
                {isDeptOfficer && data.officerWorkload.length > 0 ? (
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#F8FAFC] text-[#64748B] border-b border-[#E2E8F0] sticky top-0">
                      <tr>
                        <th className="px-3 py-2">Officer / Team</th>
                        <th className="px-3 py-2 text-right">Assigned</th>
                        <th className="px-3 py-2 text-right">Pending</th>
                        <th className="px-3 py-2 text-right">Resolved</th>
                        <th className="px-3 py-2 text-right">Avg Days</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.officerWorkload.map((o) => (
                        <tr key={o.officerName} className="hover:bg-slate-50">
                          <td className="px-3 py-2 font-medium text-[#172B4D]">{o.officerName}</td>
                          <td className="px-3 py-2 text-right font-bold tabular-nums">{o.assigned}</td>
                          <td className="px-3 py-2 text-right text-amber-700 tabular-nums">{o.pending}</td>
                          <td className="px-3 py-2 text-right text-emerald-700 tabular-nums">{o.resolved}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{o.avgDays}d</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#F8FAFC] text-[#64748B] border-b border-[#E2E8F0] sticky top-0">
                      <tr>
                        <th className="px-3 py-2">Taluka</th>
                        <th className="px-3 py-2 text-right">Total</th>
                        <th className="px-3 py-2 text-right">Open</th>
                        <th className="px-3 py-2 text-right">Resolved</th>
                        <th className="px-3 py-2 text-right">Breached</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.regionalStats.map((r) => (
                        <tr key={r.taluka} className="hover:bg-slate-50">
                          <td className="px-3 py-2 font-medium text-[#172B4D]">{r.taluka}</td>
                          <td className="px-3 py-2 text-right font-bold tabular-nums">{r.total}</td>
                          <td className="px-3 py-2 text-right text-amber-700 tabular-nums">{r.openCount}</td>
                          <td className="px-3 py-2 text-right text-emerald-700 tabular-nums">{r.resolvedCount}</td>
                          <td className="px-3 py-2 text-right text-rose-700 tabular-nums">{r.breachedCount}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
