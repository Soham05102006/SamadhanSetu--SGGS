"use client";

import React, { useCallback, useEffect, useState } from "react";
import { ArrowLeft, Eye, Lock, Search, ShieldAlert, UserCheck } from "lucide-react";
import { PriorityBadge, StatusBadge } from "@/components/Badges";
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
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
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
          <div className="bg-white rounded-xl border border-[#cde4d8] p-4">
            <div className="text-[11px] font-semibold uppercase text-[#527061]">Assigned Scope</div>
            <div className="text-2xl font-bold text-[#102a1e] mt-1 tabular-nums">{o.assignedCount}</div>
            <div className="text-[11px] text-[#527061] mt-0.5">
              {o.departmentIds.length > 0 ? o.departmentIds.join(", ") : o.categoryIds.join(", ") || "Unassigned"}
            </div>
          </div>
          <div className="bg-white rounded-xl border border-[#cde4d8] p-4">
            <div className="text-[11px] font-semibold uppercase text-sky-800">Pending</div>
            <div className="text-2xl font-bold text-[#102a1e] mt-1 tabular-nums">{o.pendingCount}</div>
            <div className="text-[11px] text-[#527061] mt-0.5">Active workload</div>
          </div>
          <div className="bg-white rounded-xl border border-[#cde4d8] p-4">
            <div className="text-[11px] font-semibold uppercase text-emerald-800">Resolved</div>
            <div className="text-2xl font-bold text-emerald-900 mt-1 tabular-nums">{o.resolvedCount}</div>
            <div className="text-[11px] text-[#527061] mt-0.5">Completed in scope</div>
          </div>
          <div className="bg-white rounded-xl border border-[#cde4d8] p-4">
            <div className="text-[11px] font-semibold uppercase text-rose-800">High SLA Risk</div>
            <div className="text-2xl font-bold text-rose-900 mt-1 tabular-nums">{o.highSlaRiskCount}</div>
            <div className="text-[11px] text-[#527061] mt-0.5">Open high-risk cases</div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-8 bg-white rounded-xl border border-[#cde4d8] overflow-hidden">
            <div className="px-4 py-3 bg-[#f4f9f6] border-b border-[#cde4d8] flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#102a1e]">
                Officer Scoped Queue ({supervised.cases.length} shown)
              </h3>
              <span className="text-[11px] text-[#527061]">Sensitive localities masked</span>
            </div>
            <div className="divide-y divide-[#e8f5ee]">
              {supervised.cases.length === 0 ? (
                <div className="p-6 text-center text-xs text-[#527061]">No cases in this officer&apos;s scope.</div>
              ) : (
                supervised.cases.map((c) => (
                  <div key={c.grievance_id} className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs hover:bg-[#f4f9f6]">
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-1.5 font-semibold text-[#143d2b]">
                        <span>{c.grievance_id}</span>
                        {(c.sensitive || c.identity_hiding) && <Lock className="w-3 h-3 text-rose-700" />}
                        <span className="text-[#527061] font-normal">• {c.department_id} • {c.submission_date}</span>
                      </div>
                      <div className="text-[#102a1e] font-medium truncate">{c.subcategory}</div>
                      <div className="text-[11px] text-[#527061]">{c.locality}</div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <PriorityBadge priority={c.priority} />
                      <StatusBadge status={c.status} />
                      <button
                        type="button"
                        onClick={() => onOpenCase(c.grievance_id)}
                        className="h-7 px-2.5 rounded-lg bg-[#e8f5ee] text-[#143d2b] font-semibold hover:bg-[#cde4d8]"
                      >
                        Inspect
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="lg:col-span-4 bg-white rounded-xl border border-[#cde4d8] overflow-hidden">
            <div className="px-4 py-3 bg-[#f4f9f6] border-b border-[#cde4d8]">
              <h3 className="text-sm font-semibold text-[#102a1e]">Recent Officer Activity</h3>
            </div>
            <div className="divide-y divide-[#e8f5ee] text-xs">
              {supervised.recentActivity.length === 0 ? (
                <div className="p-5 text-center text-[#527061]">No recorded actions by this officer yet.</div>
              ) : (
                supervised.recentActivity.map((ev) => (
                  <div key={ev.event_id} className="px-4 py-3 space-y-0.5">
                    <div className="font-semibold text-[#143d2b]">
                      {ev.grievance_id} • {ev.action}
                    </div>
                    <div className="text-[#2f4f3f] line-clamp-2">{ev.explanation}</div>
                    <div className="text-[11px] text-[#527061]">{new Date(ev.created_at).toLocaleString()}</div>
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
      <div className="bg-white rounded-xl border border-[#cde4d8] p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative flex items-center min-w-[220px] flex-1 max-w-sm">
            <Search className="w-4 h-4 text-[#527061] absolute left-3 pointer-events-none" />
            <input
              type="text"
              aria-label="Search officers"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search name, ID, dept, category..."
              className="h-9 w-full pl-9 pr-3 rounded-[10px] border border-[#cde4d8] bg-[#f4f9f6] text-[13px]"
            />
          </div>
          <select
            aria-label="Filter by officer role"
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="h-9 rounded-[10px] border border-[#cde4d8] bg-[#f4f9f6] px-2.5 text-[13px]"
          >
            <option value="ALL">All Officer Roles</option>
            <option value="DEPT_OFFICER">Department Officers</option>
            <option value="CATEGORY_OFFICER">Category Grievance Officers</option>
          </select>
          <select
            aria-label="Filter by account status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-9 rounded-[10px] border border-[#cde4d8] bg-[#f4f9f6] px-2.5 text-[13px]"
          >
            <option value="ALL">All Statuses</option>
            <option value="ACTIVE">Active Only</option>
            <option value="INACTIVE">Legacy / Inactive</option>
          </select>
        </div>
        <div className="text-xs text-[#527061]">
          {loading ? "Loading..." : `${officers.length} officers`}
        </div>
      </div>

      <div className="bg-white rounded-xl border border-[#cde4d8] overflow-hidden">
        <div className="px-4 py-3 bg-[#f4f9f6] border-b border-[#cde4d8] flex items-center justify-between">
          <span className="text-sm font-semibold text-[#102a1e] flex items-center gap-2">
            <UserCheck className="w-4 h-4 text-[#143d2b]" />
            Officer Supervision &amp; Workload Distribution
          </span>
          <span className="text-[11px] text-[#527061]">Read-only inspection · Audited</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#f4f9f6]/60 text-[#527061] border-b border-[#cde4d8]">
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
            <tbody className="divide-y divide-[#e8f5ee]">
              {officers.map((o) => (
                <tr key={o.user_id} className="hover:bg-[#f4f9f6]">
                  <td className="px-4 py-3">
                    <div className="font-semibold text-[#102a1e]">{o.full_name}</div>
                    <div className="text-[11px] text-[#527061]">
                      {o.user_id} • {o.is_active ? "Active" : "Legacy / Inactive"}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-medium text-[#143d2b]">{o.role}</div>
                    <div className="text-[11px] text-[#527061] max-w-xs truncate">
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
                    <button
                      type="button"
                      disabled={loadingDetail}
                      onClick={() => openSupervisoryView(o.user_id)}
                      className="h-8 inline-flex items-center gap-1.5 px-3 rounded-lg bg-[#e8f5ee] hover:bg-[#cde4d8] text-[#143d2b] border border-[#cde4d8] font-semibold"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      View Officer Dashboard
                    </button>
                  </td>
                </tr>
              ))}
              {officers.length === 0 && !loading && (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-[#527061]">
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

