"use client";

import React, { useCallback, useEffect, useState } from "react";
import { ArrowLeft, ExternalLink, Eye, KeyRound, Lock, Plus, Search, ShieldAlert, UserCheck } from "lucide-react";
import { PriorityBadge, StatusBadge } from "@/components/Badges";
import { AnimatedNumber } from "@/components/core/animated-number";
import type { SupervisedOfficerSummary } from "@/lib/admin-service";

interface SupervisedDetail {
  supervisoryMode: "READ_ONLY";
  officer: SupervisedOfficerSummary;
  cases: Array<{
    grievance_id: string;
    category_id: string;
    subcategory: string;
    department_id: string;
    status: string;
    priority: string;
    sla_risk_level: string;
    locality: string;
    sensitive: boolean;
    identity_hiding: boolean;
    submission_date: string;
  }>;
  recentActivity: Array<{
    event_id: string;
    grievance_id: string;
    action: string;
    explanation: string;
    created_at: string;
  }>;
}

export function OfficerSupervisionPanel({
  onOpenCase,
}: {
  onOpenCase: (grievanceId: string) => void;
}) {
  const [officers, setOfficers] = useState<SupervisedOfficerSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [roleFilter, setRoleFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");

  const [supervised, setSupervised] = useState<SupervisedDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [acctMsg, setAcctMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [newOfficer, setNewOfficer] = useState({
    fullName: "",
    emailDemo: "",
    role: "DEPT_OFFICER" as "DEPT_OFFICER" | "CATEGORY_OFFICER",
    scopeId: "D001",
  });

  const loadOfficers = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set("q", q.trim());
      if (roleFilter !== "ALL") params.set("role", roleFilter);
      if (statusFilter !== "ALL") params.set("status", statusFilter);
      const res = await fetch(`/api/admin/supervision?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setOfficers(data.officers ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [q, roleFilter, statusFilter]);

  useEffect(() => {
    loadOfficers();
  }, [loadOfficers]);

  async function openSupervisoryView(officerId: string) {
    setLoadingDetail(true);
    try {
      const res = await fetch(`/api/admin/supervision?officerId=${encodeURIComponent(officerId)}`);
      if (res.ok) {
        setSupervised(await res.json());
      }
    } finally {
      setLoadingDetail(false);
    }
  }

  async function openActualPortal(officerId: string) {
    setLoadingDetail(true);
    setAcctMsg(null);
    try {
      const res = await fetch("/api/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "START_SUPERVISORY", targetUserId: officerId }),
      });
      if (res.ok) {
        window.location.href = "/staff";
      } else {
        const err = await res.json().catch(() => ({}));
        setAcctMsg({ type: "err", text: err.error || "Unable to open officer portal." });
      }
    } finally {
      setLoadingDetail(false);
    }
  }

  async function handleResetPassword(officerId: string) {
    setAcctMsg(null);
    const res = await fetch("/api/admin/officers/reset-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: officerId }),
    });
    const data = await res.json();
    if (!res.ok) {
      setAcctMsg({ type: "err", text: data.error || "Password reset failed." });
    } else {
      setAcctMsg({
        type: "ok",
        text: `One-time reset code for ${officerId}: ${data.oneTimeResetCode} (expires ${new Date(data.expiresAt).toLocaleTimeString()}). ${data.notice}`,
      });
    }
  }

  async function handleToggleActive(officerId: string, nextActive: boolean) {
    setAcctMsg(null);
    const res = await fetch("/api/admin/officers", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: officerId, isActive: nextActive }),
    });
    if (res.ok) {
      setAcctMsg({ type: "ok", text: `Account ${officerId} ${nextActive ? "activated" : "deactivated"}.` });
      await loadOfficers();
    }
  }

  async function handleCreateOfficer(e: React.FormEvent) {
    e.preventDefault();
    setAcctMsg(null);
    const res = await fetch("/api/admin/officers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fullName: newOfficer.fullName,
        emailDemo: newOfficer.emailDemo,
        role: newOfficer.role,
        departmentIds: newOfficer.role === "DEPT_OFFICER" ? [newOfficer.scopeId] : [],
        categoryIds: newOfficer.role === "CATEGORY_OFFICER" ? [newOfficer.scopeId] : [],
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setAcctMsg({ type: "err", text: data.error || "Failed to create officer." });
    } else {
      setAcctMsg({ type: "ok", text: `Created officer account ${data.userId}.` });
      setShowCreate(false);
      setNewOfficer({ fullName: "", emailDemo: "", role: "DEPT_OFFICER", scopeId: "D001" });
      await loadOfficers();
    }
  }

  async function exitSupervisoryView() {
    if (!supervised) return;
    const targetId = supervised.officer.user_id;
    setSupervised(null);
    await fetch("/api/admin/supervision", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "EXIT_SUPERVISORY_VIEW", officerId: targetId }),
    }).catch(() => undefined);
  }

  if (supervised) {
    const o = supervised.officer;
    return (
      <div className="space-y-4">
        {/* Persistent Supervisory Banner */}
        <div className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-amber-950">
            <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0" />
            <div>
              <strong>Admin Supervisory View (Read-Only · Audited)</strong> — Inspecting{" "}
              <span className="font-semibold">{o.full_name}</span> ({o.user_id}, {o.role}). Passwords are never exposed; all supervisory sessions are logged.
            </div>
          </div>
          <button
            type="button"
            onClick={exitSupervisoryView}
            className="h-8 inline-flex items-center gap-1.5 px-3 rounded-lg bg-white border border-amber-300 text-xs font-semibold text-amber-950 hover:bg-amber-100"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Exit Supervisory View
          </button>
        </div>

        {/* Officer KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-white rounded-lg border border-[#E2E8F0] p-4">
            <div className="text-[11px] font-semibold uppercase text-[#64748B]">Assigned Scope</div>
            <div className="text-2xl font-bold text-[#172033] mt-1 tabular-nums">
              <AnimatedNumber value={o.assignedCount} />
            </div>
            <div className="text-[11px] text-[#64748B] mt-0.5">
              {o.departmentIds.length > 0 ? o.departmentIds.join(", ") : o.categoryIds.join(", ") || "Unassigned"}
            </div>
          </div>
          <div className="bg-white rounded-lg border border-[#E2E8F0] p-4">
            <div className="text-[11px] font-semibold uppercase text-sky-800">Pending</div>
            <div className="text-2xl font-bold text-[#172033] mt-1 tabular-nums">
              <AnimatedNumber value={o.pendingCount} />
            </div>
            <div className="text-[11px] text-[#64748B] mt-0.5">Active workload</div>
          </div>
          <div className="bg-white rounded-lg border border-[#E2E8F0] p-4">
            <div className="text-[11px] font-semibold uppercase text-emerald-800">Resolved</div>
            <div className="text-2xl font-bold text-emerald-900 mt-1 tabular-nums">
              <AnimatedNumber value={o.resolvedCount} />
            </div>
            <div className="text-[11px] text-[#64748B] mt-0.5">Completed in scope</div>
          </div>
          <div className="bg-white rounded-lg border border-[#E2E8F0] p-4">
            <div className="text-[11px] font-semibold uppercase text-rose-800">High SLA Risk</div>
            <div className="text-2xl font-bold text-rose-900 mt-1 tabular-nums">
              <AnimatedNumber value={o.highSlaRiskCount} />
            </div>
            <div className="text-[11px] text-[#64748B] mt-0.5">Open high-risk cases</div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-8 bg-white rounded-lg border border-[#E2E8F0] overflow-hidden">
            <div className="px-4 py-3 bg-[#F8FAFC] border-b border-[#E2E8F0] flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#172033]">
                Officer Scoped Queue ({supervised.cases.length} shown)
              </h3>
              <span className="text-[11px] text-[#64748B]">Sensitive localities masked</span>
            </div>
            <div className="divide-y divide-[#F1F5F9]">
              {supervised.cases.length === 0 ? (
                <div className="p-6 text-center text-xs text-[#64748B]">No cases in this officer&apos;s scope.</div>
              ) : (
                supervised.cases.map((c) => (
                  <div key={c.grievance_id} className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs hover:bg-[#F8FAFC]">
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-1.5 font-semibold text-[#142B4A]">
                        <span>{c.grievance_id}</span>
                        {(c.sensitive || c.identity_hiding) && <Lock className="w-3 h-3 text-rose-700" />}
                        <span className="text-[#64748B] font-normal">• {c.department_id} • {c.submission_date}</span>
                      </div>
                      <div className="text-[#172033] font-medium truncate">{c.subcategory}</div>
                      <div className="text-[11px] text-[#64748B]">{c.locality}</div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <PriorityBadge priority={c.priority} />
                      <StatusBadge status={c.status} />
                      <button
                        type="button"
                        onClick={() => onOpenCase(c.grievance_id)}
                        className="h-7 px-2.5 rounded-lg bg-[#F1F5F9] text-[#142B4A] font-semibold hover:bg-[#E2E8F0]"
                      >
                        Inspect
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="lg:col-span-4 bg-white rounded-lg border border-[#E2E8F0] overflow-hidden">
            <div className="px-4 py-3 bg-[#F8FAFC] border-b border-[#E2E8F0]">
              <h3 className="text-sm font-semibold text-[#172033]">Recent Officer Activity</h3>
            </div>
            <div className="divide-y divide-[#F1F5F9] text-xs">
              {supervised.recentActivity.length === 0 ? (
                <div className="p-5 text-center text-[#64748B]">No recorded actions by this officer yet.</div>
              ) : (
                supervised.recentActivity.map((ev) => (
                  <div key={ev.event_id} className="px-4 py-3 space-y-0.5">
                    <div className="font-semibold text-[#142B4A]">
                      {ev.grievance_id} • {ev.action}
                    </div>
                    <div className="text-[#334155] line-clamp-2">{ev.explanation}</div>
                    <div className="text-[11px] text-[#64748B]">{new Date(ev.created_at).toLocaleString()}</div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-lg border border-[#E2E8F0] p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative flex items-center w-full sm:w-auto sm:min-w-[220px] sm:flex-1 sm:max-w-sm">
            <Search className="w-4 h-4 text-[#64748B] absolute left-3 pointer-events-none" />
            <input
              type="text"
              aria-label="Search officers"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search name, ID, dept, category..."
              className="h-9 w-full pl-9 pr-3 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] text-[13px]"
            />
          </div>
          <select
            aria-label="Filter by officer role"
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="h-9 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 text-[13px]"
          >
            <option value="ALL">All Officer Roles</option>
            <option value="DEPT_OFFICER">Department Officers</option>
            <option value="CATEGORY_OFFICER">Category Grievance Officers</option>
          </select>
          <select
            aria-label="Filter by account status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-9 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 text-[13px]"
          >
            <option value="ALL">All Statuses</option>
            <option value="ACTIVE">Active Only</option>
            <option value="INACTIVE">Legacy / Inactive</option>
          </select>
        </div>
        <div className="flex items-center gap-2.5">
          <span className="text-xs text-[#64748B]">
            {loading ? "Loading..." : `${officers.length} officers`}
          </span>
          <button
            type="button"
            onClick={() => setShowCreate((v) => !v)}
            className="h-9 inline-flex items-center gap-1.5 px-3 rounded-md bg-[#142B4A] text-white text-xs font-semibold hover:bg-[#1D3B63]"
          >
            <Plus className="w-3.5 h-3.5" />
            New Officer
          </button>
        </div>
      </div>

      {acctMsg && (
        <div
          className={`px-4 py-2.5 rounded-lg border text-xs font-semibold ${
            acctMsg.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : "bg-rose-50 border-rose-200 text-rose-900"
          }`}
        >
          {acctMsg.text}
        </div>
      )}

      {showCreate && (
        <form onSubmit={handleCreateOfficer} className="bg-white rounded-lg border border-[#E2E8F0] p-4 space-y-3 text-xs">
          <div className="font-semibold text-sm text-[#172033]">Create Officer Account (Demo)</div>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
            <input
              type="text"
              required
              placeholder="Full name"
              value={newOfficer.fullName}
              onChange={(e) => setNewOfficer({ ...newOfficer, fullName: e.target.value })}
              className="h-9 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-3"
            />
            <input
              type="email"
              required
              placeholder="demo-officer@samadhansetu.demo"
              value={newOfficer.emailDemo}
              onChange={(e) => setNewOfficer({ ...newOfficer, emailDemo: e.target.value })}
              className="h-9 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-3"
            />
            <select
              aria-label="New officer role"
              value={newOfficer.role}
              onChange={(e) =>
                setNewOfficer({
                  ...newOfficer,
                  role: e.target.value as "DEPT_OFFICER" | "CATEGORY_OFFICER",
                  scopeId: e.target.value === "DEPT_OFFICER" ? "D001" : "C001",
                })
              }
              className="h-9 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-2.5"
            >
              <option value="DEPT_OFFICER">Department Officer</option>
              <option value="CATEGORY_OFFICER">Category Grievance Officer</option>
            </select>
            <input
              type="text"
              required
              placeholder={newOfficer.role === "DEPT_OFFICER" ? "Dept ID (e.g. D001)" : "Cat ID (e.g. C001)"}
              value={newOfficer.scopeId}
              onChange={(e) => setNewOfficer({ ...newOfficer, scopeId: e.target.value })}
              className="h-9 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-3"
            />
          </div>
          <div className="flex gap-2">
            <button type="submit" className="h-8 px-3.5 rounded-lg bg-[#142B4A] text-white font-semibold">
              Create Account
            </button>
            <button type="button" onClick={() => setShowCreate(false)} className="h-8 px-3 rounded-lg border border-[#E2E8F0]">
              Cancel
            </button>
          </div>
        </form>
      )}

      <div className="bg-white rounded-lg border border-[#E2E8F0] overflow-hidden">
        <div className="px-4 py-3 bg-[#F8FAFC] border-b border-[#E2E8F0] flex items-center justify-between">
          <span className="text-sm font-semibold text-[#172033] flex items-center gap-2">
            <UserCheck className="w-4 h-4 text-[#142B4A]" />
            Officer Supervision &amp; Workload Distribution
          </span>
          <span className="text-[11px] text-[#64748B]">Read-only inspection · Audited</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F8FAFC]/60 text-[#64748B] border-b border-[#E2E8F0]">
              <tr>
                <th className="px-4 py-2.5 font-semibold">Officer</th>
                <th className="px-4 py-2.5 font-semibold">Role &amp; Scope</th>
                <th className="px-4 py-2.5 font-semibold text-right">Assigned</th>
                <th className="px-4 py-2.5 font-semibold text-right">Pending</th>
                <th className="px-4 py-2.5 font-semibold text-right">Resolved</th>
                <th className="px-4 py-2.5 font-semibold text-right">High SLA</th>
                <th className="px-4 py-2.5 font-semibold text-right">Supervision</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9]">
              {officers.map((o) => (
                <tr key={o.user_id} className="hover:bg-[#F8FAFC]">
                  <td className="px-4 py-3">
                    <div className="font-semibold text-[#172033]">{o.full_name}</div>
                    <div className="text-[11px] text-[#64748B]">
                      {o.user_id} • {o.is_active ? "Active" : "Legacy / Inactive"}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-medium text-[#142B4A]">{o.role}</div>
                    <div className="text-[11px] text-[#64748B] max-w-xs truncate">
                      {o.departmentIds.length > 0
                        ? `Depts: ${o.departmentIds.join(", ")}`
                        : o.categoryIds.length > 0
                          ? `Cats: ${o.categoryIds.join(", ")}`
                          : "No assignment"}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right font-semibold tabular-nums">{o.assignedCount}</td>
                  <td className="px-4 py-3 text-right font-semibold text-amber-900 tabular-nums">{o.pendingCount}</td>
                  <td className="px-4 py-3 text-right font-semibold text-emerald-800 tabular-nums">{o.resolvedCount}</td>
                  <td className="px-4 py-3 text-right font-semibold text-rose-800 tabular-nums">{o.highSlaRiskCount}</td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                      <button
                        type="button"
                        disabled={loadingDetail || !o.is_active}
                        onClick={() => openActualPortal(o.user_id)}
                        className="h-8 inline-flex items-center gap-1 px-2.5 rounded-lg bg-[#142B4A] hover:bg-[#1D3B63] text-white font-semibold disabled:opacity-40"
                        title="Open actual officer portal in Read-Only Admin Supervisory Mode"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        Open Portal
                      </button>
                      <button
                        type="button"
                        disabled={loadingDetail}
                        onClick={() => openSupervisoryView(o.user_id)}
                        className="h-8 inline-flex items-center gap-1 px-2.5 rounded-lg bg-[#F1F5F9] hover:bg-[#E2E8F0] text-[#142B4A] border border-[#E2E8F0] font-semibold"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Summary
                      </button>
                      <button
                        type="button"
                        onClick={() => handleResetPassword(o.user_id)}
                        className="h-8 inline-flex items-center gap-1 px-2.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 font-semibold"
                        title="Issue one-time password reset token"
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                        Reset
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleActive(o.user_id, !o.is_active)}
                        className="h-8 px-2.5 rounded-lg bg-white hover:bg-[#F8FAFC] text-[#64748B] border border-[#E2E8F0] font-semibold"
                      >
                        {o.is_active ? "Deactivate" : "Activate"}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {officers.length === 0 && !loading && (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-[#64748B]">
                    No officers match the selected filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

