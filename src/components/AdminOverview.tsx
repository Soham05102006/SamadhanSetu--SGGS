"use client";

import React, { useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  CheckCircle2,
  HelpCircle,
  Layers,
  Lock,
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
}

export function AdminOverview({
  analytics,
  rangeMonths,
  onChangeRange,
  onNavigate,
}: AdminOverviewProps) {
  const [showDefinitions, setShowDefinitions] = useState(false);
  const [showTrendTable, setShowTrendTable] = useState(false);
  const [showAllDepts, setShowAllDepts] = useState(false);
  const [showAllTalukas, setShowAllTalukas] = useState(false);
  const s = analytics.summary;

  const maxTrendVal = Math.max(
    1,
    ...analytics.trends.map((t) => Math.max(t.intake, t.resolved))
  );

  return (
    <div className="space-y-5">
      {/* Synthetic Data Banner + Metric Definitions Toggle */}
      <div className="bg-white rounded-2xl border border-[#cde4d8] p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-[#2f4f3f]">
          <strong className="text-[#143d2b]">Synthetic / Demo Data Notice:</strong> Metrics below are computed directly from SQLite ({s.minDate || "N/A"} to {s.maxDate || "N/A"}). No real government systems are connected.
        </div>
        <button
          type="button"
          onClick={() => setShowDefinitions((v) => !v)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#e8f5ee] text-[#143d2b] border border-[#cde4d8] text-xs font-semibold hover:bg-[#d8ede1]"
        >
          <HelpCircle className="w-3.5 h-3.5" />
          {showDefinitions ? "Hide Metric Definitions" : "Metric Definitions"}
        </button>
      </div>

      {showDefinitions && (
        <div className="bg-[#e8f5ee] rounded-2xl border border-[#cde4d8] p-4 text-xs text-[#2f4f3f] grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          <div>
            <strong className="text-[#143d2b]">Open / Unresolved Grievance:</strong> Any non-quarantined grievance whose status is not <code>Resolved</code> or <code>Closed</code>.
          </div>
          <div>
            <strong className="text-[#143d2b]">High SLA Risk:</strong> Open, non-quarantined grievances flagged <code>sla_risk_level = HIGH</code> based on configured Category Master SLA days and historical averages (estimate only).
          </div>
          <div>
            <strong className="text-[#143d2b]">Human-Review Hold:</strong> Open grievances marked <code>sensitive</code>, <code>identity_hiding</code>, <code>routing_mode = HUMAN_REVIEW</code>, <code>Disputed</code>, or <code>Grievance Officer Review</code>.
          </div>
          <div>
            <strong className="text-[#143d2b]">Active Incident Group:</strong> Distinct rows in <code>incidents</code> linking reports by concept, category, locality, and 14-day window without merging citizen IDs.
          </div>
          <div>
            <strong className="text-[#143d2b]">Data Origin:</strong> Seeded CSV records + synthetic demo interactions stored locally in SQLite.
          </div>
        </div>
      )}

      {/* A. 8 Database-Driven Executive KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 gap-3">
        <button
          type="button"
          onClick={() => onNavigate("all_complaints")}
          className="text-left bg-white rounded-xl border border-[#cde4d8] p-3.5 hover:border-[#143d2b] transition"
        >
          <div className="text-[11px] font-semibold text-[#527061]">Total Complaints</div>
          <div className="text-xl font-bold text-[#143d2b] mt-1 tabular-nums">{s.totalGrievances}</div>
          <div className="text-[11px] text-[#527061] mt-0.5">All SQLite records</div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate("all_complaints")}
          className="text-left bg-white rounded-xl border border-[#cde4d8] p-3.5 hover:border-[#143d2b] transition"
        >
          <div className="text-[11px] font-semibold text-[#527061]">Received Today</div>
          <div className="text-xl font-bold text-[#102a1e] mt-1 tabular-nums">{s.receivedToday}</div>
          <div className="text-[11px] text-[#527061] mt-0.5">Submitted today</div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate("all_complaints")}
          className="text-left bg-white rounded-xl border border-[#cde4d8] p-3.5 hover:border-emerald-700 transition"
        >
          <div className="text-[11px] font-semibold text-emerald-800">Resolved Today</div>
          <div className="text-xl font-bold text-emerald-900 mt-1 tabular-nums">{s.resolvedToday}</div>
          <div className="text-[11px] text-[#527061] mt-0.5">Closed today</div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate("all_complaints")}
          className="text-left bg-white rounded-xl border border-[#cde4d8] p-3.5 hover:border-[#143d2b] transition"
        >
          <div className="text-[11px] font-semibold text-sky-800">Pending / Open</div>
          <div className="text-xl font-bold text-[#102a1e] mt-1 tabular-nums">{s.openGrievances}</div>
          <div className="text-[11px] text-[#527061] mt-0.5">Awaiting resolution</div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate("all_complaints")}
          className="text-left bg-white rounded-xl border border-[#cde4d8] p-3.5 hover:border-[#143d2b] transition"
        >
          <div className="text-[11px] font-semibold text-[#527061]">In Progress</div>
          <div className="text-xl font-bold text-[#143d2b] mt-1 tabular-nums">{s.inProgress}</div>
          <div className="text-[11px] text-[#527061] mt-0.5">Active handling</div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate("human_review")}
          className="text-left bg-white rounded-xl border border-rose-200 p-3.5 hover:border-rose-600 transition"
        >
          <div className="text-[11px] font-semibold text-rose-800">Critical</div>
          <div className="text-xl font-bold text-rose-900 mt-1 tabular-nums">{s.criticalCount}</div>
          <div className="text-[11px] text-[#527061] mt-0.5">Open critical cases</div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate("sla")}
          className="text-left bg-white rounded-xl border border-rose-200 p-3.5 hover:border-rose-700 transition"
        >
          <div className="text-[11px] font-semibold text-rose-800">SLA Breached</div>
          <div className="text-xl font-bold text-rose-900 mt-1 tabular-nums">{s.slaBreached}</div>
          <div className="text-[11px] text-[#527061] mt-0.5">Past SLA deadline</div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate("sla")}
          className="text-left bg-white rounded-xl border border-amber-200 p-3.5 hover:border-amber-700 transition"
        >
          <div className="text-[11px] font-semibold text-amber-800">SLA At Risk</div>
          <div className="text-xl font-bold text-amber-900 mt-1 tabular-nums">{s.highSlaRisk}</div>
          <div className="text-[11px] text-[#527061] mt-0.5">Delay estimate</div>
        </button>
      </div>

      {/* Resolution Rate & Ecosystem Quick Strip */}
      <div className="bg-white rounded-xl border border-[#cde4d8] px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-5">
          <div>
            <span className="text-[#527061]">Resolution Rate: </span>
            <strong className="text-[#143d2b] tabular-nums">{s.resolutionRatePct}%</strong>{" "}
            <span className="text-[#527061]">({s.resolvedGrievances}/{s.totalGrievances})</span>
          </div>
          <div>
            <span className="text-[#527061]">Avg Resolution Time: </span>
            <strong className="text-[#143d2b] tabular-nums">{s.avgResolutionDays} days</strong>
          </div>
          <div>
            <span className="text-[#527061]">Human Review Holds: </span>
            <strong className="text-purple-900 tabular-nums">{s.humanReviewHolds}</strong>
          </div>
          <div>
            <span className="text-[#527061]">Incident Groups: </span>
            <strong className="text-[#143d2b] tabular-nums">{s.activeIncidents}</strong>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate("users")}
            className="h-8 px-3 rounded-lg bg-[#f4f9f6] hover:bg-[#e8f5ee] text-[#143d2b] font-semibold border border-[#cde4d8]"
          >
            User Management
          </button>
          <button
            type="button"
            onClick={() => onNavigate("supervision")}
            className="h-8 px-3 rounded-lg bg-[#e8f5ee] hover:bg-[#cde4d8] text-[#143d2b] font-semibold border border-[#cde4d8]"
          >
            Officer Supervision
          </button>
          <button
            type="button"
            onClick={() => onNavigate("sla")}
            className="h-8 px-3 rounded-lg bg-[#143d2b] hover:bg-[#1b4d36] text-white font-semibold"
          >
            SLA &amp; Escalations
          </button>
        </div>
      </div>

      {/* B. Intake & Resolution Trend + D. Policy & Routing Overview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <section className="lg:col-span-7 bg-white rounded-xl border border-[#cde4d8] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-[#143d2b]">
                Intake &amp; Resolution Trend (Monthly SQLite Dates)
              </h2>
              <p className="text-[11px] text-[#527061]">
                Based on <code>submission_date</code> and <code>resolution_date</code> (synthetic seeded + demo data).
              </p>
            </div>
            <div className="flex items-center gap-2">
              <select
                aria-label="Trend time range"
                value={rangeMonths}
                onChange={(e) => onChangeRange(e.target.value as "6" | "12" | "all")}
                className="rounded-lg border border-[#cde4d8] bg-[#f4f9f6] px-2.5 py-1 text-xs"
              >
                <option value="6">Last 6 months</option>
                <option value="12">Last 12 months</option>
                <option value="all">All seeded months</option>
              </select>
              <button
                type="button"
                onClick={() => setShowTrendTable((v) => !v)}
                className="px-2.5 py-1 rounded-lg border border-[#cde4d8] bg-white text-xs font-semibold text-[#143d2b]"
              >
                {showTrendTable ? "Chart" : "Table"}
              </button>
            </div>
          </div>

          {analytics.trends.length === 0 ? (
            <div className="p-6 text-center text-xs text-[#527061]">No dated records available.</div>
          ) : showTrendTable ? (
            <div className="overflow-x-auto max-h-64 border border-[#cde4d8] rounded-xl">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#f4f9f6] text-[#527061] border-b border-[#cde4d8]">
                  <tr>
                    <th className="p-2">Month</th>
                    <th className="p-2">Intake</th>
                    <th className="p-2">Resolved</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e8f5ee]">
                  {analytics.trends.map((t) => (
                    <tr key={t.month}>
                      <td className="p-2 font-semibold text-[#143d2b]">{t.month}</td>
                      <td className="p-2">{t.intake}</td>
                      <td className="p-2 text-emerald-800 font-semibold">{t.resolved}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center gap-4 text-[11px] text-[#527061]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#143d2b]" /> Intake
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
                          className="w-2.5 rounded-t bg-[#143d2b]"
                        />
                        <div
                          title={`${t.month}: ${t.resolved} resolved`}
                          style={{ height: `${resPct}%` }}
                          className="w-2.5 rounded-t bg-emerald-500"
                        />
                      </div>
                      <span className="text-[10px] text-[#527061] whitespace-nowrap">{t.month.slice(2)}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        {/* D. Policy & Routing Overview */}
        <section className="lg:col-span-5 bg-white rounded-xl border border-[#cde4d8] p-5 space-y-4">
          <div>
            <h2 className="text-sm font-bold text-[#143d2b]">Policy &amp; Routing Outcomes (Demo Metrics)</h2>
            <p className="text-[11px] text-[#527061]">
              From <code>agent_runs</code> ({analytics.aiStats.totalRuns} step runs across {analytics.aiStats.totalTraces} traces).
            </p>
          </div>

          <div className="grid grid-cols-3 gap-2.5 text-xs">
            <button
              type="button"
              onClick={() => onNavigate("all_complaints")}
              className="text-left p-3 rounded-xl bg-[#f4f9f6] border border-[#cde4d8] hover:border-[#143d2b]"
            >
              <div className="text-[11px] text-[#527061]">Auto-Routed</div>
              <div className="text-xl font-bold text-emerald-800">{analytics.aiStats.autoActions}</div>
            </button>
            <button
              type="button"
              onClick={() => onNavigate("human_review")}
              className="text-left p-3 rounded-xl bg-[#f4f9f6] border border-[#cde4d8] hover:border-purple-700"
            >
              <div className="text-[11px] text-[#527061]">Human Holds</div>
              <div className="text-xl font-bold text-purple-900">{analytics.aiStats.humanHolds}</div>
            </button>
            <button
              type="button"
              onClick={() => onNavigate("quarantined")}
              className="text-left p-3 rounded-xl bg-[#f4f9f6] border border-[#cde4d8] hover:border-rose-700"
            >
              <div className="text-[11px] text-[#527061]">Quarantined</div>
              <div className="text-xl font-bold text-rose-800">{analytics.aiStats.spamQuarantines}</div>
            </button>
          </div>

          <div className="space-y-1.5 pt-2 border-t border-[#e8f5ee] text-xs">
            <div className="font-semibold text-[#143d2b]">Grievance Routing Mode Distribution</div>
            {analytics.routingBreakdown.map((r) => (
              <div key={r.routing_mode} className="flex items-center justify-between text-[#2f4f3f]">
                <span>{r.routing_mode}</span>
                <span className="font-bold text-[#143d2b] tabular-nums">{r.count}</span>
              </div>
            ))}
          </div>

          <div className="space-y-1.5 pt-2 border-t border-[#e8f5ee] text-xs">
            <div className="font-semibold text-[#143d2b]">Priority Distribution</div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {analytics.byPriority.map((p) => (
                <div key={p.priority} className="p-2 rounded-lg bg-[#f4f9f6] border border-[#cde4d8]">
                  <div className="text-[10px] font-semibold text-[#527061]">{p.priority}</div>
                  <div className="text-sm font-bold text-[#102a1e] tabular-nums">{p.count}</div>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>

      {/* C. Department Workload & SLA Health + E. Taluka / Incident Distribution */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <section className="lg:col-span-7 bg-white rounded-xl border border-[#cde4d8] p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-[#143d2b] flex items-center gap-1.5">
                <Building2 className="w-4 h-4" />
                Department Workload &amp; SLA Health (Seeded Synthetic)
              </h2>
              <p className="text-[11px] text-[#527061]">Click any department to open its filtered complaint queue.</p>
            </div>
            <div className="flex items-center gap-3">
              {analytics.byDept.length > 6 && (
                <button
                  type="button"
                  onClick={() => setShowAllDepts((v) => !v)}
                  className="text-xs font-semibold text-[#527061] hover:text-[#143d2b]"
                >
                  {showAllDepts ? "Show top 6" : `Show all ${analytics.byDept.length}`}
                </button>
              )}
              <button
                type="button"
                onClick={() => onNavigate("departments")}
                className="text-xs font-semibold text-[#143d2b] hover:underline"
              >
                Directory
              </button>
            </div>
          </div>
          <div className="divide-y divide-[#e8f5ee] border border-[#cde4d8] rounded-xl text-xs">
            {(showAllDepts ? analytics.byDept : analytics.byDept.slice(0, 6)).map((d) => (
              <button
                key={d.department_id}
                type="button"
                onClick={() => onNavigate("all_complaints", { deptId: d.department_id })}
                className="w-full text-left px-3.5 py-2.5 hover:bg-[#f4f9f6] flex flex-wrap items-center justify-between gap-2"
              >
                <span className="font-semibold text-[#102a1e]">
                  {d.department_id} • {d.department_name}
                </span>
                <span className="text-[#2f4f3f] flex items-center gap-2">
                  <span>Open: <strong>{d.open_count}</strong></span>
                  <span className="text-emerald-800">Resolved: <strong>{d.resolved_count}</strong></span>
                  {Number(d.high_sla_risk) > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-900 font-semibold text-[11px]">
                      {d.high_sla_risk} high risk
                    </span>
                  )}
                </span>
              </button>
            ))}
          </div>
        </section>

        <section className="lg:col-span-5 bg-white rounded-xl border border-[#cde4d8] p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-[#143d2b] flex items-center gap-1.5">
                <Layers className="w-4 h-4" />
                Taluka Distribution &amp; Incidents
              </h2>
              <p className="text-[11px] text-[#527061]">
                {s.activeIncidents} incident groups • {s.possibleMatches} possible matches awaiting review.
              </p>
            </div>
            <div className="flex items-center gap-3">
              {analytics.byTaluka.length > 6 && (
                <button
                  type="button"
                  onClick={() => setShowAllTalukas((v) => !v)}
                  className="text-xs font-semibold text-[#527061] hover:text-[#143d2b]"
                >
                  {showAllTalukas ? "Top 6" : `All ${analytics.byTaluka.length}`}
                </button>
              )}
              <button
                type="button"
                onClick={() => onNavigate("incidents")}
                className="text-xs font-semibold text-[#143d2b] hover:underline"
              >
                View clusters
              </button>
            </div>
          </div>

          <div className="space-y-2.5 text-xs">
            {(showAllTalukas ? analytics.byTaluka : analytics.byTaluka.slice(0, 6)).map((tk) => {
              const pct = Math.min(100, Math.round((tk.total / Math.max(1, s.totalGrievances)) * 100));
              return (
                <div key={tk.taluka} className="space-y-1">
                  <div className="flex justify-between text-[#2f4f3f]">
                    <span className="font-semibold text-[#102a1e]">{tk.taluka}</span>
                    <span>{tk.total} total ({tk.open_count} open)</span>
                  </div>
                  <div className="h-2 rounded-full bg-[#e8f5ee] overflow-hidden">
                    <div style={{ width: `${Math.max(4, pct)}%` }} className="h-full bg-[#143d2b] rounded-full" />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* F. Urgent Review & Recent Audit Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <section className="lg:col-span-6 bg-white rounded-xl border border-[#cde4d8] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#143d2b] flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-amber-700" />
              Urgent Review Queue (PII-Safe)
            </h2>
            <button
              type="button"
              onClick={() => onNavigate("human_review")}
              className="text-xs font-semibold text-[#143d2b] hover:underline"
            >
              Open queue
            </button>
          </div>
          <div className="divide-y divide-[#e8f5ee] border border-[#cde4d8] rounded-xl">
            {analytics.urgentReview.length === 0 ? (
              <div className="p-4 text-xs text-[#527061]">No urgent review cases at this time.</div>
            ) : (
              analytics.urgentReview.map((u) => (
                <button
                  key={u.grievance_id}
                  type="button"
                  onClick={() => onNavigate("all_complaints", { grievanceId: u.grievance_id })}
                  className="w-full text-left p-3 hover:bg-[#f4f9f6] flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-1.5 font-bold text-[#143d2b]">
                      <span>{u.grievance_id}</span>
                      {u.identity_hiding && <Lock className="w-3 h-3 text-rose-700" />}
                      <span className="font-normal text-[#527061]">• {u.department_id}</span>
                    </div>
                    <div className="text-[#102a1e] truncate">{u.subcategory} ({u.broad_location_taluka})</div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <PriorityBadge priority={u.priority} />
                    <StatusBadge status={u.status} />
                    <ArrowRight className="w-3.5 h-3.5 text-[#527061]" />
                  </div>
                </button>
              ))
            )}
          </div>
        </section>

        <section className="lg:col-span-6 bg-white rounded-xl border border-[#cde4d8] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#143d2b] flex items-center gap-1.5">
              <ShieldAlert className="w-4 h-4" />
              Recent Audit Activity
            </h2>
            <button
              type="button"
              onClick={() => onNavigate("audit")}
              className="text-xs font-semibold text-[#143d2b] hover:underline"
            >
              View all
            </button>
          </div>
          <div className="divide-y divide-[#e8f5ee] border border-[#cde4d8] rounded-xl text-xs">
            {analytics.recentAudit.slice(0, 6).map((ev) => (
              <div key={ev.event_id} className="p-3 space-y-0.5">
                <div className="font-semibold text-[#143d2b]">
                  {ev.grievance_id} • {ev.action} ({ev.actor_role})
                </div>
                <div className="text-[#2f4f3f] line-clamp-1">{ev.explanation}</div>
                <div className="text-[11px] text-[#527061]">{new Date(ev.created_at).toLocaleString()}</div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

