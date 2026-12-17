"use client";

import React, { useState } from "react";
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
  onNavigate: (section: AdminSectionId, opts?: { deptId?: string; grievanceId?: string }) => void;
  onRefresh?: () => Promise<void> | void;
}

export function AdminOverview({
  analytics,
  rangeMonths,
  onChangeRange,
  onNavigate,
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
      {/* Synthetic Data Banner + Local Dashboard Controls */}
      <div className="bg-white rounded-xl border border-[#E2E8F0] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-[#334155]">
          <strong className="text-[#142B4A]">Synthetic / Demo Data Notice:</strong> Monitoring metrics computed from SQLite ({s.minDate || "N/A"} to {s.maxDate || "N/A"}). No real government systems are connected.
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {onRefresh && (
            <button
              type="button"
              onClick={handleRefresh}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#142B4A] text-white text-xs font-semibold hover:bg-[#1D3B63] disabled:opacity-50 transition"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`} />
              {refreshing ? "Refreshing..." : "Refresh"}
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowDefinitions((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F1F5F9] text-[#142B4A] border border-[#E2E8F0] text-xs font-semibold hover:bg-[#E2E8F0] transition"
          >
            <HelpCircle className="w-3.5 h-3.5" />
            {showDefinitions ? "Hide Definitions" : "Metric Definitions"}
          </button>
        </div>
      </div>

      {showDefinitions && (
        <div className="bg-[#F1F5F9] rounded-xl border border-[#E2E8F0] p-4 text-xs text-[#334155] grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          <div>
            <strong className="text-[#142B4A]">Open / Unresolved Grievance:</strong> Any non-quarantined grievance whose status is not <code>Resolved</code> or <code>Closed</code>.
          </div>
          <div>
            <strong className="text-[#142B4A]">High SLA Risk:</strong> Open, non-quarantined grievances flagged <code>sla_risk_level = HIGH</code> based on configured Category Master SLA days and historical averages (estimate only).
          </div>
          <div>
            <strong className="text-[#142B4A]">Human-Review Hold:</strong> Open grievances marked <code>sensitive</code>, <code>identity_hiding</code>, <code>routing_mode = HUMAN_REVIEW</code>, <code>Disputed</code>, or <code>Grievance Officer Review</code>.
          </div>
          <div>
            <strong className="text-[#142B4A]">Active Incident Group:</strong> Distinct rows in <code>incidents</code> linking reports by concept, category, locality, and 14-day window without merging citizen IDs.
          </div>
          <div>
            <strong className="text-[#142B4A]">Data Origin:</strong> Seeded CSV records + synthetic demo interactions stored locally in SQLite.
          </div>
        </div>
      )}

      {/* A. 8 Display-Only Database-Driven Executive KPI Cards */}
      <div
        className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 gap-3"
        aria-label="Executive monitoring KPIs"
      >
        <div className="bg-white rounded-xl border border-[#E2E8F0] p-3.5 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-[11px] font-semibold text-[#64748B]">Total Complaints</span>
            <FileText className="w-3.5 h-3.5 text-[#2563EB] shrink-0" />
          </div>
          <div className="text-xl font-bold text-[#142B4A] mt-1.5 tabular-nums">{s.totalGrievances}</div>
          <div className="text-[11px] text-[#64748B] mt-0.5">All SQLite records</div>
        </div>

        <div className="bg-white rounded-xl border border-[#E2E8F0] p-3.5 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-[11px] font-semibold text-[#64748B]">Received Today</span>
            <Inbox className="w-3.5 h-3.5 text-[#2563EB] shrink-0" />
          </div>
          <div className="text-xl font-bold text-[#172033] mt-1.5 tabular-nums">{s.receivedToday}</div>
          <div className="text-[11px] text-[#64748B] mt-0.5">Submitted today</div>
        </div>

        <div className="bg-white rounded-xl border border-[#E2E8F0] p-3.5 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-[11px] font-semibold text-emerald-800">Resolved Today</span>
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
          </div>
          <div className="text-xl font-bold text-emerald-900 mt-1.5 tabular-nums">{s.resolvedToday}</div>
          <div className="text-[11px] text-[#64748B] mt-0.5">Closed today</div>
        </div>

        <div className="bg-white rounded-xl border border-[#E2E8F0] p-3.5 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-[11px] font-semibold text-sky-800">Pending / Open</span>
            <Clock className="w-3.5 h-3.5 text-sky-700 shrink-0" />
          </div>
          <div className="text-xl font-bold text-[#172033] mt-1.5 tabular-nums">{s.openGrievances}</div>
          <div className="text-[11px] text-[#64748B] mt-0.5">Awaiting resolution</div>
        </div>

        <div className="bg-white rounded-xl border border-[#E2E8F0] p-3.5 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-[11px] font-semibold text-[#64748B]">In Progress</span>
            <Activity className="w-3.5 h-3.5 text-[#2563EB] shrink-0" />
          </div>
          <div className="text-xl font-bold text-[#142B4A] mt-1.5 tabular-nums">{s.inProgress}</div>
          <div className="text-[11px] text-[#64748B] mt-0.5">Active handling</div>
        </div>

        <div className="bg-white rounded-xl border border-rose-200 p-3.5 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-[11px] font-semibold text-rose-800">Critical</span>
            <ShieldAlert className="w-3.5 h-3.5 text-rose-700 shrink-0" />
          </div>
          <div className="text-xl font-bold text-rose-900 mt-1.5 tabular-nums">{s.criticalCount}</div>
          <div className="text-[11px] text-[#64748B] mt-0.5">Open critical cases</div>
        </div>

        <div className="bg-white rounded-xl border border-rose-200 p-3.5 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-[11px] font-semibold text-rose-800">SLA Breached</span>
            <AlertTriangle className="w-3.5 h-3.5 text-rose-700 shrink-0" />
          </div>
          <div className="text-xl font-bold text-rose-900 mt-1.5 tabular-nums">{s.slaBreached}</div>
          <div className="text-[11px] text-[#64748B] mt-0.5">Past SLA deadline</div>
        </div>

        <div className="bg-white rounded-xl border border-amber-200 p-3.5 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-[11px] font-semibold text-amber-800">SLA At Risk</span>
            <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
          </div>
          <div className="text-xl font-bold text-amber-900 mt-1.5 tabular-nums">{s.highSlaRisk}</div>
          <div className="text-[11px] text-[#64748B] mt-0.5">Delay estimate</div>
        </div>
      </div>

      {/* Resolution Rate Summary Strip + Explicit Quick Action Buttons */}
      <div className="bg-white rounded-xl border border-[#E2E8F0] px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-5">
          <div>
            <span className="text-[#64748B]">Resolution Rate: </span>
            <strong className="text-[#142B4A] tabular-nums">{s.resolutionRatePct}%</strong>{" "}
            <span className="text-[#64748B]">({s.resolvedGrievances}/{s.totalGrievances})</span>
          </div>
          <div>
            <span className="text-[#64748B]">Avg Resolution Time: </span>
            <strong className="text-[#142B4A] tabular-nums">{s.avgResolutionDays} days</strong>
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
          <button
            type="button"
            onClick={() => onNavigate("users")}
            className="h-8 px-3 rounded-lg bg-[#F8FAFC] hover:bg-[#F1F5F9] text-[#142B4A] font-semibold border border-[#E2E8F0] transition"
          >
            User Management
          </button>
          <button
            type="button"
            onClick={() => onNavigate("supervision")}
            className="h-8 px-3 rounded-lg bg-[#F1F5F9] hover:bg-[#E2E8F0] text-[#142B4A] font-semibold border border-[#E2E8F0] transition"
          >
            Officer Supervision
          </button>
          <button
            type="button"
            onClick={() => onNavigate("sla")}
            className="h-8 px-3 rounded-lg bg-[#142B4A] hover:bg-[#1D3B63] text-white font-semibold transition"
          >
            SLA &amp; Escalations
          </button>
        </div>
      </div>

      {/* B. Intake & Resolution Trend + D. Policy & Routing Overview (Display-Only Analytics) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <section className="lg:col-span-7 bg-white rounded-xl border border-[#E2E8F0] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-[#142B4A]">
                Intake &amp; Resolution Trend (Monthly SQLite Dates)
              </h2>
              <p className="text-[11px] text-[#64748B]">
                Based on <code>submission_date</code> and <code>resolution_date</code> (synthetic seeded + demo data).
              </p>
            </div>
            <div className="flex items-center gap-2">
              <select
                aria-label="Trend time range"
                value={rangeMonths}
                onChange={(e) => onChangeRange(e.target.value as "6" | "12" | "all")}
                className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1 text-xs"
              >
                <option value="6">Last 6 months</option>
                <option value="12">Last 12 months</option>
                <option value="all">All seeded months</option>
              </select>
              <button
                type="button"
                onClick={() => setShowTrendTable((v) => !v)}
                className="px-2.5 py-1 rounded-lg border border-[#E2E8F0] bg-white text-xs font-semibold text-[#142B4A] hover:bg-[#F8FAFC]"
              >
                {showTrendTable ? "Chart" : "Table"}
              </button>
            </div>
          </div>

          {analytics.trends.length === 0 ? (
            <div className="p-6 text-center text-xs text-[#64748B]">No dated records available.</div>
          ) : showTrendTable ? (
            <div className="overflow-x-auto max-h-64 border border-[#E2E8F0] rounded-xl">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F8FAFC] text-[#64748B] border-b border-[#E2E8F0]">
                  <tr>
                    <th className="p-2">Month</th>
                    <th className="p-2">Intake</th>
                    <th className="p-2">Resolved</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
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
                  <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" /> Resolved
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
                          className="w-2.5 rounded-t bg-emerald-500"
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

        {/* D. Policy & Routing Overview (Display-Only) */}
        <section className="lg:col-span-5 bg-white rounded-xl border border-[#E2E8F0] p-5 space-y-4">
          <div>
            <h2 className="text-sm font-bold text-[#142B4A]">Policy &amp; Routing Outcomes (Demo Metrics)</h2>
            <p className="text-[11px] text-[#64748B]">
              From <code>agent_runs</code> ({analytics.aiStats.totalRuns} step runs across {analytics.aiStats.totalTraces} traces).
            </p>
          </div>

          <div className="grid grid-cols-3 gap-2.5 text-xs">
            <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
              <div className="text-[11px] text-[#64748B]">Auto-Routed</div>
              <div className="text-xl font-bold text-emerald-800 tabular-nums">{analytics.aiStats.autoActions}</div>
            </div>
            <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
              <div className="text-[11px] text-[#64748B]">Human Holds</div>
              <div className="text-xl font-bold text-purple-900 tabular-nums">{analytics.aiStats.humanHolds}</div>
            </div>
            <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
              <div className="text-[11px] text-[#64748B]">Quarantined</div>
              <div className="text-xl font-bold text-rose-800 tabular-nums">{analytics.aiStats.spamQuarantines}</div>
            </div>
          </div>

          <div className="space-y-1.5 pt-2 border-t border-[#F1F5F9] text-xs">
            <div className="font-semibold text-[#142B4A]">Grievance Routing Mode Distribution</div>
            {analytics.routingBreakdown.map((r) => (
              <div key={r.routing_mode} className="flex items-center justify-between text-[#334155]">
                <span>{r.routing_mode}</span>
                <span className="font-bold text-[#142B4A] tabular-nums">{r.count}</span>
              </div>
            ))}
          </div>

          <div className="space-y-1.5 pt-2 border-t border-[#F1F5F9] text-xs">
            <div className="font-semibold text-[#142B4A]">Priority Distribution</div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {analytics.byPriority.map((p) => (
                <div key={p.priority} className="p-2 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0]">
                  <div className="text-[10px] font-semibold text-[#64748B]">{p.priority}</div>
                  <div className="text-sm font-bold text-[#172033] tabular-nums">{p.count}</div>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>

      {/* C. Department Workload & SLA Health + E. Taluka / Incident Distribution (Display-Only) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <section className="lg:col-span-7 bg-white rounded-xl border border-[#E2E8F0] p-5 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2 shrink-0">
            <div>
              <h2 className="text-sm font-bold text-[#142B4A] flex items-center gap-1.5">
                <Building2 className="w-4 h-4" />
                Department Workload &amp; SLA Health (Seeded Synthetic)
              </h2>
              <p className="text-[11px] text-[#64748B]">
                Department-level open, resolved, and high-SLA-risk grievance distribution.
              </p>
            </div>
            {analytics.byDept.length > 6 && (
              <button
                type="button"
                onClick={() => setShowAllDepts((v) => !v)}
                className="text-xs font-semibold text-[#142B4A] hover:underline shrink-0"
              >
                {showAllDepts ? "Show top 6" : `Show all ${analytics.byDept.length}`}
              </button>
            )}
          </div>
          <div className="divide-y divide-[#F1F5F9] border border-[#E2E8F0] rounded-xl text-xs max-h-[270px] overflow-y-auto">
            {(showAllDepts ? analytics.byDept : analytics.byDept.slice(0, 6)).map((d) => (
              <div
                key={d.department_id}
                className="w-full px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2"
              >
                <span className="font-semibold text-[#172033]">
                  {d.department_id} • {d.department_name}
                </span>
                <span className="text-[#334155] flex items-center gap-2">
                  <span>Open: <strong className="tabular-nums">{d.open_count}</strong></span>
                  <span className="text-emerald-800">Resolved: <strong className="tabular-nums">{d.resolved_count}</strong></span>
                  {Number(d.high_sla_risk) > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-900 font-semibold text-[11px]">
                      {d.high_sla_risk} high risk
                    </span>
                  )}
                </span>
              </div>
            ))}
          </div>
        </section>

        <section className="lg:col-span-5 bg-white rounded-xl border border-[#E2E8F0] p-5 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2 shrink-0">
            <div>
              <h2 className="text-sm font-bold text-[#142B4A] flex items-center gap-1.5">
                <Layers className="w-4 h-4" />
                Taluka Distribution &amp; Incidents
              </h2>
              <p className="text-[11px] text-[#64748B]">
                {s.activeIncidents} incident groups • {s.possibleMatches} possible matches awaiting review.
              </p>
            </div>
            {analytics.byTaluka.length > 6 && (
              <button
                type="button"
                onClick={() => setShowAllTalukas((v) => !v)}
                className="text-xs font-semibold text-[#142B4A] hover:underline shrink-0"
              >
                {showAllTalukas ? "Top 6" : `All ${analytics.byTaluka.length}`}
              </button>
            )}
          </div>

          <div className="space-y-2.5 text-xs max-h-[270px] overflow-y-auto pr-1">
            {(showAllTalukas ? analytics.byTaluka : analytics.byTaluka.slice(0, 6)).map((tk) => {
              const pct = Math.min(100, Math.round((tk.total / Math.max(1, s.totalGrievances)) * 100));
              return (
                <div key={tk.taluka} className="space-y-1">
                  <div className="flex justify-between text-[#334155]">
                    <span className="font-semibold text-[#172033]">{tk.taluka}</span>
                    <span className="tabular-nums">{tk.total} total ({tk.open_count} open)</span>
                  </div>
                  <div className="h-2 rounded-full bg-[#F1F5F9] overflow-hidden">
                    <div style={{ width: `${Math.max(4, pct)}%` }} className="h-full bg-[#142B4A] rounded-full" />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* F. Urgent Review & Recent Audit Activity (Display-Only Summaries) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <section className="lg:col-span-6 bg-white rounded-xl border border-[#E2E8F0] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#142B4A] flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-amber-700" />
              Urgent Review Summary (PII-Safe)
            </h2>
            <span className="text-[11px] font-medium text-[#64748B]">Informational preview</span>
          </div>
          <div className="divide-y divide-[#F1F5F9] border border-[#E2E8F0] rounded-xl">
            {analytics.urgentReview.length === 0 ? (
              <div className="p-4 text-xs text-[#64748B]">No urgent review cases at this time.</div>
            ) : (
              analytics.urgentReview.map((u) => (
                <div
                  key={u.grievance_id}
                  className="p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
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
                </div>
              ))
            )}
          </div>
        </section>

        <section className="lg:col-span-6 bg-white rounded-xl border border-[#E2E8F0] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#142B4A] flex items-center gap-1.5">
              <ShieldAlert className="w-4 h-4" />
              Recent Audit Activity
            </h2>
            <span className="text-[11px] font-medium text-[#64748B]">Latest 6 events</span>
          </div>
          <div className="divide-y divide-[#F1F5F9] border border-[#E2E8F0] rounded-xl text-xs">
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
                      className="text-[11px] font-semibold text-[#2563EB] hover:underline shrink-0"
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
