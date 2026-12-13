"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  ExternalLink,
  FileText,
  Filter,
  Inbox,
  Layers,
  Lock,
  Send,
  ShieldAlert,
  Sparkles,
  UserCheck,
} from "lucide-react";
import { PolicyFlagBadge, PriorityBadge, StatusBadge } from "@/components/Badges";
import type {
  AgentRunRecord,
  AttachmentRecord,
  AuditEventRecord,
  CategoryRecord,
  DepartmentRecord,
  GrievanceRecord,
  IncidentRecord,
  InfoRequestRecord,
  MockNotificationRecord,
  MockWorkOrderRecord,
  SessionContext,
  SimilarCaseMatch,
  UserAccountRecord,
  UserRole,
} from "@/lib/types";

interface QueueResponse {
  items: GrievanceRecord[];
  total: number;
  page: number;
  pageSize: number;
  kpi: {
    total: number;
    open: number;
    criticalSensitive: number;
    urgentSla: number;
    quarantined: number;
    resolved: number;
  };
}

interface DetailResponse {
  grievance: GrievanceRecord;
  departmentDemo: {
    contact_email_demo: string;
    mock_webhook_id: string;
    contact_channel: string;
  };
  attachments: AttachmentRecord[];
  auditEvents: AuditEventRecord[];
  infoRequests: InfoRequestRecord[];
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

const STAFF_ROLES: Array<{ role: UserRole; label: string }> = [
  { role: "DEPT_OPERATOR", label: "Department Operator" },
  { role: "DEPT_OFFICER", label: "Department Officer" },
  { role: "CATEGORY_OFFICER", label: "Category Grievance Officer" },
  { role: "ADMIN", label: "Admin" },
];

export default function StaffPortalPage() {
  const [navView, setNavView] = useState<"queue" | "quarantine" | "directory" | "admin">("queue");
  const [accounts, setAccounts] = useState<UserAccountRecord[]>([]);
  const [session, setSession] = useState<SessionContext>({
    userId: "USR-OP-D001",
    role: "DEPT_OPERATOR",
    actorName: "Rohan Deshmukh — PWD Operator (Demo)",
    departmentId: "D001",
    categoryId: null,
    departmentIds: ["D001"],
    categoryIds: [],
  });
  const [departments, setDepartments] = useState<DepartmentRecord[]>([]);
  const [categories, setCategories] = useState<CategoryRecord[]>([]);
  const [talukas, setTalukas] = useState<string[]>([]);
  const [adminAnalytics, setAdminAnalytics] = useState<{
    byDept: Array<{ department_id: string; department_name: string; total: number; open_count: number; high_sla_risk: number }>;
    byStatus: Array<{ status: string; count: number }>;
    aiStats: { totalRuns: number; autoActions: number; humanHolds: number; spamQuarantines: number };
    recentAudit: Array<{ event_id: string; grievance_id: string; actor_role: string; actor_name: string; action: string; explanation: string; created_at: string }>;
  } | null>(null);
  const [editUserId, setEditUserId] = useState("USR-OP-D001");
  const [editDepts, setEditDepts] = useState<string[]>([]);
  const [editCats, setEditCats] = useState<string[]>([]);
  const [adminMsg, setAdminMsg] = useState<string | null>(null);

  // Filters
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [deptFilter, setDeptFilter] = useState("ALL");
  const [catFilter, setCatFilter] = useState("ALL");
  const [priorityFilter, setPriorityFilter] = useState("ALL");
  const [talukaFilter, setTalukaFilter] = useState("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [page, setPage] = useState(1);

  // Queue & Detail
  const [queueData, setQueueData] = useState<QueueResponse | null>(null);
  const [loadingQueue, setLoadingQueue] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<DetailResponse | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  // Action states
  const [actionNote, setActionNote] = useState("");
  const [infoQuestion, setInfoQuestion] = useState("");
  const [targetDept, setTargetDept] = useState("");
  const [actionMsg, setActionMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [busyAction, setBusyAction] = useState(false);

  const switchAccount = useCallback(async (userId: string) => {
    const res = await fetch("/api/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId }),
    });
    if (res.ok) {
      const data = await res.json();
      setSession(data.session);
      setPage(1);
      if (data.session.role !== "ADMIN") {
        setNavView((v) => (v === "admin" ? "queue" : v));
      }
    }
  }, []);

  useEffect(() => {
    fetch("/api/meta")
      .then((r) => r.json())
      .then(async (data) => {
        setDepartments(data.departments ?? []);
        setCategories(data.categories ?? []);
        setTalukas(data.talukas ?? []);
        setAccounts(data.accounts ?? []);
        if (data.session?.role === "CITIZEN") {
          await switchAccount("USR-OP-D001");
        } else if (data.session) {
          setSession(data.session);
        }
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadAdminAnalytics = useCallback(async () => {
    if (session.role !== "ADMIN") return;
    const res = await fetch("/api/admin/analytics");
    if (res.ok) {
      setAdminAnalytics(await res.json());
    }
  }, [session.role]);

  useEffect(() => {
    if (navView === "admin") {
      loadAdminAnalytics();
    }
  }, [navView, loadAdminAnalytics]);

  const loadQueue = useCallback(async () => {
    if (session.role === "CITIZEN") return;
    setLoadingQueue(true);
    try {
      const params = new URLSearchParams();
      params.set("page", String(page));
      params.set("pageSize", "15");
      params.set("quarantined", navView === "quarantine" ? "true" : "false");
      if (statusFilter !== "ALL") params.set("status", statusFilter);
      if (deptFilter !== "ALL") params.set("departmentId", deptFilter);
      if (catFilter !== "ALL") params.set("categoryId", catFilter);
      if (priorityFilter !== "ALL") params.set("priority", priorityFilter);
      if (talukaFilter !== "ALL") params.set("taluka", talukaFilter);
      if (searchQuery.trim()) params.set("search", searchQuery.trim());

      const res = await fetch(`/api/grievances?${params.toString()}`);
      if (res.ok) {
        const data: QueueResponse = await res.json();
        setQueueData(data);
        if (data.items.length > 0 && (!selectedId || !data.items.some((i) => i.grievance_id === selectedId))) {
          setSelectedId(data.items[0].grievance_id);
        }
      }
    } finally {
      setLoadingQueue(false);
    }
  }, [
    session,
    page,
    navView,
    statusFilter,
    deptFilter,
    catFilter,
    priorityFilter,
    talukaFilter,
    searchQuery,
    selectedId,
  ]);

  useEffect(() => {
    if (navView !== "directory") {
      loadQueue();
    }
  }, [loadQueue, navView]);

  const loadDetail = useCallback(async (id: string) => {
    setLoadingDetail(true);
    setActionMsg(null);
    try {
      const res = await fetch(`/api/grievances/${encodeURIComponent(id)}`);
      if (res.ok) {
        const data: DetailResponse = await res.json();
        setDetail(data);
        setTargetDept(data.grievance.department_id);
      } else {
        setDetail(null);
      }
    } finally {
      setLoadingDetail(false);
    }
  }, []);

  useEffect(() => {
    if (selectedId && navView !== "directory") {
      loadDetail(selectedId);
    }
  }, [selectedId, navView, loadDetail]);

  async function runAction(
    action: string,
    extra: Record<string, unknown> = {}
  ) {
    if (!detail) return;
    setBusyAction(true);
    setActionMsg(null);
    try {
      const res = await fetch(`/api/grievances/${encodeURIComponent(detail.grievance.grievance_id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          note: actionNote || undefined,
          ...extra,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setActionMsg({ type: "err", text: data.error ?? "Action failed." });
      } else {
        setDetail(data);
        setActionNote("");
        setInfoQuestion("");
        setActionMsg({ type: "ok", text: `Action ${action.replace(/_/g, " ")} completed.` });
        loadQueue();
      }
    } catch {
      setActionMsg({ type: "err", text: "Network error during workflow action." });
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
      if (res.ok && data.primaryId) {
        setNavView("queue");
        setStatusFilter("ALL");
        setDeptFilter("ALL");
        setCatFilter("ALL");
        setPriorityFilter("ALL");
        setTalukaFilter("ALL");
        setSearchQuery("");
        setPage(1);
        setSelectedId(data.primaryId);
        await loadQueue();
        await loadDetail(data.primaryId);
        setActionMsg({
          type: "ok",
          text: `Launched Synthetic Demo Scenario (${data.grievanceIds.join(", ")})`,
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
        const updated = await res.json();
        setDetail(updated);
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

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[#f4f9f6]">
      {/* Forest-Green Sidebar */}
      <aside className="w-full lg:w-72 bg-[#143d2b] text-white shrink-0 flex flex-col justify-between">
        <div className="p-5 space-y-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-lg bg-[#236145] border border-[#a3d1ba]/40 flex items-center justify-center font-bold text-lg text-[#e8f5ee]">
                S
              </div>
              <div>
                <div className="font-bold text-base leading-tight">SamadhanSetu</div>
                <div className="text-[11px] text-[#cde4d8]">Unified Staff Portal</div>
              </div>
            </div>
          </div>

          {/* Demo Account Selector (Not Production Auth) */}
          <div className="bg-[#0d2b1d] rounded-xl p-3.5 border border-[#236145] space-y-2.5">
            <div className="text-[11px] uppercase tracking-wider font-semibold text-[#a3d1ba] flex items-center gap-1.5">
              <UserCheck className="w-3.5 h-3.5" />
              Demo Staff Account (RBAC)
            </div>
            <select
              value={session.userId ?? ""}
              onChange={(e) => switchAccount(e.target.value)}
              className="w-full rounded-lg bg-[#143d2b] border border-[#236145] px-2.5 py-1.5 text-xs font-semibold text-white"
            >
              {accounts
                .filter((a) => a.role !== "CITIZEN")
                .map((acc) => (
                  <option key={acc.user_id} value={acc.user_id}>
                    {acc.full_name}
                  </option>
                ))}
            </select>
            <div className="text-[11px] text-[#cde4d8] space-y-0.5">
              <div>
                <strong>Role:</strong> {STAFF_ROLES.find((r) => r.role === session.role)?.label ?? session.role}
              </div>
              {session.departmentIds && session.departmentIds.length > 0 && (
                <div>
                  <strong>Depts:</strong> {session.departmentIds.join(", ")}
                </div>
              )}
              {session.categoryIds && session.categoryIds.length > 0 && (
                <div className="line-clamp-2">
                  <strong>Categories:</strong> {session.categoryIds.join(", ")}
                </div>
              )}
              <div className="text-[10px] text-[#a3d1ba] pt-1">
                Demo account selector only; enforced server-side.
              </div>
            </div>
          </div>

          {/* Navigation */}
          <nav className="space-y-1.5">
            <button
              type="button"
              onClick={() => {
                setNavView("queue");
                setPage(1);
              }}
              className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-sm font-semibold transition ${
                navView === "queue"
                  ? "bg-[#e8f5ee] text-[#143d2b]"
                  : "text-[#e8f5ee] hover:bg-[#1b4d36]"
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Inbox className="w-4 h-4" />
                Complaint Queue
              </span>
              {queueData && (
                <span className="text-xs px-2 py-0.5 rounded-full bg-[#236145] text-white">
                  {queueData.kpi.open}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                setNavView("quarantine");
                setPage(1);
              }}
              className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-sm font-semibold transition ${
                navView === "quarantine"
                  ? "bg-[#e8f5ee] text-[#143d2b]"
                  : "text-[#e8f5ee] hover:bg-[#1b4d36]"
              }`}
            >
              <span className="flex items-center gap-2.5">
                <AlertTriangle className="w-4 h-4" />
                Quarantined / Spam
              </span>
              {queueData && (
                <span className="text-xs px-2 py-0.5 rounded-full bg-rose-700 text-white">
                  {queueData.kpi.quarantined}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setNavView("directory")}
              className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-semibold transition ${
                navView === "directory"
                  ? "bg-[#e8f5ee] text-[#143d2b]"
                  : "text-[#e8f5ee] hover:bg-[#1b4d36]"
              }`}
            >
              <Layers className="w-4 h-4" />
              Categories & Depts (Demo)
            </button>

            {session.role === "ADMIN" && (
              <button
                type="button"
                onClick={() => setNavView("admin")}
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-semibold transition ${
                  navView === "admin"
                    ? "bg-[#e8f5ee] text-[#143d2b]"
                    : "text-[#e8f5ee] hover:bg-[#1b4d36]"
                }`}
              >
                <ShieldAlert className="w-4 h-4" />
                Admin Console
              </button>
            )}
          </nav>
        </div>

        <div className="p-5 border-t border-[#236145] space-y-2">
          <Link
            href="/"
            className="flex items-center justify-center gap-2 w-full px-3 py-2 rounded-xl bg-[#236145] hover:bg-[#2d7856] text-xs font-semibold text-white transition"
          >
            Citizen Portal
            <ExternalLink className="w-3.5 h-3.5" />
          </Link>
          <p className="text-[11px] text-[#a3d1ba] leading-snug">
            Synthetic demo data • All official submissions are mocked.
          </p>
        </div>
      </aside>

      {/* Main Workspace */}
      <main className="flex-1 p-4 sm:p-6 space-y-5 overflow-x-hidden">
        {/* Top KPI Cards */}
        {queueData && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white rounded-2xl border border-[#cde4d8] p-4 shadow-sm">
              <div className="text-xs font-semibold text-[#527061]">Open Complaints</div>
              <div className="text-2xl font-bold text-[#143d2b] mt-1">{queueData.kpi.open}</div>
              <div className="text-[11px] text-[#527061] mt-0.5">Of {queueData.kpi.total} total</div>
            </div>
            <div className="bg-white rounded-2xl border border-[#cde4d8] p-4 shadow-sm">
              <div className="text-xs font-semibold text-[#527061]">Critical / Sensitive</div>
              <div className="text-2xl font-bold text-rose-800 mt-1">
                {queueData.kpi.criticalSensitive}
              </div>
              <div className="text-[11px] text-[#527061] mt-0.5">Mandatory human review</div>
            </div>
            <div className="bg-white rounded-2xl border border-[#cde4d8] p-4 shadow-sm">
              <div className="text-xs font-semibold text-[#527061]">Urgent SLA (&le;2 days)</div>
              <div className="text-2xl font-bold text-amber-800 mt-1">{queueData.kpi.urgentSla}</div>
              <div className="text-[11px] text-[#527061] mt-0.5">Priority attention</div>
            </div>
            <div className="bg-white rounded-2xl border border-[#cde4d8] p-4 shadow-sm">
              <div className="text-xs font-semibold text-[#527061]">Resolved / Closed</div>
              <div className="text-2xl font-bold text-emerald-800 mt-1">
                {queueData.kpi.resolved}
              </div>
              <div className="text-[11px] text-[#527061] mt-0.5">Historical + live</div>
            </div>
          </div>
        )}

        {/* Clearly Labelled Synthetic Demo Scenarios */}
        <div className="bg-[#e8f5ee] rounded-2xl border border-[#a3d1ba] p-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs font-bold text-[#143d2b] flex items-center gap-1.5">
            <Sparkles className="w-4 h-4" />
            Synthetic Demo Scenarios (Mock Routing &amp; Mock Notifications Only):
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busyAction}
              onClick={() => launchDemoScenario("ROUTINE_AUTO")}
              className="px-3 py-1.5 rounded-lg bg-[#143d2b] text-white text-xs font-semibold hover:bg-[#1b4d36] disabled:opacity-50"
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
        </div>

        {navView === "admin" && session.role === "ADMIN" ? (
          <div className="space-y-6">
            <div className="bg-white rounded-2xl border border-[#cde4d8] p-5 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-bold text-base text-[#143d2b]">
                  Admin Aggregate System Health &amp; AI Monitoring (No Citizen PII)
                </h2>
                <button
                  type="button"
                  onClick={loadAdminAnalytics}
                  className="px-3 py-1 rounded-lg bg-[#e8f5ee] text-[#143d2b] text-xs font-semibold border border-[#cde4d8]"
                >
                  Refresh
                </button>
              </div>

              {adminAnalytics && (
                <>
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                    <div className="p-3 rounded-xl bg-[#f4f9f6] border border-[#cde4d8]">
                      <div className="text-[#527061]">Agent Step Runs</div>
                      <div className="text-xl font-bold text-[#143d2b]">{adminAnalytics.aiStats.totalRuns}</div>
                    </div>
                    <div className="p-3 rounded-xl bg-[#f4f9f6] border border-[#cde4d8]">
                      <div className="text-[#527061]">Routine Auto-Actions</div>
                      <div className="text-xl font-bold text-emerald-800">{adminAnalytics.aiStats.autoActions}</div>
                    </div>
                    <div className="p-3 rounded-xl bg-[#f4f9f6] border border-[#cde4d8]">
                      <div className="text-[#527061]">Held for Human Review</div>
                      <div className="text-xl font-bold text-amber-800">{adminAnalytics.aiStats.humanHolds}</div>
                    </div>
                    <div className="p-3 rounded-xl bg-[#f4f9f6] border border-[#cde4d8]">
                      <div className="text-[#527061]">Spam Quarantines</div>
                      <div className="text-xl font-bold text-rose-800">{adminAnalytics.aiStats.spamQuarantines}</div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
                    <div>
                      <h3 className="text-xs font-bold text-[#143d2b] mb-2">Department Workload &amp; SLA Risk</h3>
                      <div className="max-h-72 overflow-y-auto border border-[#cde4d8] rounded-xl divide-y divide-[#e8f5ee] text-xs">
                        {adminAnalytics.byDept.map((d) => (
                          <div key={d.department_id} className="px-3 py-2 flex items-center justify-between">
                            <span className="font-medium text-[#102a1e]">
                              {d.department_id} • {d.department_name}
                            </span>
                            <span className="text-[#2f4f3f]">
                              Open: <strong>{d.open_count}</strong> / {d.total} (High SLA Risk: {d.high_sla_risk})
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div>
                      <h3 className="text-xs font-bold text-[#143d2b] mb-2">Recent System Audit Events</h3>
                      <div className="max-h-72 overflow-y-auto border border-[#cde4d8] rounded-xl divide-y divide-[#e8f5ee] text-xs">
                        {adminAnalytics.recentAudit.map((ev) => (
                          <div key={ev.event_id} className="px-3 py-2">
                            <div className="font-semibold text-[#143d2b]">
                              {ev.grievance_id} • {ev.action} ({ev.actor_role})
                            </div>
                            <div className="text-[#2f4f3f] line-clamp-1">{ev.explanation}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* Admin Assignment Management */}
            <div className="bg-white rounded-2xl border border-[#cde4d8] p-5 shadow-sm space-y-3">
              <h3 className="font-bold text-sm text-[#143d2b]">
                Manage Officer Accounts &amp; Department / Category Assignments
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                <div>
                  <label className="block font-semibold mb-1">Staff Account</label>
                  <select
                    value={editUserId}
                    onChange={(e) => {
                      const uid = e.target.value;
                      setEditUserId(uid);
                      const found = accounts.find((a) => a.user_id === uid);
                      if (found) {
                        setEditDepts(found.departmentIds);
                        setEditCats(found.categoryIds);
                      }
                    }}
                    className="w-full rounded-lg border border-[#cde4d8] bg-[#f4f9f6] px-2.5 py-2"
                  >
                    {accounts
                      .filter((a) => a.role !== "CITIZEN")
                      .map((a) => (
                        <option key={a.user_id} value={a.user_id}>
                          {a.full_name} ({a.role})
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Assigned Department IDs (comma-separated)</label>
                  <input
                    type="text"
                    value={editDepts.join(",")}
                    onChange={(e) =>
                      setEditDepts(
                        e.target.value
                          .split(",")
                          .map((s) => s.trim())
                          .filter(Boolean)
                      )
                    }
                    placeholder="e.g., D001, D002"
                    className="w-full rounded-lg border border-[#cde4d8] bg-[#f4f9f6] px-2.5 py-2"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Assigned Category IDs (comma-separated)</label>
                  <input
                    type="text"
                    value={editCats.join(",")}
                    onChange={(e) =>
                      setEditCats(
                        e.target.value
                          .split(",")
                          .map((s) => s.trim())
                          .filter(Boolean)
                      )
                    }
                    placeholder="e.g., C001, C010"
                    className="w-full rounded-lg border border-[#cde4d8] bg-[#f4f9f6] px-2.5 py-2"
                  />
                </div>
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={async () => {
                    setAdminMsg(null);
                    const res = await fetch("/api/admin/assignments", {
                      method: "PATCH",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({
                        userId: editUserId,
                        departmentIds: editDepts,
                        categoryIds: editCats,
                      }),
                    });
                    const data = await res.json();
                    if (res.ok) {
                      setAccounts(data.accounts);
                      setAdminMsg("Assignments updated in SQLite.");
                    } else {
                      setAdminMsg(data.error ?? "Failed to update.");
                    }
                  }}
                  className="px-4 py-2 rounded-xl bg-[#143d2b] text-white text-xs font-semibold hover:bg-[#1b4d36]"
                >
                  Save Assignments
                </button>
                {adminMsg && <span className="text-xs font-semibold text-[#143d2b]">{adminMsg}</span>}
              </div>
            </div>
          </div>
        ) : navView === "directory" ? (
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            <div className="bg-white rounded-2xl border border-[#cde4d8] p-5 shadow-sm">
              <h2 className="font-bold text-base text-[#143d2b] mb-3">
                Department Directory ({departments.length} Departments — Synthetic Demo)
              </h2>
              <div className="space-y-2 max-h-[600px] overflow-y-auto pr-1">
                {departments.map((d) => (
                  <div
                    key={d.department_id}
                    className="p-3 rounded-xl bg-[#f4f9f6] border border-[#cde4d8] text-xs"
                  >
                    <div className="font-bold text-[#102a1e]">
                      {d.department_id} • {d.department_name}
                    </div>
                    <div className="text-[#2f4f3f] mt-0.5">{d.service_scope}</div>
                    <div className="text-[#527061] mt-1">
                      Demo Channel: {d.contact_email_demo} | {d.mock_webhook_id}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-[#cde4d8] p-5 shadow-sm">
              <h2 className="font-bold text-base text-[#143d2b] mb-3">
                Category Master ({categories.length} Categories — Source of Truth)
              </h2>
              <div className="space-y-2 max-h-[600px] overflow-y-auto pr-1">
                {categories.map((c) => (
                  <div
                    key={c.category_id}
                    className="p-3 rounded-xl bg-[#f4f9f6] border border-[#cde4d8] text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-[#102a1e]">
                        {c.category_id} • {c.subcategory}
                      </span>
                      <PriorityBadge priority={c.default_priority} />
                    </div>
                    <div className="text-[#2f4f3f] mt-0.5">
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
        ) : (
          <>
            {/* Filter Bar */}
            <div className="bg-white rounded-2xl border border-[#cde4d8] p-4 shadow-sm flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#143d2b]">
                <Filter className="w-4 h-4" />
                Filters
              </div>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setPage(1);
                }}
                placeholder="Search ID, text, locality..."
                className="flex-1 min-w-[180px] rounded-xl border border-[#cde4d8] bg-[#f4f9f6] px-3 py-1.5 text-xs"
              />
              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
                className="rounded-xl border border-[#cde4d8] bg-[#f4f9f6] px-2.5 py-1.5 text-xs"
              >
                <option value="ALL">All Statuses</option>
                <option value="Submitted">Submitted</option>
                <option value="Under Operator Review">Under Operator Review</option>
                <option value="Forwarded to Officer">Forwarded to Officer</option>
                <option value="In Progress">In Progress</option>
                <option value="Needs Info">Needs Info</option>
                <option value="Resolved">Resolved</option>
                <option value="Closed">Closed</option>
              </select>
              <select
                value={priorityFilter}
                onChange={(e) => {
                  setPriorityFilter(e.target.value);
                  setPage(1);
                }}
                className="rounded-xl border border-[#cde4d8] bg-[#f4f9f6] px-2.5 py-1.5 text-xs"
              >
                <option value="ALL">All Priorities</option>
                <option value="CRITICAL">CRITICAL</option>
                <option value="HIGH">HIGH</option>
                <option value="MEDIUM">MEDIUM</option>
                <option value="LOW">LOW</option>
              </select>
              <select
                value={deptFilter}
                onChange={(e) => {
                  setDeptFilter(e.target.value);
                  setPage(1);
                }}
                className="rounded-xl border border-[#cde4d8] bg-[#f4f9f6] px-2.5 py-1.5 text-xs max-w-[180px]"
              >
                <option value="ALL">All Departments</option>
                {departments.map((d) => (
                  <option key={d.department_id} value={d.department_id}>
                    {d.department_id}: {d.department_name}
                  </option>
                ))}
              </select>
              <select
                value={catFilter}
                onChange={(e) => {
                  setCatFilter(e.target.value);
                  setPage(1);
                }}
                className="rounded-xl border border-[#cde4d8] bg-[#f4f9f6] px-2.5 py-1.5 text-xs max-w-[180px]"
              >
                <option value="ALL">All Categories</option>
                {categories.map((c) => (
                  <option key={c.category_id} value={c.category_id}>
                    {c.category_id}: {c.subcategory}
                  </option>
                ))}
              </select>
              <select
                value={talukaFilter}
                onChange={(e) => {
                  setTalukaFilter(e.target.value);
                  setPage(1);
                }}
                className="rounded-xl border border-[#cde4d8] bg-[#f4f9f6] px-2.5 py-1.5 text-xs"
              >
                <option value="ALL">All Talukas</option>
                {talukas.map((tk) => (
                  <option key={tk} value={tk}>
                    {tk}
                  </option>
                ))}
              </select>
            </div>

            {/* Split Queue + Mint-Toned Case Detail */}
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
              {/* Complaint Queue */}
              <div className="xl:col-span-5 bg-white rounded-2xl border border-[#cde4d8] shadow-sm overflow-hidden">
                <div className="px-4 py-3 bg-[#e8f5ee] border-b border-[#cde4d8] flex items-center justify-between">
                  <span className="text-xs font-bold text-[#143d2b] flex items-center gap-1.5">
                    <ClipboardList className="w-4 h-4" />
                    {navView === "quarantine" ? "Quarantined Queue" : "Active Grievance Queue"} (
                    {queueData?.total ?? 0})
                  </span>
                  {loadingQueue && <span className="text-[11px] text-[#527061]">Loading...</span>}
                </div>

                <div className="divide-y divide-[#e8f5ee] max-h-[680px] overflow-y-auto">
                  {queueData?.items.map((item) => {
                    const active = item.grievance_id === selectedId;
                    return (
                      <button
                        key={item.grievance_id}
                        type="button"
                        onClick={() => setSelectedId(item.grievance_id)}
                        className={`w-full text-left p-3.5 transition hover:bg-[#f4f9f6] ${
                          active ? "bg-[#e8f5ee] border-l-4 border-[#143d2b]" : ""
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-[#143d2b]">
                            {item.grievance_id}
                            {item.sensitive && (
                              <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-rose-100 text-rose-900">
                                SENSITIVE
                              </span>
                            )}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <PriorityBadge priority={item.priority} />
                            <StatusBadge status={item.status} />
                          </div>
                        </div>
                        <div className="text-xs font-semibold text-[#102a1e] mt-1 line-clamp-1">
                          {item.subcategory}
                        </div>
                        <div className="text-xs text-[#2f4f3f] mt-0.5 line-clamp-2">
                          {item.complaint_text}
                        </div>
                        <div className="mt-1.5 flex items-center justify-between text-[11px] text-[#527061]">
                          <span>
                            {item.broad_location_locality}, {item.broad_location_taluka}
                          </span>
                          <span>
                            {item.department_id} • {item.submission_date}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                  {queueData && queueData.items.length === 0 && (
                    <div className="p-8 text-center text-xs text-[#527061]">
                      No grievances match your current role scope and filters.
                    </div>
                  )}
                </div>

                {queueData && queueData.total > queueData.pageSize && (
                  <div className="px-4 py-2.5 bg-[#f4f9f6] border-t border-[#cde4d8] flex items-center justify-between text-xs">
                    <span className="text-[#527061]">
                      Page {queueData.page} of {Math.ceil(queueData.total / queueData.pageSize)}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={page <= 1}
                        onClick={() => setPage((p) => Math.max(1, p - 1))}
                        className="p-1 rounded border border-[#cde4d8] bg-white disabled:opacity-40"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        disabled={page >= Math.ceil(queueData.total / queueData.pageSize)}
                        onClick={() => setPage((p) => p + 1)}
                        className="p-1 rounded border border-[#cde4d8] bg-white disabled:opacity-40"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Mint-Toned Case Detail Panel */}
              <div className="xl:col-span-7 bg-[#e8f5ee] rounded-2xl border border-[#a3d1ba] p-5 shadow-sm space-y-4">
                {loadingDetail ? (
                  <div className="p-10 text-center text-sm text-[#2f4f3f]">Loading case details...</div>
                ) : !detail ? (
                  <div className="p-10 text-center text-sm text-[#2f4f3f]">
                    Select a grievance from the queue to inspect AI triage, policy flags, and workflow actions.
                  </div>
                ) : (
                  <>
                    {/* Header */}
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="text-xs font-bold text-[#143d2b]">
                          {detail.grievance.grievance_id} • {detail.grievance.data_origin}
                        </div>
                        <h2 className="text-lg font-bold text-[#102a1e]">
                          {detail.grievance.category} — {detail.grievance.subcategory}
                        </h2>
                      </div>
                      <div className="flex items-center gap-2">
                        <PriorityBadge priority={detail.grievance.priority} />
                        <StatusBadge status={detail.grievance.status} />
                      </div>
                    </div>

                    {/* AI Summary & Metadata */}
                    <div className="bg-white rounded-xl border border-[#cde4d8] p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-[#143d2b] flex items-center gap-1.5">
                          <Sparkles className="w-4 h-4" />
                          AI Triage Summary
                        </span>
                        <span className="text-xs font-semibold text-[#2f4f3f]">
                          Confidence: {Math.round(detail.grievance.ai_confidence * 100)}%
                        </span>
                      </div>
                      <p className="text-xs text-[#2f4f3f] bg-[#f4f9f6] p-2.5 rounded-lg border border-[#cde4d8]">
                        {detail.grievance.ai_summary}
                      </p>
                      <div>
                        <div className="text-[11px] font-semibold text-[#527061] uppercase">
                          Citizen Statement ({detail.grievance.language})
                        </div>
                        <p className="text-sm text-[#102a1e] mt-1">{detail.grievance.complaint_text}</p>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-[#e8f5ee] text-xs">
                        <div>
                          <div className="text-[#527061]">Department</div>
                          <div className="font-semibold text-[#102a1e]">
                            {detail.grievance.department_id} • {detail.grievance.department_name}
                          </div>
                        </div>
                        <div>
                          <div className="text-[#527061]">Location</div>
                          <div className="font-semibold text-[#102a1e]">
                            {detail.grievance.broad_location_locality}, {detail.grievance.broad_location_taluka}
                          </div>
                        </div>
                        <div>
                          <div className="text-[#527061]">SLA / Incident</div>
                          <div className="font-semibold text-[#102a1e]">
                            {detail.grievance.sla_days}d • {detail.incident?.incident_id ?? "Standalone"}
                          </div>
                        </div>
                        <div>
                          <div className="text-[#527061]">Citizen Identity</div>
                          <div className="font-semibold text-[#102a1e] flex items-center gap-1">
                            {detail.grievance.identity_hiding && <Lock className="w-3 h-3 text-rose-700" />}
                            {detail.grievance.citizen_name || "Citizen"}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {detail.grievance.policy_flags.map((f) => (
                          <PolicyFlagBadge key={f} flag={f} />
                        ))}
                      </div>
                    </div>

                    {/* Attachments */}
                    {detail.attachments.length > 0 && (
                      <div className="bg-white rounded-xl border border-[#cde4d8] p-4">
                        <div className="text-xs font-bold text-[#143d2b] mb-2">
                          Attachments ({detail.attachments.length})
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {detail.attachments.map((att) => (
                            <a
                              key={att.attachment_id}
                              href={`/api/attachments/${att.attachment_id}`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#f4f9f6] border border-[#cde4d8] text-xs font-semibold text-[#143d2b] hover:bg-[#e8f5ee]"
                            >
                              <FileText className="w-3.5 h-3.5" />
                              {att.original_name} ({Math.round(att.size_bytes / 1024)} KB)
                            </a>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Staff Workflow Controls (Role-Based) */}
                    <div className="bg-white rounded-xl border border-[#cde4d8] p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-[#143d2b] flex items-center gap-1.5">
                          <ShieldAlert className="w-4 h-4" />
                          Staff Workflow Actions ({STAFF_ROLES.find((r) => r.role === session.role)?.label})
                        </span>
                        <span className="text-[11px] text-[#527061]">Enforced on Backend</span>
                      </div>

                      <input
                        type="text"
                        value={actionNote}
                        onChange={(e) => setActionNote(e.target.value)}
                        placeholder="Optional officer note / resolution summary..."
                        className="w-full rounded-lg border border-[#cde4d8] bg-[#f4f9f6] px-3 py-1.5 text-xs"
                      />

                      <div className="flex flex-wrap gap-2">
                        {(session.role === "DEPT_OPERATOR" || session.role === "DEPT_OFFICER" || session.role === "ADMIN") && (
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() => runAction("OPERATOR_REVIEW")}
                            className="px-3 py-1.5 rounded-lg bg-[#e8f5ee] text-[#143d2b] border border-[#cde4d8] text-xs font-semibold hover:bg-[#cde4d8]"
                          >
                            Mark Operator Reviewed
                          </button>
                        )}

                        {(session.role === "DEPT_OPERATOR" || session.role === "ADMIN") && (
                          <>
                            <button
                              type="button"
                              disabled={busyAction}
                              onClick={() => runAction("FORWARD_TO_OFFICER")}
                              className="px-3 py-1.5 rounded-lg bg-[#1b4d36] text-white text-xs font-semibold hover:bg-[#143d2b]"
                            >
                              Forward to Dept Officer
                            </button>
                            <button
                              type="button"
                              disabled={busyAction}
                              onClick={() => runAction("RETURN_FOR_CORRECTION")}
                              className="px-3 py-1.5 rounded-lg bg-orange-50 text-orange-900 border border-orange-200 text-xs font-semibold hover:bg-orange-100"
                            >
                              Return for Correction
                            </button>
                          </>
                        )}

                        {(session.role === "DEPT_OFFICER" || session.role === "ADMIN") && (
                          <>
                            <button
                              type="button"
                              disabled={busyAction}
                              onClick={() => runAction("ACCEPT_CASE")}
                              className="px-3 py-1.5 rounded-lg bg-[#143d2b] text-white text-xs font-semibold hover:bg-[#1b4d36]"
                            >
                              Accept Case
                            </button>
                            <button
                              type="button"
                              disabled={busyAction}
                              onClick={() => runAction("CREATE_MOCK_WORK_ORDER")}
                              className="px-3 py-1.5 rounded-lg bg-[#e8f5ee] text-[#143d2b] border border-[#cde4d8] text-xs font-semibold hover:bg-[#cde4d8]"
                            >
                              Create Mock Work Order
                            </button>
                            {!detail.grievance.sensitive && detail.grievance.status !== "Disputed" && (
                              <button
                                type="button"
                                disabled={busyAction}
                                onClick={() => runAction("RESOLVE", { resolutionText: actionNote })}
                                className="px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 flex items-center gap-1"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                Resolve Routine Case
                              </button>
                            )}
                            <div className="flex items-center gap-1.5">
                              <select
                                value={targetDept}
                                onChange={(e) => setTargetDept(e.target.value)}
                                className="rounded-lg border border-[#cde4d8] bg-[#f4f9f6] px-2 py-1 text-xs"
                              >
                                {departments.map((d) => (
                                  <option key={d.department_id} value={d.department_id}>
                                    {d.department_id}: {d.department_name}
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                disabled={busyAction}
                                onClick={() =>
                                  runAction("FORWARD_TO_CATEGORY_OFFICER", {
                                    targetDepartmentId: targetDept,
                                  })
                                }
                                className="px-3 py-1.5 rounded-lg bg-purple-800 text-white text-xs font-semibold hover:bg-purple-900"
                              >
                                Escalate to Grievance Officer
                              </button>
                            </div>
                          </>
                        )}

                        {(session.role === "CATEGORY_OFFICER" || session.role === "ADMIN") && (
                          <>
                            <button
                              type="button"
                              disabled={busyAction}
                              onClick={() => runAction("DIRECT_DEPT_OFFICER")}
                              className="px-3 py-1.5 rounded-lg bg-[#1b4d36] text-white text-xs font-semibold hover:bg-[#143d2b]"
                            >
                              Direct Dept Officer to Act
                            </button>
                            <button
                              type="button"
                              disabled={busyAction}
                              onClick={() => runAction("RESOLVE", { resolutionText: actionNote })}
                              className="px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 flex items-center gap-1"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Resolve Case
                            </button>
                            <button
                              type="button"
                              disabled={busyAction}
                              onClick={() => runAction("CLOSE", { resolutionText: actionNote })}
                              className="px-3 py-1.5 rounded-lg bg-slate-700 text-white text-xs font-semibold hover:bg-slate-800"
                            >
                              Close Case
                            </button>
                          </>
                        )}

                        {!detail.grievance.is_quarantined ? (
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() => runAction("QUARANTINE_SPAM")}
                            className="px-3 py-1.5 rounded-lg bg-rose-50 text-rose-900 border border-rose-200 text-xs font-semibold hover:bg-rose-100"
                          >
                            Quarantine (Suspected Spam)
                          </button>
                        ) : (
                          (session.role === "DEPT_OFFICER" ||
                            session.role === "CATEGORY_OFFICER" ||
                            session.role === "ADMIN") && (
                            <button
                              type="button"
                              disabled={busyAction}
                              onClick={() => runAction("RESTORE_FROM_QUARANTINE")}
                              className="px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-900 border border-emerald-300 text-xs font-semibold"
                            >
                              Restore from Quarantine
                            </button>
                          )
                        )}

                        {(session.role === "DEPT_OFFICER" ||
                          session.role === "CATEGORY_OFFICER" ||
                          session.role === "ADMIN") && (
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() => runAction("DEMO_DISPATCH")}
                            className="px-3 py-1.5 rounded-lg bg-amber-50 text-amber-900 border border-amber-300 text-xs font-semibold hover:bg-amber-100 flex items-center gap-1"
                            title={`Demo target: ${detail.departmentDemo.contact_email_demo} / ${detail.departmentDemo.mock_webhook_id}`}
                          >
                            <Send className="w-3.5 h-3.5" />
                            Demo Dispatch ({detail.departmentDemo.mock_webhook_id})
                          </button>
                        )}
                      </div>

                      {/* Request Info from Citizen */}
                      <div className="pt-2 border-t border-[#e8f5ee] flex gap-2">
                        <input
                          type="text"
                          value={infoQuestion}
                          onChange={(e) => setInfoQuestion(e.target.value)}
                          placeholder="Ask citizen for missing critical information..."
                          className="flex-1 rounded-lg border border-[#cde4d8] bg-[#f4f9f6] px-3 py-1.5 text-xs"
                        />
                        <button
                          type="button"
                          disabled={busyAction || !infoQuestion.trim()}
                          onClick={() => runAction("REQUEST_INFO", { question: infoQuestion })}
                          className="px-3 py-1.5 rounded-lg bg-orange-600 text-white text-xs font-semibold disabled:opacity-50"
                        >
                          Request Info
                        </button>
                      </div>

                      {actionMsg && (
                        <div
                          className={`text-xs px-3 py-2 rounded-lg border ${
                            actionMsg.type === "ok"
                              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                              : "bg-red-50 border-red-200 text-red-900"
                          }`}
                        >
                          {actionMsg.text}
                        </div>
                      )}
                    </div>

                    {/* SLA Risk Estimate (Explicitly Labelled as Estimate) */}
                    <div className="bg-white rounded-xl border border-[#cde4d8] p-4 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#143d2b] flex items-center gap-1.5">
                          <AlertTriangle className="w-4 h-4 text-amber-700" />
                          SLA Delay Risk Estimate (Not a Verified Fact)
                        </span>
                        <span
                          className={`text-xs font-bold px-2.5 py-0.5 rounded-full border ${
                            detail.grievance.sla_risk_level === "HIGH"
                              ? "bg-red-100 text-red-900 border-red-300"
                              : detail.grievance.sla_risk_level === "MEDIUM"
                                ? "bg-amber-100 text-amber-900 border-amber-300"
                                : "bg-emerald-100 text-emerald-900 border-emerald-300"
                          }`}
                        >
                          {detail.grievance.sla_risk_level} RISK ({Math.round(detail.grievance.sla_risk_score * 100)}%)
                        </span>
                      </div>
                      <ul className="list-disc pl-5 text-xs text-[#2f4f3f] space-y-0.5">
                        {(detail.grievance.sla_risk_factors.length > 0
                          ? detail.grievance.sla_risk_factors
                          : [`Estimate: Configured SLA is ${detail.grievance.sla_days} day(s). Run 6-Agent Pipeline to compute historical risk factors.`]
                        ).map((rf, idx) => (
                          <li key={idx}>{rf}</li>
                        ))}
                      </ul>
                    </div>

                    {/* Agent Activity Timeline + Observability Trace Link */}
                    <div className="bg-white rounded-xl border border-[#cde4d8] p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#143d2b] flex items-center gap-1.5">
                          <Sparkles className="w-4 h-4" />
                          Agent Activity Timeline ({detail.agentRuns.length} steps)
                        </span>
                        <div className="flex items-center gap-2">
                          {detail.traceInfo && (
                            <a
                              href={detail.traceInfo.externalUrl || detail.traceInfo.localUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#e8f5ee] text-[#143d2b] border border-[#cde4d8] text-[11px] font-semibold hover:bg-[#cde4d8]"
                            >
                              Trace: {detail.traceInfo.traceId}
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={rerunAgents}
                            className="px-2.5 py-1 rounded-lg bg-[#143d2b] text-white text-[11px] font-semibold hover:bg-[#1b4d36] disabled:opacity-50"
                          >
                            {detail.agentRuns.length > 0 ? "Re-run 6 Agents (Idempotent)" : "Run 6-Agent Pipeline"}
                          </button>
                        </div>
                      </div>

                      {detail.agentRuns.length === 0 ? (
                        <p className="text-xs text-[#527061]">
                          Historical seeded case — click <strong>Run 6-Agent Pipeline</strong> to execute Intake, Policy Gate, Case Memory (RAG), Incident Grouping, SLA Risk, and Action Tools with a trace ID.
                        </p>
                      ) : (
                        <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                          {detail.agentRuns.map((run) => (
                            <div
                              key={run.run_id}
                              className="p-2.5 rounded-lg bg-[#f4f9f6] border border-[#cde4d8] text-xs space-y-1"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-1.5">
                                <span className="font-bold text-[#143d2b]">
                                  {run.step_order}. {run.agent_name}
                                </span>
                                <div className="flex items-center gap-1.5">
                                  {run.confidence !== null && (
                                    <span className="text-[11px] text-[#527061]">
                                      {Math.round(run.confidence * 100)}% conf
                                    </span>
                                  )}
                                  <span className="px-2 py-0.5 rounded bg-white border border-[#cde4d8] text-[10px] font-semibold text-[#102a1e]">
                                    {run.outcome} ({run.routing_decision})
                                  </span>
                                </div>
                              </div>
                              <div className="text-[11px] text-[#2f4f3f]">
                                <strong>Rule:</strong> {run.policy_rule}
                              </div>
                              {run.evidence.length > 0 && (
                                <div className="text-[11px] text-[#527061]">
                                  <strong>Evidence:</strong> {run.evidence.join(" • ")}
                                </div>
                              )}
                              {run.action_taken && (
                                <div className="text-[11px] font-semibold text-[#143d2b]">
                                  Action: {run.action_taken}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Mock Work Orders & Mock Notifications */}
                    {(detail.workOrders.length > 0 || detail.notifications.length > 0) && (
                      <div className="bg-white rounded-xl border border-[#cde4d8] p-4 space-y-2.5">
                        <div className="text-xs font-bold text-[#143d2b]">
                          Mock Backend Actions (Work Orders &amp; Notifications — Synthetic Demo)
                        </div>
                        {detail.workOrders.map((wo) => (
                          <div
                            key={wo.work_order_id}
                            className="text-xs p-2 rounded-lg bg-[#e8f5ee] border border-[#cde4d8] flex items-center justify-between gap-2"
                          >
                            <span>
                              <strong>{wo.work_order_id}</strong> • {wo.title} (by {wo.actor})
                            </span>
                            <span className="px-2 py-0.5 rounded bg-white text-[10px] font-semibold border border-[#cde4d8]">
                              {wo.status}
                            </span>
                          </div>
                        ))}
                        {detail.notifications.map((n) => (
                          <div
                            key={n.notification_id}
                            className="text-xs p-2 rounded-lg bg-[#f4f9f6] border border-[#cde4d8]"
                          >
                            <span className="font-semibold text-[#143d2b]">
                              {n.notification_id} ({n.channel} → {n.recipient_demo}):
                            </span>{" "}
                            {n.message}
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Case Memory (RAG) & Incident Cluster */}
                    <div className="bg-white rounded-xl border border-[#cde4d8] p-4 space-y-2.5">
                      <div className="text-xs font-bold text-[#143d2b] flex items-center gap-1.5">
                        <Building2 className="w-4 h-4" />
                        Case Memory (RAG Supporting Evidence) &amp; Incident ({detail.incident?.incident_id ?? "Standalone"})
                      </div>
                      <p className="text-[11px] text-[#527061]">
                        Retrieved historical cases are supporting evidence only and never override Category Master rules.
                      </p>
                      <div className="space-y-1.5">
                        {detail.similarCases.map((sc) => (
                          <button
                            key={sc.grievance_id}
                            type="button"
                            onClick={() => setSelectedId(sc.grievance_id)}
                            className="w-full text-left text-xs p-2.5 rounded-lg bg-[#f4f9f6] hover:bg-[#e8f5ee] border border-[#cde4d8] space-y-1"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-[#143d2b]">
                                {sc.grievance_id} • {Math.round((sc.similarityScore ?? 0.7) * 100)}% match ({sc.broad_location_locality})
                              </span>
                              <StatusBadge status={sc.status} />
                            </div>
                            <div className="text-[#102a1e] line-clamp-1">{sc.complaint_text}</div>
                            <div className="text-[11px] text-[#527061]">{sc.similarityReason}</div>
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Audit Events */}
                    <div className="bg-white rounded-xl border border-[#cde4d8] p-4">
                      <div className="text-xs font-bold text-[#143d2b] mb-3">
                        Audit Log (Actor, Model, Confidence, Timestamp, Policy Rationale)
                      </div>
                      <div className="space-y-2.5 max-h-60 overflow-y-auto pr-1">
                        {detail.auditEvents.map((ev) => (
                          <div key={ev.event_id} className="text-xs border-l-2 border-[#143d2b] pl-3 py-0.5">
                            <div className="font-semibold text-[#102a1e]">
                              {ev.action} • {ev.actor_name} ({ev.actor_role})
                              {ev.model_name ? ` • ${ev.model_name}` : ""}
                              {ev.confidence !== null ? ` (${Math.round(ev.confidence * 100)}%)` : ""}
                            </div>
                            <div className="text-[#2f4f3f] mt-0.5">{ev.explanation}</div>
                            {ev.policy_rationale && (
                              <div className="text-[11px] text-[#527061] mt-0.5">
                                Policy: {ev.policy_rationale} • {new Date(ev.created_at).toLocaleString()}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>
          </>
        )}
      </main>
    </div>
  );
}

