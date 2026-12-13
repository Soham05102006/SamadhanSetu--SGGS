"use client";

import React from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  Clock,
  Layers,
  Lock,
  ShieldAlert,
  Sparkles,
  UserCheck,
} from "lucide-react";
import type { AdminAnalyticsData } from "@/components/AdminConsole";
import { PriorityBadge, StatusBadge } from "@/components/Badges";
import { IncidentClusterPanel } from "@/components/IncidentClusterPanel";
import type { IncidentClusterSummary } from "@/lib/grievance-service";
import type { StaffNavSection } from "@/lib/navigation";
import type { GrievanceRecord, SessionContext } from "@/lib/types";

interface KpiSummary {
  total: number;
  open: number;
  criticalSensitive: number;
  urgentSla: number;
  quarantined: number;
  resolved: number;
}

export interface DashboardNavigationFilter {
  statusFilter?: string;
  priorityFilter?: string;
  slaRiskFilter?: string;
  groupingFilter?: "ALL" | "INDIVIDUAL" | "CONFIRMED_GROUPS" | "POSSIBLE_MATCHES";
  selectedId?: string;
}

interface RoleDashboardProps {
  session: SessionContext;
  kpi: KpiSummary | null;
  queueItems: GrievanceRecord[];
  incidentClusters?: IncidentClusterSummary[];
  adminAnalytics?: AdminAnalyticsData | null;
  busyAction?: boolean;
  onReviewPossibleMatch?: (candidateId: string, decision: "CONFIRM" | "SEPARATE") => Promise<void>;
  onOpenNav: (
    nav: StaffNavSection,
    adminTab?: "overview" | "assignments" | "ai_quality" | "activity",
    filter?: DashboardNavigationFilter
  ) => void;
}

interface AttentionItem {
  item: GrievanceRecord;
  reason: string;
  tone: "critical" | "warning" | "normal";
}

function pickAttentionItems(role: SessionContext["role"], items: GrievanceRecord[]): AttentionItem[] {
  const active = items.filter((g) => !["Resolved", "Closed"].includes(g.status));

  if (role === "DEPT_OPERATOR") {
    const prioritized = [
      ...active.filter((g) => g.status === "Needs Info" || g.status === "Returned for Correction"),
      ...active.filter((g) => g.status === "Submitted" || g.status === "Under Operator Review"),
      ...active,
    ];
    const seen = new Set<string>();
    const seenIncidents = new Set<string>();
    const out: AttentionItem[] = [];
    for (const item of prioritized) {
      if (seen.has(item.grievance_id)) continue;
      if (item.incident_id && seenIncidents.has(item.incident_id)) continue;
      seen.add(item.grievance_id);
      if (item.incident_id) seenIncidents.add(item.incident_id);
      const isMissing = item.status === "Needs Info" || item.status === "Returned for Correction";
      out.push({
        item,
        reason: item.incident_id
          ? `Part of ${item.incident_id} — open Related Reports to review cluster`
          : isMissing
            ? "Incomplete — awaiting citizen details or correction"
            : item.sensitive
              ? "Sensitive case — verify intake & route to officer"
              : "New intake — check completeness & forward",
        tone: isMissing ? "warning" : item.sensitive ? "critical" : "normal",
      });
      if (out.length >= 4) break;
    }
    return out;
  }

  if (role === "DEPT_OFFICER") {
    const prioritized = [
      ...active.filter((g) => g.sla_risk_level === "HIGH" || g.sla_days <= 2),
      ...active.filter((g) => g.status === "Forwarded to Officer" || g.status === "In Progress"),
      ...active,
    ];
    const seen = new Set<string>();
    const out: AttentionItem[] = [];
    for (const item of prioritized) {
      if (seen.has(item.grievance_id)) continue;
      seen.add(item.grievance_id);
      const isUrgent = item.sla_risk_level === "HIGH" || item.sla_days <= 2;
      out.push({
        item,
        reason: item.sensitive
          ? "Sensitive — requires escalation to Grievance Officer"
          : isUrgent
            ? `High SLA risk (${item.sla_days}d SLA)`
            : item.status === "Forwarded to Officer"
              ? "Ready to accept & assign work"
              : "In progress — update resolution note",
        tone: item.sensitive ? "critical" : isUrgent ? "warning" : "normal",
      });
      if (out.length >= 4) break;
    }
    return out;
  }

  if (role === "CATEGORY_OFFICER") {
    const prioritized = [
      ...active.filter((g) => g.sensitive || g.status === "Disputed" || g.status === "Reopened"),
      ...active.filter((g) => g.status === "Grievance Officer Review" || g.sla_risk_level === "HIGH"),
      ...active,
    ];
    const seen = new Set<string>();
    const out: AttentionItem[] = [];
    for (const item of prioritized) {
      if (seen.has(item.grievance_id)) continue;
      seen.add(item.grievance_id);
      out.push({
        item,
        reason:
          item.status === "Disputed" || item.status === "Reopened"
            ? `${item.status} by citizen — reasoned decision needed`
            : item.sensitive
              ? "Sensitive / policy hold — mandatory human review"
              : item.sla_risk_level === "HIGH"
                ? `Overdue / high SLA risk (${item.sla_days}d SLA)`
                : "Escalated for Category Officer review",
        tone:
          item.sensitive || item.status === "Disputed"
            ? "critical"
            : item.sla_risk_level === "HIGH"
              ? "warning"
              : "normal",
      });
      if (out.length >= 4) break;
    }
    return out;
  }

  // ADMIN
  const prioritized = [
    ...active.filter((g) => g.priority === "CRITICAL" || g.sensitive),
    ...active.filter((g) => g.sla_risk_level === "HIGH" || g.status === "Disputed"),
    ...active,
  ];
  const seen = new Set<string>();
  const out: AttentionItem[] = [];
  for (const item of prioritized) {
    if (seen.has(item.grievance_id)) continue;
    seen.add(item.grievance_id);
    out.push({
      item,
      reason:
        item.priority === "CRITICAL"
          ? "Critical priority — monitor department SLA"
          : item.sensitive
            ? "Sensitive policy case — Grievance Officer oversight"
            : item.sla_risk_level === "HIGH"
              ? `High SLA risk (${item.department_id})`
              : `Open in ${item.department_id}`,
      tone:
        item.priority === "CRITICAL" || item.sensitive
          ? "critical"
          : item.sla_risk_level === "HIGH"
            ? "warning"
            : "normal",
    });
    if (out.length >= 4) break;
  }
  return out;
}

export function RoleDashboard({
  session,
  kpi,
  queueItems,
  incidentClusters = [],
  adminAnalytics,
  busyAction = false,
  onReviewPossibleMatch,
  onOpenNav,
}: RoleDashboardProps) {
  const [openClusterKey, setOpenClusterKey] = React.useState<string | null>(null);
  const counts = kpi ?? {
    total: 0,
    open: 0,
    criticalSensitive: 0,
    urgentSla: 0,
    quarantined: 0,
    resolved: 0,
  };

  const attentionList = pickAttentionItems(session.role, queueItems);
  const previewItems = queueItems.slice(0, 5);

  const assignmentLabel =
    session.departmentIds && session.departmentIds.length > 0
      ? `Departments: ${session.departmentIds.join(", ")}`
      : session.categoryIds && session.categoryIds.length > 0
        ? `Assigned Categories: ${session.categoryIds.length}`
        : "System-wide Oversight";

  const roleMeta: Record<
    string,
    { heading: string; welcome: string; primaryLabel: string; primaryAction: () => void }
  > = {
    DEPT_OPERATOR: {
      heading: "Department Operator Workspace",
      welcome: "Verify incoming complaints for completeness, request missing citizen details, or forward ready cases.",
      primaryLabel: "Open Complaint Queue",
      primaryAction: () => onOpenNav("queue"),
    },
    DEPT_OFFICER: {
      heading: "Department Officer Workspace",
      welcome: "Review assigned cases, track SLA deadlines, resolve eligible routine complaints, or escalate policy holds.",
      primaryLabel: "Review Assigned Cases",
      primaryAction: () => onOpenNav("queue"),
    },
    CATEGORY_OFFICER: {
      heading: "Category Grievance Officer Workspace",
      welcome: "Focus on sensitive, identity-protected, disputed, and escalated cases in your assigned categories.",
      primaryLabel: "Open Escalated Queue",
      primaryAction: () => onOpenNav("queue"),
    },
    ADMIN: {
      heading: "Administrator Overview",
      welcome: "Monitor aggregate department workload, manage staff assignments, and run synthetic AI quality checks.",
      primaryLabel: "Open Admin Console",
      primaryAction: () => onOpenNav("admin", "overview"),
    },
  };

  const meta = roleMeta[session.role] ?? roleMeta.DEPT_OPERATOR;

  return (
    <div className="space-y-5 max-w-6xl">
      {/* 1. Role Heading & Assignment */}
      <div className="bg-white rounded-2xl border border-[#cde4d8] p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-bold text-[#143d2b]">{assignmentLabel}</span>
            {session.role === "CATEGORY_OFFICER" && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#e8f5ee] text-[#143d2b] border border-[#cde4d8] text-[11px] font-semibold">
                <Lock className="w-3 h-3" />
                Identity masking enforced
              </span>
            )}
          </div>
          <h2 className="text-lg font-bold text-[#102a1e]">{meta.heading}</h2>
          <p className="text-xs sm:text-sm text-[#2f4f3f]">{meta.welcome}</p>
        </div>
        <button
          type="button"
          onClick={meta.primaryAction}
          className="shrink-0 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#143d2b] hover:bg-[#1b4d36] text-white text-xs sm:text-sm font-semibold transition"
        >
          <ClipboardList className="w-4 h-4" />
          {meta.primaryLabel}
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>

      {/* 2. Clickable Role-Specific Summary Cards */}
      {session.role === "DEPT_OPERATOR" && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <button
            type="button"
            onClick={() => onOpenNav("queue", undefined, { statusFilter: "Submitted" })}
            className="text-left bg-white rounded-2xl border border-[#cde4d8] p-4 shadow-sm hover:border-[#143d2b] transition"
          >
            <div className="text-xs font-semibold text-[#527061]">Awaiting Intake Review</div>
            <div className="text-2xl font-bold text-[#143d2b] mt-1">{counts.open}</div>
            <div className="text-xs text-[#2f4f3f] mt-0.5">Open in assigned department</div>
          </button>
          <button
            type="button"
            onClick={() => onOpenNav("queue", undefined, { statusFilter: "Needs Info" })}
            className="text-left bg-white rounded-2xl border border-[#cde4d8] p-4 shadow-sm hover:border-amber-600 transition"
          >
            <div className="text-xs font-semibold text-[#527061]">Urgent / Needs Follow-up</div>
            <div className="text-2xl font-bold text-amber-800 mt-1">{counts.urgentSla}</div>
            <div className="text-xs text-[#2f4f3f] mt-0.5">Short SLA or incomplete</div>
          </button>
          <button
            type="button"
            onClick={() => onOpenNav("quarantine")}
            className="text-left bg-white rounded-2xl border border-[#cde4d8] p-4 shadow-sm hover:border-rose-600 transition"
          >
            <div className="text-xs font-semibold text-[#527061]">Flagged for Review</div>
            <div className="text-2xl font-bold text-rose-800 mt-1">{counts.quarantined}</div>
            <div className="text-xs text-[#2f4f3f] mt-0.5">Suspected spam (preserved)</div>
          </button>
        </div>
      )}

      {session.role === "DEPT_OFFICER" && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <button
            type="button"
            onClick={() => onOpenNav("queue", undefined, { statusFilter: "In Progress" })}
            className="text-left bg-white rounded-2xl border border-[#cde4d8] p-4 shadow-sm hover:border-[#143d2b] transition"
          >
            <div className="text-xs font-semibold text-[#527061]">Active Dept Cases</div>
            <div className="text-2xl font-bold text-[#143d2b] mt-1">{counts.open}</div>
            <div className="text-[11px] text-[#527061] mt-0.5">Filter In Progress</div>
          </button>
          <button
            type="button"
            onClick={() => onOpenNav("queue", undefined, { slaRiskFilter: "HIGH" })}
            className="text-left bg-white rounded-2xl border border-[#cde4d8] p-4 shadow-sm hover:border-amber-600 transition"
          >
            <div className="text-xs font-semibold text-[#527061]">SLA Risk (&le; 2 days)</div>
            <div className="text-2xl font-bold text-amber-800 mt-1">{counts.urgentSla}</div>
            <div className="text-[11px] text-[#527061] mt-0.5">Priority attention</div>
          </button>
          <button
            type="button"
            onClick={() => onOpenNav("queue", undefined, { statusFilter: "Grievance Officer Review" })}
            className="text-left bg-white rounded-2xl border border-[#cde4d8] p-4 shadow-sm hover:border-rose-600 transition"
          >
            <div className="text-xs font-semibold text-[#527061]">Sensitive / Escalated</div>
            <div className="text-2xl font-bold text-rose-800 mt-1">{counts.criticalSensitive}</div>
            <div className="text-[11px] text-[#527061] mt-0.5">Grievance Officer review</div>
          </button>
          <button
            type="button"
            onClick={() => onOpenNav("queue", undefined, { statusFilter: "Resolved" })}
            className="text-left bg-white rounded-2xl border border-[#cde4d8] p-4 shadow-sm hover:border-emerald-700 transition"
          >
            <div className="text-xs font-semibold text-[#527061]">Resolved / Closed</div>
            <div className="text-2xl font-bold text-emerald-800 mt-1">{counts.resolved}</div>
            <div className="text-[11px] text-[#527061] mt-0.5">Completed in dept</div>
          </button>
        </div>
      )}

      {session.role === "CATEGORY_OFFICER" && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <button
            type="button"
            onClick={() => onOpenNav("queue", undefined, { statusFilter: "Grievance Officer Review" })}
            className="text-left bg-white rounded-2xl border border-[#cde4d8] p-4 shadow-sm hover:border-rose-600 transition"
          >
            <div className="text-xs font-semibold text-[#527061]">Sensitive / Policy Hold</div>
            <div className="text-2xl font-bold text-rose-800 mt-1">{counts.criticalSensitive}</div>
            <div className="text-[11px] text-[#527061] mt-0.5">Mandatory human review</div>
          </button>
          <button
            type="button"
            onClick={() => onOpenNav("queue", undefined, { slaRiskFilter: "HIGH" })}
            className="text-left bg-white rounded-2xl border border-[#cde4d8] p-4 shadow-sm hover:border-amber-600 transition"
          >
            <div className="text-xs font-semibold text-[#527061]">Overdue / SLA Risk</div>
            <div className="text-2xl font-bold text-amber-800 mt-1">{counts.urgentSla}</div>
            <div className="text-[11px] text-[#527061] mt-0.5">Review deadlines</div>
          </button>
          <button
            type="button"
            onClick={() => onOpenNav("queue")}
            className="text-left bg-white rounded-2xl border border-[#cde4d8] p-4 shadow-sm hover:border-[#143d2b] transition"
          >
            <div className="text-xs font-semibold text-[#527061]">Open in Categories</div>
            <div className="text-2xl font-bold text-[#143d2b] mt-1">{counts.open}</div>
            <div className="text-[11px] text-[#527061] mt-0.5">Assigned scope</div>
          </button>
          <button
            type="button"
            onClick={() => onOpenNav("quarantine")}
            className="text-left bg-white rounded-2xl border border-[#cde4d8] p-4 shadow-sm hover:border-[#143d2b] transition"
          >
            <div className="text-xs font-semibold text-[#527061]">Quarantined Review</div>
            <div className="text-2xl font-bold text-[#102a1e] mt-1">{counts.quarantined}</div>
            <div className="text-[11px] text-[#527061] mt-0.5">Flagged cases</div>
          </button>
        </div>
      )}

      {session.role === "ADMIN" && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <button
            type="button"
            onClick={() => onOpenNav("queue")}
            className="text-left bg-white rounded-2xl border border-[#cde4d8] p-4 shadow-sm hover:border-[#143d2b] transition"
          >
            <div className="text-xs font-semibold text-[#527061]">Open Across System</div>
            <div className="text-2xl font-bold text-[#143d2b] mt-1">{counts.open}</div>
            <div className="text-[11px] text-[#527061] mt-0.5">Of {counts.total} total</div>
          </button>
          <button
            type="button"
            onClick={() => onOpenNav("queue", undefined, { priorityFilter: "CRITICAL" })}
            className="text-left bg-white rounded-2xl border border-[#cde4d8] p-4 shadow-sm hover:border-rose-600 transition"
          >
            <div className="text-xs font-semibold text-[#527061]">Critical / Sensitive</div>
            <div className="text-2xl font-bold text-rose-800 mt-1">{counts.criticalSensitive}</div>
            <div className="text-[11px] text-[#527061] mt-0.5">Human oversight</div>
          </button>
          <button
            type="button"
            onClick={() => onOpenNav("quarantine")}
            className="text-left bg-white rounded-2xl border border-[#cde4d8] p-4 shadow-sm hover:border-amber-600 transition"
          >
            <div className="text-xs font-semibold text-[#527061]">Quarantined Spam</div>
            <div className="text-2xl font-bold text-amber-800 mt-1">{counts.quarantined}</div>
            <div className="text-[11px] text-[#527061] mt-0.5">Preserved for review</div>
          </button>
          <button
            type="button"
            onClick={() => onOpenNav("admin", "overview")}
            className="text-left bg-white rounded-2xl border border-[#cde4d8] p-4 shadow-sm hover:border-emerald-700 transition"
          >
            <div className="text-xs font-semibold text-[#527061]">Resolved / Closed</div>
            <div className="text-2xl font-bold text-emerald-800 mt-1">{counts.resolved}</div>
            <div className="text-[11px] text-[#527061] mt-0.5">View dept breakdown</div>
          </button>
        </div>
      )}

      {/* Related Reports / Incident Clusters (Shown once per incident, never duplicating individual rows) */}
      {(session.role === "DEPT_OPERATOR" || incidentClusters.length > 0) && (
        <section className="bg-white rounded-2xl border border-[#cde4d8] shadow-sm overflow-hidden">
          <div className="px-4 sm:px-5 py-3.5 bg-[#e8f5ee] border-b border-[#cde4d8] flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#143d2b] flex items-center gap-2">
                <Layers className="w-4 h-4" />
                Related Reports / Incident Clusters ({incidentClusters.length})
              </h3>
              <p className="text-[11px] text-[#527061]">
                Similar reports grouped by issue, category, locality, and 14-day window. Individual Grievance IDs remain separate.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onOpenNav("queue", undefined, { groupingFilter: "CONFIRMED_GROUPS" })}
              className="text-xs font-semibold text-[#143d2b] hover:underline"
            >
              Filter clusters in queue
            </button>
          </div>

          {incidentClusters.length === 0 ? (
            <div className="p-5 text-xs text-[#527061]">
              No related incident clusters or possible matches currently in your assigned scope.
            </div>
          ) : (
            <div className="divide-y divide-[#e8f5ee]">
              {incidentClusters.slice(0, 4).map((cluster) => {
                const isPossible = cluster.groupingState === "POSSIBLE_MATCH";
                const isOpen = openClusterKey === cluster.clusterKey;
                return (
                  <div key={cluster.clusterKey} className="p-4 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-bold text-[#143d2b]">
                            {cluster.incidentId ?? "Possible Match"}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                              isPossible
                                ? "bg-amber-100 text-amber-900 border-amber-300"
                                : "bg-emerald-100 text-emerald-900 border-emerald-300"
                            }`}
                          >
                            {isPossible ? "Possible match — review needed" : "Confirmed group"}
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-[#f4f9f6] text-[#143d2b] border border-[#cde4d8] text-[11px] font-semibold">
                            {cluster.reportCount} reports
                          </span>
                          <span className="text-[11px] text-[#527061] uppercase font-semibold">
                            {cluster.languages.join(" / ")}
                          </span>
                        </div>
                        <div className="text-xs font-semibold text-[#102a1e] line-clamp-1">{cluster.title}</div>
                        <div className="text-[11px] text-[#527061] flex flex-wrap gap-x-3">
                          <span>
                            {cluster.locality}, {cluster.taluka}
                          </span>
                          <span>
                            {cluster.minDate} – {cluster.maxDate}
                          </span>
                        </div>
                        {cluster.matchEvidence[0] && (
                          <div className="text-[11px] text-[#2f4f3f] line-clamp-1">
                            Evidence: {cluster.matchEvidence[0]}
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => setOpenClusterKey(isOpen ? null : cluster.clusterKey)}
                        className="shrink-0 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#143d2b] hover:bg-[#1b4d36] text-white text-xs font-semibold transition"
                      >
                        {isOpen ? "Hide reports" : "Review reports"}
                      </button>
                    </div>

                    {isOpen && (
                      <IncidentClusterPanel
                        cluster={cluster}
                        busy={busyAction}
                        onOpenMember={(gid) => onOpenNav("queue", undefined, { selectedId: gid })}
                        onReviewPossibleMatch={onReviewPossibleMatch}
                        onClose={() => setOpenClusterKey(null)}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* 3 & 4. Balanced 2-Column Grid: Needs Attention + Queue Preview & Quick Actions */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Needs Attention */}
        <section className="lg:col-span-7 bg-white rounded-2xl border border-[#cde4d8] shadow-sm overflow-hidden">
          <div className="px-4 sm:px-5 py-3.5 bg-[#e8f5ee] border-b border-[#cde4d8] flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[#143d2b] flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-700" />
              Needs attention
            </h3>
            <span className="text-[11px] text-[#527061]">Scoped to your role</span>
          </div>

          {attentionList.length === 0 ? (
            <div className="p-6 text-center text-xs text-[#527061]">
              No urgent items currently waiting in your assigned queue.
            </div>
          ) : (
            <div className="divide-y divide-[#e8f5ee]">
              {attentionList.map(({ item, reason, tone }) => (
                <div
                  key={item.grievance_id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#f4f9f6] transition"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold text-[#143d2b]">{item.grievance_id}</span>
                      <StatusBadge status={item.status} />
                      <PriorityBadge priority={item.priority} />
                    </div>
                    <div className="text-xs font-semibold text-[#102a1e] line-clamp-1">
                      {item.subcategory} — {item.complaint_text}
                    </div>
                    <div
                      className={`text-xs font-medium ${
                        tone === "critical"
                          ? "text-rose-800"
                          : tone === "warning"
                            ? "text-amber-800"
                            : "text-[#2f4f3f]"
                      }`}
                    >
                      {reason}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenNav("queue", undefined, { selectedId: item.grievance_id })}
                    className="shrink-0 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#e8f5ee] hover:bg-[#cde4d8] text-[#143d2b] border border-[#cde4d8] text-xs font-semibold transition"
                  >
                    Open case
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Right: Quick Actions + Compact Queue Preview */}
        <div className="lg:col-span-5 space-y-5">
          {/* Quick Actions */}
          <section className="bg-white rounded-2xl border border-[#cde4d8] p-4 sm:p-5 shadow-sm space-y-3">
            <h3 className="text-sm font-bold text-[#143d2b]">Quick actions</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2">
              {session.role === "DEPT_OPERATOR" && (
                <>
                  <button
                    type="button"
                    onClick={() => onOpenNav("queue", undefined, { statusFilter: "Submitted" })}
                    className="w-full text-left px-3.5 py-2.5 rounded-xl bg-[#f4f9f6] hover:bg-[#e8f5ee] border border-[#cde4d8] text-xs font-semibold text-[#143d2b] flex items-center justify-between"
                  >
                    <span>Review next submitted complaint</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenNav("queue", undefined, { statusFilter: "Needs Info" })}
                    className="w-full text-left px-3.5 py-2.5 rounded-xl bg-[#f4f9f6] hover:bg-[#e8f5ee] border border-[#cde4d8] text-xs font-semibold text-[#143d2b] flex items-center justify-between"
                  >
                    <span>View missing-information cases</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenNav("quarantine")}
                    className="w-full text-left px-3.5 py-2.5 rounded-xl bg-[#f4f9f6] hover:bg-[#e8f5ee] border border-[#cde4d8] text-xs font-semibold text-[#143d2b] flex items-center justify-between"
                  >
                    <span>View flagged / suspected spam</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </>
              )}

              {session.role === "DEPT_OFFICER" && (
                <>
                  <button
                    type="button"
                    onClick={() => onOpenNav("queue", undefined, { statusFilter: "In Progress" })}
                    className="w-full text-left px-3.5 py-2.5 rounded-xl bg-[#f4f9f6] hover:bg-[#e8f5ee] border border-[#cde4d8] text-xs font-semibold text-[#143d2b] flex items-center justify-between"
                  >
                    <span>Open in-progress work</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenNav("queue", undefined, { slaRiskFilter: "HIGH" })}
                    className="w-full text-left px-3.5 py-2.5 rounded-xl bg-[#f4f9f6] hover:bg-[#e8f5ee] border border-[#cde4d8] text-xs font-semibold text-[#143d2b] flex items-center justify-between"
                  >
                    <span>View high SLA-risk cases</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenNav("queue", undefined, { statusFilter: "Grievance Officer Review" })}
                    className="w-full text-left px-3.5 py-2.5 rounded-xl bg-[#f4f9f6] hover:bg-[#e8f5ee] border border-[#cde4d8] text-xs font-semibold text-[#143d2b] flex items-center justify-between"
                  >
                    <span>View escalated cases</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </>
              )}

              {session.role === "CATEGORY_OFFICER" && (
                <>
                  <button
                    type="button"
                    onClick={() => onOpenNav("queue", undefined, { statusFilter: "Grievance Officer Review" })}
                    className="w-full text-left px-3.5 py-2.5 rounded-xl bg-[#f4f9f6] hover:bg-[#e8f5ee] border border-[#cde4d8] text-xs font-semibold text-[#143d2b] flex items-center justify-between"
                  >
                    <span>Review sensitive &amp; escalated cases</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenNav("queue", undefined, { statusFilter: "Disputed" })}
                    className="w-full text-left px-3.5 py-2.5 rounded-xl bg-[#f4f9f6] hover:bg-[#e8f5ee] border border-[#cde4d8] text-xs font-semibold text-[#143d2b] flex items-center justify-between"
                  >
                    <span>Review citizen disputes</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenNav("queue", undefined, { slaRiskFilter: "HIGH" })}
                    className="w-full text-left px-3.5 py-2.5 rounded-xl bg-[#f4f9f6] hover:bg-[#e8f5ee] border border-[#cde4d8] text-xs font-semibold text-[#143d2b] flex items-center justify-between"
                  >
                    <span>View overdue / high SLA cases</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </>
              )}

              {session.role === "ADMIN" && (
                <>
                  <button
                    type="button"
                    onClick={() => onOpenNav("admin", "assignments")}
                    className="w-full text-left px-3.5 py-2.5 rounded-xl bg-[#f4f9f6] hover:bg-[#e8f5ee] border border-[#cde4d8] text-xs font-semibold text-[#143d2b] flex items-center justify-between"
                  >
                    <span className="flex items-center gap-2">
                      <UserCheck className="w-3.5 h-3.5" />
                      Manage staff &amp; assignments
                    </span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenNav("admin", "ai_quality")}
                    className="w-full text-left px-3.5 py-2.5 rounded-xl bg-[#f4f9f6] hover:bg-[#e8f5ee] border border-[#cde4d8] text-xs font-semibold text-[#143d2b] flex items-center justify-between"
                  >
                    <span className="flex items-center gap-2">
                      <Sparkles className="w-3.5 h-3.5" />
                      Open AI Quality &amp; Evaluation
                    </span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenNav("admin", "activity")}
                    className="w-full text-left px-3.5 py-2.5 rounded-xl bg-[#f4f9f6] hover:bg-[#e8f5ee] border border-[#cde4d8] text-xs font-semibold text-[#143d2b] flex items-center justify-between"
                  >
                    <span className="flex items-center gap-2">
                      <ShieldAlert className="w-3.5 h-3.5" />
                      View system audit activity
                    </span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </>
              )}
            </div>
          </section>

          {/* Compact Queue Preview (Next 5 Assigned Complaints) */}
          <section className="bg-white rounded-2xl border border-[#cde4d8] shadow-sm overflow-hidden">
            <div className="px-4 py-3 bg-[#f4f9f6] border-b border-[#cde4d8] flex items-center justify-between">
              <h3 className="text-xs font-bold text-[#143d2b]">Next in your queue</h3>
              <button
                type="button"
                onClick={() => onOpenNav("queue")}
                className="text-xs font-semibold text-[#143d2b] hover:underline"
              >
                View all complaints
              </button>
            </div>
            {previewItems.length === 0 ? (
              <div className="p-5 text-center text-xs text-[#527061]">No assigned complaints in queue.</div>
            ) : (
              <div className="divide-y divide-[#e8f5ee]">
                {previewItems.map((item) => (
                  <button
                    key={item.grievance_id}
                    type="button"
                    onClick={() => onOpenNav("queue", undefined, { selectedId: item.grievance_id })}
                    className="w-full text-left px-4 py-3 hover:bg-[#f4f9f6] transition space-y-1"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="text-xs font-bold text-[#143d2b]">{item.grievance_id}</span>
                      <div className="flex items-center gap-1.5">
                        <PriorityBadge priority={item.priority} />
                        <StatusBadge status={item.status} />
                      </div>
                    </div>
                    <div className="text-xs text-[#102a1e] line-clamp-1">{item.complaint_text}</div>
                    <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-[#527061]">
                      <span>
                        {item.broad_location_locality}, {item.broad_location_taluka}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {item.sla_days}d SLA • {item.submission_date}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* Privacy-safe Admin Aggregate Snapshot when on Admin Dashboard */}
          {session.role === "ADMIN" && adminAnalytics && (
            <section className="bg-[#e8f5ee] rounded-2xl border border-[#cde4d8] p-4 text-xs space-y-2">
              <div className="font-bold text-[#143d2b] flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" />
                Aggregate AI &amp; Audit Summary (No PII)
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div className="bg-white rounded-xl p-2.5 border border-[#cde4d8]">
                  <div className="text-[#527061]">Agent Runs</div>
                  <div className="text-base font-bold text-[#143d2b]">{adminAnalytics.aiStats.totalRuns}</div>
                </div>
                <div className="bg-white rounded-xl p-2.5 border border-[#cde4d8]">
                  <div className="text-[#527061]">Human Holds</div>
                  <div className="text-base font-bold text-amber-800">{adminAnalytics.aiStats.humanHolds}</div>
                </div>
                <div className="bg-white rounded-xl p-2.5 border border-[#cde4d8]">
                  <div className="text-[#527061]">Auto Actions</div>
                  <div className="text-base font-bold text-emerald-800">{adminAnalytics.aiStats.autoActions}</div>
                </div>
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
