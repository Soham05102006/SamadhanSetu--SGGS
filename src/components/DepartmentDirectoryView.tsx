"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  FileText,
  Layers,
  Search,
  ShieldAlert,
} from "lucide-react";
import type { DepartmentSummary } from "@/lib/grievance-service";

export function DepartmentDirectoryView({
  summaries,
}: {
  summaries: DepartmentSummary[];
}) {
  const [search, setSearch] = useState("");
  const [mode, setMode] = useState<"ALL" | "SENSITIVE" | "SLA_RISK">("ALL");

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return summaries.filter((item) => {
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
  }, [summaries, search, mode]);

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
    <main className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-10 flex-1 space-y-6">
      <section className="bg-white rounded-xl border border-[#E2E8F0] p-6 sm:p-7 shadow-[0_1px_2px_rgba(20,43,73,0.04)]">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2 max-w-3xl">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F8FAFC] text-[#142B49] text-xs font-semibold border border-[#E2E8F0]">
              <Building2 className="w-3.5 h-3.5 text-[#2563EB]" />
              20 Connected District Departments (D001–D020)
            </span>
            <h1 className="text-2xl sm:text-3xl font-bold text-[#142B49] tracking-tight">
              Nanded District Department Directory
            </h1>
            <p className="text-sm text-[#64748B]">
              Every department below has its own operational page connected to Citizen Submission,
              Ticket Tracking, Category Master Safety Rules, Root-Incident Clusters, and the Staff Workbench.
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <Link
              href="/citizen?tab=submit"
              className="inline-flex items-center gap-1.5 px-4.5 py-2.5 rounded-xl bg-[#142B49] hover:bg-[#2563EB] text-white text-xs font-semibold transition-all shadow-xs"
            >
              <FileText className="w-3.5 h-3.5" />
              Submit Complaint
            </Link>
            <Link
              href="/staff"
              className="inline-flex items-center gap-1.5 px-4.5 py-2.5 rounded-xl bg-[#EFF6FF] hover:bg-blue-100 text-[#142B49] border border-blue-200/80 text-xs font-semibold transition-all"
            >
              Open Staff Workbench
            </Link>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5 mt-6 pt-6 border-t border-[#E2E8F0]">
          <div className="rounded-2xl bg-[#F8FAFC] border border-[#E2E8F0] p-4">
            <div className="text-[11px] font-semibold text-[#64748B] uppercase">Departments</div>
            <div className="text-2xl font-bold text-[#172B4D] mt-0.5 tabular-nums">{summaries.length}</div>
          </div>
          <div className="rounded-2xl bg-[#F8FAFC] border border-[#E2E8F0] p-4">
            <div className="text-[11px] font-semibold text-[#64748B] uppercase">Total Grievances</div>
            <div className="text-2xl font-bold text-[#142B49] mt-0.5 tabular-nums">{totals.total}</div>
          </div>
          <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4">
            <div className="text-[11px] font-semibold text-amber-800 uppercase">Open Queue</div>
            <div className="text-2xl font-bold text-amber-900 mt-0.5 tabular-nums">{totals.open}</div>
          </div>
          <div className="rounded-2xl bg-rose-50 border border-rose-200 p-4">
            <div className="text-[11px] font-semibold text-rose-800 uppercase">High SLA Risk / Sensitive</div>
            <div className="text-2xl font-bold text-rose-900 mt-0.5 tabular-nums">
              {totals.risk} / {totals.sensitive}
            </div>
          </div>
        </div>
      </section>

      <section className="bg-white rounded-2xl border border-[#E2E8F0] p-4 shadow-[0_1px_2px_rgba(20,43,73,0.04)] flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search department ID (D001), name, or service scope..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-sm text-[#172B4D] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25"
          />
        </div>
        <div className="flex flex-wrap gap-2">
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
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                mode === btn.id
                  ? "bg-[#142B49] text-white border-[#142B49]"
                  : "bg-[#F8FAFC] text-[#172B4D] border-[#E2E8F0] hover:bg-[#F1F5F9]"
              }`}
            >
              {btn.label}
            </button>
          ))}
        </div>
      </section>

      <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filtered.map((item) => {
          const d = item.department;
          return (
            <article
              key={d.department_id}
              className="bg-white rounded-2xl border border-[#E2E8F0] p-5 shadow-[0_1px_2px_rgba(20,43,73,0.04)] ss-card-hover flex flex-col justify-between gap-4"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="px-2.5 py-0.5 rounded-md text-xs font-mono font-bold bg-[#F8FAFC] text-[#142B49] border border-[#E2E8F0]">
                    {d.department_id}
                  </span>
                  {item.hasSensitivePolicy ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-rose-50 text-rose-800 border border-rose-200">
                      <ShieldAlert className="w-3 h-3" />
                      Sensitive Rules
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-[#F0FDFA] text-[#0D9488] border border-[#0D9488]/25">
                      <Layers className="w-3 h-3" />
                      {item.categoriesCount} Categories
                    </span>
                  )}
                </div>

                <h2 className="font-bold text-base text-[#172B4D] leading-snug">
                  {d.department_name}
                </h2>
                <p className="text-xs text-[#64748B] line-clamp-2">{d.service_scope}</p>
              </div>

              <div className="grid grid-cols-4 gap-2 py-2.5 border-y border-[#E2E8F0]/80 text-center">
                <div>
                  <div className="text-sm font-bold text-[#172B4D] tabular-nums">{item.total}</div>
                  <div className="text-[10px] text-[#64748B]">Total</div>
                </div>
                <div>
                  <div className="text-sm font-bold text-amber-700 tabular-nums">{item.openCount}</div>
                  <div className="text-[10px] text-[#64748B]">Open</div>
                </div>
                <div>
                  <div className="text-sm font-bold text-rose-700 tabular-nums">{item.highSlaRiskCount}</div>
                  <div className="text-[10px] text-[#64748B]">SLA Risk</div>
                </div>
                <div>
                  <div className="text-sm font-bold text-[#0D9488] tabular-nums">{item.avgResolutionDays}d</div>
                  <div className="text-[10px] text-[#64748B]">Avg Days</div>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 text-[11px] text-[#64748B]">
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
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#142B49] hover:bg-[#2563EB] text-white text-xs font-semibold transition"
                >
                  Open {d.department_id} Page
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
                <Link
                  href={`/staff?dept=${d.department_id}`}
                  className="px-3 py-2 rounded-xl bg-[#EFF6FF] hover:bg-blue-100 text-[#142B49] border border-blue-200/80 text-xs font-semibold transition"
                >
                  Staff Queue
                </Link>
              </div>
            </article>
          );
        })}
      </section>
    </main>
  );
}
