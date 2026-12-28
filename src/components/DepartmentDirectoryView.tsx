"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  ArrowUpDown,
  Building2,
  LayoutGrid,
  Search,
  ShieldAlert,
  Table2,
} from "lucide-react";
import { DepartmentIcon, getDepartmentTheme } from "@/components/DepartmentIcon";
import type { DepartmentSummary } from "@/lib/grievance-service";

type DirectorySort = "ID" | "OPEN_DESC" | "RESOLVED_DESC" | "AVG_ASC" | "CLUSTERS_DESC";
type FilterMode = "ALL" | "SENSITIVE" | "CLUSTERS" | "SLA_RISK";

export function DepartmentDirectoryView({
  summaries,
}: {
  summaries: DepartmentSummary[];
}) {
  const [search, setSearch] = useState("");
  const [mode, setMode] = useState<FilterMode>("ALL");
  const [sortBy, setSortBy] = useState<DirectorySort>("ID");
  const [viewType, setViewType] = useState<"cards" | "table">("cards");

  const totals = useMemo(() => {
    return summaries.reduce(
      (acc, s) => {
        acc.total += s.total;
        acc.open += s.openCount;
        acc.resolved += s.resolvedCount;
        acc.risk += s.highSlaRiskCount;
        acc.sensitiveDepts += s.hasSensitivePolicy ? 1 : 0;
        acc.clusterDepts += s.activeIncidentCount > 0 ? 1 : 0;
        acc.riskDepts += s.highSlaRiskCount > 0 ? 1 : 0;
        return acc;
      },
      {
        total: 0,
        open: 0,
        resolved: 0,
        risk: 0,
        sensitiveDepts: 0,
        clusterDepts: 0,
        riskDepts: 0,
      }
    );
  }, [summaries]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = summaries.filter((item) => {
      const matchesText =
        !q ||
        item.department.department_id.toLowerCase().includes(q) ||
        item.department.department_name.toLowerCase().includes(q) ||
        item.department.service_scope.toLowerCase().includes(q);
      if (!matchesText) return false;
      if (mode === "SENSITIVE") return item.hasSensitivePolicy;
      if (mode === "CLUSTERS") return item.activeIncidentCount > 0;
      if (mode === "SLA_RISK") return item.highSlaRiskCount > 0;
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === "OPEN_DESC") return b.openCount - a.openCount;
      if (sortBy === "RESOLVED_DESC") return b.resolvedCount - a.resolvedCount;
      if (sortBy === "AVG_ASC") return a.avgResolutionDays - b.avgResolutionDays;
      if (sortBy === "CLUSTERS_DESC") {
        return b.activeIncidentCount - a.activeIncidentCount || b.openCount - a.openCount;
      }
      return a.department.department_id.localeCompare(b.department.department_id);
    });
  }, [summaries, search, mode, sortBy]);

  function resetFilters() {
    setSearch("");
    setMode("ALL");
    setSortBy("ID");
  }

  return (
    <main className="max-w-6xl w-full mx-auto px-3.5 sm:px-6 lg:px-8 py-5 sm:py-8 flex-1 space-y-4 sm:space-y-5 overflow-x-clip">
      {/* Clean Compact Header */}
      <section className="flex flex-wrap items-end justify-between gap-3 sm:gap-4 pb-3 sm:pb-4 border-b border-[#E2E8F0]">
        <div className="space-y-1 sm:space-y-1.5 max-w-2xl min-w-0">
          <div className="inline-flex items-center gap-1.5 text-[11px] sm:text-xs font-semibold text-[#142B4A]">
            <Building2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Nanded District • {summaries.length} Departments</span>
          </div>
          <h1 className="text-[22px] sm:text-3xl font-bold text-[#172033] tracking-tight leading-snug">
            District Department Directory
          </h1>
          <p className="text-[13px] sm:text-sm text-[#475569] leading-relaxed">
            Choose a department to view covered services, track complaints, or file a new grievance.
          </p>
        </div>
      </section>

      {/* Responsive District Summary Stats (2x2 Grid on Mobile, 4 Columns on Tablet/Desktop) */}
      <section className="space-y-2 tabular-nums">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
          <div className="bg-white rounded-xl border border-[#E2E8F0] px-3.5 py-2.5 sm:px-4 sm:py-3 shadow-[0_1px_2px_rgba(16,42,30,0.03)] min-w-0">
            <div className="text-lg sm:text-xl font-bold text-[#172033] leading-tight">
              {summaries.length}
            </div>
            <div className="text-[11px] sm:text-xs font-medium text-[#64748B] truncate">
              Departments
            </div>
          </div>
          <div className="bg-white rounded-xl border border-[#E2E8F0] px-3.5 py-2.5 sm:px-4 sm:py-3 shadow-[0_1px_2px_rgba(16,42,30,0.03)] min-w-0">
            <div className="text-lg sm:text-xl font-bold text-[#172033] leading-tight">
              {totals.total}
            </div>
            <div className="text-[11px] sm:text-xs font-medium text-[#64748B] truncate">
              Total Cases
            </div>
          </div>
          <div className="bg-white rounded-xl border border-[#E2E8F0] px-3.5 py-2.5 sm:px-4 sm:py-3 shadow-[0_1px_2px_rgba(16,42,30,0.03)] min-w-0">
            <div className="text-lg sm:text-xl font-bold text-amber-700 leading-tight">
              {totals.open}
            </div>
            <div className="text-[11px] sm:text-xs font-medium text-[#64748B] truncate">
              Open Queue
            </div>
          </div>
          <div className="bg-white rounded-xl border border-[#E2E8F0] px-3.5 py-2.5 sm:px-4 sm:py-3 shadow-[0_1px_2px_rgba(16,42,30,0.03)] min-w-0">
            <div className="text-lg sm:text-xl font-bold text-emerald-700 leading-tight">
              {totals.resolved}
            </div>
            <div className="text-[11px] sm:text-xs font-medium text-[#64748B] truncate">
              Resolved
            </div>
          </div>
        </div>
        <div className="text-[11px] text-[#64748B] px-0.5 text-right">
          Showing {filtered.length} of {summaries.length} departments
        </div>
      </section>

      {/* Single Unified Search & Filter Toolbar */}
      <section className="bg-white rounded-xl sm:rounded-2xl border border-[#E2E8F0] p-3 sm:p-3.5 shadow-[0_1px_3px_rgba(16,42,30,0.04)] flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5 sm:gap-3">
        <div className="relative w-full lg:flex-1 lg:min-w-[240px]">
          <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search department name, ID (D001), or service..."
            className="w-full h-10 pl-9 pr-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-xs sm:text-sm text-[#172033] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#142B4A]/25"
          />
        </div>

        <div className="flex flex-col sm:flex-row sm:flex-wrap lg:flex-nowrap items-stretch sm:items-center gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "ALL", label: `All (${summaries.length})` },
                { id: "CLUSTERS", label: `Active Clusters (${totals.clusterDepts})` },
                { id: "SENSITIVE", label: `Sensitive (${totals.sensitiveDepts})` },
                ...(totals.riskDepts > 0
                  ? [{ id: "SLA_RISK" as const, label: `SLA Risk (${totals.riskDepts})` }]
                  : []),
              ] as const
            ).map((btn) => (
              <button
                key={btn.id}
                type="button"
                onClick={() => setMode(btn.id)}
                className={`min-h-[34px] px-3 py-1.5 rounded-lg text-xs font-semibold transition shrink-0 whitespace-nowrap cursor-pointer ${
                  mode === btn.id
                    ? "bg-[#142B4A] text-white"
                    : "bg-[#F8FAFC] text-[#334155] hover:bg-[#E2E8F0]"
                }`}
              >
                {btn.label}
              </button>
            ))}
          </div>

          <div className="flex items-center justify-between sm:justify-start gap-2 shrink-0">
            <label className="flex-1 sm:flex-none inline-flex items-center gap-1.5 min-h-[36px] px-2.5 py-1.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-xs font-semibold text-[#334155] min-w-0">
              <ArrowUpDown className="w-3.5 h-3.5 text-[#64748B] shrink-0" aria-hidden="true" />
              <select
                aria-label="Sort departments"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as DirectorySort)}
                className="bg-transparent focus:outline-none w-full sm:w-auto min-w-0 cursor-pointer"
              >
                <option value="ID">ID (D001–D020)</option>
                <option value="OPEN_DESC">Most Open</option>
                <option value="CLUSTERS_DESC">Most Clusters</option>
                <option value="RESOLVED_DESC">Most Resolved</option>
                <option value="AVG_ASC">Fastest Avg Days</option>
              </select>
            </label>

            <div
              className="inline-flex rounded-lg bg-[#F8FAFC] p-0.5 border border-[#E2E8F0] shrink-0"
              role="group"
              aria-label="Directory layout"
            >
              <button
                type="button"
                onClick={() => setViewType("cards")}
                title="Card Grid View"
                aria-label="Card Grid View"
                className={`min-h-[32px] min-w-[32px] inline-flex items-center justify-center p-1.5 rounded-md transition cursor-pointer ${
                  viewType === "cards"
                    ? "bg-white text-[#142B4A] shadow-sm"
                    : "text-[#64748B] hover:text-[#142B4A]"
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setViewType("table")}
                title="Table Scorecard View"
                aria-label="Table Scorecard View"
                className={`min-h-[32px] min-w-[32px] inline-flex items-center justify-center p-1.5 rounded-md transition cursor-pointer ${
                  viewType === "table"
                    ? "bg-white text-[#142B4A] shadow-sm"
                    : "text-[#64748B] hover:text-[#142B4A]"
                }`}
              >
                <Table2 className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Clean Airy Department Cards */}
      {viewType === "cards" ? (
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 sm:gap-4">
          {filtered.map((item) => {
            const d = item.department;
            const theme = getDepartmentTheme(d.department_id);

            return (
              <article
                key={d.department_id}
                className="group bg-white rounded-xl sm:rounded-2xl border border-[#E2E8F0] p-4 sm:p-5 shadow-[0_1px_3px_rgba(16,42,30,0.04)] hover:border-[#142B4A]/50 hover:shadow-md transition-all flex flex-col justify-between gap-3.5 sm:gap-4 min-w-0 h-full"
              >
                {/* Header: Icon + Dept Name + Optional Single Alert Pill */}
                <div className="space-y-2.5 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5 sm:gap-3 min-w-0">
                      <span
                        className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl border flex items-center justify-center shrink-0 ${theme.iconBox}`}
                      >
                        <DepartmentIcon id={d.department_id} className="w-4.5 h-4.5 sm:w-5 sm:h-5" />
                      </span>
                      <div className="min-w-0">
                        <div className="text-[11px] font-mono font-bold text-[#64748B]">
                          {d.department_id}
                        </div>
                        <h2 className="font-bold text-[14px] sm:text-[15px] text-[#172033] leading-snug line-clamp-2">
                          {d.department_name}
                        </h2>
                      </div>
                    </div>

                    {item.hasSensitivePolicy ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-50 text-rose-700 border border-rose-200 shrink-0">
                        <ShieldAlert className="w-3 h-3 shrink-0" aria-hidden="true" />
                        Sensitive
                      </span>
                    ) : item.highSlaRiskCount > 0 ? (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 shrink-0 whitespace-nowrap">
                        {item.highSlaRiskCount} SLA Risk
                      </span>
                    ) : null}
                  </div>

                  <p className="text-xs text-[#475569] line-clamp-2 leading-relaxed">
                    {d.service_scope}
                  </p>
                </div>

                {/* Clean 3-Stat Strip */}
                <div className="grid grid-cols-3 gap-1.5 sm:gap-2 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] px-2.5 sm:px-3 py-2.5 text-center tabular-nums">
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-amber-700">{item.openCount}</div>
                    <div className="text-[10px] font-medium text-[#64748B] truncate">Open</div>
                  </div>
                  <div className="border-x border-[#E2E8F0] min-w-0">
                    <div className="text-sm font-bold text-emerald-700">{item.resolvedCount}</div>
                    <div className="text-[10px] font-medium text-[#64748B] truncate">Resolved</div>
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-[#172033]">{item.avgResolutionDays}d</div>
                    <div className="text-[10px] font-medium text-[#64748B] truncate">Avg Time</div>
                  </div>
                </div>

                {/* Minimal Footer */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                  <div className="text-[11px] text-[#64748B] flex flex-wrap items-center gap-x-1.5 gap-y-0.5 min-w-0">
                    <span>{item.categoriesCount} services</span>
                    {item.activeIncidentCount > 0 && (
                      <span className="text-amber-700 font-semibold whitespace-nowrap">
                        • {item.activeIncidentCount} clusters
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0 ml-auto">
                    <Link
                      href={`/staff?dept=${d.department_id}`}
                      className="min-h-[34px] px-2.5 py-1.5 rounded-lg text-xs font-semibold text-[#64748B] hover:text-[#142B4A] hover:bg-[#F8FAFC] inline-flex items-center justify-center transition"
                    >
                      Staff
                    </Link>
                    <Link
                      href={`/departments/${d.department_id}`}
                      className="min-h-[34px] inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg bg-[#EFF6FF] text-[#142B4A] group-hover:bg-[#142B4A] group-hover:text-white text-xs font-semibold transition"
                    >
                      Open
                      <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    </Link>
                  </div>
                </div>
              </article>
            );
          })}

          {filtered.length === 0 && (
            <div className="col-span-full bg-white rounded-2xl border border-[#E2E8F0] p-8 text-center space-y-2">
              <div className="text-sm font-semibold text-[#172033]">
                No departments match your current filter.
              </div>
              <button
                type="button"
                onClick={resetFilters}
                className="px-3.5 py-1.5 rounded-lg bg-[#142B4A] text-white text-xs font-semibold hover:bg-[#1D3B63]"
              >
                Reset Filters
              </button>
            </div>
          )}
        </section>
      ) : (
        <section className="bg-white rounded-xl sm:rounded-2xl border border-[#E2E8F0] p-3.5 sm:p-5 shadow-sm overflow-x-auto">
          <table className="w-full min-w-[660px] text-xs text-left tabular-nums">
            <thead>
              <tr className="border-b border-[#E2E8F0] text-[#64748B] uppercase text-[11px] whitespace-nowrap">
                <th className="py-2.5 pr-3">Department</th>
                <th className="py-2.5 px-2.5 text-right">Services</th>
                <th className="py-2.5 px-2.5 text-right">Open</th>
                <th className="py-2.5 px-2.5 text-right">Resolved</th>
                <th className="py-2.5 px-2.5 text-right">Avg Days</th>
                <th className="py-2.5 px-2.5 text-right">Clusters</th>
                <th className="py-2.5 pl-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9]">
              {filtered.map((item) => {
                const d = item.department;
                const theme = getDepartmentTheme(d.department_id);
                return (
                  <tr key={d.department_id} className="hover:bg-[#F8FAFC] transition">
                    <td className="py-3 pr-3 min-w-[230px]">
                      <div className="flex items-center gap-2.5">
                        <span
                          className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 ${theme.iconBox}`}
                        >
                          <DepartmentIcon id={d.department_id} className="w-4 h-4" />
                        </span>
                        <div>
                          <div className="font-bold text-[#172033] flex items-center gap-1.5">
                            <span className="font-mono text-[#64748B]">{d.department_id}</span>
                            <span>{d.department_name}</span>
                            {item.hasSensitivePolicy && (
                              <span className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-semibold">
                                Sensitive
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-[#64748B] line-clamp-1">{d.service_scope}</div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-2.5 text-right text-[#475569]">{item.categoriesCount}</td>
                    <td className="py-3 px-2.5 text-right font-bold text-amber-700">{item.openCount}</td>
                    <td className="py-3 px-2.5 text-right font-bold text-emerald-700">{item.resolvedCount}</td>
                    <td className="py-3 px-2.5 text-right font-semibold text-[#172033]">{item.avgResolutionDays}d</td>
                    <td className="py-3 px-2.5 text-right text-amber-700 font-semibold">{item.activeIncidentCount}</td>
                    <td className="py-3 pl-2.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <Link
                          href={`/staff?dept=${d.department_id}`}
                          className="px-2.5 py-1.5 rounded-lg text-[#64748B] hover:bg-[#F8FAFC] font-semibold"
                        >
                          Staff
                        </Link>
                        <Link
                          href={`/departments/${d.department_id}`}
                          className="px-2.5 py-1.5 rounded-lg bg-[#EFF6FF] hover:bg-[#142B4A] text-[#142B4A] hover:text-white font-semibold transition"
                        >
                          Open
                        </Link>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-[#64748B]">
                    No departments match your current filter.{" "}
                    <button
                      type="button"
                      onClick={resetFilters}
                      className="text-[#142B4A] font-semibold underline"
                    >
                      Reset
                    </button>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </section>
      )}
    </main>
  );
}
