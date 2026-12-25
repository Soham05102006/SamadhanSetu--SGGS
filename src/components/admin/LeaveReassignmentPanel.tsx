"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRightLeft,
  CalendarCheck,
  CheckCircle2,
  RefreshCw,
  UserCheck,
  XCircle,
} from "lucide-react";
import AnimatedList from "@/components/AnimatedList";
import { PriorityBadge, StatusBadge } from "@/components/Badges";
import { useAdminContext } from "@/components/admin/AdminContext";
import { useOfficerTheme } from "@/components/officer/OfficerThemeContext";
import { EmptyStateCard } from "@/components/ui/DesignSystem";
import type { EligibleReplacementSuggestion } from "@/lib/leave-service";
import type { ComplaintReassignmentRecord, OfficerLeaveRequestRecord } from "@/lib/types";

interface LeaveSummaryCounts {
  total: number;
  pending: number;
  approved: number;
  rejected: number;
}

interface LeaveAnimatedItem {
  id: string;
  leave: OfficerLeaveRequestRecord;
  icon: React.ReactElement;
  title: string;
  description: string;
  meta: string;
  displayOfficer: string;
  designation: string;
  deptLabel: string;
  submittedDate: string;
}

const DEFAULT_LEAVE_TYPES = ["Annual", "Casual", "Medical", "Earned", "Emergency", "Maternity Leave", "Training", "Official Duty"];

export function LeaveReassignmentPanel() {
  const router = useRouter();
  const { session, accounts, departments, showToast } = useAdminContext();
  const { theme } = useOfficerTheme();
  const isAdmin = session?.role === "ADMIN";

  const [tab, setTab] = useState<"leave" | "reassign" | "history">("leave");

  // Administrative leave filters
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [officerFilter, setOfficerFilter] = useState("ALL");
  const [deptFilter, setDeptFilter] = useState("ALL");
  const [leaveTypeFilter, setLeaveTypeFilter] = useState("ALL");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  // API state
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [summary, setSummary] = useState<LeaveSummaryCounts>({
    total: 0,
    pending: 0,
    approved: 0,
    rejected: 0,
  });
  const [availableLeaveTypes, setAvailableLeaveTypes] = useState<string[]>(DEFAULT_LEAVE_TYPES);
  const [leaveRequests, setLeaveRequests] = useState<OfficerLeaveRequestRecord[]>([]);
  const [reassignmentHistory, setReassignmentHistory] = useState<ComplaintReassignmentRecord[]>([]);
  const [pendingLeaveCases, setPendingLeaveCases] = useState<Array<Record<string, unknown>>>([]);
  const [pendingReassignmentRequests, setPendingReassignmentRequests] = useState<Array<Record<string, unknown>>>([]);

  // Synchronized Leave Details & Review Panel state
  const [reviewingLeave, setReviewingLeave] = useState<OfficerLeaveRequestRecord | null>(null);
  const [suggestions, setSuggestions] = useState<EligibleReplacementSuggestion[]>([]);
  const [loadingSuggestions, setLoadingSuggestions] = useState(false);
  const [selectedReplacement, setSelectedReplacement] = useState("");
  const [adminRemarks, setAdminRemarks] = useState("");
  const [autoReassign, setAutoReassign] = useState(true);
  const detailPanelRef = useRef<HTMLDivElement | null>(null);
  const suggestionsAbortRef = useRef<AbortController | null>(null);

  // Manual complaint reassignment form
  const [selectedCaseIds, setSelectedCaseIds] = useState<string[]>([]);
  const [manualGrievanceId, setManualGrievanceId] = useState("");
  const [targetOfficerId, setTargetOfficerId] = useState("");
  const [targetDeptId, setTargetDeptId] = useState("");
  const [reassignReason, setReassignReason] = useState("");
  const [busy, setBusy] = useState(false);

  const staffOfficers = useMemo(
    () =>
      accounts.filter(
        (a) => a.is_active && (a.role === "DEPT_OFFICER" || a.role === "CATEGORY_OFFICER")
      ),
    [accounts]
  );

  const selectLeaveForInspection = useCallback(
    async (leave: OfficerLeaveRequestRecord | null, scrollOnMobile = false) => {
      if (!leave) {
        setReviewingLeave(null);
        setSuggestions([]);
        return;
      }
      setReviewingLeave(leave);
      setAdminRemarks(leave.admin_remarks ?? "");
      setSelectedReplacement(leave.replacement_user_id ?? "");
      setAutoReassign(true);

      if (scrollOnMobile && typeof window !== "undefined" && window.innerWidth < 1280) {
        setTimeout(() => {
          detailPanelRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
        }, 50);
      }

      if (!isAdmin) return;
      suggestionsAbortRef.current?.abort();
      const controller = new AbortController();
      suggestionsAbortRef.current = controller;
      setLoadingSuggestions(true);
      try {
        const res = await fetch(
          `/api/admin/leave-reassignment?suggestForOfficerId=${encodeURIComponent(leave.officer_user_id)}`,
          { signal: controller.signal }
        );
        if (res.ok) {
          const data = await res.json();
          if (controller.signal.aborted) return;
          const sugs: EligibleReplacementSuggestion[] = data.suggestions ?? [];
          setSuggestions(sugs);
          if (!leave.replacement_user_id && sugs[0]) {
            setSelectedReplacement(sugs[0].user_id);
          }
        }
      } catch (err) {
        if ((err as { name?: string })?.name !== "AbortError") {
          setSuggestions([]);
        }
      } finally {
        if (suggestionsAbortRef.current === controller) {
          setLoadingSuggestions(false);
        }
      }
    },
    [isAdmin]
  );

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const params = new URLSearchParams();
      if (statusFilter !== "ALL") params.set("status", statusFilter);
      if (officerFilter !== "ALL") params.set("officerId", officerFilter);
      if (deptFilter !== "ALL") params.set("departmentId", deptFilter);
      if (leaveTypeFilter !== "ALL") params.set("leaveType", leaveTypeFilter);
      if (dateFrom) params.set("dateFrom", dateFrom);
      if (dateTo) params.set("dateTo", dateTo);

      const res = await fetch(`/api/admin/leave-reassignment?${params.toString()}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = data.error ?? "Failed to load leave and reassignment records.";
        setLoadError(msg);
        showToast("err", msg);
        return;
      }

      const nextLeaves: OfficerLeaveRequestRecord[] = data.leaveRequests ?? [];
      setLeaveRequests(nextLeaves);
      setReassignmentHistory(data.reassignmentHistory ?? []);
      setPendingLeaveCases(data.pendingLeaveCases ?? []);
      setPendingReassignmentRequests(data.pendingReassignmentRequests ?? []);

      if (data.summary) {
        setSummary(data.summary);
      } else {
        setSummary({
          total: nextLeaves.length,
          pending: nextLeaves.filter((l) => l.status === "Pending").length,
          approved: nextLeaves.filter((l) => l.status === "Approved").length,
          rejected: nextLeaves.filter((l) => l.status === "Rejected").length,
        });
      }

      if (Array.isArray(data.leaveTypes) && data.leaveTypes.length > 0) {
        const merged = Array.from(new Set([...DEFAULT_LEAVE_TYPES, ...data.leaveTypes]));
        setAvailableLeaveTypes(merged);
      }

      setReviewingLeave((prev) => {
        if (nextLeaves.length === 0) return null;
        if (prev) {
          const freshMatch = nextLeaves.find((l) => l.leave_id === prev.leave_id);
          if (freshMatch) return freshMatch;
        }
        return nextLeaves[0];
      });
    } catch {
      const msg = "Network error while loading leave and reassignment records.";
      setLoadError(msg);
      showToast("err", msg);
    } finally {
      setLoading(false);
    }
  }, [statusFilter, officerFilter, deptFilter, leaveTypeFilter, dateFrom, dateTo, showToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Keep replacement suggestions synced when initial leave auto-selects on load
  useEffect(() => {
    if (!reviewingLeave) return;
    if (suggestions.length === 0 && !loadingSuggestions && isAdmin) {
      selectLeaveForInspection(reviewingLeave, false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reviewingLeave?.leave_id]);

  async function handleDecision(decision: "Approved" | "Rejected") {
    if (!reviewingLeave || busy) return;
    setBusy(true);
    try {
      const res = await fetch("/api/admin/leave-reassignment", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "REVIEW_LEAVE",
          leaveId: reviewingLeave.leave_id,
          decision,
          adminRemarks,
          replacementUserId: selectedReplacement || undefined,
          reassignOpenCases: decision === "Approved" && autoReassign,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast("err", data.error ?? "Failed to update leave request.");
      } else {
        const verb =
          reviewingLeave.status === "Approved" && decision === "Approved"
            ? "updated backup & remarks"
            : decision.toLowerCase();
        showToast(
          "ok",
          `Leave ${reviewingLeave.leave_id} ${verb}${
            data.reassignedCount ? ` (${data.reassignedCount} open complaint(s) reassigned)` : ""
          }.`
        );
        await loadData();
      }
    } catch {
      showToast("err", "Network error while saving leave decision.");
    } finally {
      setBusy(false);
    }
  }

  async function handleReassignSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    const ids = [
      ...selectedCaseIds,
      ...(manualGrievanceId.trim()
        ? manualGrievanceId
            .split(",")
            .map((s) => s.trim().toUpperCase())
            .filter(Boolean)
        : []),
    ];
    if (ids.length === 0) {
      showToast("err", "Select or enter at least one Grievance ID to reassign.");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/admin/leave-reassignment", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "REASSIGN_COMPLAINTS",
          grievanceIds: ids,
          toUserId: targetOfficerId || staffOfficers[0]?.user_id,
          toDepartmentId: targetDeptId || undefined,
          reason: reassignReason,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast("err", data.error ?? "Reassignment failed.");
      } else {
        showToast("ok", `Reassigned ${data.updatedCount} complaint(s) and recorded audit trail.`);
        setSelectedCaseIds([]);
        setManualGrievanceId("");
        setReassignReason("");
        await loadData();
      }
    } catch {
      showToast("err", "Network error while reassigning complaints.");
    } finally {
      setBusy(false);
    }
  }

  const hasActiveFilters =
    statusFilter !== "ALL" ||
    officerFilter !== "ALL" ||
    deptFilter !== "ALL" ||
    leaveTypeFilter !== "ALL" ||
    Boolean(dateFrom) ||
    Boolean(dateTo);

  function resetFilters() {
    setStatusFilter("ALL");
    setOfficerFilter("ALL");
    setDeptFilter("ALL");
    setLeaveTypeFilter("ALL");
    setDateFrom("");
    setDateTo("");
  }

  const animatedItems: LeaveAnimatedItem[] = useMemo(
    () =>
      leaveRequests.map((l) => {
        const displayOfficer = l.officer_name.split("—")[0]?.trim() || l.officer_name;
        const designation =
          l.officer_designation ||
          (l.officer_role === "CATEGORY_OFFICER" ? "Category Officer" : "Department Officer");
        const deptLabel =
          l.department_names && l.department_names.length > 0
            ? l.department_names.join(", ")
            : l.department_ids && l.department_ids.length > 0
              ? l.department_ids.join(", ")
              : "Cross-Department";
        const submittedDate = l.created_at ? l.created_at.slice(0, 10) : "—";

        return {
          id: l.leave_id,
          leave: l,
          icon: (
            <CalendarCheck
              className={`w-4 h-4 ${
                l.status === "Approved"
                  ? "text-emerald-700"
                  : l.status === "Rejected"
                    ? "text-rose-700"
                    : "text-amber-700"
              }`}
              aria-hidden="true"
            />
          ),
          title: `${displayOfficer} — ${l.leave_type}`,
          description: `${deptLabel} • ${l.start_date} to ${l.end_date} • ${l.status}`,
          meta: submittedDate,
          displayOfficer,
          designation,
          deptLabel,
          submittedDate,
        };
      }),
    [leaveRequests]
  );

  const selectedIndex = useMemo(() => {
    if (!reviewingLeave) return leaveRequests.length > 0 ? 0 : -1;
    const idx = leaveRequests.findIndex((l) => l.leave_id === reviewingLeave.leave_id);
    return idx >= 0 ? idx : 0;
  }, [leaveRequests, reviewingLeave]);

  const handleLeaveSelection = useCallback(
    (item: LeaveAnimatedItem) => {
      if (item?.leave) {
        selectLeaveForInspection(item.leave, true);
      }
    },
    [selectLeaveForInspection]
  );

  return (
    <div className="space-y-4">
      {/* KPI Summary Cards (True Database Totals) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white rounded-lg border border-amber-200 p-4">
          <div className="text-[11px] font-semibold uppercase text-amber-800">Pending Leave Requests</div>
          <div className="text-2xl font-bold text-amber-900 mt-1 tabular-nums">{summary.pending}</div>
          <div className="text-[11px] text-[#64748B] mt-0.5">Awaiting admin review</div>
        </div>
        <div className="bg-white rounded-lg border border-emerald-200 p-4">
          <div className="text-[11px] font-semibold uppercase text-emerald-800">Approved Leaves</div>
          <div className="text-2xl font-bold text-emerald-900 mt-1 tabular-nums">{summary.approved}</div>
          <div className="text-[11px] text-[#64748B] mt-0.5">
            Active absences • {summary.rejected} rejected
          </div>
        </div>
        <div className="bg-white rounded-lg border border-slate-200 p-4">
          <div className="text-[11px] font-semibold uppercase text-[#142B4A]">Pending Reassignments</div>
          <div className="text-2xl font-bold text-[#142B4A] mt-1 tabular-nums">
            {pendingLeaveCases.length + pendingReassignmentRequests.length}
          </div>
          <div className="text-[11px] text-[#64748B] mt-0.5">
            {pendingLeaveCases.length} on-leave cases • {pendingReassignmentRequests.length} requests
          </div>
        </div>
        <div className="bg-white rounded-lg border border-slate-200 p-4">
          <div className="text-[11px] font-semibold uppercase text-[#64748B]">Reassignment History</div>
          <div className="text-2xl font-bold text-[#172033] mt-1 tabular-nums">{reassignmentHistory.length}</div>
          <div className="text-[11px] text-[#64748B] mt-0.5">
            Audited transfers • {summary.total} leave records
          </div>
        </div>
      </div>

      {/* Navigation Tabs & Filters Toolbar */}
      <div className="bg-white rounded-lg border border-slate-200 p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setTab("leave")}
              className={`h-8 px-3.5 rounded-lg text-xs font-semibold cursor-pointer transition ${
                tab === "leave" ? "bg-[#142B4A] text-white" : "text-[#334155] hover:bg-slate-100"
              }`}
            >
              Leave Requests ({summary.total})
            </button>
            {isAdmin && (
              <button
                type="button"
                onClick={() => setTab("reassign")}
                className={`h-8 px-3.5 rounded-lg text-xs font-semibold cursor-pointer transition ${
                  tab === "reassign" ? "bg-[#142B4A] text-white" : "text-[#334155] hover:bg-slate-100"
                }`}
              >
                Reassign Complaints ({pendingLeaveCases.length + pendingReassignmentRequests.length})
              </button>
            )}
            <button
              type="button"
              onClick={() => setTab("history")}
              className={`h-8 px-3.5 rounded-lg text-xs font-semibold cursor-pointer transition ${
                tab === "history" ? "bg-[#142B4A] text-white" : "text-[#334155] hover:bg-slate-100"
              }`}
            >
              Reassignment History ({reassignmentHistory.length})
            </button>
          </div>

          <div className="flex items-center gap-2">
            {tab === "leave" && hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="h-8 px-2.5 rounded-lg border border-slate-200 bg-[#F8FAFC] text-xs font-semibold text-[#334155] hover:bg-slate-100 cursor-pointer"
              >
                Reset Filters
              </button>
            )}
            <button
              type="button"
              disabled={loading}
              onClick={loadData}
              className="h-8 inline-flex items-center gap-1.5 px-3 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-[#172033] hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
            </button>
          </div>
        </div>

        {tab === "leave" && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-2.5 pt-2 border-t border-slate-100 text-xs">
            <div>
              <label className="block text-[10px] font-semibold uppercase tracking-wide text-[#64748B] mb-1">
                Status
              </label>
              <select
                aria-label="Filter leave status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="h-8 w-full rounded-lg border border-slate-200 bg-[#F8FAFC] px-2.5 text-xs text-[#172033]"
              >
                <option value="ALL">All Statuses</option>
                <option value="Pending">Pending ({summary.pending})</option>
                <option value="Approved">Approved ({summary.approved})</option>
                <option value="Rejected">Rejected ({summary.rejected})</option>
              </select>
            </div>

            {isAdmin && (
              <div>
                <label className="block text-[10px] font-semibold uppercase tracking-wide text-[#64748B] mb-1">
                  Officer
                </label>
                <select
                  aria-label="Filter leave officer"
                  value={officerFilter}
                  onChange={(e) => setOfficerFilter(e.target.value)}
                  className="h-8 w-full rounded-lg border border-slate-200 bg-[#F8FAFC] px-2.5 text-xs text-[#172033]"
                >
                  <option value="ALL">All Officers</option>
                  {staffOfficers.map((o) => (
                    <option key={o.user_id} value={o.user_id}>
                      {o.full_name.split("—")[0]?.trim() || o.full_name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {isAdmin && (
              <div>
                <label className="block text-[10px] font-semibold uppercase tracking-wide text-[#64748B] mb-1">
                  Department
                </label>
                <select
                  aria-label="Filter leave department"
                  value={deptFilter}
                  onChange={(e) => setDeptFilter(e.target.value)}
                  className="h-8 w-full rounded-lg border border-slate-200 bg-[#F8FAFC] px-2.5 text-xs text-[#172033]"
                >
                  <option value="ALL">All Departments</option>
                  {departments.map((d) => (
                    <option key={d.department_id} value={d.department_id}>
                      {d.department_id}: {d.department_name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-[10px] font-semibold uppercase tracking-wide text-[#64748B] mb-1">
                Leave Type
              </label>
              <select
                aria-label="Filter leave type"
                value={leaveTypeFilter}
                onChange={(e) => setLeaveTypeFilter(e.target.value)}
                className="h-8 w-full rounded-lg border border-slate-200 bg-[#F8FAFC] px-2.5 text-xs text-[#172033]"
              >
                <option value="ALL">All Leave Types</option>
                {availableLeaveTypes.map((lt) => (
                  <option key={lt} value={lt}>
                    {lt}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-semibold uppercase tracking-wide text-[#64748B] mb-1">
                Leave Window From
              </label>
              <input
                type="date"
                aria-label="Filter leave start date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="h-8 w-full rounded-lg border border-slate-200 bg-[#F8FAFC] px-2 text-xs text-[#172033]"
              />
            </div>

            <div>
              <label className="block text-[10px] font-semibold uppercase tracking-wide text-[#64748B] mb-1">
                Leave Window To
              </label>
              <input
                type="date"
                aria-label="Filter leave end date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="h-8 w-full rounded-lg border border-slate-200 bg-[#F8FAFC] px-2 text-xs text-[#172033]"
              />
            </div>
          </div>
        )}
      </div>

      {/* Tab 1: Leave Requests using React Bits AnimatedList + Synchronized Review Panel */}
      {tab === "leave" && (
        loadError ? (
          <div
            role="alert"
            className="bg-rose-50 border border-rose-200 text-rose-900 rounded-lg p-5 flex flex-wrap items-center justify-between gap-3 text-xs"
          >
            <div className="flex items-center gap-2.5">
              <AlertCircle className="w-5 h-5 text-rose-700 shrink-0" aria-hidden="true" />
              <div>
                <div className="font-bold">Unable to load officer leave requests</div>
                <div className="text-rose-800 mt-0.5">{loadError}</div>
              </div>
            </div>
            <button
              type="button"
              onClick={loadData}
              className="h-8 inline-flex items-center gap-1.5 px-3.5 rounded-lg bg-white border border-rose-200 font-semibold text-rose-900 hover:bg-rose-100 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Retry
            </button>
          </div>
        ) : loading && leaveRequests.length === 0 ? (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch animate-pulse">
            <div className="xl:col-span-7 bg-white rounded-lg border border-slate-200 p-4 space-y-3">
              <div className="h-5 w-48 rounded bg-slate-200" />
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className="h-20 rounded-lg bg-slate-100" />
              ))}
            </div>
            <div className="xl:col-span-5 bg-white rounded-lg border border-slate-200 p-5 h-80 space-y-3">
              <div className="h-5 w-44 rounded bg-slate-200" />
              <div className="h-20 rounded-lg bg-slate-100" />
              <div className="h-10 rounded-lg bg-slate-100" />
            </div>
          </div>
        ) : leaveRequests.length === 0 ? (
          <EmptyStateCard
            icon={CalendarCheck}
            title="No leave requests found."
            description={
              hasActiveFilters
                ? "No officer leave requests matched your active status, officer, department, leave type, or date filters."
                : "Officer-submitted leave requests will appear here for administrative review, backup officer assignment, and complaint handover."
            }
            actionLabel={hasActiveFilters ? "Reset Filters" : undefined}
            onAction={hasActiveFilters ? resetFilters : undefined}
          />
        ) : (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
            {/* AnimatedList Leave Queue */}
            <div className="xl:col-span-7 h-full min-w-0 bg-white rounded-lg border border-slate-200 p-4 flex flex-col space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
                <div>
                  <h2 className="text-sm font-bold text-[#142B4A]">
                    Officer Leave Requests ({leaveRequests.length})
                  </h2>
                  <p className="text-[11px] text-[#64748B]">
                    Select a request to view details, assign eligible backup officers, or approve/reject leave.
                  </p>
                </div>
                <span className="text-[11px] font-medium text-[#64748B] bg-[#F8FAFC] border border-slate-200 px-2 py-0.5 rounded-md">
                  Arrow keys + Enter supported
                </span>
              </div>

              <div className="w-full min-w-0 rounded-lg bg-[#F8FAFC] border border-slate-200/80 p-1.5">
                <AnimatedList
                  key={`al-${statusFilter}-${officerFilter}-${deptFilter}-${leaveTypeFilter}-${dateFrom}-${dateTo}-${leaveRequests.length}`}
                  items={animatedItems}
                  onItemSelect={(item: LeaveAnimatedItem) => handleLeaveSelection(item)}
                  initialSelectedIndex={selectedIndex}
                  selectOnHover={false}
                  enableArrowNavigation={true}
                  animation="pop"
                  theme={theme === "dark" ? "dark" : "light"}
                  frame={false}
                  width={1200}
                  maxHeight={540}
                  radius={10}
                  gap={8}
                  stagger={0.05}
                  fadeSize={32}
                  accentColor={theme === "dark" ? "#3B82F6" : "#2563EB"}
                  className="w-full"
                  style={
                    theme === "dark"
                      ? ({
                          "--al-width": "100%",
                          "--al-tile": "#111c31",
                          "--al-tile-edge": "#24344e",
                          "--al-tile-highlight": "rgba(255, 255, 255, 0.04)",
                          "--al-tile-shadow": "0 2px 6px rgba(2, 6, 23, 0.45)",
                          "--al-ink": "#f1f5f9",
                          "--al-muted": "#94a3b8",
                          "--al-well": "#1c2c46",
                          "--al-thumb": "rgba(148, 163, 184, 0.3)",
                          "--al-hover": "brightness(1.08)",
                          "--al-press": "brightness(0.95)",
                          "--al-active": "none",
                        } as React.CSSProperties)
                      : ({
                          "--al-width": "100%",
                          "--al-tile": "#ffffff",
                          "--al-tile-edge": "#e2e8f0",
                          "--al-tile-highlight": "rgba(255, 255, 255, 1)",
                          "--al-tile-shadow": "0 1px 2px rgba(15, 23, 42, 0.04)",
                          "--al-ink": "#172033",
                          "--al-muted": "#64748b",
                          "--al-well": "#f1f5f9",
                          "--al-thumb": "rgba(20, 43, 74, 0.22)",
                          "--al-hover": "brightness(0.985)",
                          "--al-press": "brightness(0.97)",
                          "--al-active": "none",
                        } as React.CSSProperties)
                  }
                  renderItem={(item: LeaveAnimatedItem, _index: number, isSelected: boolean) => {
                    const l = item.leave;
                    const statusBadgeClass =
                      l.status === "Approved"
                        ? "bg-emerald-50 text-emerald-900 border-emerald-200"
                        : l.status === "Rejected"
                          ? "bg-rose-50 text-rose-900 border-rose-200"
                          : "bg-amber-50 text-amber-900 border-amber-200";

                    return (
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 w-full min-w-0">
                        <div className="flex items-start gap-3 min-w-0 flex-1">
                          <span className="animated-list__lead mt-0.5 shrink-0">{item.icon}</span>
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`text-sm font-bold leading-snug ${
                                  isSelected ? "text-[#142B4A]" : "text-[#172033]"
                                }`}
                              >
                                {item.title}
                              </span>
                              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 text-[#334155]">
                                {item.designation}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded-[4px] border text-[10px] font-bold ${statusBadgeClass}`}
                              >
                                {l.status}
                              </span>
                            </div>

                            <div className="text-xs text-[#334155] leading-relaxed break-words">
                              <span className="font-medium text-[#142B4A]">{item.deptLabel}</span>
                              <span className="mx-1.5 text-slate-400">•</span>
                              <span className="tabular-nums font-medium">
                                {l.start_date} to {l.end_date}
                              </span>
                            </div>

                            <div className="text-[11px] text-[#64748B] line-clamp-1">
                              {l.reason}
                            </div>
                          </div>
                        </div>

                        <div className="flex sm:flex-col items-center sm:items-end justify-between gap-1.5 shrink-0 pl-12 sm:pl-0">
                          <span className="text-[11px] font-mono font-semibold text-[#142B4A]">
                            {l.leave_id}
                          </span>
                          <span className="text-[11px] text-[#64748B] tabular-nums">
                            Submitted {item.submittedDate}
                          </span>
                          {l.replacement_name && (
                            <span className="text-[10px] font-semibold text-[#0D9488] max-w-[170px] truncate">
                              Backup: {l.replacement_name.split("—")[0]?.trim()}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  }}
                />
              </div>
            </div>

            {/* Leave Request Details & Administrative Actions Inspector */}
            <div
              ref={detailPanelRef}
              className="xl:col-span-5 h-full bg-white rounded-lg border border-slate-200 p-5 flex flex-col space-y-4 text-xs"
            >
              {!reviewingLeave ? (
                <div className="py-12 text-center text-[#64748B]">
                  Select a leave request from the list to inspect details and manage backup officer handover.
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-slate-100">
                    <div className="min-w-0">
                      <div className="text-[11px] font-mono font-bold text-[#2563EB]">
                        {reviewingLeave.leave_id}
                      </div>
                      <h3 className="text-base font-bold text-[#172033] mt-0.5 break-words">
                        {reviewingLeave.officer_name}
                      </h3>
                      <p className="text-[11px] text-[#64748B] mt-0.5">
                        {reviewingLeave.officer_designation || reviewingLeave.officer_role}
                        {reviewingLeave.department_names && reviewingLeave.department_names.length > 0
                          ? ` • ${reviewingLeave.department_names.join(", ")}`
                          : ""}
                      </p>
                    </div>
                    <span
                      className={`px-2.5 py-1 rounded-[4px] text-[11px] font-bold border shrink-0 ${
                        reviewingLeave.status === "Approved"
                          ? "bg-emerald-50 text-emerald-900 border-emerald-200"
                          : reviewingLeave.status === "Rejected"
                            ? "bg-rose-50 text-rose-900 border-rose-200"
                            : "bg-amber-50 text-amber-900 border-amber-200"
                      }`}
                    >
                      {reviewingLeave.status}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 bg-[#F8FAFC] border border-slate-200 rounded-lg p-3">
                    <div>
                      <div className="text-[10px] font-semibold uppercase text-[#64748B]">Leave Type</div>
                      <div className="font-semibold text-[#172033] mt-0.5">{reviewingLeave.leave_type}</div>
                    </div>
                    <div>
                      <div className="text-[10px] font-semibold uppercase text-[#64748B]">Submitted Date</div>
                      <div className="font-semibold text-[#172033] mt-0.5 tabular-nums">
                        {reviewingLeave.created_at.slice(0, 10)}
                      </div>
                    </div>
                    <div className="col-span-2">
                      <div className="text-[10px] font-semibold uppercase text-[#64748B]">Requested Dates</div>
                      <div className="font-semibold text-[#142B4A] mt-0.5 tabular-nums">
                        {reviewingLeave.start_date} to {reviewingLeave.end_date}
                      </div>
                    </div>
                    {reviewingLeave.replacement_name && (
                      <div className="col-span-2">
                        <div className="text-[10px] font-semibold uppercase text-[#64748B]">
                          Assigned Backup Officer
                        </div>
                        <div className="font-semibold text-[#0D9488] mt-0.5">
                          {reviewingLeave.replacement_name}
                        </div>
                      </div>
                    )}
                    {reviewingLeave.reviewed_by_name && (
                      <div className="col-span-2 pt-1.5 border-t border-slate-200 text-[11px] text-[#64748B]">
                        Reviewed by <strong className="text-[#172033]">{reviewingLeave.reviewed_by_name}</strong>
                        {reviewingLeave.reviewed_at
                          ? ` on ${new Date(reviewingLeave.reviewed_at).toLocaleString()}`
                          : ""}
                      </div>
                    )}
                  </div>

                  <div className="p-3 rounded-lg bg-white border border-slate-200 text-[#334155]">
                    <div className="text-[10px] font-semibold uppercase text-[#64748B] mb-1">
                      Officer Reason & Handover Note
                    </div>
                    <div className="leading-relaxed break-words">{reviewingLeave.reason}</div>
                  </div>

                  {isAdmin && reviewingLeave.status !== "Rejected" && (
                    <div className="space-y-3 pt-1">
                      <div className="space-y-1.5">
                        <label className="block font-bold text-[#142B4A]">
                          Backup / Replacement Officer (Ranked by Scope &amp; Lowest Pending Load)
                        </label>
                        {loadingSuggestions ? (
                          <div className="text-[#64748B] py-1">Computing eligible replacements...</div>
                        ) : (
                          <select
                            aria-label="Replacement officer"
                            value={selectedReplacement}
                            onChange={(e) => setSelectedReplacement(e.target.value)}
                            className="h-9 w-full rounded-lg border border-slate-200 bg-[#F8FAFC] px-2.5 text-xs text-[#172033]"
                          >
                            <option value="">No replacement assigned yet</option>
                            {suggestions.map((s) => (
                              <option key={s.user_id} value={s.user_id}>
                                {s.full_name} — {s.matchReason}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>

                      <label className="flex items-start gap-2 cursor-pointer text-[#334155]">
                        <input
                          type="checkbox"
                          checked={autoReassign}
                          onChange={(e) => setAutoReassign(e.target.checked)}
                          className="mt-0.5"
                        />
                        <span>
                          Automatically reassign open assigned cases to selected backup officer upon approval/update
                        </span>
                      </label>

                      <div>
                        <label className="block font-semibold text-[#172033] mb-1">
                          Administrative Remarks
                        </label>
                        <input
                          type="text"
                          aria-label="Administrative remarks"
                          value={adminRemarks}
                          onChange={(e) => setAdminRemarks(e.target.value)}
                          placeholder="Add remarks (saved in database and audit log)..."
                          className="h-9 w-full rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 text-xs text-[#172033]"
                        />
                      </div>

                      {reviewingLeave.status === "Pending" ? (
                        <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-slate-100">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleDecision("Rejected")}
                            className="h-9 inline-flex items-center gap-1.5 px-3.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-900 font-semibold hover:bg-rose-100 disabled:opacity-50 cursor-pointer"
                          >
                            <XCircle className="w-3.5 h-3.5" /> Reject Leave
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleDecision("Approved")}
                            className="h-9 inline-flex items-center gap-1.5 px-4 rounded-lg bg-[#142B4A] hover:bg-[#1D3B63] text-white font-semibold disabled:opacity-50 cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" /> Approve Leave
                          </button>
                        </div>
                      ) : (
                        <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-slate-100">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleDecision("Approved")}
                            className="h-9 inline-flex items-center gap-1.5 px-4 rounded-lg bg-[#142B4A] hover:bg-[#1D3B63] text-white font-semibold disabled:opacity-50 cursor-pointer"
                          >
                            <UserCheck className="w-3.5 h-3.5" /> Update Backup Officer
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {reviewingLeave.status === "Rejected" && (
                    <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-900 text-[11px] space-y-1">
                      <div className="font-bold">Leave Request Rejected</div>
                      <div>
                        Remarks: {reviewingLeave.admin_remarks || "No administrative remarks recorded."}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        )
      )}

      {/* Tab 2: Pending Reassignments & Manual Transfer (Admin Only) */}
      {tab === "reassign" && isAdmin && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          <div className="lg:col-span-7 min-w-0 space-y-4">
            <div className="bg-white rounded-lg border border-slate-200 overflow-hidden">
              <div className="px-4 py-3 bg-[#F8FAFC] border-b border-slate-200 text-xs font-bold text-[#142B4A]">
                Open Complaints Assigned to Officers on Leave ({pendingLeaveCases.length})
              </div>
              {pendingLeaveCases.length === 0 ? (
                <div className="p-6 text-center text-xs text-[#64748B]">
                  No open grievances currently assigned to officers on approved leave.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 text-xs">
                  {pendingLeaveCases.map((c) => {
                    const gid = String(c.grievance_id);
                    const checked = selectedCaseIds.includes(gid);
                    return (
                      <label key={gid} className="px-4 py-3 flex items-center justify-between gap-3 cursor-pointer hover:bg-slate-50">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setSelectedCaseIds((prev) =>
                                checked ? prev.filter((x) => x !== gid) : [...prev, gid]
                              )
                            }
                            className="mt-0.5"
                          />
                          <div className="min-w-0">
                            <div className="font-semibold text-[#142B4A]">
                              {gid} • {String(c.subcategory)}
                            </div>
                            <div className="text-[11px] text-[#64748B]">
                              Officer on leave: {String(c.officer_name)} ({String(c.leave_dates)}) • Dept{" "}
                              {String(c.department_id)}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <PriorityBadge priority={String(c.priority)} />
                          <StatusBadge status={String(c.status)} />
                        </div>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="bg-white rounded-lg border border-slate-200 overflow-hidden">
              <div className="px-4 py-3 bg-[#F8FAFC] border-b border-slate-200 text-xs font-bold text-[#172033]">
                Pending Officer Reassignment Requests ({pendingReassignmentRequests.length})
              </div>
              {pendingReassignmentRequests.length === 0 ? (
                <div className="p-6 text-center text-xs text-[#64748B]">
                  No pending &ldquo;Complaint Reassignment&rdquo; requests in the internal queue.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 text-xs">
                  {pendingReassignmentRequests.map((r) => (
                    <div key={String(r.request_id)} className="px-4 py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="font-semibold text-[#142B4A]">
                          {String(r.request_id)} • {String(r.subject)}
                        </div>
                        <div className="text-[11px] text-[#64748B]">
                          From: {String(r.sender_name)} • Grievance:{" "}
                          {String(r.related_grievance_id ?? "Unspecified")}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          if (r.related_grievance_id) {
                            setManualGrievanceId(String(r.related_grievance_id));
                          }
                          setReassignReason(`Fulfilling request ${String(r.request_id)}`);
                        }}
                        className="h-7 px-2.5 rounded-lg bg-blue-50 text-[#142B4A] border border-blue-200 font-semibold shrink-0 cursor-pointer"
                      >
                        Load Into Form
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <form onSubmit={handleReassignSubmit} className="lg:col-span-5 bg-white rounded-lg border border-slate-200 p-4 space-y-3 text-xs">
            <div className="font-bold text-sm text-[#142B4A] flex items-center gap-1.5">
              <ArrowRightLeft className="w-4 h-4" />
              Execute Complaint Reassignment
            </div>
            <div>
              <label className="block font-semibold mb-1">
                Grievance ID(s) {selectedCaseIds.length > 0 ? `(${selectedCaseIds.length} checked)` : ""}
              </label>
              <input
                type="text"
                value={manualGrievanceId}
                onChange={(e) => setManualGrievanceId(e.target.value)}
                placeholder="e.g. GRV-00001, GRV-00002"
                className="h-9 w-full rounded-lg border border-slate-200 bg-[#F8FAFC] px-3"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Replacement Officer *</label>
              <select
                value={targetOfficerId || staffOfficers[0]?.user_id || ""}
                onChange={(e) => setTargetOfficerId(e.target.value)}
                className="h-9 w-full rounded-lg border border-slate-200 bg-[#F8FAFC] px-2.5"
              >
                {staffOfficers.map((o) => (
                  <option key={o.user_id} value={o.user_id}>
                    {o.full_name} ({o.role})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Optional Target Department Override</label>
              <select
                value={targetDeptId}
                onChange={(e) => setTargetDeptId(e.target.value)}
                className="h-9 w-full rounded-lg border border-slate-200 bg-[#F8FAFC] px-2.5"
              >
                <option value="">Keep existing department</option>
                {departments.map((d) => (
                  <option key={d.department_id} value={d.department_id}>
                    {d.department_id}: {d.department_name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Reassignment Reason *</label>
              <textarea
                rows={2}
                required
                value={reassignReason}
                onChange={(e) => setReassignReason(e.target.value)}
                placeholder="Document reason for reassignment (recorded in audit log)..."
                className="w-full rounded-lg border border-slate-200 bg-[#F8FAFC] p-2.5"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full h-9 rounded-lg bg-[#142B4A] hover:bg-[#1D3B63] text-white font-semibold disabled:opacity-50 cursor-pointer"
            >
              {busy ? "Reassigning..." : "Confirm Reassignment"}
            </button>
          </form>
        </div>
      )}

      {/* Tab 3: Reassignment History */}
      {tab === "history" && (
        reassignmentHistory.length === 0 ? (
          <EmptyStateCard
            icon={ArrowRightLeft}
            title="No complaint reassignments logged yet"
            description="Every complaint reassignment made via leave approval, officer transfer, or complaint workbench appears in this audit history."
          />
        ) : (
          <div className="bg-white rounded-lg border border-slate-200 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F8FAFC] text-[#64748B] border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">ID</th>
                    <th className="px-4 py-2.5 font-semibold">Grievance</th>
                    <th className="px-4 py-2.5 font-semibold">From</th>
                    <th className="px-4 py-2.5 font-semibold">To</th>
                    <th className="px-4 py-2.5 font-semibold">Reason</th>
                    <th className="px-4 py-2.5 font-semibold">Acted By / Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {reassignmentHistory.map((r) => (
                    <tr key={r.reassignment_id} className="hover:bg-slate-50">
                      <td className="px-4 py-2.5 font-semibold text-[#142B4A] tabular-nums">{r.reassignment_id}</td>
                      <td className="px-4 py-2.5">
                        <button
                          type="button"
                          onClick={() => router.push(`/admin/complaints?grievanceId=${encodeURIComponent(r.grievance_id)}`)}
                          className="font-semibold text-[#2563EB] hover:underline cursor-pointer"
                        >
                          {r.grievance_id}
                        </button>
                      </td>
                      <td className="px-4 py-2.5 text-[#334155]">
                        {r.from_user_name || r.from_user_id || "Unassigned"}{" "}
                        {r.from_department_id ? `(${r.from_department_id})` : ""}
                      </td>
                      <td className="px-4 py-2.5 font-semibold text-[#172033]">
                        {r.to_user_name} {r.to_department_id ? `(${r.to_department_id})` : ""}
                      </td>
                      <td className="px-4 py-2.5 text-[#334155] max-w-xs">{r.reason}</td>
                      <td className="px-4 py-2.5 text-[#64748B] tabular-nums">
                        <div>{r.acted_by_name}</div>
                        <div className="text-[11px]">{new Date(r.created_at).toLocaleString()}</div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      )}
    </div>
  );
}
