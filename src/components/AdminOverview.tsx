"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  Building2,
  CheckCircle2,
  Clock,
  FileText,
  HelpCircle,
  Inbox,
  Layers,
  Lock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
} from "lucide-react";
import { PriorityBadge, StatusBadge } from "@/components/Badges";
import type { AdminAnalyticsPayload } from "@/lib/admin-service";

export type AdminSectionId =
  | "overview"
  | "exceptions"
  | "organization"
  | "ai_policy"
  | "system_health"
  | "regional_map"
  | "all_complaints"
  | "human_review"
  | "quarantined"
  | "incidents"
  | "disputed"
  | "departments"
  | "categories"
  | "assignments"
  | "supervision"
  | "users"
  | "requests"
  | "comms"
  | "sla"
  | "ai_quality"
  | "work_orders"
  | "audit"
  | "traces"
  | "profile";

interface AdminOverviewProps {
  analytics: AdminAnalyticsPayload;
  rangeMonths: "6" | "12" | "all";
  onChangeRange: (range: "6" | "12" | "all") => void;
  onNavigate?: (section: AdminSectionId, opts?: { deptId?: string; grievanceId?: string }) => void;
  onRefresh?: () => Promise<void> | void;
}

export function AdminOverview({
  analytics,
  rangeMonths,
  onChangeRange,
  onRefresh,
}: AdminOverviewProps) {
  const [showDefinitions, setShowDefinitions] = useState(false);
  const [showTrendTable, setShowTrendTable] = useState(false);
  const [showAllDepts, setShowAllDepts] = useState(false);
  const [showAllTalukas, setShowAllTalukas] = useState(false);
  const [expandedAuditId, setExpandedAuditId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const s = analytics.summary;

  const maxTrendVal = Math.max(
    1,
    ...analytics.trends.map((t) => Math.max(t.intake, t.resolved))
  );

  async function handleRefresh() {
    if (!onRefresh || refreshing) return;
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Data Scope Banner + Dashboard Controls */}
      <div className="bg-white rounded-lg border border-slate-200 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-[#334155]">
          <strong className="text-[#142B4A]">Live SQLite Monitoring:</strong> Computed across registered records ({s.minDate || "N/A"} to {s.maxDate || "N/A"}). Seeded/demo channels are labeled; no external systems are contacted.
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {onRefresh && (
            <button
              type="button"
              onClick={handleRefresh}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#142B4A] text-white text-xs font-semibold hover:bg-[#1D3B63] disabled:opacity-50 transition cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`} />
              {refreshing ? "Refreshing..." : "Refresh"}
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowDefinitions((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F8FAFC] text-[#172033] border border-slate-200 text-xs font-semibold hover:bg-slate-100 transition cursor-pointer"
          >
            <HelpCircle className="w-3.5 h-3.5" />
            {showDefinitions ? "Hide Definitions" : "Metric Definitions"}
          </button>
        </div>
      </div>

      {showDefinitions && (
        <div className="bg-[#F0FDFA] rounded-lg border border-teal-200 p-4 text-xs text-[#334155] grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          <div>
            <strong className="text-[#142B4A]">Pending Complaints:</strong> Non-quarantined grievances not yet in <code>Resolved</code> or <code>Closed</code> status.
          </div>
          <div>
            <strong className="text-[#142B4A]">SLA Compliance %:</strong> Share of non-quarantined grievances resolved within or currently within Category Master SLA days.
          </div>
          <div>
            <strong className="text-[#142B4A]">Active Officers:</strong> Active accounts in SQLite with role <code>DEPT_OFFICER</code> or <code>CATEGORY_OFFICER</code>.
          </div>
        </div>
      )}

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 gap-3" aria-label="Executive overview statistics">
        <Link
          href="/admin/complaints"
          className="bg-white rounded-lg border border-slate-200 hover:border-[#2563EB] p-3.5 flex flex-col justify-between transition"
        >
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-[11px] font-semibold text-[#64748B]">Total Complaints</span>
            <FileText className="w-3.5 h-3.5 text-[#142B4A] shrink-0" />
          </div>
          <div className="text-xl font-bold text-[#172033] mt-1.5 tabular-nums">{s.totalGrievances}</div>
          <div className="text-[11px] text-[#64748B] mt-0.5">All SQLite records</div>
        </Link>

        <Link
          href="/admin/complaints?status=Submitted"
          className="bg-white rounded-lg border border-slate-200 hover:border-[#2563EB] p-3.5 flex flex-col justify-between transition"
        >
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-[11px] font-semibold text-[#2563EB]">Pending</span>
            <Clock className="w-3.5 h-3.5 text-[#2563EB] shrink-0" />
          </div>
          <div className="text-xl font-bold text-[#172033] mt-1.5 tabular-nums">{s.openGrievances}</div>
          <div className="text-[11px] text-[#64748B] mt-0.5">Awaiting resolution</div>
        </Link>

        <Link
          href="/admin/complaints?status=Resolved"
          className="bg-white rounded-lg border border-emerald-200 hover:border-emerald-400 p-3.5 flex flex-col justify-between transition"
        >
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-[11px] font-semibold text-emerald-800">Resolved</span>
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
          </div>
          <div className="text-xl font-bold text-emerald-900 mt-1.5 tabular-nums">{s.resolvedGrievances}</div>
          <div className="text-[11px] text-[#64748B] mt-0.5">{s.resolutionRatePct}% resolution rate</div>
        </Link>

        <Link
          href="/admin/department-officers"
          className="bg-white rounded-lg border border-slate-200 hover:border-[#2563EB] p-3.5 flex flex-col justify-between transition"
        >
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-[11px] font-semibold text-[#142B4A]">Active Officers</span>
            <UserCheck className="w-3.5 h-3.5 text-[#0D9488] shrink-0" />
          </div>
          <div className="text-xl font-bold text-[#142B4A] mt-1.5 tabular-nums">{s.activeOfficers ?? 0}</div>
          <div className="text-[11px] text-[#64748B] mt-0.5">
            {s.activeDeptOfficers ?? 0} Dept • {s.activeGrievanceOfficers ?? 0} Cat
          </div>
        </Link>

        <Link
          href="/admin/departments-sla"
          className="bg-white rounded-lg border border-teal-200 hover:border-[#0D9488] p-3.5 flex flex-col justify-between transition"
        >
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-[11px] font-semibold text-[#0D9488]">SLA Compliance</span>
            <ShieldCheck className="w-3.5 h-3.5 text-[#0D9488] shrink-0" />
          </div>
          <div className="text-xl font-bold text-[#142B4A] mt-1.5 tabular-nums">{s.slaCompliancePct ?? 100}%</div>
          <div className="text-[11px] text-[#64748B] mt-0.5">Avg {s.avgResolutionDays}d to resolve</div>
        </Link>

        <Link
          href="/admin/complaints?overdueOnly=true"
          className="bg-white rounded-lg border border-rose-200 hover:border-rose-400 p-3.5 flex flex-col justify-between transition"
        >
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-[11px] font-semibold text-rose-800">SLA Breached</span>
            <AlertTriangle className="w-3.5 h-3.5 text-rose-700 shrink-0" />
          </div>
          <div className="text-xl font-bold text-rose-900 mt-1.5 tabular-nums">{s.slaBreached}</div>
          <div className="text-[11px] text-[#64748B] mt-0.5">Past SLA deadline</div>
        </Link>

        <div className="bg-white rounded-lg border border-amber-200 p-3.5 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-[11px] font-semibold text-amber-800">SLA At Risk</span>
            <Activity className="w-3.5 h-3.5 text-amber-700 shrink-0" />
          </div>
          <div className="text-xl font-bold text-amber-900 mt-1.5 tabular-nums">{s.highSlaRisk}</div>
          <div className="text-[11px] text-[#64748B] mt-0.5">High delay estimate</div>
        </div>

        <Link
          href="/admin/leave-reassignment"
          className="bg-white rounded-lg border border-slate-200 hover:border-[#2563EB] p-3.5 flex flex-col justify-between transition"
        >
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-[11px] font-semibold text-[#64748B]">Leave / Reassign</span>
            <Inbox className="w-3.5 h-3.5 text-[#2563EB] shrink-0" />
          </div>
          <div className="text-xl font-bold text-[#172033] mt-1.5 tabular-nums">
            {(s.pendingLeaveRequests ?? 0) + (s.pendingReassignments ?? 0)}
          </div>
          <div className="text-[11px] text-[#64748B] mt-0.5">
            {s.pendingLeaveRequests ?? 0} leave • {s.pendingReassignments ?? 0} reassign
          </div>
        </Link>
      </div>

      {/* Quick Operational Strip */}
      <div className="bg-white rounded-lg border border-slate-200 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-5">
          <div>
            <span className="text-[#64748B]">Today Intake: </span>
            <strong className="text-[#172033] tabular-nums">{s.receivedToday}</strong>
          </div>
          <div>
            <span className="text-[#64748B]">Today Resolved: </span>
            <strong className="text-emerald-800 tabular-nums">{s.resolvedToday}</strong>
          </div>
          <div>
            <span className="text-[#64748B]">Human Review Holds: </span>
            <strong className="text-purple-900 tabular-nums">{s.humanReviewHolds}</strong>
          </div>
          <div>
            <span className="text-[#64748B]">Incident Groups: </span>
            <strong className="text-[#142B4A] tabular-nums">{s.activeIncidents}</strong>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/admin/grievance-officers"
            className="h-8 inline-flex items-center px-3 rounded-lg bg-[#F8FAFC] hover:bg-slate-100 text-[#172033] font-semibold border border-slate-200 transition"
          >
            Grievance Officers
          </Link>
          <Link
            href="/admin/citizens"
            className="h-8 inline-flex items-center px-3 rounded-lg bg-[#F8FAFC] hover:bg-slate-100 text-[#172033] font-semibold border border-slate-200 transition"
          >
            Citizen Management
          </Link>
          <Link
            href="/admin/analytics"
            className="h-8 inline-flex items-center px-3 rounded-lg bg-[#142B4A] hover:bg-[#1D3B63] text-white font-semibold transition"
          >
            Full Analytics
          </Link>
        </div>
      </div>

      {/* Intake & Resolution Trend + Policy & Routing Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <section className="lg:col-span-7 min-w-0 h-full bg-white rounded-lg border border-slate-200 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-[#172033]">
                Intake &amp; Resolution Trend (Monthly SQLite Dates)
              </h2>
              <p className="text-[11px] text-[#64748B]">
                Based on <code>submission_date</code> and <code>resolution_date</code>.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <select
                aria-label="Trend time range"
                value={rangeMonths}
                onChange={(e) => onChangeRange(e.target.value as "6" | "12" | "all")}
                className="rounded-lg border border-slate-200 bg-[#F8FAFC] px-2.5 py-1 text-xs"
              >
                <option value="6">Last 6 months</option>
                <option value="12">Last 12 months</option>
                <option value="all">All seeded months</option>
              </select>
              <button
                type="button"
                onClick={() => setShowTrendTable((v) => !v)}
                className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-[#142B4A] hover:bg-[#F8FAFC] cursor-pointer"
              >
                {showTrendTable ? "Chart" : "Table"}
              </button>
            </div>
          </div>

          {analytics.trends.length === 0 ? (
            <div className="p-6 text-center text-xs text-[#64748B]">No dated records available.</div>
          ) : showTrendTable ? (
            <div className="overflow-x-auto max-h-64 border border-slate-200 rounded-md">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F8FAFC] text-[#64748B] border-b border-slate-200">
                  <tr>
                    <th className="p-2">Month</th>
                    <th className="p-2">Intake</th>
                    <th className="p-2">Resolved</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {analytics.trends.map((t) => (
                    <tr key={t.month}>
                      <td className="p-2 font-semibold text-[#142B4A]">{t.month}</td>
                      <td className="p-2 tabular-nums">{t.intake}</td>
                      <td className="p-2 text-emerald-800 font-semibold tabular-nums">{t.resolved}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center gap-4 text-[11px] text-[#64748B]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#142B4A]" /> Intake
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#0D9488]" /> Resolved
                </span>
              </div>
              <div className="flex items-end gap-1.5 h-44 pt-4 overflow-x-auto pb-1">
                {analytics.trends.map((t) => {
                  const intakePct = Math.max(4, Math.round((t.intake / maxTrendVal) * 100));
                  const resPct = t.resolved > 0 ? Math.max(4, Math.round((t.resolved / maxTrendVal) * 100)) : 0;
                  return (
                    <div key={t.month} className="flex-1 min-w-[32px] flex flex-col items-center gap-1 h-full justify-end">
                      <div className="w-full flex items-end justify-center gap-0.5 h-32">
                        <div
                          title={`${t.month}: ${t.intake} intake`}
                          style={{ height: `${intakePct}%` }}
                          className="w-2.5 rounded-t bg-[#142B4A]"
                        />
                        <div
                          title={`${t.month}: ${t.resolved} resolved`}
                          style={{ height: `${resPct}%` }}
                          className="w-2.5 rounded-t bg-[#0D9488]"
                        />
                      </div>
                      <span className="text-[10px] text-[#64748B] whitespace-nowrap">{t.month.slice(2)}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        <section className="lg:col-span-5 bg-white rounded-lg border border-slate-200 p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-[#172033]">Policy &amp; AI Routing Breakdown</h2>
              <p className="text-[11px] text-[#64748B]">
                From <code>agent_runs</code> ({analytics.aiStats.totalRuns} steps / {analytics.aiStats.totalTraces} traces).
              </p>
            </div>
            <Link href="/admin/ai-monitoring" className="text-xs font-semibold text-[#2563EB] hover:underline">
              AI Monitor
            </Link>
          </div>

          <div className="grid grid-cols-3 gap-2.5 text-xs">
            <div className="p-3 rounded-lg bg-[#F8FAFC] border border-slate-200">
              <div className="text-[11px] text-[#64748B]">Auto-Routed</div>
              <div className="text-xl font-bold text-emerald-800 tabular-nums">{analytics.aiStats.autoActions}</div>
            </div>
            <div className="p-3 rounded-lg bg-[#F8FAFC] border border-slate-200">
              <div className="text-[11px] text-[#64748B]">Human Holds</div>
              <div className="text-xl font-bold text-purple-900 tabular-nums">{analytics.aiStats.humanHolds}</div>
            </div>
            <div className="p-3 rounded-lg bg-[#F8FAFC] border border-slate-200">
              <div className="text-[11px] text-[#64748B]">Quarantined</div>
              <div className="text-xl font-bold text-rose-800 tabular-nums">{analytics.aiStats.spamQuarantines}</div>
            </div>
          </div>

          <div className="space-y-1.5 pt-2 border-t border-slate-100 text-xs">
            <div className="font-semibold text-[#172033]">Grievance Routing Mode Distribution</div>
            {analytics.routingBreakdown.map((r) => (
              <div key={r.routing_mode} className="flex items-center justify-between text-[#334155]">
                <span>{r.routing_mode}</span>
                <span className="font-bold text-[#142B4A] tabular-nums">{r.count}</span>
              </div>
            ))}
          </div>

          <div className="space-y-1.5 pt-2 border-t border-slate-100 text-xs">
            <div className="font-semibold text-[#172033]">Priority Distribution</div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {analytics.byPriority.map((p) => (
                <div key={p.priority} className="p-2 rounded-lg bg-[#F8FAFC] border border-slate-200">
                  <div className="text-[10px] font-semibold text-[#64748B]">{p.priority}</div>
                  <div className="text-sm font-bold text-[#172033] tabular-nums">{p.count}</div>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>

      {/* Department Performance & Regional Performance */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <section className="lg:col-span-7 bg-white rounded-lg border border-slate-200 p-5 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2 shrink-0">
            <div>
              <h2 className="text-sm font-bold text-[#172033] flex items-center gap-1.5">
                <Building2 className="w-4 h-4 text-[#2563EB]" />
                Department Performance &amp; SLA Compliance
              </h2>
              <p className="text-[11px] text-[#64748B]">
                Open, resolved, SLA compliance %, and average resolution duration per department.
              </p>
            </div>
            {analytics.byDept.length > 6 && (
              <button
                type="button"
                onClick={() => setShowAllDepts((v) => !v)}
                className="text-xs font-semibold text-[#2563EB] hover:underline shrink-0 cursor-pointer"
              >
                {showAllDepts ? "Show top 6" : `Show all ${analytics.byDept.length}`}
              </button>
            )}
          </div>
          <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg text-xs max-h-[280px] overflow-y-auto">
            {(showAllDepts ? analytics.byDept : analytics.byDept.slice(0, 6)).map((d) => (
              <div
                key={d.department_id}
                className="w-full px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2"
              >
                <Link
                  href={`/admin/complaints?departmentId=${encodeURIComponent(d.department_id)}`}
                  className="font-semibold text-[#172033] hover:text-[#2563EB] hover:underline"
                >
                  {d.department_id} • {d.department_name}
                </Link>
                <span className="text-[#334155] flex flex-wrap items-center gap-2.5">
                  <span>Open: <strong className="tabular-nums">{d.open_count}</strong></span>
                  <span className="text-emerald-800">Resolved: <strong className="tabular-nums">{d.resolved_count}</strong></span>
                  <span className="text-[#142B4A]">SLA: <strong className="tabular-nums">{d.sla_compliance_pct ?? 100}%</strong></span>
                  {Number(d.sla_breached ?? 0) > 0 && (
                    <span className="px-2 py-0.5 rounded-[4px] bg-rose-100 text-rose-900 font-semibold text-[11px]">
                      {d.sla_breached} breached
                    </span>
                  )}
                </span>
              </div>
            ))}
          </div>
        </section>

        <section className="lg:col-span-5 bg-white rounded-lg border border-slate-200 p-5 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2 shrink-0">
            <div>
              <h2 className="text-sm font-bold text-[#172033] flex items-center gap-1.5">
                <Layers className="w-4 h-4 text-[#0D9488]" />
                Regional Performance (Talukas)
              </h2>
              <p className="text-[11px] text-[#64748B]">
                Resolution volume and SLA compliance across regions.
              </p>
            </div>
            {analytics.byTaluka.length > 6 && (
              <button
                type="button"
                onClick={() => setShowAllTalukas((v) => !v)}
                className="text-xs font-semibold text-[#2563EB] hover:underline shrink-0 cursor-pointer"
              >
                {showAllTalukas ? "Top 6" : `All ${analytics.byTaluka.length}`}
              </button>
            )}
          </div>

          <div className="space-y-2.5 text-xs max-h-[280px] overflow-y-auto pr-1">
            {(showAllTalukas ? analytics.byTaluka : analytics.byTaluka.slice(0, 6)).map((tk) => {
              const pct = Math.min(100, Math.round((tk.total / Math.max(1, s.totalGrievances)) * 100));
              return (
                <div key={tk.taluka} className="space-y-1">
                  <div className="flex justify-between text-[#334155]">
                    <Link
                      href={`/admin/regional-map`}
                      className="font-semibold text-[#172033] hover:text-[#2563EB]"
                    >
                      {tk.taluka}
                    </Link>
                    <span className="tabular-nums">
                      {tk.total} total • {tk.open_count} open • SLA {tk.sla_compliance_pct ?? 100}%
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                    <div style={{ width: `${Math.max(4, pct)}%` }} className="h-full bg-[#2563EB] rounded-full" />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Urgent Review & Recent Audit Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <section className="lg:col-span-6 min-w-0 h-full bg-white rounded-lg border border-slate-200 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#172033] flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-amber-700" />
              Urgent Review Summary (PII-Safe)
            </h2>
            <Link href="/admin/complaints?humanReviewOnly=true" className="text-[11px] font-semibold text-[#2563EB] hover:underline">
              Open Queue
            </Link>
          </div>
          <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
            {analytics.urgentReview.length === 0 ? (
              <div className="p-4 text-xs text-[#64748B]">No urgent review cases at this time.</div>
            ) : (
              analytics.urgentReview.map((u) => (
                <Link
                  key={u.grievance_id}
                  href={`/admin/complaints?grievanceId=${encodeURIComponent(u.grievance_id)}`}
                  className="p-3 flex flex-wrap items-center justify-between gap-2 text-xs hover:bg-slate-50 transition"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-1.5 font-bold text-[#142B4A]">
                      <span className="tabular-nums">{u.grievance_id}</span>
                      {u.identity_hiding && <Lock className="w-3 h-3 text-rose-700" />}
                      <span className="font-normal text-[#64748B]">• {u.department_id}</span>
                    </div>
                    <div className="text-[#172033] truncate">{u.subcategory} ({u.broad_location_taluka})</div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <PriorityBadge priority={u.priority} />
                    <StatusBadge status={u.status} />
                  </div>
                </Link>
              ))
            )}
          </div>
        </section>

        <section className="lg:col-span-6 bg-white rounded-lg border border-slate-200 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#172033] flex items-center gap-1.5">
              <ShieldAlert className="w-4 h-4 text-[#0D9488]" />
              Recent Activity
            </h2>
            <Link href="/admin/audit-settings" className="text-[11px] font-semibold text-[#2563EB] hover:underline">
              Full Audit Logs
            </Link>
          </div>
          <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg text-xs">
            {analytics.recentAudit.slice(0, 6).map((ev) => {
              const expanded = expandedAuditId === ev.event_id;
              return (
                <div key={ev.event_id} className="p-3 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-semibold text-[#142B4A] tabular-nums">
                      {ev.grievance_id} • {ev.action} ({ev.actor_role})
                    </div>
                    <button
                      type="button"
                      onClick={() => setExpandedAuditId(expanded ? null : ev.event_id)}
                      className="text-[11px] font-semibold text-[#2563EB] hover:underline shrink-0 cursor-pointer"
                    >
                      {expanded ? "Less" : "Details"}
                    </button>
                  </div>
                  <div className={`text-[#334155] ${expanded ? "" : "line-clamp-1"}`}>{ev.explanation}</div>
                  <div className="text-[11px] text-[#64748B]">{new Date(ev.created_at).toLocaleString()}</div>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
