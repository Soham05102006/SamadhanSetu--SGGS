"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  CalendarCheck,
  CalendarPlus,
  CheckCircle2,
  Clock,
  Eye,
  RefreshCw,
  X,
  XCircle,
} from "lucide-react";
import { guardFormKeyDown } from "@/lib/keyboard";
import type { SessionContext } from "@/lib/types";

interface LeaveRecord {
  leave_id: string;
  officer_user_id: string;
  officer_name: string;
  officer_role: string;
  leave_type: string;
  start_date: string;
  end_date: string;
  reason: string;
  status: string;
  replacement_user_id: string | null;
  replacement_name: string | null;
  admin_remarks: string | null;
  reviewed_by_name: string | null;
  reviewed_at: string | null;
  created_at: string;
}

interface LeaveSummary {
  total: number;
  pending: number;
  approved: number;
  rejected: number;
  annualQuota: number;
  approvedDaysUsed: number;
  leaveBalance: number;
  upcomingApprovedCount: number;
}

const LEAVE_TYPES = ["Annual", "Casual", "Medical", "Earned", "Emergency", "Maternity Leave"];

function computeDurationDays(startDate: string, endDate: string): number | null {
  if (!startDate || !endDate) return null;
  const start = new Date(`${startDate}T00:00:00Z`).getTime();
  const end = new Date(`${endDate}T00:00:00Z`).getTime();
  if (Number.isNaN(start) || Number.isNaN(end)) return null;
  return Math.floor((end - start) / 86400000) + 1;
}

export function StaffLeavePanel({ session }: { session: SessionContext }) {
  const [summary, setSummary] = useState<LeaveSummary>({
    total: 0,
    pending: 0,
    approved: 0,
    rejected: 0,
    annualQuota: 24,
    approvedDaysUsed: 0,
    leaveBalance: 24,
    upcomingApprovedCount: 0,
  });
  const [leaves, setLeaves] = useState<LeaveRecord[]>([]);
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [selectedLeave, setSelectedLeave] = useState<LeaveRecord | null>(null);

  const [form, setForm] = useState({
    leaveType: "Annual",
    startDate: "",
    endDate: "",
    reason: "",
  });

  const durationDays = useMemo(
    () => computeDurationDays(form.startDate, form.endDate),
    [form.startDate, form.endDate]
  );
  const invalidDateRange = durationDays !== null && durationDays < 1;

  const loadLeaves = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (statusFilter !== "ALL") params.set("status", statusFilter);
      const res = await fetch(`/api/staff/leave?${params.toString()}`, { cache: "no-store" });
      const json = await res.json();
      if (res.ok) {
        if (json.summary) setSummary(json.summary);
        setLeaves(json.leaveRequests ?? []);
      } else {
        setMsg({ type: "err", text: json.error || "Failed to load leave records." });
      }
    } catch {
      setMsg({ type: "err", text: "Network error loading leave records." });
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    void loadLeaves();
  }, [loadLeaves]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (invalidDateRange) {
      setMsg({ type: "err", text: "End date cannot be before start date." });
      return;
    }
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/staff/leave", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const json = await res.json();
      if (!res.ok) {
        setMsg({ type: "err", text: json.error || "Failed to submit leave request." });
      } else {
        setMsg({
          type: "ok",
          text: `Leave request ${json.leaveId} submitted for review.`,
        });
        setForm({ leaveType: "Annual", startDate: "", endDate: "", reason: "" });
        await loadLeaves();
      }
    } catch {
      setMsg({ type: "err", text: "Network error submitting leave request." });
    } finally {
      setBusy(false);
    }
  }

  async function handleCancel(leaveId: string) {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/staff/leave", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ leaveId, action: "CANCEL" }),
      });
      const json = await res.json();
      if (!res.ok) {
        setMsg({ type: "err", text: json.error || "Failed to cancel leave request." });
      } else {
        setMsg({ type: "ok", text: `Pending leave request ${leaveId} cancelled.` });
        await loadLeaves();
      }
    } catch {
      setMsg({ type: "err", text: "Network error cancelling leave request." });
    } finally {
      setBusy(false);
    }
  }

  const readOnly = Boolean(session.isSupervisory && session.readOnly);

  return (
    <div className="space-y-4">
      {/* 5 Summary KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
          <div className="text-[11px] font-semibold text-[#64748B] dark:text-slate-400 uppercase">
            Leave Balance
          </div>
          <div className="text-2xl font-bold text-[#142B4A] dark:text-white mt-1 tabular-nums">
            {summary.leaveBalance}{" "}
            <span className="text-xs font-medium text-[#64748B] dark:text-slate-400">
              / {summary.annualQuota}d
            </span>
          </div>
          <div className="text-[11px] text-[#64748B] dark:text-slate-400 mt-0.5">
            {summary.approvedDaysUsed} days used this year
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
          <div className="text-[11px] font-semibold text-[#64748B] dark:text-slate-400 uppercase">
            Pending Requests
          </div>
          <div className="text-2xl font-bold text-amber-700 dark:text-amber-400 mt-1 tabular-nums">
            {summary.pending}
          </div>
          <div className="text-[11px] text-[#64748B] dark:text-slate-400 mt-0.5">
            Awaiting review
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
          <div className="text-[11px] font-semibold text-[#64748B] dark:text-slate-400 uppercase">
            Approved Leaves
          </div>
          <div className="text-2xl font-bold text-emerald-700 dark:text-emerald-400 mt-1 tabular-nums">
            {summary.approved}
          </div>
          <div className="text-[11px] text-[#64748B] dark:text-slate-400 mt-0.5">
            Total approved
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
          <div className="text-[11px] font-semibold text-[#64748B] dark:text-slate-400 uppercase">
            Rejected Leaves
          </div>
          <div className="text-2xl font-bold text-rose-700 dark:text-rose-400 mt-1 tabular-nums">
            {summary.rejected}
          </div>
          <div className="text-[11px] text-[#64748B] dark:text-slate-400 mt-0.5">
            Declined requests
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 col-span-2 lg:col-span-1">
          <div className="text-[11px] font-semibold text-[#64748B] dark:text-slate-400 uppercase">
            Upcoming Approved
          </div>
          <div className="text-2xl font-bold text-[#2563EB] dark:text-sky-400 mt-1 tabular-nums">
            {summary.upcomingApprovedCount}
          </div>
          <div className="text-[11px] text-[#64748B] dark:text-slate-400 mt-0.5">
            Scheduled active/future
          </div>
        </div>
      </div>

      {msg && (
        <div
          role="alert"
          className={`px-4 py-2.5 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
            msg.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : "bg-rose-50 border-rose-200 text-rose-900"
          }`}
        >
          {msg.type === "ok" ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          {msg.text}
        </div>
      )}

      {/* Equal-Height 12-Col Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
        <form
          onSubmit={handleSubmit}
          onKeyDown={(e) => guardFormKeyDown(e, busy)}
          className="xl:col-span-4 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3 flex flex-col justify-between"
        >
          <div className="space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2.5">
              <h3 className="text-sm font-bold text-[#142B4A] dark:text-white flex items-center gap-2">
                <CalendarPlus className="w-4 h-4 text-[#2563EB]" />
                Apply for Leave
              </h3>
              <span className="text-[11px] text-[#64748B] dark:text-slate-400">
                {session.userId}
              </span>
            </div>

            <div className="space-y-1">
              <label htmlFor="leave-type-select" className="text-xs font-semibold text-[#172B4D] dark:text-slate-200">
                Leave Type
              </label>
              <select
                id="leave-type-select"
                aria-label="Leave Type"
                value={form.leaveType}
                onChange={(e) => setForm({ ...form, leaveType: e.target.value })}
                className="w-full h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-xs text-[#172B4D] dark:text-slate-100"
              >
                {LEAVE_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t} Leave
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label htmlFor="leave-start-date" className="text-xs font-semibold text-[#172B4D] dark:text-slate-200">
                  Start Date
                </label>
                <input
                  id="leave-start-date"
                  type="date"
                  required
                  value={form.startDate}
                  onChange={(e) => setForm({ ...form, startDate: e.target.value })}
                  className="w-full h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 text-xs text-[#172B4D] dark:text-slate-100"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="leave-end-date" className="text-xs font-semibold text-[#172B4D] dark:text-slate-200">
                  End Date
                </label>
                <input
                  id="leave-end-date"
                  type="date"
                  required
                  value={form.endDate}
                  onChange={(e) => setForm({ ...form, endDate: e.target.value })}
                  className="w-full h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 text-xs text-[#172B4D] dark:text-slate-100"
                />
              </div>
            </div>

            {durationDays !== null && (
              <div
                className={`rounded-lg px-3 py-2 text-xs font-semibold flex items-center gap-2 border ${
                  invalidDateRange
                    ? "bg-rose-50 border-rose-200 text-rose-800"
                    : "bg-sky-50 border-sky-200 text-sky-900"
                }`}
              >
                <Clock className="w-3.5 h-3.5 shrink-0" />
                {invalidDateRange
                  ? "End date cannot be before start date."
                  : `Total Leave Duration: ${durationDays} day${durationDays === 1 ? "" : "s"}`}
              </div>
            )}

            <div className="space-y-1">
              <label htmlFor="leave-reason-input" className="text-xs font-semibold text-[#172B4D] dark:text-slate-200">
                Reason &amp; Handover Note
              </label>
              <textarea
                id="leave-reason-input"
                required
                rows={4}
                placeholder="State reason and suggested interim coverage notes..."
                value={form.reason}
                onChange={(e) => setForm({ ...form, reason: e.target.value })}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-2.5 text-xs text-[#172B4D] dark:text-slate-100"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={busy || readOnly || invalidDateRange}
            className="w-full h-9 rounded-lg bg-[#142B4A] hover:bg-[#1E3A5F] text-white text-xs font-semibold disabled:opacity-50 transition-colors cursor-pointer"
          >
            {busy ? "Submitting..." : "Submit Leave Request"}
          </button>
        </form>

        <div className="xl:col-span-8 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col">
          <div className="px-4 py-3 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[#142B4A] dark:text-white flex items-center gap-2">
              <CalendarCheck className="w-4 h-4 text-[#2563EB]" />
              My Leave Requests
            </h3>
            <div className="flex items-center gap-2">
              <select
                aria-label="Filter leave status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 text-xs text-[#172B4D] dark:text-slate-100"
              >
                <option value="ALL">All Statuses</option>
                <option value="Pending">Pending</option>
                <option value="Approved">Approved</option>
                <option value="Rejected">Rejected</option>
                <option value="Cancelled">Cancelled</option>
              </select>
              <button
                type="button"
                onClick={() => void loadLeaves()}
                className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-[#142B4A] dark:text-slate-100 inline-flex items-center gap-1"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
                Refresh
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-x-auto">
            {loading ? (
              <div className="p-8 text-center text-xs text-[#64748B]">Loading your leave requests...</div>
            ) : leaves.length === 0 ? (
              <div className="p-10 text-center flex flex-col items-center justify-center space-y-2">
                <div className="w-10 h-10 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-[#142B4A] dark:text-slate-300">
                  <CalendarCheck className="w-5 h-5" />
                </div>
                <p className="text-sm font-bold text-[#142B4A] dark:text-white">
                  No leave requests yet
                </p>
                <p className="text-xs text-[#64748B] dark:text-slate-400 max-w-xs">
                  Your submitted leave requests and their approval status will appear here.
                </p>
              </div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F8FAFC] dark:bg-slate-800/40 text-[#64748B] dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="px-3 py-2.5 font-semibold">Request ID</th>
                    <th className="px-3 py-2.5 font-semibold">Type</th>
                    <th className="px-3 py-2.5 font-semibold hidden md:table-cell">Applied</th>
                    <th className="px-3 py-2.5 font-semibold">Dates &amp; Days</th>
                    <th className="px-3 py-2.5 font-semibold">Status</th>
                    <th className="px-3 py-2.5 font-semibold">Remarks</th>
                    <th className="px-3 py-2.5 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {leaves.map((l) => {
                    const days = computeDurationDays(l.start_date, l.end_date);
                    return (
                      <tr key={l.leave_id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 align-top">
                        <td className="px-3 py-2.5 font-mono font-bold text-[#142B4A] dark:text-slate-100 whitespace-nowrap">
                          {l.leave_id}
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[#142B4A] dark:text-slate-200 font-semibold">
                            {l.leave_type}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-[#64748B] dark:text-slate-400 whitespace-nowrap hidden md:table-cell">
                          {new Date(l.created_at).toLocaleDateString()}
                        </td>
                        <td className="px-3 py-2.5 text-[#172B4D] dark:text-slate-200 font-medium whitespace-nowrap">
                          <div>{l.start_date}</div>
                          <div className="text-[11px] text-[#64748B] dark:text-slate-400">
                            to {l.end_date} {days ? `(${days}d)` : ""}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          <span
                            className={`px-2 py-0.5 rounded font-semibold ${
                              l.status === "Approved"
                                ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                                : l.status === "Rejected"
                                  ? "bg-rose-50 text-rose-800 border border-rose-200"
                                  : l.status === "Cancelled"
                                    ? "bg-slate-100 text-slate-600 border border-slate-200"
                                    : "bg-amber-50 text-amber-800 border border-amber-200"
                            }`}
                          >
                            {l.status}
                          </span>
                          {l.replacement_name && (
                            <div className="text-[10px] text-blue-700 mt-1">
                              Interim: {l.replacement_name}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2.5 max-w-[200px] text-[#475569] dark:text-slate-300">
                          <div className="line-clamp-2" title={l.admin_remarks || l.reason}>
                            {l.admin_remarks
                              ? `${l.reviewed_by_name ? `${l.reviewed_by_name}: ` : ""}${l.admin_remarks}`
                              : l.reason}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-right whitespace-nowrap space-x-1.5">
                          <button
                            type="button"
                            onClick={() => setSelectedLeave(l)}
                            className="h-7 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[#142B4A] dark:text-slate-200 font-semibold inline-flex items-center gap-1 hover:bg-slate-50"
                          >
                            <Eye className="w-3 h-3" />
                            View
                          </button>
                          {l.status === "Pending" && !readOnly && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleCancel(l.leave_id)}
                              className="h-7 px-2 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 font-semibold inline-flex items-center gap-1 hover:bg-rose-100"
                            >
                              <XCircle className="w-3 h-3" />
                              Cancel
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>

      {/* Request Details Modal */}
      {selectedLeave && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Leave Request Details"
          onClick={() => setSelectedLeave(null)}
        >
          <div
            className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl p-5 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2.5">
              <div>
                <p className="text-xs font-mono font-bold text-[#C24A18]">{selectedLeave.leave_id}</p>
                <h4 className="text-sm font-bold text-[#142B4A] dark:text-white">
                  {selectedLeave.leave_type} Leave Request
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setSelectedLeave(null)}
                className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-lg bg-slate-50 dark:bg-slate-800 p-2.5">
                <p className="text-[11px] text-[#64748B]">Start Date</p>
                <p className="font-semibold">{selectedLeave.start_date}</p>
              </div>
              <div className="rounded-lg bg-slate-50 dark:bg-slate-800 p-2.5">
                <p className="text-[11px] text-[#64748B]">End Date</p>
                <p className="font-semibold">{selectedLeave.end_date}</p>
              </div>
            </div>
            <div className="text-xs space-y-1">
              <p className="font-semibold text-[#64748B]">Reason &amp; Handover Note</p>
              <p className="text-[#0F172A] dark:text-slate-200 bg-slate-50 dark:bg-slate-800 rounded-lg p-2.5">
                {selectedLeave.reason}
              </p>
            </div>
            {selectedLeave.admin_remarks && (
              <div className="text-xs space-y-1">
                <p className="font-semibold text-[#64748B]">
                  Reviewer Remarks {selectedLeave.reviewed_by_name ? `(${selectedLeave.reviewed_by_name})` : ""}
                </p>
                <p className="text-indigo-900 bg-indigo-50 border border-indigo-200 rounded-lg p-2.5">
                  {selectedLeave.admin_remarks}
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
