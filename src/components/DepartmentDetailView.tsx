"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  ExternalLink,
  FileText,
  Layers,
  Lock,
  Search,
  ShieldAlert,
} from "lucide-react";
import { PolicyFlagBadge, PriorityBadge, StatusBadge } from "@/components/Badges";
import type {
  CategoryRecord,
  DepartmentRecord,
  GrievanceRecord,
  IncidentRecord,
} from "@/lib/types";

export interface DepartmentOverviewData {
  department: DepartmentRecord;
  allDepartments: Array<{ department_id: string; department_name: string }>;
  relatedCells: DepartmentRecord[];
  categories: CategoryRecord[];
  metrics: {
    total: number;
    openCount: number;
    resolvedCount: number;
    highSlaRiskCount: number;
    sensitiveCount: number;
    aiAutoClosedCount: number;
    humanResolvedCount: number;
    avgResolutionDays: number;
    slaCompliancePct: number;
  };
  talukaBreakdown: Array<{ taluka: string; count: number }>;
  incidents: IncidentRecord[];
  grievances: GrievanceRecord[];
}

export function DepartmentDetailView({ data }: { data: DepartmentOverviewData }) {
  const {
    department,
    allDepartments,
    relatedCells,
    categories,
    metrics,
    talukaBreakdown,
    incidents,
    grievances,
  } = data;

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [priorityFilter, setPriorityFilter] = useState("ALL");
  const [talukaFilter, setTalukaFilter] = useState("ALL");
  const [sensitiveFilter, setSensitiveFilter] = useState<"ALL" | "SENSITIVE" | "STANDARD">("ALL");
  const [page, setPage] = useState(1);
  const pageSize = 20;

  const talukas = useMemo(
    () => Array.from(new Set(grievances.map((g) => g.broad_location_taluka))).sort(),
    [grievances]
  );

  const filteredGrievances = useMemo(() => {
    const q = search.trim().toLowerCase();
    return grievances.filter((g) => {
      if (statusFilter !== "ALL" && g.status !== statusFilter) return false;
      if (priorityFilter !== "ALL" && g.priority !== priorityFilter) return false;
      if (talukaFilter !== "ALL" && g.broad_location_taluka !== talukaFilter) return false;
      if (sensitiveFilter === "SENSITIVE" && !g.sensitive) return false;
      if (sensitiveFilter === "STANDARD" && g.sensitive) return false;
      if (
        q &&
        !`${g.grievance_id} ${g.complaint_text} ${g.subcategory} ${g.broad_location_taluka} ${g.broad_location_locality}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [grievances, search, statusFilter, priorityFilter, talukaFilter, sensitiveFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredGrievances.length / pageSize));
  const pagedGrievances = filteredGrievances.slice((page - 1) * pageSize, page * pageSize);

  return (
    <div className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 flex-1 grid grid-cols-1 lg:grid-cols-[260px_1fr] gap-6">
      {/* Connected 20-Department Sidebar Switcher */}
      <aside className="bg-white rounded-xl border border-[#E2E8F0] p-4 shadow-[0_1px_2px_rgba(20,43,73,0.04)] h-fit lg:sticky lg:top-20">
        <div className="flex items-center justify-between mb-3">
          <span className="text-xs font-bold uppercase tracking-wider text-[#64748B]">
            All 20 Departments
          </span>
          <Link
            href="/departments"
            className="text-xs font-semibold text-[#2563EB] hover:underline"
          >
            Directory
          </Link>
        </div>
        <nav className="space-y-1 max-h-[68vh] overflow-y-auto pr-1" aria-label="Department pages">
          {allDepartments.map((d) => {
            const active = d.department_id === department.department_id;
            return (
              <Link
                key={d.department_id}
                href={`/departments/${d.department_id}`}
                className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs transition ${
                  active
                    ? "bg-[#142B49] text-white font-semibold"
                    : "text-[#334155] hover:bg-slate-100 hover:text-[#142B49]"
                }`}
              >
                <span className="truncate">{d.department_name}</span>
                <span className={`font-mono text-[10px] shrink-0 ${active ? "text-blue-200" : "text-[#64748B]"}`}>
                  {d.department_id}
                </span>
              </Link>
            );
          })}
        </nav>
      </aside>

      {/* Main Department Workspace */}
      <main className="space-y-5 min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/departments"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#142B49] hover:text-[#2563EB]"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to All 20 Departments
          </Link>
          <span className="text-[11px] px-2.5 py-1 rounded-md bg-amber-50 text-amber-900 border border-amber-200 font-medium">
            {department.notes}
          </span>
        </div>

        {/* Hero Department Card */}
        <section className="bg-white rounded-xl border border-[#E2E8F0] p-6 shadow-[0_1px_2px_rgba(20,43,73,0.04)] space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1.5 max-w-2xl">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-mono font-bold bg-[#142B49] text-white">
                  <Building2 className="w-3.5 h-3.5" />
                  {department.department_id}
                </span>
                <span className="px-2.5 py-0.5 rounded-md text-xs font-semibold bg-blue-50 text-[#142B49] border border-blue-200">
                  {department.jurisdiction_type}
                </span>
                <span className="px-2.5 py-0.5 rounded-md text-xs font-mono bg-slate-100 text-[#334155] border border-[#E2E8F0]">
                  {department.mock_webhook_id}
                </span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-bold text-[#172B4D]">
                {department.department_name}
              </h1>
              <p className="text-sm text-[#64748B]">{department.service_scope}</p>
            </div>

            <div className="flex flex-wrap gap-2">
              <Link
                href="/citizen?tab=submit"
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#142B49] hover:bg-[#1D3B63] text-white text-xs font-semibold transition"
              >
                <FileText className="w-3.5 h-3.5" />
                Submit Complaint
              </Link>
              <Link
                href={`/staff?dept=${department.department_id}`}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-[#142B49] border border-blue-200 text-xs font-semibold transition"
              >
                <ExternalLink className="w-3.5 h-3.5 text-[#2563EB]" />
                Open in Staff Workbench
              </Link>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 pt-3 border-t border-slate-100 text-xs text-[#334155]">
            <span className="px-2.5 py-1 rounded-md bg-[#F8FAFC] border border-[#E2E8F0]">
              Demo Email: <code className="font-semibold text-[#142B49]">{department.contact_email_demo}</code>
            </span>
            <span className="px-2.5 py-1 rounded-md bg-[#F8FAFC] border border-[#E2E8F0]">
              Channel: {department.contact_channel}
            </span>
            <span className="px-2.5 py-1 rounded-md bg-[#F8FAFC] border border-[#E2E8F0]">
              Jurisdiction: {department.jurisdiction_mapping}
            </span>
          </div>
        </section>

        {/* KPI Grid */}
        <section className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3">
          <div className="bg-white rounded-xl border border-[#E2E8F0] p-4 shadow-[0_1px_2px_rgba(20,43,73,0.04)]">
            <div className="text-[11px] font-semibold text-[#64748B]">Total Cases</div>
            <div className="text-2xl font-bold text-[#172B4D] mt-1 tabular-nums">{metrics.total}</div>
            <div className="text-[11px] text-[#64748B]">Active + History</div>
          </div>
          <div className="bg-white rounded-xl border border-[#E2E8F0] p-4 shadow-[0_1px_2px_rgba(20,43,73,0.04)]">
            <div className="text-[11px] font-semibold text-[#64748B]">Open Queue</div>
            <div className="text-2xl font-bold text-amber-700 mt-1 tabular-nums">{metrics.openCount}</div>
            <div className="text-[11px] text-[#64748B]">Awaiting resolution</div>
          </div>
          <div className="bg-white rounded-xl border border-[#E2E8F0] p-4 shadow-[0_1px_2px_rgba(20,43,73,0.04)]">
            <div className="text-[11px] font-semibold text-[#64748B]">Resolved / Closed</div>
            <div className="text-2xl font-bold text-emerald-700 mt-1 tabular-nums">{metrics.resolvedCount}</div>
            <div className="text-[11px] text-[#64748B]">
              Human: {metrics.humanResolvedCount} • AI: {metrics.aiAutoClosedCount}
            </div>
          </div>
          <div className="bg-white rounded-xl border border-[#E2E8F0] p-4 shadow-[0_1px_2px_rgba(20,43,73,0.04)]">
            <div className="text-[11px] font-semibold text-[#64748B]">Avg Turnaround</div>
            <div className="text-2xl font-bold text-[#0D9488] mt-1 tabular-nums">{metrics.avgResolutionDays}d</div>
            <div className="text-[11px] text-[#64748B]">SLA Met: {metrics.slaCompliancePct}%</div>
          </div>
          <div className="bg-white rounded-xl border border-[#E2E8F0] p-4 shadow-[0_1px_2px_rgba(20,43,73,0.04)]">
            <div className="text-[11px] font-semibold text-[#64748B]">High SLA Risk</div>
            <div className="text-2xl font-bold text-rose-700 mt-1 tabular-nums">{metrics.highSlaRiskCount}</div>
            <div className="text-[11px] text-[#64748B]">Open high-risk alerts</div>
          </div>
          <div className="bg-white rounded-xl border border-[#E2E8F0] p-4 shadow-[0_1px_2px_rgba(20,43,73,0.04)]">
            <div className="text-[11px] font-semibold text-[#64748B]">Sensitive Cases</div>
            <div className="text-2xl font-bold text-purple-800 mt-1 tabular-nums">{metrics.sensitiveCount}</div>
            <div className="text-[11px] text-[#64748B]">Never auto-closed</div>
          </div>
        </section>

        {/* Category Master Source of Truth */}
        <section className="bg-white rounded-xl border border-[#E2E8F0] p-5 shadow-[0_1px_2px_rgba(20,43,73,0.04)] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-bold text-base text-[#172B4D] flex items-center gap-2">
              <Layers className="w-4 h-4 text-[#2563EB]" />
              Category Master Rules ({categories.length} Categories)
            </h2>
            <span className="text-xs text-[#64748B]">Source of Truth from categories.csv</span>
          </div>

          {categories.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-[#E2E8F0] text-[#64748B] uppercase text-[11px]">
                    <th className="py-2 pr-3">ID</th>
                    <th className="py-2 pr-3">Category / Subcategory</th>
                    <th className="py-2 pr-3">Default Assignee</th>
                    <th className="py-2 pr-3">SLA</th>
                    <th className="py-2 pr-3">Priority</th>
                    <th className="py-2 pr-3">Safety &amp; Policy</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {categories.map((c) => (
                    <tr key={c.category_id} className="hover:bg-slate-50">
                      <td className="py-2.5 pr-3 font-mono font-bold text-[#142B49]">{c.category_id}</td>
                      <td className="py-2.5 pr-3">
                        <div className="font-semibold text-[#172B4D]">{c.subcategory}</div>
                        <div className="text-[#64748B]">{c.category}</div>
                      </td>
                      <td className="py-2.5 pr-3 text-[#334155]">{c.default_assignee}</td>
                      <td className="py-2.5 pr-3 font-bold text-[#172B4D] tabular-nums">{c.sla_days}d</td>
                      <td className="py-2.5 pr-3">
                        <PriorityBadge priority={c.default_priority} />
                      </td>
                      <td className="py-2.5 pr-3 space-y-1">
                        <div className="flex flex-wrap gap-1">
                          {c.sensitive && <PolicyFlagBadge flag="SENSITIVE_MANDATORY_HUMAN_REVIEW" />}
                          {c.identity_hiding && <PolicyFlagBadge flag="IDENTITY_PROTECTED" />}
                          {!c.auto_resolution_allowed && <PolicyFlagBadge flag="NO_AUTO_CLOSE" />}
                        </div>
                        <div className="text-[11px] text-[#64748B]">{c.policy_note}</div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="rounded-xl bg-amber-50 border border-amber-200 p-4 text-xs text-amber-950 space-y-2">
              <div className="font-semibold">
                Specialized Confidential Routing Note ({department.department_id})
              </div>
              <p>
                In the Category Master sheet, confidential women-safety and child-protection grievances route directly to dedicated statutory cells.
                Explore their live department pages below:
              </p>
              <div className="flex flex-wrap gap-2">
                {relatedCells.map((cell) => (
                  <Link
                    key={cell.department_id}
                    href={`/departments/${cell.department_id}`}
                    className="px-3 py-1.5 rounded-lg bg-white border border-amber-300 font-semibold text-[#142B49] hover:bg-amber-100/50"
                  >
                    {cell.department_id} • {cell.department_name} →
                  </Link>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Incident Clusters & Taluka Hotspots */}
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
          <section className="bg-white rounded-xl border border-[#E2E8F0] p-5 shadow-[0_1px_2px_rgba(20,43,73,0.04)] space-y-3">
            <h2 className="font-bold text-base text-[#172B4D] flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600" />
              Active Root Incident Clusters ({incidents.length})
            </h2>
            {incidents.length > 0 ? (
              <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                {incidents.slice(0, 8).map((inc) => (
                  <div
                    key={inc.incident_id}
                    className="p-3 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] flex items-center justify-between gap-3 text-xs"
                  >
                    <div>
                      <div className="font-bold text-[#172B4D]">
                        {inc.incident_id} • {inc.title}
                      </div>
                      <div className="text-[#64748B]">
                        {inc.taluka} / {inc.locality} • Status: {inc.status}
                      </div>
                    </div>
                    <span className="px-2.5 py-1 rounded-md bg-amber-50 border border-amber-200 text-amber-900 font-bold shrink-0">
                      {inc.complaint_count} linked
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-[#64748B]">No grouped incident clusters currently recorded in this department.</p>
            )}
          </section>

          <section className="bg-white rounded-xl border border-[#E2E8F0] p-5 shadow-[0_1px_2px_rgba(20,43,73,0.04)] space-y-3">
            <h2 className="font-bold text-base text-[#172B4D]">Taluka Grievance Distribution</h2>
            {talukaBreakdown.length > 0 ? (
              <div className="space-y-2">
                {talukaBreakdown.slice(0, 8).map((t) => {
                  const pct = Math.round((t.count / Math.max(1, talukaBreakdown[0].count)) * 100);
                  return (
                    <div key={t.taluka} className="flex items-center gap-3 text-xs">
                      <span className="w-28 truncate text-[#334155] font-medium">{t.taluka}</span>
                      <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                        <div className="h-full bg-[#2563EB] rounded-full" style={{ width: `${pct}%` }} />
                      </div>
                      <span className="w-10 text-right font-semibold text-[#172B4D] tabular-nums">{t.count}</span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-[#64748B]">No taluka records for this department yet.</p>
            )}
          </section>
        </div>

        {/* Grievance Queue Table */}
        <section className="bg-white rounded-xl border border-[#E2E8F0] p-5 shadow-[0_1px_2px_rgba(20,43,73,0.04)] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-bold text-base text-[#172B4D]">
              Department Grievance Queue ({filteredGrievances.length} matching)
            </h2>
            <span className="text-xs text-[#64748B] flex items-center gap-1">
              <Lock className="w-3.5 h-3.5" />
              Identity-hiding enforced on protected cases
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
            <div className="relative lg:col-span-2">
              <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search GRV ID, description, locality..."
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-xs"
              />
            </div>

            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-xs"
            >
              <option value="ALL">All Statuses</option>
              <option value="Submitted">Submitted</option>
              <option value="Under Operator Review">Under Operator Review</option>
              <option value="Forwarded to Officer">Forwarded to Officer</option>
              <option value="In Progress">In Progress</option>
              <option value="Grievance Officer Review">Grievance Officer Review</option>
              <option value="Resolved">Resolved</option>
              <option value="Closed">Closed</option>
            </select>

            <select
              value={priorityFilter}
              onChange={(e) => {
                setPriorityFilter(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-xs"
            >
              <option value="ALL">All Priorities</option>
              <option value="CRITICAL">CRITICAL</option>
              <option value="HIGH">HIGH</option>
              <option value="MEDIUM">MEDIUM</option>
              <option value="LOW">LOW</option>
            </select>

            <select
              value={talukaFilter}
              onChange={(e) => {
                setTalukaFilter(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-xs"
            >
              <option value="ALL">All Talukas</option>
              {talukas.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap gap-2">
            {(["ALL", "SENSITIVE", "STANDARD"] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => {
                  setSensitiveFilter(f);
                  setPage(1);
                }}
                className={`px-3 py-1 rounded-md text-xs font-semibold border transition cursor-pointer ${
                  sensitiveFilter === f
                    ? "bg-[#142B49] text-white border-[#142B49]"
                    : "bg-[#F8FAFC] text-[#334155] border-[#E2E8F0] hover:bg-slate-100"
                }`}
              >
                {f === "ALL" ? "All Sensitivity" : f === "SENSITIVE" ? "Sensitive Only" : "Standard Only"}
              </button>
            ))}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-[#E2E8F0] text-[#64748B] uppercase text-[11px]">
                  <th className="py-2 pr-3">ID &amp; Date</th>
                  <th className="py-2 pr-3">Complaint &amp; Subcategory</th>
                  <th className="py-2 pr-3">Location</th>
                  <th className="py-2 pr-3">Status &amp; SLA</th>
                  <th className="py-2 pr-3">Priority &amp; Flags</th>
                  <th className="py-2 pr-3">Connected Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pagedGrievances.length > 0 ? (
                  pagedGrievances.map((g) => (
                    <tr key={g.grievance_id} className="hover:bg-slate-50">
                      <td className="py-3 pr-3 whitespace-nowrap">
                        <div className="font-mono font-bold text-[#142B49]">{g.grievance_id}</div>
                        <div className="text-[11px] text-[#64748B]">{g.submission_date}</div>
                      </td>
                      <td className="py-3 pr-3 max-w-md">
                        <div className="text-[#172B4D]">{g.complaint_text}</div>
                        <div className="text-[11px] text-[#64748B] mt-0.5">
                          {g.category_id} • {g.subcategory}
                        </div>
                      </td>
                      <td className="py-3 pr-3 whitespace-nowrap text-[#334155]">
                        <div>{g.broad_location_taluka}</div>
                        <div className="text-[11px] text-[#64748B]">{g.broad_location_locality}</div>
                      </td>
                      <td className="py-3 pr-3 space-y-1">
                        <StatusBadge status={g.status} />
                        <div className="text-[11px] text-[#64748B]">SLA: {g.sla_days}d</div>
                      </td>
                      <td className="py-3 pr-3 space-y-1">
                        <PriorityBadge priority={g.priority} />
                        {g.sensitive && (
                          <div className="inline-flex items-center gap-1 text-[10px] font-bold text-rose-800 bg-rose-50 border border-rose-200 px-1.5 py-0.5 rounded">
                            <ShieldAlert className="w-3 h-3" />
                            Sensitive
                          </div>
                        )}
                      </td>
                      <td className="py-3 pr-3 whitespace-nowrap">
                        <div className="flex flex-col gap-1.5">
                          <Link
                            href={`/citizen?tab=track&id=${g.grievance_id}`}
                            className="px-2.5 py-1 rounded-md bg-blue-50 hover:bg-blue-100 text-[#142B49] font-semibold text-center border border-blue-200"
                          >
                            Track Case
                          </Link>
                          <Link
                            href={`/staff?dept=${department.department_id}&id=${g.grievance_id}`}
                            className="px-2.5 py-1 rounded-md bg-[#142B49] hover:bg-[#1D3B63] text-white font-semibold text-center"
                          >
                            Work in Staff
                          </Link>
                        </div>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-[#64748B]">
                      No grievances match the current filters for {department.department_id}.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
              <span className="text-[#64748B]">
                Page {page} of {totalPages}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1.5 rounded-lg border border-[#E2E8F0] disabled:opacity-40 cursor-pointer"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="px-3 py-1.5 rounded-lg border border-[#E2E8F0] disabled:opacity-40 cursor-pointer"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
