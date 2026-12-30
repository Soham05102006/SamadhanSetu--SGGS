"use client";

import React, { useMemo } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  ClipboardList,
  Clock,
  FileText,
  Layers,
  Lock,
  MapPin,
  Monitor,
  ShieldAlert,
  Sparkles,
  UserCheck,
} from "lucide-react";
import type { AdminAnalyticsData } from "@/components/AdminConsole";
import { PriorityBadge, StatusBadge } from "@/components/Badges";
import { IncidentClusterPanel } from "@/components/IncidentClusterPanel";
import { DepartmentMultiTasksCard } from "@/components/officer/DepartmentMultiTasksCard";
import { HandoffAlertsMonitorPanel } from "@/components/officer/HandoffAlertsMonitorPanel";
import type { IncidentClusterSummary } from "@/lib/grievance-service";
import type { StaffNavSection } from "@/lib/navigation";
import type { DepartmentRecord, GrievanceRecord, SessionContext } from "@/lib/types";

interface KpiSummary {
  total: number;
  open: number;
  criticalSensitive: number;
  urgentSla: number;
  quarantined: number;
  resolved: number;
  inProgress?: number;
  overdue?: number;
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
  departments?: DepartmentRecord[];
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

  if (role === "DEPT_OFFICER") {
    const prioritized = [
      ...active.filter((g) => g.status === "Needs Info" || g.status === "Returned for Correction"),
      ...active.filter((g) => g.sla_risk_level === "HIGH" || g.sla_days <= 2),
      ...active.filter((g) => g.status === "Submitted" || g.status === "In Progress"),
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
      const isUrgent = item.sla_risk_level === "HIGH" || item.sla_days <= 2;
      const isMissing = item.status === "Needs Info" || item.status === "Returned for Correction";
      out.push({
        item,
        reason: item.incident_id
          ? `Part of ${item.incident_id} — open Related Reports to review cluster`
          : item.sensitive
            ? "Sensitive — requires escalation to Grievance Officer"
            : isMissing
              ? "Incomplete — awaiting citizen details or correction"
              : isUrgent
                ? `High SLA risk (${item.sla_days}d SLA)`
                : "Ready for department review & action",
        tone: item.sensitive ? "critical" : isUrgent || isMissing ? "warning" : "normal",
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
  departments = [],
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

  // Real data analytics derived strictly from scoped queueItems
  const analyticsBreakdown = useMemo(() => {
    const statusMap = new Map<string, number>();
    const priorityMap = new Map<string, number>([
      ["CRITICAL", 0],
      ["HIGH", 0],
      ["MEDIUM", 0],
      ["LOW", 0],
    ]);
    for (const g of queueItems) {
      statusMap.set(g.status, (statusMap.get(g.status) ?? 0) + 1);
      priorityMap.set(g.priority, (priorityMap.get(g.priority) ?? 0) + 1);
    }
    const statusBars = Array.from(statusMap.entries())
      .map(([status, count]) => ({ status, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);
    const maxStatus = Math.max(1, ...statusBars.map((s) => s.count));
    const priorityBars = Array.from(priorityMap.entries()).map(([priority, count]) => ({
      priority,
      count,
    }));
    const maxPriority = Math.max(1, ...priorityBars.map((p) => p.count));
    return { statusBars, maxStatus, priorityBars, maxPriority };
  }, [queueItems]);

  const uniqueDeptIds = useMemo(
    () => Array.from(new Set(session.departmentIds ?? [])),
    [session.departmentIds]
  );
  const uniqueCatIds = useMemo(
    () => Array.from(new Set(session.categoryIds ?? [])),
    [session.categoryIds]
  );
  const resolutionRatePct =
    counts.total > 0 ? Math.round((counts.resolved / counts.total) * 100) : 0;

  const assignmentLabel =
    uniqueDeptIds.length > 0
      ? `${uniqueDeptIds.length === 1 ? "Department" : "Departments"}: ${uniqueDeptIds.join(", ")}`
      : uniqueCatIds.length > 0
        ? `Assigned Categories: ${uniqueCatIds.length}`
        : "System-wide Oversight";

  const roleMeta: Record<
    string,
    { heading: string; welcome: string; primaryLabel: string; primaryAction: () => void }
  > = {
    DEPT_OFFICER: {
      heading: "Department Officer Workspace",
      welcome:
        "Review incoming complaints for completeness, request missing details, manage mock work orders, resolve routine cases, or escalate policy holds.",
      primaryLabel: "Review Assigned Cases",
      primaryAction: () => onOpenNav("queue"),
    },
    CATEGORY_OFFICER: {
      heading: "Category Grievance Officer Workspace",
      welcome:
        "Focus on sensitive, identity-protected, disputed, and escalated cases in your assigned categories.",
      primaryLabel: "Open Escalated Queue",
      primaryAction: () => onOpenNav("queue"),
    },
    ADMIN: {
      heading: "Administrator Overview",
      welcome:
        "Monitor aggregate department workload, manage staff assignments, and run synthetic AI quality checks.",
      primaryLabel: "Open Admin Console",
      primaryAction: () => onOpenNav("admin", "overview"),
    },
  };

  const meta = roleMeta[session.role] ?? roleMeta.DEPT_OFFICER;

  return (
    <div className="space-y-5 w-full">
      {/* 1. Role Heading & Assignment */}
      <div className="rounded-2xl border border-[#E9DDD0] bg-gradient-to-br from-[#FFFDFB] via-[#FDF8F3] to-[#FCEEE5]/70 p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-2xs">
        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-[11px] sm:text-xs">
            <span className="inline-flex items-center gap-1.5 font-bold text-[#C24A18] bg-[#FCEEE5] px-2.5 py-0.5 rounded-full border border-[#E8D7C3] break-words">
              <span className="w-1.5 h-1.5 rounded-full bg-[#2F6B4F] animate-pulse" />
              {assignmentLabel}
            </span>
            <span className="px-2.5 py-0.5 rounded-full bg-[#E3EFE6] border border-[#CBE0D1] text-[#2F6B4F] font-bold tabular-nums">
              {resolutionRatePct}% Resolution Rate
            </span>
            {session.role === "CATEGORY_OFFICER" && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#FFFDFB] text-[#2F6B4F] border border-[#CBE0D1] text-[11px] font-semibold">
                <Lock className="w-3 h-3 shrink-0" />
                Identity masking enforced
              </span>
            )}
          </div>
          <h2 className="text-lg sm:text-xl font-bold text-[#15110E] leading-snug tracking-tight">
            {meta.heading}
          </h2>
          <p className="text-xs sm:text-sm text-[#6B615A] leading-relaxed max-w-3xl">{meta.welcome}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {session.role === "DEPT_OFFICER" && (
            <button
              type="button"
              onClick={() => onOpenNav("team")}
              className="inline-flex items-center justify-center gap-1.5 h-10 px-3.5 rounded-xl border border-[#E9DDD0] bg-[#FFFDFB] hover:bg-[#F7ECDF] text-[#15110E] text-xs font-semibold transition cursor-pointer"
            >
              <UserCheck className="w-3.5 h-3.5 text-[#2F6B4F] shrink-0" />
              <span>Dept Staff</span>
            </button>
          )}
          {session.role === "CATEGORY_OFFICER" && (
            <button
              type="button"
              onClick={() => onOpenNav("analytics")}
              className="inline-flex items-center justify-center gap-1.5 h-10 px-3.5 rounded-xl border border-[#E9DDD0] bg-[#FFFDFB] hover:bg-[#F7ECDF] text-[#15110E] text-xs font-semibold transition cursor-pointer"
            >
              <BarChart3 className="w-3.5 h-3.5 text-[#C24A18] shrink-0" />
              <span>Analytics</span>
            </button>
          )}
          {session.role !== "ADMIN" && (
            <button
              type="button"
              onClick={() => onOpenNav("sessions")}
              className="inline-flex items-center justify-center gap-1.5 h-10 px-3.5 rounded-xl border border-[#E9DDD0] bg-[#FFFDFB] hover:bg-[#F7ECDF] text-[#15110E] text-xs font-semibold transition cursor-pointer"
            >
              <Monitor className="w-3.5 h-3.5 text-[#C24A18] shrink-0" />
              <span>Active Sessions</span>
            </button>
          )}
          <button
            type="button"
            onClick={meta.primaryAction}
            className="shrink-0 inline-flex items-center justify-center gap-2 h-10 px-4 rounded-xl bg-[#C24A18] hover:bg-[#A63D12] text-white text-xs sm:text-sm font-semibold shadow-2xs transition cursor-pointer"
          >
            <ClipboardList className="w-4 h-4 shrink-0" />
            <span>{meta.primaryLabel}</span>
            <ArrowRight className="w-4 h-4 shrink-0" />
          </button>
        </div>
      </div>

      {/* 2. Clickable Role-Specific Summary Cards */}
      {session.role === "DEPT_OFFICER" && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <button
            type="button"
            onClick={() => onOpenNav("queue", undefined, { statusFilter: "In Progress" })}
            className="text-left bg-[#FFFDFB] rounded-2xl border border-[#E9DDD0] p-4 shadow-2xs hover:-translate-y-0.5 hover:border-[#C24A18]/50 hover:shadow-sm transition-all cursor-pointer min-w-0 h-full flex flex-col justify-between"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-semibold text-[#6B615A] leading-snug">Active Dept Cases</div>
              <span className="w-8 h-8 rounded-lg bg-[#FCEEE5] text-[#C24A18] flex items-center justify-center shrink-0">
                <ClipboardList className="w-4 h-4" />
              </span>
            </div>
            <div>
              <div className="text-2xl font-bold text-[#15110E] mt-2 tabular-nums">{counts.open}</div>
              <div className="text-[11px] text-[#C24A18] mt-0.5 font-semibold">Of {counts.total} assigned →</div>
            </div>
          </button>
          <button
            type="button"
            onClick={() => onOpenNav("queue", undefined, { slaRiskFilter: "HIGH" })}
            className="text-left bg-[#FFFDFB] rounded-2xl border border-amber-200 p-4 shadow-2xs hover:-translate-y-0.5 hover:border-amber-500 hover:shadow-sm transition-all cursor-pointer min-w-0 h-full flex flex-col justify-between"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-semibold text-amber-800 leading-snug">SLA Risk (&le; 2 days)</div>
              <span className="w-8 h-8 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
                <Clock className="w-4 h-4" />
              </span>
            </div>
            <div>
              <div className="text-2xl font-bold text-amber-800 mt-2 tabular-nums">{counts.urgentSla}</div>
              <div className="text-[11px] text-[#6B615A] mt-0.5">Priority attention</div>
            </div>
          </button>
          <button
            type="button"
            onClick={() => onOpenNav("queue", undefined, { statusFilter: "Grievance Officer Review" })}
            className="text-left bg-[#FFFDFB] rounded-2xl border border-rose-200 p-4 shadow-2xs hover:-translate-y-0.5 hover:border-rose-500 hover:shadow-sm transition-all cursor-pointer min-w-0 h-full flex flex-col justify-between"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-semibold text-rose-800 leading-snug">Sensitive / Escalated</div>
              <span className="w-8 h-8 rounded-lg bg-rose-50 text-rose-700 flex items-center justify-center shrink-0">
                <ShieldAlert className="w-4 h-4" />
              </span>
            </div>
            <div>
              <div className="text-2xl font-bold text-rose-800 mt-2 tabular-nums">{counts.criticalSensitive}</div>
              <div className="text-[11px] text-[#6B615A] mt-0.5">Grievance Officer review</div>
            </div>
          </button>
          <button
            type="button"
            onClick={() => onOpenNav("queue", undefined, { statusFilter: "Resolved" })}
            className="text-left bg-[#FFFDFB] rounded-2xl border border-[#CBE0D1] p-4 shadow-2xs hover:-translate-y-0.5 hover:border-[#2F6B4F] hover:shadow-sm transition-all cursor-pointer min-w-0 h-full flex flex-col justify-between"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-semibold text-[#2F6B4F] leading-snug">Resolved / Closed</div>
              <span className="w-8 h-8 rounded-lg bg-[#E3EFE6] text-[#2F6B4F] flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-4 h-4" />
              </span>
            </div>
            <div>
              <div className="text-2xl font-bold text-[#2F6B4F] mt-2 tabular-nums">{counts.resolved}</div>
              <div className="text-[11px] text-[#6B615A] mt-0.5">Completed in dept</div>
            </div>
          </button>
        </div>
      )}

      {session.role === "CATEGORY_OFFICER" && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <button
            type="button"
            onClick={() => onOpenNav("queue", undefined, { statusFilter: "Grievance Officer Review" })}
            className="text-left bg-[#FFFDFB] rounded-2xl border border-rose-200 p-4 shadow-2xs hover:-translate-y-0.5 hover:border-rose-500 hover:shadow-sm transition-all cursor-pointer min-w-0 h-full flex flex-col justify-between"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-semibold text-rose-800 leading-snug">Sensitive / Policy Hold</div>
              <span className="w-8 h-8 rounded-lg bg-rose-50 text-rose-700 flex items-center justify-center shrink-0">
                <ShieldAlert className="w-4 h-4" />
              </span>
            </div>
            <div>
              <div className="text-2xl font-bold text-rose-800 mt-2 tabular-nums">{counts.criticalSensitive}</div>
              <div className="text-[11px] text-[#6B615A] mt-0.5">Mandatory human review</div>
            </div>
          </button>
          <button
            type="button"
            onClick={() => onOpenNav("queue", undefined, { slaRiskFilter: "HIGH" })}
            className="text-left bg-[#FFFDFB] rounded-2xl border border-amber-200 p-4 shadow-2xs hover:-translate-y-0.5 hover:border-amber-500 hover:shadow-sm transition-all cursor-pointer min-w-0 h-full flex flex-col justify-between"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-semibold text-amber-800 leading-snug">Overdue / SLA Risk</div>
              <span className="w-8 h-8 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
                <Clock className="w-4 h-4" />
              </span>
            </div>
            <div>
              <div className="text-2xl font-bold text-amber-800 mt-2 tabular-nums">{counts.urgentSla}</div>
              <div className="text-[11px] text-[#6B615A] mt-0.5">Review deadlines</div>
            </div>
          </button>
          <button
            type="button"
            onClick={() => onOpenNav("queue")}
            className="text-left bg-[#FFFDFB] rounded-2xl border border-[#E9DDD0] p-4 shadow-2xs hover:-translate-y-0.5 hover:border-[#C24A18]/50 hover:shadow-sm transition-all cursor-pointer min-w-0 h-full flex flex-col justify-between"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-semibold text-[#6B615A] leading-snug">Open in Categories</div>
              <span className="w-8 h-8 rounded-lg bg-[#FCEEE5] text-[#C24A18] flex items-center justify-center shrink-0">
                <ClipboardList className="w-4 h-4" />
              </span>
            </div>
            <div>
              <div className="text-2xl font-bold text-[#15110E] mt-2 tabular-nums">{counts.open}</div>
              <div className="text-[11px] text-[#C24A18] mt-0.5 font-semibold">Assigned scope →</div>
            </div>
          </button>
          <button
            type="button"
            onClick={() => onOpenNav("quarantine")}
            className="text-left bg-[#FFFDFB] rounded-2xl border border-[#E9DDD0] p-4 shadow-2xs hover:-translate-y-0.5 hover:border-[#C24A18]/50 hover:shadow-sm transition-all cursor-pointer min-w-0 h-full flex flex-col justify-between"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-semibold text-[#6B615A] leading-snug">Quarantined Review</div>
              <span className="w-8 h-8 rounded-lg bg-[#FBF4EC] text-[#6B615A] flex items-center justify-center shrink-0">
                <AlertTriangle className="w-4 h-4" />
              </span>
            </div>
            <div>
              <div className="text-2xl font-bold text-[#15110E] mt-2 tabular-nums">{counts.quarantined}</div>
              <div className="text-[11px] text-[#6B615A] mt-0.5">Flagged cases</div>
            </div>
          </button>
        </div>
      )}

      {session.role === "ADMIN" && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
          <button
            type="button"
            onClick={() => onOpenNav("queue")}
            className="text-left bg-white rounded-lg border border-slate-200 p-3 sm:p-4 shadow-2xs hover:border-[#2563EB] transition cursor-pointer min-w-0 h-full"
          >
            <div className="text-[11px] sm:text-xs font-semibold text-[#64748B] leading-snug">Open Across System</div>
            <div className="text-xl sm:text-2xl font-bold text-[#142B4A] mt-1 tabular-nums">{counts.open}</div>
            <div className="text-[10px] sm:text-[11px] text-[#64748B] mt-0.5">Of {counts.total} total</div>
          </button>
          <button
            type="button"
            onClick={() => onOpenNav("queue", undefined, { priorityFilter: "CRITICAL" })}
            className="text-left bg-white rounded-lg border border-rose-200 p-3 sm:p-4 shadow-2xs hover:border-rose-500 transition cursor-pointer min-w-0 h-full"
          >
            <div className="text-[11px] sm:text-xs font-semibold text-rose-800 leading-snug">Critical / Sensitive</div>
            <div className="text-xl sm:text-2xl font-bold text-rose-800 mt-1 tabular-nums">{counts.criticalSensitive}</div>
            <div className="text-[10px] sm:text-[11px] text-[#64748B] mt-0.5">Human oversight</div>
          </button>
          <button
            type="button"
            onClick={() => onOpenNav("quarantine")}
            className="text-left bg-white rounded-lg border border-amber-200 p-3 sm:p-4 shadow-2xs hover:border-amber-500 transition cursor-pointer min-w-0 h-full"
          >
            <div className="text-[11px] sm:text-xs font-semibold text-amber-800 leading-snug">Quarantined Spam</div>
            <div className="text-xl sm:text-2xl font-bold text-amber-800 mt-1 tabular-nums">{counts.quarantined}</div>
            <div className="text-[10px] sm:text-[11px] text-[#64748B] mt-0.5">Preserved for review</div>
          </button>
          <button
            type="button"
            onClick={() => onOpenNav("admin", "overview")}
            className="text-left bg-white rounded-lg border border-teal-200 p-3 sm:p-4 shadow-2xs hover:border-[#0D9488] transition cursor-pointer min-w-0 h-full"
          >
            <div className="text-[11px] sm:text-xs font-semibold text-[#0D9488] leading-snug">Resolved / Closed</div>
            <div className="text-xl sm:text-2xl font-bold text-[#0D9488] mt-1 tabular-nums">{counts.resolved}</div>
            <div className="text-[10px] sm:text-[11px] text-[#64748B] mt-0.5">View dept breakdown</div>
          </button>
        </div>
      )}

      {/* Real Scoped Queue Analytics Charts */}
      {queueItems.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5">
          <section className="bg-[#FFFDFB] rounded-2xl border border-[#E9DDD0] p-4 sm:p-5 shadow-2xs space-y-3.5 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#EFE5DA]">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#15110E] flex items-center gap-1.5">
                <BarChart3 className="w-4 h-4 text-[#C24A18] shrink-0" />
                Current Page Status Distribution
              </h3>
              <span className="px-2 py-0.5 rounded-full bg-[#FBF4EC] border border-[#E9DDD0] text-[11px] font-semibold text-[#6B615A] shrink-0">
                {queueItems.length} visible cases
              </span>
            </div>
            <div className="space-y-2.5">
              {analyticsBreakdown.statusBars.map((b) => {
                const pct = Math.round((b.count / queueItems.length) * 100);
                return (
                  <button
                    key={b.status}
                    type="button"
                    onClick={() => onOpenNav("queue", undefined, { statusFilter: b.status })}
                    className="w-full text-left flex flex-col xs:flex-row xs:items-center gap-1 xs:gap-3 text-xs group cursor-pointer"
                  >
                    <div className="flex items-center justify-between xs:block xs:w-28 sm:w-36 shrink-0">
                      <span className="truncate text-[#2B2420] group-hover:text-[#C24A18] font-medium block transition-colors">
                        {b.status}
                      </span>
                      <span className="xs:hidden font-bold text-[#15110E] tabular-nums">
                        {b.count} ({pct}%)
                      </span>
                    </div>
                    <div className="flex-1 h-2 bg-[#F7ECDF] rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#C24A18] rounded-full transition-all duration-300"
                        style={{ width: `${Math.round((b.count / analyticsBreakdown.maxStatus) * 100)}%` }}
                      />
                    </div>
                    <span className="hidden xs:inline w-16 text-right font-bold text-[#15110E] tabular-nums shrink-0">
                      {b.count} <span className="text-[#6B615A] font-normal">({pct}%)</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="bg-[#FFFDFB] rounded-2xl border border-[#E9DDD0] p-4 sm:p-5 shadow-2xs space-y-3.5 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#EFE5DA]">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#15110E] flex items-center gap-1.5">
                <Activity className="w-4 h-4 text-[#2F6B4F] shrink-0" />
                Priority Breakdown (Visible Queue)
              </h3>
              <span className="px-2 py-0.5 rounded-full bg-[#E3EFE6] border border-[#CBE0D1] text-[11px] font-semibold text-[#2F6B4F] shrink-0">
                Live database slice
              </span>
            </div>
            <div className="space-y-2.5">
              {analyticsBreakdown.priorityBars.map((p) => (
                <button
                  key={p.priority}
                  type="button"
                  onClick={() => onOpenNav("queue", undefined, { priorityFilter: p.priority })}
                  className="w-full flex items-center gap-2.5 sm:gap-3 text-xs cursor-pointer group"
                >
                  <span className="w-20 sm:w-24 shrink-0 text-left">
                    <PriorityBadge priority={p.priority} />
                  </span>
                  <div className="flex-1 h-2 bg-[#F7ECDF] rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        p.priority === "CRITICAL"
                          ? "bg-rose-500"
                          : p.priority === "HIGH"
                            ? "bg-amber-500"
                            : p.priority === "MEDIUM"
                              ? "bg-[#C24A18]"
                              : "bg-[#9B8E83]"
                      }`}
                      style={{
                        width: `${Math.round((p.count / analyticsBreakdown.maxPriority) * 100)}%`,
                      }}
                    />
                  </div>
                  <span className="w-10 text-right font-bold text-[#15110E] tabular-nums shrink-0">{p.count}</span>
                </button>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* Related Reports / Incident Clusters */}
      {(session.role === "DEPT_OFFICER" || incidentClusters.length > 0) && (
        <section className="bg-white rounded-lg border border-slate-200 shadow-2xs overflow-hidden">
          <div className="px-4 sm:px-5 py-3.5 bg-[#F8FAFC] border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#172033] flex items-center gap-2">
                <Layers className="w-4 h-4 text-[#2563EB]" />
                Related Reports / Incident Clusters ({incidentClusters.length})
              </h3>
              <p className="text-[11px] text-[#64748B]">
                Similar reports grouped by issue, category, locality, and 14-day window. Individual Grievance IDs remain separate.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onOpenNav("queue", undefined, { groupingFilter: "CONFIRMED_GROUPS" })}
              className="text-xs font-semibold text-[#2563EB] hover:underline cursor-pointer"
            >
              Filter clusters in queue
            </button>
          </div>

          {incidentClusters.length === 0 ? (
            <div className="p-5 text-xs text-[#64748B]">
              No related incident clusters or possible matches currently in your assigned scope.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {incidentClusters.slice(0, 4).map((cluster) => {
                const isPossible = cluster.groupingState === "POSSIBLE_MATCH";
                const isOpen = openClusterKey === cluster.clusterKey;
                return (
                  <div key={cluster.clusterKey} className="p-4 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-mono font-bold text-[#142B4A]">
                            {cluster.incidentId ?? "Possible Match"}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded text-[11px] font-semibold border ${
                              isPossible
                                ? "bg-amber-50 text-amber-800 border-amber-200"
                                : "bg-teal-50 text-[#0D9488] border-teal-200"
                            }`}
                          >
                            {isPossible ? "Possible match — review needed" : "Confirmed group"}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-slate-100 text-[#142B4A] border border-slate-200 text-[11px] font-semibold">
                            {cluster.reportCount} reports
                          </span>
                          <span className="text-[11px] text-[#64748B] uppercase font-semibold">
                            {cluster.languages.join(" / ")}
                          </span>
                        </div>
                        <div className="text-xs font-semibold text-[#172033] line-clamp-1">{cluster.title}</div>
                        <div className="text-[11px] text-[#64748B] flex flex-wrap gap-x-3">
                          <span>
                            {cluster.locality}, {cluster.taluka}
                          </span>
                          <span>
                            {cluster.minDate} – {cluster.maxDate}
                          </span>
                        </div>
                        {cluster.matchEvidence[0] && (
                          <div className="text-[11px] text-[#334155] line-clamp-1">
                            Evidence: {cluster.matchEvidence[0]}
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => setOpenClusterKey(isOpen ? null : cluster.clusterKey)}
                        className="w-full sm:w-auto shrink-0 inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3.5 py-2 rounded-lg bg-[#142B4A] hover:bg-[#1D3B63] text-white text-xs font-semibold transition cursor-pointer"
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

      {/* 3 & 4. Balanced 2-Column Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <section className="lg:col-span-7 min-w-0 h-full bg-[#FFFDFB] rounded-2xl border border-[#E9DDD0] shadow-2xs overflow-hidden flex flex-col">
          <div className="px-4 sm:px-5 py-3.5 bg-[#FDF8F3] border-b border-[#EFE5DA] flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[#15110E] flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-[#C24A18]" />
              Needs Attention
            </h3>
            <span className="text-[11px] text-[#6B615A]">Prioritized for your role</span>
          </div>

          {attentionList.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#6B615A] space-y-1.5">
              <CheckCircle2 className="w-6 h-6 text-[#2F6B4F] mx-auto" />
              <p className="font-semibold text-[#15110E]">All Caught Up!</p>
              <p>No urgent items currently waiting in your assigned queue.</p>
            </div>
          ) : (
            <div className="divide-y divide-[#EFE5DA]">
              {attentionList.map(({ item, reason, tone }) => (
                <div
                  key={item.grievance_id}
                  className="p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#FDF8F3]/70 transition"
                >
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                      <span className="text-xs font-mono font-bold text-[#15110E]">{item.grievance_id}</span>
                      <StatusBadge status={item.status} />
                      <PriorityBadge priority={item.priority} />
                    </div>
                    <div className="text-xs font-semibold text-[#15110E] line-clamp-2 leading-relaxed">
                      {item.subcategory} — {item.complaint_text}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
                      <span className="inline-flex items-center gap-1 text-[#6B615A]">
                        <MapPin className="w-3 h-3 text-[#C24A18]" />
                        {item.broad_location_locality}, {item.broad_location_taluka}
                      </span>
                      <span
                        className={`font-medium ${
                          tone === "critical"
                            ? "text-rose-700"
                            : tone === "warning"
                              ? "text-amber-700"
                              : "text-[#2F6B4F]"
                        }`}
                      >
                        {reason}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenNav("queue", undefined, { selectedId: item.grievance_id })}
                    className="w-full sm:w-auto shrink-0 inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-xl bg-[#C24A18] hover:bg-[#A63D12] text-white text-xs font-semibold shadow-2xs transition cursor-pointer"
                  >
                    <span>Open Case</span>
                    <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        <div className="lg:col-span-5 space-y-5">
          <section className="bg-[#FFFDFB] rounded-2xl border border-[#E9DDD0] p-4 sm:p-5 shadow-2xs space-y-3">
            <h3 className="text-sm font-bold text-[#15110E]">Quick Actions</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2">
              {session.role === "DEPT_OFFICER" && (
                <>
                  <button
                    type="button"
                    onClick={() => onOpenNav("queue", undefined, { statusFilter: "Submitted" })}
                    className="w-full text-left px-3.5 py-2.5 rounded-xl bg-[#FDF8F3] hover:bg-[#F7ECDF] border border-[#E9DDD0] text-xs font-semibold text-[#15110E] flex items-center justify-between transition cursor-pointer"
                  >
                    <span>Review new &amp; intake cases</span>
                    <ArrowRight className="w-3.5 h-3.5 text-[#C24A18]" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenNav("queue", undefined, { statusFilter: "In Progress" })}
                    className="w-full text-left px-3.5 py-2.5 rounded-xl bg-[#FDF8F3] hover:bg-[#F7ECDF] border border-[#E9DDD0] text-xs font-semibold text-[#15110E] flex items-center justify-between transition cursor-pointer"
                  >
                    <span>Open in-progress work</span>
                    <ArrowRight className="w-3.5 h-3.5 text-[#C24A18]" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenNav("grievance-officers")}
                    className="w-full text-left px-3.5 py-2.5 rounded-xl bg-[#FDF8F3] hover:bg-[#F7ECDF] border border-[#E9DDD0] text-xs font-semibold text-[#15110E] flex items-center justify-between transition cursor-pointer"
                  >
                    <span>Grievance Officers &amp; Workload</span>
                    <ArrowRight className="w-3.5 h-3.5 text-[#2F6B4F]" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenNav("map")}
                    className="w-full text-left px-3.5 py-2.5 rounded-xl bg-[#FCEEE5] hover:bg-[#F7E0D0] border border-[#E8D7C3] text-xs font-semibold text-[#C24A18] flex items-center justify-between transition cursor-pointer"
                  >
                    <span>Open Department Map</span>
                    <ArrowRight className="w-3.5 h-3.5 text-[#C24A18]" />
                  </button>
                </>
              )}

              {session.role === "CATEGORY_OFFICER" && (
                <>
                  <button
                    type="button"
                    onClick={() => onOpenNav("queue", undefined, { statusFilter: "Grievance Officer Review" })}
                    className="w-full text-left px-3.5 py-2.5 rounded-xl bg-[#FDF8F3] hover:bg-[#F7ECDF] border border-[#E9DDD0] text-xs font-semibold text-[#15110E] flex items-center justify-between transition cursor-pointer"
                  >
                    <span>Review sensitive &amp; escalated cases</span>
                    <ArrowRight className="w-3.5 h-3.5 text-[#C24A18]" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenNav("queue", undefined, { statusFilter: "Disputed" })}
                    className="w-full text-left px-3.5 py-2.5 rounded-xl bg-[#FDF8F3] hover:bg-[#F7ECDF] border border-[#E9DDD0] text-xs font-semibold text-[#15110E] flex items-center justify-between transition cursor-pointer"
                  >
                    <span>Review citizen disputes</span>
                    <ArrowRight className="w-3.5 h-3.5 text-[#C24A18]" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenNav("queue", undefined, { slaRiskFilter: "HIGH" })}
                    className="w-full text-left px-3.5 py-2.5 rounded-xl bg-[#FDF8F3] hover:bg-[#F7ECDF] border border-[#E9DDD0] text-xs font-semibold text-[#15110E] flex items-center justify-between transition cursor-pointer"
                  >
                    <span>View overdue / high SLA cases</span>
                    <ArrowRight className="w-3.5 h-3.5 text-[#C24A18]" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenNav("reports")}
                    className="w-full text-left px-3.5 py-2.5 rounded-xl bg-[#FCEEE5] hover:bg-[#F7E0D0] border border-[#E8D7C3] text-xs font-semibold text-[#C24A18] flex items-center justify-between transition cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <FileText className="w-3.5 h-3.5" />
                      Reports &amp; Category Export
                    </span>
                    <ArrowRight className="w-3.5 h-3.5 text-[#C24A18]" />
                  </button>
                </>
              )}

              {session.role === "ADMIN" && (
                <>
                  <button
                    type="button"
                    onClick={() => onOpenNav("admin", "assignments")}
                    className="w-full text-left px-3.5 py-2.5 rounded-lg bg-[#F8FAFC] hover:bg-slate-100 border border-slate-200 text-xs font-semibold text-[#142B4A] flex items-center justify-between cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <UserCheck className="w-3.5 h-3.5 text-[#2563EB]" />
                      Manage staff &amp; assignments
                    </span>
                    <ArrowRight className="w-3.5 h-3.5 text-[#2563EB]" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenNav("admin", "ai_quality")}
                    className="w-full text-left px-3.5 py-2.5 rounded-lg bg-[#F8FAFC] hover:bg-slate-100 border border-slate-200 text-xs font-semibold text-[#142B4A] flex items-center justify-between cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <Sparkles className="w-3.5 h-3.5 text-[#0D9488]" />
                      Open AI Quality &amp; Evaluation
                    </span>
                    <ArrowRight className="w-3.5 h-3.5 text-[#2563EB]" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenNav("admin", "activity")}
                    className="w-full text-left px-3.5 py-2.5 rounded-lg bg-[#F8FAFC] hover:bg-slate-100 border border-slate-200 text-xs font-semibold text-[#142B4A] flex items-center justify-between cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <ShieldAlert className="w-3.5 h-3.5 text-[#2563EB]" />
                      View system audit activity
                    </span>
                    <ArrowRight className="w-3.5 h-3.5 text-[#2563EB]" />
                  </button>
                </>
              )}
            </div>
          </section>

          <section className="bg-[#FFFDFB] rounded-2xl border border-[#E9DDD0] shadow-2xs overflow-hidden">
            <div className="px-4 py-3 bg-[#FDF8F3] border-b border-[#EFE5DA] flex items-center justify-between">
              <h3 className="text-xs font-bold text-[#15110E]">Next in your queue</h3>
              <button
                type="button"
                onClick={() => onOpenNav("queue")}
                className="text-xs font-semibold text-[#C24A18] hover:underline cursor-pointer"
              >
                View all complaints →
              </button>
            </div>
            {previewItems.length === 0 ? (
              <div className="p-5 text-center text-xs text-[#6B615A]">No assigned complaints in queue.</div>
            ) : (
              <div className="divide-y divide-[#EFE5DA]">
                {previewItems.map((item) => (
                  <button
                    key={item.grievance_id}
                    type="button"
                    onClick={() => onOpenNav("queue", undefined, { selectedId: item.grievance_id })}
                    className="w-full text-left px-4 py-3 hover:bg-[#FDF8F3]/70 transition space-y-1 cursor-pointer"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="text-xs font-mono font-bold text-[#15110E]">{item.grievance_id}</span>
                      <div className="flex items-center gap-1.5">
                        <PriorityBadge priority={item.priority} />
                        <StatusBadge status={item.status} />
                      </div>
                    </div>
                    <div className="text-xs text-[#2B2420] line-clamp-1">{item.complaint_text}</div>
                    <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-[#6B615A]">
                      <span>
                        {item.broad_location_locality}, {item.broad_location_taluka}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[#C24A18] font-medium">
                        <Clock className="w-3 h-3" />
                        {item.sla_days}d SLA • {item.submission_date}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>

          {session.role === "DEPT_OFFICER" && (
            <DepartmentMultiTasksCard
              onOpenGrievance={(gid) => onOpenNav("queue", undefined, { selectedId: gid })}
            />
          )}

          {(session.role === "ADMIN" ||
            session.role === "CATEGORY_OFFICER" ||
            session.departmentId === "D020" ||
            Boolean(session.departmentIds?.includes("D020"))) && (
            <HandoffAlertsMonitorPanel
              departments={departments}
              onOpenGrievance={(gid) => onOpenNav("queue", undefined, { selectedId: gid })}
            />
          )}

          {session.role === "ADMIN" && adminAnalytics && (
            <section className="bg-blue-50/70 rounded-lg border border-blue-200 p-4 text-xs space-y-2">
              <div className="font-bold text-[#142B4A] flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-[#0D9488]" />
                Aggregate AI &amp; Audit Summary (No PII)
              </div>
              <div className="grid grid-cols-1 xs:grid-cols-3 gap-2">
                <div className="bg-white rounded-lg p-2.5 border border-slate-200">
                  <div className="text-[#64748B]">Agent Runs</div>
                  <div className="text-base font-bold text-[#142B4A] tabular-nums">{adminAnalytics.aiStats.totalRuns}</div>
                </div>
                <div className="bg-white rounded-lg p-2.5 border border-slate-200">
                  <div className="text-[#64748B]">Human Holds</div>
                  <div className="text-base font-bold text-amber-700 tabular-nums">{adminAnalytics.aiStats.humanHolds}</div>
                </div>
                <div className="bg-white rounded-lg p-2.5 border border-slate-200">
                  <div className="text-[#64748B]">Auto Actions</div>
                  <div className="text-base font-bold text-[#0D9488] tabular-nums">{adminAnalytics.aiStats.autoActions}</div>
                </div>
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
