"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { ChevronDown, ChevronUp, ExternalLink, Sparkles } from "lucide-react";
import type { AdminAnalyticsData } from "@/components/AdminConsole";

const AdminConsole = dynamic(
  () => import("@/components/AdminConsole").then((m) => m.AdminConsole),
  { ssr: false, loading: () => <div className="h-64 rounded-2xl bg-white border border-[#E2E8F0] animate-pulse" /> }
);
const DepartmentMapView = dynamic(
  () => import("@/components/DepartmentMapView").then((m) => m.DepartmentMapView),
  { ssr: false, loading: () => <div className="h-72 rounded-2xl bg-white border border-[#E2E8F0] animate-pulse" /> }
);
const DepartmentTeamPanel = dynamic(
  () => import("@/components/DepartmentTeamPanel").then((m) => m.DepartmentTeamPanel),
  { ssr: false, loading: () => <div className="h-72 rounded-2xl bg-white border border-slate-200 animate-pulse" /> }
);
const DepartmentGrievanceOfficersPanel = dynamic(
  () =>
    import("@/components/DepartmentGrievanceOfficersPanel").then(
      (m) => m.DepartmentGrievanceOfficersPanel
    ),
  { ssr: false, loading: () => <div className="h-72 rounded-2xl bg-white border border-slate-200 animate-pulse" /> }
);
const ActiveSessionsPageView = dynamic(
  () => import("@/components/profile/ActiveSessionsPageView").then((m) => m.ActiveSessionsPageView),
  { ssr: false, loading: () => <div className="h-64 rounded-2xl bg-white border border-slate-200 animate-pulse" /> }
);
const StaffAnalyticsPanel = dynamic(
  () => import("@/components/StaffAnalyticsPanel").then((m) => m.StaffAnalyticsPanel),
  { ssr: false, loading: () => <div className="h-72 rounded-2xl bg-white border border-slate-200 animate-pulse" /> }
);
const StaffReportsPanel = dynamic(
  () => import("@/components/StaffReportsPanel").then((m) => m.StaffReportsPanel),
  { ssr: false, loading: () => <div className="h-72 rounded-2xl bg-white border border-slate-200 animate-pulse" /> }
);
import { AppShell } from "@/components/AppShell";
const CommsPortalPanel = dynamic(
  () => import("@/components/CommsPortalPanel").then((m) => m.CommsPortalPanel),
  { ssr: false, loading: () => <div className="h-64 rounded-2xl bg-white border border-[#E2E8F0] animate-pulse" /> }
);
import { PriorityBadge, PolicyFlagBadge } from "@/components/Badges";
import { RoleDashboard } from "@/components/RoleDashboards";
import { StaffWorkbench, type DetailResponse, type QueueResponse } from "@/components/StaffWorkbench";
import { cachedFetchJson, invalidateClientCache, useDebouncedValue } from "@/lib/client-cache";
import type { EvalSuiteReport } from "@/lib/eval-runner";
import type { IncidentClusterSummary } from "@/lib/grievance-service";
import type { StaffNavSection } from "@/lib/navigation";
import type {
  CategoryRecord,
  DepartmentRecord,
  SessionContext,
  UserAccountRecord,
} from "@/lib/types";

export default function StaffPortalPage() {
  const [navView, setNavView] = useState<StaffNavSection>("dashboard");
  const [adminTab, setAdminTab] = useState<"overview" | "assignments" | "ai_quality" | "activity">("overview");
  const [accounts, setAccounts] = useState<UserAccountRecord[]>([]);
  const [session, setSession] = useState<SessionContext>({
    userId: "USR-OFF-D001",
    role: "DEPT_OFFICER",
    actorName: "Meera Joshi — PWD Dept Officer",
    departmentId: "D001",
    categoryId: null,
    departmentIds: ["D001"],
    categoryIds: [],
  });
  const [departments, setDepartments] = useState<DepartmentRecord[]>([]);
  const [categories, setCategories] = useState<CategoryRecord[]>([]);
  const [talukas, setTalukas] = useState<string[]>([]);

  // Admin state
  const [adminAnalytics, setAdminAnalytics] = useState<AdminAnalyticsData | null>(null);
  const [evalMeta, setEvalMeta] = useState<{
    version: string;
    suiteName: string;
    totalCases: number;
    byLanguage: Record<string, number>;
  } | null>(null);
  const [evalReport, setEvalReport] = useState<EvalSuiteReport | null>(null);
  const [evalRunning, setEvalRunning] = useState(false);
  const [evalError, setEvalError] = useState<string | null>(null);

  // Queue & Detail state
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [deptFilter, setDeptFilter] = useState("ALL");
  const [catFilter, setCatFilter] = useState("ALL");
  const [priorityFilter, setPriorityFilter] = useState("ALL");
  const [slaRiskFilter, setSlaRiskFilter] = useState("ALL");
  const [talukaFilter, setTalukaFilter] = useState("ALL");
  const [languageFilter, setLanguageFilter] = useState("ALL");
  const [groupingFilter, setGroupingFilter] = useState<
    "ALL" | "INDIVIDUAL" | "CONFIRMED_GROUPS" | "POSSIBLE_MATCHES"
  >("ALL");
  const [wrongRoutedOnly, setWrongRoutedOnly] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const debouncedSearchQuery = useDebouncedValue(searchQuery, 280);
  const [navbarSearch, setNavbarSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);

  const [queueData, setQueueData] = useState<QueueResponse | null>(null);
  const [clusterData, setClusterData] = useState<{
    clusters: IncidentClusterSummary[];
    total: number;
    page: number;
    pageSize: number;
  } | null>(null);
  const [selectedClusterKey, setSelectedClusterKey] = useState<string | null>(null);
  const [loadingQueue, setLoadingQueue] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [autoOpenWorkspace, setAutoOpenWorkspace] = useState(false);
  const [detail, setDetail] = useState<DetailResponse | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [actionMsg, setActionMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [showDemoTools, setShowDemoTools] = useState(false);
  const [booting, setBooting] = useState(true);
  const lastQueueUrlRef = useRef<string | null>(null);
  const lastClusterUrlRef = useRef<string | null>(null);

  const [scopeWarning, setScopeWarning] = useState<string | null>(null);

  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const deptParam = urlParams.get("dept")?.toUpperCase() || "";
    const catParam = urlParams.get("cat")?.toUpperCase() || "";
    const idParam = urlParams.get("id")?.toUpperCase() || "";
    const viewParam = urlParams.get("view")?.toLowerCase() || "";
    if (
      viewParam &&
      ["dashboard", "queue", "map", "analytics", "reports", "team", "grievance-officers", "comms", "quarantine", "directory", "admin", "sessions"].includes(
        viewParam
      )
    ) {
      setNavView(viewParam as StaffNavSection);
    }

    cachedFetchJson<{
      departments?: DepartmentRecord[];
      categories?: CategoryRecord[];
      talukas?: string[];
      accounts?: UserAccountRecord[];
      session?: SessionContext;
    }>("/api/meta", 60_000)
      .then((meta) => {
        setDepartments(meta.departments ?? []);
        setCategories(meta.categories ?? []);
        setTalukas(meta.talukas ?? []);
        setAccounts(meta.accounts ?? []);
        const activeSess = meta?.session as SessionContext | undefined;
        if (!activeSess || !activeSess.isAuthenticated) {
          setSession(
            activeSess ?? {
              userId: null,
              role: "CITIZEN",
              actorName: "Guest User",
              departmentId: null,
              categoryId: null,
              departmentIds: [],
              categoryIds: [],
            }
          );
          return;
        }

        setSession(activeSess);

        // Enforce strict department scope without ever silently switching accounts
        if (deptParam) {
          const allowedDepts = activeSess.departmentIds ?? [];
          if (activeSess.role === "ADMIN" || activeSess.isSupervisory) {
            setNavView("queue");
            setDeptFilter(deptParam);
          } else if (activeSess.role === "DEPT_OFFICER" && allowedDepts.includes(deptParam)) {
            setNavView("queue");
            setDeptFilter(deptParam);
          } else {
            setScopeWarning(
              `Access denied for department ${deptParam}. Showing only your authorized scope.`
            );
            if (activeSess.role === "DEPT_OFFICER" && allowedDepts[0]) {
              setDeptFilter(allowedDepts[0]);
            }
          }
        } else {
          if (catParam) {
            const allowedCats = activeSess.categoryIds ?? [];
            if (activeSess.role !== "CATEGORY_OFFICER" || allowedCats.includes(catParam)) {
              setCatFilter(catParam);
            } else {
              setScopeWarning(`Access denied for category ${catParam}.`);
            }
          }
          if (activeSess.role === "DEPT_OFFICER" && activeSess.departmentIds?.[0]) {
            setDeptFilter(activeSess.departmentIds[0]);
          }
        }

        if (idParam) {
          setNavView("queue");
          setSelectedId(idParam);
        } else if (viewParam === "team" && activeSess.role !== "CATEGORY_OFFICER") {
          setNavView("team");
        } else if (viewParam === "grievance-officers" && activeSess.role === "DEPT_OFFICER") {
          setNavView("grievance-officers");
        }
      })
      .finally(() => setBooting(false));
  }, []);

  const loadAdminAnalytics = useCallback(async () => {
    if (session.role !== "ADMIN") return;
    const data = await cachedFetchJson<AdminAnalyticsData>("/api/admin/analytics", 30_000).catch(() => null);
    if (data) setAdminAnalytics(data);
  }, [session.role]);

  const loadAdminEval = useCallback(async () => {
    if (session.role !== "ADMIN") return;
    setEvalError(null);
    const res = await fetch("/api/admin/eval");
    if (res.ok) {
      invalidateClientCache();
      const data = await res.json();
      setEvalMeta(data.meta);
      setEvalReport(data.report);
    } else {
      const err = await res.json().catch(() => ({}));
      setEvalError(err.error ?? "Failed to load evaluation center.");
    }
  }, [session.role]);

  const runAdminEval = async () => {
    if (session.role !== "ADMIN") return;
    setEvalRunning(true);
    setEvalError(null);
    try {
      const res = await fetch("/api/admin/eval", { method: "POST" });
      const data = await res.json();
      if (res.ok) {
        setEvalMeta(data.meta);
        setEvalReport(data.report);
      } else {
        setEvalError(data.error ?? "Evaluation run failed.");
      }
    } catch {
      setEvalError("Network error while running evaluation.");
    } finally {
      setEvalRunning(false);
    }
  };

  useEffect(() => {
    if (session.role === "ADMIN" && (navView === "admin" || navView === "dashboard")) {
      loadAdminAnalytics();
      if (navView === "admin") {
        loadAdminEval();
      }
    }
  }, [navView, session.role, loadAdminAnalytics, loadAdminEval]);

  const isQuarantineView = navView === "quarantine";
  const loadQueue = useCallback(async () => {
    if (session.role === "CITIZEN") return;
    const params = new URLSearchParams();
    params.set("page", String(page));
    params.set("pageSize", String(pageSize));
    params.set("quarantined", isQuarantineView ? "true" : "false");
    if (statusFilter !== "ALL") params.set("status", statusFilter);
    if (deptFilter !== "ALL") params.set("departmentId", deptFilter);
    if (catFilter !== "ALL") params.set("categoryId", catFilter);
    if (priorityFilter !== "ALL") params.set("priority", priorityFilter);
    if (slaRiskFilter !== "ALL") params.set("slaRisk", slaRiskFilter);
    if (talukaFilter !== "ALL") params.set("taluka", talukaFilter);
    if (languageFilter !== "ALL") params.set("language", languageFilter);
    if (groupingFilter !== "ALL") params.set("groupingFilter", groupingFilter);
    if (wrongRoutedOnly) params.set("wrongRoutedOnly", "true");
    if (debouncedSearchQuery.trim()) params.set("search", debouncedSearchQuery.trim());
    const url = `/api/grievances?${params.toString()}`;
    lastQueueUrlRef.current = url;

    if (!queueData || isQuarantineView !== (queueData.items[0]?.is_quarantined ?? false)) {
      setLoadingQueue(true);
    }
    try {
      const data = await cachedFetchJson<QueueResponse>(url, 30_000);
      setQueueData(data);
      setSelectedId((prev) =>
        data.items.some((i) => i.grievance_id === prev)
          ? prev
          : data.items[0]?.grievance_id ?? null
      );
    } catch {
      // Ignore transient/aborted fetches
    } finally {
      setLoadingQueue(false);
    }
  }, [
    session.role,
    isQuarantineView,
    page,
    pageSize,
    statusFilter,
    deptFilter,
    catFilter,
    priorityFilter,
    slaRiskFilter,
    talukaFilter,
    languageFilter,
    groupingFilter,
    wrongRoutedOnly,
    debouncedSearchQuery,
  ]);

  const loadClusters = useCallback(async () => {
    if (session.role === "CITIZEN") return;
    const params = new URLSearchParams();
    params.set("page", String(page));
    params.set("pageSize", String(Math.min(pageSize, 25)));
    if (groupingFilter === "CONFIRMED_GROUPS" || groupingFilter === "POSSIBLE_MATCHES") {
      params.set("groupingFilter", groupingFilter);
    } else {
      params.set("groupingFilter", "ALL");
    }
    if (statusFilter !== "ALL") params.set("status", statusFilter);
    if (priorityFilter !== "ALL") params.set("priority", priorityFilter);
    if (talukaFilter !== "ALL") params.set("taluka", talukaFilter);
    if (languageFilter !== "ALL") params.set("language", languageFilter);
    if (debouncedSearchQuery.trim()) params.set("search", debouncedSearchQuery.trim());
    const url = `/api/incidents?${params.toString()}`;
    lastClusterUrlRef.current = url;

    try {
      const data = await cachedFetchJson<{
        clusters: IncidentClusterSummary[];
        total: number;
        page: number;
        pageSize: number;
      }>(url, 30_000);
      setClusterData(data);
      setSelectedClusterKey((prev) =>
        data.clusters?.some((c: IncidentClusterSummary) => c.clusterKey === prev)
          ? prev
          : data.clusters?.[0]?.clusterKey ?? null
      );
    } catch {
      // Ignore transient errors
    }
  }, [
    session.role,
    page,
    pageSize,
    groupingFilter,
    statusFilter,
    priorityFilter,
    talukaFilter,
    languageFilter,
    debouncedSearchQuery,
  ]);

  useEffect(() => {
    if (session.role === "CATEGORY_OFFICER" && navView === "team") {
      setNavView("dashboard");
    }
    if (session.role !== "DEPT_OFFICER" && navView === "grievance-officers") {
      setNavView("dashboard");
    }
  }, [session.role, navView]);

  useEffect(() => {
    if (booting) return;
    if (navView === "dashboard" || navView === "queue" || navView === "quarantine") {
      const params = new URLSearchParams();
      params.set("page", String(page));
      params.set("pageSize", String(pageSize));
      params.set("quarantined", isQuarantineView ? "true" : "false");
      if (statusFilter !== "ALL") params.set("status", statusFilter);
      if (deptFilter !== "ALL") params.set("departmentId", deptFilter);
      if (catFilter !== "ALL") params.set("categoryId", catFilter);
      if (priorityFilter !== "ALL") params.set("priority", priorityFilter);
      if (slaRiskFilter !== "ALL") params.set("slaRisk", slaRiskFilter);
      if (talukaFilter !== "ALL") params.set("taluka", talukaFilter);
      if (languageFilter !== "ALL") params.set("language", languageFilter);
      if (groupingFilter !== "ALL") params.set("groupingFilter", groupingFilter);
      if (wrongRoutedOnly) params.set("wrongRoutedOnly", "true");
      if (debouncedSearchQuery.trim()) params.set("search", debouncedSearchQuery.trim());
      const nextUrl = `/api/grievances?${params.toString()}`;
      if (lastQueueUrlRef.current !== nextUrl) {
        void loadQueue();
      }
    }
    if (
      navView === "dashboard" ||
      (navView === "queue" &&
        (groupingFilter === "CONFIRMED_GROUPS" || groupingFilter === "POSSIBLE_MATCHES"))
    ) {
      const cParams = new URLSearchParams();
      cParams.set("page", String(page));
      cParams.set("pageSize", String(Math.min(pageSize, 25)));
      cParams.set(
        "groupingFilter",
        groupingFilter === "CONFIRMED_GROUPS" || groupingFilter === "POSSIBLE_MATCHES"
          ? groupingFilter
          : "ALL"
      );
      if (statusFilter !== "ALL") cParams.set("status", statusFilter);
      if (priorityFilter !== "ALL") cParams.set("priority", priorityFilter);
      if (talukaFilter !== "ALL") cParams.set("taluka", talukaFilter);
      if (languageFilter !== "ALL") cParams.set("language", languageFilter);
      if (debouncedSearchQuery.trim()) cParams.set("search", debouncedSearchQuery.trim());
      const nextClusterUrl = `/api/incidents?${cParams.toString()}`;
      if (lastClusterUrlRef.current !== nextClusterUrl) {
        void loadClusters();
      }
    }
  }, [
    booting,
    navView,
    isQuarantineView,
    page,
    pageSize,
    statusFilter,
    deptFilter,
    catFilter,
    priorityFilter,
    slaRiskFilter,
    talukaFilter,
    languageFilter,
    groupingFilter,
    wrongRoutedOnly,
    debouncedSearchQuery,
    loadQueue,
    loadClusters,
  ]);

  async function reviewPossibleMatch(candidateId: string, decision: "CONFIRM" | "SEPARATE") {
    setBusyAction(true);
    setActionMsg(null);
    try {
      const res = await fetch("/api/incidents", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ candidateGrievanceId: candidateId, decision }),
      });
      const data = await res.json();
      if (!res.ok) {
        setActionMsg({ type: "err", text: data.error ?? "Unable to review incident match." });
      } else {
        setActionMsg({
          type: "ok",
          text:
            decision === "CONFIRM"
              ? `Confirmed incident link (${data.incidentId}). Individual Grievance IDs preserved.`
              : `Kept ${candidateId} as a separate report.`,
        });
        await Promise.all([loadClusters(), loadQueue()]);
      }
    } finally {
      setBusyAction(false);
    }
  }

  useEffect(() => {
    if (!selectedId || session.role === "CITIZEN" || (navView !== "queue" && navView !== "quarantine")) {
      if (!selectedId || session.role === "CITIZEN") {
        setDetail(null);
      }
      return;
    }
    const controller = new AbortController();
    setLoadingDetail(true);
    setActionMsg(null);
    cachedFetchJson<DetailResponse>(
      `/api/grievances/${encodeURIComponent(selectedId)}`,
      20_000,
      controller.signal
    )
      .then((data) => {
        if (!controller.signal.aborted) setDetail(data);
      })
      .catch((err) => {
        if ((err as { name?: string })?.name !== "AbortError") {
          setActionMsg({ type: "err", text: "Unable to load complaint details." });
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingDetail(false);
      });
    return () => controller.abort();
  }, [selectedId, session.role, navView]);

  async function switchAccount(_userId: string) {
    const { performClientLogout } = await import("@/lib/logout-client");
    await performClientLogout({ redirectTo: "/" });
  }

  async function runAction(action: string, extra?: Record<string, unknown>): Promise<boolean> {
    if (!detail) return false;
    setBusyAction(true);
    setActionMsg(null);
    try {
      const res = await fetch(
        `/api/grievances/${encodeURIComponent(detail.grievance.grievance_id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action, ...extra }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setActionMsg({ type: "err", text: data.error ?? "Action denied." });
        return false;
      } else {
        invalidateClientCache("/api/grievances");
        const nextStatus = data.grievance?.status ?? detail.grievance.status;
        setActionMsg({ type: "ok", text: `Action '${action}' recorded (${nextStatus}).` });
        if (data.grievance) {
          setDetail(data as DetailResponse);
        }
        await loadQueue();
        return true;
      }
    } catch {
      setActionMsg({ type: "err", text: "Network error while saving complaint action." });
      return false;
    } finally {
      setBusyAction(false);
    }
  }

  async function refreshCurrentCase() {
    invalidateClientCache("/api/grievances");
    await loadQueue();
    if (selectedId) {
      const refreshed = await fetch(
        `/api/grievances/${encodeURIComponent(selectedId)}`,
        { cache: "no-store" }
      );
      if (refreshed.ok) setDetail(await refreshed.json());
    }
  }

  async function runBulkAction(
    grievanceIds: string[],
    action: "ASSIGN_DEPARTMENT" | "SET_PRIORITY" | "SET_STATUS" | "ACCEPT_CASE" | "QUARANTINE_SPAM",
    reason: string,
    extra?: { departmentId?: string; priority?: string; newStatus?: string }
  ) {
    setBusyAction(true);
    setActionMsg(null);
    try {
      const res = await fetch("/api/grievances/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          grievanceIds,
          action,
          reason,
          departmentId: extra?.departmentId,
          priority: extra?.priority,
          newStatus: extra?.newStatus,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setActionMsg({ type: "err", text: data.error ?? "Bulk update failed." });
      } else {
        invalidateClientCache("/api/grievances");
        setActionMsg({
          type: "ok",
          text: `Updated ${data.updatedCount ?? grievanceIds.length} complaint(s) at once.`,
        });
        await loadQueue();
        if (detail && grievanceIds.includes(detail.grievance.grievance_id)) {
          const refreshed = await fetch(
            `/api/grievances/${encodeURIComponent(detail.grievance.grievance_id)}`
          );
          if (refreshed.ok) setDetail(await refreshed.json());
        }
      }
    } finally {
      setBusyAction(false);
    }
  }

  async function launchDemoScenario(
    scenarioId: "ROUTINE_AUTO" | "SENSITIVE_HOLD" | "INCIDENT_SLA_ESCALATION"
  ) {
    setBusyAction(true);
    setActionMsg(null);
    try {
      const res = await fetch("/api/demo/scenarios", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scenarioId }),
      });
      const data = await res.json();
      if (!res.ok) {
        setActionMsg({ type: "err", text: data.error ?? "Failed to launch scenario." });
      } else {
        setNavView("queue");
        setPage(1);
        await loadQueue();
        setSelectedId(data.grievanceId);
        setActionMsg({
          type: "ok",
          text: `Demo scenario '${scenarioId}' ran -> ${data.grievanceId} (Trace: ${data.traceId})`,
        });
      }
    } finally {
      setBusyAction(false);
    }
  }

  async function rerunAgents() {
    if (!detail) return;
    setBusyAction(true);
    setActionMsg(null);
    try {
      const res = await fetch(
        `/api/grievances/${encodeURIComponent(detail.grievance.grievance_id)}/agents`,
        { method: "POST" }
      );
      if (res.ok) {
        setDetail(await res.json());
        await loadQueue();
        setActionMsg({
          type: "ok",
          text: "6-Agent Pipeline completed (idempotency enforced for mock actions).",
        });
      }
    } finally {
      setBusyAction(false);
    }
  }

  const pageTitle =
    navView === "dashboard"
      ? "Role Dashboard"
      : navView === "map"
        ? session.role === "CATEGORY_OFFICER"
          ? "Category Map"
          : "Department Map"
        : navView === "analytics"
          ? "Role Analytics"
          : navView === "reports"
            ? "Reports & Export"
        : navView === "team"
          ? "Department Staff"
          : navView === "grievance-officers"
            ? "Grievance Officers"
          : navView === "comms"
            ? "Requests & Communications"
            : navView === "quarantine"
              ? "Flagged / Spam Review"
              : navView === "directory"
                ? "Department & Category Guide"
                : navView === "admin"
                  ? "Admin Console"
                  : navView === "sessions"
                    ? "Active Sessions"
                    : "Complaint Queue";

  const pageSubtitle =
    navView === "dashboard"
      ? `Operational overview and priority workload for ${session.actorName}.`
      : navView === "map"
        ? session.role === "CATEGORY_OFFICER"
          ? "Regional 2D distribution and taluka hotspots across your assigned categories."
          : "Regional 2D distribution and taluka hotspots across your assigned department."
        : navView === "analytics"
          ? "Role-scoped complaint statistics, SLA performance, and time trends."
          : navView === "reports"
            ? "Generate and export role-scoped reports in CSV, Excel, or PDF."
        : navView === "team"
          ? "Monitor field staff workload, units, and case progress across your department."
          : navView === "grievance-officers"
            ? "View and manage Grievance Officers scoped to your department and jurisdiction."
          : navView === "comms"
            ? "Manage internal departmental requests, clarifications, and announcements."
            : navView === "quarantine"
              ? "Inspect suspected spam holds and enforce human verification decisions."
              : navView === "directory"
                ? "Reference SLA policies, escalation rules, and department scopes."
                : navView === "admin"
                  ? "Administrative system health, assignments, and evaluation quality."
                  : navView === "sessions"
                    ? "Monitor active devices signed into your account and revoke unfamiliar sessions."
                    : "Review, filter, triage, and resolve citizen complaints in your authorized scope.";

  const isDeptScoped =
    session.role === "DEPT_OFFICER" && (session.departmentIds?.length ?? 0) > 0;

  const scopedDepartments = useMemo(() => {
    if (!isDeptScoped) return departments;
    const allowed = new Set(session.departmentIds ?? []);
    return departments.filter((d) => allowed.has(d.department_id));
  }, [isDeptScoped, departments, session.departmentIds]);

  const scopedCategories = useMemo(() => {
    if (!isDeptScoped) return categories;
    const allowed = new Set(session.departmentIds ?? []);
    return categories.filter((c) => allowed.has(c.responsible_department_id));
  }, [isDeptScoped, categories, session.departmentIds]);

  const scopedAccounts = useMemo(() => {
    if (!isDeptScoped) return accounts;
    const allowed = new Set(session.departmentIds ?? []);
    return accounts.filter(
      (a) =>
        a.user_id === session.userId ||
        (a.role === "CATEGORY_OFFICER" && a.departmentIds.some((id) => allowed.has(id)))
    );
  }, [isDeptScoped, accounts, session.userId, session.departmentIds]);

  function handleNavbarSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    const term = navbarSearch.trim();
    setSearchQuery(term);
    if (/^GRV-/i.test(term)) {
      setSelectedId(term.toUpperCase());
    }
    setPage(1);
    setNavView("queue");
  }

  return (
    <AppShell
      title={pageTitle}
      subtitle={pageSubtitle}
      session={session}
      accounts={scopedAccounts}
      departments={departments}
      activeNav={navView}
      quarantinedCount={queueData?.kpi.quarantined}
      loading={booting}
      search={{
        value: navbarSearch,
        onChange: setNavbarSearch,
        onSubmit: handleNavbarSearchSubmit,
        onClear: () => {
          setNavbarSearch("");
          setSearchQuery("");
        },
        placeholder: "Search Grievance ID, locality...",
        ariaLabel: "Search complaints in officer queue",
      }}
      alertCount={(queueData?.kpi.urgentSla ?? 0) + (queueData?.kpi.quarantined ?? 0)}
      alerts={[
        {
          id: "staff-open",
          label: "Open Complaints in Scope",
          count: queueData?.kpi.open ?? 0,
          tone: "blue",
          onClick: () => {
            setStatusFilter("ALL");
            setSlaRiskFilter("ALL");
            setPage(1);
            setNavView("queue");
          },
        },
        {
          id: "staff-sla",
          label: "Urgent SLA Risk Cases",
          count: queueData?.kpi.urgentSla ?? 0,
          tone: "rose",
          onClick: () => {
            setSlaRiskFilter("HIGH");
            setPage(1);
            setNavView("queue");
          },
        },
        {
          id: "staff-quarantine",
          label: "Flagged / Quarantine Holds",
          count: queueData?.kpi.quarantined ?? 0,
          tone: "amber",
          onClick: () => {
            setPage(1);
            setNavView("quarantine");
          },
        },
        {
          id: "staff-comms",
          label: "Requests & Communications",
          tone: "teal",
          onClick: () => setNavView("comms"),
        },
      ]}
      onSelectNav={(nav) => {
        setAutoOpenWorkspace(false);
        setNavView(nav);
        if (nav === "queue" || nav === "quarantine") setPage(1);
      }}
      onSwitchAccount={switchAccount}
    >
      {/* Collapsed Demo Tools (Staff/Demo Contexts Only) */}
      <div className="bg-white rounded-2xl border border-[#E2E8F0] px-4 py-2.5 shadow-sm">
        <button
          type="button"
          onClick={() => setShowDemoTools((v) => !v)}
          className="w-full flex items-center justify-between text-xs font-semibold text-[#142B49]"
        >
          <span className="flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5" />
            Demo tools (Synthetic scenarios &amp; mock routing only)
          </span>
          {showDemoTools ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>
        {showDemoTools && (
          <div className="mt-3 pt-2.5 border-t border-[#F1F5F9] flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busyAction}
              onClick={() => launchDemoScenario("ROUTINE_AUTO")}
              className="px-3 py-1.5 rounded-lg bg-[#142B49] text-white text-xs font-semibold hover:bg-[#1D3B63] disabled:opacity-50"
            >
              1. Routine Auto-Action (C009)
            </button>
            <button
              type="button"
              disabled={busyAction}
              onClick={() => launchDemoScenario("SENSITIVE_HOLD")}
              className="px-3 py-1.5 rounded-lg bg-rose-800 text-white text-xs font-semibold hover:bg-rose-900 disabled:opacity-50"
            >
              2. Sensitive Human Review (C010)
            </button>
            <button
              type="button"
              disabled={busyAction}
              onClick={() => launchDemoScenario("INCIDENT_SLA_ESCALATION")}
              className="px-3 py-1.5 rounded-lg bg-amber-700 text-white text-xs font-semibold hover:bg-amber-800 disabled:opacity-50"
            >
              3. Incident Grouping &amp; SLA Risk (C008)
            </button>
          </div>
        )}
      </div>

      {scopeWarning && (
        <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800 flex items-center justify-between gap-2">
          <span>{scopeWarning}</span>
          <button
            type="button"
            onClick={() => setScopeWarning(null)}
            className="text-rose-700 hover:underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {navView === "dashboard" && (
        <RoleDashboard
          session={session}
          departments={departments}
          kpi={queueData?.kpi ?? null}
          queueItems={queueData?.items ?? []}
          incidentClusters={clusterData?.clusters ?? []}
          adminAnalytics={adminAnalytics}
          busyAction={busyAction}
          onReviewPossibleMatch={reviewPossibleMatch}
          onOpenNav={(nav, nextAdminTab, filter) => {
            if (nextAdminTab) setAdminTab(nextAdminTab);
            if (nav === "queue") {
              setStatusFilter(filter?.statusFilter ?? "ALL");
              setPriorityFilter(filter?.priorityFilter ?? "ALL");
              setSlaRiskFilter(filter?.slaRiskFilter ?? "ALL");
              setGroupingFilter(filter?.groupingFilter ?? "ALL");
              if (filter?.selectedId) {
                setSelectedId(filter.selectedId);
                setAutoOpenWorkspace(true);
              } else {
                setAutoOpenWorkspace(false);
              }
            } else {
              setAutoOpenWorkspace(false);
            }
            setPage(1);
            setNavView(nav);
          }}
        />
      )}

      {(navView === "queue" || navView === "quarantine") && (
        <StaffWorkbench
          mode={navView}
          session={session}
          departments={scopedDepartments}
          categories={scopedCategories}
          talukas={talukas}
          officers={scopedAccounts}
          queueData={queueData}
          loadingQueue={loadingQueue}
          page={page}
          pageSize={pageSize}
          searchQuery={searchQuery}
          statusFilter={statusFilter}
          priorityFilter={priorityFilter}
          slaRiskFilter={slaRiskFilter}
          deptFilter={deptFilter}
          catFilter={catFilter}
          talukaFilter={talukaFilter}
          languageFilter={languageFilter}
          groupingFilter={groupingFilter}
          wrongRoutedOnly={wrongRoutedOnly}
          clusterData={clusterData}
          selectedClusterKey={selectedClusterKey}
          onSelectClusterKey={setSelectedClusterKey}
          onReviewPossibleMatch={reviewPossibleMatch}
          onChangeFilters={(next) => {
            if (next.page !== undefined) setPage(next.page);
            if (next.pageSize !== undefined) setPageSize(next.pageSize);
            if (next.searchQuery !== undefined) setSearchQuery(next.searchQuery);
            if (next.statusFilter !== undefined) setStatusFilter(next.statusFilter);
            if (next.priorityFilter !== undefined) setPriorityFilter(next.priorityFilter);
            if (next.slaRiskFilter !== undefined) setSlaRiskFilter(next.slaRiskFilter);
            if (next.deptFilter !== undefined) setDeptFilter(next.deptFilter);
            if (next.catFilter !== undefined) setCatFilter(next.catFilter);
            if (next.talukaFilter !== undefined) setTalukaFilter(next.talukaFilter);
            if (next.languageFilter !== undefined) setLanguageFilter(next.languageFilter);
            if (next.groupingFilter !== undefined) setGroupingFilter(next.groupingFilter);
            if (next.wrongRoutedOnly !== undefined) setWrongRoutedOnly(next.wrongRoutedOnly);
          }}
          selectedId={selectedId}
          onSelectId={setSelectedId}
          initialWorkspaceOpen={autoOpenWorkspace}
          onRefreshCase={refreshCurrentCase}
          detail={detail}
          loadingDetail={loadingDetail}
          busyAction={busyAction}
          actionMsg={actionMsg}
          onRunAction={runAction}
          onBulkAction={runBulkAction}
          onRerunAgents={rerunAgents}
        />
      )}

      {navView === "map" && (
        <DepartmentMapView
          session={session}
          departments={scopedDepartments}
          categories={scopedCategories}
          onOpenCase={(gid) => {
            setSelectedId(gid);
            setAutoOpenWorkspace(true);
            setNavView("queue");
          }}
        />
      )}

      {navView === "analytics" && (
        <StaffAnalyticsPanel
          session={session}
          departments={scopedDepartments}
          categories={scopedCategories}
          talukas={talukas}
        />
      )}

      {navView === "reports" && (
        <StaffReportsPanel
          session={session}
          departments={scopedDepartments}
          categories={scopedCategories}
          talukas={talukas}
        />
      )}

      {navView === "team" && session.role !== "CATEGORY_OFFICER" && (
        <DepartmentTeamPanel
          session={session}
          departments={scopedDepartments}
          talukas={talukas}
          initialDepartmentId={deptFilter !== "ALL" ? deptFilter : undefined}
          onOpenCase={(gid) => {
            setSelectedId(gid);
            setAutoOpenWorkspace(true);
            setNavView("queue");
          }}
        />
      )}

      {navView === "grievance-officers" && session.role === "DEPT_OFFICER" && (
        <DepartmentGrievanceOfficersPanel session={session} talukas={talukas} />
      )}

      {navView === "comms" && (
        <CommsPortalPanel session={session} accounts={scopedAccounts} />
      )}

      {navView === "sessions" && (
        <ActiveSessionsPageView readOnly={Boolean(session.isSupervisory && session.readOnly)} />
      )}

      {navView === "directory" && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-stretch">
          <div className="min-w-0 h-full bg-white rounded-2xl border border-[#E2E8F0] p-5 shadow-sm">
            <h2 className="font-bold text-base text-[#142B49] mb-3">
              {isDeptScoped
                ? `Department Information (${session.departmentIds?.join(", ")})`
                : `Department Directory (${scopedDepartments.length} Departments — Synthetic Demo)`}
            </h2>
            <div className="space-y-2">
              {scopedDepartments.map((d) => (
                <div key={d.department_id} className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-xs flex items-start justify-between gap-3">
                  <div>
                    <div className="font-bold text-[#172B4D]">
                      {d.department_id} • {d.department_name}
                    </div>
                    <div className="text-[#334155] mt-0.5">{d.service_scope}</div>
                    <div className="text-[#64748B] mt-1">
                      Jurisdiction: {d.jurisdiction_type} | Escalation SLA: {d.escalation_hours ?? 48}h
                    </div>
                    <div className="text-[#64748B] mt-0.5">
                      Demo Channel: {d.contact_email_demo} | {d.mock_webhook_id}
                    </div>
                  </div>
                  {session.role === "ADMIN" ? (
                    <Link
                      href={`/departments/${d.department_id}`}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#D9561F] hover:bg-[#C24916] text-white font-semibold shrink-0"
                    >
                      Open Page
                      <ExternalLink className="w-3 h-3" />
                    </Link>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setDeptFilter(d.department_id);
                        setPage(1);
                        setNavView("queue");
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#D9561F] hover:bg-[#C24916] text-white font-semibold shrink-0 cursor-pointer"
                    >
                      View Dept Queue
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-[#E2E8F0] p-5 shadow-sm">
            <h2 className="font-bold text-base text-[#142B49] mb-3">
              {isDeptScoped
                ? `Department Categories (${scopedCategories.length} in ${session.departmentIds?.join(", ")})`
                : `Category Master (${scopedCategories.length} Categories — Source of Truth)`}
            </h2>
            <div className="space-y-2">
              {scopedCategories.map((c) => (
                <div key={c.category_id} className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[#172B4D]">
                      {c.category_id} • {c.subcategory}
                    </span>
                    <PriorityBadge priority={c.default_priority} />
                  </div>
                  <div className="text-[#334155] mt-0.5">
                    {c.category} → {c.responsible_department_id} ({c.responsible_department}) • SLA {c.sla_days}d
                  </div>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {c.sensitive && <PolicyFlagBadge flag="SENSITIVE_MANDATORY_HUMAN_REVIEW" />}
                    {c.identity_hiding && <PolicyFlagBadge flag="IDENTITY_PROTECTED" />}
                    {!c.auto_resolution_allowed && <PolicyFlagBadge flag="NO_AUTO_CLOSE" />}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {navView === "admin" && session.role === "ADMIN" && (
        <AdminConsole
          adminTab={adminTab}
          onChangeTab={setAdminTab}
          adminAnalytics={adminAnalytics}
          onRefreshAnalytics={loadAdminAnalytics}
          accounts={accounts}
          onAccountsUpdated={setAccounts}
          evalMeta={evalMeta}
          evalReport={evalReport}
          evalRunning={evalRunning}
          evalError={evalError}
          onRunEval={runAdminEval}
        />
      )}
    </AppShell>
  );
}
