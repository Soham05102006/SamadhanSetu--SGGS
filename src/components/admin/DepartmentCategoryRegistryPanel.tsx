"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  ArrowUpDown,
  Building2,
  Eye,
  FolderTree,
  LayoutGrid,
  RefreshCw,
  Search,
  ShieldAlert,
  Table2,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import { DepartmentIcon, getDepartmentTheme } from "@/components/DepartmentIcon";
import { AnimatedBackground } from "@/components/core/animated-background";
import type { CategorySummary, DepartmentSummary } from "@/lib/grievance-service";

type DeptSort = "ID" | "OPEN_DESC" | "RESOLVED_DESC" | "AVG_ASC" | "CLUSTERS_DESC";
type DeptFilterMode = "ALL" | "SENSITIVE" | "CLUSTERS" | "SLA_RISK";

type CatSort = "ID" | "OPEN_DESC" | "RESOLVED_DESC" | "AVG_ASC" | "TOTAL_DESC";
type CatFilterMode = "ALL" | "SENSITIVE" | "SLA_RISK" | "CRITICAL";

interface DeptStaffMember {
  staff_id: string;
  full_name: string;
  designation: string;
  department_id: string;
  email_demo: string;
  mobile_demo: string;
  status: string;
  assigned_role: string;
  assigned_taluka: string;
  unit_name: string;
}

export function DepartmentCategoryRegistryPanel() {
  const [activeTab, setActiveTab] = useState<"departments" | "categories">("departments");
  const [departments, setDepartments] = useState<DepartmentSummary[]>([]);
  const [categories, setCategories] = useState<CategorySummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [inspectingId, setInspectingId] = useState<string | null>(null);

  // Departments state
  const [deptSearch, setDeptSearch] = useState("");
  const [deptMode, setDeptMode] = useState<DeptFilterMode>("ALL");
  const [deptSort, setDeptSort] = useState<DeptSort>("ID");
  const [deptView, setDeptView] = useState<"cards" | "table">("cards");

  // Categories state
  const [catSearch, setCatSearch] = useState("");
  const [catMode, setCatMode] = useState<CatFilterMode>("ALL");
  const [catSort, setCatSort] = useState<CatSort>("ID");
  const [catView, setCatView] = useState<"cards" | "table">("cards");

  // Department Staff modal state (Departments ONLY)
  const [staffModalDept, setStaffModalDept] = useState<DepartmentSummary | null>(null);
  const [deptStaff, setDeptStaff] = useState<DeptStaffMember[]>([]);
  const [staffLoading, setStaffLoading] = useState(false);
  const [staffError, setStaffError] = useState<string | null>(null);
  const [staffSearch, setStaffSearch] = useState("");
  const [staffStatusFilter, setStaffStatusFilter] = useState("ALL");

  const loadRegistry = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/registry");
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Unable to load Department & Category Registry.");
      } else {
        setDepartments(json.departments ?? []);
        setCategories(json.categories ?? []);
      }
    } catch {
      setError("Network error loading Department & Category Registry.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRegistry();
  }, [loadRegistry]);

  async function openDepartmentInspection(deptId: string) {
    setInspectingId(deptId);
    setError(null);
    try {
      const res = await fetch("/api/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "START_SUPERVISORY", departmentId: deptId }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || `Unable to open inspection mode for ${deptId}.`);
        return;
      }
      window.sessionStorage.setItem("ss_admin_inspection_return", "/admin/registry");
      window.location.href = `/staff?dept=${encodeURIComponent(deptId)}&returnTo=${encodeURIComponent("/admin/registry")}`;
    } catch {
      setError("Network error starting department inspection.");
    } finally {
      setInspectingId(null);
    }
  }

  async function openCategoryInspection(catId: string) {
    setInspectingId(catId);
    setError(null);
    try {
      const res = await fetch("/api/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "START_SUPERVISORY", categoryId: catId }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || `Unable to open inspection mode for ${catId}.`);
        return;
      }
      window.sessionStorage.setItem("ss_admin_inspection_return", "/admin/registry");
      window.location.href = `/staff?cat=${encodeURIComponent(catId)}&returnTo=${encodeURIComponent("/admin/registry")}`;
    } catch {
      setError("Network error starting category inspection.");
    } finally {
      setInspectingId(null);
    }
  }

  async function openDepartmentStaff(summary: DepartmentSummary) {
    setStaffModalDept(summary);
    setStaffLoading(true);
    setStaffError(null);
    setStaffSearch("");
    setStaffStatusFilter("ALL");
    try {
      const res = await fetch(
        `/api/admin/registry?action=dept-staff&departmentId=${encodeURIComponent(summary.department.department_id)}`
      );
      const json = await res.json();
      if (!res.ok) {
        setStaffError(json.error || "Unable to load department staff.");
      } else {
        setDeptStaff(json.staff ?? []);
      }
    } catch {
      setStaffError("Network error loading department staff.");
    } finally {
      setStaffLoading(false);
    }
  }

  const deptTotals = useMemo(() => {
    return departments.reduce(
      (acc, s) => {
        acc.total += s.total;
        acc.open += s.openCount;
        acc.resolved += s.resolvedCount;
        acc.sensitiveDepts += s.hasSensitivePolicy ? 1 : 0;
        acc.clusterDepts += s.activeIncidentCount > 0 ? 1 : 0;
        acc.riskDepts += s.highSlaRiskCount > 0 ? 1 : 0;
        return acc;
      },
      { total: 0, open: 0, resolved: 0, sensitiveDepts: 0, clusterDepts: 0, riskDepts: 0 }
    );
  }, [departments]);

  const filteredDepts = useMemo(() => {
    const q = deptSearch.trim().toLowerCase();
    const list = departments.filter((item) => {
      const matchesText =
        !q ||
        item.department.department_id.toLowerCase().includes(q) ||
        item.department.department_name.toLowerCase().includes(q) ||
        item.department.service_scope.toLowerCase().includes(q);
      if (!matchesText) return false;
      if (deptMode === "SENSITIVE") return item.hasSensitivePolicy;
      if (deptMode === "CLUSTERS") return item.activeIncidentCount > 0;
      if (deptMode === "SLA_RISK") return item.highSlaRiskCount > 0;
      return true;
    });

    return [...list].sort((a, b) => {
      if (deptSort === "OPEN_DESC") return b.openCount - a.openCount;
      if (deptSort === "RESOLVED_DESC") return b.resolvedCount - a.resolvedCount;
      if (deptSort === "AVG_ASC") return a.avgResolutionDays - b.avgResolutionDays;
      if (deptSort === "CLUSTERS_DESC") {
        return b.activeIncidentCount - a.activeIncidentCount || b.openCount - a.openCount;
      }
      return a.department.department_id.localeCompare(b.department.department_id);
    });
  }, [departments, deptSearch, deptMode, deptSort]);

  const catTotals = useMemo(() => {
    return categories.reduce(
      (acc, c) => {
        acc.total += c.total;
        acc.open += c.openCount;
        acc.resolved += c.resolvedCount;
        acc.sensitiveCats += c.category.sensitive || c.sensitiveCount > 0 ? 1 : 0;
        acc.riskCats += c.highSlaRiskCount > 0 ? 1 : 0;
        acc.criticalCats += c.criticalCount > 0 ? 1 : 0;
        return acc;
      },
      { total: 0, open: 0, resolved: 0, sensitiveCats: 0, riskCats: 0, criticalCats: 0 }
    );
  }, [categories]);

  const filteredCats = useMemo(() => {
    const q = catSearch.trim().toLowerCase();
    const list = categories.filter((item) => {
      const c = item.category;
      const matchesText =
        !q ||
        c.category_id.toLowerCase().includes(q) ||
        c.category.toLowerCase().includes(q) ||
        c.subcategory.toLowerCase().includes(q) ||
        c.policy_note.toLowerCase().includes(q) ||
        c.responsible_department_id.toLowerCase().includes(q) ||
        item.departmentName.toLowerCase().includes(q);
      if (!matchesText) return false;
      if (catMode === "SENSITIVE") return c.sensitive || item.sensitiveCount > 0;
      if (catMode === "SLA_RISK") return item.highSlaRiskCount > 0;
      if (catMode === "CRITICAL") return item.criticalCount > 0;
      return true;
    });

    return [...list].sort((a, b) => {
      if (catSort === "OPEN_DESC") return b.openCount - a.openCount;
      if (catSort === "RESOLVED_DESC") return b.resolvedCount - a.resolvedCount;
      if (catSort === "TOTAL_DESC") return b.total - a.total;
      if (catSort === "AVG_ASC") return a.avgResolutionDays - b.avgResolutionDays;
      return a.category.category_id.localeCompare(b.category.category_id);
    });
  }, [categories, catSearch, catMode, catSort]);

  const filteredStaff = useMemo(() => {
    const q = staffSearch.trim().toLowerCase();
    return deptStaff.filter((s) => {
      if (staffStatusFilter !== "ALL" && s.status !== staffStatusFilter) return false;
      if (!q) return true;
      return (
        s.full_name.toLowerCase().includes(q) ||
        s.staff_id.toLowerCase().includes(q) ||
        s.designation.toLowerCase().includes(q) ||
        s.email_demo.toLowerCase().includes(q) ||
        s.assigned_taluka.toLowerCase().includes(q)
      );
    });
  }, [deptStaff, staffSearch, staffStatusFilter]);

  return (
    <div className="space-y-4">
      {/* Segmented Registry Navigation */}
      <div className="bg-white rounded-xl border border-[#E2E8F0] p-4 flex flex-wrap items-center justify-between gap-3 shadow-2xs">
        <AnimatedBackground
          value={activeTab}
          onValueChange={(id) => {
            if (id) setActiveTab(id as "departments" | "categories");
          }}
          className="rounded-lg bg-[#142B4A] shadow-xs"
          transition={{ type: "spring", bounce: 0.2, duration: 0.3 }}
          wrapperClassName="relative flex flex-wrap items-center gap-2"
        >
          <button
            type="button"
            data-id="departments"
            className={`h-9 inline-flex items-center gap-2 px-4 rounded-lg text-xs font-semibold transition-colors duration-300 cursor-pointer ${
              activeTab === "departments"
                ? "text-white"
                : "text-[#142B4A] border border-[#E2E8F0] hover:bg-slate-100/60"
            }`}
          >
            <Building2 className="w-3.5 h-3.5" />
            Departments ({departments.length})
          </button>
          <button
            type="button"
            data-id="categories"
            className={`h-9 inline-flex items-center gap-2 px-4 rounded-lg text-xs font-semibold transition-colors duration-300 cursor-pointer ${
              activeTab === "categories"
                ? "text-white"
                : "text-[#142B4A] border border-[#E2E8F0] hover:bg-slate-100/60"
            }`}
          >
            <FolderTree className="w-3.5 h-3.5" />
            Grievance Categories ({categories.length})
          </button>
        </AnimatedBackground>

        <button
          type="button"
          onClick={() => void loadRegistry()}
          className="h-9 px-3 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-xs font-semibold text-[#142B4A] hover:bg-slate-100 inline-flex items-center gap-1.5"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh Registry
        </button>
      </div>

      {error && (
        <div className="bg-rose-50 border border-rose-200 rounded-xl px-4 py-3 text-xs font-semibold text-rose-800">
          {error}
        </div>
      )}

      {loading ? (
        <div className="bg-white rounded-xl border border-[#E2E8F0] p-10 text-center text-sm text-[#64748B]">
          Loading Department &amp; Category Registry...
        </div>
      ) : activeTab === "departments" ? (
        <div className="space-y-4">
          {/* Summary Strip */}
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs bg-white rounded-xl border border-[#E2E8F0] px-4 py-2.5 shadow-2xs tabular-nums">
            <div className="flex flex-wrap items-center gap-x-6 gap-y-1.5 text-[#475569]">
              <span>
                <strong className="text-[#172033] font-bold">{departments.length}</strong> Departments
              </span>
              <span>
                <strong className="text-[#172033] font-bold">{deptTotals.total}</strong> Total Cases
              </span>
              <span>
                <strong className="text-amber-700 font-bold">{deptTotals.open}</strong> Open Queue
              </span>
              <span>
                <strong className="text-emerald-700 font-bold">{deptTotals.resolved}</strong> Resolved
              </span>
            </div>
            <span className="text-[11px] text-[#64748B]">
              Showing {filteredDepts.length} of {departments.length} departments
            </span>
          </div>

          {/* Search & Filter Toolbar */}
          <div className="bg-white rounded-2xl border border-[#E2E8F0] p-3.5 shadow-2xs flex flex-wrap items-center justify-between gap-3">
            <div className="relative w-full sm:w-auto sm:flex-1 sm:min-w-[220px]">
              <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={deptSearch}
                onChange={(e) => setDeptSearch(e.target.value)}
                placeholder="Search department name, ID (D001), or service..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-xs sm:text-sm text-[#172033] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#142B4A]/25"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: "ALL", label: `All (${departments.length})` },
                  { id: "CLUSTERS", label: `Active Clusters (${deptTotals.clusterDepts})` },
                  { id: "SENSITIVE", label: `Sensitive (${deptTotals.sensitiveDepts})` },
                  ...(deptTotals.riskDepts > 0
                    ? [{ id: "SLA_RISK" as const, label: `SLA Risk (${deptTotals.riskDepts})` }]
                    : []),
                ] as const
              ).map((btn) => (
                <button
                  key={btn.id}
                  type="button"
                  onClick={() => setDeptMode(btn.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                    deptMode === btn.id
                      ? "bg-[#142B4A] text-white"
                      : "bg-[#F8FAFC] text-[#334155] hover:bg-[#E2E8F0]"
                  }`}
                >
                  {btn.label}
                </button>
              ))}

              <label className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-xs font-semibold text-[#334155]">
                <ArrowUpDown className="w-3.5 h-3.5 text-[#64748B]" />
                <select
                  aria-label="Sort departments"
                  value={deptSort}
                  onChange={(e) => setDeptSort(e.target.value as DeptSort)}
                  className="bg-transparent focus:outline-none"
                >
                  <option value="ID">ID (D001–D020)</option>
                  <option value="OPEN_DESC">Most Open</option>
                  <option value="CLUSTERS_DESC">Most Clusters</option>
                  <option value="RESOLVED_DESC">Most Resolved</option>
                  <option value="AVG_ASC">Fastest Avg Days</option>
                </select>
              </label>

              <div className="inline-flex rounded-lg bg-[#F8FAFC] p-0.5 border border-[#E2E8F0]">
                <button
                  type="button"
                  onClick={() => setDeptView("cards")}
                  aria-label="Card Grid View"
                  className={`p-1.5 rounded-md transition ${
                    deptView === "cards" ? "bg-white text-[#142B4A] shadow-sm" : "text-[#64748B]"
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setDeptView("table")}
                  aria-label="Table Scorecard View"
                  className={`p-1.5 rounded-md transition ${
                    deptView === "table" ? "bg-white text-[#142B4A] shadow-sm" : "text-[#64748B]"
                  }`}
                >
                  <Table2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          {deptView === "cards" ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 items-stretch">
              {filteredDepts.map((item) => {
                const d = item.department;
                const theme = getDepartmentTheme(d.department_id);
                return (
                  <article
                    key={d.department_id}
                    className="group h-full bg-white rounded-2xl border border-[#E2E8F0] p-5 shadow-2xs hover:border-[#142B4A]/60 hover:shadow-md transition-all flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-3 min-w-0">
                          <span
                            className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${theme.iconBox}`}
                          >
                            <DepartmentIcon id={d.department_id} className="w-5 h-5" />
                          </span>
                          <div className="min-w-0">
                            <div className="text-[11px] font-mono font-bold text-[#64748B]">
                              {d.department_id}
                            </div>
                            <h2 className="font-bold text-[15px] text-[#172033] leading-snug truncate">
                              {d.department_name}
                            </h2>
                          </div>
                        </div>

                        {item.hasSensitivePolicy ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-50 text-rose-700 border border-rose-200 shrink-0">
                            <ShieldAlert className="w-3 h-3" />
                            Sensitive
                          </span>
                        ) : item.highSlaRiskCount > 0 ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 shrink-0">
                            {item.highSlaRiskCount} SLA Risk
                          </span>
                        ) : null}
                      </div>

                      <p className="text-xs text-[#475569] line-clamp-2 leading-relaxed">
                        {d.service_scope}
                      </p>
                    </div>

                    <div className="space-y-3">
                      <div className="grid grid-cols-3 gap-2 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] px-3 py-2.5 text-center tabular-nums">
                        <div>
                          <div className="text-sm font-bold text-amber-700">{item.openCount}</div>
                          <div className="text-[10px] font-medium text-[#64748B]">Open</div>
                        </div>
                        <div className="border-x border-[#E2E8F0]">
                          <div className="text-sm font-bold text-emerald-700">{item.resolvedCount}</div>
                          <div className="text-[10px] font-medium text-[#64748B]">Resolved</div>
                        </div>
                        <div>
                          <div className="text-sm font-bold text-[#172033]">
                            {item.avgResolutionDays}d
                          </div>
                          <div className="text-[10px] font-medium text-[#64748B]">Avg Time</div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-1">
                        <div className="text-[11px] text-[#64748B] flex items-center gap-1.5 truncate">
                          <span>{item.categoriesCount} services</span>
                          {item.activeIncidentCount > 0 && (
                            <span className="text-amber-700 font-semibold">
                              • {item.activeIncidentCount} clusters
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => void openDepartmentStaff(item)}
                            className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-[#475569] hover:text-[#142B4A] hover:bg-[#F8FAFC] border border-transparent hover:border-[#E2E8F0] transition inline-flex items-center gap-1"
                          >
                            <Users className="w-3.5 h-3.5" />
                            Staff
                          </button>
                          <button
                            type="button"
                            disabled={inspectingId === d.department_id}
                            onClick={() => void openDepartmentInspection(d.department_id)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#EFF6FF] text-[#142B4A] group-hover:bg-[#142B4A] group-hover:text-white text-xs font-semibold transition disabled:opacity-50"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            {inspectingId === d.department_id ? "Opening..." : "Inspect"}
                            <ArrowRight className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="bg-white rounded-2xl border border-[#E2E8F0] p-5 shadow-2xs overflow-x-auto">
              <table className="w-full text-xs text-left tabular-nums">
                <thead>
                  <tr className="border-b border-[#E2E8F0] text-[#64748B] uppercase text-[11px]">
                    <th className="py-2.5 pr-3">Department</th>
                    <th className="py-2.5 pr-3 text-right">Services</th>
                    <th className="py-2.5 pr-3 text-right">Open</th>
                    <th className="py-2.5 pr-3 text-right">Resolved</th>
                    <th className="py-2.5 pr-3 text-right">Avg Days</th>
                    <th className="py-2.5 pr-3 text-right">Clusters</th>
                    <th className="py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {filteredDepts.map((item) => {
                    const d = item.department;
                    const theme = getDepartmentTheme(d.department_id);
                    return (
                      <tr key={d.department_id} className="hover:bg-[#F8FAFC] transition">
                        <td className="py-3 pr-3">
                          <div className="flex items-center gap-2.5">
                            <span
                              className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 ${theme.iconBox}`}
                            >
                              <DepartmentIcon id={d.department_id} className="w-4 h-4" />
                            </span>
                            <div>
                              <div className="font-bold text-[#172033] flex items-center gap-1.5">
                                <span className="font-mono text-[#64748B]">{d.department_id}</span>
                                <span>{d.department_name}</span>
                              </div>
                              <div className="text-[11px] text-[#64748B] line-clamp-1">
                                {d.service_scope}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 pr-3 text-right">{item.categoriesCount}</td>
                        <td className="py-3 pr-3 text-right font-bold text-amber-700">
                          {item.openCount}
                        </td>
                        <td className="py-3 pr-3 text-right font-bold text-emerald-700">
                          {item.resolvedCount}
                        </td>
                        <td className="py-3 pr-3 text-right font-semibold">
                          {item.avgResolutionDays}d
                        </td>
                        <td className="py-3 pr-3 text-right text-amber-700 font-semibold">
                          {item.activeIncidentCount}
                        </td>
                        <td className="py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => void openDepartmentStaff(item)}
                              className="px-2.5 py-1.5 rounded-lg text-[#475569] hover:bg-slate-100 font-semibold"
                            >
                              Staff
                            </button>
                            <button
                              type="button"
                              onClick={() => void openDepartmentInspection(d.department_id)}
                              className="px-2.5 py-1.5 rounded-lg bg-[#EFF6FF] hover:bg-[#142B4A] text-[#142B4A] hover:text-white font-semibold transition"
                            >
                              Open / Inspect
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {/* Categories Summary Strip */}
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs bg-white rounded-xl border border-[#E2E8F0] px-4 py-2.5 shadow-2xs tabular-nums">
            <div className="flex flex-wrap items-center gap-x-6 gap-y-1.5 text-[#475569]">
              <span>
                <strong className="text-[#172033] font-bold">{categories.length}</strong> Grievance Categories
              </span>
              <span>
                <strong className="text-[#172033] font-bold">{catTotals.total}</strong> Total Cases
              </span>
              <span>
                <strong className="text-amber-700 font-bold">{catTotals.open}</strong> Open Queue
              </span>
              <span>
                <strong className="text-emerald-700 font-bold">{catTotals.resolved}</strong> Resolved
              </span>
            </div>
            <span className="text-[11px] text-[#64748B]">
              Showing {filteredCats.length} of {categories.length} categories
            </span>
          </div>

          {/* Categories Search & Filter Toolbar */}
          <div className="bg-white rounded-2xl border border-[#E2E8F0] p-3.5 shadow-2xs flex flex-wrap items-center justify-between gap-3">
            <div className="relative w-full sm:w-auto sm:flex-1 sm:min-w-[220px]">
              <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={catSearch}
                onChange={(e) => setCatSearch(e.target.value)}
                placeholder="Search category name, ID (C001), keyword, or department..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-xs sm:text-sm text-[#172033] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#142B4A]/25"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: "ALL", label: `All (${categories.length})` },
                  { id: "SENSITIVE", label: `Sensitive (${catTotals.sensitiveCats})` },
                  { id: "SLA_RISK", label: `SLA Risk (${catTotals.riskCats})` },
                  { id: "CRITICAL", label: `Critical (${catTotals.criticalCats})` },
                ] as const
              ).map((btn) => (
                <button
                  key={btn.id}
                  type="button"
                  onClick={() => setCatMode(btn.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                    catMode === btn.id
                      ? "bg-[#142B4A] text-white"
                      : "bg-[#F8FAFC] text-[#334155] hover:bg-[#E2E8F0]"
                  }`}
                >
                  {btn.label}
                </button>
              ))}

              <label className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-xs font-semibold text-[#334155]">
                <ArrowUpDown className="w-3.5 h-3.5 text-[#64748B]" />
                <select
                  aria-label="Sort categories"
                  value={catSort}
                  onChange={(e) => setCatSort(e.target.value as CatSort)}
                  className="bg-transparent focus:outline-none"
                >
                  <option value="ID">ID (C001–C030)</option>
                  <option value="TOTAL_DESC">Most Total Cases</option>
                  <option value="OPEN_DESC">Most Open</option>
                  <option value="RESOLVED_DESC">Most Resolved</option>
                  <option value="AVG_ASC">Fastest Avg Days</option>
                </select>
              </label>

              <div className="inline-flex rounded-lg bg-[#F8FAFC] p-0.5 border border-[#E2E8F0]">
                <button
                  type="button"
                  onClick={() => setCatView("cards")}
                  aria-label="Category Card View"
                  className={`p-1.5 rounded-md transition ${
                    catView === "cards" ? "bg-white text-[#142B4A] shadow-sm" : "text-[#64748B]"
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setCatView("table")}
                  aria-label="Category Table View"
                  className={`p-1.5 rounded-md transition ${
                    catView === "table" ? "bg-white text-[#142B4A] shadow-sm" : "text-[#64748B]"
                  }`}
                >
                  <Table2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          {catView === "cards" ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 items-stretch">
              {filteredCats.map((item) => {
                const c = item.category;
                const theme = getDepartmentTheme(c.responsible_department_id);
                return (
                  <article
                    key={c.category_id}
                    className="group h-full bg-white rounded-2xl border border-[#E2E8F0] p-5 shadow-2xs hover:border-[#142B4A]/60 hover:shadow-md transition-all flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-3 min-w-0">
                          <span
                            className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${theme.iconBox}`}
                          >
                            <FolderTree className="w-4 h-4" />
                          </span>
                          <div className="min-w-0">
                            <div className="text-[11px] font-mono font-bold text-[#64748B]">
                              {c.category_id} • {c.responsible_department_id}
                            </div>
                            <h2 className="font-bold text-[15px] text-[#172033] leading-snug truncate">
                              {c.category}
                            </h2>
                          </div>
                        </div>

                        {c.sensitive || item.sensitiveCount > 0 ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-50 text-rose-700 border border-rose-200 shrink-0">
                            <ShieldAlert className="w-3 h-3" />
                            Sensitive
                          </span>
                        ) : item.highSlaRiskCount > 0 ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 shrink-0">
                            {item.highSlaRiskCount} SLA Risk
                          </span>
                        ) : null}
                      </div>

                      <div className="text-xs font-medium text-[#142B4A] truncate">
                        {c.subcategory} • {item.departmentName}
                      </div>
                      <p className="text-xs text-[#475569] line-clamp-2 leading-relaxed">
                        SLA Target: {c.sla_days}d • Priority: {c.default_priority} • {c.policy_note}
                      </p>
                    </div>

                    <div className="space-y-3">
                      <div className="grid grid-cols-3 gap-2 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] px-3 py-2.5 text-center tabular-nums">
                        <div>
                          <div className="text-sm font-bold text-amber-700">{item.openCount}</div>
                          <div className="text-[10px] font-medium text-[#64748B]">Open</div>
                        </div>
                        <div className="border-x border-[#E2E8F0]">
                          <div className="text-sm font-bold text-emerald-700">{item.resolvedCount}</div>
                          <div className="text-[10px] font-medium text-[#64748B]">Resolved</div>
                        </div>
                        <div>
                          <div className="text-sm font-bold text-[#172033]">
                            {item.avgResolutionDays}d
                          </div>
                          <div className="text-[10px] font-medium text-[#64748B]">Avg Time</div>
                        </div>
                      </div>

                      {/* Category Footer: Assigned Grievance Officers + Open / Inspect ONLY (NO Staff button) */}
                      <div className="flex items-center justify-between gap-2 pt-1">
                        <div
                          className="text-[11px] text-[#64748B] flex items-center gap-1 truncate"
                          title={
                            item.assignedOfficers.length > 0
                              ? item.assignedOfficers.map((o) => o.full_name).join(", ")
                              : "No Grievance Officer assigned"
                          }
                        >
                          <UserCheck className="w-3.5 h-3.5 text-[#2563EB] shrink-0" />
                          <span className="truncate">
                            {item.assignedOfficers.length > 0
                              ? item.assignedOfficers.map((o) => o.full_name).join(", ")
                              : "Unassigned"}
                          </span>
                        </div>

                        <button
                          type="button"
                          disabled={inspectingId === c.category_id}
                          onClick={() => void openCategoryInspection(c.category_id)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#EFF6FF] text-[#142B4A] group-hover:bg-[#142B4A] group-hover:text-white text-xs font-semibold transition shrink-0 disabled:opacity-50"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          {inspectingId === c.category_id ? "Opening..." : "Inspect"}
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="bg-white rounded-2xl border border-[#E2E8F0] p-5 shadow-2xs overflow-x-auto">
              <table className="w-full text-xs text-left tabular-nums">
                <thead>
                  <tr className="border-b border-[#E2E8F0] text-[#64748B] uppercase text-[11px]">
                    <th className="py-2.5 pr-3">Category</th>
                    <th className="py-2.5 pr-3">Department</th>
                    <th className="py-2.5 pr-3">Grievance Officers</th>
                    <th className="py-2.5 pr-3 text-right">Open</th>
                    <th className="py-2.5 pr-3 text-right">Resolved</th>
                    <th className="py-2.5 pr-3 text-right">Avg Days</th>
                    <th className="py-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {filteredCats.map((item) => {
                    const c = item.category;
                    return (
                      <tr key={c.category_id} className="hover:bg-[#F8FAFC] transition">
                        <td className="py-3 pr-3">
                          <div className="font-bold text-[#172033]">
                            <span className="font-mono text-[#64748B] mr-1.5">{c.category_id}</span>
                            {c.category}
                          </div>
                          <div className="text-[11px] text-[#64748B]">{c.subcategory}</div>
                        </td>
                        <td className="py-3 pr-3 text-[#142B4A] font-medium">
                          {c.responsible_department_id} • {item.departmentName}
                        </td>
                        <td className="py-3 pr-3 text-[#475569]">
                          {item.assignedOfficers.length > 0
                            ? item.assignedOfficers.map((o) => o.full_name).join(", ")
                            : "Unassigned"}
                        </td>
                        <td className="py-3 pr-3 text-right font-bold text-amber-700">
                          {item.openCount}
                        </td>
                        <td className="py-3 pr-3 text-right font-bold text-emerald-700">
                          {item.resolvedCount}
                        </td>
                        <td className="py-3 pr-3 text-right font-semibold">
                          {item.avgResolutionDays}d
                        </td>
                        <td className="py-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => void openCategoryInspection(c.category_id)}
                            className="px-2.5 py-1.5 rounded-lg bg-[#EFF6FF] hover:bg-[#142B4A] text-[#142B4A] hover:text-white font-semibold transition"
                          >
                            Open / Inspect
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Scoped Department Staff Modal (Departments ONLY) */}
      {staffModalDept && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-[#E2E8F0] max-w-4xl w-full max-h-[85vh] flex flex-col shadow-xl overflow-hidden">
            <div className="px-5 py-4 bg-[#F8FAFC] border-b border-[#E2E8F0] flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-[#142B4A]">
                  {staffModalDept.department.department_id} —{" "}
                  {staffModalDept.department.department_name} Staff
                </h3>
                <p className="text-[11px] text-[#64748B]">
                  Backend-scoped roster for {staffModalDept.department.department_id} only
                </p>
              </div>
              <button
                type="button"
                onClick={() => setStaffModalDept(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200/70"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-5 py-3 border-b border-[#E2E8F0] flex flex-wrap items-center gap-2 text-xs">
              <div className="relative w-full sm:w-auto sm:flex-1 sm:min-w-[200px]">
                <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={staffSearch}
                  onChange={(e) => setStaffSearch(e.target.value)}
                  placeholder="Search staff name, ID, designation, email..."
                  className="w-full h-8 pl-8 pr-3 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC]"
                />
              </div>
              <select
                aria-label="Filter staff status"
                value={staffStatusFilter}
                onChange={(e) => setStaffStatusFilter(e.target.value)}
                className="h-8 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5"
              >
                <option value="ALL">All Statuses</option>
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </select>
            </div>

            <div className="flex-1 overflow-auto p-5">
              {staffLoading ? (
                <div className="py-10 text-center text-xs text-[#64748B]">
                  Loading department staff...
                </div>
              ) : staffError ? (
                <div className="p-4 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
                  {staffError}
                </div>
              ) : filteredStaff.length === 0 ? (
                <div className="py-10 text-center text-xs text-[#64748B]">
                  No staff members found for {staffModalDept.department.department_id}.
                </div>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F8FAFC] text-[#64748B] border-b border-[#E2E8F0]">
                    <tr>
                      <th className="px-3 py-2 font-semibold">Staff Member</th>
                      <th className="px-3 py-2 font-semibold">Role / Designation</th>
                      <th className="px-3 py-2 font-semibold">Contact</th>
                      <th className="px-3 py-2 font-semibold">Taluka / Unit</th>
                      <th className="px-3 py-2 font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredStaff.map((s) => (
                      <tr key={s.staff_id} className="hover:bg-slate-50">
                        <td className="px-3 py-2.5">
                          <div className="font-semibold text-[#172033]">{s.full_name}</div>
                          <div className="text-[11px] font-mono text-[#64748B]">{s.staff_id}</div>
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="font-medium text-[#142B4A]">{s.assigned_role}</div>
                          <div className="text-[11px] text-[#64748B]">{s.designation}</div>
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="text-[#172033]">{s.email_demo}</div>
                          {s.mobile_demo && (
                            <div className="text-[11px] text-[#64748B]">{s.mobile_demo}</div>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-[#475569]">
                          {s.assigned_taluka} • {s.unit_name}
                        </td>
                        <td className="px-3 py-2.5">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                              s.status === "Active"
                                ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                                : "bg-slate-100 text-slate-600 border border-slate-200"
                            }`}
                          >
                            {s.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
