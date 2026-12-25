"use client";

import React, { useCallback, useEffect, useState } from "react";
import { BarChart3, Download, RefreshCw } from "lucide-react";
import { useAdminContext } from "@/components/admin/AdminContext";

interface DetailedAnalyticsData {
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
  const { departments, talukas, showToast } = useAdminContext();
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [deptFilter, setDeptFilter] = useState("ALL");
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
  }, [granularity, dateFrom, dateTo, deptFilter, talukaFilter, showToast]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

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
      <div className="bg-white rounded-lg border border-slate-200 p-8 text-center text-sm text-[#64748B]">
        Computing live analytics...
      </div>
    );
  }

  if (!data) return null;

  const maxTrend = Math.max(1, ...data.trends.map((t) => Math.max(t.intake, t.resolved)));
  const maxBucket = Math.max(
    1,
    data.resolutionTimeAnalysis.buckets.under2d,
    data.resolutionTimeAnalysis.buckets.days2to5,
    data.resolutionTimeAnalysis.buckets.days6to14,
    data.resolutionTimeAnalysis.buckets.over14d
  );

  return (
    <div className="space-y-5">
      {/* Filter Bar */}
      <div className="bg-white rounded-lg border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 bg-[#F8FAFC] p-0.5">
            {(["monthly", "yearly"] as const).map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => setGranularity(g)}
                className={`h-7 px-3 rounded-md font-semibold capitalize cursor-pointer ${
                  granularity === g ? "bg-[#142B4A] text-white" : "text-[#334155]"
                }`}
              >
                {g}
              </button>
            ))}
          </div>
          <input
            type="date"
            aria-label="Analytics from date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="h-8 rounded-lg border border-slate-200 bg-[#F8FAFC] px-2"
          />
          <span className="text-[#64748B]">to</span>
          <input
            type="date"
            aria-label="Analytics to date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="h-8 rounded-lg border border-slate-200 bg-[#F8FAFC] px-2"
          />
          <select
            aria-label="Analytics department filter"
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
            className="h-8 rounded-lg border border-slate-200 bg-[#F8FAFC] px-2 max-w-[180px]"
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
            className="h-8 rounded-lg border border-slate-200 bg-[#F8FAFC] px-2"
          >
            <option value="ALL">All Talukas</option>
            {talukas.map((tk) => (
              <option key={tk} value={tk}>
                {tk}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadAnalytics}
            className="h-8 inline-flex items-center gap-1 px-3 rounded-lg border border-slate-200 bg-white font-semibold"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
          </button>
          <a
            href={`/api/admin/reports?${exportParams}`}
            className="h-8 inline-flex items-center gap-1.5 px-3 rounded-lg bg-[#142B4A] hover:bg-[#1D3B63] text-white font-semibold"
          >
            <Download className="w-3.5 h-3.5" /> Export Dept CSV
          </a>
        </div>
      </div>

      {/* SLA & Resolution KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white rounded-lg border border-emerald-200 p-4">
          <div className="text-[11px] font-semibold uppercase text-emerald-800">Overall SLA Compliance</div>
          <div className="text-2xl font-bold text-[#142B4A] mt-1 tabular-nums">{data.slaSummary.overallCompliancePct}%</div>
          <div className="text-[11px] text-[#64748B] mt-0.5">
            {data.slaSummary.withinSla} of {data.slaSummary.totalEvaluated} within SLA
          </div>
        </div>
        <div className="bg-white rounded-lg border border-rose-200 p-4">
          <div className="text-[11px] font-semibold uppercase text-rose-800">SLA Breached</div>
          <div className="text-2xl font-bold text-rose-900 mt-1 tabular-nums">{data.slaSummary.breached}</div>
          <div className="text-[11px] text-[#64748B] mt-0.5">{data.slaSummary.atRisk} high-risk open</div>
        </div>
        <div className="bg-white rounded-lg border border-slate-200 p-4">
          <div className="text-[11px] font-semibold uppercase text-[#64748B]">Avg Resolution Time</div>
          <div className="text-2xl font-bold text-[#172033] mt-1 tabular-nums">{data.resolutionTimeAnalysis.avgDays} days</div>
          <div className="text-[11px] text-[#64748B] mt-0.5">
            Min {data.resolutionTimeAnalysis.minDays}d • Max {data.resolutionTimeAnalysis.maxDays}d
          </div>
        </div>
        <div className="bg-white rounded-lg border border-slate-200 p-4">
          <div className="text-[11px] font-semibold uppercase text-[#64748B]">Measured Resolved</div>
          <div className="text-2xl font-bold text-[#142B4A] mt-1 tabular-nums">{data.resolutionTimeAnalysis.measuredCount}</div>
          <div className="text-[11px] text-[#64748B] mt-0.5">Cases with resolution timestamp</div>
        </div>
      </div>

      {/* Complaint Trends + Resolution Time Distribution */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 bg-white rounded-lg border border-slate-200 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#172033] flex items-center gap-1.5">
              <BarChart3 className="w-4 h-4 text-[#2563EB]" />
              Complaint Trends ({granularity === "yearly" ? "Yearly" : "Monthly"})
            </h2>
            <div className="flex items-center gap-3 text-[11px] text-[#64748B]">
              <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-xs bg-[#142B4A]" /> Intake</span>
              <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-xs bg-[#0D9488]" /> Resolved</span>
            </div>
          </div>
          {data.trends.length === 0 ? (
            <div className="p-6 text-center text-xs text-[#64748B]">No trend data matches current filters.</div>
          ) : (
            <div className="flex items-end gap-2 h-48 pt-4 overflow-x-auto pb-1">
              {data.trends.map((t) => (
                <div key={t.period} className="flex-1 min-w-[44px] flex flex-col items-center gap-1 h-full justify-end">
                  <div className="w-full flex items-end justify-center gap-1 h-36">
                    <div
                      title={`${t.period}: ${t.intake} intake`}
                      style={{ height: `${Math.max(4, Math.round((t.intake / maxTrend) * 100))}%` }}
                      className="w-3 rounded-t bg-[#142B4A]"
                    />
                    <div
                      title={`${t.period}: ${t.resolved} resolved`}
                      style={{ height: `${t.resolved > 0 ? Math.max(4, Math.round((t.resolved / maxTrend) * 100)) : 0}%` }}
                      className="w-3 rounded-t bg-[#0D9488]"
                    />
                  </div>
                  <span className="text-[10px] text-[#64748B] whitespace-nowrap">{t.period}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-5 bg-white rounded-lg border border-slate-200 p-5 space-y-3">
          <h2 className="text-sm font-bold text-[#172033]">Resolution Time Distribution</h2>
          <div className="space-y-3 text-xs pt-1">
            {[
              { label: "Under 2 days", count: data.resolutionTimeAnalysis.buckets.under2d, color: "bg-[#0D9488]" },
              { label: "2 – 5 days", count: data.resolutionTimeAnalysis.buckets.days2to5, color: "bg-[#2563EB]" },
              { label: "6 – 14 days", count: data.resolutionTimeAnalysis.buckets.days6to14, color: "bg-amber-500" },
              { label: "Over 14 days", count: data.resolutionTimeAnalysis.buckets.over14d, color: "bg-rose-600" },
            ].map((b) => (
              <div key={b.label} className="space-y-1">
                <div className="flex justify-between">
                  <span className="font-semibold text-[#334155]">{b.label}</span>
                  <span className="font-bold text-[#172033] tabular-nums">{b.count} cases</span>
                </div>
                <div className="h-2.5 rounded-full bg-slate-100 overflow-hidden">
                  <div
                    style={{ width: `${Math.max(3, Math.round((b.count / maxBucket) * 100))}%` }}
                    className={`h-full rounded-full ${b.color}`}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Department & Officer Performance Tables */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 items-stretch">
        <div className="min-w-0 h-full bg-white rounded-lg border border-slate-200 overflow-hidden flex flex-col">
          <div className="px-4 py-3 bg-[#F8FAFC] border-b border-slate-200 text-sm font-bold text-[#142B4A]">
            Department Performance ({data.departmentPerformance.length})
          </div>
          <div className="overflow-x-auto max-h-96">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8FAFC] text-[#64748B] border-b border-slate-200 sticky top-0">
                <tr>
                  <th className="px-3 py-2">Department</th>
                  <th className="px-3 py-2 text-right">Total</th>
                  <th className="px-3 py-2 text-right">Resolved</th>
                  <th className="px-3 py-2 text-right">Avg Days</th>
                  <th className="px-3 py-2 text-right">SLA %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.departmentPerformance.map((d) => (
                  <tr key={d.department_id} className="hover:bg-slate-50">
                    <td className="px-3 py-2 font-medium text-[#172033]">
                      {d.department_id} • {d.department_name}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">{d.total}</td>
                    <td className="px-3 py-2 text-right text-emerald-800 font-semibold tabular-nums">
                      {d.resolvedCount} ({d.resolutionRatePct}%)
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">{d.avgResolutionDays}d</td>
                    <td className="px-3 py-2 text-right font-bold text-[#142B4A] tabular-nums">{d.slaCompliancePct}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-white rounded-lg border border-slate-200 overflow-hidden">
          <div className="px-4 py-3 bg-[#F8FAFC] border-b border-slate-200 text-sm font-bold text-[#142B4A]">
            Officer Performance ({data.officerPerformance.length} Active)
          </div>
          <div className="overflow-x-auto max-h-96">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8FAFC] text-[#64748B] border-b border-slate-200 sticky top-0">
                <tr>
                  <th className="px-3 py-2">Officer</th>
                  <th className="px-3 py-2 text-right">In Scope</th>
                  <th className="px-3 py-2 text-right">Resolved</th>
                  <th className="px-3 py-2 text-right">Avg Days</th>
                  <th className="px-3 py-2 text-right">SLA %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.officerPerformance.map((o) => (
                  <tr key={o.user_id} className="hover:bg-slate-50">
                    <td className="px-3 py-2">
                      <div className="font-semibold text-[#172033]">{o.full_name}</div>
                      <div className="text-[11px] text-[#64748B]">
                        {o.role} • {o.scopeLabel}
                      </div>
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">{o.assignedCount}</td>
                    <td className="px-3 py-2 text-right text-emerald-800 font-semibold tabular-nums">
                      {o.resolvedCount} ({o.resolutionRatePct}%)
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">{o.avgResolutionDays}d</td>
                    <td className="px-3 py-2 text-right font-bold text-[#142B4A] tabular-nums">{o.slaCompliancePct}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Regional Statistics Table */}
      <div className="bg-white rounded-lg border border-slate-200 overflow-hidden">
        <div className="px-4 py-3 bg-[#F8FAFC] border-b border-slate-200 text-sm font-bold text-[#142B4A]">
          Region-Wise Complaint Statistics ({data.regionalStats.length} Talukas)
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F8FAFC] text-[#64748B] border-b border-slate-200">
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
            <tbody className="divide-y divide-slate-100">
              {data.regionalStats.map((r) => (
                <tr key={r.taluka} className="hover:bg-slate-50">
                  <td className="px-4 py-2.5 font-semibold text-[#172033]">{r.taluka}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{r.total}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{r.openCount}</td>
                  <td className="px-4 py-2.5 text-right text-emerald-800 font-semibold tabular-nums">{r.resolvedCount}</td>
                  <td className="px-4 py-2.5 text-right text-rose-800 font-semibold tabular-nums">{r.breachedCount}</td>
                  <td className="px-4 py-2.5 text-right text-amber-800 font-semibold tabular-nums">{r.highRiskCount}</td>
                  <td className="px-4 py-2.5 text-right font-bold text-[#142B4A] tabular-nums">{r.slaCompliancePct}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
