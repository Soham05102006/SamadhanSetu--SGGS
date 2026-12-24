"use client";

import React, { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Download } from "lucide-react";
import { useAdminContext } from "@/components/admin/AdminContext";
import { StaffWorkbench, type DetailResponse, type QueueResponse } from "@/components/StaffWorkbench";
import type { IncidentClusterSummary } from "@/lib/grievance-service";

type ComplaintQueueTab = "all" | "human_review" | "disputed" | "quarantined" | "incidents";

function AllComplaintsContent() {
  const searchParams = useSearchParams();
  const {
    session,
    accounts,
    departments,
    categories,
    talukas,
    refreshBadgeCounts,
    showToast,
  } = useAdminContext();

  const initialGid = searchParams.get("grievanceId");
  const initialDept = searchParams.get("departmentId") || "ALL";
  const initialStatus = searchParams.get("status") || "ALL";
  const initialOverdue = searchParams.get("overdueOnly") === "true";
  const initialHumanReview = searchParams.get("humanReviewOnly") === "true";

  const [tab, setTab] = useState<ComplaintQueueTab>(initialHumanReview ? "human_review" : "all");
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [statusFilter, setStatusFilter] = useState(initialStatus);
  const [deptFilter, setDeptFilter] = useState(initialDept);
  const [catFilter, setCatFilter] = useState("ALL");
  const [priorityFilter, setPriorityFilter] = useState("ALL");
  const [slaRiskFilter, setSlaRiskFilter] = useState("ALL");
  const [talukaFilter, setTalukaFilter] = useState("ALL");
  const [languageFilter, setLanguageFilter] = useState("ALL");
  const [groupingFilter, setGroupingFilter] = useState<
    "ALL" | "INDIVIDUAL" | "CONFIRMED_GROUPS" | "POSSIBLE_MATCHES"
  >("ALL");
  const [overdueOnly, setOverdueOnly] = useState(initialOverdue);
  const [sortBy, setSortBy] = useState<
    "priority_desc" | "newest" | "oldest" | "longest_pending" | "overdue_first"
  >("priority_desc");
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
  const [selectedId, setSelectedId] = useState<string | null>(initialGid);
  const [detail, setDetail] = useState<DetailResponse | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [actionMsg, setActionMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const queueAbortRef = useRef<AbortController | null>(null);
  const clusterAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchQuery), 250);
    return () => clearTimeout(t);
  }, [searchQuery]);

  useEffect(() => {
    const gid = searchParams.get("grievanceId");
    if (gid) setSelectedId(gid);
  }, [searchParams]);

  const loadQueue = useCallback(async () => {
    if (!session || session.role === "CITIZEN") return;
    queueAbortRef.current?.abort();
    const controller = new AbortController();
    queueAbortRef.current = controller;
    setLoadingQueue(true);
    try {
      const params = new URLSearchParams();
      params.set("page", String(page));
      params.set("pageSize", String(pageSize));
      params.set("quarantined", tab === "quarantined" ? "true" : "false");
      if (statusFilter !== "ALL") params.set("status", statusFilter);
      if (deptFilter !== "ALL") params.set("departmentId", deptFilter);
      if (catFilter !== "ALL") params.set("categoryId", catFilter);
      if (priorityFilter !== "ALL") params.set("priority", priorityFilter);
      if (slaRiskFilter !== "ALL") params.set("slaRisk", slaRiskFilter);
      if (talukaFilter !== "ALL") params.set("taluka", talukaFilter);
      if (languageFilter !== "ALL") params.set("language", languageFilter);
      if (groupingFilter !== "ALL") params.set("groupingFilter", groupingFilter);
      if (tab === "human_review") params.set("humanReviewOnly", "true");
      if (dateFrom) params.set("dateFrom", dateFrom);
      if (dateTo) params.set("dateTo", dateTo);
      if (debouncedSearch.trim()) params.set("search", debouncedSearch.trim());
      if (overdueOnly) params.set("overdueOnly", "true");
      if (sortBy !== "priority_desc") params.set("sort", sortBy);

      const res = await fetch(`/api/grievances?${params.toString()}`, { signal: controller.signal });
      if (res.ok) {
        const data: QueueResponse = await res.json();
        setQueueData(data);
        setSelectedId((prev) => {
          if (prev && (data.items.some((i) => i.grievance_id === prev) || prev === searchParams.get("grievanceId"))) {
            return prev;
          }
          return data.items[0]?.grievance_id ?? null;
        });
      }
    } catch (err) {
      if ((err as { name?: string })?.name === "AbortError") return;
    } finally {
      if (queueAbortRef.current === controller) setLoadingQueue(false);
    }
  }, [
    session,
    tab,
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
    debouncedSearch,
    overdueOnly,
    sortBy,
    searchParams,
  ]);

  const loadClusters = useCallback(async () => {
    if (!session || session.role === "CITIZEN") return;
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
  }, [session, page, pageSize, groupingFilter, statusFilter, priorityFilter, talukaFilter, languageFilter, debouncedSearch]);

  useEffect(() => {
    loadQueue();
    if (
      groupingFilter === "CONFIRMED_GROUPS" ||
      groupingFilter === "POSSIBLE_MATCHES"
    ) {
      loadClusters();
    }
  }, [loadQueue, loadClusters, groupingFilter]);

  useEffect(() => {
    if (!selectedId || !session || session.role === "CITIZEN") {
      setDetail(null);
      return;
    }
    const controller = new AbortController();
    setLoadingDetail(true);
    fetch(`/api/grievances/${encodeURIComponent(selectedId)}`, {
      signal: controller.signal,
    })
      .then(async (r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!controller.signal.aborted) setDetail(d);
      })
      .catch((err) => {
        if ((err as { name?: string })?.name !== "AbortError") {
          showToast("err", "Unable to load complaint details.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingDetail(false);
      });
    return () => controller.abort();
  }, [selectedId, session, showToast]);

  async function runAction(action: string, extra?: Record<string, unknown>): Promise<boolean> {
    if (!detail || busyAction) return false;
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
        const msg = data.error ?? "Action denied.";
        setActionMsg({ type: "err", text: msg });
        showToast("err", msg);
        return false;
      } else {
        const nextStatus = data.grievance?.status ?? detail.grievance.status;
        const msg = `Action '${action}' recorded (${nextStatus}).`;
        setActionMsg({ type: "ok", text: msg });
        showToast("ok", msg);
        if (data.grievance) {
          setDetail(data as DetailResponse);
        }
        await Promise.all([loadQueue(), refreshBadgeCounts()]);
        return true;
      }
    } catch {
      const msg = "Network error while saving complaint action.";
      setActionMsg({ type: "err", text: msg });
      showToast("err", msg);
      return false;
    } finally {
      setBusyAction(false);
    }
  }

  async function handleBulkAction(
    grievanceIds: string[],
    action: "ASSIGN_DEPARTMENT" | "SET_PRIORITY" | "SET_STATUS" | "ACCEPT_CASE" | "QUARANTINE_SPAM",
    reason: string,
    extra?: { departmentId?: string; priority?: string; newStatus?: string }
  ) {
    if (busyAction) return;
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
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast("err", data.error ?? "Bulk operation failed.");
      } else {
        showToast("ok", `Updated ${data.updatedCount} complaint(s).`);
        await Promise.all([loadQueue(), refreshBadgeCounts()]);
      }
    } catch {
      showToast("err", "Network error while running bulk action.");
    } finally {
      setBusyAction(false);
    }
  }

  async function reviewPossibleMatch(candidateId: string, decision: "CONFIRM" | "SEPARATE") {
    if (busyAction) return;
    setBusyAction(true);
    try {
      const res = await fetch("/api/incidents", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ candidateGrievanceId: candidateId, decision }),
      });
      if (res.ok) {
        showToast("ok", `Incident match ${decision === "CONFIRM" ? "confirmed" : "separated"}.`);
        await Promise.all([loadClusters(), loadQueue()]);
      } else {
        showToast("err", "Unable to update incident match.");
      }
    } catch {
      showToast("err", "Network error while updating incident match.");
    } finally {
      setBusyAction(false);
    }
  }

  async function rerunAgents() {
    if (!detail || busyAction) return;
    setBusyAction(true);
    try {
      const res = await fetch(`/api/grievances/${encodeURIComponent(detail.grievance.grievance_id)}/agents`, {
        method: "POST",
      });
      if (res.ok) {
        setDetail(await res.json());
        showToast("ok", "6-Agent pipeline refreshed.");
      } else {
        showToast("err", "Unable to refresh 6-Agent pipeline.");
      }
    } catch {
      showToast("err", "Network error while running 6-Agent pipeline.");
    } finally {
      setBusyAction(false);
    }
  }

  if (!session) return null;

  return (
    <div className="space-y-4">
      {/* Sub-view Switcher */}
      <div className="bg-white rounded-lg border border-slate-200 p-2 flex flex-wrap gap-1.5">
        {(
          [
            { id: "all", label: "All Active Complaints", status: "ALL", group: "ALL" },
            { id: "human_review", label: "Human Review & Sensitive", status: "ALL", group: "ALL" },
            { id: "disputed", label: "Disputed Cases", status: "Disputed", group: "ALL" },
            { id: "incidents", label: "Incident Groups", status: "ALL", group: "CONFIRMED_GROUPS" },
            { id: "quarantined", label: "Quarantined / Suspected Spam", status: "ALL", group: "ALL" },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => {
              setTab(t.id);
              setStatusFilter(t.status);
              setGroupingFilter(t.group);
              setPage(1);
            }}
            className={`h-8 px-3.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
              tab === t.id
                ? "bg-[#142B4A] text-white"
                : "text-[#334155] hover:bg-slate-100"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Date Range & Privacy-Safe CSV Export */}
      <div className="bg-white rounded-lg border border-slate-200 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold text-[#172033]">Date Range:</span>
          <input
            type="date"
            aria-label="Filter from date"
            value={dateFrom}
            onChange={(e) => {
              setDateFrom(e.target.value);
              setPage(1);
            }}
            className="h-8 rounded-lg border border-slate-200 bg-[#F8FAFC] px-2 text-xs text-[#172033]"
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
            className="h-8 rounded-lg border border-slate-200 bg-[#F8FAFC] px-2 text-xs text-[#172033]"
          />
          {(dateFrom || dateTo) && (
            <button
              type="button"
              onClick={() => {
                setDateFrom("");
                setDateTo("");
                setPage(1);
              }}
              className="text-xs font-semibold text-[#64748B] hover:text-[#172033]"
            >
              Clear dates
            </button>
          )}
        </div>

        {session.role === "ADMIN" && (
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
              ...(tab === "human_review" ? { humanReviewOnly: "true" } : {}),
              ...(tab === "quarantined" ? { quarantined: "true" } : { quarantined: "false" }),
              ...(searchQuery.trim() ? { search: searchQuery.trim() } : {}),
            }).toString()}`}
            className="h-8 inline-flex items-center gap-1.5 px-3 rounded-lg bg-[#142B4A] hover:bg-[#1D3B63] text-white text-xs font-semibold transition"
          >
            <Download className="w-3.5 h-3.5" />
            Export Privacy-Safe CSV (Max 100)
          </a>
        )}
      </div>

      <StaffWorkbench
        mode={tab === "quarantined" ? "quarantine" : "queue"}
        session={session}
        departments={departments}
        categories={categories}
        talukas={talukas}
        officers={accounts}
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
        overdueOnly={overdueOnly}
        sortBy={sortBy}
        onBulkAction={session.role === "ADMIN" ? handleBulkAction : undefined}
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
          if (next.overdueOnly !== undefined) setOverdueOnly(next.overdueOnly);
          if (next.sortBy !== undefined) setSortBy(next.sortBy);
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
  );
}

export default function AllComplaintsPage() {
  return (
    <Suspense fallback={<div className="h-48 rounded-lg bg-slate-200/70 animate-pulse" />}>
      <AllComplaintsContent />
    </Suspense>
  );
}
