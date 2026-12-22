"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowUpDown,
  CheckCircle2,
  ClipboardList,
  Clock,
  Columns3,
  Download,
  ExternalLink,
  LayoutGrid,
  List,
  Mail,
  MoreVertical,
  Phone,
  Plus,
  Search,
  UserCheck,
  X,
} from "lucide-react";
import { useOfficerTheme } from "@/components/officer/OfficerThemeContext";
import type {
  DepartmentRecord,
  DepartmentStaffMemberRecord,
  DepartmentTeamSummary,
  SessionContext,
} from "@/lib/types";

interface DepartmentTeamPanelProps {
  session: SessionContext;
  departments: DepartmentRecord[];
  talukas: string[];
  initialDepartmentId?: string;
  onOpenCase?: (grievanceId: string) => void;
}

type ColumnKey = "email" | "mobile" | "unit" | "status" | "verification" | "joined";

export function DepartmentTeamPanel({
  session,
  departments,
  talukas,
  initialDepartmentId,
  onOpenCase,
}: DepartmentTeamPanelProps) {
  const { theme, mounted } = useOfficerTheme();
  const isDark = mounted && theme === "dark";

  const [items, setItems] = useState<DepartmentStaffMemberRecord[]>([]);
  const [summary, setSummary] = useState<DepartmentTeamSummary | null>(null);
  const [inspectedStaffId, setInspectedStaffId] = useState<string | null>(null);
  const [complaintTab, setComplaintTab] = useState<"ALL" | "PENDING" | "SOLVED" | "OVERDUE">("ALL");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [deptFilter, setDeptFilter] = useState(
    session.role === "DEPT_OFFICER"
      ? session.departmentIds?.[0] ?? "ALL"
      : initialDepartmentId || "ALL"
  );
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [unitFilter, setUnitFilter] = useState("ALL");
  const [talukaFilter, setTalukaFilter] = useState("ALL");
  const [density, setDensity] = useState<"comfortable" | "compact">("comfortable");
  const [viewMode, setViewMode] = useState<"cards" | "table">("cards");
  const [sortField, setSortField] = useState<"staff_id" | "full_name">("staff_id");
  const [sortAsc, setSortAsc] = useState(true);

  const [visibleCols, setVisibleCols] = useState<Record<ColumnKey, boolean>>({
    email: false,
    mobile: false,
    unit: true,
    status: true,
    verification: true,
    joined: false,
  });
  const [colsMenuOpen, setColsMenuOpen] = useState(false);
  const [openRowMenuId, setOpenRowMenuId] = useState<string | null>(null);

  // Add / Edit modal state
  const [modalMode, setModalMode] = useState<"add" | "edit" | null>(null);
  const [editingStaff, setEditingStaff] = useState<DepartmentStaffMemberRecord | null>(null);
  const [formDeptId, setFormDeptId] = useState(session.departmentIds?.[0] ?? "D001");
  const [formName, setFormName] = useState("");
  const [formDesignation, setFormDesignation] = useState("Field Inspection Officer");
  const [formUnit, setFormUnit] = useState("");
  const [formEmail, setFormEmail] = useState("");
  const [formMobile, setFormMobile] = useState("");
  const [formTaluka, setFormTaluka] = useState("Nanded");
  const [formLead, setFormLead] = useState(false);
  const [saving, setSaving] = useState(false);

  const colsRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (colsRef.current && target && !colsRef.current.contains(target)) {
        setColsMenuOpen(false);
      }
      if (target && !target.closest("[data-row-menu]")) {
        setOpenRowMenuId(null);
      }
    };
    window.addEventListener("mousedown", onPointerDown);
    return () => window.removeEventListener("mousedown", onPointerDown);
  }, []);

  const loadStaff = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (session.role !== "DEPT_OFFICER" && deptFilter !== "ALL") {
        params.set("departmentId", deptFilter);
      }
      const res = await fetch(`/api/staff/team?${params.toString()}`);
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Failed to load department staff.");
      } else {
        setItems(data.items ?? []);
        setSummary(data.summary ?? null);
      }
    } catch {
      setError("Network error while loading department staff.");
    } finally {
      setLoading(false);
    }
  }, [session.role, deptFilter]);

  useEffect(() => {
    loadStaff();
  }, [loadStaff]);

  const unitOptions = useMemo(
    () => Array.from(new Set(items.map((i) => i.unit_name))).sort(),
    [items]
  );
  const talukaOptions = useMemo(
    () => Array.from(new Set(items.map((i) => i.assigned_taluka))).sort(),
    [items]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = items.filter((m) => {
      if (statusFilter !== "ALL" && m.status !== statusFilter) return false;
      if (unitFilter !== "ALL" && m.unit_name !== unitFilter) return false;
      if (talukaFilter !== "ALL" && m.assigned_taluka !== talukaFilter) return false;
      if (
        q &&
        !`${m.staff_id} ${m.full_name} ${m.designation} ${m.email_demo} ${m.mobile_demo} ${m.unit_name} ${m.assigned_taluka} ${m.department_id} ${m.department_name ?? ""}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      const cmp =
        sortField === "full_name"
          ? a.full_name.localeCompare(b.full_name)
          : a.staff_id.localeCompare(b.staff_id);
      return sortAsc ? cmp : -cmp;
    });
  }, [items, search, statusFilter, unitFilter, talukaFilter, sortField, sortAsc]);

  function openAddModal() {
    setModalMode("add");
    setEditingStaff(null);
    setFormDeptId(
      session.role === "DEPT_OFFICER"
        ? session.departmentIds?.[0] ?? "D001"
        : deptFilter !== "ALL"
          ? deptFilter
          : "D001"
    );
    setFormName("");
    setFormDesignation("Field Inspection Officer");
    setFormUnit(unitOptions[0] || "Field Inspection Squad");
    setFormEmail("");
    setFormMobile("9822105500");
    setFormTaluka(talukas[0] || "Nanded");
    setFormLead(false);
  }

  function openEditModal(member: DepartmentStaffMemberRecord) {
    setModalMode("edit");
    setEditingStaff(member);
    setFormDeptId(member.department_id);
    setFormName(member.full_name);
    setFormDesignation(member.designation);
    setFormUnit(member.unit_name);
    setFormEmail(member.email_demo);
    setFormMobile(member.mobile_demo);
    setFormTaluka(member.assigned_taluka);
    setFormLead(member.is_team_lead);
    setOpenRowMenuId(null);
  }

  async function handleSaveForm(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      if (modalMode === "add") {
        const res = await fetch("/api/staff/team", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            departmentId: formDeptId,
            fullName: formName,
            designation: formDesignation,
            unitName: formUnit,
            emailDemo: formEmail,
            mobileDemo: formMobile,
            assignedTaluka: formTaluka,
            isTeamLead: formLead,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data.error ?? "Failed to add staff member.");
        } else {
          setNotice(`Added ${data.item.full_name} (${data.item.staff_id}) under ${data.item.department_id}.`);
          setModalMode(null);
          await loadStaff();
        }
      } else if (modalMode === "edit" && editingStaff) {
        const res = await fetch("/api/staff/team", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            staffId: editingStaff.staff_id,
            fullName: formName,
            designation: formDesignation,
            unitName: formUnit,
            emailDemo: formEmail,
            mobileDemo: formMobile,
            assignedTaluka: formTaluka,
            isTeamLead: formLead,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data.error ?? "Failed to update staff member.");
        } else {
          setNotice(`Updated ${data.item.full_name} (${data.item.staff_id}).`);
          setModalMode(null);
          await loadStaff();
        }
      }
    } finally {
      setSaving(false);
    }
  }

  async function updateStaffMember(
    staffId: string,
    payload: { status?: DepartmentStaffMemberRecord["status"]; isTeamLead?: boolean; incrementActiveCases?: number },
    msg: string
  ) {
    setOpenRowMenuId(null);
    const res = await fetch("/api/staff/team", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ staffId, ...payload }),
    });
    const data = await res.json();
    if (res.ok) {
      setItems((prev) =>
        prev.map((it) => (it.staff_id === staffId ? { ...it, ...data.item } : it))
      );
      setNotice(msg);
    } else {
      setError(data.error ?? "Failed to update staff record.");
    }
  }

  function handleExportCsv() {
    const headers = [
      "staff_id",
      "department_id",
      "full_name",
      "designation",
      "unit_name",
      "email_demo",
      "mobile_demo",
      "assigned_taluka",
      "status",
      "active_cases",
      "joined_date",
    ];
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = [
      headers.join(","),
      ...filtered.map((m) =>
        [
          m.staff_id,
          m.department_id,
          m.full_name,
          m.designation,
          m.unit_name,
          m.email_demo,
          m.mobile_demo,
          m.assigned_taluka,
          m.status,
          m.active_cases,
          m.joined_date,
        ]
          .map(esc)
          .join(",")
      ),
    ];
    const blob = new Blob([rows.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `department-staff-${deptFilter.toLowerCase()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const cardSurface = isDark
    ? "bg-slate-900 border-slate-800 text-slate-100"
    : "bg-white border-slate-200 text-[#172033]";
  const mutedText = isDark ? "text-slate-400" : "text-[#64748B]";
  const controlSurface = isDark
    ? "bg-slate-800 border-slate-700 text-slate-100"
    : "bg-white border-slate-200 text-[#334155]";
  const rowPad = density === "compact" ? "py-2" : "py-3.5";

  const inspectedStaff = useMemo(
    () => items.find((m) => m.staff_id === inspectedStaffId) ?? null,
    [items, inspectedStaffId]
  );

  const inspectedComplaints = useMemo(() => {
    const list = inspectedStaff?.assigned_complaints ?? [];
    if (complaintTab === "SOLVED") {
      return list.filter((c) => c.status === "Resolved" || c.status === "Closed");
    }
    if (complaintTab === "OVERDUE") {
      return list.filter(
        (c) => c.status !== "Resolved" && c.status !== "Closed" && c.is_overdue
      );
    }
    if (complaintTab === "PENDING") {
      return list.filter((c) => c.status !== "Resolved" && c.status !== "Closed");
    }
    return list;
  }, [inspectedStaff, complaintTab]);

  return (
    <section className={`rounded-xl border shadow-2xs overflow-hidden ${cardSurface}`}>
      {/* Top Header */}
      <div className={`px-5 py-4 border-b flex flex-wrap items-center justify-between gap-3 ${isDark ? "border-slate-800" : "border-slate-200"}`}>
        <div>
          <h2 className="text-lg font-bold tracking-tight flex items-center gap-2">
            <UserCheck className="w-5 h-5 text-[#2563EB]" />
            Department Staff &amp; Work Performance
          </h2>
          <p className={`text-xs mt-0.5 ${mutedText}`}>
            {items.length} staff records under {session.role === "DEPT_OFFICER" ? (session.departmentIds?.join(", ") || "your department") : "District Departments"} • live solved vs pending complaints per staff member
          </p>
        </div>
        <button
          type="button"
          onClick={openAddModal}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#142B4A] hover:bg-[#1D3B63] text-white text-xs font-semibold transition"
        >
          <Plus className="w-3.5 h-3.5" />
          Add Staff Member
        </button>
      </div>

      {/* Live Staff Performance Summary Cards */}
      {summary && (
        <div className={`px-5 py-3.5 border-b grid grid-cols-2 lg:grid-cols-4 gap-3 ${isDark ? "border-slate-800 bg-slate-950/40" : "border-slate-200 bg-[#F8FAFC]"}`}>
          <div className={`rounded-xl border p-3 ${cardSurface}`}>
            <div className={`text-[11px] font-semibold uppercase tracking-wide flex items-center justify-between ${mutedText}`}>
              <span>Field Staff</span>
              <UserCheck className="w-3.5 h-3.5 text-[#2563EB]" />
            </div>
            <div className="text-xl font-bold mt-1 tabular-nums">{summary.totalStaff}</div>
            <div className={`text-[11px] mt-0.5 ${mutedText}`}>
              {summary.activeCount} Active • {summary.onFieldCount} On Field • {summary.onLeaveCount} On Leave
            </div>
          </div>

          <div className={`rounded-xl border p-3 ${cardSurface}`}>
            <div className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700 flex items-center justify-between">
              <span>Solved by Staff</span>
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
            </div>
            <div className="text-xl font-bold text-emerald-700 mt-1 tabular-nums">
              {summary.totalSolved}
              <span className={`text-xs font-medium ml-1.5 ${mutedText}`}>
                / {summary.totalAssigned} assigned
              </span>
            </div>
            <div className={`text-[11px] mt-0.5 ${mutedText}`}>
              {summary.totalAssigned > 0
                ? `${Math.round((summary.totalSolved / summary.totalAssigned) * 100)}% completion rate`
                : "No assigned cases yet"}
            </div>
          </div>

          <div className={`rounded-xl border p-3 ${cardSurface}`}>
            <div className="text-[11px] font-semibold uppercase tracking-wide text-blue-700 flex items-center justify-between">
              <span>Pending Work</span>
              <Clock className="w-3.5 h-3.5 text-blue-600" />
            </div>
            <div className="text-xl font-bold text-blue-700 mt-1 tabular-nums">
              {summary.totalPending}
            </div>
            <div className={`text-[11px] mt-0.5 ${mutedText}`}>
              {summary.unassignedCount > 0
                ? `+ ${summary.unassignedCount} unassigned in dept`
                : "All department complaints assigned"}
            </div>
          </div>

          <div className={`rounded-xl border p-3 ${cardSurface}`}>
            <div className={`text-[11px] font-semibold uppercase tracking-wide flex items-center justify-between ${summary.totalOverdue > 0 ? "text-rose-700" : mutedText}`}>
              <span>SLA Overdue</span>
              <AlertTriangle className={`w-3.5 h-3.5 ${summary.totalOverdue > 0 ? "text-rose-600" : "text-slate-400"}`} />
            </div>
            <div className={`text-xl font-bold mt-1 tabular-nums ${summary.totalOverdue > 0 ? "text-rose-700" : ""}`}>
              {summary.totalOverdue}
            </div>
            <div className={`text-[11px] mt-0.5 ${mutedText}`}>
              {summary.totalOverdue > 0 ? "Click a staff row below to inspect" : "All staff within SLA"}
            </div>
          </div>
        </div>
      )}

      {/* Feedback Banner */}
      {(notice || error) && (
        <div
          className={`mx-5 mt-4 px-3.5 py-2 rounded-lg border text-xs flex items-center justify-between gap-2 ${
            error
              ? "bg-rose-50 border-rose-200 text-rose-800"
              : "bg-emerald-50 border-emerald-200 text-emerald-800"
          }`}
        >
          <span>{error || notice}</span>
          <button
            type="button"
            onClick={() => {
              setNotice(null);
              setError(null);
            }}
            aria-label="Dismiss message"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Search + Count + Density Toggle */}
      <div className="px-3.5 sm:px-5 pt-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative w-full sm:w-auto sm:flex-1 sm:min-w-[240px]">
            <Search className={`w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 ${mutedText}`} />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, staff code, email, unit, taluka..."
              className={`w-full pl-9 pr-3 py-2 rounded-lg border text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 ${controlSurface}`}
            />
          </div>

          <span className={`px-3 py-2 rounded-lg border text-xs font-semibold tabular-nums ${controlSurface}`}>
            Showing <strong className={isDark ? "text-white" : "text-[#172033]"}>{filtered.length}</strong> staff
          </span>

          <div
            className={`inline-flex rounded-lg border p-0.5 ${isDark ? "bg-slate-800 border-slate-700" : "bg-[#F8FAFC] border-slate-200"}`}
            role="group"
            aria-label="Staff layout view"
          >
            <button
              type="button"
              onClick={() => setViewMode("cards")}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition ${
                viewMode === "cards"
                  ? "bg-[#142B4A] text-white shadow-2xs"
                  : `${mutedText} hover:text-[#172033]`
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              Cards
            </button>
            <button
              type="button"
              onClick={() => setViewMode("table")}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition ${
                viewMode === "table"
                  ? "bg-[#142B4A] text-white shadow-2xs"
                  : `${mutedText} hover:text-[#172033]`
              }`}
            >
              <List className="w-3.5 h-3.5" />
              Table
            </button>
          </div>
        </div>

        {/* Filter Chips + Export + Columns + Action Hint */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200/70">
          <div className="flex flex-wrap items-center gap-2">
            {session.role !== "DEPT_OFFICER" && (
              <select
                aria-label="Filter by department"
                value={deptFilter}
                onChange={(e) => setDeptFilter(e.target.value)}
                className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold ${controlSurface}`}
              >
                <option value="ALL">All 20 Departments</option>
                {departments.map((d) => (
                  <option key={d.department_id} value={d.department_id}>
                    {d.department_id} — {d.department_name}
                  </option>
                ))}
              </select>
            )}

            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold ${controlSurface}`}
            >
              <option value="ALL">Status: All</option>
              <option value="Active">Active</option>
              <option value="On Field">On Field</option>
              <option value="On Leave">On Leave</option>
              <option value="Inactive">Inactive</option>
            </select>

            <select
              aria-label="Filter by unit"
              value={unitFilter}
              onChange={(e) => setUnitFilter(e.target.value)}
              className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold ${controlSurface}`}
            >
              <option value="ALL">Unit / Team: All</option>
              {unitOptions.map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by taluka"
              value={talukaFilter}
              onChange={(e) => setTalukaFilter(e.target.value)}
              className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold ${controlSurface}`}
            >
              <option value="ALL">Taluka: All</option>
              {talukaOptions.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={handleExportCsv}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold hover:opacity-90 ${controlSurface}`}
            >
              <Download className="w-3.5 h-3.5" />
              Export
            </button>

            {viewMode === "table" && (
              <div className="relative" ref={colsRef}>
                <button
                  type="button"
                  onClick={() => setColsMenuOpen((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold ${controlSurface}`}
                >
                  <Columns3 className="w-3.5 h-3.5" />
                  Columns
                </button>
                {colsMenuOpen && (
                  <div className={`absolute left-0 mt-1.5 w-48 rounded-lg border shadow-lg p-2 z-30 space-y-1 text-xs ${cardSurface}`}>
                    {(
                      [
                        ["unit", "Unit / Contact"],
                        ["status", "Status"],
                        ["verification", "Performance & Progress"],
                        ["email", "Full Email Column"],
                        ["mobile", "Separate Mobile Column"],
                        ["joined", "Joined Date"],
                      ] as Array<[ColumnKey, string]>
                    ).map(([key, label]) => (
                      <label key={key} className="flex items-center gap-2 px-1.5 py-1 rounded hover:bg-slate-100/60 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={visibleCols[key]}
                          onChange={(e) =>
                            setVisibleCols((prev) => ({ ...prev, [key]: e.target.checked }))
                          }
                        />
                        <span>{label}</span>
                      </label>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          <span className={`text-[11px] ${mutedText}`}>
            Click <strong>View Work</strong> to inspect solved &amp; pending complaints
          </span>
        </div>
      </div>

      {viewMode === "cards" ? (
        <div className="p-5">
          {loading ? (
            <div className={`py-12 text-center text-xs ${mutedText}`}>
              Loading department staff performance...
            </div>
          ) : filtered.length === 0 ? (
            <div className={`py-12 text-center text-xs ${mutedText}`}>
              No staff records match your current search or filter.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filtered.map((m) => {
                const solved = m.solved_count ?? 0;
                const pending = m.pending_count ?? 0;
                const overdue = m.overdue_count ?? 0;
                const totalAssigned = m.total_assigned ?? (solved + pending);
                const pct = m.solve_rate_pct ?? (totalAssigned > 0 ? Math.round((solved / totalAssigned) * 100) : 0);
                const initials = m.full_name
                  .split(/\s+/)
                  .filter(Boolean)
                  .slice(0, 2)
                  .map((p) => p[0]?.toUpperCase() ?? "")
                  .join("");
                const statusBadgeCls =
                  m.status === "Active"
                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                    : m.status === "On Field"
                      ? "bg-blue-50 text-blue-700 border-blue-200"
                      : m.status === "On Leave"
                        ? "bg-amber-50 text-amber-800 border-amber-200"
                        : "bg-slate-100 text-slate-600 border-slate-200";
                const dotCls =
                  m.status === "Active"
                    ? "bg-emerald-500"
                    : m.status === "On Field"
                      ? "bg-blue-500"
                      : m.status === "On Leave"
                        ? "bg-amber-500"
                        : "bg-slate-400";

                return (
                  <div
                    key={m.staff_id}
                    className={`rounded-2xl border p-4 space-y-3.5 transition relative ${
                      isDark
                        ? "bg-slate-900/80 border-slate-800 hover:border-slate-700"
                        : "bg-white border-slate-200 hover:border-[#2563EB]/40 shadow-2xs"
                    }`}
                  >
                    {/* Card Header */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-xl bg-[#142B4A] text-white font-bold text-xs flex items-center justify-center shrink-0">
                          {initials || "ST"}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <h3 className="text-sm font-bold truncate">{m.full_name}</h3>
                            {m.is_team_lead && (
                              <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                                LEAD
                              </span>
                            )}
                            {m.joined_date.startsWith("18/12") && (
                              <span className="px-1.5 py-0.5 rounded bg-teal-100 text-teal-800 text-[10px] font-bold">
                                NEW
                              </span>
                            )}
                          </div>
                          <div className={`text-xs mt-0.5 ${mutedText}`}>
                            <span className="font-mono font-semibold text-[#2563EB]">{m.staff_id}</span> • {m.designation}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0" data-row-menu>
                        <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border ${statusBadgeCls}`}>
                          <span className={`w-1.5 h-1.5 rounded-full ${dotCls}`} />
                          {m.status}
                        </span>
                        <div className="relative">
                          <button
                            type="button"
                            aria-label={`Actions for ${m.full_name}`}
                            onClick={() =>
                              setOpenRowMenuId((cur) => (cur === m.staff_id ? null : m.staff_id))
                            }
                            className={`p-1.5 rounded-lg transition ${isDark ? "hover:bg-slate-800 text-slate-300" : "hover:bg-slate-100 text-[#64748B]"}`}
                          >
                            <MoreVertical className="w-4 h-4" />
                          </button>
                          {openRowMenuId === m.staff_id && (
                            <div className={`absolute right-0 mt-1 w-48 rounded-lg border shadow-xl py-1.5 z-40 text-left text-xs ${cardSurface}`}>
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenRowMenuId(null);
                                  setComplaintTab("ALL");
                                  setInspectedStaffId(m.staff_id);
                                }}
                                className="w-full px-3 py-1.5 text-left font-semibold text-[#2563EB] hover:bg-blue-50"
                              >
                                View Complaints ({totalAssigned})
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditModal(m)}
                                className="w-full px-3 py-1.5 text-left hover:bg-blue-50 hover:text-[#142B4A]"
                              >
                                Edit Details
                              </button>
                              <div className="my-1 border-t border-slate-200/70" />
                              {(["Active", "On Field", "On Leave", "Inactive"] as const).map((st) => (
                                <button
                                  key={st}
                                  type="button"
                                  onClick={() =>
                                    updateStaffMember(
                                      m.staff_id,
                                      { status: st },
                                      `${m.full_name} marked as ${st}.`
                                    )
                                  }
                                  className={`w-full px-3 py-1.5 text-left hover:bg-slate-100/70 ${
                                    m.status === st ? "font-bold text-[#2563EB]" : ""
                                  }`}
                                >
                                  Set Status: {st}
                                </button>
                              ))}
                              <button
                                type="button"
                                onClick={() =>
                                  updateStaffMember(
                                    m.staff_id,
                                    { isTeamLead: !m.is_team_lead },
                                    `${m.full_name} team lead updated.`
                                  )
                                }
                                className="w-full px-3 py-1.5 text-left hover:bg-slate-100/70"
                              >
                                {m.is_team_lead ? "Remove Team Lead" : "Mark as Team Lead"}
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Unit, Taluka & Contact */}
                    <div className={`grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs ${mutedText}`}>
                      <div className="truncate">
                        <strong className={isDark ? "text-slate-200" : "text-[#334155]"}>{m.unit_name}</strong> • {m.assigned_taluka}
                      </div>
                      <div className="flex items-center sm:justify-end gap-3 font-mono text-[11px]">
                        <span className="inline-flex items-center gap-1">
                          <Phone className="w-3 h-3" />
                          {m.mobile_demo}
                        </span>
                      </div>
                      <div className="sm:col-span-2 flex items-center gap-1.5 text-[11px] truncate" title={m.email_demo}>
                        <Mail className="w-3 h-3 shrink-0" />
                        <span className="truncate">{m.email_demo}</span>
                      </div>
                    </div>

                    {/* Performance Stats Box */}
                    <div className={`rounded-xl border p-3 space-y-2.5 ${isDark ? "bg-slate-800/50 border-slate-700" : "bg-[#F8FAFC] border-slate-200/80"}`}>
                      <div className="grid grid-cols-3 gap-2 text-center">
                        <div className="rounded-lg bg-emerald-50 border border-emerald-200/80 py-1.5 px-2">
                          <div className="text-base font-bold text-emerald-700 tabular-nums leading-tight">{solved}</div>
                          <div className="text-[10px] font-semibold text-emerald-800 uppercase">Solved</div>
                        </div>
                        <div className="rounded-lg bg-blue-50 border border-blue-200/80 py-1.5 px-2">
                          <div className="text-base font-bold text-blue-700 tabular-nums leading-tight">{pending}</div>
                          <div className="text-[10px] font-semibold text-blue-800 uppercase">Pending</div>
                        </div>
                        <div className={`rounded-lg border py-1.5 px-2 ${overdue > 0 ? "bg-rose-50 border-rose-200/80" : "bg-white border-slate-200"}`}>
                          <div className={`text-base font-bold tabular-nums leading-tight ${overdue > 0 ? "text-rose-700" : "text-slate-600"}`}>{overdue}</div>
                          <div className={`text-[10px] font-semibold uppercase ${overdue > 0 ? "text-rose-800" : "text-slate-500"}`}>Overdue</div>
                        </div>
                      </div>

                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className={mutedText}>
                            Completion ({solved} of {totalAssigned} cases)
                          </span>
                          <span className="font-bold tabular-nums">{pct}%</span>
                        </div>
                        <div className="h-2 rounded-full bg-slate-200 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all ${pct >= 70 ? "bg-emerald-600" : pct >= 40 ? "bg-blue-600" : "bg-amber-500"}`}
                            style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
                          />
                        </div>
                      </div>
                    </div>

                    {/* Footer Action */}
                    <button
                      type="button"
                      onClick={() => {
                        setComplaintTab("ALL");
                        setInspectedStaffId(m.staff_id);
                      }}
                      className="w-full h-9 rounded-xl bg-[#142B4A] hover:bg-[#1D3B63] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition"
                    >
                      <ClipboardList className="w-3.5 h-3.5" />
                      View Work &amp; Complaints ({totalAssigned})
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
      /* Crisp Zero-Overflow Table */
      <div className="overflow-x-auto">
        <table className="w-full text-xs text-left">
          <thead>
            <tr className={`border-b text-[11px] font-semibold ${isDark ? "border-slate-800 text-slate-400" : "border-slate-200 text-[#64748B]"}`}>
              <th className="py-3 pl-5 pr-3 whitespace-nowrap">
                <button
                  type="button"
                  onClick={() => {
                    if (sortField === "full_name") setSortAsc((v) => !v);
                    else {
                      setSortField("full_name");
                      setSortAsc(true);
                    }
                  }}
                  className="inline-flex items-center gap-1 hover:text-[#2563EB]"
                >
                  Staff Member
                  <ArrowUpDown className="w-3 h-3" />
                </button>
              </th>
              {visibleCols.unit && <th className="py-3 pr-3 whitespace-nowrap">Unit &amp; Contact</th>}
              {visibleCols.email && <th className="py-3 pr-3">Email</th>}
              {visibleCols.mobile && <th className="py-3 pr-3">Mobile</th>}
              {visibleCols.status && <th className="py-3 pr-3">Status</th>}
              {visibleCols.verification && <th className="py-3 pr-3 whitespace-nowrap">Complaints</th>}
              {visibleCols.verification && <th className="py-3 pr-3 whitespace-nowrap">Progress</th>}
              {visibleCols.joined && <th className="py-3 pr-3">Joined</th>}
              <th className="py-3 pr-5 text-right whitespace-nowrap">Actions</th>
            </tr>
          </thead>
          <tbody className={`divide-y ${isDark ? "divide-slate-800" : "divide-slate-100"}`}>
            {loading ? (
              <tr>
                <td colSpan={9} className={`py-10 text-center ${mutedText}`}>
                  Loading department staff directory...
                </td>
              </tr>
            ) : filtered.length > 0 ? (
              filtered.map((m) => {
                const statusBadgeCls =
                  m.status === "Active"
                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                    : m.status === "On Field"
                      ? "bg-blue-50 text-blue-700 border-blue-200"
                      : m.status === "On Leave"
                        ? "bg-amber-50 text-amber-800 border-amber-200"
                        : "bg-slate-100 text-slate-600 border-slate-200";
                const dotCls =
                  m.status === "Active"
                    ? "bg-emerald-500"
                    : m.status === "On Field"
                      ? "bg-blue-500"
                      : m.status === "On Leave"
                        ? "bg-amber-500"
                        : "bg-slate-400";

                return (
                  <tr
                    key={m.staff_id}
                    className={`transition ${isDark ? "hover:bg-slate-800/60" : "hover:bg-[#F8FAFC]"}`}
                  >
                    <td className={`${rowPad} pl-5 pr-3 min-w-[210px]`}>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-semibold text-[13px] whitespace-nowrap">{m.full_name}</span>
                        {m.is_team_lead && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                            LEAD
                          </span>
                        )}
                        {m.joined_date.startsWith("18/12") && (
                          <span className="px-1.5 py-0.5 rounded bg-teal-100 text-teal-800 text-[10px] font-bold">
                            NEW
                          </span>
                        )}
                      </div>
                      <div className={`text-[11px] mt-0.5 ${mutedText}`}>
                        <span className="font-mono font-semibold text-[#142B4A]">{m.staff_id}</span> • {m.designation} • {m.assigned_taluka}
                        {session.role !== "DEPT_OFFICER" && m.department_id ? ` • ${m.department_id}` : ""}
                      </div>
                    </td>
                    {visibleCols.unit && (
                      <td className={`${rowPad} pr-3 min-w-[165px]`}>
                        <div className="font-medium">{m.unit_name}</div>
                        <div className={`text-[11px] font-mono mt-0.5 ${mutedText}`}>
                          {m.mobile_demo}
                        </div>
                      </td>
                    )}
                    {visibleCols.email && (
                      <td className={`${rowPad} pr-3 ${mutedText}`}>{m.email_demo}</td>
                    )}
                    {visibleCols.mobile && (
                      <td className={`${rowPad} pr-3 font-mono tabular-nums`}>{m.mobile_demo}</td>
                    )}
                    {visibleCols.status && (
                      <td className={`${rowPad} pr-3 whitespace-nowrap`}>
                        <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${statusBadgeCls}`}>
                          <span className={`w-1.5 h-1.5 rounded-full ${dotCls}`} />
                          {m.status}
                        </span>
                      </td>
                    )}
                    {visibleCols.verification && (() => {
                      const solved = m.solved_count ?? 0;
                      const pending = m.pending_count ?? 0;
                      const overdue = m.overdue_count ?? 0;
                      const totalAssigned = m.total_assigned ?? (solved + pending);
                      const pct = m.solve_rate_pct ?? (totalAssigned > 0 ? Math.round((solved / totalAssigned) * 100) : 0);
                      return (
                        <>
                          <td className={`${rowPad} pr-3 whitespace-nowrap tabular-nums`}>
                            <div className="flex items-center gap-1.5">
                              <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                {solved} Solved
                              </span>
                              <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-blue-50 text-blue-700 border border-blue-200">
                                {pending} Pending
                              </span>
                              {overdue > 0 && (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-rose-50 text-rose-700 border border-rose-200">
                                  {overdue} Overdue
                                </span>
                              )}
                            </div>
                          </td>
                          <td className={`${rowPad} pr-3 whitespace-nowrap tabular-nums`}>
                            <div className="flex items-center gap-2 min-w-[84px]">
                              <div className="flex-1 h-2 rounded-full bg-slate-200/80 overflow-hidden">
                                <div
                                  className={`h-full rounded-full ${pct >= 70 ? "bg-emerald-600" : pct >= 40 ? "bg-blue-600" : "bg-amber-500"}`}
                                  style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
                                />
                              </div>
                              <span className="text-[11px] font-bold w-8 text-right">{pct}%</span>
                            </div>
                          </td>
                        </>
                      );
                    })()}
                    {visibleCols.joined && (
                      <td className={`${rowPad} pr-3 tabular-nums ${mutedText}`}>
                        {m.joined_date}
                      </td>
                    )}
                    <td className={`${rowPad} pr-5 text-right relative whitespace-nowrap`} data-row-menu>
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setComplaintTab("ALL");
                            setInspectedStaffId(m.staff_id);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#EFF6FF] hover:bg-blue-100 text-[#142B4A] border border-blue-200 text-[11px] font-semibold transition"
                        >
                          <ClipboardList className="w-3 h-3" />
                          View Work
                        </button>
                        <button
                          type="button"
                          aria-label={`Actions for ${m.full_name}`}
                          onClick={() =>
                            setOpenRowMenuId((cur) => (cur === m.staff_id ? null : m.staff_id))
                          }
                          className={`p-1.5 rounded-lg transition ${isDark ? "hover:bg-slate-700 text-slate-300" : "hover:bg-slate-100 text-[#64748B]"}`}
                        >
                          <MoreVertical className="w-4 h-4" />
                        </button>
                      </div>

                      {openRowMenuId === m.staff_id && (
                        <div className={`absolute right-5 mt-1 w-48 rounded-lg border shadow-xl py-1.5 z-40 text-left text-xs ${cardSurface}`}>
                          <button
                            type="button"
                            onClick={() => {
                              setOpenRowMenuId(null);
                              setComplaintTab("ALL");
                              setInspectedStaffId(m.staff_id);
                            }}
                            className="w-full px-3 py-1.5 text-left font-semibold text-[#2563EB] hover:bg-blue-50"
                          >
                            View Complaints ({m.total_assigned ?? 0})
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(m)}
                            className="w-full px-3 py-1.5 text-left hover:bg-blue-50 hover:text-[#142B4A]"
                          >
                            Edit Details
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              updateStaffMember(
                                m.staff_id,
                                { incrementActiveCases: 1, status: "On Field" },
                                `Assigned task to ${m.full_name} (now ${m.active_cases + 1} active).`
                              )
                            }
                            className="w-full px-3 py-1.5 text-left hover:bg-blue-50 hover:text-[#142B4A]"
                          >
                            Assign Task (+1 Case)
                          </button>
                          {m.active_cases > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                updateStaffMember(
                                  m.staff_id,
                                  { incrementActiveCases: -1 },
                                  `Marked 1 task done for ${m.full_name}.`
                                )
                              }
                              className="w-full px-3 py-1.5 text-left hover:bg-emerald-50 hover:text-emerald-800"
                            >
                              Complete 1 Task (-1 Case)
                            </button>
                          )}
                          <div className="my-1 border-t border-slate-200/70" />
                          {(["Active", "On Field", "On Leave", "Inactive"] as const).map((st) => (
                            <button
                              key={st}
                              type="button"
                              onClick={() =>
                                updateStaffMember(
                                  m.staff_id,
                                  { status: st },
                                  `${m.full_name} marked as ${st}.`
                                )
                              }
                              className={`w-full px-3 py-1.5 text-left hover:bg-slate-100/70 ${
                                m.status === st ? "font-bold text-[#2563EB]" : ""
                              }`}
                            >
                              Set Status: {st}
                            </button>
                          ))}
                          <button
                            type="button"
                            onClick={() =>
                              updateStaffMember(
                                m.staff_id,
                                { isTeamLead: !m.is_team_lead },
                                `${m.full_name} team lead updated.`
                              )
                            }
                            className="w-full px-3 py-1.5 text-left hover:bg-slate-100/70"
                          >
                            {m.is_team_lead ? "Remove Team Lead" : "Mark as Team Lead"}
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })
            ) : (
              <tr>
                <td colSpan={9} className={`py-10 text-center ${mutedText}`}>
                  No staff records match your current search or filter.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      )}

      {/* Add / Edit Staff Modal */}
      {modalMode && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/40 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => setModalMode(null)}
        >
          <form
            onSubmit={handleSaveForm}
            onClick={(e) => e.stopPropagation()}
            className={`w-full max-w-md rounded-2xl border p-5 shadow-2xl space-y-4 ${cardSurface}`}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">
                {modalMode === "add" ? "Add Field Staff Member" : `Edit ${editingStaff?.staff_id}`}
              </h3>
              <button type="button" onClick={() => setModalMode(null)} aria-label="Close modal">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              {modalMode === "add" && session.role !== "DEPT_OFFICER" && (
                <div>
                  <label className="block font-semibold mb-1">Department</label>
                  <select
                    value={formDeptId}
                    onChange={(e) => setFormDeptId(e.target.value)}
                    className={`w-full px-3 py-2 rounded-lg border ${controlSurface}`}
                  >
                    {departments.map((d) => (
                      <option key={d.department_id} value={d.department_id}>
                        {d.department_id} — {d.department_name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block font-semibold mb-1">Full Name</label>
                <input
                  required
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="e.g. Rajesh Deshmukh"
                  className={`w-full px-3 py-2 rounded-lg border ${controlSurface}`}
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-semibold mb-1">Designation</label>
                  <input
                    required
                    value={formDesignation}
                    onChange={(e) => setFormDesignation(e.target.value)}
                    className={`w-full px-3 py-2 rounded-lg border ${controlSurface}`}
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Unit / Team</label>
                  <input
                    required
                    value={formUnit}
                    onChange={(e) => setFormUnit(e.target.value)}
                    className={`w-full px-3 py-2 rounded-lg border ${controlSurface}`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block font-semibold">Official Email ID</label>
                    <button
                      type="button"
                      onClick={() => {
                        const slug = (formName || "staff")
                          .toLowerCase()
                          .replace(/[^a-z0-9]+/g, ".")
                          .replace(/^\.|\.$/g, "");
                        setFormEmail(`${slug}.${formDeptId.toLowerCase()}@nanded.samadhansetu.in`);
                      }}
                      className="text-[11px] font-semibold text-[#2563EB] hover:underline"
                    >
                      Generate
                    </button>
                  </div>
                  <input
                    required
                    type="email"
                    value={formEmail}
                    onChange={(e) => setFormEmail(e.target.value)}
                    placeholder="name.d001@nanded.samadhansetu.in"
                    className={`w-full px-3 py-2 rounded-lg border ${controlSurface}`}
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Mobile</label>
                  <input
                    required
                    value={formMobile}
                    onChange={(e) => setFormMobile(e.target.value)}
                    className={`w-full px-3 py-2 rounded-lg border ${controlSurface}`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5 items-end">
                <div>
                  <label className="block font-semibold mb-1">Assigned Taluka</label>
                  <select
                    value={formTaluka}
                    onChange={(e) => setFormTaluka(e.target.value)}
                    className={`w-full px-3 py-2 rounded-lg border ${controlSurface}`}
                  >
                    {(talukas.length > 0 ? talukas : ["Nanded", "Loha", "Kinwat", "Bhokar"]).map((tk) => (
                      <option key={tk} value={tk}>
                        {tk}
                      </option>
                    ))}
                  </select>
                </div>
                <label className="flex items-center gap-2 pb-2 font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formLead}
                    onChange={(e) => setFormLead(e.target.checked)}
                  />
                  Team Lead
                </label>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalMode(null)}
                className={`px-3.5 py-2 rounded-lg border text-xs font-semibold ${controlSurface}`}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-lg bg-[#142B4A] hover:bg-[#1D3B63] text-white text-xs font-semibold disabled:opacity-50"
              >
                {saving ? "Saving..." : modalMode === "add" ? "Add Staff" : "Save Changes"}
              </button>
            </div>
          </form>
        </div>
      )}
      {/* Staff Work & Complaints Drawer */}
      {inspectedStaff && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[1px] flex justify-end">
          <div className={`w-full max-w-2xl h-full overflow-y-auto shadow-2xl border-l flex flex-col ${cardSurface}`}>
            <div className={`px-5 py-4 border-b flex items-start justify-between gap-3 sticky top-0 z-10 ${isDark ? "bg-slate-900 border-slate-800" : "bg-white border-slate-200"}`}>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-[#142B4A] text-white">
                    {inspectedStaff.staff_id}
                  </span>
                  <span className="text-xs font-semibold text-[#2563EB]">
                    {inspectedStaff.unit_name} • {inspectedStaff.assigned_taluka}
                  </span>
                </div>
                <h3 className="text-lg font-bold mt-1">{inspectedStaff.full_name}</h3>
                <p className={`text-xs ${mutedText}`}>
                  {inspectedStaff.designation} • {inspectedStaff.email_demo}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectedStaffId(null)}
                aria-label="Close staff work drawer"
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4 flex-1">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                <div className={`rounded-xl border p-3 ${controlSurface}`}>
                  <div className={mutedText}>Total Assigned</div>
                  <div className="text-lg font-bold mt-0.5 tabular-nums">{inspectedStaff.total_assigned ?? 0}</div>
                </div>
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-emerald-900">
                  <div className="text-emerald-700 font-semibold">Solved</div>
                  <div className="text-lg font-bold mt-0.5 tabular-nums">{inspectedStaff.solved_count ?? 0}</div>
                </div>
                <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-3 text-blue-900">
                  <div className="text-blue-700 font-semibold">Pending</div>
                  <div className="text-lg font-bold mt-0.5 tabular-nums">{inspectedStaff.pending_count ?? 0}</div>
                </div>
                <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3 text-rose-900">
                  <div className="text-rose-700 font-semibold">Overdue</div>
                  <div className="text-lg font-bold mt-0.5 tabular-nums">{inspectedStaff.overdue_count ?? 0}</div>
                </div>
              </div>

              {/* Filter Tabs */}
              <div className="flex flex-wrap gap-1.5 border-b border-slate-200/70 pb-3">
                {(
                  [
                    ["ALL", `All (${inspectedStaff.total_assigned ?? 0})`],
                    ["PENDING", `Pending (${inspectedStaff.pending_count ?? 0})`],
                    ["SOLVED", `Solved (${inspectedStaff.solved_count ?? 0})`],
                    ["OVERDUE", `Overdue (${inspectedStaff.overdue_count ?? 0})`],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setComplaintTab(key)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition ${
                      complaintTab === key
                        ? "bg-[#142B4A] text-white border-[#142B4A]"
                        : `${controlSurface} hover:opacity-90`
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {inspectedComplaints.length > 0 ? (
                <div className="space-y-2.5">
                  {inspectedComplaints.map((c) => {
                    const isSolved = c.status === "Resolved" || c.status === "Closed";
                    return (
                      <div
                        key={c.grievance_id}
                        className={`rounded-xl border p-3.5 flex flex-wrap items-center justify-between gap-3 ${controlSurface}`}
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono text-xs font-bold">{c.grievance_id}</span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                                isSolved
                                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                  : c.is_overdue
                                    ? "bg-rose-50 text-rose-700 border-rose-200"
                                    : "bg-blue-50 text-blue-700 border-blue-200"
                              }`}
                            >
                              {c.status}
                            </span>
                            {c.is_overdue && !isSolved && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800">
                                SLA Overdue
                              </span>
                            )}
                            <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                              {c.priority}
                            </span>
                          </div>
                          <div className="text-xs font-semibold">{c.subcategory}</div>
                          <div className={`text-[11px] ${mutedText}`}>
                            {c.broad_location_locality}, {c.broad_location_taluka} • Filed {c.submission_date} • SLA {c.sla_days}d
                          </div>
                        </div>
                        {onOpenCase && (
                          <button
                            type="button"
                            onClick={() => {
                              setInspectedStaffId(null);
                              onOpenCase(c.grievance_id);
                            }}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#142B4A] hover:bg-[#1D3B63] text-white text-xs font-semibold shrink-0"
                          >
                            Open Case
                            <ExternalLink className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className={`py-10 text-center text-xs ${mutedText}`}>
                  No complaints match this filter for {inspectedStaff.full_name}.
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
