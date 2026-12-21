"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  CalendarCheck,
  CalendarPlus,
  CheckCircle2,
  RefreshCw,
  XCircle,
} from "lucide-react";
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

const LEAVE_TYPES = ["Annual", "Casual", "Medical", "Earned", "Emergency"];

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

  const [form, setForm] = useState({
    leaveType: "Annual",
    startDate: "",
    endDate: "",
    reason: "",
  });

  const loadLeaves = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (statusFilter !== "ALL") params.set("status", statusFilter);
      const res = await fetch(`/api/staff/leave?${params.toString()}`);
      const json = await res.json();
      if (res.ok) {
        setSummary(json.summary);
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
          text: `Leave request ${json.leaveId} submitted for Super Admin review.`,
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
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="text-[11px] font-semibold text-[#64748B] uppercase">Leave Balance</div>
          <div className="text-2xl font-bold text-[#142B4A] mt-1">
            {summary.leaveBalance} <span className="text-xs font-medium text-[#64748B]">/ {summary.annualQuota}d</span>
          </div>
          <div className="text-[11px] text-[#64748B] mt-0.5">{summary.approvedDaysUsed} days used this year</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="text-[11px] font-semibold text-[#64748B] uppercase">Pending Requests</div>
          <div className="text-2xl font-bold text-amber-700 mt-1">{summary.pending}</div>
          <div className="text-[11px] text-[#64748B] mt-0.5">Awaiting Admin review</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="text-[11px] font-semibold text-[#64748B] uppercase">Approved Leaves</div>
          <div className="text-2xl font-bold text-emerald-700 mt-1">{summary.approved}</div>
          <div className="text-[11px] text-[#64748B] mt-0.5">Total approved</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="text-[11px] font-semibold text-[#64748B] uppercase">Rejected Leaves</div>
          <div className="text-2xl font-bold text-rose-700 mt-1">{summary.rejected}</div>
          <div className="text-[11px] text-[#64748B] mt-0.5">Declined requests</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4 col-span-2 lg:col-span-1">
          <div className="text-[11px] font-semibold text-[#64748B] uppercase">Upcoming Approved</div>
          <div className="text-2xl font-bold text-[#2563EB] mt-1">{summary.upcomingApprovedCount}</div>
          <div className="text-[11px] text-[#64748B] mt-0.5">Scheduled active/future</div>
        </div>
      </div>

      {msg && (
        <div
          className={`px-4 py-2.5 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
            msg.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : "bg-rose-50 border-rose-200 text-rose-900"
          }`}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          {msg.text}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
        <form
          onSubmit={handleSubmit}
          className="xl:col-span-4 bg-white rounded-xl border border-slate-200 p-4 space-y-3 flex flex-col justify-between"
        >
          <div className="space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <h3 className="text-sm font-bold text-[#142B4A] flex items-center gap-2">
                <CalendarPlus className="w-4 h-4 text-[#2563EB]" />
                Apply for Leave
              </h3>
              <span className="text-[11px] text-[#64748B]">{session.userId}</span>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-[#172B4D]">Leave Type</label>
              <select
                aria-label="Leave Type"
                value={form.leaveType}
                onChange={(e) => setForm({ ...form, leaveType: e.target.value })}
                className="w-full h-9 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs text-[#172B4D]"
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
                <label className="text-xs font-semibold text-[#172B4D]">Start Date</label>
                <input
                  type="date"
                  required
                  value={form.startDate}
                  onChange={(e) => setForm({ ...form, startDate: e.target.value })}
                  className="w-full h-9 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs text-[#172B4D]"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-[#172B4D]">End Date</label>
                <input
                  type="date"
                  required
                  value={form.endDate}
                  onChange={(e) => setForm({ ...form, endDate: e.target.value })}
                  className="w-full h-9 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs text-[#172B4D]"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-[#172B4D]">Reason & Handover Note</label>
              <textarea
                required
                rows={4}
                placeholder="State reason and suggested interim coverage notes..."
                value={form.reason}
                onChange={(e) => setForm({ ...form, reason: e.target.value })}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs text-[#172B4D]"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={busy || readOnly}
            className="w-full h-9 rounded-lg bg-[#142B4A] hover:bg-[#1E3A5F] text-white text-xs font-semibold disabled:opacity-50"
          >
            {busy ? "Submitting..." : "Submit Leave Request"}
          </button>
        </form>

        <div className="xl:col-span-8 bg-white rounded-xl border border-slate-200 overflow-hidden flex flex-col">
          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[#142B4A] flex items-center gap-2">
              <CalendarCheck className="w-4 h-4 text-[#2563EB]" />
              My Leave Requests
            </h3>
            <div className="flex items-center gap-2">
              <select
                aria-label="Filter leave status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-[#172B4D]"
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
                className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-[#142B4A] inline-flex items-center gap-1"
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
              <div className="p-8 text-center text-xs text-[#64748B]">
                No leave requests found in your history.
              </div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F8FAFC] text-[#64748B] border-b border-slate-200">
                  <tr>
                    <th className="px-3 py-2.5 font-semibold">Request ID</th>
                    <th className="px-3 py-2.5 font-semibold">Type</th>
                    <th className="px-3 py-2.5 font-semibold hidden md:table-cell">Applied</th>
                    <th className="px-3 py-2.5 font-semibold">Dates</th>
                    <th className="px-3 py-2.5 font-semibold">Status</th>
                    <th className="px-3 py-2.5 font-semibold">Admin Remarks</th>
                    <th className="px-3 py-2.5 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {leaves.map((l) => (
                    <tr key={l.leave_id} className="hover:bg-slate-50/70 align-top">
                      <td className="px-3 py-2.5 font-mono font-bold text-[#142B4A] whitespace-nowrap">
                        {l.leave_id}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-[#142B4A] font-semibold">
                          {l.leave_type}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-[#64748B] whitespace-nowrap hidden md:table-cell">
                        {new Date(l.created_at).toLocaleDateString()}
                      </td>
                      <td className="px-3 py-2.5 text-[#172B4D] font-medium whitespace-nowrap">
                        <div>{l.start_date}</div>
                        <div className="text-[11px] text-[#64748B]">to {l.end_date}</div>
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
                      <td className="px-3 py-2.5 max-w-[220px] text-[#475569]">
                        <div className="line-clamp-2" title={l.admin_remarks || l.reason}>
                          {l.admin_remarks
                            ? `${l.reviewed_by_name ? `${l.reviewed_by_name}: ` : ""}${l.admin_remarks}`
                            : l.reason}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right whitespace-nowrap">
                        {l.status === "Pending" && !readOnly ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleCancel(l.leave_id)}
                            className="h-7 px-2.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 font-semibold inline-flex items-center gap-1 hover:bg-rose-100"
                          >
                            <XCircle className="w-3 h-3" />
                            Cancel
                          </button>
                        ) : (
                          <span className="text-[11px] text-[#94A3B8]">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
