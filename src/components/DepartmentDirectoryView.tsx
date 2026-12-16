"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpDown,
  Building2,
  FileText,
  Layers,
  Search,
  ShieldAlert,
} from "lucide-react";
import { DepartmentIcon, getDepartmentHealthStatus } from "@/components/DepartmentIcon";
import type { DepartmentSummary } from "@/lib/grievance-service";

type DirectorySort = "ID" | "OPEN_DESC" | "RISK_DESC" | "AVG_DESC" | "AVG_ASC";

export function DepartmentDirectoryView({
  summaries,
}: {
  summaries: DepartmentSummary[];
}) {
  const [search, setSearch] = useState("");
  const [mode, setMode] = useState<"ALL" | "SENSITIVE" | "SLA_RISK">("ALL");
  const [sortBy, setSortBy] = useState<DirectorySort>("ID");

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
      if (mode === "SLA_RISK") return item.highSlaRiskCount > 0;
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === "OPEN_DESC") return b.openCount - a.openCount;
      if (sortBy === "RISK_DESC") return b.highSlaRiskCount - a.highSlaRiskCount || b.openCount - a.openCount;
      if (sortBy === "AVG_DESC") return b.avgResolutionDays - a.avgResolutionDays;
      if (sortBy === "AVG_ASC") return a.avgResolutionDays - b.avgResolutionDays;
      return a.department.department_id.localeCompare(b.department.department_id);
    });
  }, [summaries, search, mode, sortBy]);

  const topHotspots = useMemo(
    () =>
      [...summaries]
        .sort((a, b) => b.highSlaRiskCount - a.highSlaRiskCount || b.openCount - a.openCount)
        .slice(0, 3),
    [summaries]
  );

  const totals = useMemo(() => {
    return summaries.reduce(
      (acc, s) => {
        acc.total += s.total;
        acc.open += s.openCount;
        acc.risk += s.highSlaRiskCount;
        acc.sensitive += s.sensitiveCount;
        return acc;
      },
      { total: 0, open: 0, risk: 0, sensitive: 0 }
    );
  }, [summaries]);

  return (
    <main className="max-w-6xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-10 flex-1 space-y-6">
      <section className="bg-white rounded-2xl border border-[#cde4d8] p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2 max-w-3xl">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#e8f5ee] text-[#143d2b] text-xs font-semibold border border-[#cde4d8]">
              <Building2 className="w-3.5 h-3.5" />
              20 Connected District Departments (D001–D020)
            </span>
            <h1 className="text-2xl sm:text-3xl font-bold text-[#102a1e]">
              Nanded District Department Directory
            </h1>
            <p className="text-sm text-[#2f4f3f]">
              Every department below has its own live operational page connected to Citizen Submission,
              Ticket Tracking, Category Master Safety Rules, Root-Incident Clusters, and the Staff Workbench.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              href="/citizen?tab=submit"
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#143d2b] hover:bg-[#1b4d36] text-white text-xs font-semibold transition"
            >
              <FileText className="w-3.5 h-3.5" />
              Submit Complaint
            </Link>
            <Link
              href="/staff"
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#e8f5ee] hover:bg-[#d8ede1] text-[#143d2b] border border-[#cde4d8] text-xs font-semibold transition"
            >
              Open Staff Workbench
            </Link>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-5 pt-5 border-t border-[#e2efe8]">
          <div className="rounded-xl bg-[#f4f9f6] border border-[#cde4d8] p-3">
            <div className="text-[11px] font-semibold text-[#527061] uppercase">Departments</div>
            <div className="text-2xl font-bold text-[#102a1e] mt-0.5">{summaries.length}</div>
          </div>
          <div className="rounded-xl bg-[#f4f9f6] border border-[#cde4d8] p-3">
            <div className="text-[11px] font-semibold text-[#527061] uppercase">Total Grievances</div>
            <div className="text-2xl font-bold text-[#102a1e] mt-0.5">{totals.total}</div>
          </div>
          <div className="rounded-xl bg-amber-50 border border-amber-200 p-3">
            <div className="text-[11px] font-semibold text-amber-800 uppercase">Open Queue</div>
            <div className="text-2xl font-bold text-amber-900 mt-0.5">{totals.open}</div>
          </div>
          <div className="rounded-xl bg-rose-50 border border-rose-200 p-3">
            <div className="text-[11px] font-semibold text-rose-800 uppercase">High SLA Risk / Sensitive</div>
            <div className="text-2xl font-bold text-rose-900 mt-0.5">
              {totals.risk} / {totals.sensitive}
            </div>
          </div>
        </div>
      </section>

      <section className="bg-white rounded-2xl border border-[#cde4d8] p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="w-4 h-4 text-[#527061] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search department ID (D001), name, or service scope..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-[#cde4d8] bg-[#f4f9f6] text-sm text-[#102a1e] focus:outline-none focus:ring-2 focus:ring-[#143d2b]/30"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: "ALL", label: "All 20 Departments" },
              { id: "SENSITIVE", label: "Sensitive Policy" },
              { id: "SLA_RISK", label: "High SLA Risk" },
            ] as const
          ).map((btn) => (
            <button
              key={btn.id}
              type="button"
              onClick={() => setMode(btn.id)}
              className={`px-3 py-2 rounded-xl text-xs font-semibold border transition ${
                mode === btn.id
                  ? "bg-[#143d2b] text-white border-[#143d2b]"
                  : "bg-[#f4f9f6] text-[#143d2b] border-[#cde4d8] hover:bg-[#e8f5ee]"
              }`}
            >
              {btn.label}
            </button>
          ))}

          <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-[#cde4d8] bg-[#f4f9f6] text-xs font-semibold text-[#143d2b]">
            <ArrowUpDown className="w-3.5 h-3.5 text-[#527061]" />
            <select
              aria-label="Sort departments"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as DirectorySort)}
              className="bg-transparent focus:outline-none"
            >
              <option value="ID">Sort: ID (D001–D020)</option>
              <option value="OPEN_DESC">Sort: Most Open Queue</option>
              <option value="RISK_DESC">Sort: Highest SLA Risk</option>
              <option value="AVG_DESC">Sort: Slowest Turnaround</option>
              <option value="AVG_ASC">Sort: Fastest Turnaround</option>
            </select>
          </label>
        </div>
      </section>

      {/* Busiest / Highest Attention Strip */}
      <section className="bg-[#e8f5ee] rounded-2xl border border-[#cde4d8] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-bold text-[#143d2b] flex items-center gap-1.5">
          <AlertTriangle className="w-3.5 h-3.5 text-amber-700" />
          Highest Workload Watch:
        </span>
        <div className="flex flex-wrap gap-2">
          {topHotspots.map((spot) => (
            <Link
              key={spot.department.department_id}
              href={`/departments/${spot.department.department_id}`}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white border border-[#cde4d8] hover:border-[#143d2b] text-[#102a1e] font-semibold transition"
            >
              <DepartmentIcon id={spot.department.department_id} className="w-3.5 h-3.5 text-[#143d2b]" />
              <span>{spot.department.department_id}</span>
              <span className="text-amber-700">({spot.openCount} open</span>
              {spot.highSlaRiskCount > 0 && (
                <span className="text-rose-700">• {spot.highSlaRiskCount} risk</span>
              )}
              <span>)</span>
            </Link>
          ))}
        </div>
      </section>

      <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filtered.map((item) => {
          const d = item.department;
          const health = getDepartmentHealthStatus(item.highSlaRiskCount, item.hasSensitivePolicy);
          return (
            <article
              key={d.department_id}
              className="bg-white rounded-2xl border border-[#cde4d8] p-5 shadow-sm hover:border-[#143d2b] transition flex flex-col justify-between gap-4"
            >
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="w-8 h-8 rounded-xl bg-[#e8f5ee] border border-[#cde4d8] text-[#143d2b] flex items-center justify-center shrink-0">
                      <DepartmentIcon id={d.department_id} className="w-4 h-4" />
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#143d2b] text-white font-mono">
                      {d.department_id}
                    </span>
                  </div>
                  <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${health.cls}`}>
                    {health.label}
                  </span>
                </div>

                <h2 className="font-bold text-base text-[#102a1e] leading-snug">
                  {d.department_name}
                </h2>
                <p className="text-xs text-[#2f4f3f] line-clamp-2">{d.service_scope}</p>

                <div className="flex flex-wrap gap-1.5">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#f4f9f6] text-[#2f4f3f] border border-[#cde4d8]">
                    <Layers className="w-3 h-3" />
                    {item.categoriesCount} Categories
                  </span>
                  {item.hasSensitivePolicy && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-rose-50 text-rose-800 border border-rose-200">
                      <ShieldAlert className="w-3 h-3" />
                      Sensitive Rules
                    </span>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-4 gap-2 py-2.5 border-y border-[#e2efe8] text-center">
                <div>
                  <div className="text-sm font-bold text-[#102a1e]">{item.total}</div>
                  <div className="text-[10px] text-[#527061]">Total</div>
                </div>
                <div>
                  <div className="text-sm font-bold text-amber-700">{item.openCount}</div>
                  <div className="text-[10px] text-[#527061]">Open</div>
                </div>
                <div>
                  <div className="text-sm font-bold text-rose-700">{item.highSlaRiskCount}</div>
                  <div className="text-[10px] text-[#527061]">SLA Risk</div>
                </div>
                <div>
                  <div className="text-sm font-bold text-[#143d2b]">{item.avgResolutionDays}d</div>
                  <div className="text-[10px] text-[#527061]">Avg Days</div>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 text-[11px] text-[#527061]">
                <span className="font-mono truncate">{d.mock_webhook_id}</span>
                {item.activeIncidentCount > 0 && (
                  <span className="inline-flex items-center gap-1 text-amber-800 font-semibold shrink-0">
                    <AlertTriangle className="w-3 h-3" />
                    {item.activeIncidentCount} Clusters
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                <Link
                  href={`/departments/${d.department_id}`}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#143d2b] hover:bg-[#1b4d36] text-white text-xs font-semibold transition"
                >
                  Open {d.department_id} Page
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
                <Link
                  href={`/staff?dept=${d.department_id}`}
                  className="px-3 py-2 rounded-xl bg-[#e8f5ee] hover:bg-[#d8ede1] text-[#143d2b] border border-[#cde4d8] text-xs font-semibold transition"
                >
                  Staff Queue
                </Link>
              </div>
            </article>
          );
        })}
        {filtered.length === 0 && (
          <div className="col-span-full bg-white rounded-2xl border border-[#cde4d8] p-8 text-center text-sm text-[#527061]">
            No departments match your current search or filter.
          </div>
        )}
      </section>
    </main>
  );
}
