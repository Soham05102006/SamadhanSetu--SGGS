"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Building2,
  CheckCircle2,
  ExternalLink,
  Eye,
  KeyRound,
  Lock,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  UserCheck,
  X,
} from "lucide-react";
import { PriorityBadge, StatusBadge } from "@/components/Badges";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { useAdminContext } from "@/components/admin/AdminContext";
import { EmptyStateCard } from "@/components/ui/DesignSystem";
import type { SupervisedOfficerSummary } from "@/lib/admin-service";
import type { OfficerPermissions } from "@/lib/types";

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

const DEFAULT_PERMS: OfficerPermissions = {
  can_resolve_routine: true,
  can_create_work_order: true,
  can_quarantine_spam: true,
  can_request_info: true,
  can_escalate: true,
  can_reassign_team: true,
};

const PERMISSION_LABELS: Array<{ key: keyof OfficerPermissions; label: string; hint: string }> = [
  { key: "can_resolve_routine", label: "Resolve Routine Cases", hint: "Resolve eligible non-sensitive complaints" },
  { key: "can_create_work_order", label: "Create Work Orders", hint: "Issue department work orders" },
  { key: "can_quarantine_spam", label: "Quarantine Suspected Spam", hint: "Hold spam for review (never auto-delete)" },
  { key: "can_request_info", label: "Request Citizen Info", hint: "Send clarification prompts to citizens" },
  { key: "can_escalate", label: "Escalate Cases", hint: "Escalate to Category Grievance Officer" },
  { key: "can_reassign_team", label: "Assign / Reassign Team", hint: "Assign internal field inspection teams" },
];

export function OfficersManagementPanel({
  officerType,
}: {
  officerType: "CATEGORY_OFFICER" | "DEPT_OFFICER";
}) {
  const router = useRouter();
  const { departments, categories, talukas, refreshMeta, showToast } = useAdminContext();
  const isCategoryOfficer = officerType === "CATEGORY_OFFICER";

  const [officers, setOfficers] = useState<SupervisedOfficerSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [deptFilter, setDeptFilter] = useState("ALL");
  const [regionFilter, setRegionFilter] = useState("ALL");
  const [groupByDept, setGroupByDept] = useState(!isCategoryOfficer);

  // Create form
  const [showCreate, setShowCreate] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newForm, setNewForm] = useState({
    fullName: "",
    emailDemo: "",
    designation: isCategoryOfficer ? "Category Grievance Officer" : "Department Officer",
    assignedRegion: "All Talukas",
    departmentIds: isCategoryOfficer ? ([] as string[]) : ["D001"],
    categoryIds: isCategoryOfficer ? ["C001"] : ([] as string[]),
  });

  // Edit officer & permissions modal
  const [editing, setEditing] = useState<SupervisedOfficerSummary | null>(null);
  const [editForm, setEditForm] = useState<{
    fullName: string;
    emailDemo: string;
    designation: string;
    assignedRegion: string;
    departmentIds: string[];
    categoryIds: string[];
    permissions: OfficerPermissions;
  } | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  // Assigned complaints inspection
  const [inspected, setInspected] = useState<SupervisedDetail | null>(null);
  const [loadingInspect, setLoadingInspect] = useState(false);

  // Deactivate confirm
  const [toggleTarget, setToggleTarget] = useState<SupervisedOfficerSummary | null>(null);

  const loadOfficers = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ role: officerType });
      if (q.trim()) params.set("q", q.trim());
      if (statusFilter !== "ALL") params.set("status", statusFilter);
      if (deptFilter !== "ALL") params.set("departmentId", deptFilter);
      if (regionFilter !== "ALL") params.set("region", regionFilter);

      const res = await fetch(`/api/admin/officers?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setOfficers(data.officers ?? []);
      } else {
        const err = await res.json().catch(() => ({}));
        showToast("err", err.error ?? "Failed to load officers.");
      }
    } finally {
      setLoading(false);
    }
  }, [officerType, q, statusFilter, deptFilter, regionFilter, showToast]);

  useEffect(() => {
    loadOfficers();
  }, [loadOfficers]);

  function openEditModal(o: SupervisedOfficerSummary) {
    setEditing(o);
    setEditForm({
      fullName: o.full_name,
      emailDemo: o.email_demo,
      designation: o.designation || (isCategoryOfficer ? "Category Grievance Officer" : "Department Officer"),
      assignedRegion: o.assignedRegion || "All Talukas",
      departmentIds: [...o.departmentIds],
      categoryIds: [...o.categoryIds],
      permissions: { ...DEFAULT_PERMS, ...(o.permissions ?? {}) },
    });
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    try {
      const res = await fetch("/api/admin/officers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: newForm.fullName,
          emailDemo: newForm.emailDemo,
          role: officerType,
          designation: newForm.designation,
          assignedRegion: newForm.assignedRegion,
          departmentIds: newForm.departmentIds,
          categoryIds: newForm.categoryIds,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast("err", data.error ?? "Failed to create officer.");
      } else {
        showToast("ok", `Created ${isCategoryOfficer ? "Grievance Officer" : "Department Officer"} ${data.userId}.`);
        setShowCreate(false);
        setNewForm({
          fullName: "",
          emailDemo: "",
          designation: isCategoryOfficer ? "Category Grievance Officer" : "Department Officer",
          assignedRegion: "All Talukas",
          departmentIds: isCategoryOfficer ? [] : ["D001"],
          categoryIds: isCategoryOfficer ? ["C001"] : [],
        });
        await Promise.all([loadOfficers(), refreshMeta()]);
      }
    } finally {
      setCreating(false);
    }
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editing || !editForm) return;
    setSavingEdit(true);
    try {
      const res = await fetch("/api/admin/officers", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: editing.user_id,
          fullName: editForm.fullName,
          emailDemo: editForm.emailDemo,
          designation: editForm.designation,
          assignedRegion: editForm.assignedRegion,
          departmentIds: editForm.departmentIds,
          categoryIds: editForm.categoryIds,
          permissions: editForm.permissions,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast("err", data.error ?? "Failed to update officer.");
      } else {
        showToast("ok", `Updated profile, assignments & permissions for ${editing.user_id}.`);
        setEditing(null);
        setEditForm(null);
        await Promise.all([loadOfficers(), refreshMeta()]);
      }
    } finally {
      setSavingEdit(false);
    }
  }

  async function confirmToggleActive() {
    if (!toggleTarget) return;
    const nextActive = !toggleTarget.is_active;
    const target = toggleTarget;
    setToggleTarget(null);
    const res = await fetch("/api/admin/officers", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: target.user_id, isActive: nextActive }),
    });
    if (res.ok) {
      showToast("ok", `${target.full_name} ${nextActive ? "activated" : "deactivated"}.`);
      await Promise.all([loadOfficers(), refreshMeta()]);
    } else {
      const err = await res.json().catch(() => ({}));
      showToast("err", err.error ?? "Status update failed.");
    }
  }

  async function handleResetPassword(userId: string) {
    const res = await fetch("/api/admin/officers/reset-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId }),
    });
    const data = await res.json();
    if (!res.ok) {
      showToast("err", data.error ?? "Password reset failed.");
    } else {
      showToast("ok", `One-time reset code for ${userId}: ${data.oneTimeResetCode}`);
    }
  }

  async function inspectOfficer(officerId: string) {
    setLoadingInspect(true);
    try {
      const res = await fetch(`/api/admin/supervision?officerId=${encodeURIComponent(officerId)}`);
      if (res.ok) {
        setInspected(await res.json());
      } else {
        showToast("err", "Unable to inspect officer workload.");
      }
    } finally {
      setLoadingInspect(false);
    }
  }

  async function openActualPortal(officerId: string) {
    const res = await fetch("/api/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "START_SUPERVISORY", targetUserId: officerId }),
    });
    if (res.ok) {
      window.location.href = "/staff";
    } else {
      showToast("err", "Unable to open officer supervisory portal.");
    }
  }

  const departmentGrouped = useMemo(() => {
    if (isCategoryOfficer) return [];
    const map = new Map<string, { deptName: string; officers: SupervisedOfficerSummary[] }>();
    for (const d of departments) {
      map.set(d.department_id, { deptName: d.department_name, officers: [] });
    }
    const unassigned: SupervisedOfficerSummary[] = [];
    for (const o of officers) {
      if (o.departmentIds.length === 0) {
        unassigned.push(o);
      } else {
        for (const dId of o.departmentIds) {
          const entry = map.get(dId);
          if (entry) entry.officers.push(o);
        }
      }
    }
    const list = Array.from(map.entries())
      .filter(([, val]) => val.officers.length > 0 || deptFilter !== "ALL")
      .map(([deptId, val]) => ({ deptId, ...val }));
    if (unassigned.length > 0) {
      list.push({ deptId: "UNASSIGNED", deptName: "Unassigned Officers", officers: unassigned });
    }
    return list;
  }, [isCategoryOfficer, departments, officers, deptFilter]);

  const totalPending = officers.reduce((sum, o) => sum + o.pendingCount, 0);
  const totalResolved = officers.reduce((sum, o) => sum + o.resolvedCount, 0);
  const avgSlaCompliance =
    officers.length > 0
      ? Math.round((officers.reduce((sum, o) => sum + (o.slaCompliancePct ?? 100), 0) / officers.length) * 10) / 10
      : 100;

  return (
    <div className="space-y-4">
      <ConfirmDialog
        open={Boolean(toggleTarget)}
        title={toggleTarget?.is_active ? "Deactivate Officer Account?" : "Activate Officer Account?"}
        description={
          toggleTarget?.is_active
            ? `Deactivate ${toggleTarget.full_name} (${toggleTarget.user_id})? They will no longer appear as active for new assignments.`
            : `Reactivate ${toggleTarget?.full_name} (${toggleTarget?.user_id})?`
        }
        confirmLabel={toggleTarget?.is_active ? "Deactivate" : "Activate"}
        tone={toggleTarget?.is_active ? "warning" : "primary"}
        onCancel={() => setToggleTarget(null)}
        onConfirm={confirmToggleActive}
      />

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white rounded-xl border border-[#E2E8F0] p-4">
          <div className="text-[11px] font-semibold uppercase text-[#64748B]">
            {isCategoryOfficer ? "Grievance Officers" : "Department Officers"}
          </div>
          <div className="text-2xl font-bold text-[#142B49] mt-1 tabular-nums">{officers.length}</div>
          <div className="text-[11px] text-[#64748B] mt-0.5">
            {officers.filter((o) => o.is_active).length} active accounts
          </div>
        </div>
        <div className="bg-white rounded-xl border border-[#E2E8F0] p-4">
          <div className="text-[11px] font-semibold uppercase text-sky-800">Scoped Pending</div>
          <div className="text-2xl font-bold text-[#172B4D] mt-1 tabular-nums">{totalPending}</div>
          <div className="text-[11px] text-[#64748B] mt-0.5">Open cases in scope</div>
        </div>
        <div className="bg-white rounded-xl border border-emerald-200 p-4">
          <div className="text-[11px] font-semibold uppercase text-emerald-800">Scoped Resolved</div>
          <div className="text-2xl font-bold text-emerald-900 mt-1 tabular-nums">{totalResolved}</div>
          <div className="text-[11px] text-[#64748B] mt-0.5">Completed across roster</div>
        </div>
        <div className="bg-white rounded-xl border border-[#E2E8F0] p-4">
          <div className="text-[11px] font-semibold uppercase text-[#142B49]">Avg SLA Compliance</div>
          <div className="text-2xl font-bold text-[#142B49] mt-1 tabular-nums">{avgSlaCompliance}%</div>
          <div className="text-[11px] text-[#64748B] mt-0.5">Performance average</div>
        </div>
      </div>

      {/* Filters & Add Button */}
      <div className="bg-white rounded-xl border border-[#E2E8F0] p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative flex items-center min-w-[210px] flex-1 max-w-xs">
            <Search className="w-4 h-4 text-[#64748B] absolute left-3 pointer-events-none" />
            <input
              type="text"
              aria-label="Search officers"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search name, ID, dept, category..."
              className="h-9 w-full pl-9 pr-3 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] text-[13px]"
            />
          </div>

          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-9 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 text-[13px]"
          >
            <option value="ALL">All Statuses</option>
            <option value="ACTIVE">Active Only</option>
            <option value="INACTIVE">Inactive / Legacy</option>
          </select>

          <select
            aria-label="Filter by department"
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
            className="h-9 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 text-[13px] max-w-[200px]"
          >
            <option value="ALL">All Departments</option>
            {departments.map((d) => (
              <option key={d.department_id} value={d.department_id}>
                {d.department_id}: {d.department_name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by region"
            value={regionFilter}
            onChange={(e) => setRegionFilter(e.target.value)}
            className="h-9 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 text-[13px]"
          >
            <option value="ALL">All Regions / Talukas</option>
            {talukas.map((tk) => (
              <option key={tk} value={tk}>
                {tk}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!isCategoryOfficer && (
            <button
              type="button"
              onClick={() => setGroupByDept((v) => !v)}
              className="h-9 px-3 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] text-xs font-semibold text-[#172B4D] hover:bg-slate-100 cursor-pointer"
            >
              {groupByDept ? "Table View" : "Group by Department"}
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowCreate((v) => !v)}
            className="h-9 inline-flex items-center gap-1.5 px-3.5 rounded-[10px] bg-[#142B49] hover:bg-[#1D3B63] text-white text-xs font-semibold cursor-pointer transition"
          >
            <Plus className="w-3.5 h-3.5" />
            Add {isCategoryOfficer ? "Grievance Officer" : "Department Officer"}
          </button>
        </div>
      </div>

      {/* Add New Officer Form */}
      {showCreate && (
        <form onSubmit={handleCreate} className="bg-white rounded-xl border border-emerald-200 p-5 space-y-4 text-xs shadow-xs">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
            <h3 className="text-sm font-bold text-[#142B49]">
              Create {isCategoryOfficer ? "Category Grievance Officer" : "Department Officer"}
            </h3>
            <button type="button" onClick={() => setShowCreate(false)} className="text-[#64748B] hover:text-[#172B4D]">
              Close
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block font-semibold mb-1">Full Name *</label>
              <input
                type="text"
                required
                value={newForm.fullName}
                onChange={(e) => setNewForm({ ...newForm, fullName: e.target.value })}
                placeholder="e.g. Sunita Deshmukh"
                className="h-9 w-full rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] px-3"
              />
            </div>
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block font-semibold">Department Officer Email *</label>
                <button
                  type="button"
                  onClick={() => {
                    const nameSlug = (newForm.fullName || "officer")
                      .toLowerCase()
                      .replace(/[^a-z0-9]+/g, ".")
                      .replace(/^\.|\.$/g, "");
                    const deptSlug = (newForm.departmentIds[0] || "staff").toLowerCase();
                    setNewForm({
                      ...newForm,
                      emailDemo: `${nameSlug}.${deptSlug}@nanded.samadhansetu.in`,
                    });
                  }}
                  className="text-[11px] font-semibold text-[#2563EB] hover:underline"
                >
                  Generate Email ID
                </button>
              </div>
              <input
                type="email"
                required
                value={newForm.emailDemo}
                onChange={(e) => setNewForm({ ...newForm, emailDemo: e.target.value })}
                placeholder="name.d001@nanded.samadhansetu.in"
                className="h-9 w-full rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] px-3"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Designation</label>
              <input
                type="text"
                value={newForm.designation}
                onChange={(e) => setNewForm({ ...newForm, designation: e.target.value })}
                className="h-9 w-full rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] px-3"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Assigned Region / Taluka</label>
              <select
                value={newForm.assignedRegion}
                onChange={(e) => setNewForm({ ...newForm, assignedRegion: e.target.value })}
                className="h-9 w-full rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] px-2.5"
              >
                <option value="All Talukas">All Talukas</option>
                {talukas.map((tk) => (
                  <option key={tk} value={tk}>
                    {tk}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block font-semibold mb-1">Assigned Departments</label>
              <div className="max-h-32 overflow-y-auto border border-[#E2E8F0] rounded-xl p-2 grid grid-cols-1 sm:grid-cols-2 gap-1 bg-[#F8FAFC]">
                {departments.map((d) => {
                  const checked = newForm.departmentIds.includes(d.department_id);
                  return (
                    <label key={d.department_id} className="flex items-center gap-1.5 text-[11px] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setNewForm((f) => ({
                            ...f,
                            departmentIds: checked
                              ? f.departmentIds.filter((x) => x !== d.department_id)
                              : [...f.departmentIds, d.department_id],
                          }))
                        }
                      />
                      <span className="truncate">
                        {d.department_id} • {d.department_name}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>

            {isCategoryOfficer && (
              <div>
                <label className="block font-semibold mb-1">Assigned Categories</label>
                <div className="max-h-32 overflow-y-auto border border-[#E2E8F0] rounded-xl p-2 grid grid-cols-1 sm:grid-cols-2 gap-1 bg-[#F8FAFC]">
                  {categories.map((c) => {
                    const checked = newForm.categoryIds.includes(c.category_id);
                    return (
                      <label key={c.category_id} className="flex items-center gap-1.5 text-[11px] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setNewForm((f) => ({
                              ...f,
                              categoryIds: checked
                                ? f.categoryIds.filter((x) => x !== c.category_id)
                                : [...f.categoryIds, c.category_id],
                            }))
                          }
                        />
                        <span className="truncate">
                          {c.category_id} • {c.subcategory}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <div className="flex gap-2">
            <button
              type="submit"
              disabled={creating}
              className="h-9 px-4 rounded-lg bg-[#142B49] hover:bg-[#1D3B63] text-white font-semibold disabled:opacity-50 cursor-pointer"
            >
              {creating ? "Creating..." : "Save Officer Account"}
            </button>
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="h-9 px-3 rounded-lg border border-[#E2E8F0] bg-white text-[#334155]"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Assigned Complaints Inspection Panel */}
      {inspected && (
        <div className="bg-white rounded-xl border border-blue-200 overflow-hidden shadow-xs">
          <div className="px-4 py-3 bg-emerald-50 border-b border-emerald-200 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div>
              <strong className="text-[#142B49]">
                Assigned Workload Inspection: {inspected.officer.full_name}
              </strong>{" "}
              <span className="text-[#334155]">
                ({inspected.officer.assignedCount} total, {inspected.officer.pendingCount} pending,{" "}
                {inspected.officer.resolvedCount} resolved)
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => openActualPortal(inspected.officer.user_id)}
                className="h-7 inline-flex items-center gap-1 px-2.5 rounded-lg bg-[#142B49] text-white font-semibold"
              >
                <ExternalLink className="w-3 h-3" /> Open Officer Portal (Read-Only)
              </button>
              <button
                type="button"
                onClick={() => setInspected(null)}
                className="h-7 px-2.5 rounded-lg border border-blue-200 bg-white text-[#142B49] font-semibold"
              >
                Close
              </button>
            </div>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 text-xs">
            <div className="lg:col-span-8 divide-y divide-slate-100 max-h-80 overflow-y-auto">
              {inspected.cases.length === 0 ? (
                <div className="p-6 text-center text-[#64748B]">No complaints currently in this officer&apos;s scope.</div>
              ) : (
                inspected.cases.map((c) => (
                  <div key={c.grievance_id} className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 hover:bg-slate-50">
                    <div className="min-w-0">
                      <div className="font-semibold text-[#142B49] flex items-center gap-1.5">
                        <span>{c.grievance_id}</span>
                        {(c.sensitive || c.identity_hiding) && <Lock className="w-3 h-3 text-rose-700" />}
                        <span className="font-normal text-[#64748B]">• {c.department_id} • {c.submission_date}</span>
                      </div>
                      <div className="text-[#172B4D] truncate">{c.subcategory} — {c.locality}</div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <PriorityBadge priority={c.priority} />
                      <StatusBadge status={c.status} />
                      <button
                        type="button"
                        onClick={() => router.push(`/admin/complaints?grievanceId=${encodeURIComponent(c.grievance_id)}`)}
                        className="h-7 px-2 rounded-md bg-slate-100 text-[#142B49] font-semibold hover:bg-blue-50"
                      >
                        Open
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
            <div className="lg:col-span-4 divide-y divide-slate-100 max-h-80 overflow-y-auto">
              <div className="px-4 py-2 bg-[#F8FAFC] font-semibold text-[#172B4D]">Recent Officer Actions</div>
              {inspected.recentActivity.length === 0 ? (
                <div className="p-4 text-[#64748B]">No recorded actions yet.</div>
              ) : (
                inspected.recentActivity.map((ev) => (
                  <div key={ev.event_id} className="px-4 py-2.5 space-y-0.5">
                    <div className="font-semibold text-[#142B49]">{ev.grievance_id} • {ev.action}</div>
                    <div className="text-[#334155] line-clamp-2">{ev.explanation}</div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Main Roster (Table or Department-Grouped) */}
      {loading ? (
        <div className="bg-white rounded-xl border border-[#E2E8F0] p-8 text-center text-sm text-[#64748B]">
          Loading officer directory...
        </div>
      ) : officers.length === 0 ? (
        <EmptyStateCard
          icon={isCategoryOfficer ? UserCheck : Building2}
          title="No officers match your filters"
          description="Try clearing search/region filters or add a new officer account."
        />
      ) : !isCategoryOfficer && groupByDept ? (
        <div className="space-y-4">
          {departmentGrouped.map((grp) => (
            <div key={grp.deptId} className="bg-white rounded-xl border border-[#E2E8F0] overflow-hidden">
              <div className="px-4 py-2.5 bg-[#F8FAFC] border-b border-[#E2E8F0] flex items-center justify-between text-xs">
                <span className="font-bold text-[#142B49]">
                  {grp.deptId} • {grp.deptName}
                </span>
                <span className="text-[#64748B] font-semibold">{grp.officers.length} officer(s)</span>
              </div>
              <div className="divide-y divide-slate-100">
                {grp.officers.map((o) => (
                  <OfficerRowCard
                    key={`${grp.deptId}-${o.user_id}`}
                    officer={o}
                    onEdit={() => openEditModal(o)}
                    onInspect={() => inspectOfficer(o.user_id)}
                    onToggleActive={() => setToggleTarget(o)}
                    onResetPassword={() => handleResetPassword(o.user_id)}
                    loadingInspect={loadingInspect}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-[#E2E8F0] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8FAFC] text-[#64748B] border-b border-[#E2E8F0]">
                <tr>
                  <th className="px-4 py-3 font-semibold">Officer</th>
                  <th className="px-4 py-3 font-semibold">Departments / Categories &amp; Region</th>
                  <th className="px-4 py-3 font-semibold text-right">Assigned</th>
                  <th className="px-4 py-3 font-semibold text-right">Pending</th>
                  <th className="px-4 py-3 font-semibold text-right">Resolved</th>
                  <th className="px-4 py-3 font-semibold text-right">Performance</th>
                  <th className="px-4 py-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {officers.map((o) => (
                  <tr key={o.user_id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-[#172B4D] flex items-center gap-1.5">
                        <span>{o.full_name}</span>
                        {o.onLeaveToday && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-semibold">
                            On Leave
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-[#64748B]">
                        {o.user_id} • {o.email_demo} • {o.is_active ? "Active" : "Inactive"}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-[#142B49]">
                        {o.departmentIds.length > 0 ? `Depts: ${o.departmentIds.join(", ")}` : "No dept"}
                        {o.categoryIds.length > 0 ? ` • Cats: ${o.categoryIds.slice(0, 5).join(", ")}${o.categoryIds.length > 5 ? ` (+${o.categoryIds.length - 5})` : ""}` : ""}
                      </div>
                      <div className="text-[11px] text-[#64748B]">
                        Region: {o.assignedRegion || "All Talukas"}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums">{o.assignedCount}</td>
                    <td className="px-4 py-3 text-right font-semibold text-amber-900 tabular-nums">{o.pendingCount}</td>
                    <td className="px-4 py-3 text-right font-semibold text-emerald-800 tabular-nums">{o.resolvedCount}</td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      <div className="font-semibold text-[#142B49]">
                        {o.resolutionRatePct ?? 0}% res • {o.slaCompliancePct ?? 100}% SLA
                      </div>
                      <div className="text-[11px] text-[#64748B]">Avg {o.avgResolutionDays ?? 0}d</div>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex flex-wrap justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditModal(o)}
                          className="h-8 inline-flex items-center gap-1 px-2.5 rounded-lg bg-[#142B49] hover:bg-[#1D3B63] text-white font-semibold cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" /> Edit / Perms
                        </button>
                        <button
                          type="button"
                          disabled={loadingInspect}
                          onClick={() => inspectOfficer(o.user_id)}
                          className="h-8 inline-flex items-center gap-1 px-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-[#172B4D] font-semibold cursor-pointer"
                        >
                          <Eye className="w-3 h-3" /> Cases
                        </button>
                        <button
                          type="button"
                          onClick={() => handleResetPassword(o.user_id)}
                          className="h-8 inline-flex items-center gap-1 px-2 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 font-semibold cursor-pointer"
                          title="Issue one-time reset code"
                        >
                          <KeyRound className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setToggleTarget(o)}
                          className="h-8 px-2.5 rounded-lg border border-[#E2E8F0] bg-white hover:bg-slate-50 text-[#334155] font-semibold cursor-pointer"
                        >
                          {o.is_active ? "Deactivate" : "Activate"}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Edit Profile, Assignments & Granular Permissions Modal */}
      {editing && editForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4" role="dialog" aria-modal="true">
          <form
            onSubmit={handleSaveEdit}
            className="bg-white rounded-2xl border border-[#E2E8F0] max-w-2xl w-full max-h-[90vh] overflow-y-auto shadow-2xl p-5 space-y-4 text-xs"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-[#172B4D]">
                  Edit Officer: {editing.full_name}
                </h3>
                <p className="text-[11px] text-[#64748B]">
                  {editing.user_id} • {editing.role}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setEditing(null);
                  setEditForm(null);
                }}
                className="p-1.5 rounded-lg border border-[#E2E8F0] text-[#64748B] hover:text-[#172B4D]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={editForm.fullName}
                  onChange={(e) => setEditForm({ ...editForm, fullName: e.target.value })}
                  className="h-9 w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Email (Demo)</label>
                <input
                  type="email"
                  required
                  value={editForm.emailDemo}
                  onChange={(e) => setEditForm({ ...editForm, emailDemo: e.target.value })}
                  className="h-9 w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Designation</label>
                <input
                  type="text"
                  value={editForm.designation}
                  onChange={(e) => setEditForm({ ...editForm, designation: e.target.value })}
                  className="h-9 w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Assigned Region / Taluka</label>
                <select
                  value={editForm.assignedRegion}
                  onChange={(e) => setEditForm({ ...editForm, assignedRegion: e.target.value })}
                  className="h-9 w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5"
                >
                  <option value="All Talukas">All Talukas</option>
                  {talukas.map((tk) => (
                    <option key={tk} value={tk}>
                      {tk}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block font-semibold mb-1">Department Assignments</label>
                <div className="max-h-36 overflow-y-auto border border-[#E2E8F0] rounded-xl p-2 space-y-1 bg-[#F8FAFC]">
                  {departments.map((d) => {
                    const checked = editForm.departmentIds.includes(d.department_id);
                    return (
                      <label key={d.department_id} className="flex items-center gap-1.5 text-[11px] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setEditForm((f) =>
                              f
                                ? {
                                    ...f,
                                    departmentIds: checked
                                      ? f.departmentIds.filter((x) => x !== d.department_id)
                                      : [...f.departmentIds, d.department_id],
                                  }
                                : f
                            )
                          }
                        />
                        <span>
                          {d.department_id} • {d.department_name}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block font-semibold mb-1">Category Scope</label>
                <div className="max-h-36 overflow-y-auto border border-[#E2E8F0] rounded-xl p-2 space-y-1 bg-[#F8FAFC]">
                  {categories.map((c) => {
                    const checked = editForm.categoryIds.includes(c.category_id);
                    return (
                      <label key={c.category_id} className="flex items-center gap-1.5 text-[11px] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setEditForm((f) =>
                              f
                                ? {
                                    ...f,
                                    categoryIds: checked
                                      ? f.categoryIds.filter((x) => x !== c.category_id)
                                      : [...f.categoryIds, c.category_id],
                                  }
                                : f
                            )
                          }
                        />
                        <span>
                          {c.category_id} • {c.subcategory}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Officer Permissions */}
            <div className="border-t border-slate-100 pt-3 space-y-2">
              <div className="font-bold text-[#142B49] flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4" />
                Officer Permissions (Enforced Server-Side)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {PERMISSION_LABELS.map((p) => (
                  <label
                    key={p.key}
                    className="flex items-start gap-2 p-2.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={editForm.permissions[p.key]}
                      onChange={(e) =>
                        setEditForm((f) =>
                          f
                            ? {
                                ...f,
                                permissions: { ...f.permissions, [p.key]: e.target.checked },
                              }
                            : f
                        )
                      }
                      className="mt-0.5"
                    />
                    <div>
                      <div className="font-semibold text-[#172B4D]">{p.label}</div>
                      <div className="text-[11px] text-[#64748B]">{p.hint}</div>
                    </div>
                  </label>
                ))}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  setEditing(null);
                  setEditForm(null);
                }}
                className="h-9 px-3.5 rounded-lg border border-[#E2E8F0] bg-white text-[#334155] font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="h-9 inline-flex items-center gap-1.5 px-4 rounded-lg bg-[#142B49] hover:bg-[#1D3B63] text-white font-semibold disabled:opacity-50"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                {savingEdit ? "Saving..." : "Save Changes"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

function OfficerRowCard({
  officer: o,
  onEdit,
  onInspect,
  onToggleActive,
  onResetPassword,
  loadingInspect,
}: {
  officer: SupervisedOfficerSummary;
  onEdit: () => void;
  onInspect: () => void;
  onToggleActive: () => void;
  onResetPassword: () => void;
  loadingInspect: boolean;
}) {
  return (
    <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs hover:bg-slate-50/70">
      <div className="min-w-0 space-y-0.5">
        <div className="font-semibold text-[#172B4D] flex items-center gap-2">
          <span>{o.full_name}</span>
          <span className="px-2 py-0.5 rounded-full bg-blue-50 text-[#142B49] text-[10px] font-semibold">
            {o.assignedRegion || "All Talukas"}
          </span>
          {!o.is_active && (
            <span className="px-2 py-0.5 rounded-full bg-slate-200 text-slate-700 text-[10px] font-semibold">
              Inactive
            </span>
          )}
        </div>
        <div className="text-[11px] text-[#64748B]">
          {o.user_id} • {o.email_demo} • Responsibilities: {o.assignedCount} total ({o.pendingCount} pending,{" "}
          {o.resolvedCount} resolved, {o.slaCompliancePct ?? 100}% SLA)
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={onEdit}
          className="h-8 inline-flex items-center gap-1 px-2.5 rounded-lg bg-[#142B49] hover:bg-[#1D3B63] text-white font-semibold"
        >
          <Pencil className="w-3 h-3" /> Edit &amp; Permissions
        </button>
        <button
          type="button"
          disabled={loadingInspect}
          onClick={onInspect}
          className="h-8 inline-flex items-center gap-1 px-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-[#172B4D] font-semibold"
        >
          <Eye className="w-3 h-3" /> Assigned Cases
        </button>
        <button
          type="button"
          onClick={onResetPassword}
          className="h-8 px-2 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 font-semibold"
          title="Issue one-time reset code"
        >
          <KeyRound className="w-3 h-3" />
        </button>
        <button
          type="button"
          onClick={onToggleActive}
          className="h-8 px-2.5 rounded-lg border border-[#E2E8F0] bg-white hover:bg-slate-50 text-[#334155] font-semibold"
        >
          {o.is_active ? "Deactivate" : "Activate"}
        </button>
      </div>
    </div>
  );
}
