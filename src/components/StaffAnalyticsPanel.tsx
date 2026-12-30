"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Clock,
  Layers,
  MapPin,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Users,
} from "lucide-react";
import { AnimatedBackground } from "@/components/core/animated-background";
import { AnimatedNumber } from "@/components/core/animated-number";
import { IntakeResolvedChart, StatusDonutChart } from "@/components/ui/IntakeResolvedChart";
import { useAutoRefreshOnDataChange } from "@/lib/client-cache";
import { DEFAULT_SUPPORTED_CITIES } from "@/lib/locations";
import type { CategoryRecord, DepartmentRecord, SessionContext } from "@/lib/types";

interface ScopedAnalyticsPayload {
  ok: true;
  lastUpdated?: string;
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

  useAutoRefreshOnDataChange(loadAnalytics, 30_000);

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
      <div className="bg-[#FFFCF7] rounded-2xl border border-[#E6D9C9] p-4 sm:p-5 shadow-2xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-[#25221F] flex items-center gap-2">
              <span className="w-8 h-8 rounded-xl bg-[#FCEEE5] border border-[#F0C8B6] text-[#C65325] flex items-center justify-center shrink-0">
                <BarChart3 className="w-4 h-4" />
              </span>
              <span>{scopeTitle}</span>
            </h2>
            <p className="text-xs text-[#6B615A] mt-0.5 pl-10">{scopeSubtitle}</p>
          </div>
          <div className="flex items-center gap-2">
            {data?.lastUpdated && (
              <span className="text-[11px] text-[#6B615A] mr-1">
                Updated {new Date(data.lastUpdated).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
              </span>
            )}
            <select
              aria-label="Trend granularity"
              value={granularity}
              onChange={(e) => setGranularity(e.target.value as "daily" | "weekly" | "monthly" | "yearly")}
              className="h-9 rounded-xl border border-[#E6D9C9] bg-white px-3 text-xs font-semibold text-[#25221F] focus:outline-none focus:border-[#C65325]"
            >
              <option value="daily">Daily Trends</option>
              <option value="weekly">Weekly Trends</option>
              <option value="monthly">Monthly Trends</option>
              <option value="yearly">Yearly Trends</option>
            </select>
            <button
              type="button"
              onClick={() => void loadAnalytics()}
              className="h-9 px-3.5 rounded-xl border border-[#E6D9C9] bg-white hover:bg-[#FDF8F3] text-xs font-semibold text-[#25221F] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-[#C65325] ${loading ? "animate-spin" : ""}`} />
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
          <button
            type="button"
            onClick={() => {
              setCategoryId("ALL");
              setPriority("ALL");
              setStatus("ALL");
              setSlaStatus("ALL");
              setCity("ALL");
              setTaluka("ALL");
              setDateFrom("");
              setDateTo("");
              setDatePreset("all");
            }}
            className="w-full h-9 rounded-lg border border-[#E6D9C9] bg-[#FAF5EE] hover:bg-[#F2E7DA] px-2.5 font-semibold text-[#25221F] cursor-pointer"
          >
            Reset Filters
          </button>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">{error}</div>
      )}

      {loading && !data ? (
        <div className="space-y-4 animate-pulse">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div key={i} className="h-24 rounded-2xl bg-white border border-[#E6D9C9]" />
            ))}
          </div>
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
            <div className="xl:col-span-8 h-72 rounded-2xl bg-white border border-[#E6D9C9]" />
            <div className="xl:col-span-4 h-72 rounded-2xl bg-white border border-[#E6D9C9]" />
          </div>
        </div>
      ) : data && (
        <>
          {/* Overview KPIs */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
            <div className="h-full rounded-2xl bg-gradient-to-br from-white to-[#F4F7FA] border border-slate-200 p-3.5 shadow-2xs hover:shadow-sm hover:-translate-y-0.5 transition-all flex flex-col justify-between">
              <div className="flex items-center justify-between gap-1 text-[11px] font-semibold text-[#64748B]">
                <span>Total Scoped</span>
                <Layers className="w-3.5 h-3.5 text-[#142B4A]" />
              </div>
              <div className="text-2xl font-bold text-[#142B4A] mt-2 tabular-nums">
                <AnimatedNumber value={data.overview.total} />
              </div>
            </div>

            <div className="h-full rounded-2xl bg-gradient-to-br from-white to-[#FFFBEB] border border-amber-200/80 p-3.5 shadow-2xs hover:shadow-sm hover:-translate-y-0.5 transition-all flex flex-col justify-between">
              <div className="flex items-center justify-between gap-1 text-[11px] font-semibold text-amber-800">
                <span>Pending / Review</span>
                <Clock className="w-3.5 h-3.5 text-amber-600" />
              </div>
              <div className="text-2xl font-bold text-amber-900 mt-2 tabular-nums">
                <AnimatedNumber value={data.overview.pending} />
              </div>
            </div>

            <div className="h-full rounded-2xl bg-gradient-to-br from-white to-[#EFF6FF] border border-blue-200/80 p-3.5 shadow-2xs hover:shadow-sm hover:-translate-y-0.5 transition-all flex flex-col justify-between">
              <div className="flex items-center justify-between gap-1 text-[11px] font-semibold text-blue-800">
                <span>In Progress</span>
                <Activity className="w-3.5 h-3.5 text-blue-600" />
              </div>
              <div className="text-2xl font-bold text-blue-900 mt-2 tabular-nums">
                <AnimatedNumber value={data.overview.inProgress} />
              </div>
            </div>

            <div className="h-full rounded-2xl bg-gradient-to-br from-white to-[#F2FAF6] border border-emerald-200/80 p-3.5 shadow-2xs hover:shadow-sm hover:-translate-y-0.5 transition-all flex flex-col justify-between">
              <div className="flex items-center justify-between gap-1 text-[11px] font-semibold text-emerald-800">
                <span>Resolved / Closed</span>
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
              </div>
              <div className="text-2xl font-bold text-emerald-800 mt-2 tabular-nums">
                <AnimatedNumber value={data.overview.resolved + data.overview.closed} />
              </div>
            </div>

            <div className="h-full rounded-2xl bg-gradient-to-br from-white to-[#FFF5F5] border border-rose-200/80 p-3.5 shadow-2xs hover:shadow-sm hover:-translate-y-0.5 transition-all flex flex-col justify-between">
              <div className="flex items-center justify-between gap-1 text-[11px] font-semibold text-rose-800">
                <span>Overdue / Critical</span>
                <AlertTriangle className="w-3.5 h-3.5 text-rose-600" />
              </div>
              <div className="text-2xl font-bold text-rose-800 mt-2 tabular-nums">
                <AnimatedNumber value={data.overview.overdue} /> /{" "}
                <AnimatedNumber value={data.overview.critical} />
              </div>
            </div>

            <div className="h-full rounded-2xl bg-gradient-to-br from-white to-[#FDF8F3] border border-[#E6D9C9] p-3.5 shadow-2xs hover:shadow-sm hover:-translate-y-0.5 transition-all flex flex-col justify-between">
              <div className="flex items-center justify-between gap-1 text-[11px] font-semibold text-[#A63D12]">
                <span>SLA Compliance</span>
                <ShieldCheck className="w-3.5 h-3.5 text-[#C65325]" />
              </div>
              <div className="text-2xl font-bold text-[#25221F] mt-2 tabular-nums">
                {data.slaSummary.overallCompliancePct}%
              </div>
              <div className="text-[10px] text-[#6B615A]">
                Avg {data.slaSummary.avgResolutionDays}d
              </div>
            </div>
          </div>

          {/* Quick Date Range Preset Pills */}
          <AnimatedBackground
            value={datePreset}
            onValueChange={(id) => {
              if (id) applyDatePreset(id as typeof datePreset);
            }}
            className="rounded-xl bg-[#C65325] shadow-2xs"
            transition={{ type: "spring", bounce: 0.2, duration: 0.3 }}
            wrapperClassName="relative flex flex-wrap items-center gap-1.5 text-xs"
          >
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
                data-id={opt.id}
                className={`px-3 py-1.5 rounded-xl font-semibold transition-colors duration-200 cursor-pointer ${
                  datePreset === opt.id
                    ? "text-white"
                    : "text-[#25221F] border border-[#E6D9C9] hover:text-[#C65325]"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </AnimatedBackground>

          {/* Time Trends + Donut Status Distribution + SLA Summary */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
            <div className="xl:col-span-8 min-w-0 h-full">
              <IntakeResolvedChart trends={data.trends} granularity={granularity} />
            </div>

            <div className="xl:col-span-4 min-w-0 h-full bg-white rounded-2xl border border-[#E6D9C9] p-5 flex flex-col justify-between space-y-4 text-xs shadow-2xs">
              <h3 className="text-sm font-bold text-[#25221F] flex items-center gap-1.5">
                <ShieldAlert className="w-4 h-4 text-[#C65325]" />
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
            <div className="min-w-0 h-full bg-white rounded-2xl border border-[#E6D9C9] shadow-2xs overflow-hidden flex flex-col">
              <div className="px-4 py-3.5 bg-[#FDF8F3] border-b border-[#E6D9C9] text-sm font-bold text-[#25221F] flex items-center gap-2">
                <Layers className="w-4 h-4 text-[#C65325]" />
                <span>Category Breakdown ({data.categoryBreakdown.length})</span>
              </div>
              <div className="overflow-x-auto flex-1 max-h-80">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#FDF8F3] text-[#6B615A] border-b border-[#E6D9C9] sticky top-0">
                    <tr>
                      <th className="px-3.5 py-2.5">Category</th>
                      <th className="px-3 py-2.5 text-right">Total</th>
                      <th className="px-3 py-2.5 text-right">Share</th>
                      <th className="px-3 py-2.5 text-right">Pending</th>
                      <th className="px-3.5 py-2.5 text-right">Resolved</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F3ECE3]">
                    {data.categoryBreakdown.map((c) => (
                      <tr key={c.category_id} className="hover:bg-[#FDF8F3]/70 transition-colors">
                        <td className="px-3.5 py-2.5 font-medium text-[#25221F]">
                          {c.category_id} • {c.subcategory}
                        </td>
                        <td className="px-3 py-2.5 text-right font-bold tabular-nums">{c.total}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums text-[#6B615A]">{c.pct}%</td>
                        <td className="px-3 py-2.5 text-right tabular-nums text-amber-700">{c.pending}</td>
                        <td className="px-3.5 py-2.5 text-right tabular-nums text-emerald-700">{c.resolved}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="min-w-0 h-full bg-white rounded-2xl border border-[#E6D9C9] shadow-2xs overflow-hidden flex flex-col">
              <div className="px-4 py-3.5 bg-[#FDF8F3] border-b border-[#E6D9C9] text-sm font-bold text-[#25221F] flex items-center gap-2">
                {isDeptOfficer && data.officerWorkload.length > 0 ? (
                  <Users className="w-4 h-4 text-[#C65325]" />
                ) : (
                  <MapPin className="w-4 h-4 text-[#C65325]" />
                )}
                <span>
                  {isDeptOfficer && data.officerWorkload.length > 0
                    ? `Departmental Officer Workload (${data.officerWorkload.length})`
                    : `Taluka Distribution (${data.regionalStats.length})`}
                </span>
              </div>
              <div className="overflow-x-auto flex-1 max-h-80">
                {isDeptOfficer && data.officerWorkload.length > 0 ? (
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#FDF8F3] text-[#6B615A] border-b border-[#E6D9C9] sticky top-0">
                      <tr>
                        <th className="px-3.5 py-2.5">Officer / Team</th>
                        <th className="px-3 py-2.5 text-right">Assigned</th>
                        <th className="px-3 py-2.5 text-right">Pending</th>
                        <th className="px-3 py-2.5 text-right">Resolved</th>
                        <th className="px-3.5 py-2.5 text-right">Avg Days</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F3ECE3]">
                      {data.officerWorkload.map((o) => (
                        <tr key={o.officerName} className="hover:bg-[#FDF8F3]/70 transition-colors">
                          <td className="px-3.5 py-2.5 font-medium text-[#25221F]">{o.officerName}</td>
                          <td className="px-3 py-2.5 text-right font-bold tabular-nums">{o.assigned}</td>
                          <td className="px-3 py-2.5 text-right text-amber-700 tabular-nums">{o.pending}</td>
                          <td className="px-3 py-2.5 text-right text-emerald-700 tabular-nums">{o.resolved}</td>
                          <td className="px-3.5 py-2.5 text-right tabular-nums">{o.avgDays}d</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#FDF8F3] text-[#6B615A] border-b border-[#E6D9C9] sticky top-0">
                      <tr>
                        <th className="px-3.5 py-2.5">Taluka</th>
                        <th className="px-3 py-2.5 text-right">Total</th>
                        <th className="px-3 py-2.5 text-right">Open</th>
                        <th className="px-3 py-2.5 text-right">Resolved</th>
                        <th className="px-3.5 py-2.5 text-right">Breached</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F3ECE3]">
                      {data.regionalStats.map((r) => (
                        <tr key={r.taluka} className="hover:bg-[#FDF8F3]/70 transition-colors">
                          <td className="px-3.5 py-2.5 font-medium text-[#25221F]">{r.taluka}</td>
                          <td className="px-3 py-2.5 text-right font-bold tabular-nums">{r.total}</td>
                          <td className="px-3 py-2.5 text-right text-amber-700 tabular-nums">{r.openCount}</td>
                          <td className="px-3 py-2.5 text-right text-emerald-700 tabular-nums">{r.resolvedCount}</td>
                          <td className="px-3.5 py-2.5 text-right text-rose-700 tabular-nums">{r.breachedCount}</td>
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
