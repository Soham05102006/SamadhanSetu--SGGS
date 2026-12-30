"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Image from "next/image";
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  CalendarCheck,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Clock,
  Download,
  ExternalLink,
  FileText,
  History,
  LayoutDashboard,
  Loader2,
  LogOut,
  MapPin,
  Menu,
  Monitor,
  Navigation,
  Play,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  UserCircle,
  X,
} from "lucide-react";
import { OfficerNavbar } from "@/components/officer/OfficerNavbar";
import { OfficerThemeProvider } from "@/components/officer/OfficerThemeContext";
import { performClientLogout } from "@/lib/logout-client";
import { ActiveSessionsPageView } from "@/components/profile/ActiveSessionsPageView";
import { UniversalProfilePage } from "@/components/profile/UniversalProfilePage";
import { StaffLeavePanel } from "@/components/StaffLeavePanel";
import { GoogleCalendarSettingsCard } from "@/components/field-staff/GoogleCalendarSettingsCard";
import { StaffCalendarView } from "@/components/field-staff/StaffCalendarView";
import { StaffMultiDeptTasksPanel } from "@/components/field-staff/StaffMultiDeptTasksPanel";
import {
  DetailPanelSkeleton,
  InlineRefreshIndicator,
  TableSkeleton,
} from "@/components/shared/LoadingSkeletons";
import { TaskEvidenceGallery } from "@/components/shared/TaskEvidenceGallery";
import { WorkPhotoDocumentation } from "@/components/shared/WorkPhotoDocumentation";
import {
  buildGoogleMapsDirectionsUrl,
  buildGoogleMapsSearchUrl,
  TaskLocationModal,
} from "@/components/shared/TaskLocationModal";
import { cachedFetchJson, invalidateClientCache } from "@/lib/client-cache";
import { guardFormKeyDown, shouldSubmitOnEnter } from "@/lib/keyboard";
import type {
  DepartmentRecord,
  SessionContext,
  StaffTaskEvidenceRecord,
  StaffTaskRecord,
} from "@/lib/types";

type StaffNavTab =
  | "dashboard"
  | "tasks"
  | "calendar"
  | "history"
  | "leave"
  | "reports"
  | "profile"
  | "sessions";

interface TaskKpi {
  total: number;
  pending: number;
  inProgress: number;
  awaitingVerification: number;
  completed: number;
  returned: number;
  overdue: number;
}

interface StaffNotificationItem {
  notification_id: string;
  grievance_id: string;
  message: string;
  created_at: string;
}

const STATUS_STYLE: Record<string, string> = {
  Assigned: "bg-sky-50 text-sky-800 border-sky-200",
  "In Progress": "bg-amber-50 text-amber-800 border-amber-200",
  "Evidence Submitted": "bg-indigo-50 text-indigo-800 border-indigo-200",
  "Under Review": "bg-indigo-50 text-indigo-800 border-indigo-200",
  "Returned for Correction": "bg-rose-50 text-rose-800 border-rose-200",
  Completed: "bg-emerald-50 text-emerald-800 border-emerald-200",
  Cancelled: "bg-slate-100 text-slate-600 border-slate-200",
};

const PRIORITY_STYLE: Record<string, string> = {
  CRITICAL: "bg-rose-100 text-rose-900 border-rose-300",
  HIGH: "bg-amber-100 text-amber-900 border-amber-300",
  MEDIUM: "bg-sky-100 text-sky-900 border-sky-300",
  LOW: "bg-slate-100 text-slate-700 border-slate-300",
};

const SECTION_META: Record<StaffNavTab, { title: string; subtitle: string }> = {
  dashboard: {
    title: "Department Staff Dashboard",
    subtitle: "Operational overview of assigned fieldwork, deadlines, and verification updates.",
  },
  tasks: {
    title: "My Assigned Tasks",
    subtitle: "Inspect complaint locations, update progress, and submit completion evidence.",
  },
  calendar: {
    title: "Task Calendar & Google Sync",
    subtitle: "Daily, weekly, and monthly schedule with due dates, submissions, and Google Calendar sync.",
  },
  history: {
    title: "Task History",
    subtitle: "Completed, returned, and reviewed fieldwork records with preserved evidence.",
  },
  leave: {
    title: "Leave Requests",
    subtitle: "Apply for leave and track officer/admin approval remarks.",
  },
  reports: {
    title: "Reports & Export",
    subtitle: "Download filtered task and completion summaries.",
  },
  profile: {
    title: "My Profile",
    subtitle: "View department assignment and manage permitted contact details.",
  },
  sessions: {
    title: "Active Session",
    subtitle: "Monitor signed-in devices and revoke unfamiliar sessions.",
  },
};

export function FieldStaffPortal({
  initialSession,
  departments = [],
}: {
  initialSession: SessionContext;
  departments?: DepartmentRecord[];
}) {
  const [tab, setTab] = useState<StaffNavTab>("dashboard");
  const [collapsed, setCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [tasks, setTasks] = useState<StaffTaskRecord[]>([]);
  const [kpi, setKpi] = useState<TaskKpi>({
    total: 0,
    pending: 0,
    inProgress: 0,
    awaitingVerification: 0,
    completed: 0,
    returned: 0,
    overdue: 0,
  });
  const [notifications, setNotifications] = useState<StaffNotificationItem[]>([]);
  const [statusFilter, setStatusFilter] = useState("ACTIVE");
  const [reportStatusFilter, setReportStatusFilter] = useState("ALL");
  const [historyFilter, setHistoryFilter] = useState<"Completed" | "Returned for Correction" | "Cancelled">("Completed");
  const [priorityFilter, setPriorityFilter] = useState("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [navbarSearch, setNavbarSearch] = useState("");
  const [loadingTasks, setLoadingTasks] = useState(true);

  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [taskDetail, setTaskDetail] = useState<{
    task: StaffTaskRecord;
    complaint: Record<string, unknown> | null;
    evidence: StaffTaskEvidenceRecord[];
  } | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [toast, setToast] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Map modal state
  const [mapTarget, setMapTarget] = useState<StaffTaskRecord | null>(null);

  // Evidence / Progress state
  const [progressNote, setProgressNote] = useState("");
  const [completionStatus, setCompletionStatus] = useState<"COMPLETED" | "INCOMPLETE">("COMPLETED");
  const [workPerformed, setWorkPerformed] = useState("");
  const [completionNotes, setCompletionNotes] = useState("");
  const [incompleteReason, setIncompleteReason] = useState("");
  const [evidenceFiles, setEvidenceFiles] = useState<File[]>([]);
  const [evidenceGps, setEvidenceGps] = useState<{ lat: number; lng: number; accuracy: number | null } | null>(null);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [evidencePreviews, setEvidencePreviews] = useState<string[]>([]);

  const notify = useCallback((type: "ok" | "err", text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 5000);
  }, []);

  const isDashboardTab = tab === "dashboard";
  const isHistoryTab = tab === "history";
  const isDataTab = isDashboardTab || tab === "tasks" || tab === "calendar" || tab === "history" || tab === "reports";

  const loadTasks = useCallback(
    async (force = false) => {
      setLoadingTasks(true);
      try {
        const params = new URLSearchParams();
        const effectiveStatus = isDashboardTab
          ? "ALL"
          : isHistoryTab
            ? historyFilter
            : tab === "reports"
              ? reportStatusFilter
              : statusFilter;
        const effectivePriority = isDashboardTab ? "ALL" : priorityFilter;
        const effectiveSearch = isDashboardTab ? "" : searchQuery.trim();
        if (effectiveStatus !== "ALL") params.set("status", effectiveStatus);
        if (effectivePriority !== "ALL") params.set("priority", effectivePriority);
        if (effectiveSearch) params.set("search", effectiveSearch);
        params.set("includeEvidence", "true");
        const url = `/api/field-staff/tasks?${params.toString()}`;
        if (force) invalidateClientCache("/api/field-staff/tasks");
        const data = await cachedFetchJson<{
          tasks?: StaffTaskRecord[];
          kpi?: TaskKpi;
        }>(url, 10_000);
        setTasks(data.tasks ?? []);
        if (data.kpi) setKpi(data.kpi);
      } finally {
        setLoadingTasks(false);
      }
    },
    [isDashboardTab, isHistoryTab, tab, statusFilter, reportStatusFilter, historyFilter, priorityFilter, searchQuery]
  );

  const loadNotifications = useCallback(async () => {
    try {
      const data = await cachedFetchJson<{ notifications?: StaffNotificationItem[] }>(
        "/api/field-staff/tasks?action=notifications",
        15_000
      );
      setNotifications(data.notifications ?? []);
    } catch {
      // Ignore transient notification errors
    }
  }, []);

  const loadTaskDetail = useCallback(async (taskId: string, force = false) => {
    setLoadingDetail(true);
    try {
      const url = `/api/field-staff/tasks/${encodeURIComponent(taskId)}`;
      if (force) invalidateClientCache(url);
      const data = await cachedFetchJson<{
        task: StaffTaskRecord;
        complaint: Record<string, unknown> | null;
        evidence: StaffTaskEvidenceRecord[];
      }>(url, 8_000);
      setTaskDetail(data);
    } finally {
      setLoadingDetail(false);
    }
  }, []);

  useEffect(() => {
    if (isDataTab) {
      void loadTasks();
    }
  }, [isDataTab, loadTasks]);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  useEffect(() => {
    if (selectedTaskId) void loadTaskDetail(selectedTaskId);
  }, [selectedTaskId, loadTaskDetail]);

  async function runTaskAction(
    taskId: string,
    action: "START_WORK" | "UPDATE_PROGRESS",
    note?: string
  ) {
    setBusyAction(true);
    try {
      const res = await fetch(`/api/field-staff/tasks/${encodeURIComponent(taskId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, note }),
      });
      const data = await res.json();
      if (!res.ok) {
        notify("err", data.error || "Action failed.");
      } else {
        notify("ok", action === "START_WORK" ? "Task started successfully." : "Progress updated.");
        setProgressNote("");
        invalidateClientCache("/api/field-staff/tasks");
        await Promise.all([loadTasks(true), loadTaskDetail(taskId, true)]);
      }
    } finally {
      setBusyAction(false);
    }
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;
    setEvidenceFiles((prev) => [...prev, ...files].slice(0, 4));
    const urls = files.map((f) => (f.type.startsWith("image/") ? URL.createObjectURL(f) : ""));
    setEvidencePreviews((prev) => [...prev, ...urls].slice(0, 4));
  }

  function removeFile(idx: number) {
    setEvidenceFiles((prev) => prev.filter((_, i) => i !== idx));
    setEvidencePreviews((prev) => prev.filter((_, i) => i !== idx));
  }

  async function handleSubmitEvidence(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedTaskId) return;
    setBusyAction(true);
    try {
      const form = new FormData();
      form.set("completionStatus", completionStatus);
      form.set("workPerformed", workPerformed);
      form.set("completionNotes", completionNotes);
      if (completionStatus === "INCOMPLETE") {
        form.set("incompleteReason", incompleteReason);
      }
      if (evidenceGps) {
        form.set("submittedLat", String(evidenceGps.lat));
        form.set("submittedLng", String(evidenceGps.lng));
        if (evidenceGps.accuracy !== null) {
          form.set("submittedAccuracyM", String(Math.round(evidenceGps.accuracy)));
        }
      }
      for (const f of evidenceFiles) {
        form.append("files", f);
      }
      const res = await fetch(`/api/field-staff/tasks/${encodeURIComponent(selectedTaskId)}`, {
        method: "POST",
        body: form,
      });
      const data = await res.json();
      if (!res.ok) {
        notify("err", data.error || "Failed to submit evidence.");
      } else {
        notify(
          "ok",
          completionStatus === "COMPLETED"
            ? "Evidence submitted for officer verification."
            : "Incomplete work report submitted."
        );
        setWorkPerformed("");
        setCompletionNotes("");
        setIncompleteReason("");
        setEvidenceFiles([]);
        setEvidencePreviews([]);
        setEvidenceGps(null);
        setGpsError(null);
        invalidateClientCache("/api/field-staff/tasks");
        await Promise.all([loadTasks(true), loadTaskDetail(selectedTaskId, true)]);
      }
    } finally {
      setBusyAction(false);
    }
  }

  async function logout() {
    await performClientLogout({ redirectTo: "/" });
  }

  const navGroups: Array<{
    group: string;
    items: Array<{ id: StaffNavTab; label: string; icon: typeof LayoutDashboard; badge?: number }>;
  }> = [
    {
      group: "WORKSPACE",
      items: [
        { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
        { id: "tasks", label: "My Assigned Tasks", icon: ClipboardList, badge: kpi.pending + kpi.inProgress + kpi.returned },
        { id: "calendar", label: "Task Calendar", icon: CalendarCheck },
        { id: "history", label: "Task History", icon: History },
      ],
    },
    {
      group: "MANAGEMENT",
      items: [
        { id: "leave", label: "Leave Requests", icon: CalendarCheck },
        { id: "reports", label: "Reports & Export", icon: FileText },
      ],
    },
    {
      group: "ACCOUNT",
      items: [
        { id: "profile", label: "My Profile", icon: UserCircle },
        { id: "sessions", label: "Active Session", icon: Monitor },
      ],
    },
  ];

  const upcomingDeadlines = useMemo(
    () =>
      tasks
        .filter((t) => t.due_date && t.status !== "Completed" && t.status !== "Cancelled")
        .sort((a, b) => String(a.due_date).localeCompare(String(b.due_date)))
        .slice(0, 4),
    [tasks]
  );

  const departmentLabel = useMemo(() => {
    const deptIds = Array.from(
      new Set(
        (initialSession.departmentIds && initialSession.departmentIds.length > 0
          ? initialSession.departmentIds
          : initialSession.departmentId
            ? [initialSession.departmentId]
            : []
        ).filter(Boolean)
      )
    );
    const resolvedFromCatalog = deptIds
      .map((id) => departments.find((d) => d.department_id === id)?.department_name)
      .filter((name): name is string => Boolean(name));
    if (resolvedFromCatalog.length > 0) return resolvedFromCatalog.join(", ");
    return tasks[0]?.department_name || deptIds.join(", ") || "Assigned Department";
  }, [departments, tasks, initialSession.departmentIds, initialSession.departmentId]);

  const deptCodeLabel = useMemo(() => {
    const deptIds = Array.from(
      new Set(
        (initialSession.departmentIds && initialSession.departmentIds.length > 0
          ? initialSession.departmentIds
          : initialSession.departmentId
            ? [initialSession.departmentId]
            : []
        ).filter(Boolean)
      )
    );
    return deptIds.join(", ") || "Staff";
  }, [initialSession.departmentIds, initialSession.departmentId]);

  const openTask = (t: StaffTaskRecord) => {
    setSelectedTaskId(t.task_id);
    setTab(t.status === "Completed" || t.status === "Cancelled" ? "history" : "tasks");
  };

  const selectTab = (next: StaffNavTab) => {
    setTab(next);
    setMobileNavOpen(false);
    if (next === "tasks" && statusFilter === "Completed") setStatusFilter("ACTIVE");
  };

  return (
    <OfficerThemeProvider>
      <div className="min-h-screen bg-[#F8FAFC] dark:bg-slate-950 text-[#0F172A] dark:text-slate-100 flex">
        {/* Mobile Backdrop */}
        {mobileNavOpen && (
          <div
            className="fixed inset-0 z-40 bg-slate-950/60 backdrop-blur-xs lg:hidden"
            onClick={() => setMobileNavOpen(false)}
          />
        )}

        {/* Sidebar (Warm Cream & Terracotta matching AppShell / AdminShell) */}
        <aside
          className={`officer-sidebar fixed lg:sticky top-0 left-0 z-50 h-screen bg-[#F5E8DC] text-[#2C1E16] border-r border-[#E2D1C2] flex flex-col justify-between transition-all duration-200 ${
            mobileNavOpen ? "translate-x-0 w-[256px]" : "-translate-x-full lg:translate-x-0"
          } ${collapsed ? "lg:w-[68px]" : "lg:w-[256px]"}`}
        >
          <div className="flex flex-col flex-1 min-h-0">
            {/* Brand Header (matching AppShell) */}
            <div className="officer-sidebar-header p-3.5 sm:p-4 pb-2 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="h-9 w-10 rounded-lg bg-[#FFFDFB] border border-[#E2D1C2] p-1 flex items-center justify-center shrink-0 shadow-2xs">
                  <Image
                    src="/brand/samadhansetu-mark.png"
                    alt="SamadhanSetu"
                    width={36}
                    height={24}
                    className="h-6 w-auto object-contain"
                  />
                </div>
                {!collapsed && (
                  <div className="min-w-0">
                    <p className="font-heading text-sm font-bold leading-tight text-[#2C1E16] truncate">
                      SamadhanSetu
                    </p>
                    <p className="text-[11px] font-medium text-[#8C4A2B] truncate">
                      Department Staff Portal
                    </p>
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => setCollapsed((c) => !c)}
                className="hidden lg:inline-flex p-1.5 rounded-lg text-[#6E5647] hover:bg-[#EAD7C5] hover:text-[#2C1E16] transition-colors cursor-pointer shrink-0"
                aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              >
                {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                className="lg:hidden p-2 rounded-lg text-[#6E5647] hover:bg-[#EAD7C5] hover:text-[#2C1E16] transition-colors cursor-pointer shrink-0"
                aria-label="Close navigation menu"
              >
                <X className="w-4.5 h-4.5" />
              </button>
            </div>

            {/* Staff Identity Block (matching AppShell officer card) */}
            {!collapsed && (
              <div className="mx-3.5 mt-2 bg-[#EFE0D1] rounded-xl p-3 border border-[#E2D1C2] space-y-2">
                <p className="text-[10px] uppercase tracking-wider font-semibold text-[#6E5647] flex items-center gap-1.5">
                  <UserCircle className="w-3.5 h-3.5 text-[#D9561F]" />
                  Active Department Staff
                </p>
                <div className="rounded-lg bg-[#FFFDFB] border border-[#E2D1C2] px-2.5 py-2 space-y-1">
                  <p className="text-xs font-bold text-[#2C1E16] leading-snug truncate">
                    {initialSession.actorName.split("—")[0]?.trim() || initialSession.actorName}
                  </p>
                  <p className="text-[11px] font-semibold text-[#D9561F] leading-snug truncate">
                    {deptCodeLabel} • {departmentLabel}
                  </p>
                </div>
                <p className="text-[10px] text-[#6E5647] leading-relaxed">
                  Viewing only your assigned department tasks &amp; details.
                </p>
              </div>
            )}

            {/* Grouped Navigation */}
            <nav className="flex-1 overflow-y-auto overscroll-contain px-3.5 py-3 space-y-4" aria-label="Department Staff navigation">
              {navGroups.map((grp) => (
                <div key={grp.group} className="space-y-1">
                  {!collapsed && (
                    <p className="px-2.5 text-[10px] font-semibold uppercase tracking-wider text-[#6E5647]">
                      {grp.group}
                    </p>
                  )}
                  {grp.items.map((item) => {
                    const Icon = item.icon;
                    const active = tab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => selectTab(item.id)}
                        title={collapsed ? item.label : undefined}
                        aria-current={active ? "page" : undefined}
                        className={`w-full min-h-[40px] flex items-center ${
                          collapsed ? "justify-center" : "justify-between"
                        } gap-2 px-3 py-2 rounded-xl text-[13px] lg:text-xs font-semibold transition-all duration-150 cursor-pointer whitespace-nowrap ${
                          active
                            ? "bg-[#F0D5C6] text-[#D9561F] ring-1 ring-[#D9561F]/25 shadow-2xs"
                            : "text-[#3D2B22] hover:bg-[#EAD7C5] hover:text-[#2C1E16]"
                        }`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <Icon
                            className={`w-4 h-4 shrink-0 ${active ? "text-[#D9561F]" : "text-[#8C4A2B]"}`}
                          />
                          {!collapsed && <span className="truncate">{item.label}</span>}
                        </span>
                        {!collapsed && item.badge !== undefined && item.badge > 0 && (
                          <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${active ? "bg-[#D9561F] text-white" : "bg-[#E2D1C2] text-[#3D2B22]"}`}>
                            {item.badge}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              ))}
            </nav>
          </div>

          {/* Bottom Account Footer (matching AppShell) */}
          <div className="officer-sidebar-footer p-3.5 border-t border-[#E2D1C2] space-y-2 shrink-0 bg-[#EFE0D1]">
            <button
              type="button"
              onClick={logout}
              title="Sign Out"
              className="flex items-center justify-center gap-2 w-full px-3 py-2 rounded-xl bg-[#FFFDFB] hover:bg-[#EAD7C5] text-xs font-semibold text-[#2C1E16] border border-[#E2D1C2] transition cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5 text-[#D9561F] shrink-0" />
              {!collapsed && <span>Sign Out</span>}
            </button>
          </div>
        </aside>

        {/* Main Content Column with Shared Top Navbar */}
        <div className="flex-1 min-w-0 flex flex-col">
          {/* Mobile Trigger Bar + Shared OfficerNavbar */}
          <div className="flex items-center bg-[#FFFDFB] dark:bg-slate-900 border-b border-[#E2E8F0] dark:border-slate-800 lg:block">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden ml-3 p-2 rounded-lg border border-[#E2E8F0] text-[#142B49] dark:text-slate-200 shrink-0"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex-1 min-w-0">
              <OfficerNavbar
                portalLabel="Department Staff Portal"
                title={SECTION_META[tab].title}
                subtitle={SECTION_META[tab].subtitle}
                isLoadingRoute={isDataTab && loadingTasks}
                session={initialSession}
                roleLabel="Department Staff"
                extraStatusChips={
                  <span className="px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 border border-[#E2E8F0] dark:border-slate-700 text-[11px] font-semibold text-[#142B49] dark:text-slate-200">
                    Dept: {deptCodeLabel}
                  </span>
                }
                search={{
                  value: navbarSearch,
                  onChange: setNavbarSearch,
                  onSubmit: (e) => {
                    e.preventDefault();
                    setSearchQuery(navbarSearch);
                    setTab("tasks");
                  },
                  onClear: () => {
                    setNavbarSearch("");
                    setSearchQuery("");
                  },
                  placeholder: "Search task ID, complaint ID, location...",
                  ariaLabel: "Search assigned tasks",
                }}
                alertCount={kpi.pending + kpi.returned + notifications.length}
                alertTitle="Staff Notifications"
                alerts={[
                  {
                    id: "stf-pending",
                    label: "Pending Assigned Tasks",
                    count: kpi.pending,
                    tone: "blue",
                    onClick: () => {
                      setStatusFilter("Assigned");
                      setTab("tasks");
                    },
                  },
                  {
                    id: "stf-returned",
                    label: "Returned for Correction",
                    count: kpi.returned,
                    tone: "rose",
                    onClick: () => {
                      setStatusFilter("Returned for Correction");
                      setTab("tasks");
                    },
                  },
                  ...notifications.slice(0, 3).map((n) => ({
                    id: n.notification_id,
                    label: n.message,
                    tone: "teal" as const,
                    onClick: () => setTab("tasks"),
                  })),
                ]}
                profileLinks={[
                  { label: "My Profile", onClick: () => selectTab("profile"), icon: "settings" },
                  { label: "Active Session", onClick: () => selectTab("sessions"), icon: "external" },
                  { label: "Sign Out", onClick: logout, icon: "logout" },
                ]}
              />
            </div>
          </div>

          <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto space-y-5">
            {toast && (
              <div
                role="alert"
                className={`rounded-xl border px-4 py-3 text-xs font-semibold flex items-center justify-between ${
                  toast.type === "ok"
                    ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                    : "bg-rose-50 border-rose-200 text-rose-900"
                }`}
              >
                <span>{toast.text}</span>
                <button type="button" onClick={() => setToast(null)}>
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* DASHBOARD */}
            {tab === "dashboard" && (() => {
              const completionRate = kpi.total > 0 ? Math.round((kpi.completed / kpi.total) * 100) : 0;
              const activeLoad = kpi.pending + kpi.inProgress + kpi.awaitingVerification + kpi.returned;
              const rawPersonName = (initialSession.actorName.split("—")[0]?.trim() || initialSession.actorName)
                .replace(/^(?:Adv\.|Dr\.|Prof\.|Capt\.|ASI|Inspector|Mr\.|Mrs\.|Ms\.|Shri|Smt\.)\s*/i, "")
                .trim();
              const staffFirstName = rawPersonName.split(/\s+/)[0] || "Staff";

              return (
                <div className="space-y-5">
                  {/* Operational Welcome & Quick-Action Hero */}
                  <div className="rounded-2xl border border-[#E9DDD0] dark:border-slate-800 bg-gradient-to-br from-[#FFFDFB] via-[#FDF8F3] to-[#FCEEE5]/70 dark:from-slate-900 dark:via-slate-900 dark:to-slate-800/80 p-5 shadow-2xs">
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                      <div className="space-y-1.5">
                        <div className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded-full bg-[#FCEEE5] dark:bg-slate-800 border border-[#E8D7C3] dark:border-slate-700 text-[11px] font-semibold text-[#C24A18] dark:text-[#E59866]">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#2F6B4F] animate-pulse" />
                          <span>{departmentLabel} • Live Field Ops</span>
                        </div>
                        <h2 className="text-xl sm:text-2xl font-bold text-[#15110E] dark:text-white tracking-tight">
                          Welcome back, {staffFirstName}
                        </h2>
                        <p className="text-xs text-[#6B615A] dark:text-slate-400">
                          {activeLoad === 0
                            ? `All ${kpi.total} assigned tasks are completed. Check Task History or reports anytime.`
                            : `You have ${activeLoad} active fieldwork task(s) requiring attention across ${departmentLabel}.`}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setStatusFilter("ACTIVE");
                            selectTab("tasks");
                          }}
                          className="h-9 px-3.5 rounded-xl bg-[#C24A18] hover:bg-[#A63D12] text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-2xs transition cursor-pointer"
                        >
                          <ClipboardList className="w-3.5 h-3.5" />
                          <span>My Tasks</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => selectTab("leave")}
                          className="h-9 px-3.5 rounded-xl border border-[#E9DDD0] dark:border-slate-700 bg-[#FFFDFB] dark:bg-slate-800 hover:bg-[#F7ECDF] dark:hover:bg-slate-700 text-xs font-semibold text-[#15110E] dark:text-slate-100 inline-flex items-center gap-1.5 transition cursor-pointer"
                        >
                          <CalendarCheck className="w-3.5 h-3.5 text-[#C24A18]" />
                          <span>Apply Leave</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => selectTab("reports")}
                          className="h-9 px-3.5 rounded-xl border border-[#E9DDD0] dark:border-slate-700 bg-[#FFFDFB] dark:bg-slate-800 hover:bg-[#F7ECDF] dark:hover:bg-slate-700 text-xs font-semibold text-[#15110E] dark:text-slate-100 inline-flex items-center gap-1.5 transition cursor-pointer"
                        >
                          <FileText className="w-3.5 h-3.5 text-[#2F6B4F]" />
                          <span>Reports</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void Promise.all([loadTasks(true), loadNotifications()])}
                          className="h-9 px-3 rounded-xl border border-[#E9DDD0] dark:border-slate-700 bg-[#FFFDFB] dark:bg-slate-800 hover:bg-[#F7ECDF] dark:hover:bg-slate-700 text-xs font-semibold text-[#15110E] dark:text-slate-100 inline-flex items-center gap-1.5 transition cursor-pointer"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 text-[#C24A18] ${loadingTasks ? "animate-spin" : ""}`} />
                          <span>Refresh</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Google Calendar Connection & Mobile Reminders */}
                  <GoogleCalendarSettingsCard onSynced={() => loadTasks(true)} />

                  {/* 6 Interactive Summary Cards */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                    {[
                      {
                        label: "Total Tasks",
                        value: kpi.total,
                        filter: "ALL",
                        icon: ClipboardList,
                        iconBg: "bg-[#FCEEE5] text-[#C24A18] dark:bg-slate-800 dark:text-[#E59866]",
                        valueColor: "text-[#15110E] dark:text-white",
                        accent: "border-[#E9DDD0] hover:border-[#C24A18]/50",
                      },
                      {
                        label: "Pending",
                        value: kpi.pending,
                        filter: "Assigned",
                        icon: Clock,
                        iconBg: "bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300",
                        valueColor: "text-sky-700 dark:text-sky-300",
                        accent: "border-[#E9DDD0] hover:border-sky-400",
                      },
                      {
                        label: "In Progress",
                        value: kpi.inProgress,
                        filter: "In Progress",
                        icon: Play,
                        iconBg: "bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300",
                        valueColor: "text-amber-700 dark:text-amber-300",
                        accent: "border-[#E9DDD0] hover:border-amber-400",
                      },
                      {
                        label: "Awaiting Review",
                        value: kpi.awaitingVerification,
                        filter: "AWAITING_VERIFICATION",
                        icon: ShieldCheck,
                        iconBg: "bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300",
                        valueColor: "text-indigo-700 dark:text-indigo-300",
                        accent: "border-[#E9DDD0] hover:border-indigo-400",
                      },
                      {
                        label: "Completed",
                        value: kpi.completed,
                        filter: "Completed",
                        icon: CheckCircle2,
                        iconBg: "bg-[#E3EFE6] text-[#2F6B4F] dark:bg-emerald-950/60 dark:text-emerald-300",
                        valueColor: "text-[#2F6B4F] dark:text-emerald-300",
                        accent: "border-[#CBE0D1] hover:border-[#2F6B4F]",
                      },
                      {
                        label: "Overdue",
                        value: kpi.overdue,
                        filter: "OVERDUE",
                        icon: AlertTriangle,
                        iconBg: "bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300",
                        valueColor: "text-rose-700 dark:text-rose-300",
                        accent: "border-[#E9DDD0] hover:border-rose-400",
                      },
                    ].map((card) => {
                      const CardIcon = card.icon;
                      return (
                        <button
                          key={card.label}
                          type="button"
                          onClick={() => {
                            if (card.filter === "Completed") {
                              setHistoryFilter("Completed");
                              setTab("history");
                            } else {
                              setStatusFilter(card.filter);
                              setTab("tasks");
                            }
                          }}
                          className={`group h-full text-left bg-[#FFFDFB] dark:bg-slate-900 rounded-xl border ${card.accent} dark:border-slate-800 p-3.5 hover:-translate-y-0.5 hover:shadow-sm transition-all flex flex-col justify-between cursor-pointer`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-[11px] font-semibold text-[#6B615A] dark:text-slate-400">
                              {card.label}
                            </p>
                            <span
                              className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${card.iconBg}`}
                            >
                              <CardIcon className="w-3.5 h-3.5" />
                            </span>
                          </div>
                          <p className={`text-2xl font-bold mt-2 tabular-nums ${card.valueColor}`}>
                            {card.value}
                          </p>
                        </button>
                      );
                    })}
                  </div>

                  {/* Balanced 12-Col Operational Grid */}
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
                    {/* Left: Recent Assigned Tasks */}
                    <div className="lg:col-span-7 h-full flex flex-col bg-[#FFFDFB] dark:bg-slate-900 rounded-2xl border border-[#E9DDD0] dark:border-slate-800 p-5 space-y-3.5 shadow-2xs">
                      <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#EFE5DA] dark:border-slate-800">
                        <div className="flex items-center gap-2">
                          <h3 className="text-sm font-bold text-[#15110E] dark:text-white">
                            Recent Assigned Tasks
                          </h3>
                          <span className="px-2 py-0.5 rounded-full bg-[#FBF4EC] dark:bg-slate-800 border border-[#E9DDD0] dark:border-slate-700 text-[10px] font-bold text-[#6B615A] dark:text-slate-300 tabular-nums">
                            {Math.min(5, tasks.length)} of {tasks.length}
                          </span>
                        </div>
                        <div className="flex items-center gap-3">
                          <InlineRefreshIndicator active={loadingTasks && tasks.length > 0} />
                          <button
                            type="button"
                            onClick={() => {
                              setStatusFilter("ALL");
                              setTab("tasks");
                            }}
                            className="text-xs font-semibold text-[#C24A18] hover:underline inline-flex items-center gap-1 cursor-pointer"
                          >
                            <span>View All Tasks</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                      {loadingTasks && tasks.length === 0 ? (
                        <TableSkeleton rows={4} />
                      ) : tasks.length === 0 ? (
                        <div className="py-10 text-center text-xs text-[#6B615A] dark:text-slate-400 space-y-2">
                          <ClipboardList className="w-7 h-7 text-[#C24A18]/60 mx-auto" />
                          <p className="font-semibold text-[#15110E] dark:text-slate-200">
                            No assigned tasks yet
                          </p>
                          <p>Tasks assigned by your Departmental Officer will appear here.</p>
                        </div>
                      ) : (
                        <div className="space-y-2.5">
                          {tasks.slice(0, 5).map((t) => (
                            <div
                              key={t.task_id}
                              className="rounded-xl border border-[#E9DDD0] dark:border-slate-700 bg-[#FDF8F3]/70 dark:bg-slate-800/60 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#FFFDFB] hover:border-[#C24A18]/45 dark:hover:border-slate-500 transition-all"
                            >
                              <div className="min-w-0 space-y-1.5">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="text-xs font-mono font-bold text-[#15110E] dark:text-slate-100">
                                    {t.task_id}
                                  </span>
                                  <span className="px-1.5 py-0.5 rounded bg-[#FFFDFB] dark:bg-slate-900 border border-[#E9DDD0] dark:border-slate-700 text-[10px] font-mono font-semibold text-[#6B615A] dark:text-slate-400">
                                    {t.grievance_id}
                                  </span>
                                  <span
                                    className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                                      PRIORITY_STYLE[t.priority] ?? ""
                                    }`}
                                  >
                                    {t.priority}
                                  </span>
                                  <span
                                    className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                                      STATUS_STYLE[t.status] ?? ""
                                    }`}
                                  >
                                    {t.status}
                                  </span>
                                </div>
                                <p className="text-xs sm:text-[13px] font-semibold text-[#15110E] dark:text-slate-100 truncate">
                                  {t.title}
                                </p>
                                <p className="text-[11px] text-[#6B615A] dark:text-slate-400 flex flex-wrap items-center gap-2">
                                  <span className="inline-flex items-center gap-1">
                                    <MapPin className="w-3 h-3 text-[#C24A18]" />
                                    {t.location_text || t.taluka}
                                  </span>
                                  {t.due_date && (
                                    <span className="inline-flex items-center gap-1 text-[#C24A18] font-medium">
                                      <Clock className="w-3 h-3" />
                                      Due {t.due_date}
                                    </span>
                                  )}
                                </p>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => openTask(t)}
                                  className="h-8 px-3 rounded-lg bg-[#C24A18] hover:bg-[#A63D12] text-white text-[11px] font-semibold inline-flex items-center gap-1 shadow-2xs transition cursor-pointer"
                                >
                                  <span>View Task</span>
                                  <ArrowRight className="w-3 h-3" />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Right: Work Distribution & Deadlines */}
                    <div className="lg:col-span-5 flex flex-col gap-4 h-full">
                      <div className="bg-[#FFFDFB] dark:bg-slate-900 rounded-2xl border border-[#E9DDD0] dark:border-slate-800 p-5 space-y-4 shadow-2xs">
                        <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#EFE5DA] dark:border-slate-800">
                          <div>
                            <h3 className="text-sm font-bold text-[#15110E] dark:text-white">
                              Work Distribution
                            </h3>
                            <p className="text-[11px] text-[#6B615A] dark:text-slate-400">
                              Task status breakdown
                            </p>
                          </div>
                          <div className="px-2.5 py-1 rounded-lg bg-[#E3EFE6] dark:bg-emerald-950/60 border border-[#CBE0D1] dark:border-emerald-800 text-xs font-bold text-[#2F6B4F] dark:text-emerald-300 tabular-nums">
                            {completionRate}% Complete
                          </div>
                        </div>

                        <div className="space-y-3">
                          {[
                            { label: "Pending", count: kpi.pending, color: "bg-sky-600", dot: "bg-sky-600" },
                            { label: "In Progress", count: kpi.inProgress, color: "bg-amber-500", dot: "bg-amber-500" },
                            { label: "Awaiting Verification", count: kpi.awaitingVerification, color: "bg-indigo-600", dot: "bg-indigo-600" },
                            { label: "Completed", count: kpi.completed, color: "bg-[#2F6B4F]", dot: "bg-[#2F6B4F]" },
                          ].map((row) => {
                            const pct = kpi.total > 0 ? Math.round((row.count / kpi.total) * 100) : 0;
                            return (
                              <div key={row.label} className="space-y-1.5 text-xs">
                                <div className="flex items-center justify-between font-medium">
                                  <span className="inline-flex items-center gap-2 text-[#2B2420] dark:text-slate-200">
                                    <span className={`w-2 h-2 rounded-full ${row.dot}`} />
                                    {row.label}
                                  </span>
                                  <span className="tabular-nums font-bold text-[#15110E] dark:text-white">
                                    {row.count} <span className="text-[#6B615A] dark:text-slate-400 font-normal">({pct}%)</span>
                                  </span>
                                </div>
                                <div className="h-2 rounded-full bg-[#F7ECDF] dark:bg-slate-800 overflow-hidden">
                                  <div
                                    className={`h-full rounded-full transition-all duration-500 ${row.color}`}
                                    style={{ width: `${pct}%` }}
                                  />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      <div className="flex-1 bg-[#FFFDFB] dark:bg-slate-900 rounded-2xl border border-[#E9DDD0] dark:border-slate-800 p-5 space-y-3 shadow-2xs flex flex-col">
                        <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#EFE5DA] dark:border-slate-800">
                          <h3 className="text-sm font-bold text-[#15110E] dark:text-white">
                            Upcoming Deadlines
                          </h3>
                          <Clock className="w-4 h-4 text-[#C24A18]" />
                        </div>
                        {upcomingDeadlines.length === 0 ? (
                          <div className="flex-1 flex flex-col items-center justify-center text-center py-4 px-3 rounded-xl bg-[#FDF8F3] dark:bg-slate-800/50 border border-dashed border-[#E9DDD0] dark:border-slate-700 space-y-1.5">
                            <CheckCircle2 className="w-6 h-6 text-[#2F6B4F]" />
                            <p className="text-xs font-bold text-[#15110E] dark:text-white">
                              All Caught Up!
                            </p>
                            <p className="text-[11px] text-[#6B615A] dark:text-slate-400 max-w-xs">
                              No pending task deadlines scheduled. Completed records are saved in Task History.
                            </p>
                            <button
                              type="button"
                              onClick={() => selectTab("history")}
                              className="mt-1 text-[11px] font-semibold text-[#C24A18] hover:underline cursor-pointer"
                            >
                              Open Task History →
                            </button>
                          </div>
                        ) : (
                          <div className="space-y-2">
                            {upcomingDeadlines.map((d) => (
                              <button
                                key={d.task_id}
                                type="button"
                                onClick={() => openTask(d)}
                                className="w-full text-left rounded-xl border border-[#E9DDD0] dark:border-slate-700 bg-[#FDF8F3]/70 dark:bg-slate-800/60 p-3 text-xs flex items-center justify-between gap-2 hover:bg-[#FFFDFB] hover:border-[#C24A18]/50 dark:hover:bg-slate-800 transition cursor-pointer"
                              >
                                <div className="min-w-0">
                                  <p className="font-semibold text-[#15110E] dark:text-slate-100 truncate">
                                    {d.title}
                                  </p>
                                  <p className="text-[11px] text-[#6B615A] dark:text-slate-400">
                                    {d.task_id} • {d.status}
                                  </p>
                                </div>
                                <span className="px-2 py-0.5 rounded-md bg-[#FCEEE5] text-[11px] font-mono font-semibold text-[#C24A18] shrink-0">
                                  {d.due_date}
                                </span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Full-width Recent Activity */}
                  <div className="bg-[#FFFDFB] dark:bg-slate-900 rounded-2xl border border-[#E9DDD0] dark:border-slate-800 p-5 space-y-3.5 shadow-2xs">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#EFE5DA] dark:border-slate-800">
                      <div className="flex items-center gap-2">
                        <Bell className="w-4 h-4 text-[#C24A18]" />
                        <h3 className="text-sm font-bold text-[#15110E] dark:text-white">
                          Recent Activity &amp; Review Updates
                        </h3>
                      </div>
                      <span className="text-[11px] text-[#6B615A] dark:text-slate-400">
                        Latest task assignments &amp; officer verification logs
                      </span>
                    </div>
                    {notifications.length === 0 ? (
                      <p className="text-xs text-[#6B615A] dark:text-slate-400 py-2">
                        No recent task alerts recorded.
                      </p>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {notifications.slice(0, 6).map((n) => {
                          const msgLower = n.message.toLowerCase();
                          const isCompleted = msgLower.includes("completed") || msgLower.includes("approved");
                          const isReturned = msgLower.includes("returned") || msgLower.includes("correction");
                          const IconComp = isCompleted
                            ? CheckCircle2
                            : isReturned
                              ? AlertTriangle
                              : ClipboardList;
                          const iconClass = isCompleted
                            ? "bg-[#E3EFE6] text-[#2F6B4F]"
                            : isReturned
                              ? "bg-rose-50 text-rose-700"
                              : "bg-[#FCEEE5] text-[#C24A18]";
                          return (
                            <div
                              key={n.notification_id}
                              className="rounded-xl bg-[#FDF8F3]/80 dark:bg-slate-800/60 border border-[#E9DDD0] dark:border-slate-700 px-3.5 py-3 text-xs flex items-start gap-3"
                            >
                              <span
                                className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${iconClass}`}
                              >
                                <IconComp className="w-3.5 h-3.5" />
                              </span>
                              <div className="min-w-0 flex-1 space-y-1">
                                <p className="text-[#15110E] dark:text-slate-100 font-medium leading-snug">
                                  {n.message}
                                </p>
                                <div className="flex items-center gap-2 text-[10px] text-[#6B615A] dark:text-slate-400">
                                  <Clock className="w-3 h-3" />
                                  <span>{n.created_at.slice(0, 16).replace("T", " ")}</span>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}

            {/* MY ASSIGNED TASKS (Active Fieldwork Workspace) */}
            {tab === "tasks" && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-bold text-[#142B49] dark:text-white">
                      My Assigned Tasks ({tasks.length})
                    </h2>
                    <p className="text-xs text-[#64748B]">
                      Active fieldwork queue — start assigned work, log progress, and upload photo evidence.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                    <div className="relative flex-1 sm:w-56">
                      <Search className="w-3.5 h-3.5 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search task, ID, location..."
                        className="w-full h-9 pl-8 pr-3 rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-[#0F172A] dark:text-slate-100"
                      />
                    </div>
                    <select
                      value={statusFilter}
                      onChange={(e) => setStatusFilter(e.target.value)}
                      className="h-9 px-2.5 rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-[#0F172A] dark:text-slate-100"
                    >
                      <option value="ACTIVE">Active Tasks (Open)</option>
                      <option value="Assigned">Pending (Assigned)</option>
                      <option value="In Progress">In Progress</option>
                      <option value="AWAITING_VERIFICATION">Awaiting Verification</option>
                      <option value="Returned for Correction">Returned for Correction</option>
                      <option value="OVERDUE">Overdue</option>
                      <option value="ALL">All Tasks (incl. Completed)</option>
                    </select>
                    <select
                      value={priorityFilter}
                      onChange={(e) => setPriorityFilter(e.target.value)}
                      className="h-9 px-2.5 rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-[#0F172A] dark:text-slate-100"
                    >
                      <option value="ALL">All Priorities</option>
                      <option value="CRITICAL">Critical</option>
                      <option value="HIGH">High</option>
                      <option value="MEDIUM">Medium</option>
                      <option value="LOW">Low</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                  {/* Task List */}
                  <div className="lg:col-span-5 space-y-2.5">
                    {loadingTasks && tasks.length === 0 ? (
                      <div className="bg-white dark:bg-slate-900 rounded-xl border border-[#E2E8F0] dark:border-slate-800">
                        <TableSkeleton rows={5} />
                      </div>
                    ) : tasks.length === 0 ? (
                      <div className="bg-white dark:bg-slate-900 rounded-xl border border-[#E2E8F0] dark:border-slate-800 p-8 text-center space-y-2.5">
                        <CheckCircle2 className="w-8 h-8 text-[#2F6B4F] mx-auto" />
                        <p className="text-sm font-bold text-[#142B49] dark:text-white">
                          {statusFilter === "ACTIVE"
                            ? "No active fieldwork tasks pending!"
                            : "No tasks match your filters."}
                        </p>
                        <p className="text-xs text-[#64748B] dark:text-slate-400">
                          {statusFilter === "ACTIVE"
                            ? "Completed work has been archived in Task History. New tasks assigned by your officer will appear here."
                            : "Try clearing search or changing the status filter."}
                        </p>
                        {statusFilter === "ACTIVE" && (
                          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => selectTab("history")}
                              className="h-8 px-3 rounded-lg bg-[#C24A18] hover:bg-[#A63D12] text-white text-xs font-semibold cursor-pointer"
                            >
                              Open Task History →
                            </button>
                            <button
                              type="button"
                              onClick={() => setStatusFilter("ALL")}
                              className="h-8 px-3 rounded-lg border border-[#E2E8F0] bg-white hover:bg-slate-50 text-[#142B49] text-xs font-semibold cursor-pointer"
                            >
                              Show All ({kpi.total})
                            </button>
                          </div>
                        )}
                      </div>
                    ) : (
                      tasks.map((t) => (
                        <div
                          key={t.task_id}
                          onClick={() => setSelectedTaskId(t.task_id)}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") setSelectedTaskId(t.task_id);
                          }}
                          className={`w-full text-left bg-white dark:bg-slate-900 rounded-xl border p-3.5 space-y-2 transition cursor-pointer ${
                            selectedTaskId === t.task_id
                              ? "border-[#C24A18] ring-2 ring-[#C24A18]/15"
                              : "border-[#E2E8F0] dark:border-slate-800 hover:border-[#142B49]/40 dark:hover:border-slate-600"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-mono font-bold text-[#142B49] dark:text-slate-100">
                              {t.task_id} • {t.grievance_id}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                                PRIORITY_STYLE[t.priority] ?? ""
                              }`}
                            >
                              {t.priority}
                            </span>
                          </div>
                          <p className="text-sm font-semibold text-[#0F172A] dark:text-slate-100">{t.title}</p>
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#64748B] dark:text-slate-400">
                            <span className="inline-flex items-center gap-1 truncate">
                              <MapPin className="w-3 h-3 text-[#C24A18]" />
                              {t.location_text || t.taluka}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                                STATUS_STYLE[t.status] ?? ""
                              }`}
                            >
                              {t.status}
                            </span>
                          </div>
                          <div className="flex items-center justify-between pt-1 border-t border-[#F1F5F9] dark:border-slate-800">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setMapTarget(t);
                              }}
                              className="text-[11px] font-semibold text-[#C24A18] hover:underline inline-flex items-center gap-1 cursor-pointer"
                            >
                              <MapPin className="w-3 h-3" /> View Location
                            </button>
                            <span className="text-[11px] font-semibold text-[#142B49] dark:text-slate-200">
                              {t.status === "Completed" ? "View Evidence →" : "Open Task →"}
                            </span>
                          </div>
                        </div>
                      ))
                    )}
                  </div>

                  {/* Task Detail + Map + Evidence Gallery */}
                  <div className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-xl border border-[#E2E8F0] dark:border-slate-800 p-4 sm:p-5 space-y-4">
                    {!selectedTaskId ? (
                      <div className="py-14 text-center text-xs text-[#64748B]">
                        Select a task from the list to inspect complaint details, open the map, and manage evidence.
                      </div>
                    ) : loadingDetail && !taskDetail ? (
                      <DetailPanelSkeleton />
                    ) : !taskDetail ? (
                      <div className="py-14 text-center text-xs text-[#64748B]">
                        Unable to load task details.
                      </div>
                    ) : (
                      <>
                        <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#E2E8F0] pb-3">
                          <div>
                            <p className="text-xs font-mono font-bold text-[#C24A18]">
                              {taskDetail.task.task_id} • Complaint {taskDetail.task.grievance_id}
                            </p>
                            <h3 className="text-base font-bold text-[#142B49] mt-0.5">
                              {taskDetail.task.title}
                            </h3>
                          </div>
                          <span
                            className={`px-2.5 py-1 rounded-full text-xs font-semibold border ${
                              STATUS_STYLE[taskDetail.task.status] ?? ""
                            }`}
                          >
                            {taskDetail.task.status}
                          </span>
                        </div>

                        {taskDetail.task.status === "Returned for Correction" &&
                          taskDetail.task.reviewer_comment && (
                            <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-900 flex items-start gap-2">
                              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                              <div>
                                <p className="font-bold">Officer Returned for Correction</p>
                                <p className="mt-0.5">{taskDetail.task.reviewer_comment}</p>
                              </div>
                            </div>
                          )}

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                          <div className="rounded-lg bg-[#F8FAFC] dark:bg-slate-800/70 border border-[#E2E8F0] dark:border-slate-700 p-3">
                            <p className="text-[11px] font-semibold text-[#64748B] dark:text-slate-400">Department</p>
                            <p className="font-semibold text-[#0F172A] dark:text-slate-100 mt-0.5">
                              {taskDetail.task.department_name || taskDetail.task.department_id}
                            </p>
                            <p className="text-[11px] text-[#64748B] dark:text-slate-400 mt-1">
                              Assigned: {taskDetail.task.created_at.slice(0, 10)}
                              {taskDetail.task.due_date ? ` • Due: ${taskDetail.task.due_date}` : ""}
                            </p>
                          </div>
                          <div className="rounded-lg bg-[#F8FAFC] dark:bg-slate-800/70 border border-[#E2E8F0] dark:border-slate-700 p-3 space-y-2">
                            <div>
                              <p className="text-[11px] font-semibold text-[#64748B] dark:text-slate-400">Location</p>
                              <p className="font-semibold text-[#0F172A] dark:text-slate-100 mt-0.5">
                                {taskDetail.task.location_text || taskDetail.task.taluka || "Location unavailable"}
                              </p>
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              <button
                                type="button"
                                onClick={() => setMapTarget(taskDetail.task)}
                                className="h-7 px-2.5 rounded-lg bg-[#142B49] text-white text-[11px] font-semibold inline-flex items-center gap-1"
                              >
                                <MapPin className="w-3 h-3" /> View Map
                              </button>
                              {buildGoogleMapsSearchUrl(
                                taskDetail.task.taluka,
                                taskDetail.task.locality,
                                taskDetail.task.location_text
                              ) && (
                                <a
                                  href={
                                    buildGoogleMapsDirectionsUrl(
                                      taskDetail.task.taluka,
                                      taskDetail.task.locality,
                                      taskDetail.task.location_text
                                    ) ?? "#"
                                  }
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="h-7 px-2.5 rounded-lg bg-[#C24A18] text-white text-[11px] font-semibold inline-flex items-center gap-1"
                                >
                                  <Navigation className="w-3 h-3" /> Google Maps
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="rounded-lg bg-[#F8FAFC] dark:bg-slate-800/70 border border-[#E2E8F0] dark:border-slate-700 p-3 text-xs space-y-1">
                          <p className="text-[11px] font-semibold text-[#64748B] dark:text-slate-400">
                            Department Instructions &amp; Complaint Context
                          </p>
                          <p className="text-[#0F172A] dark:text-slate-100 leading-relaxed">
                            {taskDetail.task.instructions || "Inspect the site and submit completion evidence."}
                          </p>
                        </div>

                        {taskDetail.task.status !== "Completed" &&
                          taskDetail.task.status !== "Cancelled" && (
                            <div className="space-y-4 border-t border-[#E2E8F0] pt-4">
                              {taskDetail.task.status === "Assigned" && (
                                <button
                                  type="button"
                                  disabled={busyAction}
                                  onClick={() =>
                                    void runTaskAction(taskDetail.task.task_id, "START_WORK")
                                  }
                                  className="h-10 px-4 rounded-lg bg-[#142B49] hover:bg-[#0F223B] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                                >
                                  <Play className="w-3.5 h-3.5" />
                                  Start Work
                                </button>
                              )}

                              <div className="flex flex-wrap gap-2">
                                <input
                                  type="text"
                                  value={progressNote}
                                  onChange={(e) => setProgressNote(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (
                                      progressNote.trim() &&
                                      shouldSubmitOnEnter(e, { busy: busyAction })
                                    ) {
                                      e.preventDefault();
                                      void runTaskAction(
                                        taskDetail.task.task_id,
                                        "UPDATE_PROGRESS",
                                        progressNote
                                      );
                                    }
                                  }}
                                  placeholder="Quick progress update..."
                                  className="flex-1 min-w-[200px] h-9 px-3 rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-[#0F172A] dark:text-slate-100"
                                />
                                <button
                                  type="button"
                                  disabled={busyAction || !progressNote.trim()}
                                  onClick={() =>
                                    void runTaskAction(
                                      taskDetail.task.task_id,
                                      "UPDATE_PROGRESS",
                                      progressNote
                                    )
                                  }
                                  className="h-9 px-3 rounded-lg border border-[#E2E8F0] bg-white hover:bg-[#F1F5F9] text-xs font-semibold disabled:opacity-50"
                                >
                                  Update Progress
                                </button>
                              </div>

                              <form
                                onSubmit={handleSubmitEvidence}
                                onKeyDown={(e) => guardFormKeyDown(e, busyAction)}
                                className="space-y-3 bg-[#F8FAFC] dark:bg-slate-800/70 rounded-xl border border-[#E2E8F0] dark:border-slate-700 p-3.5"
                              >
                                <p className="text-xs font-bold text-[#142B49] dark:text-white">
                                  Submit Completion &amp; Photo Evidence
                                </p>

                                <div className="flex gap-2">
                                  {(["COMPLETED", "INCOMPLETE"] as const).map((st) => (
                                    <button
                                      key={st}
                                      type="button"
                                      onClick={() => setCompletionStatus(st)}
                                      className={`flex-1 h-9 rounded-lg text-xs font-semibold border transition ${
                                        completionStatus === st
                                          ? st === "COMPLETED"
                                            ? "bg-emerald-700 text-white border-emerald-700"
                                            : "bg-amber-600 text-white border-amber-600"
                                          : "bg-white text-[#475569] border-[#E2E8F0]"
                                      }`}
                                    >
                                      {st === "COMPLETED" ? "Work Completed" : "Work Incomplete"}
                                    </button>
                                  ))}
                                </div>

                                <input
                                  type="text"
                                  required
                                  value={workPerformed}
                                  onChange={(e) => setWorkPerformed(e.target.value)}
                                  placeholder="Work performed (e.g., Repaired pipeline valve)"
                                  className="w-full h-9 px-3 rounded-lg border border-[#E2E8F0] bg-white text-xs"
                                />

                                <textarea
                                  rows={2}
                                  value={completionNotes}
                                  onChange={(e) => setCompletionNotes(e.target.value)}
                                  placeholder="Completion notes..."
                                  className="w-full p-2.5 rounded-lg border border-[#E2E8F0] bg-white text-xs"
                                />

                                {completionStatus === "INCOMPLETE" && (
                                  <input
                                    type="text"
                                    required
                                    value={incompleteReason}
                                    onChange={(e) => setIncompleteReason(e.target.value)}
                                    placeholder="Reason work could not be completed"
                                    className="w-full h-9 px-3 rounded-lg border border-amber-300 bg-white text-xs"
                                  />
                                )}

                                <div className="space-y-2">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <label className="inline-flex items-center gap-2 h-9 px-3 rounded-lg border border-dashed border-[#94A3B8] bg-white text-xs font-semibold text-[#142B49] cursor-pointer">
                                      <Upload className="w-3.5 h-3.5" />
                                      Attach Photo / Evidence
                                      <input
                                        type="file"
                                        accept="image/jpeg,image/png,image/webp,application/pdf"
                                        capture="environment"
                                        multiple
                                        onChange={handleFileChange}
                                        className="hidden"
                                      />
                                    </label>
                                    <button
                                      type="button"
                                      disabled={gpsLoading}
                                      onClick={() => {
                                        if (typeof navigator === "undefined" || !navigator.geolocation) {
                                          setGpsError("Geolocation is not supported by this browser.");
                                          return;
                                        }
                                        setGpsLoading(true);
                                        setGpsError(null);
                                        navigator.geolocation.getCurrentPosition(
                                          (pos) => {
                                            setEvidenceGps({
                                              lat: Math.round(pos.coords.latitude * 1e6) / 1e6,
                                              lng: Math.round(pos.coords.longitude * 1e6) / 1e6,
                                              accuracy: Number.isFinite(pos.coords.accuracy) ? pos.coords.accuracy : null,
                                            });
                                            setGpsLoading(false);
                                          },
                                          (err) => {
                                            setGpsError(err.message || "Location permission denied.");
                                            setGpsLoading(false);
                                          },
                                          { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
                                        );
                                      }}
                                      className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-[#CBD5E1] bg-white text-xs font-semibold text-[#142B49] hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                                    >
                                      {gpsLoading ? "Capturing GPS..." : evidenceGps ? "Update GPS" : "Attach Site GPS"}
                                    </button>
                                  </div>
                                  {evidenceGps && (
                                    <div className="text-[11px] text-emerald-700 font-medium">
                                      GPS attached: {evidenceGps.lat.toFixed(5)}, {evidenceGps.lng.toFixed(5)}
                                      {evidenceGps.accuracy !== null ? ` (±${Math.round(evidenceGps.accuracy)}m)` : ""}
                                    </div>
                                  )}
                                  {gpsError && (
                                    <div className="text-[11px] text-amber-700 font-medium">{gpsError}</div>
                                  )}
                                  {evidenceFiles.length > 0 && (
                                    <div className="flex flex-wrap gap-2">
                                      {evidenceFiles.map((f, i) => (
                                        <div
                                          key={`${f.name}-${i}`}
                                          className="flex items-center gap-1.5 bg-white border border-[#E2E8F0] rounded-lg px-2 py-1 text-[11px]"
                                        >
                                          {evidencePreviews[i] && (
                                            <img
                                              src={evidencePreviews[i]}
                                              alt={f.name}
                                              className="w-7 h-7 object-cover rounded"
                                            />
                                          )}
                                          <span className="truncate max-w-[120px]">{f.name}</span>
                                          <button
                                            type="button"
                                            onClick={() => removeFile(i)}
                                            className="text-rose-600"
                                          >
                                            <Trash2 className="w-3.5 h-3.5" />
                                          </button>
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </div>

                                <button
                                  type="submit"
                                  disabled={busyAction}
                                  className="w-full h-10 rounded-lg bg-[#C24A18] hover:bg-[#A63D12] disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                                >
                                  {busyAction && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                                  <CheckCircle2 className="w-4 h-4" />
                                  Submit for Officer Verification
                                </button>
                              </form>
                            </div>
                          )}

                        <div className="space-y-2 border-t border-[#E2E8F0] dark:border-slate-800 pt-3">
                          <p className="text-xs font-bold text-[#142B49] dark:text-white">
                            Submitted Evidence &amp; Photos ({taskDetail.evidence.length})
                          </p>
                          <TaskEvidenceGallery evidence={taskDetail.evidence} />
                        </div>

                        {taskDetail.task.grievance_id && (
                          <div className="pt-2">
                            <WorkPhotoDocumentation
                              grievanceId={taskDetail.task.grievance_id}
                              mode="STAFF"
                              onUpdated={async () => {
                                if (selectedTaskId) {
                                  await Promise.all([loadTasks(true), loadTaskDetail(selectedTaskId, true)]);
                                }
                              }}
                            />
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>
                <StaffMultiDeptTasksPanel
                  currentUserId={initialSession.userId}
                  onUpdated={() => void loadTasks(true)}
                />
              </div>
            )}

            {/* TASK HISTORY (Distinct Chronological Archive & Evidence Log) */}
            {tab === "history" && (
              <div className="space-y-5">
                <div className="rounded-2xl border border-[#E9DDD0] dark:border-slate-800 bg-[#FFFDFB] dark:bg-slate-900 p-5 shadow-2xs space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <span className="w-10 h-10 rounded-xl bg-[#E3EFE6] dark:bg-emerald-950/60 text-[#2F6B4F] dark:text-emerald-300 flex items-center justify-center shrink-0">
                        <History className="w-5 h-5" />
                      </span>
                      <div>
                        <h2 className="text-base sm:text-lg font-bold text-[#15110E] dark:text-white">
                          Verified Fieldwork Archive ({tasks.length})
                        </h2>
                        <p className="text-xs text-[#6B615A] dark:text-slate-400">
                          Chronological log of completed, returned, and closed department fieldwork with officer sign-off &amp; evidence.
                        </p>
                      </div>
                    </div>

                    <a
                      href={`/api/field-staff/export?status=${encodeURIComponent(historyFilter)}&priority=${encodeURIComponent(priorityFilter)}`}
                      className="h-9 px-3.5 rounded-xl border border-[#E9DDD0] dark:border-slate-700 bg-[#FDF8F3] dark:bg-slate-800 hover:bg-[#F7ECDF] text-xs font-semibold text-[#15110E] dark:text-slate-100 inline-flex items-center gap-1.5 transition"
                    >
                      <Download className="w-3.5 h-3.5 text-[#C24A18]" />
                      <span>Export Archive CSV</span>
                    </a>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#EFE5DA] dark:border-slate-800">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(["Completed", "Returned for Correction", "Cancelled"] as const).map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => setHistoryFilter(st)}
                          className={`h-8 px-3 rounded-lg text-xs font-semibold transition cursor-pointer ${
                            historyFilter === st
                              ? "bg-[#2F6B4F] text-white"
                              : "bg-[#FDF8F3] dark:bg-slate-800 border border-[#E9DDD0] dark:border-slate-700 text-[#4A423B] dark:text-slate-300 hover:bg-[#F7ECDF]"
                          }`}
                        >
                          {st === "Completed"
                            ? `Completed (${kpi.completed})`
                            : st === "Returned for Correction"
                              ? `Returned (${kpi.returned})`
                              : "Cancelled"}
                        </button>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <div className="relative w-52">
                        <Search className="w-3.5 h-3.5 text-[#6B615A] absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder="Filter archive..."
                          className="w-full h-8 pl-8 pr-3 rounded-lg border border-[#E9DDD0] dark:border-slate-700 bg-[#FDF8F3] dark:bg-slate-800 text-xs text-[#15110E] dark:text-slate-100"
                        />
                      </div>
                      <select
                        value={priorityFilter}
                        onChange={(e) => setPriorityFilter(e.target.value)}
                        className="h-8 px-2.5 rounded-lg border border-[#E9DDD0] dark:border-slate-700 bg-[#FDF8F3] dark:bg-slate-800 text-xs text-[#15110E] dark:text-slate-100"
                      >
                        <option value="ALL">All Priorities</option>
                        <option value="CRITICAL">Critical</option>
                        <option value="HIGH">High</option>
                        <option value="MEDIUM">Medium</option>
                        <option value="LOW">Low</option>
                      </select>
                    </div>
                  </div>
                </div>

                {loadingTasks && tasks.length === 0 ? (
                  <div className="bg-[#FFFDFB] dark:bg-slate-900 rounded-2xl border border-[#E9DDD0] dark:border-slate-800">
                    <TableSkeleton rows={4} />
                  </div>
                ) : tasks.length === 0 ? (
                  <div className="bg-[#FFFDFB] dark:bg-slate-900 rounded-2xl border border-[#E9DDD0] dark:border-slate-800 p-10 text-center space-y-2">
                    <History className="w-8 h-8 text-[#6B615A] mx-auto" />
                    <p className="text-sm font-bold text-[#15110E] dark:text-white">
                      No {historyFilter.toLowerCase()} records found.
                    </p>
                    <p className="text-xs text-[#6B615A] dark:text-slate-400">
                      Try switching archive tabs or clearing search filters.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {tasks.map((t) => {
                      const isExpanded = selectedTaskId === t.task_id;
                      const detailMatches = isExpanded && taskDetail?.task.task_id === t.task_id;
                      return (
                        <div
                          key={t.task_id}
                          className={`rounded-2xl border transition-all overflow-hidden ${
                            isExpanded
                              ? "border-[#2F6B4F] bg-[#FFFDFB] dark:bg-slate-900 shadow-sm"
                              : "border-[#E9DDD0] dark:border-slate-800 bg-[#FFFDFB] dark:bg-slate-900 hover:border-[#C24A18]/45"
                          }`}
                        >
                          <div className="p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                            <div className="min-w-0 space-y-1.5">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-xs font-mono font-bold text-[#15110E] dark:text-slate-100">
                                  {t.task_id}
                                </span>
                                <span className="px-2 py-0.5 rounded bg-[#FDF8F3] dark:bg-slate-800 border border-[#E9DDD0] dark:border-slate-700 text-[10px] font-mono font-semibold text-[#6B615A] dark:text-slate-400">
                                  {t.grievance_id}
                                </span>
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                                    PRIORITY_STYLE[t.priority] ?? ""
                                  }`}
                                >
                                  {t.priority}
                                </span>
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                                    STATUS_STYLE[t.status] ?? ""
                                  }`}
                                >
                                  {t.status}
                                </span>
                              </div>
                              <h3 className="text-sm font-bold text-[#15110E] dark:text-white">
                                {t.title}
                              </h3>
                              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[#6B615A] dark:text-slate-400">
                                <span className="inline-flex items-center gap-1">
                                  <MapPin className="w-3 h-3 text-[#C24A18]" />
                                  {t.location_text || t.taluka}
                                </span>
                                <span>Assigned: {t.created_at.slice(0, 10)}</span>
                                <span>
                                  {t.reviewed_at
                                    ? `Reviewed: ${t.reviewed_at.slice(0, 10)}`
                                    : `Updated: ${t.updated_at.slice(0, 10)}`}
                                </span>
                                {t.assigned_by_name && <span>By: {t.assigned_by_name.split("—")[0]?.trim()}</span>}
                              </div>
                              {t.reviewer_comment && (
                                <p className="text-xs text-[#2F6B4F] dark:text-emerald-300 bg-[#E3EFE6]/60 dark:bg-emerald-950/40 border border-[#CBE0D1] dark:border-emerald-800 rounded-lg px-2.5 py-1.5 mt-1">
                                  <strong>Officer Note:</strong> {t.reviewer_comment}
                                </p>
                              )}
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => setSelectedTaskId(isExpanded ? null : t.task_id)}
                                className={`h-9 px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer ${
                                  isExpanded
                                    ? "bg-[#2F6B4F] text-white"
                                    : "border border-[#E9DDD0] dark:border-slate-700 bg-[#FDF8F3] dark:bg-slate-800 hover:bg-[#F7ECDF] text-[#15110E] dark:text-slate-100"
                                }`}
                              >
                                <FileText className="w-3.5 h-3.5" />
                                <span>{isExpanded ? "Hide Record" : "Inspect Evidence & Log"}</span>
                              </button>
                            </div>
                          </div>

                          {isExpanded && (
                            <div className="border-t border-[#EFE5DA] dark:border-slate-800 bg-[#FDF8F3]/60 dark:bg-slate-800/40 p-4 sm:p-5 space-y-4">
                              {loadingDetail && !detailMatches ? (
                                <DetailPanelSkeleton />
                              ) : detailMatches && taskDetail ? (
                                <>
                                  {taskDetail.task.instructions && (
                                    <div className="rounded-xl bg-[#FFFDFB] dark:bg-slate-900 border border-[#E9DDD0] dark:border-slate-700 p-3 text-xs">
                                      <p className="font-bold text-[#6B615A] uppercase tracking-wider text-[10px]">
                                        Task Instructions &amp; Scope
                                      </p>
                                      <p className="text-[#15110E] dark:text-slate-200 mt-1">
                                        {taskDetail.task.instructions}
                                      </p>
                                    </div>
                                  )}
                                  <div className="space-y-2">
                                    <p className="text-xs font-bold text-[#15110E] dark:text-white">
                                      Preserved Completion Evidence ({taskDetail.evidence.length})
                                    </p>
                                    <TaskEvidenceGallery evidence={taskDetail.evidence} />
                                  </div>
                                </>
                              ) : (
                                <p className="text-xs text-[#6B615A]">Loading archived evidence...</p>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* LEAVE REQUESTS */}
            {tab === "calendar" && (
              <div className="space-y-4">
                <GoogleCalendarSettingsCard onSynced={() => loadTasks(true)} />
                <StaffCalendarView tasks={tasks} />
              </div>
            )}

            {tab === "leave" && <StaffLeavePanel session={initialSession} />}

            {/* REPORTS & EXPORT */}
            {tab === "reports" && (
              <div className="space-y-5">
                <div className="bg-white dark:bg-slate-900 rounded-xl border border-[#E2E8F0] dark:border-slate-800 p-5 flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-[#142B49]/10 dark:bg-slate-800 text-[#142B49] dark:text-[#E59866] flex items-center justify-center shrink-0">
                      <FileText className="w-5 h-5" />
                    </div>
                    <div>
                      <h2 className="text-base font-bold text-[#142B49] dark:text-white">
                        Staff Work Reports &amp; Export
                      </h2>
                      <p className="text-xs text-[#64748B] dark:text-slate-400">
                        {departmentLabel} • Filtered operational summary and CSV export of your assigned tasks
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label="Filter report by status"
                      value={reportStatusFilter}
                      onChange={(e) => setReportStatusFilter(e.target.value)}
                      className="h-9 px-2.5 rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-[#0F172A] dark:text-slate-100"
                    >
                      <option value="ALL">All Statuses</option>
                      <option value="Assigned">Pending (Assigned)</option>
                      <option value="In Progress">In Progress</option>
                      <option value="AWAITING_VERIFICATION">Awaiting Verification</option>
                      <option value="Completed">Completed</option>
                      <option value="Returned for Correction">Returned for Correction</option>
                      <option value="OVERDUE">Overdue</option>
                    </select>
                    <select
                      aria-label="Filter report by priority"
                      value={priorityFilter}
                      onChange={(e) => setPriorityFilter(e.target.value)}
                      className="h-9 px-2.5 rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-[#0F172A] dark:text-slate-100"
                    >
                      <option value="ALL">All Priorities</option>
                      <option value="CRITICAL">Critical</option>
                      <option value="HIGH">High</option>
                      <option value="MEDIUM">Medium</option>
                      <option value="LOW">Low</option>
                    </select>
                    <a
                      href={`/api/field-staff/export?status=${encodeURIComponent(reportStatusFilter)}&priority=${encodeURIComponent(priorityFilter)}`}
                      className="h-9 px-4 rounded-lg bg-[#142B49] hover:bg-[#0F223B] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Export Tasks CSV
                    </a>
                  </div>
                </div>

                <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
                  {[
                    { label: "Total Assigned", value: kpi.total, tone: "text-[#142B49] dark:text-white", border: "border-t-[#142B49]" },
                    { label: "Completed", value: kpi.completed, tone: "text-emerald-700 dark:text-emerald-400", border: "border-t-emerald-600" },
                    {
                      label: "Completion Rate",
                      value: `${kpi.total > 0 ? Math.round((kpi.completed / kpi.total) * 100) : 0}%`,
                      tone: "text-sky-700 dark:text-sky-400",
                      border: "border-t-sky-600",
                    },
                    { label: "Returned", value: kpi.returned, tone: "text-rose-700 dark:text-rose-400", border: "border-t-rose-600" },
                    { label: "Overdue", value: kpi.overdue, tone: "text-amber-700 dark:text-amber-400", border: "border-t-amber-600" },
                  ].map((item) => (
                    <div
                      key={item.label}
                      className={`h-full rounded-xl bg-white dark:bg-slate-900 border border-[#E2E8F0] dark:border-slate-800 border-t-4 ${item.border} p-4 flex flex-col justify-between`}
                    >
                      <p className="text-[11px] font-semibold text-[#64748B] dark:text-slate-400">{item.label}</p>
                      <p className={`text-2xl font-bold mt-2 tabular-nums ${item.tone}`}>{item.value}</p>
                    </div>
                  ))}
                </div>

                <div className="bg-white dark:bg-slate-900 rounded-xl border border-[#E2E8F0] dark:border-slate-800 overflow-hidden">
                  <div className="px-4 py-3 border-b border-[#E2E8F0] dark:border-slate-800 flex items-center justify-between">
                    <h3 className="text-sm font-bold text-[#142B49] dark:text-white">
                      Filtered Task Preview ({tasks.length})
                    </h3>
                    <span className="text-[11px] text-[#64748B] dark:text-slate-400">
                      Authorized records only
                    </span>
                  </div>
                  {tasks.length === 0 ? (
                    <div className="py-10 px-4 text-center space-y-2">
                      <FileText className="w-7 h-7 text-slate-400 mx-auto" />
                      <p className="text-xs font-semibold text-[#142B49] dark:text-slate-200">
                        No tasks match the selected report filters
                      </p>
                      <p className="text-[11px] text-[#64748B] dark:text-slate-400">
                        Adjust status or priority filters above to preview and export tasks.
                      </p>
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-[#F8FAFC] dark:bg-slate-800/70 text-[11px] text-[#64748B] dark:text-slate-400 uppercase tracking-wider">
                          <tr>
                            <th className="px-4 py-2.5">Task ID</th>
                            <th className="px-4 py-2.5">Complaint</th>
                            <th className="px-4 py-2.5">Title</th>
                            <th className="px-4 py-2.5">Priority</th>
                            <th className="px-4 py-2.5">Status</th>
                            <th className="px-4 py-2.5">Due Date</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E2E8F0] dark:divide-slate-800">
                          {tasks.slice(0, 15).map((t) => (
                            <tr key={t.task_id} className="hover:bg-[#F8FAFC] dark:hover:bg-slate-800/40">
                              <td className="px-4 py-2.5 font-mono font-bold text-[#142B49] dark:text-slate-100">{t.task_id}</td>
                              <td className="px-4 py-2.5 font-mono text-[#64748B] dark:text-slate-400">{t.grievance_id}</td>
                              <td className="px-4 py-2.5 font-medium text-[#0F172A] dark:text-slate-200 max-w-[260px] truncate">{t.title}</td>
                              <td className="px-4 py-2.5">
                                <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${PRIORITY_STYLE[t.priority] ?? ""}`}>
                                  {t.priority}
                                </span>
                              </td>
                              <td className="px-4 py-2.5">
                                <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${STATUS_STYLE[t.status] ?? ""}`}>
                                  {t.status}
                                </span>
                              </td>
                              <td className="px-4 py-2.5 font-mono text-[#64748B] dark:text-slate-400">{t.due_date || "—"}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* MY PROFILE (Reusing UniversalProfilePage) */}
            {tab === "profile" && (
              <UniversalProfilePage key={initialSession.userId ?? "dept-staff"} />
            )}

            {/* ACTIVE SESSIONS (Reusing ActiveSessionsPageView) */}
            {tab === "sessions" && <ActiveSessionsPageView />}
          </main>
        </div>

        {/* Shared Interactive Map Modal */}
        <TaskLocationModal
          open={Boolean(mapTarget)}
          onClose={() => setMapTarget(null)}
          taskId={mapTarget?.task_id ?? ""}
          grievanceId={mapTarget?.grievance_id ?? ""}
          title={mapTarget?.title ?? ""}
          taluka={mapTarget?.taluka}
          locality={mapTarget?.locality}
          locationText={mapTarget?.location_text}
        />
      </div>
    </OfficerThemeProvider>
  );
}
