"use client";

import dynamic from "next/dynamic";
import { DEFAULT_SUPPORTED_CITIES } from "@/lib/locations";
import { cachedFetchJson } from "@/lib/client-cache";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowDownUp,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Layers,
  MapPin,
  ShieldAlert,
  SlidersHorizontal,
  X,
} from "lucide-react";
import type { CategoryRecord, DepartmentRecord, SessionContext } from "@/lib/types";
import type { MapSummaryTotals, TalukaMapCase, TalukaMapSummary } from "@/lib/map-service";
import { useOfficerTheme } from "@/components/officer/OfficerThemeContext";

const LeafletSlaMap = dynamic(() => import("@/components/LeafletSlaMap"), {
  ssr: false,
  loading: () => (
    <div className="w-full h-[460px] rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-900 flex items-center justify-center text-xs text-[#64748B] dark:text-slate-400">
      Loading interactive geographical map...
    </div>
  ),
});

interface DepartmentMapViewProps {
  session: SessionContext;
  departments: DepartmentRecord[];
  categories: CategoryRecord[];
  onOpenCase: (grievanceId: string) => void;
}

const NANDED_TALUKA_ZONES = [
  {
    zone: "NORTHERN & TRIBAL BELT",
    talukas: ["Kinwat", "Mahur", "Himayatnagar", "Hadgaon"],
  },
  {
    zone: "CENTRAL & GODAVARI CORRIDOR",
    talukas: ["Ardhapur", "Nanded", "Mudkhed", "Bhokar", "Umri"],
  },
  {
    zone: "WESTERN & SOUTHERN TALUKAS",
    talukas: ["Loha", "Kandhar", "Naigaon", "Dharmabad", "Biloli", "Mukhed", "Degloor"],
  },
];

const SLA_BADGE_CLASSES: Record<string, string> = {
  BREACHED:
    "bg-red-100 text-red-800 border-red-200 dark:bg-red-950/60 dark:text-red-300 dark:border-red-800",
  APPROACHING:
    "bg-orange-100 text-orange-800 border-orange-200 dark:bg-orange-950/60 dark:text-orange-300 dark:border-orange-800",
  MODERATE:
    "bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800",
  ON_TRACK:
    "bg-blue-100 text-blue-800 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800",
  RESOLVED:
    "bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800",
};

const EMPTY_SUMMARY: MapSummaryTotals = {
  total: 0,
  open: 0,
  breached: 0,
  approaching: 0,
  moderate: 0,
  onTrack: 0,
  resolved: 0,
  critical: 0,
  unmappedCount: 0,
};

type TableSortField = "total" | "open" | "breached" | "resolved";

export function DepartmentMapView({
  session,
  departments,
  categories,
  onOpenCase,
}: DepartmentMapViewProps) {
  const { theme } = useOfficerTheme();
  const isDark = theme === "dark";

  const [deptFilter, setDeptFilter] = useState(
    session.role === "DEPT_OFFICER" && session.departmentIds?.length === 1
      ? session.departmentIds[0]
      : "ALL"
  );
  const [catFilter, setCatFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [slaStateFilter, setSlaStateFilter] = useState("ALL");
  const [priorityFilter, setPriorityFilter] = useState("ALL");
  const [cityFilter, setCityFilter] = useState("ALL");
  const [talukaFilter, setTalukaFilter] = useState("ALL");
  const [localityFilter, setLocalityFilter] = useState("ALL");
  const [confirmedOnly, setConfirmedOnly] = useState(false);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [precisionNotice, setPrecisionNotice] = useState("");
  const [summary, setSummary] = useState<MapSummaryTotals>(EMPTY_SUMMARY);
  const [talukas, setTalukas] = useState<TalukaMapSummary[]>([]);
  const [availableTalukas, setAvailableTalukas] = useState<string[]>([]);
  const [availableLocalities, setAvailableLocalities] = useState<string[]>([]);
  const [mapMarkers, setMapMarkers] = useState<TalukaMapCase[]>([]);
  const [totalMappedCases, setTotalMappedCases] = useState(0);
  const [selectedTaluka, setSelectedTaluka] = useState<string | null>(null);
  const [selectedCase, setSelectedCase] = useState<TalukaMapCase | null>(null);

  const [sortField, setSortField] = useState<TableSortField>("breached");
  const [sortDir, setSortDir] = useState<"desc" | "asc">("desc");

  const loadMapData = useCallback(async () => {
    setLoading(true);
    setError(null);
    const params = new URLSearchParams();
    if (deptFilter !== "ALL") params.set("departmentId", deptFilter);
    if (catFilter !== "ALL") params.set("categoryId", catFilter);
    if (statusFilter !== "ALL") params.set("status", statusFilter);
    if (slaStateFilter !== "ALL") params.set("slaState", slaStateFilter);
    if (priorityFilter !== "ALL") params.set("priority", priorityFilter);
    if (cityFilter !== "ALL") params.set("city", cityFilter);
    if (talukaFilter !== "ALL") params.set("taluka", talukaFilter);
    if (localityFilter !== "ALL") params.set("locality", localityFilter);
    if (confirmedOnly) params.set("confirmedIncidentsOnly", "true");
    if (dateFrom) params.set("dateFrom", dateFrom);
    if (dateTo) params.set("dateTo", dateTo);

    try {
      const res = await fetch(`/api/staff/map?${params.toString()}`, { cache: "no-store" });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || "Unable to load map data");
      }
      const json = (await res.json()) as {
        precisionNotice?: string;
        summary?: typeof EMPTY_SUMMARY;
        talukas?: TalukaMapSummary[];
        availableTalukas?: string[];
        availableLocalities?: string[];
        mapMarkers?: typeof mapMarkers;
        totalMappedCases?: number;
      };
      setPrecisionNotice(json.precisionNotice || "");
      setSummary(json.summary || EMPTY_SUMMARY);
      const nextTalukas: TalukaMapSummary[] = json.talukas || [];
      setTalukas(nextTalukas);
      if (Array.isArray(json.availableTalukas)) setAvailableTalukas(json.availableTalukas);
      if (Array.isArray(json.availableLocalities)) setAvailableLocalities(json.availableLocalities);
      setMapMarkers(json.mapMarkers || []);
      setTotalMappedCases(Number(json.totalMappedCases || 0));

      setSelectedTaluka((prev) => {
        if (talukaFilter !== "ALL") return talukaFilter;
        if (prev && nextTalukas.some((t) => t.taluka === prev)) return prev;
        return null;
      });
      setSelectedCase(null);
    } catch {
      setError("Network error loading regional SLA map.");
    } finally {
      setLoading(false);
    }
  }, [
    deptFilter,
    catFilter,
    statusFilter,
    slaStateFilter,
    priorityFilter,
    cityFilter,
    talukaFilter,
    localityFilter,
    confirmedOnly,
    dateFrom,
    dateTo,
  ]);

  useEffect(() => {
    void loadMapData();
  }, [loadMapData]);

  const talukaLookup = useMemo(() => {
    const map = new Map<string, TalukaMapSummary>();
    for (const t of talukas) map.set(t.taluka, t);
    return map;
  }, [talukas]);

  const activeTaluka = useMemo(() => {
    if (selectedTaluka) {
      return talukaLookup.get(selectedTaluka) || talukas[0] || null;
    }
    return talukas[0] || null;
  }, [selectedTaluka, talukaLookup, talukas]);

  const sortedTalukas = useMemo(() => {
    const list = [...talukas];
    list.sort((a, b) => {
      const diff = a[sortField] - b[sortField];
      return sortDir === "desc" ? -diff : diff;
    });
    return list;
  }, [talukas, sortField, sortDir]);

  function toggleSort(field: TableSortField) {
    if (sortField === field) {
      setSortDir((prev) => (prev === "desc" ? "asc" : "desc"));
    } else {
      setSortField(field);
      setSortDir("desc");
    }
  }

  const hasActiveFilters =
    (session.role !== "DEPT_OFFICER" && deptFilter !== "ALL") ||
    catFilter !== "ALL" ||
    statusFilter !== "ALL" ||
    slaStateFilter !== "ALL" ||
    priorityFilter !== "ALL" ||
    talukaFilter !== "ALL" ||
    confirmedOnly ||
    Boolean(dateFrom) ||
    Boolean(dateTo);

  function resetAllFilters() {
    if (session.role !== "DEPT_OFFICER" || session.departmentIds?.length !== 1) {
      setDeptFilter("ALL");
    }
    setCatFilter("ALL");
    setStatusFilter("ALL");
    setSlaStateFilter("ALL");
    setPriorityFilter("ALL");
    setCityFilter("ALL");
    setTalukaFilter("ALL");
    setLocalityFilter("ALL");
    setConfirmedOnly(false);
    setDateFrom("");
    setDateTo("");
    setSelectedTaluka(null);
    setSelectedCase(null);
  }

  function handleTalukaSelect(talukaName: string | null) {
    setSelectedTaluka(talukaName);
    setSelectedCase(null);
  }

  return (
    <div className="space-y-4">
      {/* Honesty / Precision & Privacy Notice + Drill-down Breadcrumb */}
      <div className="rounded-lg border border-[#CBD5E1] dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800/70 px-4 py-3 flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 text-xs text-[#334155] dark:text-slate-300">
          <MapPin className="w-4 h-4 text-[#1E40AF] dark:text-blue-400 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold text-[#0F172A] dark:text-slate-100">
              {precisionNotice ||
                "Approximate Taluka-Level Geographic View — exact street GPS coordinates are not stored in PostgreSQL."}
            </p>
            <p className="text-[11px] text-[#64748B] dark:text-slate-400 mt-0.5">
              Scoped strictly to your authorized {session.role.replace("_", " ")} permissions. Sensitive cases mask exact locality and citizen identity.
              {summary.unmappedCount > 0 && (
                <span className="ml-1 font-medium text-amber-700 dark:text-amber-300">
                  ({summary.unmappedCount} records with Unspecified taluka have unavailable coordinates and are excluded from map clusters while counted in the summary table.)
                </span>
              )}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5 text-xs font-medium text-[#475569] dark:text-slate-300">
          <span>Maharashtra</span>
          <span>/</span>
          <button
            type="button"
            onClick={() => {
              setTalukaFilter("ALL");
              handleTalukaSelect(null);
            }}
            className={`hover:underline ${
              !selectedTaluka
                ? "font-bold text-[#1E40AF] dark:text-blue-400"
                : "text-[#475569] dark:text-slate-300"
            }`}
          >
            {cityFilter === "ALL" ? "All Regions" : `${cityFilter} District`}
          </button>
          {selectedTaluka && (
            <>
              <span>/</span>
              <span className="font-bold text-[#0F172A] dark:text-slate-100">{selectedTaluka}</span>
              <button
                type="button"
                onClick={() => {
                  setTalukaFilter("ALL");
                  handleTalukaSelect(null);
                }}
                className="ml-1.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-[#CBD5E1] dark:border-slate-600 bg-white dark:bg-slate-800 text-[11px] hover:bg-[#F1F5F9] dark:hover:bg-slate-700"
              >
                <ArrowLeft className="w-3 h-3" /> District
              </button>
            </>
          )}
        </div>
      </div>

      {/* Reconciled SLA Risk & Critical Incident Analytics Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-slate-900 p-3 shadow-xs">
          <p className="text-[11px] font-medium text-[#64748B] dark:text-slate-400">
            Total Grievances
          </p>
          <p className="text-xl font-bold text-[#0F172A] dark:text-slate-100 mt-0.5">
            {summary.total}
          </p>
          <p className="text-[10px] text-[#64748B] dark:text-slate-400">
            {summary.open} open · {totalMappedCases} mapped
            {typeof summary.verifiedGpsCount === "number" ? ` (${summary.verifiedGpsCount} exact GPS)` : ""}
          </p>
        </div>
        <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/30 p-3 shadow-xs">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-semibold text-red-700 dark:text-red-300">SLA Breached</p>
            <AlertTriangle className="w-3.5 h-3.5 text-red-600 dark:text-red-400" />
          </div>
          <p className="text-xl font-bold text-red-700 dark:text-red-300 mt-0.5">
            {summary.breached}
          </p>
        </div>
        <div className="rounded-lg border border-orange-200 dark:border-orange-900/60 bg-orange-50/70 dark:bg-orange-950/30 p-3 shadow-xs">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-semibold text-orange-700 dark:text-orange-300">
              Approaching SLA
            </p>
            <Clock className="w-3.5 h-3.5 text-orange-600 dark:text-orange-400" />
          </div>
          <p className="text-xl font-bold text-orange-700 dark:text-orange-300 mt-0.5">
            {summary.approaching}
          </p>
        </div>
        <div className="rounded-lg border border-blue-200 dark:border-blue-900/60 bg-blue-50/70 dark:bg-blue-950/30 p-3 shadow-xs">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-semibold text-blue-700 dark:text-blue-300">
              Active &amp; On Track
            </p>
            <Layers className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
          </div>
          <p className="text-xl font-bold text-blue-700 dark:text-blue-300 mt-0.5">
            {summary.onTrack + summary.moderate}
          </p>
          {summary.moderate > 0 && (
            <p className="text-[10px] text-amber-700 dark:text-amber-300">
              {summary.moderate} moderate risk
            </p>
          )}
        </div>
        <div className="rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 p-3 shadow-xs">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
              Resolved
            </p>
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
          </div>
          <p className="text-xl font-bold text-emerald-700 dark:text-emerald-300 mt-0.5">
            {summary.resolved}
          </p>
        </div>
        <div className="rounded-lg border border-purple-200 dark:border-purple-900/60 bg-purple-50/70 dark:bg-purple-950/30 p-3 shadow-xs">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-semibold text-purple-700 dark:text-purple-300">
              Critical Priority
            </p>
            <ShieldAlert className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />
          </div>
          <p className="text-xl font-bold text-purple-700 dark:text-purple-300 mt-0.5">
            {summary.critical}
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white dark:bg-slate-900 rounded-lg border border-[#E2E8F0] dark:border-slate-700 p-3.5 space-y-2.5 text-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-semibold text-[#475569] dark:text-slate-300">
            <SlidersHorizontal className="w-3.5 h-3.5" /> Filters
          </span>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetAllFilters}
              className="px-2.5 py-1 rounded-lg border border-[#CBD5E1] dark:border-slate-600 text-[#475569] dark:text-slate-300 hover:bg-[#F1F5F9] dark:hover:bg-slate-800 font-semibold"
            >
              Clear Filters
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-2.5">
          <select
            aria-label="Map city filter"
            value={cityFilter}
            onChange={(e) => {
              const val = e.target.value;
              setCityFilter(val);
              setTalukaFilter("ALL");
              setSelectedTaluka(null);
            }}
            className="w-full h-9 rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800 text-[#0F172A] dark:text-slate-100 px-2.5"
          >
            <option value="ALL">All Supported Cities</option>
            {DEFAULT_SUPPORTED_CITIES.map((c) => (
              <option key={c.city} value={c.city}>
                {c.city} District
              </option>
            ))}
          </select>

          <select
            aria-label="Map taluka filter"
            value={talukaFilter}
            onChange={(e) => {
              const val = e.target.value;
              setTalukaFilter(val);
              setLocalityFilter("ALL");
              setSelectedTaluka(val === "ALL" ? null : val);
            }}
            className="w-full h-9 rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800 text-[#0F172A] dark:text-slate-100 px-2.5"
          >
            <option value="ALL">
              {cityFilter === "ALL" ? "All Talukas & Cities" : `All ${cityFilter} Talukas`}
            </option>
            {(availableTalukas.length > 0 && cityFilter === "ALL"
              ? availableTalukas
              : cityFilter === "ALL"
                ? DEFAULT_SUPPORTED_CITIES.flatMap((c) => c.talukas)
                : DEFAULT_SUPPORTED_CITIES.find((c) => c.city === cityFilter)?.talukas ??
                  NANDED_TALUKA_ZONES.flatMap((z) => z.talukas)
            )
              .slice()
              .sort((a, b) => a.localeCompare(b))
              .map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>

          <select
            aria-label="Map village or locality filter"
            value={localityFilter}
            onChange={(e) => setLocalityFilter(e.target.value)}
            className="w-full h-9 rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800 text-[#0F172A] dark:text-slate-100 px-2.5"
          >
            <option value="ALL">All Villages / Localities ({availableLocalities.length})</option>
            {availableLocalities.map((loc) => (
              <option key={loc} value={loc}>
                {loc}
              </option>
            ))}
          </select>

          {session.role !== "DEPT_OFFICER" && session.role !== "CATEGORY_OFFICER" && (
            <select
              aria-label="Map department filter"
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              className="w-full h-9 rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800 text-[#0F172A] dark:text-slate-100 px-2.5"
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
            className="w-full h-9 rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800 text-[#0F172A] dark:text-slate-100 px-2.5"
          >
            <option value="ALL">All Categories</option>
            {categories.map((c) => (
              <option key={c.category_id} value={c.category_id}>
                {c.category_id}: {c.subcategory}
              </option>
            ))}
          </select>

          <select
            aria-label="Map priority filter"
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            className="w-full h-9 rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800 text-[#0F172A] dark:text-slate-100 px-2.5"
          >
            <option value="ALL">All Priorities</option>
            <option value="CRITICAL">Critical</option>
            <option value="HIGH">High</option>
            <option value="MEDIUM">Medium</option>
            <option value="LOW">Low</option>
          </select>

          <select
            aria-label="Map SLA status filter"
            value={slaStateFilter}
            onChange={(e) => setSlaStateFilter(e.target.value)}
            className="w-full h-9 rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800 text-[#0F172A] dark:text-slate-100 px-2.5"
          >
            <option value="ALL">All SLA States</option>
            <option value="BREACHED">SLA Breached</option>
            <option value="APPROACHING">Approaching Deadline</option>
            <option value="MODERATE">Moderate Risk</option>
            <option value="ON_TRACK">Active &amp; On Track</option>
            <option value="RESOLVED">Resolved</option>
          </select>

          <select
            aria-label="Map status filter"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full h-9 rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800 text-[#0F172A] dark:text-slate-100 px-2.5"
          >
            <option value="ALL">All Statuses</option>
            <option value="Submitted">Submitted</option>
            <option value="In Progress">In Progress</option>
            <option value="Forwarded to Officer">Forwarded to Officer</option>
            <option value="Grievance Officer Review">Grievance Officer Review</option>
            <option value="Needs Info">Needs Info</option>
            <option value="Returned for Correction">Returned for Correction</option>
            <option value="Disputed">Disputed</option>
            <option value="Reopened">Reopened</option>
            <option value="Resolved">Resolved</option>
            <option value="Closed">Closed</option>
          </select>

          <label className="w-full h-9 inline-flex items-center gap-2 px-2.5 rounded-lg bg-[#F8FAFC] dark:bg-slate-800 border border-[#E2E8F0] dark:border-slate-700 text-[#0F172A] dark:text-slate-100 cursor-pointer">
            <input
              type="checkbox"
              checked={confirmedOnly}
              onChange={(e) => setConfirmedOnly(e.target.checked)}
            />
            <span className="truncate">Confirmed Incidents Only</span>
          </label>

          <input
            type="date"
            aria-label="Date from"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="w-full h-9 rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800 text-[#0F172A] dark:text-slate-100 px-2.5"
          />
          <input
            type="date"
            aria-label="Date to"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="w-full h-9 rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800 text-[#0F172A] dark:text-slate-100 px-2.5"
          />
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs font-semibold text-rose-900 dark:text-rose-200 flex items-center justify-between gap-2">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void loadMapData()}
            className="px-3 py-1 rounded-lg bg-rose-700 text-white hover:bg-rose-800"
          >
            Retry
          </button>
        </div>
      )}

      {loading ? (
        <div className="bg-white dark:bg-slate-900 rounded-lg border border-[#E2E8F0] dark:border-slate-700 p-8 text-center text-sm text-[#64748B] dark:text-slate-400">
          Loading geographical SLA incident map...
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
          {/* Interactive Geographical Map */}
          <div className="xl:col-span-7 min-w-0 h-full bg-white dark:bg-slate-900 rounded-lg border border-[#E2E8F0] dark:border-slate-700 p-4 sm:p-5 shadow-sm flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div>
                <h2 className="text-sm font-bold text-[#0F172A] dark:text-slate-100">
                  {session.role === "CATEGORY_OFFICER"
                    ? "Nanded City Category Incident & SLA Risk Map"
                    : session.role === "DEPT_OFFICER"
                      ? "Nanded City Department Incident & SLA Risk Map"
                      : "Nanded-Waghala Municipal GIS & SLA Risk Map"}
                </h2>
                <p className="text-[11px] text-[#64748B] dark:text-slate-400">
                  Displaying {mapMarkers.length} geolocated complaint(s) within Nanded-Waghala municipal boundaries.
                  {summary.unmappedCount > 0
                    ? ` ${summary.unmappedCount} complaint(s) without verified coordinates.`
                    : ""}
                </p>
              </div>
            </div>

            <div className="flex-1 min-h-[460px]">
              <LeafletSlaMap
              markers={mapMarkers}
              talukas={talukas}
              selectedTaluka={selectedTaluka}
              onSelectTaluka={handleTalukaSelect}
              onSelectCase={setSelectedCase}
              onOpenCase={onOpenCase}
              isDark={isDark}
            />
            </div>

            {/* SLA Legend */}
            <div className="flex flex-wrap items-center gap-4 text-[11px] text-[#475569] dark:text-slate-300 pt-1 shrink-0">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#DC2626]" />
                SLA Breached
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#EA580C]" />
                Approaching Deadline
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#CA8A04]" />
                Moderate Risk
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#2563EB]" />
                Active &amp; On Track
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#16A34A]" />
                Resolved
              </span>
            </div>
          </div>

          {/* Selected Incident Drawer + Selected Taluka Detail Panel */}
          <div className="xl:col-span-5 min-w-0 h-full flex flex-col gap-4">
            {selectedCase && (
              <div className="bg-white dark:bg-slate-900 rounded-lg border-2 border-[#1E40AF] dark:border-blue-500 p-4 shadow-sm space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-[#0F172A] dark:text-slate-100">
                        {selectedCase.grievance_id}
                      </span>
                      <span
                        className={`text-[10px] font-semibold px-2 py-0.5 rounded-[4px] border ${
                          SLA_BADGE_CLASSES[selectedCase.sla_state]
                        }`}
                      >
                        {selectedCase.sla_state}
                      </span>
                    </div>
                    <p className="text-xs font-semibold text-[#0F172A] dark:text-slate-100 mt-1">
                      {selectedCase.title}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedCase(null)}
                    aria-label="Close selected incident details"
                    className="p-1 rounded-lg hover:bg-[#F1F5F9] dark:hover:bg-slate-800 text-[#64748B]"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2 text-[11px] text-[#334155] dark:text-slate-300">
                  <div>
                    <strong>Department:</strong> {selectedCase.department_name}
                  </div>
                  <div>
                    <strong>Priority:</strong> {selectedCase.priority}
                  </div>
                  <div>
                    <strong>Status:</strong> {selectedCase.status}
                  </div>
                  <div>
                    <strong>SLA Due:</strong> {selectedCase.sla_deadline || "N/A"}
                  </div>
                  {selectedCase.is_resolved ? (
                    <>
                      <div>
                        <strong>Resolved By:</strong> {selectedCase.resolved_by}
                      </div>
                      <div>
                        <strong>Resolved Date:</strong> {selectedCase.resolution_date || "Recorded"}
                      </div>
                    </>
                  ) : (
                    <>
                      <div>
                        <strong>Assigned:</strong> {selectedCase.assigned_officer_name}
                      </div>
                      <div>
                        <strong>Action:</strong> {selectedCase.escalation_status}
                      </div>
                    </>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => onOpenCase(selectedCase.grievance_id)}
                  className="w-full py-2 rounded-lg bg-[#1E40AF] hover:bg-[#1D4ED8] text-white text-xs font-semibold"
                >
                  View Full Complaint Details &rarr;
                </button>
              </div>
            )}

            <div className="bg-white dark:bg-slate-900 rounded-lg border border-[#E2E8F0] dark:border-slate-700 p-4 sm:p-5 shadow-sm space-y-4">
              {!activeTaluka ? (
                <p className="text-xs text-[#64748B] dark:text-slate-400 py-8 text-center">
                  No matching cases for the selected filters.
                </p>
              ) : (
                <>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-[11px] font-semibold text-[#64748B] dark:text-slate-400">
                        Selected Taluka
                      </p>
                      <h3 className="text-lg font-bold text-[#0F172A] dark:text-slate-100">
                        {activeTaluka.taluka}
                      </h3>
                      <span
                        className={`inline-block mt-1 text-[10px] font-semibold px-2 py-0.5 rounded-[4px] border ${
                          SLA_BADGE_CLASSES[activeTaluka.areaRiskLevel]
                        }`}
                      >
                        Area Risk: {activeTaluka.areaRiskLevel} ({activeTaluka.breachRatePct}% breached)
                      </span>
                    </div>
                    <div className="text-right text-xs space-y-0.5">
                      <p className="font-bold text-[#0F172A] dark:text-slate-100">
                        {activeTaluka.total} total
                      </p>
                      <p className="text-[#64748B] dark:text-slate-400">
                        {activeTaluka.open} open · {activeTaluka.resolved} resolved
                      </p>
                      <p className="text-[11px] text-[#64748B] dark:text-slate-400">
                        Sensitive: {activeTaluka.sensitiveCount} · Incidents: {activeTaluka.incidents}
                      </p>
                    </div>
                  </div>

                  {/* SLA Statistics Grid */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/30 p-2.5">
                      <p className="text-[10px] text-red-700 dark:text-red-300">SLA Breached</p>
                      <p className="text-base font-bold text-red-700 dark:text-red-300">
                        {activeTaluka.breached}
                      </p>
                    </div>
                    <div className="rounded-lg border border-orange-200 dark:border-orange-900/60 bg-orange-50/70 dark:bg-orange-950/30 p-2.5">
                      <p className="text-[10px] text-orange-700 dark:text-orange-300">Approaching</p>
                      <p className="text-base font-bold text-orange-700 dark:text-orange-300">
                        {activeTaluka.approaching}
                      </p>
                    </div>
                    <div className="rounded-lg border border-blue-200 dark:border-blue-900/60 bg-blue-50/70 dark:bg-blue-950/30 p-2.5">
                      <p className="text-[10px] text-blue-700 dark:text-blue-300">On Track</p>
                      <p className="text-base font-bold text-blue-700 dark:text-blue-300">
                        {activeTaluka.onTrack}
                      </p>
                    </div>
                    <div className="rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 p-2.5">
                      <p className="text-[10px] text-amber-700 dark:text-amber-300">Moderate</p>
                      <p className="text-base font-bold text-amber-700 dark:text-amber-300">
                        {activeTaluka.moderate}
                      </p>
                    </div>
                  </div>

                  {/* Department Distribution & Highest-Risk Categories */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <p className="text-xs font-bold text-[#0F172A] dark:text-slate-100 mb-1.5">
                        Department Distribution
                      </p>
                      <div className="space-y-1">
                        {activeTaluka.departmentDistribution.map((dept) => (
                          <div
                            key={dept.department_id}
                            className="flex items-center justify-between text-[11px] py-1 border-b border-[#F1F5F9] dark:border-slate-800"
                          >
                            <span className="text-[#334155] dark:text-slate-300 truncate pr-2">
                              {dept.department_name}
                            </span>
                            <span className="font-semibold text-[#0F172A] dark:text-slate-100 shrink-0">
                              {dept.total}
                              {dept.breached > 0 ? ` (${dept.breached} br)` : ""}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div>
                      <p className="text-xs font-bold text-[#0F172A] dark:text-slate-100 mb-1.5">
                        Highest-Risk Categories
                      </p>
                      <div className="space-y-1">
                        {activeTaluka.highestRiskCategories.length === 0 ? (
                          <p className="text-[11px] text-[#64748B] dark:text-slate-400">
                            No breached or approaching categories.
                          </p>
                        ) : (
                          activeTaluka.highestRiskCategories.map((rc) => (
                            <div
                              key={rc.category_id}
                              className="flex items-center justify-between text-[11px] py-1 border-b border-[#F1F5F9] dark:border-slate-800"
                            >
                              <span className="text-[#334155] dark:text-slate-300 truncate pr-2">
                                {rc.subcategory}
                              </span>
                              <span className="font-semibold text-red-700 dark:text-red-400 shrink-0">
                                {rc.breachedCount} br · {rc.approachingCount} app
                              </span>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Top Categories */}
                  <div>
                    <p className="text-xs font-bold text-[#0F172A] dark:text-slate-100 mb-1.5">
                      Top Categories in {activeTaluka.taluka}
                    </p>
                    <div className="space-y-1">
                      {activeTaluka.topCategories.map((tc) => (
                        <div
                          key={tc.category_id}
                          className="flex items-center justify-between text-xs py-1 border-b border-[#F1F5F9] dark:border-slate-800"
                        >
                          <span className="text-[#334155] dark:text-slate-300">
                            {tc.category_id} · {tc.subcategory}
                          </span>
                          <span className="font-bold text-[#0F172A] dark:text-slate-100">
                            {tc.count}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Authorized Cases */}
                  <div>
                    <p className="text-xs font-bold text-[#0F172A] dark:text-slate-100 mb-2">
                      Authorized Cases in {activeTaluka.taluka} (Privacy-Safe)
                    </p>
                    <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
                      {(activeTaluka.cases?.length
                        ? activeTaluka.cases
                        : mapMarkers.filter((m) => m.taluka === activeTaluka.taluka).slice(0, 30)
                      ).map((c) => (
                        <div
                          key={c.grievance_id}
                          className="rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-[#F8FAFC]/60 dark:bg-slate-800/60 p-3 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <p className="font-mono text-xs font-bold text-[#0F172A] dark:text-slate-100">
                                {c.grievance_id}
                              </p>
                              <span
                                className={`text-[10px] font-semibold px-2 py-0.5 rounded-[4px] border ${
                                  SLA_BADGE_CLASSES[c.sla_state] || SLA_BADGE_CLASSES.ON_TRACK
                                }`}
                              >
                                {c.sla_state === "BREACHED"
                                  ? `${c.overdue_days}d overdue`
                                  : c.sla_state === "APPROACHING"
                                    ? `${c.remaining_days}d left`
                                    : c.sla_state}
                              </span>
                              <span className="text-[10px] text-[#64748B] dark:text-slate-400">
                                {c.status}
                              </span>
                            </div>
                            <p className="text-xs text-[#334155] dark:text-slate-300 truncate mt-0.5">
                              {c.subcategory} · {c.department_name}
                            </p>
                            <p className="text-[11px] text-[#64748B] dark:text-slate-400 truncate">
                              {c.locality} ·{" "}
                              {c.is_resolved
                                ? `Resolved by ${c.resolved_by}`
                                : `Officer: ${c.assigned_officer_name}`}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => onOpenCase(c.grievance_id)}
                            className="shrink-0 text-xs font-semibold text-[#1E40AF] dark:text-blue-400 hover:underline"
                          >
                            View Details &rarr;
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Accessible Taluka SLA Summary Table */}
      <div className="bg-white dark:bg-slate-900 rounded-lg border border-[#E2E8F0] dark:border-slate-700 p-4 shadow-sm overflow-x-auto">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h3 className="text-xs font-bold text-[#0F172A] dark:text-slate-100">
            Accessible Taluka SLA Summary Table
          </h3>
          <span className="text-[11px] text-[#64748B] dark:text-slate-400">
            Click a row to zoom &amp; inspect that Taluka; click column headers to sort.
          </span>
        </div>
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-[#E2E8F0] dark:border-slate-700 text-[#64748B] dark:text-slate-400">
              <th className="py-2 pr-4">Taluka</th>
              <th className="py-2 pr-4">
                <button
                  type="button"
                  onClick={() => toggleSort("total")}
                  className="inline-flex items-center gap-1 font-semibold hover:text-[#0F172A] dark:hover:text-slate-200"
                >
                  Total Complaints <ArrowDownUp className="w-3 h-3" />
                </button>
              </th>
              <th className="py-2 pr-4">
                <button
                  type="button"
                  onClick={() => toggleSort("open")}
                  className="inline-flex items-center gap-1 font-semibold hover:text-[#0F172A] dark:hover:text-slate-200"
                >
                  Open <ArrowDownUp className="w-3 h-3" />
                </button>
              </th>
              <th className="py-2 pr-4">
                <button
                  type="button"
                  onClick={() => toggleSort("breached")}
                  className="inline-flex items-center gap-1 font-semibold hover:text-[#0F172A] dark:hover:text-slate-200"
                >
                  SLA Breached <ArrowDownUp className="w-3 h-3" />
                </button>
              </th>
              <th className="py-2 pr-4">Approaching Deadline</th>
              <th className="py-2 pr-4">Active &amp; On Track</th>
              <th className="py-2 pr-4">
                <button
                  type="button"
                  onClick={() => toggleSort("resolved")}
                  className="inline-flex items-center gap-1 font-semibold hover:text-[#0F172A] dark:hover:text-slate-200"
                >
                  Resolved <ArrowDownUp className="w-3 h-3" />
                </button>
              </th>
              <th className="py-2 pr-4">Incidents</th>
              <th className="py-2">Sensitive</th>
            </tr>
          </thead>
          <tbody>
            {sortedTalukas.map((t) => {
              const isSelected = activeTaluka?.taluka === t.taluka;
              return (
                <tr
                  key={t.taluka}
                  onClick={() => handleTalukaSelect(t.taluka)}
                  className={`border-b border-[#F1F5F9] dark:border-slate-800 cursor-pointer text-[#0F172A] dark:text-slate-200 ${
                    isSelected
                      ? "bg-[#EFF6FF] dark:bg-blue-950/40 font-medium"
                      : "hover:bg-[#F8FAFC] dark:hover:bg-slate-800/70"
                  }`}
                >
                  <td className="py-2 pr-4 font-semibold">
                    {t.taluka}
                    {t.approximateLat === null && (
                      <span className="ml-1.5 text-[10px] font-normal text-amber-700 dark:text-amber-300">
                        (No coords)
                      </span>
                    )}
                  </td>
                  <td className="py-2 pr-4 font-semibold">{t.total}</td>
                  <td className="py-2 pr-4">{t.open}</td>
                  <td className="py-2 pr-4 text-red-700 dark:text-red-400 font-semibold">
                    {t.breached}
                  </td>
                  <td className="py-2 pr-4 text-orange-700 dark:text-orange-400 font-semibold">
                    {t.approaching}
                  </td>
                  <td className="py-2 pr-4 text-blue-700 dark:text-blue-400 font-semibold">
                    {t.onTrack + t.moderate}
                  </td>
                  <td className="py-2 pr-4 text-emerald-700 dark:text-emerald-400 font-semibold">
                    {t.resolved}
                  </td>
                  <td className="py-2 pr-4">{t.incidents}</td>
                  <td className="py-2">{t.sensitiveCount}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-[#CBD5E1] dark:border-slate-600 font-bold text-[#0F172A] dark:text-slate-100 bg-[#F8FAFC] dark:bg-slate-800/50">
              <td className="py-2 pr-4">District Total (Reconciled)</td>
              <td className="py-2 pr-4">{summary.total}</td>
              <td className="py-2 pr-4">{summary.open}</td>
              <td className="py-2 pr-4 text-red-700 dark:text-red-400">{summary.breached}</td>
              <td className="py-2 pr-4 text-orange-700 dark:text-orange-400">
                {summary.approaching}
              </td>
              <td className="py-2 pr-4 text-blue-700 dark:text-blue-400">
                {summary.onTrack + summary.moderate}
              </td>
              <td className="py-2 pr-4 text-emerald-700 dark:text-emerald-400">
                {summary.resolved}
              </td>
              <td className="py-2 pr-4">
                {talukas.reduce((acc, t) => acc + t.incidents, 0)}
              </td>
              <td className="py-2">
                {talukas.reduce((acc, t) => acc + t.sensitiveCount, 0)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}
