"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { AnimatedNumber } from "@/components/core/animated-number";
import {
  AlertTriangle,
  Bot,
  Building2,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ClipboardList,
  Clock,
  ExternalLink,
  FileText,
  Filter,
  History,
  Layers,
  LayoutGrid,
  List,
  Lock,
  MoreVertical,
  Send,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  X,
} from "lucide-react";
import dynamic from "next/dynamic";

const AgentPipelineVisualizer = dynamic(
  () => import("@/components/AgentPipelineVisualizer").then((m) => m.AgentPipelineVisualizer),
  { ssr: false, loading: () => <div className="h-28 rounded-xl bg-slate-100 animate-pulse" /> }
);
import { PolicyFlagBadge, PriorityBadge, StatusBadge } from "@/components/Badges";
import { AiRecommendationPanel } from "@/components/AiRecommendationPanel";
import { WorkPhotoDocumentation } from "@/components/shared/WorkPhotoDocumentation";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { OfficerFieldTaskPanel } from "@/components/officer/OfficerFieldTaskPanel";
import { MultiDeptWorkflowPanel } from "@/components/officer/MultiDeptWorkflowPanel";
import { EscalationTimelinePanel } from "@/components/officer/EscalationTimelinePanel";
const IncidentClusterPanel = dynamic(
  () => import("@/components/IncidentClusterPanel").then((m) => m.IncidentClusterPanel),
  { ssr: false, loading: () => <div className="h-44 rounded-xl bg-slate-100 animate-pulse" /> }
);
import { StatusTimeline } from "@/components/StatusTimeline";
import type { IncidentClusterSummary } from "@/lib/grievance-service";
import { LANGUAGE_LABELS } from "@/lib/i18n";
import type {
  AgentRunRecord,
  AttachmentRecord,
  AuditEventRecord,
  CategoryRecord,
  DepartmentRecord,
  DepartmentStaffMemberRecord,
  GrievanceRecord,
  IncidentRecord,
  MockNotificationRecord,
  MockWorkOrderRecord,
  SessionContext,

  SimilarCaseMatch,
  UserAccountRecord,
} from "@/lib/types";




export interface QueueResponse {
  items: GrievanceRecord[];
  criticalItems?: GrievanceRecord[];
  total: number;
  page: number;
  pageSize: number;
  kpi: {
    total: number;
    open: number;
    criticalSensitive: number;
    urgentSla: number;
    quarantined: number;
    inProgress?: number;
    overdue?: number;
    disputed?: number;
    needsInfo?: number;
    resolved: number;
  };
}

export interface DetailResponse {
  grievance: GrievanceRecord;
  departmentDemo: {
    contact_email_demo: string;
    mock_webhook_id: string;
    contact_channel: string;
  };
  attachments: AttachmentRecord[];
  auditEvents: AuditEventRecord[];
  incident: IncidentRecord | null;
  incidentMembers: GrievanceRecord[];
  similarCases: SimilarCaseMatch[];
  agentRuns: AgentRunRecord[];
  workOrders: MockWorkOrderRecord[];
  notifications: MockNotificationRecord[];
  traceInfo: {
    traceId: string;
    platformName: string;
    localUrl: string;
    externalUrl: string | null;
  } | null;
}

interface StaffWorkbenchProps {
  mode: "queue" | "quarantine";
  session: SessionContext;
  departments: DepartmentRecord[];
  categories: CategoryRecord[];
  talukas: string[];
  officers?: UserAccountRecord[];
  teamStaff?: DepartmentStaffMemberRecord[];
  queueData: QueueResponse | null;
  loadingQueue: boolean;
  page: number;
  pageSize: number;
  searchQuery: string;
  statusFilter: string;
  priorityFilter: string;
  slaRiskFilter: string;
  deptFilter: string;
  catFilter: string;
  talukaFilter: string;
  languageFilter: string;
  groupingFilter: "ALL" | "INDIVIDUAL" | "CONFIRMED_GROUPS" | "POSSIBLE_MATCHES";
  overdueOnly?: boolean;
  wrongRoutedOnly?: boolean;
  dateFrom?: string;
  dateTo?: string;
  sortBy?: "priority_desc" | "newest" | "oldest" | "longest_pending" | "overdue_first";
  onBulkAction?: (
    grievanceIds: string[],
    action: "ASSIGN_DEPARTMENT" | "SET_PRIORITY" | "SET_STATUS" | "ACCEPT_CASE" | "QUARANTINE_SPAM",
    reason: string,
    extra?: { departmentId?: string; priority?: string; newStatus?: string }
  ) => Promise<void>;
  clusterData?: {
    clusters: IncidentClusterSummary[];
    total: number;
    page: number;
    pageSize: number;
  } | null;
  selectedClusterKey?: string | null;
  onSelectClusterKey?: (key: string) => void;
  onReviewPossibleMatch?: (candidateId: string, decision: "CONFIRM" | "SEPARATE") => Promise<void>;
  onChangeFilters: (next: {
    page?: number;
    pageSize?: number;
    searchQuery?: string;
    statusFilter?: string;
    priorityFilter?: string;
    slaRiskFilter?: string;
    deptFilter?: string;
    catFilter?: string;
    talukaFilter?: string;
    languageFilter?: string;
    groupingFilter?: "ALL" | "INDIVIDUAL" | "CONFIRMED_GROUPS" | "POSSIBLE_MATCHES";
    overdueOnly?: boolean;
    wrongRoutedOnly?: boolean;
    dateFrom?: string;
    dateTo?: string;
    sortBy?: "priority_desc" | "newest" | "oldest" | "longest_pending" | "overdue_first";
  }) => void;
  selectedId: string | null;
  onSelectId: (id: string) => void;
  initialWorkspaceOpen?: boolean;
  onRefreshCase?: () => Promise<void>;
  detail: DetailResponse | null;
  loadingDetail: boolean;
  busyAction: boolean;
  actionMsg: { type: "ok" | "err"; text: string } | null;
  onRunAction: (action: string, extra?: Record<string, unknown>) => Promise<boolean>;
  onRerunAgents: () => Promise<void>;
}

const ROLE_LABELS: Record<string, string> = {
  DEPT_OFFICER: "Department Officer",
  CATEGORY_OFFICER: "Category Grievance Officer",
  ADMIN: "Admin",
};

export function StaffWorkbench({
  mode,
  session,
  departments,
  categories,
  talukas,
  officers = [],
  queueData,
  loadingQueue,
  page,
  pageSize,
  searchQuery,
  statusFilter,
  priorityFilter,
  slaRiskFilter,
  deptFilter,
  catFilter,
  talukaFilter,
  languageFilter,
  groupingFilter,
  overdueOnly = false,
  wrongRoutedOnly = false,
  dateFrom = "",
  dateTo = "",
  sortBy = "priority_desc",
  onBulkAction,
  clusterData,
  selectedClusterKey,
  onSelectClusterKey,
  onReviewPossibleMatch,
  onChangeFilters,
  selectedId,
  onSelectId,
  initialWorkspaceOpen = false,
  onRefreshCase,
  detail,
  loadingDetail,
  busyAction,
  actionMsg,
  onRunAction,
  onRerunAgents,
}: StaffWorkbenchProps) {
  const [showMoreFilters, setShowMoreFilters] = useState(false);
  const [criticalExpanded, setCriticalExpanded] = useState(false);
  const [criticalCollapsed, setCriticalCollapsed] = useState(false);
  const [workspaceOpen, setWorkspaceOpen] = useState(initialWorkspaceOpen);
  const [detailTab, setDetailTab] = useState<"overview" | "actions" | "work_photos" | "ai" | "audit">("overview");
  const pendingMobileScrollIdRef = useRef<string | null>(null);
  const detailHeaderRef = useRef<HTMLDivElement | null>(null);
  const detailHeadingRef = useRef<HTMLHeadingElement | null>(null);

  function openComplaintWorkspace(
    grievanceId: string,
    tab: "overview" | "actions" | "work_photos" | "ai" | "audit" = "overview"
  ) {
    pendingMobileScrollIdRef.current = grievanceId;
    onSelectId(grievanceId);
    setDetailTab(tab);
    setWorkspaceOpen(true);
    setOpenRowMenuId(null);
  }
  const [openRowMenuId, setOpenRowMenuId] = useState<string | null>(null);
  const [showAiTechDetails, setShowAiTechDetails] = useState(false);
  const [incidentPage, setIncidentPage] = useState(1);
  const [showAllAudit, setShowAllAudit] = useState(false);
  const [draftNotes, setDraftNotes] = useState<Record<string, string>>({});
  const [lastFailedAction, setLastFailedAction] = useState<{
    grievanceId: string;
    action: string;
    extra?: Record<string, unknown>;
    draftKey?: string;
  } | null>(null);
  const [targetDept, setTargetDept] = useState(
    session.departmentIds?.[0] ?? departments[0]?.department_id ?? "D001"
  );
  const [assignOfficerId, setAssignOfficerId] = useState("");
  const [nextStatusVal, setNextStatusVal] = useState("In Progress");
  const [showAdvancedActions, setShowAdvancedActions] = useState(false);
  const [viewMode, setViewMode] = useState<"card" | "list">("card");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkActionType, setBulkActionType] = useState<
    "ASSIGN_DEPARTMENT" | "SET_PRIORITY" | "SET_STATUS" | "ACCEPT_CASE" | "QUARANTINE_SPAM"
  >(session.role === "ADMIN" ? "ASSIGN_DEPARTMENT" : "SET_STATUS");
  const [bulkDeptId, setBulkDeptId] = useState(departments[0]?.department_id ?? "D001");
  const [bulkPriority, setBulkPriority] = useState<"CRITICAL" | "HIGH" | "MEDIUM" | "LOW">("HIGH");
  const [bulkStatusVal, setBulkStatusVal] = useState("In Progress");
  const [bulkReason, setBulkReason] = useState("");
  const [bulkConfirmOpen, setBulkConfirmOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [clusterSort, setClusterSort] = useState<"recent" | "reports_desc" | "oldest">("recent");
  const isIncidentView =
    mode === "queue" &&
    (groupingFilter === "CONFIRMED_GROUPS" || groupingFilter === "POSSIBLE_MATCHES");

  useEffect(() => {
    if (initialWorkspaceOpen && selectedId) {
      setWorkspaceOpen(true);
    }
  }, [initialWorkspaceOpen, selectedId]);

  useEffect(() => {
    if (!workspaceOpen || loadingDetail || !detail?.grievance?.grievance_id) return;
    if (pendingMobileScrollIdRef.current !== detail.grievance.grievance_id) return;
    pendingMobileScrollIdRef.current = null;

    if (typeof window === "undefined") return;
    // Scroll only on stacked layouts (< xl / 1280px) where details render below the queue
    if (!window.matchMedia("(max-width: 1279px)").matches) return;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    requestAnimationFrame(() => {
      const headerEl = detailHeaderRef.current ?? detailHeadingRef.current;
      if (!headerEl) return;
      headerEl.scrollIntoView({
        behavior: reducedMotion ? "auto" : "smooth",
        block: "start",
      });
      detailHeadingRef.current?.focus({ preventScroll: true });
    });
  }, [workspaceOpen, loadingDetail, detail?.grievance?.grievance_id]);

  useEffect(() => {
    if (!drawerOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [drawerOpen]);

  const sortedClusters = useMemo(() => {
    const list = [...(clusterData?.clusters ?? [])];
    if (clusterSort === "reports_desc") {
      list.sort((a, b) => b.reportCount - a.reportCount);
    } else if (clusterSort === "oldest") {
      list.sort((a, b) => a.minDate.localeCompare(b.minDate));
    } else {
      list.sort((a, b) => b.maxDate.localeCompare(a.maxDate));
    }
    return list;
  }, [clusterData?.clusters, clusterSort]);
  const [confirmDialog, setConfirmDialog] = useState<{
    grievanceId: string;
    action: string;
    payload?: Record<string, unknown>;
    clearDraftKey?: string;
    title: string;
    description: string;
    confirmLabel: string;
    tone: "danger" | "warning" | "primary";
  } | null>(null);

  const getDraft = (gid: string, key: string) => (gid ? draftNotes[`${gid}:${key}`] ?? "" : "");
  const setDraft = (gid: string, key: string, value: string) => {
    if (!gid) return;
    setDraftNotes((prev) => ({ ...prev, [`${gid}:${key}`]: value }));
  };
  const clearDraft = (gid: string, key: string) => {
    if (!gid) return;
    setDraftNotes((prev) => {
      const next = { ...prev };
      delete next[`${gid}:${key}`];
      return next;
    });
  };

  async function runComplaintAction(
    gid: string,
    action: string,
    extra?: Record<string, unknown>,
    clearDraftKey?: string
  ): Promise<boolean> {
    setLastFailedAction(null);
    const ok = await onRunAction(action, extra);
    if (ok) {
      if (clearDraftKey) clearDraft(gid, clearDraftKey);
      setLastFailedAction(null);
    } else {
      setLastFailedAction({ grievanceId: gid, action, extra, draftKey: clearDraftKey });
    }
    return ok;
  }

  const hasActiveFilters =
    Boolean(searchQuery.trim()) ||
    statusFilter !== "ALL" ||
    priorityFilter !== "ALL" ||
    slaRiskFilter !== "ALL" ||
    (session.role !== "DEPT_OFFICER" && deptFilter !== "ALL") ||
    catFilter !== "ALL" ||
    talukaFilter !== "ALL" ||
    languageFilter !== "ALL" ||
    groupingFilter !== "ALL" ||
  

    overdueOnly ||
    sortBy !== "priority_desc";

  return (
    <div className="space-y-4">
      <ConfirmDialog
        open={Boolean(confirmDialog)}
        title={confirmDialog?.title ?? ""}
        description={confirmDialog?.description ?? ""}
        confirmLabel={confirmDialog?.confirmLabel ?? "Confirm"}
        tone={confirmDialog?.tone ?? "primary"}
        busy={busyAction}
        onCancel={() => setConfirmDialog(null)}
        onConfirm={async () => {
          if (!confirmDialog) return;
          const { grievanceId, action, payload, clearDraftKey } = confirmDialog;
          setConfirmDialog(null);
          await runComplaintAction(grievanceId, action, payload, clearDraftKey);
        }}
      />

      {/* 5 Compact Complaint Overview KPI Cards */}
      <ConfirmDialog
        open={bulkConfirmOpen}
        title="Confirm Bulk Action"
        description={`Apply ${bulkActionType.replace(/_/g, " ")}${bulkActionType === "SET_STATUS" ? ` (${bulkStatusVal})` : ""} to ${selectedIds.length} selected complaint(s)?`}
        confirmLabel={`Update ${selectedIds.length} Complaint(s)`}
        tone={bulkActionType === "QUARANTINE_SPAM" ? "warning" : "primary"}
        busy={busyAction}
        onCancel={() => setBulkConfirmOpen(false)}
        onConfirm={async () => {
          if (!onBulkAction || selectedIds.length === 0) return;
          const reason = bulkReason.trim() || "Updated together from Complaint Queue";
          setBulkConfirmOpen(false);
          await onBulkAction(selectedIds, bulkActionType, reason, {
            departmentId: bulkActionType === "ASSIGN_DEPARTMENT" ? bulkDeptId : undefined,
            priority: bulkActionType === "SET_PRIORITY" ? bulkPriority : undefined,
            newStatus: bulkActionType === "SET_STATUS" ? bulkStatusVal : undefined,
          });
          setSelectedIds([]);
          setBulkReason("");
        }}
      />
      {mode === "queue" && queueData?.kpi && (

          <div className={`grid gap-2.5 ${isIncidentView ? "grid-cols-2 sm:grid-cols-3 lg:grid-cols-5" : "grid-cols-2 sm:grid-cols-4 xl:grid-cols-8"}`} aria-label="Complaint overview statistics">
            <button
              type="button"
              onClick={() => onChangeFilters({ statusFilter: "ALL", priorityFilter: "ALL", slaRiskFilter: "ALL", overdueOnly: false, page: 1 })}
              className="h-full text-left bg-white rounded-lg border border-[#E2E8F0] px-3 py-2.5 hover:border-[#142B49]/40 transition flex flex-col justify-between"
            >
              <div className="flex items-center justify-between gap-1 text-[10px] font-semibold uppercase tracking-wide text-[#64748B]">
                <span>Total</span>
                <ClipboardList className="w-3.5 h-3.5 text-[#142B49]" />
              </div>
              <div className="mt-1 text-xl font-bold text-[#172B4D] tabular-nums">
                <AnimatedNumber value={queueData.kpi.total} />
              </div>
            </button>

            <button
              type="button"
              onClick={() => onChangeFilters({ statusFilter: "ALL", slaRiskFilter: "ALL", overdueOnly: false, page: 1 })}
              className="h-full text-left bg-white rounded-lg border border-[#E2E8F0] px-3 py-2.5 hover:border-[#142B49]/40 transition flex flex-col justify-between"
            >
              <div className="flex items-center justify-between gap-1 text-[10px] font-semibold uppercase tracking-wide text-sky-800">
                <span>Pending / Open</span>
                <Clock className="w-3.5 h-3.5 text-sky-700" />
              </div>
              <div className="mt-1 text-xl font-bold text-[#172B4D] tabular-nums">
                <AnimatedNumber value={queueData.kpi.open} />
              </div>
            </button>

            {!isIncidentView && (
          <button
            type="button"
            onClick={() =>
              onChangeFilters({
                statusFilter: statusFilter === "In Progress" ? "ALL" : "In Progress",
                  overdueOnly: false,
                  page: 1,
                })
              }
              className={`h-full text-left rounded-lg border px-3 py-2.5 transition flex flex-col justify-between ${statusFilter === "In Progress"
                  ? "bg-teal-50 border-teal-300"
                  : "bg-white border-[#E2E8F0] hover:border-teal-300"
                }`}
            >
              <div className="flex items-center justify-between gap-1 text-[10px] font-semibold uppercase tracking-wide text-teal-800">
                <span>In Progress</span>
                <Sparkles className="w-3.5 h-3.5 text-teal-700" />
              </div>
              <div className="mt-1 text-xl font-bold text-teal-950 tabular-nums">
                <AnimatedNumber value={queueData.kpi.inProgress ?? 0} />
              </div>
          </button>
          )}

            <button
              type="button"
              onClick={() =>
                onChangeFilters({
                  priorityFilter: priorityFilter === "CRITICAL" ? "ALL" : "CRITICAL",
                  page: 1,
                })
              }
              className={`h-full text-left rounded-lg border px-3 py-2.5 transition flex flex-col justify-between ${priorityFilter === "CRITICAL"
                  ? "bg-rose-50 border-rose-300"
                  : "bg-white border-[#E2E8F0] hover:border-rose-300"
                }`}
            >
              <div className="flex items-center justify-between gap-1 text-[10px] font-semibold uppercase tracking-wide text-rose-800">
                <span>Critical</span>
                <AlertTriangle className="w-3.5 h-3.5 text-rose-700" />
              </div>
              <div className="mt-1 text-xl font-bold text-rose-900 tabular-nums">
                <AnimatedNumber value={queueData.kpi.criticalSensitive} />
              </div>
            </button>

            <button
              type="button"
              onClick={() =>
                onChangeFilters({
                  slaRiskFilter: slaRiskFilter === "HIGH" ? "ALL" : "HIGH",
                  page: 1,
                })
              }
              className={`h-full text-left rounded-lg border px-3 py-2.5 transition flex flex-col justify-between ${slaRiskFilter === "HIGH"
                  ? "bg-amber-50 border-amber-300"
                  : "bg-white border-[#E2E8F0] hover:border-amber-300"
                }`}
            >
              <div className="flex items-center justify-between gap-1 text-[10px] font-semibold uppercase tracking-wide text-amber-800">
                <span>High SLA Risk</span>
                <ShieldAlert className="w-3.5 h-3.5 text-amber-700" />
              </div>
              <div className="mt-1 text-xl font-bold text-amber-900 tabular-nums">
                <AnimatedNumber value={queueData.kpi.urgentSla} />
              </div>
            </button>

          {!isIncidentView && (
          <>
            <button
              type='button'
              onClick={() =>
                onChangeFilters({
                  overdueOnly: !overdueOnly,
                  page: 1,
                })
              }
              className={`h-full text-left rounded-lg border px-3 py-2.5 transition flex flex-col justify-between ${overdueOnly
                  ? "bg-orange-50 border-orange-300"
                  : "bg-white border-[#E2E8F0] hover:border-orange-300"
                }`}
            >
              <div className="flex items-center justify-between gap-1 text-[10px] font-semibold uppercase tracking-wide text-orange-800">
                <span>Overdue</span>
                <Clock className="w-3.5 h-3.5 text-orange-700" />
              </div>
              <div className="mt-1 text-xl font-bold text-orange-950 tabular-nums">
                <AnimatedNumber value={queueData.kpi.overdue ?? 0} />
              </div>
            </button>

            <button
              type="button"
              onClick={() =>
                onChangeFilters({
                  statusFilter: statusFilter === "Disputed" ? "ALL" : "Disputed",
                  overdueOnly: false,
                  page: 1,
                })
              }
              className={`h-full text-left rounded-lg border px-3 py-2.5 transition flex flex-col justify-between ${statusFilter === "Disputed"
                  ? "bg-purple-50 border-purple-300"
                  : "bg-white border-[#E2E8F0] hover:border-purple-300"
                }`}
            >
              <div className="flex items-center justify-between gap-1 text-[10px] font-semibold uppercase tracking-wide text-purple-800">
                <span>Disputed</span>
                <History className="w-3.5 h-3.5 text-purple-700" />
              </div>
              <div className="mt-1 text-xl font-bold text-purple-950 tabular-nums">
                <AnimatedNumber value={queueData.kpi.disputed ?? 0} />
              </div>
          </button>
          </>
          )}

            <button
              type='button'
              onClick={() =>
                onChangeFilters({
                  statusFilter: statusFilter === 'Resolved' ? "ALL" : "Resolved",
                  page: 1,
                })
              }
              className={`h-full text-left rounded-lg border px-3 py-2.5 transition flex flex-col justify-between ${statusFilter === "Resolved"
                  ? "bg-emerald-50 border-emerald-300"
                  : "bg-white border-[#E2E8F0] hover:border-emerald-300"
                }`}
            >
              <div className="flex items-center justify-between gap-1 text-[10px] font-semibold uppercase tracking-wide text-emerald-800">
                <span>Resolved</span>
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
              </div>
              <div className="mt-1 text-xl font-bold text-emerald-900 tabular-nums">
                <AnimatedNumber value={queueData.kpi.resolved} />
              </div>
            </button>
          </div>
      )}

          {/* Compact Filter Bar + More Filters Disclosure */}
          <div className="bg-white rounded-xl border border-[#E2E8F0] p-4 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#142B49] mr-1">
                <Filter className="w-4 h-4" />
                <span>Filters</span>
              </div>
              <input
                type="text"
                aria-label="Search complaints"
                value={searchQuery}
                onChange={(e) => onChangeFilters({ searchQuery: e.target.value, page: 1 })}
                placeholder="Search ID, text, locality..."
                className="h-9 w-full sm:w-auto sm:flex-1 sm:min-w-[200px] rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] px-3 text-[13px] text-[#172B4D] placeholder:text-[#64748B]"
              />
              <select
                aria-label="Filter by status"
                value={statusFilter}
                onChange={(e) => onChangeFilters({ statusFilter: e.target.value, page: 1 })}
                className="h-9 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 text-[13px] text-[#172B4D]"
              >
                <option value="ALL">All Statuses</option>
                <option value="Submitted">Submitted</option>
                <option value="Under Operator Review">Under Operator Review</option>
                <option value="Forwarded to Officer">Forwarded to Officer</option>
                <option value="In Progress">In Progress</option>
                <option value="Grievance Officer Review">Grievance Officer Review</option>
                <option value="Needs Info">Needs Info</option>
                <option value="Disputed">Disputed</option>
                <option value="Reopened">Reopened</option>
                <option value="Resolved">Resolved</option>
                <option value="Closed">Closed</option>
              </select>
              <select
                aria-label="Filter by priority"
                value={priorityFilter}
                onChange={(e) => onChangeFilters({ priorityFilter: e.target.value, page: 1 })}
                className="h-9 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 text-[13px] text-[#172B4D]"
              >
                <option value="ALL">All Priorities</option>
                <option value="CRITICAL">CRITICAL</option>
                <option value="HIGH">HIGH</option>
                <option value="MEDIUM">MEDIUM</option>
                <option value="LOW">LOW</option>
              </select>
              <select
                aria-label="Filter by SLA risk"
                value={slaRiskFilter}
                onChange={(e) => onChangeFilters({ slaRiskFilter: e.target.value, page: 1 })}
                className="h-9 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 text-[13px] text-[#172B4D]"
              >
                <option value="ALL">All SLA Risks</option>
                <option value="HIGH">HIGH SLA Risk</option>
                <option value="MEDIUM">MEDIUM SLA Risk</option>
                <option value="LOW">LOW SLA Risk</option>
              </select>
              <select
                aria-label="Filter by grouping view"
                value={groupingFilter}
                onChange={(e) =>
                  onChangeFilters({
                    groupingFilter: e.target.value as
                      | "ALL"
                      | "INDIVIDUAL"
                      | "CONFIRMED_GROUPS"
                      | "POSSIBLE_MATCHES",
                    page: 1,
                  })
                }
                className="h-9 rounded-[10px] border border-[#E2E8F0] bg-[#F1F5F9] px-2.5 text-[13px] font-semibold text-[#142B49]"
              >
                <option value="ALL">All Complaints</option>
                <option value="INDIVIDUAL">Individual Complaints</option>
                <option value="CONFIRMED_GROUPS">Confirmed Incident Groups</option>
                <option value="POSSIBLE_MATCHES">Possible Matches (Review)</option>
              </select>
              <select
                aria-label="Page size"
                value={pageSize}
                onChange={(e) => onChangeFilters({ pageSize: Number(e.target.value), page: 1 })}
                className="h-9 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 text-[13px] text-[#172B4D]"
              >
                <option value={15}>15 / page</option>
                <option value={25}>25 / page</option>
                <option value={50}>50 / page</option>
              </select>
              <select
                aria-label="Filter by date range preset"
                value={
                  !dateFrom && !dateTo
                    ? "ALL"
                    : dateFrom === new Date().toISOString().slice(0, 10)
                      ? "TODAY"
                      : dateFrom === new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10)
                        ? "7D"
                        : dateFrom === new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10)
                          ? "30D"
                          : "CUSTOM"
                }
                onChange={(e) => {
                  const v = e.target.value;
                  const today = new Date().toISOString().slice(0, 10);
                  if (v === "ALL") {
                    onChangeFilters({ dateFrom: "", dateTo: "", page: 1 });
                  } else if (v === "TODAY") {
                    onChangeFilters({ dateFrom: today, dateTo: today, page: 1 });
                  } else if (v === "7D") {
                    onChangeFilters({
                      dateFrom: new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10),
                      dateTo: today,
                      page: 1,
                    });
                  } else if (v === "30D") {
                    onChangeFilters({
                      dateFrom: new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10),
                      dateTo: today,
                      page: 1,
                    });
                  }
                }}
                className="h-9 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 text-[13px] text-[#172B4D]"
              >
                <option value="ALL">All Dates</option>
                <option value="TODAY">Today</option>
                <option value="7D">Last 7 Days</option>
                <option value="30D">Last 30 Days</option>
                {dateFrom || dateTo ? <option value="CUSTOM">Custom Range</option> : null}
              </select>
              <select
                aria-label="Sort complaints"
                value={sortBy}
                onChange={(e) =>
                  onChangeFilters({
                    sortBy: e.target.value as
                      | "priority_desc"
                      | "newest"
                      | "oldest"
                      | "longest_pending"
                      | "overdue_first",
                    page: 1,
                  })
                }
                className="h-9 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 text-[13px] text-[#172B4D]"
              >
                <option value="priority_desc">Sort: Priority</option>
                <option value="newest">Sort: Newest First</option>
                <option value="oldest">Sort: Oldest First</option>
                <option value="longest_pending">Sort: Longest Pending</option>
                <option value="overdue_first">Sort: Closest SLA / Overdue</option>
              </select>
              <button
                type="button"
                onClick={() => onChangeFilters({ overdueOnly: !overdueOnly, page: 1 })}
                className={`h-9 inline-flex items-center gap-1.5 px-3 rounded-[10px] border text-xs font-semibold transition ${overdueOnly
                    ? "bg-orange-50 border-orange-300 text-orange-900"
                    : "bg-[#F8FAFC] border-[#E2E8F0] text-[#142B49] hover:bg-[#F1F5F9]"
                  }`}
              >
                Overdue Only
              </button>
              <div className="inline-flex rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] p-0.5" role="group" aria-label="Queue view mode">
                <button
                  type="button"
                  onClick={() => setViewMode("card")}
                  aria-label="Card view"
                  className={`h-8 px-2.5 rounded-lg inline-flex items-center gap-1 text-xs font-semibold transition ${viewMode === "card" ? "bg-[#142B49] text-white" : "text-[#64748B] hover:text-[#172B4D]"
                    }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  Card
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("list")}
                  aria-label="List view"
                  className={`h-8 px-2.5 rounded-lg inline-flex items-center gap-1 text-xs font-semibold transition ${viewMode === "list" ? "bg-[#142B49] text-white" : "text-[#64748B] hover:text-[#172B4D]"
                    }`}
                >
                  <List className="w-3.5 h-3.5" />
                  List
                </button>
              </div>
              <button
                type="button"
                onClick={() => setShowMoreFilters((v) => !v)}
                className="h-9 inline-flex items-center gap-1.5 px-3 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] text-xs font-semibold text-[#142B49] hover:bg-[#F1F5F9] transition"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                More
                {showMoreFilters ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={() =>
                    onChangeFilters({
                      searchQuery: "",
                      statusFilter: "ALL",
                      priorityFilter: "ALL",
                      slaRiskFilter: "ALL",
                      deptFilter:
                        session.role === "DEPT_OFFICER"
                          ? (session.departmentIds?.[0] ?? "ALL")
                          : "ALL",
                      catFilter: "ALL",
                      talukaFilter: "ALL",
                      languageFilter: "ALL",
                      groupingFilter: "ALL",
                      overdueOnly: false,
                      sortBy: "priority_desc",
                      page: 1,
                    })
                  }
                  className="h-9 px-3 rounded-[10px] text-xs font-semibold text-[#64748B] hover:text-[#172B4D] hover:bg-[#F8FAFC] transition"
                >
                  Reset
                </button>
              )}
            </div>

            {showMoreFilters && (
              <div className="pt-3 border-t border-[#F1F5F9] flex flex-wrap items-center gap-2">
                {session.role === "DEPT_OFFICER" ? (
                  <span className="h-9 inline-flex items-center px-3 rounded-[10px] border border-[#E2E8F0] bg-[#F1F5F9] text-xs font-semibold text-[#142B49]">
                    {departments[0]
                      ? `${departments[0].department_id}: ${departments[0].department_name}`
                      : `Dept: ${session.departmentIds?.join(", ") || deptFilter}`}
                  </span>
                ) : (
                  <select
                    aria-label="Filter by department"
                    value={deptFilter}
                    onChange={(e) => onChangeFilters({ deptFilter: e.target.value, page: 1 })}
                    className="h-9 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 text-[13px] text-[#172B4D] max-w-[210px]"
                  >
                    <option value="ALL">All Departments</option>
                    {departments.map((d) => (
                      <option key={d.department_id} value={d.department_id}>
                        {d.department_id}: {d.department_name}
                      </option>
                    ))}
                  </select>
                )}
                <select
                  aria-label="Filter by category"
                  value={catFilter}
                  onChange={(e) => onChangeFilters({ catFilter: e.target.value, page: 1 })}
                  className="h-9 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 text-[13px] text-[#172B4D] max-w-[210px]"
                >
                  <option value="ALL">All Categories</option>
                  {categories.map((c) => (
                    <option key={c.category_id} value={c.category_id}>
                      {c.category_id}: {c.subcategory}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Filter by taluka"
                  value={talukaFilter}
                  onChange={(e) => onChangeFilters({ talukaFilter: e.target.value, page: 1 })}
                  className="h-9 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 text-[13px] text-[#172B4D]"
                >
                  <option value="ALL">All Talukas</option>
                  {talukas.map((tk) => (
                    <option key={tk} value={tk}>
                      {tk}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Filter by language"
                  value={languageFilter}
                  onChange={(e) => onChangeFilters({ languageFilter: e.target.value, page: 1 })}
                  className="h-9 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 text-[13px] text-[#172B4D]"
                >
                  <option value="ALL">All Languages</option>
                  <option value="en">English (en)</option>
                  <option value="hi">हिन्दी / Hindi (hi)</option>
                  <option value="mr">मराठी / Marathi (mr)</option>
                </select>
              </div>
            )}
          </div>

          {mode === "queue" && (groupingFilter === "CONFIRMED_GROUPS" || groupingFilter === "POSSIBLE_MATCHES") ? (
            <div className="space-y-4">
              <div className="bg-[#F1F5F9] rounded-2xl border border-[#E2E8F0] px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="text-[#142B49]">
                  <strong>
                    {groupingFilter === "POSSIBLE_MATCHES"
                      ? "Possible Matches Awaiting Human Review"
                      : "Confirmed Incident Groups"}
                  </strong>{" "}
                  — Incidents link related citizen reports without merging records. Each citizen keeps a separate Grievance ID and status.
                </div>
                <button
                  type="button"
                  onClick={() => onChangeFilters({ groupingFilter: "INDIVIDUAL", page: 1 })}
                  className="px-3 py-1.5 rounded-xl bg-white border border-[#E2E8F0] text-[#142B49] font-semibold hover:bg-[#F8FAFC]"
                >
                  Switch to Individual Complaints
                </button>
              </div>

              <div className="flex flex-col lg:flex-row gap-5 items-start">
                {/* Left Panel: Incident Cluster List (350-370px) */}
                <aside className="w-full lg:w-[350px] xl:w-[370px] shrink-0 bg-white rounded-xl border border-[#E2E8F0] overflow-hidden lg:sticky lg:top-4">
                  <div className="px-4 py-3 bg-[#F8FAFC] border-b border-[#E2E8F0] space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#142B49] flex items-center gap-1.5">
                        <Layers className="w-4 h-4" />
                        Incident Groups
                        <span className="px-2 py-0.5 rounded-full bg-[#F1F5F9] text-[#142B49] border border-[#E2E8F0] text-[11px] font-semibold tabular-nums">
                          {clusterData?.total ?? 0}
                        </span>
                      </span>
                      {loadingQueue && <span className="text-[11px] text-[#64748B]">Loading...</span>}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onChangeFilters({ groupingFilter: "CONFIRMED_GROUPS", page: 1 })}
                        className={`flex-1 h-7 rounded-lg text-[11px] font-semibold transition border ${
                          groupingFilter === "CONFIRMED_GROUPS"
                            ? "bg-[#142B49] text-white border-[#142B49]"
                            : "bg-white text-[#142B49] border-[#E2E8F0] hover:bg-[#F1F5F9]"
                        }`}
                      >
                        Confirmed
                      </button>
                      <button
                        type="button"
                        onClick={() => onChangeFilters({ groupingFilter: "POSSIBLE_MATCHES", page: 1 })}
                        className={`flex-1 h-7 rounded-lg text-[11px] font-semibold transition border ${
                          groupingFilter === "POSSIBLE_MATCHES"
                            ? "bg-amber-700 text-white border-amber-700"
                            : "bg-white text-[#142B49] border-[#E2E8F0] hover:bg-[#F1F5F9]"
                        }`}
                      >
                        Candidates
                      </button>
                      <select
                        aria-label="Sort incident clusters"
                        value={clusterSort}
                        onChange={(e) => setClusterSort(e.target.value as "recent" | "reports_desc" | "oldest")}
                        className="h-7 rounded-lg border border-[#E2E8F0] bg-white px-2 text-[11px] text-[#172B4D]"
                      >
                        <option value="recent">Recent</option>
                        <option value="reports_desc">Most Reports</option>
                        <option value="oldest">Oldest</option>
                      </select>
                    </div>
                  </div>

                  <div className="divide-y divide-[#F1F5F9] max-h-[calc(100vh-19rem)] overflow-y-auto">
                    {sortedClusters.map((cl) => {
                      const active =
                        cl.clusterKey === (selectedClusterKey ?? sortedClusters[0]?.clusterKey);
                      const isPossible = cl.groupingState === "POSSIBLE_MATCH";
                      const primaryCat = cl.members[0]?.subcategory ?? cl.members[0]?.category ?? "General";
                      const topPriority =
                        cl.members.find((m) => m.priority === "CRITICAL")?.priority ??
                        cl.members.find((m) => m.priority === "HIGH")?.priority ??
                        cl.members[0]?.priority ??
                        "MEDIUM";
                      return (
                        <button
                          key={cl.clusterKey}
                          type="button"
                          onClick={() => onSelectClusterKey?.(cl.clusterKey)}
                          className={`w-full text-left p-3.5 transition hover:bg-[#F8FAFC] ${
                            active
                              ? "bg-[#F1F5F9]/80 border-l-4 border-l-[#142B49]"
                              : "border-l-4 border-l-transparent"
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <span className="text-xs font-bold text-[#142B49] tabular-nums">
                              {cl.incidentId ?? "Possible Match"}
                            </span>
                            <div className="flex items-center gap-1">
                              <PriorityBadge priority={topPriority} />
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                                  isPossible
                                    ? "bg-amber-100 text-amber-900 border-amber-300"
                                    : "bg-emerald-100 text-emerald-900 border-emerald-300"
                                }`}
                              >
                                {isPossible ? "Review" : "Confirmed"}
                              </span>
                            </div>
                          </div>
                          <div className="text-xs font-semibold text-[#172B4D] mt-1.5 line-clamp-2">
                            {cl.title}
                          </div>
                          <div className="text-[11px] text-[#64748B] mt-1 truncate">
                            {primaryCat} • {cl.locality}, {cl.taluka}
                          </div>
                          <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-[#64748B]">
                            <span className="font-semibold text-[#142B49] tabular-nums">
                              {cl.reportCount} linked reports
                            </span>
                            <span className="tabular-nums truncate">
                              {cl.minDate} → {cl.maxDate}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                    {clusterData && sortedClusters.length === 0 && (
                      <div className="p-8 text-center text-xs text-[#64748B]">
                        No incident clusters match your current role scope and filters.
                      </div>
                    )}
                  </div>

                  {clusterData && clusterData.total > clusterData.pageSize && (
                    <div className="px-4 py-2.5 bg-[#F8FAFC] border-t border-[#E2E8F0] flex items-center justify-between text-xs">
                      <span className="text-[#64748B] tabular-nums">
                        Page {clusterData.page} of {Math.ceil(clusterData.total / clusterData.pageSize)}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          aria-label="Previous cluster page"
                          disabled={page <= 1}
                          onClick={() => onChangeFilters({ page: Math.max(1, page - 1) })}
                          className="p-1.5 rounded border border-[#E2E8F0] bg-white disabled:opacity-40"
                        >
                          <ChevronLeft className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          aria-label="Next cluster page"
                          disabled={page >= Math.ceil(clusterData.total / clusterData.pageSize)}
                          onClick={() => onChangeFilters({ page: page + 1 })}
                          className="p-1.5 rounded border border-[#E2E8F0] bg-white disabled:opacity-40"
                        >
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  )}
                </aside>

                {/* Right Panel: Selected Incident Details */}
                <div className="flex-1 min-w-0 w-full">
                  {(() => {
                    const activeCluster =
                      sortedClusters.find((c) => c.clusterKey === selectedClusterKey) ??
                      sortedClusters[0] ??
                      null;
                    if (!activeCluster) {
                      return (
                        <div className="bg-white rounded-xl border border-[#E2E8F0] p-10 text-center text-sm text-[#64748B]">
                          Select an incident cluster from the left panel to inspect its summary, matched reports, and linked citizen complaints.
                        </div>
                      );
                    }
                    return (
                      <IncidentClusterPanel
                        cluster={activeCluster}
                        busy={busyAction}
                        onReviewPossibleMatch={onReviewPossibleMatch}
                        onInspectMember={(gid) => {
                          onSelectId(gid);
                          setDrawerOpen(true);
                        }}
                        onOpenMember={(gid) => {
                          onSelectId(gid);
                          onChangeFilters({ groupingFilter: "ALL", page: 1 });
                        }}
                      />
                    );
                  })()}
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Compact Critical Attention Panel */}
              {mode === "queue" && (queueData?.criticalItems?.length ?? 0) > 0 && (
                <div className="bg-white rounded-xl border border-rose-200 shadow-2xs overflow-hidden">
                  <div className="px-4 py-2.5 bg-rose-50/70 border-b border-rose-200 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0" />
                      <span className="text-xs sm:text-sm font-bold text-rose-950">Critical Complaints</span>
                      <span className="px-2 py-0.5 rounded-full bg-rose-700 text-white text-[11px] font-bold tabular-nums">
                        {queueData?.criticalItems?.length ?? 0}
                      </span>
                      <span className="text-[11px] text-rose-800 hidden md:inline">
                        Urgent priority, sensitive, disputed, or high-SLA attention
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(["ALL", "CRITICAL", "HIGH", "MEDIUM", "LOW"] as const).map((p) => (
                        <button
                          key={p}
                          type="button"
                          onClick={() => onChangeFilters({ priorityFilter: p, page: 1 })}
                          className={`px-2 py-0.5 rounded-md text-[11px] font-semibold transition ${
                            priorityFilter === p
                              ? "bg-rose-700 text-white"
                              : "bg-white text-rose-900 border border-rose-200 hover:bg-rose-100"
                          }`}
                        >
                          {p === "ALL" ? "All" : p}
                        </button>
                      ))}
                      {(queueData?.criticalItems?.length ?? 0) > 4 && (
                        <button
                          type="button"
                          onClick={() => {
                            setCriticalCollapsed(false);
                            setCriticalExpanded((v) => !v);
                          }}
                          className="px-2.5 py-0.5 rounded-md bg-white border border-rose-300 text-[11px] font-semibold text-rose-900 hover:bg-rose-100"
                        >
                          {criticalExpanded ? "Show Top 4" : `View All (${queueData?.criticalItems?.length ?? 0})`}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setCriticalCollapsed((v) => !v)}
                        className="px-2 py-0.5 rounded-md text-[11px] font-semibold text-rose-800 hover:bg-rose-100"
                      >
                        {criticalCollapsed ? "Expand" : "Minimize"}
                      </button>
                    </div>
                  </div>
                  {!criticalCollapsed && (
                    <div className="divide-y divide-rose-100">
                      {(criticalExpanded
                        ? queueData?.criticalItems ?? []
                        : (queueData?.criticalItems ?? []).slice(0, 4)
                      ).map((c) => {
                        const active = workspaceOpen && c.grievance_id === selectedId;
                        const isOverdue =
                          c.sla_due_date && c.sla_due_date < new Date().toISOString().slice(0, 10);
                        return (
                          <button
                            key={c.grievance_id}
                            type="button"
                            onClick={() => openComplaintWorkspace(c.grievance_id, "overview")}
                            className={`w-full text-left px-4 py-2 flex flex-wrap items-center justify-between gap-2 hover:bg-rose-50/50 transition ${
                              active ? "bg-rose-50 border-l-4 border-l-rose-700" : ""
                            }`}
                          >
                            <div className="min-w-0 flex-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs">
                              <span className="font-bold text-rose-800 tabular-nums shrink-0">
                                {c.grievance_id}
                              </span>
                              <span className="font-semibold text-[#172B4D] truncate max-w-[260px]">
                                {c.subcategory}
                              </span>
                              <span className="text-[11px] text-[#64748B] truncate">
                                {c.broad_location_locality}, {c.broad_location_taluka}
                              </span>
                              <span
                                className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                                  isOverdue
                                    ? "bg-orange-100 text-orange-900"
                                    : c.sla_risk_level === "HIGH"
                                      ? "bg-amber-100 text-amber-900"
                                      : "bg-slate-100 text-slate-700"
                                }`}
                              >
                                {isOverdue ? "Overdue" : `SLA ${c.sla_risk_level}`} ({c.sla_days}d)
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <PriorityBadge priority={c.priority} />
                              <StatusBadge status={c.status} />
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* Main Complaint Queue Table + Optional Selected Complaint Workspace */}
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
              <div
                className={`${
                  workspaceOpen ? "xl:col-span-5 xl:sticky xl:top-20 xl:h-[calc(100vh-6rem)]" : "xl:col-span-12"
                } min-w-0 bg-white rounded-xl border border-[#E2E8F0] overflow-hidden flex flex-col`}
              >
                <div className="px-3 sm:px-4 py-3 bg-[#F8FAFC] border-b border-[#E2E8F0] space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-[#172B4D] flex items-center gap-2">
                      <ClipboardList className="w-4 h-4 text-[#142B49]" />
                      {mode === "quarantine" ? "Quarantined Queue" : "Complaint Queue"}
                      <span className="px-2 py-0.5 rounded-full bg-[#F1F5F9] text-[#142B49] text-xs font-semibold tabular-nums">
                        {queueData?.total ?? 0}
                      </span>
                    </span>
                    <div className="flex items-center gap-2 text-[11px] text-[#64748B]">
                      <span className="px-2 py-0.5 rounded bg-white border border-[#E2E8F0] font-medium">
                        {session.role === "ADMIN" ? "Admin Live DB" : "Role-Scoped Live DB"}
                      </span>
                      {loadingQueue && <span>Loading...</span>}
                    </div>
                  </div>

                  {mode === "queue" && (
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 md:flex-wrap md:overflow-visible md:pb-0">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-[#64748B] shrink-0 mr-1">
                          Saved Views:
                        </span>
                        {(
                          [
                            {
                              id: "overdue",
                              label: "My Overdue Cases",
                              active: Boolean(overdueOnly),
                              apply: {
                                overdueOnly: true,
                                statusFilter: "ALL",
                                priorityFilter: "ALL",
                                wrongRoutedOnly: false,
                                sortBy: "overdue_first" as const,
                              },
                            },
                            {
                              id: "critical",
                              label: "Critical Today",
                              active: priorityFilter === "CRITICAL" && !overdueOnly,
                              apply: {
                                priorityFilter: "CRITICAL",
                                statusFilter: "ALL",
                                overdueOnly: false,
                                wrongRoutedOnly: false,
                                sortBy: "newest" as const,
                              },
                            },
                            {
                              id: "pending_citizen",
                              label: "Pending Citizen Response",
                              active: statusFilter === "Additional Information Required",
                              apply: {
                                statusFilter: "Additional Information Required",
                                priorityFilter: "ALL",
                                overdueOnly: false,
                                wrongRoutedOnly: false,
                              },
                            },
                            {
                              id: "newly_assigned",
                              label: "Newly Assigned",
                              active: statusFilter === "Submitted" && !overdueOnly,
                              apply: {
                                statusFilter: "Submitted",
                                priorityFilter: "ALL",
                                overdueOnly: false,
                                wrongRoutedOnly: false,
                                sortBy: "newest" as const,
                              },
                            },
                            {
                              id: "in_progress",
                              label: "In Progress",
                              active: statusFilter === "In Progress" && !overdueOnly,
                              apply: {
                                statusFilter: "In Progress",
                                priorityFilter: "ALL",
                                overdueOnly: false,
                                wrongRoutedOnly: false,
                              },
                            },
                            {
                              id: "awaiting_verification",
                              label: "Awaiting Verification",
                              active: statusFilter === "Under Operator Review",
                              apply: {
                                statusFilter: "Under Operator Review",
                                priorityFilter: "ALL",
                                overdueOnly: false,
                                wrongRoutedOnly: false,
                              },
                            },
                            {
                              id: "recent",
                              label: "Recently Updated",
                              active:
                                !wrongRoutedOnly &&
                                !overdueOnly &&
                                priorityFilter === "ALL" &&
                                statusFilter === "ALL" &&
                                sortBy === "newest",
                              apply: {
                                statusFilter: "ALL",
                                priorityFilter: "ALL",
                                overdueOnly: false,
                                wrongRoutedOnly: false,
                                sortBy: "newest" as const,
                              },
                            },
                          ]
                        ).map((preset) => (
                          <button
                            key={preset.id}
                            type="button"
                            aria-pressed={preset.active}
                            onClick={() => onChangeFilters({ ...preset.apply, page: 1 })}
                            className={`px-2.5 py-1 rounded-md text-[11px] font-semibold whitespace-nowrap shrink-0 transition ${
                              preset.active
                                ? "bg-[#142B4A] text-white"
                                : "bg-white border border-[#E2E8F0] text-[#475569] hover:bg-[#F1F5F9]"
                            }`}
                          >
                            {preset.label}
                          </button>
                        ))}
                        <button
                          type="button"
                          aria-pressed={Boolean(wrongRoutedOnly)}
                          onClick={() =>
                            onChangeFilters({
                              wrongRoutedOnly: !wrongRoutedOnly,
                              statusFilter: "ALL",
                              overdueOnly: false,
                              page: 1,
                            })
                          }
                          className={`px-2.5 py-1 rounded-md text-[11px] font-semibold whitespace-nowrap shrink-0 transition inline-flex items-center gap-1 ${
                            wrongRoutedOnly
                              ? "bg-[#C24A18] text-white"
                              : "bg-amber-50 border border-amber-200 text-amber-900 hover:bg-amber-100"
                          }`}
                        >
                          <AlertTriangle className="w-3 h-3" aria-hidden="true" />
                          Wrong Routed
                        </button>
                        {(statusFilter !== "ALL" ||
                          priorityFilter !== "ALL" ||
                          overdueOnly ||
                          wrongRoutedOnly) && (
                          <button
                            type="button"
                            onClick={() =>
                              onChangeFilters({
                                statusFilter: "ALL",
                                priorityFilter: "ALL",
                                overdueOnly: false,
                                wrongRoutedOnly: false,
                                sortBy: "priority_desc",
                                page: 1,
                              })
                            }
                            className="px-2.5 py-1 rounded-md text-[11px] font-semibold whitespace-nowrap shrink-0 text-[#C24A18] hover:underline"
                          >
                            Clear Filters
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {(session.role === "ADMIN" || session.role === "DEPT_OFFICER" || session.role === "CATEGORY_OFFICER") &&
                  onBulkAction &&
                  queueData &&
                  queueData.items.length > 0 && (
                  <div className="px-3.5 py-2.5 bg-[#F8FAFC] border-b border-[#E2E8F0] space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <label className="inline-flex items-center gap-2 font-semibold text-[#142B49] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={
                            queueData.items.length > 0 &&
                            queueData.items.every((it) => selectedIds.includes(it.grievance_id))
                          }
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedIds(queueData.items.map((it) => it.grievance_id));
                            } else {
                              setSelectedIds([]);
                            }
                          }}
                          className="rounded border-[#E2E8F0] text-[#142B49]"
                        />
                        Select multiple to update at once ({selectedIds.length} selected)
                      </label>
                      {selectedIds.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setSelectedIds([])}
                          className="text-[11px] font-semibold text-[#64748B] hover:text-[#172B4D] underline"
                        >
                          Clear
                        </button>
                      )}
                    </div>

                    {selectedIds.length > 0 && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <select
                          aria-label="Bulk action"
                          value={bulkActionType}
                          onChange={(e) =>
                            setBulkActionType(
                              e.target.value as
                                | "ASSIGN_DEPARTMENT"
                                | "SET_PRIORITY"
                                | "SET_STATUS"
                                | "ACCEPT_CASE"
                                | "QUARANTINE_SPAM"
                            )
                          }
                          className="h-8 rounded-lg border border-[#E2E8F0] bg-white px-2 text-xs text-[#172B4D]"
                        >
                          <option value="SET_STATUS">Change Status</option>
                          <option value="ACCEPT_CASE">Move to In Progress</option>
                          <option value="SET_PRIORITY">Change Priority</option>
                          {session.role === "ADMIN" && (
                            <option value="ASSIGN_DEPARTMENT">Assign Department</option>
                          )}
                          <option value="QUARANTINE_SPAM">Quarantine Spam</option>
                        </select>
                        {bulkActionType === "SET_STATUS" && (
                          <select
                            aria-label="Bulk target status"
                            value={bulkStatusVal}
                            onChange={(e) => setBulkStatusVal(e.target.value)}
                            className="h-8 rounded-lg border border-[#E2E8F0] bg-white px-2 text-xs text-[#172033]"
                          >
                            <option value="In Progress">In Progress</option>
                            <option value="Under Operator Review">Under Operator Review</option>
                            <option value="Forwarded to Officer">Forwarded to Officer</option>
                            <option value="Resolved">Resolved</option>
                            <option value="Closed">Closed</option>
                          </select>
                        )}
                        {bulkActionType === "ASSIGN_DEPARTMENT" && session.role === "ADMIN" && (
                          <select
                            aria-label="Bulk target department"
                            value={bulkDeptId}
                            onChange={(e) => setBulkDeptId(e.target.value)}
                            className="h-8 rounded-lg border border-[#E2E8F0] bg-white px-2 text-xs text-[#172B4D] max-w-[170px]"
                          >
                            {departments.map((d) => (
                              <option key={d.department_id} value={d.department_id}>
                                {d.department_id}: {d.department_name}
                              </option>
                            ))}
                          </select>
                        )}
                        {bulkActionType === "SET_PRIORITY" && (
                          <select
                            aria-label="Bulk priority"
                            value={bulkPriority}
                            onChange={(e) =>
                              setBulkPriority(e.target.value as "CRITICAL" | "HIGH" | "MEDIUM" | "LOW")
                            }
                            className="h-8 rounded-lg border border-[#E2E8F0] bg-white px-2 text-xs text-[#172B4D]"
                          >
                            <option value="CRITICAL">CRITICAL</option>
                            <option value="HIGH">HIGH</option>
                            <option value="MEDIUM">MEDIUM</option>
                            <option value="LOW">LOW</option>
                          </select>
                        )}
                        <input
                          type="text"
                          value={bulkReason}
                          onChange={(e) => setBulkReason(e.target.value)}
                          placeholder="Optional note..."
                          className="h-8 flex-1 min-w-[120px] rounded-lg border border-[#E2E8F0] bg-white px-2.5 text-xs text-[#172B4D]"
                        />
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() => setBulkConfirmOpen(true)}
                          className="h-8 px-3 rounded-lg bg-[#142B49] text-white text-xs font-semibold hover:bg-[#1D3B63] disabled:opacity-40"
                        >
                          Update All ({selectedIds.length})
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {loadingQueue ? (
                  <div className="p-4 space-y-2.5">
                    {[1, 2, 3, 4, 5].map((i) => (
                      <div key={i} className="h-11 rounded-lg bg-slate-100 animate-pulse" />
                    ))}
                  </div>
                ) : (
                  <>
                    {/* Mobile Compact Card List (prevents overlapping table headers on <768px) */}
                    <div className="md:hidden divide-y divide-[#F1F5F9] flex-1">
                      {queueData?.items.map((item) => {
                        const active = workspaceOpen && item.grievance_id === selectedId;
                        const checked = selectedIds.includes(item.grievance_id);
                        return (
                          <div
                            key={`m-${item.grievance_id}`}
                            onClick={() => openComplaintWorkspace(item.grievance_id, "overview")}
                            className={`p-3 space-y-2 cursor-pointer transition hover:bg-[#F8FAFC] ${
                              active ? "bg-[#EFF6FF]" : ""
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                {(session.role === "ADMIN" ||
                                  session.role === "DEPT_OFFICER" ||
                                  session.role === "CATEGORY_OFFICER") &&
                                  onBulkAction && (
                                    <input
                                      type="checkbox"
                                      aria-label={`Select ${item.grievance_id}`}
                                      checked={checked}
                                      onClick={(e) => e.stopPropagation()}
                                      onChange={(e) => {
                                        setSelectedIds((prev) =>
                                          e.target.checked
                                            ? [...prev, item.grievance_id]
                                            : prev.filter((id) => id !== item.grievance_id)
                                        );
                                      }}
                                      className="rounded border-[#E2E8F0] text-[#142B49] shrink-0"
                                    />
                                  )}
                                <span className="font-bold text-xs text-[#142B49] tabular-nums">
                                  {item.grievance_id}
                                </span>
                                {item.sensitive && (
                                  <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-rose-50 text-rose-800 border border-rose-200 shrink-0">
                                    SENSITIVE
                                  </span>
                                )}
                              </div>
                              <PriorityBadge priority={item.priority} />
                            </div>

                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-[#172B4D] line-clamp-1">
                                {item.subcategory}
                              </p>
                              <p className="text-[11px] text-[#64748B] line-clamp-2 mt-0.5">
                                {item.complaint_text}
                              </p>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                              <div className="flex items-center gap-2 min-w-0">
                                <StatusBadge status={item.status} />
                                <span className="text-[10px] text-[#64748B] truncate">
                                  {item.broad_location_taluka}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openComplaintWorkspace(item.grievance_id, "overview");
                                }}
                                className="px-2.5 py-1 rounded-md bg-[#F1F5F9] hover:bg-[#E2E8F0] text-[11px] font-semibold text-[#142B49] shrink-0"
                              >
                                View Complaint →
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Desktop Table */}
                    <div className="hidden md:block overflow-x-auto overflow-y-auto flex-1 min-h-0">
                      <table className="w-full table-fixed text-left border-collapse text-xs">
                      <thead className="bg-[#F8FAFC] text-[10px] font-semibold uppercase tracking-wide text-[#64748B] border-b border-[#E2E8F0] sticky top-0 z-10">
                        <tr>
                          <th className="py-2.5 px-2 w-8">
                            <span className="sr-only">Select</span>
                          </th>
                          <th className={`py-2.5 px-2 whitespace-nowrap ${workspaceOpen ? "w-[88px]" : "w-[92px]"}`}>
                            ID
                          </th>
                          <th className="py-2.5 px-2">Complaint Title</th>
                          {!workspaceOpen && (
                            <>
                              <th className="py-2.5 px-2 whitespace-nowrap w-[130px] hidden xl:table-cell">Category</th>
                              <th className="py-2.5 px-2 whitespace-nowrap w-[120px] hidden lg:table-cell">Location</th>
                            </>
                          )}
                          <th className={`py-2.5 px-2 whitespace-nowrap ${workspaceOpen ? "w-[74px]" : "w-[82px]"}`}>
                            Priority
                          </th>
                          {!workspaceOpen && (
                            <>
                              <th className="py-2.5 px-2 whitespace-nowrap w-[110px] hidden 2xl:table-cell">Officer</th>
                              <th className="py-2.5 px-2 whitespace-nowrap w-[115px] hidden md:table-cell">SLA / Date</th>
                            </>
                          )}
                          {!workspaceOpen && (
                            <th className="py-2.5 px-2 whitespace-nowrap w-[112px]">Status</th>
                          )}
                          <th className="py-2.5 px-2 text-right whitespace-nowrap w-[44px]">Act.</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F1F5F9]">
                        {queueData?.items.map((item) => {
                          const active = workspaceOpen && item.grievance_id === selectedId;
                          const checked = selectedIds.includes(item.grievance_id);
                          const isOverdue =
                            item.status !== "Resolved" &&
                            item.status !== "Closed" &&
                            item.sla_due_date &&
                            item.sla_due_date < new Date().toISOString().slice(0, 10);
                          return (
                            <tr
                              key={item.grievance_id}
                              onClick={() => openComplaintWorkspace(item.grievance_id, "overview")}
                              className={`cursor-pointer transition hover:bg-[#F8FAFC] ${
                                active ? "bg-[#EFF6FF]" : ""
                              }`}
                            >
                              <td
                                className="py-2.5 px-2"
                                onClick={(e) => e.stopPropagation()}
                              >
                                {(session.role === "ADMIN" ||
                                  session.role === "DEPT_OFFICER" ||
                                  session.role === "CATEGORY_OFFICER") &&
                                  onBulkAction && (
                                    <input
                                      type="checkbox"
                                      aria-label={`Select ${item.grievance_id}`}
                                      checked={checked}
                                      onChange={(e) => {
                                        setSelectedIds((prev) =>
                                          e.target.checked
                                            ? [...prev, item.grievance_id]
                                            : prev.filter((id) => id !== item.grievance_id)
                                        );
                                      }}
                                      className="rounded border-[#E2E8F0] text-[#142B49]"
                                    />
                                  )}
                              </td>
                              <td className="py-2.5 px-2 whitespace-nowrap">
                                <div className="font-bold text-[#142B49] tabular-nums truncate">
                                  {item.grievance_id}
                                </div>
                                {item.sensitive && (
                                  <span className="inline-block mt-0.5 text-[9px] font-bold px-1 py-0.2 rounded bg-rose-50 text-rose-800 border border-rose-200">
                                    SENSITIVE
                                  </span>
                                )}
                              </td>
                              <td className="py-2.5 px-2 min-w-0">
                                <div className="font-semibold text-[#172B4D] truncate">
                                  {item.subcategory}
                                </div>
                                <div className="text-[11px] text-[#64748B] truncate">
                                  {item.complaint_text}
                                </div>
                                {workspaceOpen && (
                                  <div className="text-[10px] text-[#64748B] mt-0.5 truncate">
                                    {item.status} • {item.broad_location_taluka}
                                  </div>
                                )}
                              </td>
                              {!workspaceOpen && (
                                <>
                                  <td className="py-2.5 px-2 text-[#334155] hidden xl:table-cell">
                                    <div className="font-medium truncate">{item.category}</div>
                                    <div className="text-[10px] text-[#64748B] truncate">{item.department_id}</div>
                                  </td>
                                  <td className="py-2.5 px-2 text-[#334155] hidden lg:table-cell truncate">
                                    {item.broad_location_locality}, {item.broad_location_taluka}
                                  </td>
                                </>
                              )}
                              <td className="py-2.5 px-2 whitespace-nowrap">
                                <PriorityBadge priority={item.priority} />
                              </td>
                              {!workspaceOpen && (
                                <>
                                  <td className="py-2.5 px-2 text-[#334155] hidden 2xl:table-cell truncate">
                                    {item.assigned_team ? (
                                      <span className="text-[#0D9488] font-medium">
                                        {item.assigned_team}
                                      </span>
                                    ) : (
                                      item.assigned_officer_name || (
                                        <span className="text-[#94A3B8]">Unassigned</span>
                                      )
                                    )}
                                  </td>
                                  <td className="py-2.5 px-2 tabular-nums hidden md:table-cell">
                                    <div
                                      className={`font-semibold truncate ${
                                        isOverdue ? "text-rose-700" : "text-[#334155]"
                                      }`}
                                    >
                                      {item.sla_due_date ?? `${item.sla_days}d`}{isOverdue ? " (Late)" : ""}
                                    </div>
                                    <div className="text-[10px] text-[#64748B]">{item.submission_date}</div>
                                  </td>
                                </>
                              )}
                              {!workspaceOpen && (
                                <td className="py-2.5 px-2 whitespace-nowrap overflow-hidden">
                                  <StatusBadge status={item.status} />
                                </td>
                              )}
                              <td
                                className="py-2.5 px-2 text-right relative"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <button
                                  type="button"
                                  aria-label={`Actions for ${item.grievance_id}`}
                                  onClick={() =>
                                    setOpenRowMenuId(
                                      openRowMenuId === item.grievance_id ? null : item.grievance_id
                                    )
                                  }
                                  className="h-7 w-7 inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[#142B49]"
                                >
                                  <MoreVertical className="w-3.5 h-3.5" />
                                </button>
                                {openRowMenuId === item.grievance_id && (
                                  <div className="absolute right-3 top-10 z-30 w-48 rounded-xl border border-slate-200 bg-white shadow-lg py-1 text-left text-xs">
                                    <button
                                      type="button"
                                      onClick={() => openComplaintWorkspace(item.grievance_id, "overview")}
                                      className="w-full px-3 py-1.5 hover:bg-slate-50 text-[#142B49] font-medium"
                                    >
                                      View Complaint
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => openComplaintWorkspace(item.grievance_id, "ai")}
                                      className="w-full px-3 py-1.5 hover:bg-slate-50 text-[#142B49] font-medium"
                                    >
                                      AI Decision Support
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => openComplaintWorkspace(item.grievance_id, "actions")}
                                      className="w-full px-3 py-1.5 hover:bg-slate-50 text-[#C24A18] font-semibold"
                                    >
                                      {session.role === "DEPT_OFFICER"
                                        ? "Assign to Field Staff"
                                        : "Assign Officer / Priority"}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => openComplaintWorkspace(item.grievance_id, "actions")}
                                      className="w-full px-3 py-1.5 hover:bg-slate-50 text-[#142B49] font-medium"
                                    >
                                      Request Info / Resolve
                                    </button>
                                    {(session.role === "DEPT_OFFICER" || session.role === "ADMIN") && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setShowAdvancedActions(true);
                                          openComplaintWorkspace(item.grievance_id, "actions");
                                        }}
                                        className="w-full px-3 py-1.5 hover:bg-slate-50 text-amber-800 font-medium"
                                      >
                                        Escalate Complaint
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => {
                                        onSelectId(item.grievance_id);
                                        setDetailTab("audit");
                                        setWorkspaceOpen(true);
                                        setOpenRowMenuId(null);
                                      }}
                                      className="w-full px-3 py-1.5 hover:bg-slate-50 text-[#475569] font-medium"
                                    >
                                      View Audit History
                                    </button>
                                  </div>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                        {queueData && queueData.items.length === 0 && (
                          <tr>
                            <td colSpan={11} className="p-10 text-center text-[13px] text-[#64748B]">
                              No grievances match your current role scope and filters.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                  </>
                )}

            {queueData && queueData.total > queueData.pageSize && (
              <div className="px-4 py-2.5 bg-[#F8FAFC] border-t border-[#E2E8F0] flex items-center justify-between text-xs">
                <span className="text-[#64748B] tabular-nums">
                  Page {queueData.page} of {Math.ceil(queueData.total / queueData.pageSize)}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-label="Previous page"
                    disabled={page <= 1}
                    onClick={() => onChangeFilters({ page: Math.max(1, page - 1) })}
                    className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-[#E2E8F0] bg-white text-[#142B49] hover:bg-[#F1F5F9] disabled:opacity-40"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="Next page"
                    disabled={page >= Math.ceil(queueData.total / queueData.pageSize)}
                    onClick={() => onChangeFilters({ page: page + 1 })}
                    className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-[#E2E8F0] bg-white text-[#142B49] hover:bg-[#F1F5F9] disabled:opacity-40"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Selected Complaint Investigation Workspace */}
          {workspaceOpen && (
          <div className="xl:col-span-7 xl:sticky xl:top-20 xl:h-[calc(100vh-6rem)] min-w-0 bg-white rounded-xl border border-[#E2E8F0] overflow-hidden shadow-xs flex flex-col">
            {loadingDetail ? (
              <div className="p-8 space-y-3">
                <div className="h-6 w-48 bg-slate-200 rounded animate-pulse" />
                <div className="h-24 bg-slate-100 rounded-lg animate-pulse" />
                <div className="h-32 bg-slate-100 rounded-lg animate-pulse" />
              </div>
            ) : !detail ? (
              <div className="p-12 text-center text-[13px] text-[#64748B]">
                Select a grievance from the queue to inspect details and permitted workflow actions.
              </div>
            ) : (
              <div className="flex flex-col h-full min-h-0">
                {/* A. Sticky Complaint Header + Close */}
                <div
                  ref={detailHeaderRef}
                  className="sticky top-0 z-10 scroll-mt-20 px-5 py-3.5 bg-[#F8FAFC] border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[#2563EB] tabular-nums flex flex-wrap items-center gap-1.5">
                      <span>{detail.grievance.grievance_id}</span>
                      <span className="text-[#64748B] font-medium">
                        • {detail.grievance.broad_location_locality}, {detail.grievance.broad_location_taluka}
                      </span>
                      <span className="text-[#64748B] font-medium">
                        • SLA Due: {detail.grievance.sla_due_date ?? `${detail.grievance.sla_days}d`}
                      </span>
                    </div>
                    <h2
                      ref={detailHeadingRef}
                      tabIndex={-1}
                      className="text-base font-bold text-[#172B4D] mt-0.5 truncate focus:outline-none"
                    >
                      {detail.grievance.category} — {detail.grievance.subcategory}
                    </h2>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <PriorityBadge priority={detail.grievance.priority} />
                    <StatusBadge status={detail.grievance.status} />
                    <button
                      type="button"
                      onClick={() => setWorkspaceOpen(false)}
                      aria-label="Close complaint workspace"
                      className="h-8 px-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs font-semibold text-[#142B49] inline-flex items-center gap-1"
                    >
                      <X className="w-3.5 h-3.5" />
                      Close
                    </button>
                  </div>
                </div>

                {/* B. Complaint Progress Tracker */}
                <div className="px-5 py-3 border-b border-[#F1F5F9]">
                  <StatusTimeline status={detail.grievance.status} />
                </div>

                {/* Structured Investigation Workspace Tabs */}
                <div className="px-5 pt-3 border-b border-[#E2E8F0] bg-[#F8FAFC] flex flex-wrap gap-2">
                  {(
                    [
                      ["overview", "View Complaint", ClipboardList],
                      [
                        "actions",
                        session.role === "ADMIN" ? "Forward / Assign & Actions" : "Officer Actions",
                        Send,
                      ],
                      ["work_photos", "Work Documentation", Camera],
                      ["ai", "AI Decision Support", Bot],
                      ["audit", `Incident & Audit (${detail.auditEvents.length})`, History],
                    ] as const
                  ).map(([id, label, Icon]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setDetailTab(id)}
                      className={`px-3.5 py-2 rounded-t-lg text-xs font-semibold inline-flex items-center gap-1.5 border-b-2 transition ${
                        detailTab === id
                          ? "bg-white text-[#142B4A] border-b-[#E06D2B] border-x border-t border-[#E2E8F0]"
                          : "text-[#64748B] border-b-transparent hover:text-[#142B4A]"
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      {label}
                    </button>
                  ))}
                </div>

                <div className="flex-1 overflow-y-auto min-h-0">
                {detailTab === "work_photos" && (
                  <div className="p-5">
                    <WorkPhotoDocumentation
                      grievanceId={detail.grievance.grievance_id}
                      mode="OFFICER"
                      onUpdated={async () => {
                        await onRefreshCase?.();
                      }}
                    />
                  </div>
                )}

                {detailTab === "ai" && (
                  <div className="p-5">
                    <AiRecommendationPanel
                      grievanceId={detail.grievance.grievance_id}
                      grievanceVersionKey={`${detail.grievance.department_id}|${detail.grievance.priority}|${detail.grievance.sla_days}|${detail.grievance.status}|${detail.grievance.assigned_officer_name ?? ""}|${detail.grievance.updated_at}`}
                      readOnly={Boolean(session.isSupervisory && session.readOnly)}
                      onApplyRecommendation={async () => {
                        await onRefreshCase?.();
                      }}
                    />
                  </div>
                )}

                {detailTab === "overview" && (
                <>
                <div className="px-5 py-4 space-y-4">
                  {/* C. Original Citizen Complaint */}
                  <div className="border-l-[3px] border-[#142B49] bg-[#F8FAFC] rounded-r-[10px] px-4 py-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-[#142B49] uppercase tracking-wide">
                        Original Citizen Complaint ({LANGUAGE_LABELS[detail.grievance.language] ?? detail.grievance.language})
                      </span>
                      <span className="text-[11px] font-semibold text-[#64748B] tabular-nums">
                        Submitted: {detail.grievance.submission_date}
                      </span>
                    </div>
                    <p className="text-[13px] sm:text-sm text-[#172B4D] mt-1.5 leading-relaxed">
                      {detail.grievance.complaint_text}
                    </p>
                  </div>

                  {/* D. AI-Generated Complaint Summary */}
                  <div className="rounded-lg border border-indigo-200 bg-indigo-50/40 px-4 py-3 text-xs space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-[#142B4A] uppercase tracking-wide text-[11px]">
                        AI-Generated Complaint Summary (AI-Inferred • Subject to Verification)
                      </span>
                      <button
                        type="button"
                        onClick={() => setDetailTab("ai")}
                        className="text-[11px] font-semibold text-[#2563EB] hover:underline"
                      >
                        Open Full AI Decision Support →
                      </button>
                    </div>
                    <p className="text-[13px] text-[#334155] leading-relaxed">
                      {detail.grievance.ai_summary}
                    </p>
                  </div>

                  {/* E. Complaint Information */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-[#F1F5F9] text-xs">
                    <div>
                      <div className="text-[11px] text-[#64748B]">Department</div>
                      <div className="font-semibold text-[#172B4D] mt-0.5">
                        {detail.grievance.department_id} • {detail.grievance.department_name}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-[#64748B]">Category / Subcategory</div>
                      <div className="font-semibold text-[#172B4D] mt-0.5">
                        {detail.grievance.category} / {detail.grievance.subcategory}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-[#64748B]">Assigned Officers</div>
                      <div className="font-semibold text-[#172B4D] mt-0.5">
                        {detail.grievance.assigned_officer_name || "Unassigned"}
                        {detail.grievance.assigned_team && (
                          <div className="text-[11px] text-[#0D9488]">Field: {detail.grievance.assigned_team}</div>
                        )}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-[#64748B]">SLA &amp; Citizen Ref</div>
                      <div className="font-semibold text-[#172B4D] mt-0.5 flex items-center gap-1">
                        {detail.grievance.identity_hiding && <Lock className="w-3.5 h-3.5 text-rose-700" />}
                        {detail.grievance.sla_days}d • {detail.grievance.citizen_name || "Citizen"}
                      </div>
                      <div className="text-[10px] text-[#64748B]">
                        Updated: {detail.grievance.updated_at.slice(0, 10)}
                      </div>
                    </div>
                  </div>

                  {detail.grievance.policy_flags.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {detail.grievance.policy_flags.map((f) => (
                        <PolicyFlagBadge key={f} flag={f} />
                      ))}
                    </div>
                  )}
                </div>

                {detail.attachments.length > 0 && (
                  <div className="px-5 py-3.5 border-t border-[#F1F5F9]">
                    <div className="text-xs font-semibold text-[#142B49] mb-2">
                      Attachments ({detail.attachments.length})
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {detail.attachments.map((att) => (
                        <a
                          key={att.attachment_id}
                          href={`/api/attachments/${att.attachment_id}`}
                          target="_blank"
                          rel="noreferrer"
                          className="h-8 inline-flex items-center gap-1.5 px-3 rounded-[10px] bg-[#F8FAFC] border border-[#E2E8F0] text-xs font-semibold text-[#142B49] hover:bg-[#F1F5F9]"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          {att.original_name} ({Math.round(att.size_bytes / 1024)} KB)
                        </a>
                      ))}
                    </div>
                  </div>
                )}

                {/* Recent Activity Preview + Action CTA */}
                <div className="px-5 py-4 border-t border-[#E2E8F0] bg-[#F8FAFC] space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#142B49] uppercase tracking-wide">
                      Recent Notes &amp; Activity ({detail.auditEvents.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => setDetailTab("actions")}
                      className="h-8 px-3.5 rounded-lg bg-[#C24A18] hover:bg-[#A63D12] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition"
                    >
                      <Send className="w-3.5 h-3.5" />
                      {session.role === "ADMIN"
                        ? "Forward / Assign & Actions"
                        : session.role === "DEPT_OFFICER"
                          ? "Assign Field Staff & Actions"
                          : "Open Officer Actions"}
                    </button>
                  </div>
                  {detail.auditEvents.length > 0 ? (
                    <div className="space-y-1.5">
                      {detail.auditEvents.slice(0, 3).map((ev) => (
                        <div
                          key={ev.event_id}
                          className="rounded-lg bg-white border border-[#E2E8F0] px-3 py-2 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2 text-[11px] text-[#64748B]">
                            <span className="font-semibold text-[#142B49]">
                              {ev.actor_name} • {ev.action}
                            </span>
                            <span className="tabular-nums">{ev.created_at.slice(0, 16).replace("T", " ")}</span>
                          </div>
                          <p className="text-[#334155] mt-0.5">{ev.explanation}</p>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-[#64748B]">No officer notes or activity recorded yet.</p>
                  )}
                </div>
                </>
                )}

                {detailTab === "actions" && (() => {
                  const gid = detail.grievance.grievance_id;
                  const statusNote = getDraft(gid, "status");
                  const forwardNote = getDraft(gid, "forward");
                  const infoQuestion = getDraft(gid, "info");
                  const hasValidStatusNote = statusNote.trim().length > 0;
                  const hasValidForwardNote = forwardNote.trim().length > 0;
                  const hasValidInfoQuestion = infoQuestion.trim().length > 0;
                  const effectiveTargetDept = departments.some((d) => d.department_id === targetDept)
                    ? targetDept
                    : (detail.grievance.department_id || departments[0]?.department_id || "D001");
                  const selectedForwardOfficer = assignOfficerId || detail.grievance.assigned_to_user_id || "";
                  const disabledCls =
                    "disabled:bg-slate-200 disabled:text-slate-500 disabled:border-slate-300 disabled:hover:bg-slate-200 disabled:cursor-not-allowed";

                  return (
                  <div className="px-5 py-4 space-y-4 bg-[#F8FAFC]">
                    {/* Feedback & Retry Banner */}
                    {actionMsg && (
                      <div
                        className={`text-xs px-3.5 py-2.5 rounded-lg border flex flex-wrap items-center justify-between gap-2 ${
                          actionMsg.type === "ok"
                            ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                            : "bg-rose-50 border-rose-200 text-rose-900"
                        }`}
                      >
                        <span className="font-medium">{actionMsg.text}</span>
                        {actionMsg.type === "err" &&
                          lastFailedAction &&
                          lastFailedAction.grievanceId === gid && (
                            <button
                              type="button"
                              disabled={busyAction}
                              onClick={() =>
                                void runComplaintAction(
                                  lastFailedAction.grievanceId,
                                  lastFailedAction.action,
                                  lastFailedAction.extra,
                                  lastFailedAction.draftKey
                                )
                              }
                              className="h-7 px-3 rounded-md bg-rose-700 hover:bg-rose-800 text-white text-[11px] font-semibold disabled:opacity-50"
                            >
                              Retry
                            </button>
                          )}
                      </div>
                    )}

                    {/* Dedicated Admin Forward / Assign Panel */}
                    {session.role === "ADMIN" && (
                      <div className="bg-white rounded-xl border border-[#E2E8F0] p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-sm font-bold text-[#142B49] flex items-center gap-1.5">
                            <Send className="w-4 h-4 text-[#E06D2B]" />
                            Forward / Assign Complaint: {gid}
                          </span>
                          <span className="text-[11px] text-[#64748B]">
                            Current: {detail.grievance.department_id} • {detail.grievance.assigned_officer_name || "Unassigned"}
                          </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                          <div>
                            <label className="block font-semibold text-[#475569] mb-1">
                              Target Department
                            </label>
                            <select
                              aria-label="Target department for forwarding"
                              value={effectiveTargetDept}
                              onChange={(e) => setTargetDept(e.target.value)}
                              className="h-9 w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 text-xs text-[#172B4D]"
                            >
                              {departments.map((d) => (
                                <option key={d.department_id} value={d.department_id}>
                                  {d.department_id}: {d.department_name}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div>
                            <label className="block font-semibold text-[#475569] mb-1">
                              Authorized Officer (Optional for Dept Review)
                            </label>
                            <select
                              aria-label="Assign or forward to officer"
                              value={selectedForwardOfficer}
                              onChange={(e) => setAssignOfficerId(e.target.value)}
                              className="h-9 w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 text-xs text-[#172B4D]"
                            >
                              <option value="">Forward to Department Grievance Officer</option>
                              {officers
                                .filter((o) => o.is_active && (o.role === "DEPT_OFFICER" || o.role === "CATEGORY_OFFICER"))
                                .map((o) => (
                                  <option key={o.user_id} value={o.user_id}>
                                    {o.full_name} ({o.role === "DEPT_OFFICER" ? "Dept Officer" : "Grievance Officer"})
                                  </option>
                                ))}
                            </select>
                          </div>
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-[#475569] mb-1">
                            Forwarding / Assignment Note <span className="text-rose-600">*</span>
                          </label>
                          <textarea
                            rows={2}
                            aria-label="Forwarding or assignment note"
                            value={forwardNote}
                            onChange={(e) => setDraft(gid, "forward", e.target.value)}
                            placeholder="Required: enter forwarding instructions or reason for assignment..."
                            className="w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-xs text-[#172B4D] placeholder:text-[#64748B]"
                          />
                          {!hasValidForwardNote && (
                            <p className="text-[11px] text-[#64748B] mt-1">
                              Enter a non-empty forwarding note to enable submission.
                            </p>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={busyAction || !hasValidForwardNote}
                            onClick={() => {
                              if (selectedForwardOfficer) {
                                void runComplaintAction(
                                  gid,
                                  "ASSIGN_OPERATOR_TEAM",
                                  {
                                    assignedUserId: selectedForwardOfficer,
                                    targetDepartmentId: effectiveTargetDept,
                                    note: forwardNote.trim(),
                                  },
                                  "forward"
                                );
                              } else {
                                void runComplaintAction(
                                  gid,
                                  "FORWARD_TO_CATEGORY_OFFICER",
                                  {
                                    targetDepartmentId: effectiveTargetDept,
                                    note: forwardNote.trim(),
                                  },
                                  "forward"
                                );
                              }
                            }}
                            className={`h-9 px-4 rounded-lg bg-[#E06D2B] hover:bg-[#C24A18] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition ${disabledCls}`}
                          >
                            <Send className="w-3.5 h-3.5" />
                            {selectedForwardOfficer ? "Assign & Forward to Officer" : "Forward to Department Officer"}
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Step 1: Single Field Staff Task Assignment / Status Panel */}
                    <OfficerFieldTaskPanel
                      grievanceId={gid}
                      departmentId={detail.grievance.department_id}
                      defaultTitle={`${detail.grievance.subcategory} — ${detail.grievance.broad_location_locality || detail.grievance.broad_location_taluka}`}
                      defaultLocation={[detail.grievance.broad_location_locality, detail.grievance.broad_location_taluka].filter(Boolean).join(", ")}
                      defaultPriority={detail.grievance.priority}
                      complaintStatus={detail.grievance.status}
                      canAssign={session.role === "DEPT_OFFICER" || session.role === "ADMIN"}
                      onTaskChanged={onRefreshCase}
                    />

                    {/* Step 2: Case Status & Resolution Panel */}
                    {(session.role === "DEPT_OFFICER" ||
                      session.role === "CATEGORY_OFFICER" ||
                      session.role === "ADMIN") && (
                      <div className="bg-white rounded-xl border border-[#E2E8F0] p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-sm font-bold text-[#142B49] flex items-center gap-1.5">
                            <CheckCircle2 className="w-4 h-4 text-[#2563EB]" />
                            {session.role === "DEPT_OFFICER" || session.role === "ADMIN"
                              ? `Step 2: Update Case & Resolution: ${gid} (${detail.grievance.subcategory})`
                              : `Update Case & Resolution: ${gid} (${detail.grievance.subcategory})`}
                          </span>
                          <span className="text-[11px] text-[#64748B]">Mandatory note required</span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                          <div>
                            <label className="block font-semibold text-[#475569] mb-1">
                              1. Change Status
                            </label>
                            <select
                              aria-label="Update complaint status"
                              value={nextStatusVal}
                              onChange={(e) => setNextStatusVal(e.target.value)}
                              className="h-9 w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 text-xs font-semibold text-[#172B4D]"
                            >
                              <option value="Under Operator Review">Under Review</option>
                              <option value="In Progress">In Progress</option>
                              <option value="Forwarded to Officer">Forwarded to Officer</option>
                              <option value="Grievance Officer Review">Officer Review</option>
                              <option value="Returned for Correction">Returned for Correction</option>
                            </select>
                          </div>
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-[#475569] mb-1">
                            2. Officer Note / Resolution Summary <span className="text-rose-600">*</span>
                          </label>
                          <textarea
                            rows={2}
                            aria-label="Officer note or resolution summary"
                            value={statusNote}
                            onChange={(e) => setDraft(gid, "status", e.target.value)}
                            placeholder="Required: write action taken, status note, or resolution summary..."
                            className="w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-xs text-[#172B4D] placeholder:text-[#64748B]"
                          />
                          {!hasValidStatusNote && (
                            <p className="text-[11px] text-[#64748B] mt-1">
                              Enter an officer note or resolution summary to enable Save, Resolve, or Close.
                            </p>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <button
                            type="button"
                            disabled={busyAction || !hasValidStatusNote}
                            onClick={() =>
                              void runComplaintAction(
                                gid,
                                "UPDATE_STATUS",
                                {
                                  newStatus: nextStatusVal,
                                  note: statusNote.trim(),
                                },
                                "status"
                              )
                            }
                            className={`h-9 px-4 rounded-lg bg-[#142B49] hover:bg-[#1D3B63] text-white text-xs font-semibold transition ${disabledCls}`}
                          >
                            Save Status Update
                          </button>

                          {(session.role === "DEPT_OFFICER" || session.role === "ADMIN") &&
                            !detail.grievance.sensitive &&
                            detail.grievance.status !== "Disputed" && (
                              <button
                                type="button"
                                disabled={busyAction || !hasValidStatusNote}
                                onClick={() =>
                                  setConfirmDialog({
                                    grievanceId: gid,
                                    action: "RESOLVE",
                                    payload: { resolutionText: statusNote.trim(), note: statusNote.trim() },
                                    clearDraftKey: "status",
                                    title: "Resolve Routine Case?",
                                    description: `Mark ${gid} as Resolved. Citizens can still dispute or request reopening.`,
                                    confirmLabel: "Resolve Case",
                                    tone: "primary",
                                  })
                                }
                                className={`h-9 px-4 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition ${disabledCls}`}
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                Mark Resolved
                              </button>
                            )}

                          {(session.role === "CATEGORY_OFFICER" || session.role === "ADMIN") && (
                            <>
                              <button
                                type="button"
                                disabled={busyAction || !hasValidStatusNote}
                                onClick={() =>
                                  setConfirmDialog({
                                    grievanceId: gid,
                                    action: "RESOLVE",
                                    payload: { resolutionText: statusNote.trim(), note: statusNote.trim() },
                                    clearDraftKey: "status",
                                    title: "Resolve Case?",
                                    description: `Record Grievance Officer resolution for ${gid}.`,
                                    confirmLabel: "Resolve Case",
                                    tone: "primary",
                                  })
                                }
                                className={`h-9 px-3.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center gap-1 transition ${disabledCls}`}
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                Resolve
                              </button>
                              <button
                                type="button"
                                disabled={busyAction || !hasValidStatusNote}
                                onClick={() =>
                                  setConfirmDialog({
                                    grievanceId: gid,
                                    action: "CLOSE",
                                    payload: { resolutionText: statusNote.trim(), note: statusNote.trim() },
                                    clearDraftKey: "status",
                                    title: "Close Case?",
                                    description: `Mark ${gid} as Closed.`,
                                    confirmLabel: "Close Case",
                                    tone: "warning",
                                  })
                                }
                                className={`h-9 px-3.5 rounded-lg bg-slate-700 hover:bg-slate-800 text-white text-xs font-semibold transition ${disabledCls}`}
                              >
                                Close
                              </button>
                              {(detail.grievance.category_id === "C028" || wrongRoutedOnly) && (
                                <button
                                  type="button"
                                  disabled={busyAction || !hasValidStatusNote}
                                  onClick={() =>
                                    void runComplaintAction(
                                      gid,
                                      "RETURN_FOR_CORRECTION",
                                      { note: statusNote.trim() },
                                      "status"
                                    )
                                  }
                                  className={`h-9 px-3.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold inline-flex items-center gap-1 transition ${disabledCls}`}
                                >
                                  Send Back to Citizen (Update)
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Multi-Department Coordination & SLA Escalation (below Step 2 for clean workflow) */}
                    <MultiDeptWorkflowPanel
                      grievanceId={gid}
                      departments={departments}
                      session={session}
                      onWorkflowChanged={onRefreshCase}
                    />

                    <EscalationTimelinePanel
                      grievanceId={gid}
                      session={session}
                      onEscalationChanged={onRefreshCase}
                    />

                    {/* More Officer Options */}
                    <div className="bg-white rounded-xl border border-[#E2E8F0] p-3.5 space-y-3">
                      <button
                        type="button"
                        onClick={() => setShowAdvancedActions((v) => !v)}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2563EB] hover:underline"
                      >
                        {showAdvancedActions ? (
                          <ChevronUp className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" />
                        )}
                        {showAdvancedActions
                          ? "Hide Advanced Escalation & Demo Tools"
                          : "More Officer Options (Escalate, Request Info, Work Order, Quarantine)"}
                      </button>

                      {showAdvancedActions && (
                        <div className="space-y-3 pt-2 border-t border-[#E2E8F0]">
                          <div className="flex flex-wrap gap-2">
                            {(session.role === "DEPT_OFFICER" || session.role === "ADMIN") && (
                              <button
                                type="button"
                                disabled={busyAction}
                                onClick={() => void runComplaintAction(gid, "OPERATOR_REVIEW")}
                                className="px-3 py-1.5 rounded-lg bg-white text-[#142B49] border border-[#E2E8F0] text-xs font-semibold hover:bg-[#F1F5F9] disabled:opacity-50"
                              >
                                Mark Intake Reviewed
                              </button>
                            )}
                            {(session.role === "DEPT_OFFICER" || session.role === "CATEGORY_OFFICER" || session.role === "ADMIN") && (
                              <button
                                type="button"
                                disabled={busyAction || !hasValidStatusNote}
                                onClick={() =>
                                  void runComplaintAction(
                                    gid,
                                    "RETURN_FOR_CORRECTION",
                                    { note: statusNote.trim() },
                                    "status"
                                  )
                                }
                                className={`px-3 py-1.5 rounded-lg bg-amber-50 text-amber-900 border border-amber-200 text-xs font-semibold hover:bg-amber-100 ${disabledCls}`}
                              >
                                Send Back to Citizen (Update)
                              </button>
                            )}
                            {!detail.grievance.is_quarantined ? (
                              <button
                                type="button"
                                disabled={busyAction}
                                onClick={() =>
                                  setConfirmDialog({
                                    grievanceId: gid,
                                    action: "QUARANTINE_SPAM",
                                    title: "Quarantine Suspected Spam?",
                                    description: `Move ${gid} to Quarantined for Review.`,
                                    confirmLabel: "Quarantine Case",
                                    tone: "danger",
                                  })
                                }
                                className="px-3 py-1.5 rounded-lg bg-rose-50 text-rose-900 border border-rose-200 text-xs font-semibold hover:bg-rose-100 disabled:opacity-50"
                              >
                                Quarantine Spam
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={busyAction}
                                onClick={() =>
                                  setConfirmDialog({
                                    grievanceId: gid,
                                    action: "RESTORE_FROM_QUARANTINE",
                                    title: "Restore from Quarantine?",
                                    description: `Restore ${gid} back to the active queue.`,
                                    confirmLabel: "Restore Case",
                                    tone: "primary",
                                  })
                                }
                                className="px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-900 border border-emerald-300 text-xs font-semibold disabled:opacity-50"
                              >
                                Restore from Quarantine
                              </button>
                            )}
                            {(session.role === "DEPT_OFFICER" || session.role === "ADMIN") && (
                              <button
                                type="button"
                                disabled={busyAction}
                                onClick={() => void runComplaintAction(gid, "CREATE_MOCK_WORK_ORDER")}
                                className="px-3 py-1.5 rounded-lg bg-white text-[#142B4A] border border-[#E2E8F0] text-xs font-semibold hover:bg-[#F1F5F9] disabled:opacity-50"
                              >
                                Create Mock Work Order
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={busyAction}
                              onClick={() =>
                                setConfirmDialog({
                                  grievanceId: gid,
                                  action: "DEMO_DISPATCH",
                                  title: "Run Mock Department Dispatch?",
                                  description: `Simulate a synthetic demo webhook dispatch to ${detail.departmentDemo.mock_webhook_id}.`,
                                  confirmLabel: "Run Demo Dispatch",
                                  tone: "warning",
                                })
                              }
                              className="px-3 py-1.5 rounded-lg bg-amber-50 text-amber-900 border border-amber-300 text-xs font-semibold hover:bg-amber-100 inline-flex items-center gap-1 disabled:opacity-50"
                            >
                              <Send className="w-3.5 h-3.5" />
                              Demo Dispatch
                            </button>
                          </div>

                          {/* Escalate / Reassign Officer (for Dept Officers when not Admin, or quick escalation) */}
                          {(session.role === "DEPT_OFFICER" || session.role === "ADMIN") && (
                            <div className="flex flex-wrap items-center gap-2">
                              <select
                                aria-label="Target department for escalation"
                                value={effectiveTargetDept}
                                onChange={(e) => setTargetDept(e.target.value)}
                                className="rounded-lg border border-[#E2E8F0] bg-white px-2 py-1.5 text-xs"
                              >
                                {departments.map((d) => (
                                  <option key={d.department_id} value={d.department_id}>
                                    {d.department_id}: {d.department_name}
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                disabled={busyAction || !hasValidStatusNote}
                                onClick={() =>
                                  void runComplaintAction(
                                    gid,
                                    "FORWARD_TO_CATEGORY_OFFICER",
                                    {
                                      targetDepartmentId: effectiveTargetDept,
                                      note: statusNote.trim(),
                                    },
                                    "status"
                                  )
                                }
                                className={`px-3 py-1.5 rounded-lg bg-[#142B49] text-white text-xs font-semibold hover:bg-[#1D3B63] ${disabledCls}`}
                              >
                                Escalate to Grievance Officer
                              </button>
                            </div>
                          )}

                          {/* Priority Review */}
                          {(session.role === "CATEGORY_OFFICER" || session.role === "ADMIN") && (
                            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                              <span className="text-[11px] font-semibold text-[#475569]">
                                Review Priority (uses Officer Note):
                              </span>
                              {(["CRITICAL", "HIGH", "MEDIUM", "LOW"] as const).map((p) => (
                                <button
                                  key={p}
                                  type="button"
                                  disabled={busyAction || detail.grievance.priority === p || !hasValidStatusNote}
                                  onClick={() =>
                                    void runComplaintAction(
                                      gid,
                                      "REVIEW_PRIORITY",
                                      {
                                        newPriority: p,
                                        note: statusNote.trim(),
                                      },
                                      "status"
                                    )
                                  }
                                  className={`px-2 py-1 rounded text-[11px] font-semibold border transition ${
                                    detail.grievance.priority === p
                                      ? "bg-[#142B49] text-white border-[#142B49]"
                                      : "bg-white text-[#172B4D] border-slate-200 hover:bg-slate-50"
                                  } ${disabledCls}`}
                                >
                                  {p}
                                </button>
                              ))}
                            </div>
                          )}

                          {/* Request Info */}
                          <div className="flex flex-col sm:flex-row gap-2">
                            <input
                              type="text"
                              value={infoQuestion}
                              onChange={(e) => setDraft(gid, "info", e.target.value)}
                              placeholder="Ask citizen for missing details..."
                              className="flex-1 rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs"
                            />
                            <button
                              type="button"
                              disabled={busyAction || !hasValidInfoQuestion}
                              onClick={() =>
                                void runComplaintAction(
                                  gid,
                                  "REQUEST_INFO",
                                  { question: infoQuestion.trim() },
                                  "info"
                                )
                              }
                              className={`px-3 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold ${disabledCls}`}
                            >
                              Request Info
                            </button>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Immediate Notes & Activity History */}
                    <div className="bg-white rounded-xl border border-[#E2E8F0] p-3.5 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-[#142B49]">
                          Recent Notes &amp; Activity ({detail.auditEvents.length})
                        </span>
                        <button
                          type="button"
                          onClick={() => setDetailTab("audit")}
                          className="text-[11px] font-semibold text-[#2563EB] hover:underline"
                        >
                          View Full Audit →
                        </button>
                      </div>
                      {detail.auditEvents.length > 0 ? (
                        <div className="space-y-1.5">
                          {detail.auditEvents.slice(0, 3).map((ev) => (
                            <div
                              key={ev.event_id}
                              className="rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] px-3 py-2 text-xs"
                            >
                              <div className="flex items-center justify-between gap-2 text-[11px] text-[#64748B]">
                                <span className="font-semibold text-[#142B49]">
                                  {ev.actor_name} • {ev.action}
                                </span>
                                <span className="tabular-nums">{ev.created_at.slice(0, 16).replace("T", " ")}</span>
                              </div>
                              <p className="text-[#334155] mt-0.5">{ev.explanation}</p>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="text-xs text-[#64748B]">No notes or activity recorded yet.</p>
                      )}
                    </div>
                  </div>
                  );
                })()}

                {detailTab === "audit" && (
                <>
                {/* Incident Grouping */}
      <div className="px-5 py-4 border-t border-[#F1F5F9] space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm font-semibold text-[#172B4D] flex items-center gap-1.5">
            <Layers className="w-4 h-4 text-[#142B49]" />
            Incident Grouping &amp; Cross-Language Linking
          </span>
          {detail.incident ? (
            <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-900 border border-emerald-200 text-[11px] font-semibold">
              Confirmed Group: {detail.incident.incident_id} ({detail.incident.complaint_count} related reports)
            </span>
          ) : detail.grievance.incident_match_status === "POSSIBLE_MATCH" ? (
            <span className="px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-900 border border-amber-200 text-[11px] font-semibold">
              Possible Match Awaiting Review
            </span>
          ) : (
            <span className="px-2.5 py-0.5 rounded-full bg-[#F8FAFC] text-[#64748B] border border-[#E2E8F0] text-[11px] font-semibold">
              Standalone Report
            </span>
          )}
        </div>

        {detail.grievance.incident_match_evidence.length > 0 && (
          <ul className="list-disc pl-5 text-xs text-[#334155] space-y-0.5">
            {detail.grievance.incident_match_evidence.map((ev, i) => (
              <li key={i}>{ev}</li>
            ))}
          </ul>
        )}

        {detail.incidentMembers.length > 0 && (() => {
          const INC_PAGE_SIZE = 5;
          const totalIncPages = Math.max(1, Math.ceil(detail.incidentMembers.length / INC_PAGE_SIZE));
          const safeIncPage = Math.min(incidentPage, totalIncPages);
          const visibleMembers = detail.incidentMembers.slice(
            (safeIncPage - 1) * INC_PAGE_SIZE,
            safeIncPage * INC_PAGE_SIZE
          );
          return (
            <div className="space-y-2 pt-1">
              <div className="border border-[#E2E8F0] rounded-[10px] divide-y divide-[#F1F5F9] overflow-hidden">
                {visibleMembers.map((mem) => (
                  <button
                    key={mem.grievance_id}
                    type="button"
                    onClick={() => {
                      setIncidentPage(1);
                      onSelectId(mem.grievance_id);
                    }}
                    className="w-full text-left px-3 py-2 bg-white hover:bg-[#F8FAFC] flex items-center justify-between gap-3 text-xs transition"
                  >
                    <div className="min-w-0 flex items-center gap-2">
                      <span className="font-semibold text-[#142B49] tabular-nums shrink-0">
                        {mem.grievance_id}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-[#F8FAFC] border border-[#E2E8F0] text-[10px] font-semibold uppercase text-[#64748B] shrink-0">
                        {mem.language}
                      </span>
                      <span className="text-[#334155] truncate">{mem.complaint_text}</span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <StatusBadge status={mem.status} />
                      <span className="text-[11px] font-semibold text-[#142B49] hidden sm:inline">View</span>
                    </div>
                  </button>
                ))}
              </div>
              {totalIncPages > 1 && (
                <div className="flex items-center justify-between text-[11px] text-[#64748B]">
                  <span className="tabular-nums">
                    Showing {(safeIncPage - 1) * INC_PAGE_SIZE + 1}–
                    {Math.min(safeIncPage * INC_PAGE_SIZE, detail.incidentMembers.length)} of{" "}
                    {detail.incidentMembers.length} related complaints
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={safeIncPage <= 1}
                      onClick={() => setIncidentPage((p) => Math.max(1, p - 1))}
                      className="h-7 px-2 rounded border border-[#E2E8F0] bg-white text-[#142B49] font-semibold disabled:opacity-40"
                    >
                      Prev
                    </button>
                    <button
                      type="button"
                      disabled={safeIncPage >= totalIncPages}
                      onClick={() => setIncidentPage((p) => Math.min(totalIncPages, p + 1))}
                      className="h-7 px-2 rounded border border-[#E2E8F0] bg-white text-[#142B49] font-semibold disabled:opacity-40"
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })()}
      </div>

      {/* Collapsed Technical Details */}
      <div className="px-5 py-3.5 border-t border-[#F1F5F9] space-y-3">
        <button
          type="button"
          onClick={() => setShowAiTechDetails((v) => !v)}
          className="w-full flex items-center justify-between text-sm font-semibold text-[#172B4D] hover:text-[#142B49]"
        >
          <span className="flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-[#142B49]" />
            Technical details ({detail.agentRuns.length} agent steps • SLA {detail.grievance.sla_risk_level})
          </span>
          {showAiTechDetails ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>

        {showAiTechDetails && (
          <div className="pt-3 border-t border-[#F1F5F9] space-y-4">
            <div className="rounded-[10px] border border-[#E2E8F0] p-3.5 space-y-2 bg-[#F8FAFC]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#142B49] flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-amber-700" />
                  SLA Delay Risk Estimate (Not a Verified Fact)
                </span>
                <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-white border border-[#E2E8F0]">
                  {detail.grievance.sla_risk_level} ({Math.round(detail.grievance.sla_risk_score * 100)}%)
                </span>
              </div>
              <ul className="list-disc pl-5 text-xs text-[#334155] space-y-0.5">
                {(detail.grievance.sla_risk_factors.length > 0
                  ? detail.grievance.sla_risk_factors
                  : [`Estimate: Configured SLA is ${detail.grievance.sla_days} day(s).`]
                ).map((rf, idx) => (
                  <li key={idx}>{rf}</li>
                ))}
              </ul>
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#142B49]">
                  Agentic AI Triage Workflow ({detail.agentRuns.length} steps)
                </span>
                <div className="flex items-center gap-2">
                  {detail.traceInfo && (
                    <a
                      href={detail.traceInfo.externalUrl || detail.traceInfo.localUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 text-[#142B49] border border-[#E2E8F0] text-[11px] font-semibold hover:bg-slate-200"
                    >
                      Trace: {detail.traceInfo.traceId}
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={onRerunAgents}
                    className="px-2.5 py-1 rounded-lg bg-[#142B49] hover:bg-[#1D3B63] text-white text-[11px] font-semibold disabled:opacity-50"
                  >
                    {detail.agentRuns.length > 0 ? "Re-run 6 Agents" : "Run 6-Agent Pipeline"}
                  </button>
                </div>
              </div>
              <AgentPipelineVisualizer
                agentRuns={detail.agentRuns}
                traceId={detail.traceInfo?.traceId}
                routingMode={detail.grievance.routing_mode}
                sensitive={detail.grievance.sensitive}
              />
            </div>

            {(detail.workOrders.length > 0 || detail.notifications.length > 0) && (
              <div className="space-y-2">
                <div className="text-xs font-semibold text-[#142B49]">Mock Backend Actions (Synthetic Demo)</div>
                {detail.workOrders.map((wo) => (
                  <div key={wo.work_order_id} className="text-xs p-2 rounded-[10px] bg-[#F1F5F9] border border-[#E2E8F0]">
                    <strong>{wo.work_order_id}</strong> • {wo.title} ({wo.status})
                  </div>
                ))}
                {detail.notifications.map((n) => (
                  <div key={n.notification_id} className="text-xs p-2 rounded-[10px] bg-[#F8FAFC] border border-[#E2E8F0]">
                    <strong>{n.notification_id}</strong> ({n.channel}): {n.message}
                  </div>
                ))}
              </div>
            )}

            {detail.similarCases.length > 0 && (
              <div className="space-y-2">
                <div className="text-xs font-semibold text-[#142B49] flex items-center gap-1.5">
                  <Building2 className="w-4 h-4" />
                  Case Memory (RAG Supporting Evidence)
                </div>
                {detail.similarCases.map((sc) => (
                  <button
                    key={sc.grievance_id}
                    type="button"
                    onClick={() => onSelectId(sc.grievance_id)}
                    className="w-full text-left text-xs p-2.5 rounded-[10px] bg-[#F8FAFC] border border-[#E2E8F0] flex items-center justify-between gap-2"
                  >
                    <span className="truncate">
                      <strong>{sc.grievance_id}</strong>: {sc.complaint_text}
                    </span>
                    <StatusBadge status={sc.status} />
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Readable Audit Timeline */}
      <div className="px-5 py-4 border-t border-[#F1F5F9]">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="text-sm font-semibold text-[#172B4D]">
            Audit Timeline ({detail.auditEvents.length})
          </div>
          {detail.auditEvents.length > 5 && (
            <button
              type="button"
              onClick={() => setShowAllAudit((v) => !v)}
              className="text-xs font-semibold text-[#142B49] hover:underline"
            >
              {showAllAudit ? "Show recent 5" : `Show all ${detail.auditEvents.length}`}
            </button>
          )}
        </div>
        <div className="space-y-2.5">
          {(showAllAudit ? detail.auditEvents : detail.auditEvents.slice(0, 5)).map((ev) => (
            <div key={ev.event_id} className="text-xs border-l-2 border-[#142B49] pl-3 py-0.5">
              <div className="font-semibold text-[#172B4D]">
                {ev.action} • {ev.actor_name} ({ev.actor_role})
              </div>
              <div className="text-[#334155] mt-0.5">{ev.explanation}</div>
              <div className="text-[11px] text-[#64748B] mt-0.5">
                {new Date(ev.created_at).toLocaleString()}
              </div>
            </div>
          ))}
        </div>
      </div>
    </>
    )}
    </div>
    </div>
  )
}
          </div >
          )}
        </div >
            </div>
      )}

      {/* Complaint Detail Slide-Over Drawer for Incident Groups */}
      {drawerOpen && isIncidentView && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/45"
          role="dialog"
          aria-modal="true"
          aria-label="Complaint Detail Drawer"
          onClick={() => setDrawerOpen(false)}
        >
          <div
            className="w-full max-w-2xl h-full bg-white shadow-2xl border-l border-[#E2E8F0] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Fixed Drawer Header */}
            <div className="px-5 py-4 bg-[#F8FAFC] border-b border-[#E2E8F0] flex items-start justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-bold text-[#142B49] tabular-nums">
                    {detail?.grievance.grievance_id ?? selectedId ?? "Loading..."}
                  </span>
                  {detail && <PriorityBadge priority={detail.grievance.priority} />}
                  {detail && <StatusBadge status={detail.grievance.status} />}
                </div>
                {detail && (
                  <p className="text-xs text-[#64748B] mt-1 truncate">
                    {detail.grievance.category} — {detail.grievance.subcategory}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close complaint drawer"
                className="p-1.5 rounded-lg border border-[#E2E8F0] bg-white text-[#64748B] hover:text-[#172B4D] shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Independently Scrollable Drawer Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
              {loadingDetail || !detail ? (
                <div className="py-12 text-center text-[#64748B]">Loading latest complaint data...</div>
              ) : (
                <>
                  {actionMsg && (
                    <div
                      className={`p-3 rounded-xl border ${
                        actionMsg.type === "ok"
                          ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                          : "bg-rose-50 border-rose-200 text-rose-900"
                      }`}
                    >
                      {actionMsg.text}
                    </div>
                  )}

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 bg-[#F8FAFC] rounded-xl border border-[#E2E8F0] p-3.5">
                    <div>
                      <div className="text-[10px] font-semibold uppercase text-[#64748B]">Department</div>
                      <div className="font-semibold text-[#172B4D] mt-0.5">
                        {detail.grievance.department_name || detail.grievance.department_id}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] font-semibold uppercase text-[#64748B]">Location</div>
                      <div className="font-semibold text-[#172B4D] mt-0.5">
                        {detail.grievance.broad_location_locality}, {detail.grievance.broad_location_taluka}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] font-semibold uppercase text-[#64748B]">Submitted</div>
                      <div className="font-semibold text-[#172B4D] mt-0.5 tabular-nums">
                        {detail.grievance.submission_date} ({detail.grievance.sla_days}d SLA)
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] font-semibold uppercase text-[#64748B]">Citizen</div>
                      <div className="font-semibold text-[#172B4D] mt-0.5">
                        {detail.grievance.identity_hiding
                          ? "Identity Protected"
                          : detail.grievance.citizen_name || "Citizen"}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] font-semibold uppercase text-[#64748B]">SLA Risk</div>
                      <div className="font-semibold text-[#172B4D] mt-0.5">{detail.grievance.sla_risk_level}</div>
                    </div>
                    <div>
                      <div className="text-[10px] font-semibold uppercase text-[#64748B]">Incident</div>
                      <div className="font-semibold text-[#142B49] mt-0.5">
                        {detail.grievance.incident_id ?? "Unlinked"}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="font-bold text-[#142B49]">Citizen Complaint Text</div>
                    <div className="p-3.5 rounded-xl border border-[#E2E8F0] bg-white text-[#172B4D] leading-relaxed">
                      {detail.grievance.complaint_text}
                    </div>
                  </div>

                  {detail.grievance.ai_summary && (
                    <div className="space-y-1.5">
                      <div className="font-bold text-[#142B49]">AI Triage Summary</div>
                      <div className="p-3.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-[#334155]">
                        {detail.grievance.ai_summary}
                      </div>
                    </div>
                  )}

                  {/* Workflow Actions */}
                  {(() => {
                    const drawerGid = detail.grievance.grievance_id;
                    const drawerNote = getDraft(drawerGid, "drawer");
                    const hasDrawerNote = drawerNote.trim().length > 0;
                    return (
                  <div className="space-y-2.5 pt-2 border-t border-[#F1F5F9]">
                    <div className="font-bold text-[#142B49]">Administrative Actions</div>
                    <textarea
                      rows={2}
                      value={drawerNote}
                      onChange={(e) => setDraft(drawerGid, "drawer", e.target.value)}
                      placeholder="Required for Request Info / Resolve: enter note or resolution summary..."
                      className="w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-xs text-[#172B4D]"
                    />
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={() =>
                          void runComplaintAction(
                            drawerGid,
                            "ACCEPT_CASE",
                            { note: drawerNote.trim() || "Accepted from Incident Groups drawer" },
                            "drawer"
                          )
                        }
                        className="px-3 py-1.5 rounded-lg bg-[#142B49] text-white font-semibold hover:bg-[#1D3B63] disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed"
                      >
                        Move to In Progress
                      </button>
                      <button
                        type="button"
                        disabled={busyAction || !hasDrawerNote}
                        onClick={() =>
                          void runComplaintAction(
                            drawerGid,
                            "REQUEST_INFO",
                            { question: drawerNote.trim() },
                            "drawer"
                          )
                        }
                        className="px-3 py-1.5 rounded-lg border border-[#E2E8F0] bg-white text-[#142B49] font-semibold hover:bg-[#F8FAFC] disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed"
                      >
                        Request Info
                      </button>
                      <button
                        type="button"
                        disabled={busyAction || detail.grievance.sensitive || !hasDrawerNote}
                        onClick={() =>
                          void runComplaintAction(
                            drawerGid,
                            "RESOLVE",
                            { resolutionText: drawerNote.trim(), note: drawerNote.trim() },
                            "drawer"
                          )
                        }
                        className="px-3 py-1.5 rounded-lg bg-emerald-700 text-white font-semibold hover:bg-emerald-800 disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed"
                      >
                        Resolve
                      </button>
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={() =>
                          void runComplaintAction(
                            drawerGid,
                            "QUARANTINE_SPAM",
                            { note: drawerNote.trim() || "Flagged for quarantine review." },
                            "drawer"
                          )
                        }
                        className="px-3 py-1.5 rounded-lg border border-amber-300 bg-amber-50 text-amber-900 font-semibold hover:bg-amber-100 disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed"
                      >
                        Quarantine
                      </button>
                    </div>
                  </div>
                    );
                  })()}

                  {/* Recent Audit Trail */}
                  <div className="space-y-2 pt-2 border-t border-[#F1F5F9]">
                    <div className="font-bold text-[#142B49]">
                      Recent Audit Events ({detail.auditEvents.length})
                    </div>
                    <div className="space-y-1.5">
                      {detail.auditEvents.slice(0, 6).map((ev) => (
                        <div
                          key={ev.event_id}
                          className="p-2.5 rounded-lg border border-[#F1F5F9] bg-[#F8FAFC] flex items-start justify-between gap-2"
                        >
                          <div>
                            <div className="font-semibold text-[#172B4D]">
                              {ev.action} ({ev.actor_role})
                            </div>
                            <div className="text-[11px] text-[#64748B]">{ev.explanation}</div>
                          </div>
                          <span className="text-[10px] text-[#64748B] shrink-0 tabular-nums">
                            {ev.created_at.slice(0, 10)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* Fixed Drawer Footer */}
            <div className="px-5 py-3 bg-[#F8FAFC] border-t border-[#E2E8F0] flex items-center justify-between gap-2 shrink-0">
              {detail ? (
                <button
                  type="button"
                  onClick={() => {
                    setDrawerOpen(false);
                    onSelectId(detail.grievance.grievance_id);
                    onChangeFilters({ groupingFilter: "ALL", page: 1 });
                  }}
                  className="px-3 py-1.5 rounded-lg border border-[#E2E8F0] bg-white text-xs font-semibold text-[#142B49] hover:bg-[#F1F5F9]"
                >
                  Open in Full Queue
                </button>
              ) : (
                <span />
              )}
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="px-4 py-1.5 rounded-lg bg-[#142B49] text-white text-xs font-semibold hover:bg-[#1D3B63]"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
