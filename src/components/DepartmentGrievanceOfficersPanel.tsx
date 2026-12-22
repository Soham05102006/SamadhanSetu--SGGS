"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Eye,
  MapPin,
  MoreVertical,
  RefreshCw,
  Search,
  ShieldCheck,
  UserCheck,
  UserX,
  X,
} from "lucide-react";
import type { SessionContext } from "@/lib/types";

interface ScopedGrievanceOfficer {
  user_id: string;
  email_demo: string;
  full_name: string;
  role: string;
  is_active: boolean;
  account_status: string;
  assigned_region: string;
  designation: string;
  scopedCategoryIds: string[];
  categories: Array<{
    category_id: string;
    category: string;
    subcategory: string;
    responsible_department_id: string;
  }>;
  workload: {
    total: number;
    open: number;
    resolved: number;
    overdue: number;
    resolutionRate: number;
  };
}

export function DepartmentGrievanceOfficersPanel({
  session,
  talukas,
}: {
  session: SessionContext;
  talukas: string[];
}) {
  const [officers, setOfficers] = useState<ScopedGrievanceOfficer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [regionFilter, setRegionFilter] = useState("ALL");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [menuState, setMenuState] = useState<{
    officer: ScopedGrievanceOfficer;
    anchor: { x: number; y: number };
  } | null>(null);
  const [detailOfficer, setDetailOfficer] = useState<ScopedGrievanceOfficer | null>(null);
  const [regionOfficer, setRegionOfficer] = useState<ScopedGrievanceOfficer | null>(null);
  const [nextRegion, setNextRegion] = useState("All Talukas");

  const loadOfficers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set("q", q.trim());
      if (statusFilter !== "ALL") params.set("status", statusFilter);
      const res = await fetch(`/api/staff/grievance-officers?${params.toString()}`);
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Unable to load departmental grievance officers.");
      } else {
        setOfficers(json.officers ?? []);
      }
    } catch {
      setError("Network error loading grievance officers.");
    } finally {
      setLoading(false);
    }
  }, [q, statusFilter]);

  useEffect(() => {
    void loadOfficers();
  }, [loadOfficers]);

  useEffect(() => {
    if (!menuState) return;
    const close = () => setMenuState(null);
    window.addEventListener("click", close);
    return () => window.removeEventListener("click", close);
  }, [menuState]);

  const filteredOfficers =
    regionFilter === "ALL"
      ? officers
      : officers.filter(
          (o) => (o.assigned_region || "All Talukas").toLowerCase() === regionFilter.toLowerCase()
        );

  const totalOpen = filteredOfficers.reduce((sum, o) => sum + o.workload.open, 0);
  const totalResolved = filteredOfficers.reduce((sum, o) => sum + o.workload.resolved, 0);
  const avgResolutionRate =
    filteredOfficers.length > 0
      ? Math.round(
          filteredOfficers.reduce((sum, o) => sum + o.workload.resolutionRate, 0) /
            filteredOfficers.length
        )
      : 0;

  function openMenuFromButton(
    e: React.MouseEvent<HTMLButtonElement>,
    officer: ScopedGrievanceOfficer
  ) {
    e.stopPropagation();
    if (menuState?.officer.user_id === officer.user_id) {
      setMenuState(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    setMenuState({
      officer,
      anchor: {
        x: Math.max(12, Math.min(rect.right - 210, window.innerWidth - 224)),
        y: Math.min(rect.bottom + 6, window.innerHeight - 160),
      },
    });
  }

  async function toggleStatus(officer: ScopedGrievanceOfficer) {
    setMenuState(null);
    const reason = window.prompt(
      `Enter audit reason to ${officer.is_active ? "deactivate" : "activate"} ${officer.full_name}:`
    );
    if (!reason?.trim()) return;
    setBusyId(officer.user_id);
    setMsg(null);
    try {
      const res = await fetch("/api/staff/grievance-officers", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: officer.user_id,
          isActive: !officer.is_active,
          reason: reason.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setMsg({ type: "err", text: json.error || "Failed to update officer status." });
      } else {
        setMsg({ type: "ok", text: `Updated ${officer.full_name} and recorded audit log.` });
        await loadOfficers();
      }
    } catch {
      setMsg({ type: "err", text: "Network error updating officer." });
    } finally {
      setBusyId(null);
    }
  }

  async function saveRegionUpdate(e: React.FormEvent) {
    e.preventDefault();
    if (!regionOfficer) return;
    setBusyId(regionOfficer.user_id);
    setMsg(null);
    try {
      const res = await fetch("/api/staff/grievance-officers", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: regionOfficer.user_id,
          assignedRegion: nextRegion,
          reason: `Departmental Officer updated jurisdiction to ${nextRegion}`,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setMsg({ type: "err", text: json.error || "Failed to update jurisdiction." });
      } else {
        setMsg({ type: "ok", text: `Updated jurisdiction for ${regionOfficer.full_name}.` });
        setRegionOfficer(null);
        await loadOfficers();
      }
    } catch {
      setMsg({ type: "err", text: "Network error updating jurisdiction." });
    } finally {
      setBusyId(null);
    }
  }

  const readOnly = Boolean(session.isSupervisory && session.readOnly);

  return (
    <div className="space-y-4">
      {/* Summary KPIs matching Admin Portal */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white rounded-lg border border-slate-200 p-4">
          <div className="text-[11px] font-semibold uppercase text-[#64748B]">
            Department Grievance Officers
          </div>
          <div className="text-2xl font-bold text-[#142B4A] mt-1 tabular-nums">
            {filteredOfficers.length}
          </div>
          <div className="text-[11px] text-[#64748B] mt-0.5">
            {filteredOfficers.filter((o) => o.is_active).length} active in {session.departmentIds?.join(", ") || "Dept"}
          </div>
        </div>
        <div className="bg-white rounded-lg border border-slate-200 p-4">
          <div className="text-[11px] font-semibold uppercase text-sky-800">Scoped Open</div>
          <div className="text-2xl font-bold text-[#172033] mt-1 tabular-nums">{totalOpen}</div>
          <div className="text-[11px] text-[#64748B] mt-0.5">Active cases in officer scope</div>
        </div>
        <div className="bg-white rounded-lg border border-emerald-200 p-4">
          <div className="text-[11px] font-semibold uppercase text-emerald-800">Scoped Resolved</div>
          <div className="text-2xl font-bold text-emerald-900 mt-1 tabular-nums">{totalResolved}</div>
          <div className="text-[11px] text-[#64748B] mt-0.5">Completed across roster</div>
        </div>
        <div className="bg-white rounded-lg border border-slate-200 p-4">
          <div className="text-[11px] font-semibold uppercase text-[#142B4A]">Avg Resolution Rate</div>
          <div className="text-2xl font-bold text-[#142B4A] mt-1 tabular-nums">
            {avgResolutionRate}%
          </div>
          <div className="text-[11px] text-[#64748B] mt-0.5">Department category performance</div>
        </div>
      </div>

      {/* Filters & Search Bar matching Admin Portal */}
      <div className="bg-white rounded-lg border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative flex items-center w-full sm:w-auto sm:min-w-[210px] sm:flex-1 sm:max-w-xs">
            <Search className="w-4 h-4 text-[#64748B] absolute left-3 pointer-events-none" />
            <input
              type="text"
              aria-label="Search grievance officers"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search name, ID, category..."
              className="h-9 w-full pl-9 pr-3 rounded-md border border-slate-200 bg-[#F8FAFC] text-[13px]"
            />
          </div>

          <select
            aria-label="Filter officer status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-9 rounded-md border border-slate-200 bg-[#F8FAFC] px-2.5 text-[13px]"
          >
            <option value="ALL">All Statuses</option>
            <option value="Active">Active Only</option>
            <option value="Inactive">Inactive</option>
          </select>

          <select
            aria-label="Filter by region"
            value={regionFilter}
            onChange={(e) => setRegionFilter(e.target.value)}
            className="h-9 rounded-md border border-slate-200 bg-[#F8FAFC] px-2.5 text-[13px]"
          >
            <option value="ALL">All Regions / Talukas</option>
            <option value="All Talukas">All Talukas</option>
            {talukas.map((tk) => (
              <option key={tk} value={tk}>
                {tk}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={() => void loadOfficers()}
          className="h-9 px-3 rounded-md border border-slate-200 bg-[#F8FAFC] text-xs font-semibold text-[#142B4A] hover:bg-slate-100 inline-flex items-center gap-1.5"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      {msg && (
        <div
          className={`px-4 py-2.5 rounded-lg border text-xs font-semibold flex items-center gap-2 ${
            msg.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : "bg-rose-50 border-rose-200 text-rose-900"
          }`}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          {msg.text}
        </div>
      )}

      {/* Clean Admin-Style Officer Table */}
      {error ? (
        <div className="bg-rose-50 border border-rose-200 rounded-lg p-4 text-xs text-rose-800">
          {error}
        </div>
      ) : loading ? (
        <div className="bg-white rounded-lg border border-slate-200 p-8 text-center text-sm text-[#64748B]">
          Loading departmental grievance officers...
        </div>
      ) : filteredOfficers.length === 0 ? (
        <div className="bg-white rounded-lg border border-slate-200 p-8 text-center text-xs text-[#64748B]">
          {q.trim() || statusFilter !== "ALL" || regionFilter !== "ALL"
            ? "No Grievance Officers matched your current search or status filters."
            : "No Grievance Officers are currently assigned to your department."}
        </div>
      ) : (
        <div className="bg-white rounded-lg border border-slate-200 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8FAFC] text-[#64748B] border-b border-slate-200">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Officer</th>
                  <th className="px-3 py-2.5 font-semibold hidden md:table-cell">
                    Assigned Categories &amp; Region
                  </th>
                  <th className="px-3 py-2.5 font-semibold text-right">Total</th>
                  <th className="px-3 py-2.5 font-semibold text-right hidden sm:table-cell">Open</th>
                  <th className="px-3 py-2.5 font-semibold text-right hidden lg:table-cell">
                    Resolved
                  </th>
                  <th className="px-3 py-2.5 font-semibold text-right hidden lg:table-cell">
                    Overdue
                  </th>
                  <th className="px-3 py-2.5 font-semibold text-right hidden sm:table-cell">
                    Res. Rate
                  </th>
                  <th className="px-3 py-2.5 font-semibold">Status</th>
                  <th className="px-3 py-2.5 font-semibold text-right w-14">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredOfficers.map((o) => (
                  <tr key={o.user_id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-[#172033] flex items-center gap-1.5">
                        <ShieldCheck className="w-3.5 h-3.5 text-[#2563EB] shrink-0" />
                        <span>{o.full_name}</span>
                      </div>
                      <div className="text-[11px] text-[#64748B] truncate max-w-[220px]">
                        {o.user_id} • {o.email_demo}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 hidden md:table-cell max-w-[260px]">
                      <div
                        className="font-medium text-[#142B4A] truncate"
                        title={o.categories.map((c) => `${c.category_id}: ${c.category}`).join(", ")}
                      >
                        {o.categories.length > 0
                          ? o.categories
                              .slice(0, 2)
                              .map((c) => `${c.category_id}: ${c.category}`)
                              .join(" • ") +
                            (o.categories.length > 2 ? ` (+${o.categories.length - 2})` : "")
                          : "No assigned category"}
                      </div>
                      <div className="text-[11px] text-[#64748B] truncate">
                        Region: {o.assigned_region || "All Talukas"}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-right font-semibold tabular-nums">
                      {o.workload.total}
                    </td>
                    <td className="px-3 py-2.5 text-right font-semibold text-amber-900 tabular-nums hidden sm:table-cell">
                      {o.workload.open}
                    </td>
                    <td className="px-3 py-2.5 text-right font-semibold text-emerald-800 tabular-nums hidden lg:table-cell">
                      {o.workload.resolved}
                    </td>
                    <td className="px-3 py-2.5 text-right font-semibold text-rose-700 tabular-nums hidden lg:table-cell">
                      {o.workload.overdue}
                    </td>
                    <td className="px-3 py-2.5 text-right font-semibold text-[#142B4A] tabular-nums hidden sm:table-cell">
                      {o.workload.resolutionRate}%
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                          o.is_active
                            ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                            : "bg-slate-100 text-slate-600 border border-slate-200"
                        }`}
                      >
                        {o.account_status}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        aria-label={`Actions for ${o.full_name}`}
                        disabled={busyId === o.user_id}
                        onClick={(e) => openMenuFromButton(e, o)}
                        className="h-7 w-7 inline-flex items-center justify-center rounded-md border border-slate-200 bg-white text-[#142B4A] hover:bg-slate-100 disabled:opacity-40"
                      >
                        <MoreVertical className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Three-dot action popover */}
      {menuState && (
        <div
          style={{ top: menuState.anchor.y, left: menuState.anchor.x }}
          onClick={(e) => e.stopPropagation()}
          className="fixed z-50 w-52 rounded-lg border border-slate-200 bg-white shadow-lg py-1 text-xs"
        >
          <button
            type="button"
            onClick={() => {
              setDetailOfficer(menuState.officer);
              setMenuState(null);
            }}
            className="w-full px-3 py-2 text-left hover:bg-slate-50 flex items-center gap-2 text-[#172033] font-medium"
          >
            <Eye className="w-3.5 h-3.5 text-[#2563EB]" />
            View Officer Details
          </button>
          {!readOnly && (
            <>
              <button
                type="button"
                onClick={() => {
                  setRegionOfficer(menuState.officer);
                  setNextRegion(menuState.officer.assigned_region || "All Talukas");
                  setMenuState(null);
                }}
                className="w-full px-3 py-2 text-left hover:bg-slate-50 flex items-center gap-2 text-[#172033] font-medium"
              >
                <MapPin className="w-3.5 h-3.5 text-[#142B4A]" />
                Edit Region Assignment
              </button>
              <button
                type="button"
                onClick={() => void toggleStatus(menuState.officer)}
                className={`w-full px-3 py-2 text-left hover:bg-slate-50 flex items-center gap-2 font-medium ${
                  menuState.officer.is_active ? "text-amber-800" : "text-emerald-800"
                }`}
              >
                {menuState.officer.is_active ? (
                  <UserX className="w-3.5 h-3.5" />
                ) : (
                  <UserCheck className="w-3.5 h-3.5" />
                )}
                {menuState.officer.is_active ? "Deactivate Officer" : "Activate Officer"}
              </button>
            </>
          )}
        </div>
      )}

      {/* Compact View Details Modal (No Communication/Assignment History) */}
      {detailOfficer && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 max-w-lg w-full p-5 space-y-4 text-xs shadow-xl">
            <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-bold text-[#142B4A]">{detailOfficer.full_name}</h3>
                <div className="text-[11px] text-[#64748B]">
                  {detailOfficer.user_id} • {detailOfficer.designation} • {detailOfficer.email_demo}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDetailOfficer(null)}
                className="p-1 rounded-md text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
              <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                <div className="text-[10px] font-semibold text-[#64748B] uppercase">Total</div>
                <div className="text-base font-bold text-[#142B4A]">{detailOfficer.workload.total}</div>
              </div>
              <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200">
                <div className="text-[10px] font-semibold text-amber-800 uppercase">Open</div>
                <div className="text-base font-bold text-amber-900">{detailOfficer.workload.open}</div>
              </div>
              <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200">
                <div className="text-[10px] font-semibold text-emerald-800 uppercase">Resolved</div>
                <div className="text-base font-bold text-emerald-900">
                  {detailOfficer.workload.resolved}
                </div>
              </div>
              <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200">
                <div className="text-[10px] font-semibold text-rose-800 uppercase">Overdue</div>
                <div className="text-base font-bold text-rose-900">{detailOfficer.workload.overdue}</div>
              </div>
            </div>

            <div>
              <div className="font-semibold text-[#142B4A] mb-1.5">
                Assigned Grievance Categories ({detailOfficer.categories.length})
              </div>
              <div className="flex flex-wrap gap-1.5">
                {detailOfficer.categories.map((c) => (
                  <span
                    key={c.category_id}
                    className="px-2 py-1 rounded-md bg-blue-50 text-blue-900 border border-blue-200 text-[11px] font-medium"
                  >
                    {c.category_id}: {c.category} — {c.subcategory}
                  </span>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-[11px] text-[#64748B]">
              <span>Jurisdiction: {detailOfficer.assigned_region || "All Talukas"}</span>
              <span>Resolution Rate: {detailOfficer.workload.resolutionRate}%</span>
            </div>
          </div>
        </div>
      )}

      {/* Edit Region Modal */}
      {regionOfficer && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <form
            onSubmit={saveRegionUpdate}
            className="bg-white rounded-xl border border-slate-200 max-w-sm w-full p-5 space-y-4 text-xs shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <h3 className="text-sm font-bold text-[#142B4A]">Edit Jurisdiction</h3>
              <button
                type="button"
                onClick={() => setRegionOfficer(null)}
                className="p-1 rounded-md text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <div className="text-[#64748B] mb-2">
                Officer: <strong className="text-[#142B4A]">{regionOfficer.full_name}</strong>
              </div>
              <label className="block font-semibold text-[#172033] mb-1">
                Assigned Region / Taluka
              </label>
              <select
                aria-label="Select region"
                value={nextRegion}
                onChange={(e) => setNextRegion(e.target.value)}
                className="w-full h-9 rounded-md border border-slate-200 bg-slate-50 px-2.5"
              >
                <option value="All Talukas">All Talukas</option>
                {talukas.map((tk) => (
                  <option key={tk} value={tk}>
                    {tk}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRegionOfficer(null)}
                className="h-8 px-3 rounded-md border border-slate-200 font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyId === regionOfficer.user_id}
                className="h-8 px-3.5 rounded-md bg-[#142B4A] text-white font-semibold"
              >
                Save Region
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
