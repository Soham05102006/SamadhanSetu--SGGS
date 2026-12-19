"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUpDown,
  Columns3,
  Download,
  MoreVertical,
  Plus,
  Rows3,
  Search,
  UserCheck,
  X,
} from "lucide-react";
import { useOfficerTheme } from "@/components/officer/OfficerThemeContext";
import type {
  DepartmentRecord,
  DepartmentStaffMemberRecord,
  SessionContext,
} from "@/lib/types";

interface DepartmentTeamPanelProps {
  session: SessionContext;
  departments: DepartmentRecord[];
  talukas: string[];
  initialDepartmentId?: string;
}

type ColumnKey = "email" | "mobile" | "unit" | "status" | "verification" | "joined";

export function DepartmentTeamPanel({
  session,
  departments,
  talukas,
  initialDepartmentId,
}: DepartmentTeamPanelProps) {
  const { theme, mounted } = useOfficerTheme();
  const isDark = mounted && theme === "dark";

  const [items, setItems] = useState<DepartmentStaffMemberRecord[]>([]);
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
  const [sortField, setSortField] = useState<"staff_id" | "full_name">("staff_id");
  const [sortAsc, setSortAsc] = useState(true);

  const [visibleCols, setVisibleCols] = useState<Record<ColumnKey, boolean>>({
    email: true,
    mobile: true,
    unit: true,
    status: true,
    verification: true,
    joined: true,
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
      setItems((prev) => prev.map((it) => (it.staff_id === staffId ? data.item : it)));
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

  return (
    <section className={`rounded-xl border shadow-2xs overflow-hidden ${cardSurface}`}>
      {/* Top Header */}
      <div className={`px-5 py-4 border-b flex flex-wrap items-center justify-between gap-3 ${isDark ? "border-slate-800" : "border-slate-200"}`}>
        <div>
          <h2 className="text-lg font-bold tracking-tight flex items-center gap-2">
            <UserCheck className="w-5 h-5 text-[#2563EB]" />
            Department Staff Directory
          </h2>
          <p className={`text-xs mt-0.5 ${mutedText}`}>
            {items.length} staff records under {session.role === "DEPT_OFFICER" ? (session.departmentIds?.join(", ") || "your department") : "District Departments"} • search, filter, edit, export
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
      <div className="px-5 pt-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[240px]">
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

          <button
            type="button"
            onClick={() => setDensity((d) => (d === "comfortable" ? "compact" : "comfortable"))}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-semibold transition ${controlSurface}`}
          >
            <Rows3 className="w-3.5 h-3.5" />
            {density === "comfortable" ? "Comfortable" : "Compact"}
          </button>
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
                <div className={`absolute left-0 mt-1.5 w-44 rounded-lg border shadow-lg p-2 z-30 space-y-1 text-xs ${cardSurface}`}>
                  {(
                    [
                      ["email", "Email"],
                      ["mobile", "Mobile"],
                      ["unit", "Unit / Team"],
                      ["status", "Status"],
                      ["verification", "Workload / Verified"],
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
          </div>

          <span className={`text-[11px] ${mutedText}`}>
            Use the <strong>⋮</strong> button on a row for its actions
          </span>
        </div>
      </div>

      {/* Crisp Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-xs text-left">
          <thead>
            <tr className={`border-b text-[11px] font-semibold ${isDark ? "border-slate-800 text-slate-400" : "border-slate-200 text-[#64748B]"}`}>
              <th className="py-3 pl-5 pr-3 whitespace-nowrap">
                <button
                  type="button"
                  onClick={() => {
                    if (sortField === "staff_id") setSortAsc((v) => !v);
                    else {
                      setSortField("staff_id");
                      setSortAsc(true);
                    }
                  }}
                  className="inline-flex items-center gap-1 hover:text-[#2563EB]"
                >
                  Staff Code
                  <ArrowUpDown className="w-3 h-3" />
                </button>
              </th>
              <th className="py-3 pr-3 whitespace-nowrap">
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
                  Name
                  <ArrowUpDown className="w-3 h-3" />
                </button>
              </th>
              {visibleCols.email && <th className="py-3 pr-3">Email</th>}
              {visibleCols.mobile && <th className="py-3 pr-3">Mobile</th>}
              {visibleCols.unit && <th className="py-3 pr-3">Unit / Team</th>}
              {visibleCols.status && <th className="py-3 pr-3">Status</th>}
              {visibleCols.verification && <th className="py-3 pr-3">Workload</th>}
              {visibleCols.joined && <th className="py-3 pr-3">Joined</th>}
              <th className="py-3 pr-5 text-right w-10" aria-label="Actions" />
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
                    <td className={`${rowPad} pl-5 pr-3 font-mono font-bold whitespace-nowrap ${isDark ? "text-slate-200" : "text-[#142B4A]"}`}>
                      {m.staff_id}
                    </td>
                    <td className={`${rowPad} pr-3`}>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-semibold">{m.full_name}</span>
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
                        {m.designation} • {m.assigned_taluka}
                        {session.role !== "DEPT_OFFICER" && m.department_id ? ` • ${m.department_id}` : ""}
                      </div>
                    </td>
                    {visibleCols.email && (
                      <td className={`${rowPad} pr-3 ${mutedText}`}>{m.email_demo}</td>
                    )}
                    {visibleCols.mobile && (
                      <td className={`${rowPad} pr-3 font-mono tabular-nums`}>{m.mobile_demo}</td>
                    )}
                    {visibleCols.unit && (
                      <td className={`${rowPad} pr-3`}>{m.unit_name}</td>
                    )}
                    {visibleCols.status && (
                      <td className={`${rowPad} pr-3 whitespace-nowrap`}>
                        <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${statusBadgeCls}`}>
                          <span className={`w-1.5 h-1.5 rounded-full ${dotCls}`} />
                          {m.status}
                        </span>
                      </td>
                    )}
                    {visibleCols.verification && (
                      <td className={`${rowPad} pr-3 whitespace-nowrap tabular-nums`}>
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                          {m.active_cases > 0 ? `${m.active_cases} Active` : m.verification_status}
                        </span>
                      </td>
                    )}
                    {visibleCols.joined && (
                      <td className={`${rowPad} pr-3 tabular-nums ${mutedText}`}>
                        {m.joined_date}
                      </td>
                    )}
                    <td className={`${rowPad} pr-5 text-right relative`} data-row-menu>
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

                      {openRowMenuId === m.staff_id && (
                        <div className={`absolute right-5 mt-1 w-48 rounded-lg border shadow-xl py-1.5 z-40 text-left text-xs ${cardSurface}`}>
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
    </section>
  );
}
