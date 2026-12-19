"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Bell,
  Building2,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Clock,
  Download,
  ExternalLink,
  Eye,
  Layers,
  LayoutDashboard,
  LogOut,
  Mail,
  MapPin,
  Menu,
  MessageSquare,
  Search,
  ShieldAlert,
  Sparkles,
  User,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import { AdminConsole } from "@/components/AdminConsole";
import { AdminOverview, type AdminSectionId } from "@/components/AdminOverview";
import { AdminProfilePanel } from "@/components/AdminProfilePanel";
import { CommsPortalPanel } from "@/components/CommsPortalPanel";
import { PolicyFlagBadge, PriorityBadge } from "@/components/Badges";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { DepartmentMapView } from "@/components/DepartmentMapView";
import { OfficerSupervisionPanel } from "@/components/OfficerSupervisionPanel";
import { SlaMonitoringPanel } from "@/components/SlaMonitoringPanel";
import { StaffWorkbench, type DetailResponse, type QueueResponse } from "@/components/StaffWorkbench";
import { UserManagementPanel } from "@/components/UserManagementPanel";
import type { AdminAnalyticsPayload } from "@/lib/admin-service";
import type { EvalSuiteReport } from "@/lib/eval-runner";
import type { IncidentClusterSummary } from "@/lib/grievance-service";
import { type LangCode } from "@/lib/i18n";
import type { CategoryRecord, DepartmentRecord, SessionContext, UserAccountRecord } from "@/lib/types";

const NAV_GROUPS: Array<{
  group: string;
  items: Array<{ id: AdminSectionId; label: Record<LangCode, string>; icon: React.ReactNode }>;
}> = [
    {
      group: "01 · OVERVIEW",
      items: [
        {
          id: "overview",
          label: { en: "Executive Dashboard", hi: "कार्यकारी डैशबोर्ड", mr: "कार्यकारी डॅशबोर्ड" },
          icon: <LayoutDashboard className="w-4 h-4 shrink-0" />,
        },
      ],
    },
    {
      group: "02 · GRIEVANCES",
      items: [
        {
          id: "all_complaints",
          label: { en: "All Complaints", hi: "सभी शिकायतें", mr: "सर्व तक्रारी" },
          icon: <ClipboardList className="w-4 h-4 shrink-0" />,
        },
        {
          id: "incidents",
          label: { en: "Incident Groups", hi: "घटना समूह", mr: "घटना गट" },
          icon: <Layers className="w-4 h-4 shrink-0" />,
        },
        {
          id: "exceptions",
          label: { en: "Review & Exceptions", hi: "समीक्षा और अपवाद", mr: "पुनरावलोकन व अपवाद" },
          icon: <ShieldAlert className="w-4 h-4 shrink-0" />,
        },
      ],
    },
    {
      group: "03 · ORGANIZATION",
      items: [
        {
          id: "users",
          label: { en: "User Management", hi: "नागरिक प्रबंधन", mr: "नागरिक व्यवस्थापन" },
          icon: <Users className="w-4 h-4 shrink-0" />,
        },
        {
          id: "organization",
          label: { en: "Departments & Staff", hi: "विभाग और स्टाफ", mr: "विभाग व कर्मचारी" },
          icon: <Building2 className="w-4 h-4 shrink-0" />,
        },
        {
          id: "supervision",
          label: { en: "Officer Oversight", hi: "अधिकारी पर्यवेक्षण", mr: "अधिकारी देखरेख" },
          icon: <Eye className="w-4 h-4 shrink-0" />,
        },
      ],
    },
    {
      group: "04 · OPERATIONS",
      items: [
        {
          id: "requests",
          label: { en: "Request Inbox", hi: "अनुरोध इनबॉक्स", mr: "विनंती इनबॉक्स" },
          icon: <MessageSquare className="w-4 h-4 shrink-0" />,
        },
        {
          id: "work_orders",
          label: { en: "Work Orders", hi: "कार्य आदेश", mr: "वर्क ऑर्डर" },
          icon: <Bell className="w-4 h-4 shrink-0" />,
        },
        {
          id: "sla",
          label: { en: "SLA & Escalations", hi: "एसएलए निगरानी", mr: "एसएलए देखरेख" },
          icon: <Clock className="w-4 h-4 shrink-0" />,
        },
      ],
    },
    {
      group: "05 · INTELLIGENCE",
      items: [
        {
          id: "regional_map",
          label: { en: "Regional Map", hi: "क्षेत्रीय मानचित्र", mr: "प्रादेशिक नकाशा" },
          icon: <MapPin className="w-4 h-4 shrink-0" />,
        },
        {
          id: "ai_policy",
          label: { en: "AI & Policy", hi: "एआई और नीति", mr: "एआय व धोरण" },
          icon: <Sparkles className="w-4 h-4 shrink-0" />,
        },
      ],
    },
    {
      group: "06 · SYSTEM",
      items: [
        {
          id: "system_health",
          label: { en: "System Health", hi: "सिस्टम स्वास्थ्य", mr: "सिस्टम आरोग्य" },
          icon: <Sparkles className="w-4 h-4 shrink-0" />,
        },
        {
          id: "audit",
          label: { en: "Audit Logs", hi: "ऑडिट लॉग", mr: "ऑडिट नोंदी" },
          icon: <ShieldAlert className="w-4 h-4 shrink-0" />,
        },
        {
          id: "profile",
          label: { en: "Admin Settings", hi: "एडमिन सेटिंग्स", mr: "प्रशासक सेटिंग्ज" },
          icon: <User className="w-4 h-4 shrink-0" />,
        },
      ],
    },
  ];

export function AdminCommandCenter() {
  const [section, setSection] = useState<AdminSectionId>("overview");
  const [exceptionTab, setExceptionTab] = useState<"human_review" | "disputed" | "quarantined">("human_review");
  const [orgTab, setOrgTab] = useState<"departments" | "assignments">("departments");
  const [aiTab, setAiTab] = useState<"ai_quality" | "categories">("ai_quality");
  const [lang, setLang] = useState<LangCode>("en");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  useEffect(() => {
    if (!mobileOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [mobileOpen]);
  const [booting, setBooting] = useState(true);

  const [session, setSession] = useState<SessionContext | null>(null);
  const [accounts, setAccounts] = useState<UserAccountRecord[]>([]);
  const [departments, setDepartments] = useState<DepartmentRecord[]>([]);
  const [categories, setCategories] = useState<CategoryRecord[]>([]);
  const [talukas, setTalukas] = useState<string[]>([]);

  // Analytics
  const [rangeMonths, setRangeMonths] = useState<"6" | "12" | "all">("12");
  const [analytics, setAnalytics] = useState<AdminAnalyticsPayload | null>(null);
  const [analyticsError, setAnalyticsError] = useState<string | null>(null);

  // Evaluation
  const [evalMeta, setEvalMeta] = useState<{
    version: string;
    suiteName: string;
    totalCases: number;
    byLanguage: Record<string, number>;
  } | null>(null);
  const [evalReport, setEvalReport] = useState<EvalSuiteReport | null>(null);
  const [evalRunning, setEvalRunning] = useState(false);
  const [evalError, setEvalError] = useState<string | null>(null);

  // Queue / Workbench state
  const [globalSearch, setGlobalSearch] = useState("");
  const [globalSearchResults, setGlobalSearchResults] = useState<{
    query: string;
    grievances: Array<{
      grievance_id: string;
      subcategory: string;
      department_id: string;
      status: string;
      priority: string;
      location: string;
      submission_date: string;
    }>;
    departments: Array<{ department_id: string; department_name: string; service_scope: string }>;
    categories: Array<{
      category_id: string;
      category: string;
      subcategory: string;
      responsible_department_id: string;
    }>;
    staff: Array<{ user_id: string; full_name: string; role: string; is_active: number }>;
    incidents: Array<{
      incident_id: string;
      title: string;
      department_id: string;
      taluka: string;
      complaint_count: number;
      status: string;
    }>;
  } | null>(null);
  const [globalSearchError, setGlobalSearchError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [sortBy, setSortBy] = useState<
    "priority_desc" | "newest" | "oldest" | "longest_pending" | "overdue_first"
  >("priority_desc");
  const queueAbortRef = useRef<AbortController | null>(null);
  const clusterAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchQuery), 250);
    return () => clearTimeout(t);
  }, [searchQuery]);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [dirSearch, setDirSearch] = useState("");
  const [catSearch, setCatSearch] = useState("");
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
  const [detail, setDetail] = useState<DetailResponse | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [actionMsg, setActionMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Operations (Work Orders, Mock Notifications, Traces, Audit)
  const [opsKind, setOpsKind] = useState<
    "work_orders" | "notifications" | "traces" | "audit" | "system_audit"
  >("work_orders");
  const [auditTab, setAuditTab] = useState<"audit" | "system_audit">("audit");
  const [auditSearch, setAuditSearch] = useState("");
  const [opsSubTab, setOpsSubTab] = useState<"work_orders" | "notifications" | "dispatch" | "history">("work_orders");
  const [selectedOpsItem, setSelectedOpsItem] = useState<Record<string, unknown> | null>(null);
  const [opsPage, setOpsPage] = useState(1);
  const [opsData, setOpsData] = useState<{
    kind: string;
    items: Record<string, unknown>[];
    total: number;
    page: number;
    pageSize: number;
  } | null>(null);

  // Assignment confirmation
  const [confirmSaveAssign, setConfirmSaveAssign] = useState(false);

  useEffect(() => {
    Promise.all([fetch("/api/meta").then((r) => r.json()), fetch("/api/session").then((r) => r.json())])
      .then(([meta, sessData]) => {
        setDepartments(meta.departments ?? []);
        setCategories(meta.categories ?? []);
        setTalukas(meta.talukas ?? []);
        setAccounts(meta.accounts ?? []);
        setSession(sessData?.session ?? null);
      })
      .finally(() => setBooting(false));
  }, []);

  const loadAnalytics = useCallback(async () => {
    if (session?.role !== "ADMIN") return;
    setAnalyticsError(null);
    const res = await fetch(`/api/admin/analytics?rangeMonths=${rangeMonths}`);
    if (res.ok) {
      setAnalytics(await res.json());
    } else {
      const err = await res.json().catch(() => ({}));
      setAnalyticsError(err.error ?? "Failed to load admin analytics.");
    }
  }, [session?.role, rangeMonths]);

  const loadEval = useCallback(async () => {
    if (session?.role !== "ADMIN") return;
    const res = await fetch("/api/admin/eval");
    if (res.ok) {
      const data = await res.json();
      setEvalMeta(data.meta);
      setEvalReport(data.report);
    }
  }, [session?.role]);

  const runEval = async () => {
    if (session?.role !== "ADMIN") return;
    setEvalRunning(true);
    setEvalError(null);
    try {
      const res = await fetch("/api/admin/eval", { method: "POST" });
      const data = await res.json();
      if (res.ok) {
        setEvalMeta(data.meta);
        setEvalReport(data.report);
      } else {
        setEvalError(data.error ?? "Evaluation failed.");
      }
    } finally {
      setEvalRunning(false);
    }
  };

  const loadQueue = useCallback(async () => {
    if (session?.role !== "ADMIN") return;
    queueAbortRef.current?.abort();
    const controller = new AbortController();
    queueAbortRef.current = controller;
    setLoadingQueue(true);
    try {
      const params = new URLSearchParams();
      params.set("page", String(page));
      params.set("pageSize", String(pageSize));
      const isQuar = section === "exceptions" && exceptionTab === "quarantined";
      const isHumanRev = section === "exceptions" && exceptionTab === "human_review";
      params.set("quarantined", isQuar ? "true" : "false");
      if (statusFilter !== "ALL") params.set("status", statusFilter);
      if (deptFilter !== "ALL") params.set("departmentId", deptFilter);
      if (catFilter !== "ALL") params.set("categoryId", catFilter);
      if (priorityFilter !== "ALL") params.set("priority", priorityFilter);
      if (slaRiskFilter !== "ALL") params.set("slaRisk", slaRiskFilter);
      if (talukaFilter !== "ALL") params.set("taluka", talukaFilter);
      if (languageFilter !== "ALL") params.set("language", languageFilter);
      if (groupingFilter !== "ALL") params.set("groupingFilter", groupingFilter);
      if (isHumanRev) params.set("humanReviewOnly", "true");
      if (dateFrom) params.set("dateFrom", dateFrom);
      if (dateTo) params.set("dateTo", dateTo);
      if (debouncedSearch.trim()) params.set("search", debouncedSearch.trim());
      if (overdueOnly) params.set("overdueOnly", "true");
      if (sortBy !== "priority_desc") params.set("sort", sortBy);

      const res = await fetch(`/api/grievances?${params.toString()}`, { signal: controller.signal });
      if (res.ok) {
        const data: QueueResponse = await res.json();
        setQueueData(data);
        setSelectedId((prev) =>
          data.items.some((i) => i.grievance_id === prev) ? prev : data.items[0]?.grievance_id ?? null
        );
      }
    } catch (err) {
      if ((err as { name?: string })?.name === "AbortError") return;
    } finally {
      if (queueAbortRef.current === controller) {
        setLoadingQueue(false);
      }
    }
  }, [
    session?.role,
    section,
    exceptionTab,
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
    dateFrom,
    dateTo,
    overdueOnly,
    sortBy,
    debouncedSearch,
  ]);

  const loadClusters = useCallback(async () => {
    if (session?.role !== "ADMIN") return;
    clusterAbortRef.current?.abort();
    const controller = new AbortController();
    clusterAbortRef.current = controller;
    const params = new URLSearchParams();
    params.set("page", String(page));
    params.set("pageSize", String(Math.min(pageSize, 25)));
    params.set(
      "groupingFilter",
      groupingFilter === "CONFIRMED_GROUPS" || groupingFilter === "POSSIBLE_MATCHES"
        ? groupingFilter
        : "ALL"
    );
    if (statusFilter !== "ALL") params.set("status", statusFilter);
    if (priorityFilter !== "ALL") params.set("priority", priorityFilter);
    if (talukaFilter !== "ALL") params.set("taluka", talukaFilter);
    if (languageFilter !== "ALL") params.set("language", languageFilter);
    if (debouncedSearch.trim()) params.set("search", debouncedSearch.trim());

    try {
      const res = await fetch(`/api/incidents?${params.toString()}`, { signal: controller.signal });
      if (res.ok) {
        const data = await res.json();
        setClusterData(data);
        setSelectedClusterKey((prev) =>
          data.clusters?.some((c: IncidentClusterSummary) => c.clusterKey === prev)
            ? prev
            : data.clusters?.[0]?.clusterKey ?? null
        );
      }
    } catch (err) {
      if ((err as { name?: string })?.name === "AbortError") return;
    }

    const res = await fetch(`/api/incidents?${params.toString()}`);
    if (res.ok) {
      const data = await res.json();
      setClusterData(data);
      setSelectedClusterKey((prev) =>
        data.clusters?.some((c: IncidentClusterSummary) => c.clusterKey === prev)
          ? prev
          : data.clusters?.[0]?.clusterKey ?? null
      );
    }
  }, [
    session?.role,
    page,
    pageSize,
    groupingFilter,
    statusFilter,
    priorityFilter,
    talukaFilter,
    languageFilter,
    overdueOnly,
    sortBy,
    debouncedSearch,
  ]);

  const loadOperations = useCallback(
    async (
      kind: "work_orders" | "notifications" | "traces" | "audit" | "system_audit",
      targetPage = 1,
      q = ""
    ) => {
      if (session?.role !== "ADMIN") return;
      const params = new URLSearchParams({
        kind,
        page: String(targetPage),
        pageSize: "15",
      });
      if (q.trim()) params.set("q", q.trim());
      const res = await fetch(`/api/admin/operations?${params.toString()}`);
      if (res.ok) {
        setOpsData(await res.json());
      }
    },
    [session?.role]
  );

  async function runGlobalSearch(q: string) {
    setGlobalSearchError(null);
    if (!q.trim()) {
      setGlobalSearchResults(null);
      return;
    }
    try {
      const res = await fetch(`/api/admin/search?q=${encodeURIComponent(q.trim())}`);
      const data = await res.json();
      if (!res.ok) {
        setGlobalSearchError(data.error ?? "Search failed.");
      } else {
        setGlobalSearchResults(data);
      }
    } catch {
      setGlobalSearchError("Network error while searching.");
    }
  }

  useEffect(() => {
    if (session?.role !== "ADMIN") return;
    loadAnalytics();
    loadEval();
  }, [session?.role, loadAnalytics, loadEval]);

  useEffect(() => {
    if (session?.role !== "ADMIN") return;
    if (
      section === "all_complaints" ||
      section === "exceptions" ||
      section === "incidents"
    ) {
      loadQueue();
      loadClusters();
    } else if (section === "work_orders") {
      loadOperations(opsKind === "notifications" ? "notifications" : "work_orders", opsPage);
    } else if (section === "system_health") {
      loadOperations("traces", opsPage);
    } else if (section === "audit") {
      loadOperations(auditTab, opsPage, auditSearch);
    }
  }, [
    session?.role,
    section,
    loadQueue,
    loadClusters,
    loadOperations,
    opsKind,
    opsPage,
    auditTab,
    auditSearch,
  ]);

  useEffect(() => {
    if (!selectedId || session?.role !== "ADMIN") {
      setDetail(null);
      return;
    }
    setLoadingDetail(true);
    fetch(`/api/grievances/${encodeURIComponent(selectedId)}`)
      .then(async (r) => (r.ok ? r.json() : null))
      .then((d) => setDetail(d))
      .finally(() => setLoadingDetail(false));
  }, [selectedId, session?.role]);

  function navigateSection(
    nextSection: AdminSectionId,
    opts?: { deptId?: string; grievanceId?: string }
  ) {
    setPage(1);
    setOpsPage(1);
    setMobileOpen(false);

    // Map consolidated legacy aliases cleanly without breaking drill-downs
    if (nextSection === "human_review" || nextSection === "exceptions") {
      setSection("exceptions");
      setExceptionTab("human_review");
      setStatusFilter("ALL");
      setGroupingFilter("ALL");
    } else if (nextSection === "disputed") {
      setSection("exceptions");
      setExceptionTab("disputed");
      setStatusFilter("Disputed");
      setGroupingFilter("ALL");
    } else if (nextSection === "quarantined") {
      setSection("exceptions");
      setExceptionTab("quarantined");
      setStatusFilter("ALL");
      setGroupingFilter("ALL");
    } else if (nextSection === "departments" || nextSection === "organization") {
      setSection("organization");
      setOrgTab("departments");
    } else if (nextSection === "assignments") {
      setSection("organization");
      setOrgTab("assignments");
    } else if (nextSection === "ai_quality" || nextSection === "ai_policy") {
      setSection("ai_policy");
      setAiTab("ai_quality");
    } else if (nextSection === "categories") {
      setSection("ai_policy");
      setAiTab("categories");
    } else if (nextSection === "traces" || nextSection === "system_health") {
      setSection("system_health");
    } else if (nextSection === "comms") {
      setSection("requests");
    } else {
      setSection(nextSection);
      if (nextSection === "incidents") {
        setStatusFilter("ALL");
        setGroupingFilter("CONFIRMED_GROUPS");
      } else if (nextSection === "all_complaints") {
        setStatusFilter("ALL");
        setGroupingFilter("ALL");
      }
    }

    if (opts?.deptId) setDeptFilter(opts.deptId);
    else if (nextSection !== "all_complaints") setDeptFilter("ALL");
    if (opts?.grievanceId) setSelectedId(opts.grievanceId);
  }

  async function runAction(action: string, extra?: Record<string, unknown>) {
    if (!detail) return;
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
      const data = await res.json();
      if (!res.ok) {
        setActionMsg({ type: "err", text: data.error ?? "Action denied." });
      } else {
        setActionMsg({ type: "ok", text: `Action '${action}' recorded (${data.status}).` });
        await Promise.all([loadQueue(), loadAnalytics()]);
        const refreshed = await fetch(
          `/api/grievances/${encodeURIComponent(detail.grievance.grievance_id)}`
        );
        if (refreshed.ok) setDetail(await refreshed.json());
      }
    } finally {
      setBusyAction(false);
    }
  }

  async function reviewPossibleMatch(candidateId: string, decision: "CONFIRM" | "SEPARATE") {
    setBusyAction(true);
    setActionMsg(null);
    try {
      const res = await fetch("/api/incidents", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ candidateGrievanceId: candidateId, decision }),
      });
      if (res.ok) {
        await Promise.all([loadClusters(), loadQueue(), loadAnalytics()]);
      }
    } finally {
      setBusyAction(false);
    }
  }

  async function rerunAgents() {
    if (!detail) return;
    setBusyAction(true);
    try {
      const res = await fetch(
        `/api/grievances/${encodeURIComponent(detail.grievance.grievance_id)}/agents`,
        { method: "POST" }
      );
      if (res.ok) {
        setDetail(await res.json());
        await loadAnalytics();
      }
    } finally {
      setBusyAction(false);
    }
  }

  if (booting) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] text-sm text-[#142B49]">
        Loading Admin Command Center...
      </div>
    );
  }

  if (!session || session.role !== "ADMIN") {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] p-4">
        <div className="max-w-md w-full bg-white rounded-2xl border border-[#E2E8F0] p-6 shadow-sm text-center space-y-4">
          <ShieldAlert className="w-10 h-10 text-rose-700 mx-auto" />
          <h1 className="text-lg font-bold text-[#172B4D]">Admin Authorization Required (403)</h1>
          <p className="text-sm text-[#334155]">
            This Executive Command Center is restricted to explicit Admin accounts. All Admin APIs enforce server-side role verification.
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <Link
              href="/login"
              className="px-4 py-2 rounded-xl bg-[#142B49] text-white text-xs font-semibold hover:bg-[#1D3B63]"
            >
              Sign in as Admin (Demo)
            </Link>
            <Link
              href="/staff"
              className="px-4 py-2 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-[#142B49] text-xs font-semibold"
            >
              Return to Staff Portal
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const activeItem = NAV_GROUPS.flatMap((g) => g.items).find((i) => i.id === section);
  const activeItemLabel = activeItem?.label[lang] ?? "Command Center";
  const sectionDescriptions: Partial<Record<AdminSectionId, string>> = {
    overview: "System-wide grievance volume, SLA health, and policy routing overview.",
    regional_map: "Taluka-level 2D aggregate distribution with privacy masking for sensitive categories.",
    all_complaints: "Search, filter, export, and inspect grievances across all departments and categories.",
    human_review: "Sensitive, identity-hidden, disputed, or low-confidence cases requiring human review.",
    quarantined: "Suspected spam cases held safely for human verification (never auto-deleted).",
    incidents: "Cross-language incident clusters and possible matches awaiting confirmation.",
    disputed: "Citizen-disputed cases requiring Grievance Officer or Admin review.",
    departments: "Searchable directory of all 20 departments with workload and demo routing channels.",
    categories: "Authoritative 30-category policy matrix (SLA, sensitivity, identity hiding, auto-resolution).",
    assignments: "Manage officer roles and department/category assignments (audited).",
    supervision: "Open officer portals in read-only supervisory mode, create accounts, or issue one-time password resets.",
    users: "Citizen account directory, verification approvals, suspicious account flags, and suspensions.",
    requests: "Cross-role requests between Admin, Department Officers, and Category Grievance Officers.",
    comms: "Direct official messages and Admin announcements.",
    sla: "Centralized SLA breach monitoring, risk estimates, and escalation levels.",
    ai_quality: "Synthetic AI triage & safety evaluation suite (isolated from live complaints).",
    work_orders: "Operations Centre for simulated work orders, citizen notifications, and mock dispatches.",
    audit: "Paginated grievance and system-level Admin audit logs.",
    traces: "Local SQLite 6-agent pipeline traces (no private chain-of-thought exposed).",
    exceptions: "Human review holds, sensitive/identity-hidden cases, disputed cases, and quarantined spam.",
    organization: "Searchable department directory and audited staff role/department assignments.",
    ai_policy: "Synthetic AI triage evaluation suite and authoritative Category Master policy matrix.",
    system_health: "Local SQLite 6-agent pipeline traces and system health (no private chain-of-thought exposed).",
    profile: "Manage your persisted Admin display name and language preference.",
  };

  const renderSidebarContent = (collapsed = false) => (
    <div className="flex flex-col h-full bg-[#142B49] text-white">
      <div className="px-4 py-4 bg-[#0F213A] border-b border-white/10 shrink-0 flex items-center justify-between gap-2">
        <Link href="/" className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-[#2563EB] border border-blue-400/30 flex items-center justify-center shrink-0">
            <svg viewBox="0 0 24 24" className="w-5 h-5 text-white" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M12 2L4 5v6c0 5.25 3.4 10.1 8 11.5 4.6-1.4 8-6.25 8-11.5V5l-8-3z" />
              <path d="M8.5 12l2.5 2.5L16 9.5" />
            </svg>
          </div>
          {!collapsed && (
            <div className="min-w-0">
              <div className="font-bold text-sm tracking-tight leading-tight text-white truncate">SamadhanSetu</div>
              <div className="text-[11px] font-medium text-blue-200 truncate">Admin Command Center</div>
            </div>
          )}
        </Link>
        <button
          type="button"
          onClick={() => setSidebarCollapsed((v) => !v)}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          className="hidden lg:inline-flex p-1.5 rounded-lg text-slate-300 hover:bg-white/10 hover:text-white transition shrink-0"
        >
          {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
        </button>
      </div>

      {/* Independently Scrollable Sidebar Groups */}
      <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-3" aria-label="Admin sections">
        {NAV_GROUPS.map((grp, idx) => (
          <div key={grp.group} className={idx > 0 ? "pt-2.5 border-t border-white/10 space-y-0.5" : "space-y-0.5"}>
            {!collapsed && (
              <div className="px-2.5 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                {grp.group}
              </div>
            )}
            {grp.items.map((item) => {
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  title={collapsed ? item.label[lang] : undefined}
                  onClick={() => navigateSection(item.id)}
                  className={`w-full h-[36px] flex items-center ${collapsed ? "justify-center px-2" : "gap-2.5 px-2.5"} rounded-lg text-[13px] transition text-left ${active
                    ? "bg-[#2563EB] text-white font-semibold shadow-sm"
                    : "text-slate-200 font-medium hover:bg-white/10 hover:text-white"
                    }`}
                >
                  <span className="shrink-0">{item.icon}</span>
                  {!collapsed && <span className="truncate">{item.label[lang]}</span>}
                </button>
              );
            })}
          </div>
        ))}
      </nav>

      {/* Fixed Bottom Account Controls */}
      <div className="p-3.5 border-t border-white/10 space-y-2 shrink-0 bg-[#0F213A]">
        {!collapsed && (
          <>
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-semibold text-white truncate">
                {session.actorName}
              </div>
              <button
                type="button"
                onClick={() => navigateSection("profile")}
                className="text-[11px] font-semibold text-blue-300 hover:text-white underline shrink-0"
              >
                Profile
              </button>
            </div>
            <div className="text-[11px] text-slate-400">
              Demo RBAC auth (not production SSO)
            </div>
          </>
        )}
        <div className={collapsed ? "flex flex-col gap-1.5" : "grid grid-cols-2 gap-2 pt-1"}>
          <Link
            href="/login"
            title="Switch Account"
            className="h-8 flex items-center justify-center gap-1.5 px-2 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold text-white border border-white/15"
          >
            <LogOut className="w-3.5 h-3.5" />
            {!collapsed && <span>Switch</span>}
          </Link>
          <Link
            href="/staff"
            title="Staff View"
            className="h-8 flex items-center justify-center gap-1.5 px-2 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-xs font-semibold text-white"
          >
            {!collapsed && <span>Staff View</span>}
            <ExternalLink className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[#F8FAFC]">
      <ConfirmDialog
        open={confirmSaveAssign}
        title="Confirm Assignment Change"
        description="Save updated department and category assignments in SQLite?"
        confirmLabel="Save"
        onCancel={() => setConfirmSaveAssign(false)}
        onConfirm={() => setConfirmSaveAssign(false)}
      />

      {/* Desktop Left Sidebar */}
      <aside className={`hidden lg:block lg:fixed lg:inset-y-0 lg:left-0 ${sidebarCollapsed ? "lg:w-[76px]" : "lg:w-68"} lg:z-30 bg-[#142B49] text-white border-r border-slate-800 transition-all duration-200`}>
        {renderSidebarContent(sidebarCollapsed)}
      </aside>

      {/* Mobile Header + Drawer */}
      <div className="lg:hidden bg-[#142B49] text-white px-4 py-3 flex items-center justify-between gap-3 sticky top-0 z-40">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-[#2563EB] border border-blue-400/30 flex items-center justify-center font-bold text-base">
            S
          </div>
          <div>
            <div className="font-bold text-sm leading-tight">SamadhanSetu Admin</div>
            <div className="text-[11px] text-blue-200">{activeItemLabel}</div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileOpen((v) => !v)}
          aria-expanded={mobileOpen}
          aria-label={mobileOpen ? "Close admin menu" : "Open admin menu"}
          className="p-2 rounded-lg bg-white/10 hover:bg-white/20"
        >
          {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-slate-900/60 backdrop-blur-[1px]"
            aria-hidden="true"
            onClick={() => setMobileOpen(false)}
          />
          <aside
            className="relative z-10 w-72 max-w-[85vw] h-full bg-[#142B49] text-white shadow-2xl flex flex-col"
            aria-label="Mobile Admin Navigation"
          >
            <div className="flex items-center justify-end px-3 pt-2 lg:hidden">
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Close navigation menu"
                className="p-1.5 rounded-lg text-slate-300 hover:bg-white/10 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 min-h-0">{renderSidebarContent(false)}</div>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className={`flex-1 flex flex-col min-w-0 transition-all duration-200 ${sidebarCollapsed ? "lg:pl-[76px]" : "lg:pl-68"}`}>
        {/* Top Bar */}
        <header className="bg-white border-b border-[#E2E8F0] px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="text-[11px] font-medium text-[#64748B]">
              Admin Command Center / <span className="text-[#142B49] font-semibold">{activeItemLabel}</span>
            </div>
            <h1 className="text-[22px] sm:text-2xl font-bold tracking-tight text-[#172B4D] leading-tight mt-0.5">
              {activeItemLabel}
            </h1>
            {sectionDescriptions[section] && (
              <p className="text-xs text-[#64748B] mt-0.5">{sectionDescriptions[section]}</p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Working Global Search -> server-side search across complaints, depts, categories, staff, incidents */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                runGlobalSearch(globalSearch);
              }}
              className="flex items-center gap-1.5"
            >
              <div className="relative flex items-center">
                <Search className="w-4 h-4 text-[#64748B] absolute left-3 pointer-events-none" />
                <input
                  type="text"
                  aria-label="Search grievances by ID, text, or locality"
                  value={globalSearch}
                  onChange={(e) => setGlobalSearch(e.target.value)}
                  placeholder="Search ID, locality..."
                  className="h-9 pl-9 pr-3 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] text-[13px] text-[#172B4D] placeholder:text-[#64748B] w-44 sm:w-56"
                />
              </div>
              <button
                type="submit"
                className="h-9 px-3.5 rounded-[10px] bg-[#142B49] text-white text-xs font-semibold hover:bg-[#1D3B63] transition"
              >
                Go
              </button>
            </form>

            {/* Language Selector */}
            <div className="h-9 inline-flex items-center rounded-[10px] bg-[#F8FAFC] p-1 border border-[#E2E8F0]" role="group" aria-label="Admin language">
              {(["en", "hi", "mr"] as LangCode[]).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => setLang(code)}
                  className={`h-7 px-2.5 rounded-[7px] text-xs font-semibold transition ${lang === code ? "bg-[#142B49] text-white" : "text-[#142B49] hover:bg-[#F1F5F9]"
                    }`}
                >
                  {code === "en" ? "EN" : code === "hi" ? "हिन्दी" : "मराठी"}
                </button>
              ))}
            </div>

            {/* Mock Notification Count Indicator */}
            <button
              type="button"
              onClick={() => {
                setOpsKind("notifications");
                setOpsPage(1);
                navigateSection("work_orders");
              }}
              className="h-9 inline-flex items-center gap-1.5 px-3 rounded-[10px] bg-[#F1F5F9] text-[#142B49] border border-[#E2E8F0] text-xs font-semibold hover:bg-[#E2E8F0]/50 transition"
              title="Mock notifications in SQLite"
            >
              <Bell className="w-4 h-4" />
              <span className="tabular-nums">{analytics?.summary.notificationsCount ?? 0}</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 space-y-5">
          {globalSearchError && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-900 flex items-center justify-between">
              <span>{globalSearchError}</span>
              <button type="button" onClick={() => setGlobalSearchError(null)} className="underline">
                Dismiss
              </button>
            </div>
          )}

          {globalSearchResults && (
            <div className="bg-white rounded-xl border border-[#E2E8F0] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2 border-b border-[#F1F5F9] pb-2.5">
                <div className="text-xs font-semibold text-[#172B4D]">
                  Global Admin Search Results for &ldquo;{globalSearchResults.query}&rdquo;
                </div>
                <button
                  type="button"
                  onClick={() => setGlobalSearchResults(null)}
                  className="text-xs font-semibold text-[#64748B] hover:text-[#172B4D]"
                >
                  Close
                </button>
              </div>
              {globalSearchResults.grievances.length === 0 &&
                globalSearchResults.departments.length === 0 &&
                globalSearchResults.categories.length === 0 &&
                globalSearchResults.staff.length === 0 &&
                globalSearchResults.incidents.length === 0 ? (
                <div className="text-xs text-[#64748B]">No matching records found.</div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 text-xs">
                  {globalSearchResults.grievances.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="font-semibold text-[#142B49]">Complaints ({globalSearchResults.grievances.length})</div>
                      {globalSearchResults.grievances.map((g) => (
                        <button
                          key={g.grievance_id}
                          type="button"
                          onClick={() => {
                            setGlobalSearchResults(null);
                            navigateSection("all_complaints", { grievanceId: g.grievance_id });
                          }}
                          className="w-full text-left p-2 rounded-lg bg-[#F8FAFC] hover:bg-[#F1F5F9] border border-[#E2E8F0]"
                        >
                          <div className="font-semibold text-[#142B49]">{g.grievance_id} • {g.status}</div>
                          <div className="text-[#334155] truncate">{g.subcategory} ({g.location})</div>
                        </button>
                      ))}
                    </div>
                  )}
                  {globalSearchResults.departments.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="font-semibold text-[#142B49]">Departments ({globalSearchResults.departments.length})</div>
                      {globalSearchResults.departments.map((d) => (
                        <button
                          key={d.department_id}
                          type="button"
                          onClick={() => {
                            setGlobalSearchResults(null);
                            setDirSearch(d.department_id);
                            navigateSection("departments");
                          }}
                          className="w-full text-left p-2 rounded-lg bg-[#F8FAFC] hover:bg-[#F1F5F9] border border-[#E2E8F0]"
                        >
                          <div className="font-semibold text-[#142B49]">{d.department_id} • {d.department_name}</div>
                        </button>
                      ))}
                    </div>
                  )}
                  {globalSearchResults.categories.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="font-semibold text-[#142B49]">Categories ({globalSearchResults.categories.length})</div>
                      {globalSearchResults.categories.map((c) => (
                        <button
                          key={c.category_id}
                          type="button"
                          onClick={() => {
                            setGlobalSearchResults(null);
                            setCatSearch(c.category_id);
                            navigateSection("categories");
                          }}
                          className="w-full text-left p-2 rounded-lg bg-[#F8FAFC] hover:bg-[#F1F5F9] border border-[#E2E8F0]"
                        >
                          <div className="font-semibold text-[#142B49]">{c.category_id} • {c.subcategory}</div>
                        </button>
                      ))}
                    </div>
                  )}
                  {globalSearchResults.staff.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="font-semibold text-[#142B49]">Staff ({globalSearchResults.staff.length})</div>
                      {globalSearchResults.staff.map((st) => (
                        <button
                          key={st.user_id}
                          type="button"
                          onClick={() => {
                            setGlobalSearchResults(null);
                            navigateSection("assignments");
                          }}
                          className="w-full text-left p-2 rounded-lg bg-[#F8FAFC] hover:bg-[#F1F5F9] border border-[#E2E8F0]"
                        >
                          <div className="font-semibold text-[#142B49]">{st.full_name} ({st.role})</div>
                        </button>
                      ))}
                    </div>
                  )}
                  {globalSearchResults.incidents.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="font-semibold text-[#142B49]">Incidents ({globalSearchResults.incidents.length})</div>
                      {globalSearchResults.incidents.map((inc) => (
                        <button
                          key={inc.incident_id}
                          type="button"
                          onClick={() => {
                            setGlobalSearchResults(null);
                            navigateSection("incidents");
                          }}
                          className="w-full text-left p-2 rounded-lg bg-[#F8FAFC] hover:bg-[#F1F5F9] border border-[#E2E8F0]"
                        >
                          <div className="font-semibold text-[#142B49]">{inc.incident_id} ({inc.complaint_count} reports)</div>
                          <div className="text-[#334155] truncate">{inc.title}</div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {analyticsError && (
            <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-900">
              {analyticsError}
            </div>
          )}

          {section === "overview" && analytics && (
            <AdminOverview
              analytics={analytics}
              rangeMonths={rangeMonths}
              onChangeRange={setRangeMonths}
              onNavigate={navigateSection}
              onRefresh={loadAnalytics}
            />
          )}

          {section === "regional_map" && (
            <DepartmentMapView
              session={session}
              departments={departments}
              categories={categories}
              onOpenCase={(gid) => navigateSection("all_complaints", { grievanceId: gid })}
            />
          )}

          {(section === "all_complaints" ||
            section === "exceptions" ||
            section === "incidents") && (
              <div className="space-y-4">
                {section === "exceptions" && (
                  <div className="bg-white rounded-xl border border-[#E2E8F0] p-2 flex flex-wrap gap-1.5">
                    {(
                      [
                        { id: "human_review", label: "Human Review & Sensitive", status: "ALL" },
                        { id: "disputed", label: "Disputed Cases", status: "Disputed" },
                        { id: "quarantined", label: "Quarantined / Suspected Spam", status: "ALL" },
                      ] as const
                    ).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => {
                          setExceptionTab(t.id);
                          setStatusFilter(t.status);
                          setPage(1);
                        }}
                        className={`h-8 px-3.5 rounded-lg text-xs font-semibold transition ${exceptionTab === t.id
                          ? "bg-[#142B49] text-white"
                          : "text-[#142B49] hover:bg-[#F1F5F9]"
                          }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                )}
                <div className="bg-white rounded-xl border border-[#E2E8F0] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-semibold text-[#142B49]">Date Range:</span>
                    <input
                      type="date"
                      aria-label="Filter from date"
                      value={dateFrom}
                      onChange={(e) => {
                        setDateFrom(e.target.value);
                        setPage(1);
                      }}
                      className="h-8 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2 text-xs text-[#172B4D]"
                    />
                    <span className="text-[#64748B]">to</span>
                    <input
                      type="date"
                      aria-label="Filter to date"
                      value={dateTo}
                      onChange={(e) => {
                        setDateTo(e.target.value);
                        setPage(1);
                      }}
                      className="h-8 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2 text-xs text-[#172B4D]"
                    />
                    {(dateFrom || dateTo) && (
                      <button
                        type="button"
                        onClick={() => {
                          setDateFrom("");
                          setDateTo("");
                          setPage(1);
                        }}
                        className="text-xs font-semibold text-[#64748B] hover:text-[#172B4D]"
                      >
                        Clear dates
                      </button>
                    )}
                  </div>
                  <a
                    href={`/api/admin/export?${new URLSearchParams({
                      ...(statusFilter !== "ALL" ? { status: statusFilter } : {}),
                      ...(deptFilter !== "ALL" ? { departmentId: deptFilter } : {}),
                      ...(catFilter !== "ALL" ? { categoryId: catFilter } : {}),
                      ...(priorityFilter !== "ALL" ? { priority: priorityFilter } : {}),
                      ...(slaRiskFilter !== "ALL" ? { slaRisk: slaRiskFilter } : {}),
                      ...(talukaFilter !== "ALL" ? { taluka: talukaFilter } : {}),
                      ...(languageFilter !== "ALL" ? { language: languageFilter } : {}),
                      ...(dateFrom ? { dateFrom } : {}),
                      ...(dateTo ? { dateTo } : {}),
                      ...(section === "exceptions" && exceptionTab === "human_review" ? { humanReviewOnly: "true" } : {}),
                      ...(section === "exceptions" && exceptionTab === "quarantined" ? { quarantined: "true" } : { quarantined: "false" }),
                      ...(searchQuery.trim() ? { search: searchQuery.trim() } : {}),
                    }).toString()}`}
                    className="h-8 inline-flex items-center gap-1.5 px-3 rounded-lg bg-[#F1F5F9] hover:bg-[#E2E8F0] text-[#142B49] border border-[#E2E8F0] text-xs font-semibold transition"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Export Privacy-Safe CSV (Max 100)
                  </a>
                </div>

                <StaffWorkbench
                  mode={section === "exceptions" && exceptionTab === "quarantined" ? "quarantine" : "queue"}
                  session={session}
                  departments={departments}
                  categories={categories}
                  talukas={talukas}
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
                  }}
                  selectedId={selectedId}
                  onSelectId={setSelectedId}
                  detail={detail}
                  loadingDetail={loadingDetail}
                  busyAction={busyAction}
                  actionMsg={actionMsg}
                  onRunAction={runAction}
                  onRerunAgents={rerunAgents}
                />
              </div>
            )}

          {section === "organization" && (
            <div className="space-y-4">
              <div className="bg-white rounded-xl border border-[#E2E8F0] p-2 flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setOrgTab("departments")}
                  className={`h-8 px-3.5 rounded-lg text-xs font-semibold transition ${orgTab === "departments" ? "bg-[#142B49] text-white" : "text-[#142B49] hover:bg-[#F1F5F9]"
                    }`}
                >
                  Department Directory ({departments.length})
                </button>
                <button
                  type="button"
                  onClick={() => setOrgTab("assignments")}
                  className={`h-8 px-3.5 rounded-lg text-xs font-semibold transition ${orgTab === "assignments" ? "bg-[#142B49] text-white" : "text-[#142B49] hover:bg-[#F1F5F9]"
                    }`}
                >
                  Staff &amp; Assignments
                </button>
              </div>

              {orgTab === "departments" ? (() => {
                const deptMatches = departments.filter((d) => {
                  if (!dirSearch.trim()) return true;
                  const q = dirSearch.trim().toLowerCase();
                  return (
                    d.department_id.toLowerCase().includes(q) ||
                    d.department_name.toLowerCase().includes(q) ||
                    d.service_scope.toLowerCase().includes(q)
                  );
                });
                return (
                  <div className="bg-white rounded-xl border border-[#E2E8F0] p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h2 className="font-semibold text-[15px] text-[#172B4D]">
                          Department Directory ({deptMatches.length} of {departments.length} — Synthetic Demo)
                        </h2>
                        <p className="text-xs text-[#64748B]">
                          Read-only directory. Contact emails and webhook IDs are synthetic demo channels.
                        </p>
                      </div>
                      <div className="flex items-center gap-2.5">
                        <input
                          type="text"
                          aria-label="Search departments"
                          value={dirSearch}
                          onChange={(e) => setDirSearch(e.target.value)}
                          placeholder="Search department..."
                          className="h-9 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] px-3 text-[13px] w-48 sm:w-60"
                        />
                        <Link
                          href="/departments"
                          className="text-xs font-semibold text-[#142B49] hover:underline flex items-center gap-1"
                        >
                          Public Pages <ExternalLink className="w-3.5 h-3.5" />
                        </Link>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                      {deptMatches.map((d) => {
                        const stats = analytics?.byDept.find((b) => b.department_id === d.department_id);
                        const catCount = categories.filter((c) => c.responsible_department_id === d.department_id).length;
                        return (
                          <div key={d.department_id} className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-[#172B4D]">
                                {d.department_id} • {d.department_name}
                              </span>
                              <button
                                type="button"
                                onClick={() => navigateSection("all_complaints", { deptId: d.department_id })}
                                className="text-[11px] font-semibold text-[#142B49] hover:underline shrink-0"
                              >
                                View Queue
                              </button>
                            </div>
                            <div className="text-[#334155]">{d.service_scope}</div>
                            <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#64748B]">
                              <span>Categories: <strong>{catCount}</strong></span>
                              {stats && (
                                <>
                                  <span>Open: <strong>{stats.open_count}</strong></span>
                                  <span>Resolved: <strong>{stats.resolved_count}</strong></span>
                                </>
                              )}
                            </div>
                            <div className="text-[11px] text-[#64748B]">
                              Mock Channel: {d.contact_email_demo} | {d.mock_webhook_id}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })() : (
                <AdminConsole
                  adminTab="assignments"
                  onChangeTab={(tab) => {
                    if (tab === "overview") setSection("overview");
                    else if (tab === "assignments") setOrgTab("assignments");
                    else if (tab === "ai_quality") navigateSection("ai_policy");
                    else setSection("audit");
                  }}
                  adminAnalytics={analytics}
                  onRefreshAnalytics={loadAnalytics}
                  accounts={accounts}
                  onAccountsUpdated={setAccounts}
                  evalMeta={evalMeta}
                  evalReport={evalReport}
                  evalRunning={evalRunning}
                  evalError={evalError}
                  onRunEval={runEval}
                />
              )}
            </div>
          )}

          {section === "ai_policy" && (
            <div className="space-y-4">
              <div className="bg-white rounded-xl border border-[#E2E8F0] p-2 flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setAiTab("ai_quality")}
                  className={`h-8 px-3.5 rounded-lg text-xs font-semibold transition ${aiTab === "ai_quality" ? "bg-[#142B49] text-white" : "text-[#142B49] hover:bg-[#F1F5F9]"
                    }`}
                >
                  AI Quality &amp; Evaluation
                </button>
                <button
                  type="button"
                  onClick={() => setAiTab("categories")}
                  className={`h-8 px-3.5 rounded-lg text-xs font-semibold transition ${aiTab === "categories" ? "bg-[#142B49] text-white" : "text-[#142B49] hover:bg-[#F1F5F9]"
                    }`}
                >
                  Category Master ({categories.length})
                </button>
              </div>

              {aiTab === "categories" ? (() => {
                const catMatches = categories.filter((c) => {
                  if (!catSearch.trim()) return true;
                  const q = catSearch.trim().toLowerCase();
                  return (
                    c.category_id.toLowerCase().includes(q) ||
                    c.category.toLowerCase().includes(q) ||
                    c.subcategory.toLowerCase().includes(q) ||
                    c.responsible_department_id.toLowerCase().includes(q)
                  );
                });
                return (
                  <div className="bg-white rounded-xl border border-[#E2E8F0] p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h2 className="font-semibold text-[15px] text-[#172B4D]">
                          Category Master ({catMatches.length} of {categories.length} — Source of Truth)
                        </h2>
                        <p className="text-xs text-[#64748B]">
                          Read-only authoritative routing, SLA, sensitivity, and identity-hiding policy matrix.
                        </p>
                      </div>
                      <input
                        type="text"
                        aria-label="Search categories"
                        value={catSearch}
                        onChange={(e) => setCatSearch(e.target.value)}
                        placeholder="Search category or dept..."
                        className="h-9 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] px-3 text-[13px] w-48 sm:w-60"
                      />
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                      {catMatches.map((c) => (
                        <div key={c.category_id} className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-[#172B4D]">
                              {c.category_id} • {c.subcategory}
                            </span>
                            <PriorityBadge priority={c.default_priority} />
                          </div>
                          <div className="text-[#334155]">
                            {c.category} → {c.responsible_department_id} ({c.responsible_department}) • SLA {c.sla_days}d
                          </div>
                          <div className="text-[11px] text-[#64748B]">{c.policy_note}</div>
                          <div className="flex flex-wrap gap-1.5">
                            {c.sensitive && <PolicyFlagBadge flag="SENSITIVE_MANDATORY_HUMAN_REVIEW" />}
                            {c.identity_hiding && <PolicyFlagBadge flag="IDENTITY_PROTECTED" />}
                            {!c.auto_resolution_allowed && <PolicyFlagBadge flag="NO_AUTO_CLOSE" />}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })() : (
                <AdminConsole
                  adminTab="ai_quality"
                  onChangeTab={(tab) => {
                    if (tab === "overview") setSection("overview");
                    else if (tab === "assignments") navigateSection("assignments");
                    else if (tab === "ai_quality") setAiTab("ai_quality");
                    else setSection("audit");
                  }}
                  adminAnalytics={analytics}
                  onRefreshAnalytics={loadAnalytics}
                  accounts={accounts}
                  onAccountsUpdated={setAccounts}
                  evalMeta={evalMeta}
                  evalReport={evalReport}
                  evalRunning={evalRunning}
                  evalError={evalError}
                  onRunEval={runEval}
                />
              )}
            </div>
          )}

          {section === "profile" && (
            <AdminProfilePanel
              onLanguageSync={setLang}
              onNameSync={(name) => setSession((s) => (s ? { ...s, actorName: name } : s))}
            />
          )}

          {section === "supervision" && (
            <OfficerSupervisionPanel
              onOpenCase={(gid) => navigateSection("all_complaints", { grievanceId: gid })}
            />
          )}

          {section === "users" && (
            <UserManagementPanel
              onOpenCase={(gid) => navigateSection("all_complaints", { grievanceId: gid })}
            />
          )}

          {(section === "requests" || section === "comms") && (
            <CommsPortalPanel
              key={section}
              session={session}
              accounts={accounts}
              initialTab={section === "comms" ? "communications" : "requests"}
            />
          )}

          {section === "sla" && (
            <SlaMonitoringPanel
              onOpenCase={(gid) => navigateSection("all_complaints", { grievanceId: gid })}
            />
          )}

          {section === "audit" && (
            <div className="bg-white rounded-xl border border-[#E2E8F0] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-semibold text-[15px] text-[#172B4D]">
                    Audit &amp; System Activity (Paginated SQLite Logs)
                  </h2>
                  <p className="text-xs text-[#64748B]">
                    Standard SQLite audit logs with actor, action, timestamp, and reason.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    aria-label="Search audit events"
                    value={auditSearch}
                    onChange={(e) => {
                      setAuditSearch(e.target.value);
                      setOpsPage(1);
                    }}
                    placeholder="Search ID, actor, action..."
                    className="h-9 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] px-3 text-[13px] w-44 sm:w-56"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setAuditTab("audit");
                      setOpsPage(1);
                    }}
                    className={`h-9 px-3 rounded-[10px] text-xs font-semibold ${auditTab === "audit"
                      ? "bg-[#142B49] text-white"
                      : "bg-[#F8FAFC] text-[#142B49] border border-[#E2E8F0]"
                      }`}
                  >
                    Grievance Audit
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAuditTab("system_audit");
                      setOpsPage(1);
                    }}
                    className={`h-9 px-3 rounded-[10px] text-xs font-semibold ${auditTab === "system_audit"
                      ? "bg-[#142B49] text-white"
                      : "bg-[#F8FAFC] text-[#142B49] border border-[#E2E8F0]"
                      }`}
                  >
                    Admin System Audit
                  </button>
                </div>
              </div>

              {!opsData || opsData.items.length === 0 ? (
                <div className="p-6 text-center text-xs text-[#64748B]">No audit events match your filter.</div>
              ) : (
                <>
                  <div className="divide-y divide-[#F1F5F9] border border-[#E2E8F0] rounded-xl text-xs">
                    {opsData.items.map((ev, idx) => (
                      <div key={String(ev.event_id ?? idx)} className="px-4 py-3 space-y-0.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-[#142B49]">
                            {String(ev.grievance_id ?? ev.module ?? "")} • {String(ev.action)} ({String(ev.actor_name)} / {String(ev.actor_role)})
                          </span>
                          <span className="text-[11px] text-[#64748B] tabular-nums">
                            {new Date(String(ev.created_at)).toLocaleString()}
                          </span>
                        </div>
                        <div className="text-[#334155]">{String(ev.explanation ?? ev.reason ?? "")}</div>
                      </div>
                    ))}
                  </div>
                  {opsData.total > opsData.pageSize && (
                    <div className="flex items-center justify-between text-xs pt-1">
                      <span className="text-[#64748B] tabular-nums">
                        Page {opsData.page} of {Math.ceil(opsData.total / opsData.pageSize)} ({opsData.total} events)
                      </span>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          disabled={opsPage <= 1}
                          onClick={() => setOpsPage((p) => Math.max(1, p - 1))}
                          className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-[#E2E8F0] bg-white disabled:opacity-40"
                        >
                          <ChevronLeft className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          disabled={opsPage >= Math.ceil(opsData.total / opsData.pageSize)}
                          onClick={() => setOpsPage((p) => p + 1)}
                          className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-[#E2E8F0] bg-white disabled:opacity-40"
                        >
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {section === "work_orders" && (
            <div className="space-y-4">
              {/* 4 SQLite-Backed Operations Centre KPI Cards */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="bg-white rounded-xl border border-[#E2E8F0] p-4">
                  <div className="text-[11px] font-semibold uppercase text-[#64748B]">Work Orders (Demo)</div>
                  <div className="text-2xl font-bold text-[#142B49] mt-1 tabular-nums">
                    {analytics?.summary.workOrdersCount ?? 0}
                  </div>
                  <div className="text-[11px] text-[#64748B] mt-0.5">Generated mock orders</div>
                </div>
                <div className="bg-white rounded-xl border border-amber-200 p-4">
                  <div className="text-[11px] font-semibold uppercase text-amber-800">Awaiting Action</div>
                  <div className="text-2xl font-bold text-amber-900 mt-1 tabular-nums">
                    {analytics?.summary.pendingWorkOrders ?? 0}
                  </div>
                  <div className="text-[11px] text-[#64748B] mt-0.5">Open mock orders</div>
                </div>
                <div className="bg-white rounded-xl border border-[#E2E8F0] p-4">
                  <div className="text-[11px] font-semibold uppercase text-[#64748B]">Notifications (Demo)</div>
                  <div className="text-2xl font-bold text-[#172B4D] mt-1 tabular-nums">
                    {analytics?.summary.notificationsCount ?? 0}
                  </div>
                  <div className="text-[11px] text-[#64748B] mt-0.5">Simulated citizen alerts</div>
                </div>
                <div className="bg-white rounded-xl border border-[#E2E8F0] p-4">
                  <div className="text-[11px] font-semibold uppercase text-[#64748B]">Outbound Gateways</div>
                  <div className="text-2xl font-bold text-[#142B49] mt-1">Mock Only</div>
                  <div className="text-[11px] text-[#64748B] mt-0.5">No real SMS/email/webhooks</div>
                </div>
              </div>

              <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
                <div className={`${selectedOpsItem ? "xl:col-span-8" : "xl:col-span-12"} bg-white rounded-xl border border-[#E2E8F0] overflow-hidden`}>
                  <div className="px-4 py-3 bg-[#F8FAFC] border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          { id: "work_orders", label: "Work Orders", kind: "work_orders" },
                          { id: "notifications", label: "Citizen Notifications", kind: "notifications" },
                          { id: "dispatch", label: "Dispatch Monitoring", kind: "work_orders" },
                          { id: "history", label: "Delivery History", kind: "notifications" },
                        ] as const
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => {
                            setOpsSubTab(tab.id);
                            setOpsKind(tab.kind);
                            setOpsPage(1);
                            setSelectedOpsItem(null);
                          }}
                          className={`h-8 px-3 rounded-lg text-xs font-semibold transition ${opsSubTab === tab.id
                            ? "bg-[#142B49] text-white"
                            : "bg-white text-[#142B49] border border-[#E2E8F0] hover:bg-[#F1F5F9]"
                            }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>
                    <span className="text-[11px] text-[#64748B]">Synthetic Demo Records</span>
                  </div>

                  {!opsData || opsData.items.length === 0 ? (
                    <div className="p-8 text-center text-xs text-[#64748B]">No records found.</div>
                  ) : (
                    <>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-[#F8FAFC]/60 text-[#64748B] border-b border-[#E2E8F0]">
                            <tr>
                              <th className="px-4 py-2.5 font-semibold">ID</th>
                              <th className="px-4 py-2.5 font-semibold">Grievance</th>
                              <th className="px-4 py-2.5 font-semibold">
                                {opsKind === "work_orders" ? "Department & Title" : "Channel & Message"}
                              </th>
                              <th className="px-4 py-2.5 font-semibold">Status / Target</th>
                              <th className="px-4 py-2.5 font-semibold text-right">Inspect</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#F1F5F9]">
                            {opsData.items.map((item, idx) => {
                              const idVal = String(item.work_order_id ?? item.notification_id ?? idx);
                              const isSel =
                                selectedOpsItem &&
                                String(selectedOpsItem.work_order_id ?? selectedOpsItem.notification_id) === idVal;
                              return (
                                <tr key={idVal} className={isSel ? "bg-[#F1F5F9]/70" : "hover:bg-[#F8FAFC]"}>
                                  <td className="px-4 py-2.5 font-semibold text-[#142B49] tabular-nums whitespace-nowrap">
                                    {idVal}
                                  </td>
                                  <td className="px-4 py-2.5 whitespace-nowrap">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        navigateSection("all_complaints", {
                                          grievanceId: String(item.grievance_id),
                                        })
                                      }
                                      className="font-semibold text-[#142B49] hover:underline"
                                    >
                                      {String(item.grievance_id)}
                                    </button>
                                  </td>
                                  <td className="px-4 py-2.5 max-w-xs truncate text-[#172B4D]">
                                    {opsKind === "work_orders"
                                      ? `${String(item.department_id)} · ${String(item.title)}`
                                      : `${String(item.channel)} · ${String(item.message)}`}
                                  </td>
                                  <td className="px-4 py-2.5 whitespace-nowrap">
                                    <span className="px-2 py-0.5 rounded-full bg-[#F1F5F9] text-[#142B49] text-[11px] font-semibold">
                                      {opsKind === "work_orders"
                                        ? String(item.status)
                                        : String(item.recipient_demo)}
                                    </span>
                                  </td>
                                  <td className="px-4 py-2.5 text-right">
                                    <button
                                      type="button"
                                      onClick={() => setSelectedOpsItem(item)}
                                      className="h-7 px-2.5 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] text-[#142B49] font-semibold hover:bg-[#F1F5F9]"
                                    >
                                      Details
                                    </button>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>

                      {opsData.total > opsData.pageSize && (
                        <div className="px-4 py-2.5 bg-[#F8FAFC] border-t border-[#E2E8F0] flex items-center justify-between text-xs">
                          <span className="text-[#64748B] tabular-nums">
                            Page {opsData.page} of {Math.ceil(opsData.total / opsData.pageSize)} ({opsData.total} total)
                          </span>
                          <div className="flex gap-1.5">
                            <button
                              type="button"
                              disabled={opsPage <= 1}
                              onClick={() => setOpsPage((p) => Math.max(1, p - 1))}
                              className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-[#E2E8F0] bg-white disabled:opacity-40"
                            >
                              <ChevronLeft className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              disabled={opsPage >= Math.ceil(opsData.total / opsData.pageSize)}
                              onClick={() => setOpsPage((p) => p + 1)}
                              className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-[#E2E8F0] bg-white disabled:opacity-40"
                            >
                              <ChevronRight className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>

                {/* Detail Drawer */}
                {selectedOpsItem && (
                  <div className="xl:col-span-4 bg-white rounded-xl border border-[#E2E8F0] p-4 space-y-3">
                    <div className="flex items-center justify-between border-b border-[#F1F5F9] pb-2.5">
                      <h3 className="text-sm font-semibold text-[#172B4D]">
                        {String(selectedOpsItem.work_order_id ?? selectedOpsItem.notification_id)}
                      </h3>
                      <button
                        type="button"
                        onClick={() => setSelectedOpsItem(null)}
                        className="text-xs font-semibold text-[#64748B] hover:text-[#172B4D]"
                      >
                        Close
                      </button>
                    </div>
                    <dl className="space-y-2 text-xs">
                      <div>
                        <dt className="text-[#64748B]">Grievance ID</dt>
                        <dd className="font-semibold text-[#142B49]">{String(selectedOpsItem.grievance_id)}</dd>
                      </div>
                      {selectedOpsItem.title !== undefined && (
                        <div>
                          <dt className="text-[#64748B]">Work Order Title</dt>
                          <dd className="text-[#172B4D]">{String(selectedOpsItem.title)}</dd>
                        </div>
                      )}
                      {selectedOpsItem.message !== undefined && (
                        <div>
                          <dt className="text-[#64748B]">Notification Message</dt>
                          <dd className="text-[#172B4D]">{String(selectedOpsItem.message)}</dd>
                        </div>
                      )}
                      <div>
                        <dt className="text-[#64748B]">Created At</dt>
                        <dd className="text-[#172B4D] tabular-nums">
                          {new Date(String(selectedOpsItem.created_at)).toLocaleString()}
                        </dd>
                      </div>
                    </dl>
                    <button
                      type="button"
                      onClick={() =>
                        navigateSection("all_complaints", {
                          grievanceId: String(selectedOpsItem.grievance_id),
                        })
                      }
                      className="w-full h-9 rounded-[10px] bg-[#142B49] hover:bg-[#1D3B63] text-white text-xs font-semibold"
                    >
                      Open Grievance in Command
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {section === "system_health" && (
            <div className="bg-white rounded-xl border border-[#E2E8F0] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-semibold text-[15px] text-[#172B4D]">
                    Agent Execution Traces (Local SQLite)
                  </h2>
                  <p className="text-xs text-[#64748B]">
                    Persisted 6-agent pipeline runs. No external telemetry claimed.
                  </p>
                </div>
              </div>

              {!opsData || opsData.items.length === 0 ? (
                <div className="p-6 text-center text-xs text-[#64748B]">No records found.</div>
              ) : (
                <>
                  <div className="divide-y divide-[#F1F5F9] border border-[#E2E8F0] rounded-xl text-xs">
                    {opsData.items.map((item, idx) => (
                      <div key={idx} className="p-3.5 flex flex-wrap items-center justify-between gap-2">
                        <>
                          <div className="space-y-0.5">
                            <div className="font-bold text-[#142B49]">
                              {String(item.trace_id)} • {String(item.grievance_id)}
                            </div>
                            <div className="text-[#64748B]">
                              {String(item.steps)} steps • {String(item.total_duration_ms)} ms •{" "}
                              {String(item.routing_decision ?? "")}
                            </div>
                          </div>
                          <a
                            href={`/api/traces/${encodeURIComponent(String(item.trace_id))}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-[#F1F5F9] text-[#142B49] font-semibold"
                          >
                            Inspect JSON <ExternalLink className="w-3 h-3" />
                          </a>
                        </>
                      </div>
                    ))}
                  </div>

                  {opsData.total > opsData.pageSize && (
                    <div className="flex items-center justify-between text-xs pt-1">
                      <span className="text-[#64748B]">
                        Page {opsData.page} of {Math.ceil(opsData.total / opsData.pageSize)} ({opsData.total} total)
                      </span>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          disabled={opsPage <= 1}
                          onClick={() => setOpsPage((p) => Math.max(1, p - 1))}
                          className="p-1.5 rounded border border-[#E2E8F0] bg-white disabled:opacity-40"
                        >
                          <ChevronLeft className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          disabled={opsPage >= Math.ceil(opsData.total / opsData.pageSize)}
                          onClick={() => setOpsPage((p) => p + 1)}
                          className="p-1.5 rounded border border-[#E2E8F0] bg-white disabled:opacity-40"
                        >
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

