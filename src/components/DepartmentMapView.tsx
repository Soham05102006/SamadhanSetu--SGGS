"use client";

import React, { useCallback, useEffect, useState } from "react";
import { ArrowRight, Layers, Lock, MapPin, ShieldAlert } from "lucide-react";
import { PriorityBadge, StatusBadge } from "@/components/Badges";
import type { TalukaMapSummary } from "@/lib/map-service";
import type { CategoryRecord, DepartmentRecord, SessionContext } from "@/lib/types";

interface DepartmentMapViewProps {
  session: SessionContext;
  departments: DepartmentRecord[];
  categories: CategoryRecord[];
  onOpenCase: (grievanceId: string) => void;
}

const NANDED_TALUKA_ZONES: Array<{ zone: string; talukas: string[] }> = [
  { zone: "Northern & Tribal Belt", talukas: ["Kinwat", "Mahur", "Himayatnagar", "Hadgaon"] },
  { zone: "Central & Godavari Corridor", talukas: ["Ardhapur", "Nanded", "Mudkhed", "Bhokar", "Umri"] },
  { zone: "Western & Southern Talukas", talukas: ["Loha", "Kandhar", "Naigaon", "Dharmabad", "Biloli", "Mukhed", "Degloor"] },
];

export function DepartmentMapView({
  session,
  departments,
  categories,
  onOpenCase,
}: DepartmentMapViewProps) {
  const [deptFilter, setDeptFilter] = useState("ALL");
  const [catFilter, setCatFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [slaRiskFilter, setSlaRiskFilter] = useState("ALL");
  const [confirmedOnly, setConfirmedOnly] = useState(false);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [precisionNotice, setPrecisionNotice] = useState("");
  const [talukas, setTalukas] = useState<TalukaMapSummary[]>([]);
  const [selectedTaluka, setSelectedTaluka] = useState<string>("Nanded");

  const loadMapData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (session.role === "ADMIN" && deptFilter !== "ALL") params.set("departmentId", deptFilter);
      if (catFilter !== "ALL") params.set("categoryId", catFilter);
      if (statusFilter !== "ALL") params.set("status", statusFilter);
      if (slaRiskFilter !== "ALL") params.set("slaRisk", slaRiskFilter);
      if (confirmedOnly) params.set("confirmedIncidentsOnly", "true");
      if (dateFrom) params.set("dateFrom", dateFrom);
      if (dateTo) params.set("dateTo", dateTo);

      const res = await fetch(`/api/staff/map?${params.toString()}`);
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Failed to load department map.");
      } else {
        setPrecisionNotice(data.precisionNotice ?? "");
        const list: TalukaMapSummary[] = data.talukas ?? [];
        setTalukas(list);
        if (list.length > 0 && !list.some((t) => t.taluka === selectedTaluka)) {
          setSelectedTaluka(list[0].taluka);
        }
      }
    } catch {
      setError("Network error while loading department map.");
    } finally {
      setLoading(false);
    }
  }, [session.role, deptFilter, catFilter, statusFilter, slaRiskFilter, confirmedOnly, dateFrom, dateTo, selectedTaluka]);

  useEffect(() => {
    loadMapData();
  }, [loadMapData]);

  const byName = new Map(talukas.map((t) => [t.taluka, t]));
  const activeSummary = byName.get(selectedTaluka) ?? talukas[0] ?? null;

  return (
    <div className="space-y-4">
      {/* Honesty & Precision Banner */}
      <div className="bg-[#e8f5ee] rounded-2xl border border-[#cde4d8] p-4 flex flex-wrap items-center justify-between gap-3 text-xs text-[#143d2b]">
        <div className="flex items-start gap-2">
          <MapPin className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <strong>{precisionNotice || "Approximate Taluka-Level Schematic View"}</strong>
            <div className="text-[#2f4f3f] mt-0.5">
              Scoped strictly to your authorized {session.role === "ADMIN" ? "Admin" : session.role === "CATEGORY_OFFICER" ? "Category" : "Department"} permissions. Sensitive cases mask exact locality and citizen identity.
            </div>
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-[#cde4d8] p-4 shadow-sm flex flex-wrap items-center gap-2.5 text-xs">
        {session.role === "ADMIN" && (
          <select
            aria-label="Map department filter"
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
            className="rounded-xl border border-[#cde4d8] bg-[#f4f9f6] px-2.5 py-1.5 max-w-[200px]"
          >
            <option value="ALL">All Departments</option>
            {departments.map((d) => (
              <option key={d.department_id} value={d.department_id}>
                {d.department_id}: {d.department_name}
              </option>
            ))}
          </select>
        )}

        <select
          aria-label="Map category filter"
          value={catFilter}
          onChange={(e) => setCatFilter(e.target.value)}
          className="rounded-xl border border-[#cde4d8] bg-[#f4f9f6] px-2.5 py-1.5 max-w-[200px]"
        >
          <option value="ALL">All Categories</option>
          {categories.map((c) => (
            <option key={c.category_id} value={c.category_id}>
              {c.category_id}: {c.subcategory}
            </option>
          ))}
        </select>

        <select
          aria-label="Map status filter"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-xl border border-[#cde4d8] bg-[#f4f9f6] px-2.5 py-1.5"
        >
          <option value="ALL">All Statuses</option>
          <option value="Submitted">Submitted</option>
          <option value="In Progress">In Progress</option>
          <option value="Grievance Officer Review">Grievance Officer Review</option>
          <option value="Needs Info">Needs Info</option>
          <option value="Disputed">Disputed</option>
          <option value="Resolved">Resolved</option>
          <option value="Closed">Closed</option>
        </select>

        <select
          aria-label="Map SLA risk filter"
          value={slaRiskFilter}
          onChange={(e) => setSlaRiskFilter(e.target.value)}
          className="rounded-xl border border-[#cde4d8] bg-[#f4f9f6] px-2.5 py-1.5"
        >
          <option value="ALL">All SLA Risks</option>
          <option value="HIGH">HIGH SLA Risk</option>
          <option value="MEDIUM">MEDIUM SLA Risk</option>
          <option value="LOW">LOW SLA Risk</option>
        </select>

        <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[#f4f9f6] border border-[#cde4d8] cursor-pointer">
          <input
            type="checkbox"
            checked={confirmedOnly}
            onChange={(e) => setConfirmedOnly(e.target.checked)}
          />
          <span>Confirmed Incidents Only</span>
        </label>

        <input
          type="date"
          aria-label="Date from"
          value={dateFrom}
          onChange={(e) => setDateFrom(e.target.value)}
          className="rounded-xl border border-[#cde4d8] bg-[#f4f9f6] px-2.5 py-1.5"
        />
        <input
          type="date"
          aria-label="Date to"
          value={dateTo}
          onChange={(e) => setDateTo(e.target.value)}
          className="rounded-xl border border-[#cde4d8] bg-[#f4f9f6] px-2.5 py-1.5"
        />
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-900">
          {error}
        </div>
      )}

      {loading ? (
        <div className="bg-white rounded-2xl border border-[#cde4d8] p-8 text-center text-sm text-[#527061]">
          Loading taluka geography...
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* Schematic Nanded District Taluka Map */}
          <div className="xl:col-span-7 bg-white rounded-2xl border border-[#cde4d8] p-4 sm:p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-[#143d2b]">Nanded District Taluka Schematic</h2>
              <span className="text-[11px] text-[#527061]">Click any taluka to inspect</span>
            </div>

            <div className="space-y-3">
              {NANDED_TALUKA_ZONES.map((z) => (
                <div key={z.zone} className="space-y-1.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#527061]">{z.zone}</div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    {z.talukas.map((tk) => {
                      const info = byName.get(tk);
                      const isSelected = selectedTaluka === tk;
                      const open = info?.openCount ?? 0;
                      const highRisk = info?.highSlaRisk ?? 0;
                      return (
                        <button
                          key={tk}
                          type="button"
                          onClick={() => setSelectedTaluka(tk)}
                          className={`text-left p-3 rounded-xl border transition ${isSelected
                            ? "bg-[#143d2b] text-white border-[#143d2b]"
                            : open > 0
                              ? "bg-[#f4f9f6] hover:bg-[#e8f5ee] border-[#cde4d8] text-[#102a1e]"
                              : "bg-white border-[#e8f5ee] text-[#527061]"
                            }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-xs font-bold truncate">{tk}</span>
                            <span
                              className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${isSelected
                                ? "bg-[#236145] text-white"
                                : open > 0
                                  ? "bg-[#e8f5ee] text-[#143d2b]"
                                  : "bg-slate-100 text-slate-600"
                                }`}
                            >
                              {info?.total ?? 0}
                            </span>
                          </div>
                          <div className={`text-[11px] mt-1 ${isSelected ? "text-[#cde4d8]" : "text-[#527061]"}`}>
                            Open: {open} {highRisk > 0 ? `• ${highRisk} high risk` : ""}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Selected Taluka Detail Panel */}
          <div className="xl:col-span-5 xl:sticky xl:top-4 bg-white rounded-xl border border-[#cde4d8] p-4 sm:p-5 space-y-4">
            {!activeSummary ? (
              <div className="p-6 text-center text-xs text-[#2f4f3f]">
                No complaints match the selected map filters.
              </div>
            ) : (
              <>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-[#143d2b]">Selected Taluka</div>
                    <h3 className="text-lg font-bold text-[#102a1e]">{activeSummary.taluka}</h3>
                  </div>
                  <div className="text-right text-xs">
                    <div className="font-bold text-[#143d2b]">{activeSummary.total} total</div>
                    <div className="text-[#2f4f3f]">{activeSummary.openCount} open</div>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 text-xs">
                  <div className="bg-white rounded-xl p-2.5 border border-[#cde4d8]">
                    <div className="text-[11px] text-[#527061]">High SLA Risk</div>
                    <div className="text-base font-bold text-rose-800">{activeSummary.highSlaRisk}</div>
                  </div>
                  <div className="bg-white rounded-xl p-2.5 border border-[#cde4d8]">
                    <div className="text-[11px] text-[#527061]">Incidents</div>
                    <div className="text-base font-bold text-amber-800">{activeSummary.incidentCount}</div>
                  </div>
                  <div className="bg-white rounded-xl p-2.5 border border-[#cde4d8]">
                    <div className="text-[11px] text-[#527061]">Sensitive</div>
                    <div className="text-base font-bold text-purple-900">{activeSummary.sensitiveCount}</div>
                  </div>
                </div>

                {activeSummary.topCategories.length > 0 && (
                  <div className="bg-white rounded-xl border border-[#cde4d8] p-3 space-y-1.5 text-xs">
                    <div className="font-bold text-[#143d2b]">Top Categories in {activeSummary.taluka}</div>
                    {activeSummary.topCategories.map((c) => (
                      <div key={c.category_id} className="flex justify-between text-[#2f4f3f]">
                        <span>{c.category_id} • {c.subcategory}</span>
                        <span className="font-bold text-[#143d2b]">{c.count}</span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="space-y-2">
                  <div className="text-xs font-bold text-[#143d2b]">Authorized Cases (Privacy-Safe)</div>
                  {activeSummary.cases.map((c) => (
                    <button
                      key={c.grievance_id}
                      type="button"
                      onClick={() => onOpenCase(c.grievance_id)}
                      className="w-full text-left bg-white rounded-xl border border-[#cde4d8] p-3 hover:border-[#143d2b] transition space-y-1 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <span className="font-bold text-[#143d2b] flex items-center gap-1">
                          {c.grievance_id}
                          {(c.sensitive || c.identity_hiding) && <Lock className="w-3 h-3 text-rose-700" />}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <PriorityBadge priority={c.priority} />
                          <StatusBadge status={c.status} />
                        </div>
                      </div>
                      <div className="font-semibold text-[#102a1e]">{c.subcategory}</div>
                      <div className="flex items-center justify-between text-[11px] text-[#527061]">
                        <span>{c.locality}</span>
                        <span className="inline-flex items-center gap-1 text-[#143d2b] font-semibold">
                          Open <ArrowRight className="w-3 h-3" />
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Accessible Equivalent Table */}
      {talukas.length > 0 && (
        <div className="bg-white rounded-2xl border border-[#cde4d8] p-4 shadow-sm space-y-2">
          <div className="text-xs font-bold text-[#143d2b] flex items-center gap-1.5">
            <Layers className="w-4 h-4" />
            Accessible Taluka Summary Table
          </div>
          <div className="overflow-x-auto border border-[#cde4d8] rounded-xl">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#f4f9f6] text-[#527061] border-b border-[#cde4d8]">
                <tr>
                  <th className="p-2.5">Taluka</th>
                  <th className="p-2.5">Total</th>
                  <th className="p-2.5">Open</th>
                  <th className="p-2.5">High SLA Risk</th>
                  <th className="p-2.5">Incidents</th>
                  <th className="p-2.5">Sensitive</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e8f5ee]">
                {talukas.map((t) => (
                  <tr key={t.taluka} className="hover:bg-[#f4f9f6]">
                    <td className="p-2.5 font-semibold text-[#143d2b]">{t.taluka}</td>
                    <td className="p-2.5">{t.total}</td>
                    <td className="p-2.5">{t.openCount}</td>
                    <td className="p-2.5 text-rose-800 font-semibold">{t.highSlaRisk}</td>
                    <td className="p-2.5">{t.incidentCount}</td>
                    <td className="p-2.5">{t.sensitiveCount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

