"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  Building2,
  CheckCircle2,
  Clock,
  Download,
  MapPin,
  RefreshCw,
  ShieldCheck,
  Users,
} from "lucide-react";
import { useAdminContext } from "@/components/admin/AdminContext";
import { AnimatedBackground } from "@/components/core/animated-background";
import { AnimatedNumber } from "@/components/core/animated-number";
import { useAutoRefreshOnDataChange } from "@/lib/client-cache";
import { IntakeResolvedChart } from "@/components/ui/IntakeResolvedChart";

interface DetailedAnalyticsData {
  lastUpdated?: string;
  granularity: "monthly" | "yearly";
  trends: Array<{ period: string; intake: number; resolved: number; breached: number }>;
  departmentPerformance: Array<{
    department_id: string;
    department_name: string;
    total: number;
    openCount: number;
    resolvedCount: number;
    breachedCount: number;
    avgResolutionDays: number;
    slaCompliancePct: number;
    resolutionRatePct: number;
  }>;
  officerPerformance: Array<{
    user_id: string;
    full_name: string;
    role: string;
    scopeLabel: string;
    assignedCount: number;
    pendingCount: number;
    resolvedCount: number;
    resolutionRatePct: number;
    avgResolutionDays: number;
    slaBreachedCount: number;
    slaCompliancePct: number;
  }>;
  regionalStats: Array<{
    taluka: string;
    total: number;
    openCount: number;
    resolvedCount: number;
    breachedCount: number;
    highRiskCount: number;
    slaCompliancePct: number;
  }>;
  resolutionTimeAnalysis: {
    measuredCount: number;
    avgDays: number;
    minDays: number;
    maxDays: number;
    buckets: { under2d: number; days2to5: number; days6to14: number; over14d: number };
  };
  slaSummary: {
    totalEvaluated: number;
    withinSla: number;
    breached: number;
    atRisk: number;
    overallCompliancePct: number;
  };
}

export function AnalyticsPanel() {
  const { departments, categories, talukas, showToast } = useAdminContext();
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [deptFilter, setDeptFilter] = useState("ALL");
  const [catFilter, setCatFilter] = useState("ALL");
  const [priorityFilter, setPriorityFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [officerFilter, setOfficerFilter] = useState("ALL");
  const [talukaFilter, setTalukaFilter] = useState("ALL");
  const [granularity, setGranularity] = useState<"monthly" | "yearly">("monthly");
  const [data, setData] = useState<DetailedAnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ granularity });
      if (dateFrom) params.set("dateFrom", dateFrom);
      if (dateTo) params.set("dateTo", dateTo);
      if (deptFilter !== "ALL") params.set("departmentId", deptFilter);
      if (catFilter !== "ALL") params.set("categoryId", catFilter);
      if (priorityFilter !== "ALL") params.set("priority", priorityFilter);
      if (statusFilter !== "ALL") params.set("status", statusFilter);
      if (officerFilter !== "ALL") params.set("assignedOfficerId", officerFilter);
      if (talukaFilter !== "ALL") params.set("taluka", talukaFilter);

      const res = await fetch(`/api/admin/analytics/detailed?${params.toString()}`, {
        cache: "no-store",
      });
      if (res.ok) {
        setData(await res.json());
      } else {
        setData(null);
        const err = await res.json().catch(() => ({}));
        showToast("err", err.error ?? "Failed to load analytics.");
      }
    } finally {
      setLoading(false);
    }
  }, [granularity, dateFrom, dateTo, deptFilter, catFilter, priorityFilter, statusFilter, officerFilter, talukaFilter, showToast]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  useAutoRefreshOnDataChange(loadAnalytics, 30_000);

  const exportParams = new URLSearchParams({
    reportType: "departments",
    format: "csv",
    ...(dateFrom ? { dateFrom } : {}),
    ...(dateTo ? { dateTo } : {}),
    ...(deptFilter !== "ALL" ? { departmentId: deptFilter } : {}),
    ...(talukaFilter !== "ALL" ? { taluka: talukaFilter } : {}),
  }).toString();

  if (loading && !data) {
    return (
      <div className="space-y-5 animate-pulse">
        <div className="h-16 rounded-2xl bg-white border border-[#E6D9C9]" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 rounded-2xl bg-white border border-[#E6D9C9]" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 h-72 rounded-2xl bg-white border border-[#E6D9C9]" />
          <div className="lg:col-span-5 h-72 rounded-2xl bg-white border border-[#E6D9C9]" />
        </div>
      </div>
    );
  }

  if (!data) return null;

  const maxBucket = Math.max(
    1,
    data.resolutionTimeAnalysis.buckets.under2d,
    data.resolutionTimeAnalysis.buckets.days2to5,
    data.resolutionTimeAnalysis.buckets.days6to14,
    data.resolutionTimeAnalysis.buckets.over14d
  );

  const totalBucketCases =
    data.resolutionTimeAnalysis.buckets.under2d +
    data.resolutionTimeAnalysis.buckets.days2to5 +
    data.resolutionTimeAnalysis.buckets.days6to14 +
    data.resolutionTimeAnalysis.buckets.over14d;

  return (
    <div className="space-y-5">
      {/* Filter Bar */}
      <div className="bg-[#FFFCF7] rounded-2xl border border-[#E6D9C9] p-4 shadow-2xs flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex rounded-xl border border-[#E6D9C9] bg-white p-1">
            <AnimatedBackground
              value={granularity}
              onValueChange={(id) => {
                if (id) setGranularity(id as "monthly" | "yearly");
              }}
              className="rounded-lg bg-[#C65325]"
              transition={{ type: "spring", bounce: 0.2, duration: 0.3 }}
            >
              {(["monthly", "yearly"] as const).map((g) => (
                <button
                  key={g}
                  type="button"
                  data-id={g}
                  className={`h-7 px-3 rounded-lg font-semibold capitalize transition-colors duration-200 cursor-pointer ${
                    granularity === g ? "text-white" : "text-[#25221F] hover:text-[#C65325]"
                  }`}
                >
                  {g}
                </button>
              ))}
            </AnimatedBackground>
          </div>
          <input
            type="date"
            aria-label="Analytics from date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="h-9 rounded-xl border border-[#E6D9C9] bg-white px-2.5 text-[#25221F] focus:outline-none focus:border-[#C65325]"
          />
          <span className="text-[#6B615A] font-medium">to</span>
          <input
            type="date"
            aria-label="Analytics to date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="h-9 rounded-xl border border-[#E6D9C9] bg-white px-2.5 text-[#25221F] focus:outline-none focus:border-[#C65325]"
          />
          <select
            aria-label="Analytics department filter"
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
            className="h-9 rounded-xl border border-[#E6D9C9] bg-white px-3 max-w-[190px] text-[#25221F] focus:outline-none focus:border-[#C65325]"
          >
            <option value="ALL">All Departments</option>
            {departments.map((d) => (
              <option key={d.department_id} value={d.department_id}>
                {d.department_id}: {d.department_name}
              </option>
            ))}
          </select>
          <select
            aria-label="Analytics region filter"
            value={talukaFilter}
            onChange={(e) => setTalukaFilter(e.target.value)}
            className="h-9 rounded-xl border border-[#E6D9C9] bg-white px-3 text-[#25221F] focus:outline-none focus:border-[#C65325]"
          >
            <option value="ALL">All Talukas</option>
            {talukas.map((tk) => (
              <option key={tk} value={tk}>
                {tk}
              </option>
            ))}
          </select>
          <select
            aria-label="Analytics category filter"
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value)}
            className="h-9 rounded-xl border border-[#E6D9C9] bg-white px-3 max-w-[180px] text-[#25221F] focus:outline-none focus:border-[#C65325]"
          >
            <option value="ALL">All Categories</option>
            {categories.map((c) => (
              <option key={c.category_id} value={c.category_id}>
                {c.category} — {c.subcategory}
              </option>
            ))}
          </select>
          <select
            aria-label="Analytics priority filter"
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            className="h-9 rounded-xl border border-[#E6D9C9] bg-white px-3 text-[#25221F] focus:outline-none focus:border-[#C65325]"
          >
            <option value="ALL">All Priorities</option>
            <option value="CRITICAL">CRITICAL</option>
            <option value="HIGH">HIGH</option>
            <option value="MEDIUM">MEDIUM</option>
            <option value="LOW">LOW</option>
          </select>
          <select
            aria-label="Analytics status filter"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-9 rounded-xl border border-[#E6D9C9] bg-white px-3 text-[#25221F] focus:outline-none focus:border-[#C65325]"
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
            aria-label="Analytics officer filter"
            value={officerFilter}
            onChange={(e) => setOfficerFilter(e.target.value)}
            className="h-9 rounded-xl border border-[#E6D9C9] bg-white px-3 max-w-[175px] text-[#25221F] focus:outline-none focus:border-[#C65325]"
          >
            <option value="ALL">All Officers</option>
            {data.officerPerformance.map((o) => (
              <option key={o.user_id} value={o.user_id}>
                {o.full_name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => {
              setDateFrom("");
              setDateTo("");
              setDeptFilter("ALL");
              setCatFilter("ALL");
              setPriorityFilter("ALL");
              setStatusFilter("ALL");
              setOfficerFilter("ALL");
              setTalukaFilter("ALL");
            }}
            className="h-9 px-3 rounded-xl border border-[#E6D9C9] bg-[#FAF5EE] hover:bg-[#F2E7DA] text-[#25221F] font-semibold transition-colors cursor-pointer"
          >
            Reset Filters
          </button>
        </div>

        <div className="flex items-center gap-2">
          {data.lastUpdated && (
            <span className="text-[11px] text-[#6B615A] mr-1">
              Updated {new Date(data.lastUpdated).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
            </span>
          )}
          <button
            type="button"
            onClick={loadAnalytics}
            className="h-9 inline-flex items-center gap-1.5 px-3.5 rounded-xl border border-[#E6D9C9] bg-white hover:bg-[#FDF8F3] text-[#25221F] font-semibold transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#C65325] ${loading ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </button>
          <a
            href={`/api/admin/reports?${exportParams}`}
            className="h-9 inline-flex items-center gap-1.5 px-4 rounded-xl bg-[#C65325] hover:bg-[#AE451B] text-white font-semibold shadow-2xs transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Dept CSV</span>
          </a>
        </div>
      </div>

      {/* SLA & Resolution KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="rounded-2xl bg-gradient-to-br from-white to-[#F2FAF6] border border-emerald-200/80 p-4 shadow-2xs hover:shadow-sm hover:-translate-y-0.5 transition-all">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-800">
                Overall SLA Compliance
              </div>
              <div className="text-2xl font-bold text-[#142B4A] mt-1.5 tabular-nums">
                {data.slaSummary.overallCompliancePct}%
              </div>
            </div>
            <div className="w-9 h-9 rounded-xl bg-emerald-100/80 text-emerald-700 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-4 h-4" />
            </div>
          </div>
          <div className="text-[11px] text-[#6B615A] mt-2">
            {data.slaSummary.withinSla} of {data.slaSummary.totalEvaluated} within SLA
          </div>
        </div>

        <div className="rounded-2xl bg-gradient-to-br from-white to-[#FFF5F5] border border-rose-200/80 p-4 shadow-2xs hover:shadow-sm hover:-translate-y-0.5 transition-all">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-rose-800">
                SLA Breached
              </div>
              <div className="text-2xl font-bold text-rose-900 mt-1.5 tabular-nums">
                <AnimatedNumber value={data.slaSummary.breached} />
              </div>
            </div>
            <div className="w-9 h-9 rounded-xl bg-rose-100/80 text-rose-700 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-4 h-4" />
            </div>
          </div>
          <div className="text-[11px] text-[#6B615A] mt-2">
            {data.slaSummary.atRisk} high-risk open
          </div>
        </div>

        <div className="rounded-2xl bg-gradient-to-br from-white to-[#FDF8F3] border border-[#E6D9C9] p-4 shadow-2xs hover:shadow-sm hover:-translate-y-0.5 transition-all">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6B615A]">
                Avg Resolution Time
              </div>
              <div className="text-2xl font-bold text-[#25221F] mt-1.5 tabular-nums">
                {data.resolutionTimeAnalysis.avgDays} days
              </div>
            </div>
            <div className="w-9 h-9 rounded-xl bg-[#FCEEE5] text-[#C65325] flex items-center justify-center shrink-0">
              <Clock className="w-4 h-4" />
            </div>
          </div>
          <div className="text-[11px] text-[#6B615A] mt-2">
            Min {data.resolutionTimeAnalysis.minDays}d • Max {data.resolutionTimeAnalysis.maxDays}d
          </div>
        </div>

        <div className="rounded-2xl bg-gradient-to-br from-white to-[#F4F7FA] border border-slate-200 p-4 shadow-2xs hover:shadow-sm hover:-translate-y-0.5 transition-all">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6B615A]">
                Measured Resolved
              </div>
              <div className="text-2xl font-bold text-[#142B4A] mt-1.5 tabular-nums">
                <AnimatedNumber value={data.resolutionTimeAnalysis.measuredCount} />
              </div>
            </div>
            <div className="w-9 h-9 rounded-xl bg-[#EAF0F6] text-[#173B5E] flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-4 h-4" />
            </div>
          </div>
          <div className="text-[11px] text-[#6B615A] mt-2">
            Cases with resolution timestamp
          </div>
        </div>
      </div>

      {/* Complaint Trends (Interactive) + Resolution Time Distribution */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-7 min-w-0">
          <IntakeResolvedChart trends={data.trends} granularity={granularity} />
        </div>

        <div className="lg:col-span-5 bg-white rounded-2xl border border-[#E6D9C9] p-5 shadow-2xs flex flex-col justify-between space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-[#25221F] flex items-center gap-1.5">
                <BarChart3 className="w-4 h-4 text-[#C65325]" />
                <span>Resolution Time Distribution</span>
              </h2>
              <p className="text-[11px] text-[#6B615A] mt-0.5">
                Turnaround breakdown across {totalBucketCases} measured cases
              </p>
            </div>
          </div>

          <div className="space-y-4 text-xs flex-1 flex flex-col justify-center">
            {[
              { label: "Under 2 days", count: data.resolutionTimeAnalysis.buckets.under2d, color: "bg-[#287A59]" },
              { label: "2 – 5 days", count: data.resolutionTimeAnalysis.buckets.days2to5, color: "bg-[#173B5E]" },
              { label: "6 – 14 days", count: data.resolutionTimeAnalysis.buckets.days6to14, color: "bg-[#D96B2B]" },
              { label: "Over 14 days", count: data.resolutionTimeAnalysis.buckets.over14d, color: "bg-rose-600" },
            ].map((b) => {
              const pct = totalBucketCases > 0 ? Math.round((b.count / totalBucketCases) * 100) : 0;
              return (
                <div key={b.label} className="space-y-1.5">
                  <div className="flex justify-between items-center">
                    <span className="font-semibold text-[#25221F]">{b.label}</span>
                    <span className="font-bold text-[#25221F] tabular-nums">
                      {b.count} cases{" "}
                      <span className="font-normal text-[#6B615A]">({pct}%)</span>
                    </span>
                  </div>
                  <div className="h-3 rounded-full bg-[#F5EFE8] overflow-hidden">
                    <div
                      style={{
                        width: `${b.count > 0 ? Math.max(4, Math.round((b.count / maxBucket) * 100)) : 0}%`,
                      }}
                      className={`h-full rounded-full transition-all duration-500 ${b.color}`}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Department & Officer Performance Tables */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 items-stretch">
        <div className="min-w-0 h-full bg-white rounded-2xl border border-[#E6D9C9] shadow-2xs overflow-hidden flex flex-col">
          <div className="px-4 py-3.5 bg-[#FDF8F3] border-b border-[#E6D9C9] text-sm font-bold text-[#25221F] flex items-center gap-2">
            <Building2 className="w-4 h-4 text-[#C65325]" />
            <span>Department Performance ({data.departmentPerformance.length})</span>
          </div>
          <div className="overflow-x-auto max-h-96">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#FDF8F3] text-[#6B615A] border-b border-[#E6D9C9] sticky top-0">
                <tr>
                  <th className="px-3.5 py-2.5">Department</th>
                  <th className="px-3 py-2.5 text-right">Total</th>
                  <th className="px-3 py-2.5 text-right">Resolved</th>
                  <th className="px-3 py-2.5 text-right">Avg Days</th>
                  <th className="px-3.5 py-2.5 text-right">SLA %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3ECE3]">
                {data.departmentPerformance.map((d) => (
                  <tr key={d.department_id} className="hover:bg-[#FDF8F3]/70 transition-colors">
                    <td className="px-3.5 py-2.5 font-medium text-[#25221F]">
                      {d.department_id} • {d.department_name}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{d.total}</td>
                    <td className="px-3 py-2.5 text-right text-emerald-800 font-semibold tabular-nums">
                      {d.resolvedCount} ({d.resolutionRatePct}%)
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{d.avgResolutionDays}d</td>
                    <td className="px-3.5 py-2.5 text-right font-bold text-[#142B4A] tabular-nums">
                      {d.slaCompliancePct}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="min-w-0 h-full bg-white rounded-2xl border border-[#E6D9C9] shadow-2xs overflow-hidden flex flex-col">
          <div className="px-4 py-3.5 bg-[#FDF8F3] border-b border-[#E6D9C9] text-sm font-bold text-[#25221F] flex items-center gap-2">
            <Users className="w-4 h-4 text-[#C65325]" />
            <span>Officer Performance ({data.officerPerformance.length} Active)</span>
          </div>
          <div className="overflow-x-auto max-h-96">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#FDF8F3] text-[#6B615A] border-b border-[#E6D9C9] sticky top-0">
                <tr>
                  <th className="px-3.5 py-2.5">Officer</th>
                  <th className="px-3 py-2.5 text-right">In Scope</th>
                  <th className="px-3 py-2.5 text-right">Resolved</th>
                  <th className="px-3 py-2.5 text-right">Avg Days</th>
                  <th className="px-3.5 py-2.5 text-right">SLA %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3ECE3]">
                {data.officerPerformance.map((o) => (
                  <tr key={o.user_id} className="hover:bg-[#FDF8F3]/70 transition-colors">
                    <td className="px-3.5 py-2.5">
                      <div className="font-semibold text-[#25221F]">{o.full_name}</div>
                      <div className="text-[11px] text-[#6B615A]">
                        {o.role} • {o.scopeLabel}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{o.assignedCount}</td>
                    <td className="px-3 py-2.5 text-right text-emerald-800 font-semibold tabular-nums">
                      {o.resolvedCount} ({o.resolutionRatePct}%)
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{o.avgResolutionDays}d</td>
                    <td className="px-3.5 py-2.5 text-right font-bold text-[#142B4A] tabular-nums">
                      {o.slaCompliancePct}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Regional Statistics Table */}
      <div className="bg-white rounded-2xl border border-[#E6D9C9] shadow-2xs overflow-hidden">
        <div className="px-4 py-3.5 bg-[#FDF8F3] border-b border-[#E6D9C9] text-sm font-bold text-[#25221F] flex items-center gap-2">
          <MapPin className="w-4 h-4 text-[#C65325]" />
          <span>Region-Wise Complaint Statistics ({data.regionalStats.length} Talukas)</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#FDF8F3] text-[#6B615A] border-b border-[#E6D9C9]">
              <tr>
                <th className="px-4 py-2.5">Taluka / Region</th>
                <th className="px-4 py-2.5 text-right">Total</th>
                <th className="px-4 py-2.5 text-right">Open</th>
                <th className="px-4 py-2.5 text-right">Resolved</th>
                <th className="px-4 py-2.5 text-right">SLA Breached</th>
                <th className="px-4 py-2.5 text-right">High Risk</th>
                <th className="px-4 py-2.5 text-right">SLA Compliance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F3ECE3]">
              {data.regionalStats.map((r) => (
                <tr key={r.taluka} className="hover:bg-[#FDF8F3]/70 transition-colors">
                  <td className="px-4 py-2.5 font-semibold text-[#25221F]">{r.taluka}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{r.total}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{r.openCount}</td>
                  <td className="px-4 py-2.5 text-right text-emerald-800 font-semibold tabular-nums">
                    {r.resolvedCount}
                  </td>
                  <td className="px-4 py-2.5 text-right text-rose-800 font-semibold tabular-nums">
                    {r.breachedCount}
                  </td>
                  <td className="px-4 py-2.5 text-right text-amber-800 font-semibold tabular-nums">
                    {r.highRiskCount}
                  </td>
                  <td className="px-4 py-2.5 text-right font-bold text-[#142B4A] tabular-nums">
                    {r.slaCompliancePct}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
