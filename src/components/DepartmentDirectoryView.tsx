"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  ArrowUpDown,
  Building2,
  FileText,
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
    <main className="max-w-6xl w-full mx-auto px-4 sm:px-6 py-7 sm:py-9 flex-1 space-y-5">
      {/* Clean Compact Header */}
      <section className="flex flex-wrap items-end justify-between gap-4 pb-4 border-b border-[#dcebe2]">
        <div className="space-y-1.5 max-w-2xl">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#143d2b]">
            <Building2 className="w-3.5 h-3.5" />
            <span>Nanded District • {summaries.length} Departments</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#102a1e] tracking-tight">
            District Department Directory
          </h1>
          <p className="text-sm text-[#4a6658]">
            Choose a department to view covered services, track complaints, or file a new grievance.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/citizen?tab=submit"
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#143d2b] hover:bg-[#1b4d36] text-white text-xs font-semibold shadow-sm transition"
          >
            <FileText className="w-3.5 h-3.5" />
            Submit Complaint
          </Link>
          <Link
            href="/staff"
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white hover:bg-[#eef6f1] text-[#143d2b] border border-[#cde4d8] text-xs font-semibold transition"
          >
            Staff Workbench
          </Link>
        </div>
      </section>

      {/* Lightweight District Summary Strip */}
      <section className="flex flex-wrap items-center justify-between gap-3 text-xs bg-white rounded-xl border border-[#dcebe2] px-4 py-2.5 shadow-[0_1px_2px_rgba(16,42,30,0.03)] tabular-nums">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-1.5 text-[#4a6658]">
          <span>
            <strong className="text-[#102a1e] font-bold">{summaries.length}</strong> Departments
          </span>
          <span>
            <strong className="text-[#102a1e] font-bold">{totals.total}</strong> Total Cases
          </span>
          <span>
            <strong className="text-amber-700 font-bold">{totals.open}</strong> Open Queue
          </span>
          <span>
            <strong className="text-emerald-700 font-bold">{totals.resolved}</strong> Resolved
          </span>
        </div>
        <span className="text-[11px] text-[#527061]">
          Showing {filtered.length} of {summaries.length} departments
        </span>
      </section>

      {/* Single Unified Search & Filter Toolbar */}
      <section className="bg-white rounded-2xl border border-[#dcebe2] p-3.5 shadow-[0_1px_3px_rgba(16,42,30,0.04)] flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-[#527061] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search department name, ID (D001), or service..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-[#dcebe2] bg-[#f7faf8] text-xs sm:text-sm text-[#102a1e] placeholder:text-[#6b8577] focus:outline-none focus:ring-2 focus:ring-[#143d2b]/25"
          />
        </div>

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
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                mode === btn.id
                  ? "bg-[#143d2b] text-white"
                  : "bg-[#f4f9f6] text-[#2f4f3f] hover:bg-[#e6f2eb]"
              }`}
            >
              {btn.label}
            </button>
          ))}

          <label className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#dcebe2] bg-[#f7faf8] text-xs font-semibold text-[#2f4f3f]">
            <ArrowUpDown className="w-3.5 h-3.5 text-[#527061]" />
            <select
              aria-label="Sort departments"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as DirectorySort)}
              className="bg-transparent focus:outline-none"
            >
              <option value="ID">ID (D001–D020)</option>
              <option value="OPEN_DESC">Most Open</option>
              <option value="CLUSTERS_DESC">Most Clusters</option>
              <option value="RESOLVED_DESC">Most Resolved</option>
              <option value="AVG_ASC">Fastest Avg Days</option>
            </select>
          </label>

          <div
            className="inline-flex rounded-lg bg-[#f4f9f6] p-0.5 border border-[#dcebe2]"
            role="group"
            aria-label="Directory layout"
          >
            <button
              type="button"
              onClick={() => setViewType("cards")}
              title="Card Grid View"
              aria-label="Card Grid View"
              className={`p-1.5 rounded-md transition ${
                viewType === "cards"
                  ? "bg-white text-[#143d2b] shadow-sm"
                  : "text-[#527061] hover:text-[#143d2b]"
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setViewType("table")}
              title="Table Scorecard View"
              aria-label="Table Scorecard View"
              className={`p-1.5 rounded-md transition ${
                viewType === "table"
                  ? "bg-white text-[#143d2b] shadow-sm"
                  : "text-[#527061] hover:text-[#143d2b]"
              }`}
            >
              <Table2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </section>

      {/* Clean Airy Department Cards */}
      {viewType === "cards" ? (
        <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((item) => {
            const d = item.department;
            const theme = getDepartmentTheme(d.department_id);

            return (
              <article
                key={d.department_id}
                className="group bg-white rounded-2xl border border-[#dcebe2] p-5 shadow-[0_1px_3px_rgba(16,42,30,0.04)] hover:border-[#143d2b]/50 hover:shadow-md transition-all flex flex-col justify-between gap-4"
              >
                {/* Header: Icon + Dept Name + Optional Single Alert Pill */}
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${theme.iconBox}`}
                      >
                        <DepartmentIcon id={d.department_id} className="w-5 h-5" />
                      </span>
                      <div className="min-w-0">
                        <div className="text-[11px] font-mono font-bold text-[#527061]">
                          {d.department_id}
                        </div>
                        <h2 className="font-bold text-[15px] text-[#102a1e] leading-snug truncate">
                          {d.department_name}
                        </h2>
                      </div>
                    </div>

                    {item.hasSensitivePolicy ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-50 text-rose-700 border border-rose-200 shrink-0">
                        <ShieldAlert className="w-3 h-3" />
                        Sensitive
                      </span>
                    ) : item.highSlaRiskCount > 0 ? (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 shrink-0">
                        {item.highSlaRiskCount} SLA Risk
                      </span>
                    ) : null}
                  </div>

                  <p className="text-xs text-[#4a6658] line-clamp-2 leading-relaxed">
                    {d.service_scope}
                  </p>
                </div>

                {/* Clean 3-Stat Strip */}
                <div className="grid grid-cols-3 gap-2 rounded-xl bg-[#f7faf8] border border-[#e7f0eb] px-3 py-2.5 text-center tabular-nums">
                  <div>
                    <div className="text-sm font-bold text-amber-700">{item.openCount}</div>
                    <div className="text-[10px] font-medium text-[#527061]">Open</div>
                  </div>
                  <div className="border-x border-[#e2ece6]">
                    <div className="text-sm font-bold text-emerald-700">{item.resolvedCount}</div>
                    <div className="text-[10px] font-medium text-[#527061]">Resolved</div>
                  </div>
                  <div>
                    <div className="text-sm font-bold text-[#102a1e]">{item.avgResolutionDays}d</div>
                    <div className="text-[10px] font-medium text-[#527061]">Avg Time</div>
                  </div>
                </div>

                {/* Minimal Footer */}
                <div className="flex items-center justify-between gap-2 pt-1">
                  <div className="text-[11px] text-[#527061] flex items-center gap-2">
                    <span>{item.categoriesCount} services</span>
                    {item.activeIncidentCount > 0 && (
                      <span className="text-amber-700 font-semibold">
                        • {item.activeIncidentCount} clusters
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <Link
                      href={`/staff?dept=${d.department_id}`}
                      className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-[#527061] hover:text-[#143d2b] hover:bg-[#f4f9f6] transition"
                    >
                      Staff
                    </Link>
                    <Link
                      href={`/departments/${d.department_id}`}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#e8f5ee] text-[#143d2b] group-hover:bg-[#143d2b] group-hover:text-white text-xs font-semibold transition"
                    >
                      Open
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                </div>
              </article>
            );
          })}

          {filtered.length === 0 && (
            <div className="col-span-full bg-white rounded-2xl border border-[#dcebe2] p-8 text-center space-y-2">
              <div className="text-sm font-semibold text-[#102a1e]">
                No departments match your current filter.
              </div>
              <button
                type="button"
                onClick={resetFilters}
                className="px-3.5 py-1.5 rounded-lg bg-[#143d2b] text-white text-xs font-semibold hover:bg-[#1b4d36]"
              >
                Reset Filters
              </button>
            </div>
          )}
        </section>
      ) : (
        <section className="bg-white rounded-2xl border border-[#dcebe2] p-5 shadow-sm overflow-x-auto">
          <table className="w-full text-xs text-left tabular-nums">
            <thead>
              <tr className="border-b border-[#dcebe2] text-[#527061] uppercase text-[11px]">
                <th className="py-2.5 pr-3">Department</th>
                <th className="py-2.5 pr-3 text-right">Services</th>
                <th className="py-2.5 pr-3 text-right">Open</th>
                <th className="py-2.5 pr-3 text-right">Resolved</th>
                <th className="py-2.5 pr-3 text-right">Avg Days</th>
                <th className="py-2.5 pr-3 text-right">Clusters</th>
                <th className="py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#edf4f0]">
              {filtered.map((item) => {
                const d = item.department;
                const theme = getDepartmentTheme(d.department_id);
                return (
                  <tr key={d.department_id} className="hover:bg-[#f7faf8] transition">
                    <td className="py-3 pr-3">
                      <div className="flex items-center gap-2.5">
                        <span
                          className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 ${theme.iconBox}`}
                        >
                          <DepartmentIcon id={d.department_id} className="w-4 h-4" />
                        </span>
                        <div>
                          <div className="font-bold text-[#102a1e] flex items-center gap-1.5">
                            <span className="font-mono text-[#527061]">{d.department_id}</span>
                            <span>{d.department_name}</span>
                            {item.hasSensitivePolicy && (
                              <span className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-semibold">
                                Sensitive
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-[#527061] line-clamp-1">{d.service_scope}</div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 pr-3 text-right text-[#4a6658]">{item.categoriesCount}</td>
                    <td className="py-3 pr-3 text-right font-bold text-amber-700">{item.openCount}</td>
                    <td className="py-3 pr-3 text-right font-bold text-emerald-700">{item.resolvedCount}</td>
                    <td className="py-3 pr-3 text-right font-semibold text-[#102a1e]">{item.avgResolutionDays}d</td>
                    <td className="py-3 pr-3 text-right text-amber-700 font-semibold">{item.activeIncidentCount}</td>
                    <td className="py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <Link
                          href={`/staff?dept=${d.department_id}`}
                          className="px-2.5 py-1.5 rounded-lg text-[#527061] hover:bg-[#f4f9f6] font-semibold"
                        >
                          Staff
                        </Link>
                        <Link
                          href={`/departments/${d.department_id}`}
                          className="px-2.5 py-1.5 rounded-lg bg-[#e8f5ee] hover:bg-[#143d2b] text-[#143d2b] hover:text-white font-semibold transition"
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
                  <td colSpan={7} className="py-8 text-center text-[#527061]">
                    No departments match your current filter.{" "}
                    <button
                      type="button"
                      onClick={resetFilters}
                      className="text-[#143d2b] font-semibold underline"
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
