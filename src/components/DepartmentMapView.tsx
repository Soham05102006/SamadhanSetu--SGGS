"use client";

import dynamic from "next/dynamic";
import { DEFAULT_SUPPORTED_CITIES } from "@/lib/locations";
import { cachedFetchJson, useAutoRefreshOnDataChange } from "@/lib/client-cache";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Building2,
  CheckCircle2,
  Clock,
  Flame,
  GitMerge,
  Layers,
  MapPin,
  Maximize2,
  Minimize2,
  RefreshCw,
  SlidersHorizontal,
  X,
} from "lucide-react";
import type { CategoryRecord, DepartmentRecord, SessionContext } from "@/lib/types";
import type { MapSummaryTotals, TalukaMapCase, TalukaMapSummary } from "@/lib/map-service";
import type { IncidentMapCluster } from "@/components/LeafletSlaMap";
import { useOfficerTheme } from "@/components/officer/OfficerThemeContext";
import { WorkPhotoDocumentation } from "@/components/shared/WorkPhotoDocumentation";

const LeafletSlaMap = dynamic(() => import("@/components/LeafletSlaMap"), {
  ssr: false,
  loading: () => (
    <div className="w-full h-[540px] rounded-xl border border-[#E7DDD1] bg-[#FAF5EE] flex items-center justify-center text-xs text-[#6E655D]">
      Loading interactive Geospatial Grievance Intelligence map...
    </div>
  ),
});

interface DepartmentMapViewProps {
  session: SessionContext;
  departments: DepartmentRecord[];
  categories: CategoryRecord[];
  onOpenCase: (grievanceId: string) => void;
}

interface RightAnalyticsPayload {
  areaRanking: Array<{ area: string; taluka: string; count: number; openCount: number }>;
  statusDistribution: { pending: number; inProgress: number; resolved: number; disputed: number };
  departmentDistribution: Array<{ department_id: string; department_name: string; count: number }>;
  categoryDistribution: Array<{ category_id?: string; category: string; count: number }>;
}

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
  totalIncidents: 0,
  groupedGrievances: 0,
  pendingCount: 0,
  inProgressCount: 0,
  disputedCount: 0,
};

const EMPTY_ANALYTICS: RightAnalyticsPayload = {
  areaRanking: [],
  statusDistribution: { pending: 0, inProgress: 0, resolved: 0, disputed: 0 },
  departmentDistribution: [],
  categoryDistribution: [],
};

const SLA_BADGE_CLASSES: Record<string, string> = {
  BREACHED: "bg-red-50 text-red-800 border-red-200",
  APPROACHING: "bg-orange-50 text-[#C65325] border-orange-200",
  MODERATE: "bg-amber-50 text-amber-800 border-amber-200",
  ON_TRACK: "bg-blue-50 text-blue-800 border-blue-200",
  RESOLVED: "bg-emerald-50 text-emerald-800 border-emerald-200",
};

function StatusDonutChart({
  dist,
  activeStatus,
  onSelectStatus,
}: {
  dist: { pending: number; inProgress: number; resolved: number; disputed: number };
  activeStatus: string;
  onSelectStatus: (statusToken: string) => void;
}) {
  const total = Math.max(1, dist.pending + dist.inProgress + dist.resolved + dist.disputed);
  const segments = [
    { token: "__PENDING__", label: "Pending", value: dist.pending, color: "#D97706" },
    { token: "__IN_PROGRESS__", label: "In Progress", value: dist.inProgress, color: "#2563EB" },
    { token: "__RESOLVED__", label: "Resolved", value: dist.resolved, color: "#16A34A" },
    { token: "__DISPUTED__", label: "Disputed", value: dist.disputed, color: "#DC2626" },
  ];

  const r = 42;
  const c = 2 * Math.PI * r;
  let offset = 0;

  return (
    <div className="flex items-center gap-4">
      <div className="relative h-28 w-28 shrink-0">
        <svg viewBox="0 0 110 110" className="h-full w-full -rotate-90">
          <circle cx="55" cy="55" r={r} fill="transparent" stroke="#F3ECE3" strokeWidth="14" />
          {segments.map((seg) => {
            const len = (seg.value / total) * c;
            const isSelected = activeStatus === seg.token;
            const el = (
              <circle
                key={seg.label}
                cx="55"
                cy="55"
                r={r}
                fill="transparent"
                stroke={seg.color}
                strokeWidth={isSelected ? "16" : "14"}
                strokeDasharray={`${len} ${c - len}`}
                strokeDashoffset={-offset}
                className="cursor-pointer transition-all"
                onClick={() => onSelectStatus(seg.token)}
              />
            );
            offset += len;
            return el;
          })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
          <span className="text-sm font-bold text-[#25221F] tabular-nums">
            {dist.pending + dist.inProgress + dist.resolved + dist.disputed}
          </span>
          <span className="text-[9px] uppercase tracking-wide text-[#6E655D]">Cases</span>
        </div>
      </div>

      <div className="flex-1 space-y-1 text-xs">
        {segments.map((seg) => {
          const isSelected = activeStatus === seg.token;
          return (
            <button
              key={seg.label}
              type="button"
              onClick={() => onSelectStatus(seg.token)}
              className={`w-full flex items-center justify-between rounded-lg px-2 py-1 transition cursor-pointer ${
                isSelected
                  ? "bg-[#FFF4EE] ring-1 ring-[#C65325]/40 font-semibold"
                  : "hover:bg-[#FAF5EE]"
              }`}
            >
              <span className="inline-flex items-center gap-1.5 text-[#3D3732]">
                <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: seg.color }} />
                {seg.label}
              </span>
              <span className="font-mono font-bold text-[#25221F] tabular-nums">{seg.value}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function DepartmentMapView({
  session,
  departments,
  categories,
  onOpenCase,
}: DepartmentMapViewProps) {
  const { theme } = useOfficerTheme();
  const isDark = theme === "dark";
  const mapPanelRef = useRef<HTMLDivElement | null>(null);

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
  const [assignedOfficerFilter, setAssignedOfficerFilter] = useState("ALL");
  const [confirmedOnly, setConfirmedOnly] = useState(false);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const [showFilters, setShowFilters] = useState(false);
  const [showHeatmap, setShowHeatmap] = useState(false);
  const [showIncidentClusters, setShowIncidentClusters] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [activeKpi, setActiveKpi] = useState<string>("TOTAL");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);
  const [summary, setSummary] = useState<MapSummaryTotals>(EMPTY_SUMMARY);
  const [talukas, setTalukas] = useState<TalukaMapSummary[]>([]);
  const [availableTalukas, setAvailableTalukas] = useState<string[]>([]);
  const [availableOfficers, setAvailableOfficers] = useState<Array<{ user_id: string; full_name: string; role: string }>>([]);
  const [mapMarkers, setMapMarkers] = useState<TalukaMapCase[]>([]);
  const [analytics, setAnalytics] = useState<RightAnalyticsPayload>(EMPTY_ANALYTICS);
  const [incidentClusters, setIncidentClusters] = useState<IncidentMapCluster[]>([]);
  const [selectedTaluka, setSelectedTaluka] = useState<string | null>(null);
  const [selectedCase, setSelectedCase] = useState<TalukaMapCase | null>(null);

  const loadMapData = useCallback(async (forceRefresh = false) => {
    setLoading(true);
    setError(null);
    try {
      const sp = new URLSearchParams();
      if (deptFilter !== "ALL") sp.set("departmentId", deptFilter);
      if (catFilter !== "ALL") sp.set("categoryId", catFilter);
      if (statusFilter !== "ALL") sp.set("status", statusFilter);
      if (slaStateFilter !== "ALL") sp.set("slaState", slaStateFilter);
      if (priorityFilter !== "ALL") sp.set("priority", priorityFilter);
      if (cityFilter !== "ALL") sp.set("city", cityFilter);
      if (talukaFilter !== "ALL") sp.set("taluka", talukaFilter);
      if (localityFilter !== "ALL") sp.set("locality", localityFilter);
      if (assignedOfficerFilter !== "ALL") sp.set("assignedOfficerId", assignedOfficerFilter);
      if (confirmedOnly) sp.set("confirmedIncidentsOnly", "true");
      if (dateFrom) sp.set("dateFrom", dateFrom);
      if (dateTo) sp.set("dateTo", dateTo);

      const url = `/api/staff/map?${sp.toString()}`;
      const json = forceRefresh
        ? await fetch(url, { cache: "no-store" }).then((r) => r.json())
        : await cachedFetchJson<Record<string, unknown>>(url, 10_000);

      if (json.error) {
        throw new Error(String(json.error));
      }
      setSummary((json.summary as MapSummaryTotals) ?? EMPTY_SUMMARY);
      setTalukas((json.talukas as TalukaMapSummary[]) ?? []);
      setAvailableTalukas((json.availableTalukas as string[]) ?? []);
      setAvailableOfficers(
        (json.availableOfficers as Array<{ user_id: string; full_name: string; role: string }>) ?? []
      );
      setMapMarkers((json.mapMarkers as TalukaMapCase[]) ?? []);
      setAnalytics((json.analytics as RightAnalyticsPayload) ?? EMPTY_ANALYTICS);
      setIncidentClusters((json.incidentClusters as IncidentMapCluster[]) ?? []);
      setLastUpdated(
        typeof json.lastUpdated === "string"
          ? json.lastUpdated
          : new Date().toISOString()
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load geospatial map data.");
    } finally {
      setLoading(false);
    }
  }, [deptFilter, catFilter, statusFilter, slaStateFilter, priorityFilter, cityFilter, talukaFilter, localityFilter, assignedOfficerFilter, confirmedOnly, dateFrom, dateTo]);

  useEffect(() => {
    void loadMapData(false);
  }, [loadMapData]);

  useAutoRefreshOnDataChange(() => loadMapData(true), 30_000);

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  const toggleFullscreen = async () => {
    if (!mapPanelRef.current) return;
    if (!document.fullscreenElement) {
      await mapPanelRef.current.requestFullscreen().catch(() => {});
    } else {
      await document.exitFullscreen().catch(() => {});
    }
  };

  const applyKpiFilter = (kpiKey: string) => {
    setActiveKpi(kpiKey);
    if (kpiKey === "TOTAL") {
      setStatusFilter("ALL");
      setSlaStateFilter("ALL");
      setConfirmedOnly(false);
    } else if (kpiKey === "INCIDENTS" || kpiKey === "GROUPED") {
      setStatusFilter("ALL");
      setSlaStateFilter("ALL");
      setConfirmedOnly(true);
    } else if (kpiKey === "ACTIVE") {
      setStatusFilter("ALL");
      setSlaStateFilter("ON_TRACK");
      setConfirmedOnly(false);
    } else if (kpiKey === "RESOLVED") {
      setStatusFilter("ALL");
      setSlaStateFilter("RESOLVED");
      setConfirmedOnly(false);
    } else if (kpiKey === "OVERDUE") {
      setStatusFilter("ALL");
      setSlaStateFilter("BREACHED");
      setConfirmedOnly(false);
    }
  };

  const activeMarkers = useMemo(() => {
    if (!selectedTaluka) return mapMarkers;
    return mapMarkers.filter((m) => m.taluka === selectedTaluka);
  }, [mapMarkers, selectedTaluka]);

  const maxAreaCount = Math.max(1, ...analytics.areaRanking.map((a) => a.count));
  const maxDeptCount = Math.max(1, ...analytics.departmentDistribution.map((d) => d.count));
  const maxCatCount = Math.max(1, ...analytics.categoryDistribution.map((c) => c.count));

  return (
    <div className="space-y-5">
      {/* 1. TOP HEADER */}
      <div className="flex flex-col gap-3 rounded-2xl border border-[#E7DDD1] bg-[#FFFCF7] p-5 shadow-2xs sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-serif text-2xl font-bold text-[#25221F]">
            Geospatial Grievance Intelligence
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-[#6E655D]">
            Real-time geographical monitoring and grievance analysis.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {lastUpdated && (
            <span className="text-[11px] text-[#6E655D] mr-1">
              Updated {new Date(lastUpdated).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
            </span>
          )}
          <button
            type="button"
            onClick={() => setShowFilters((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition cursor-pointer ${
              showFilters
                ? "border-[#C65325] bg-[#FFF4EE] text-[#C65325]"
                : "border-[#DFD2C3] bg-white text-[#25221F] hover:bg-[#FAF5EE]"
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Filters
          </button>
          <button
            type="button"
            onClick={() => void loadMapData(true)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#C65325] px-4 py-2 text-xs font-semibold text-white shadow-2xs hover:bg-[#AE451C] disabled:opacity-60 transition cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Collapsible Filter Bar */}
      {showFilters && (
        <div className="rounded-2xl border border-[#E7DDD1] bg-white p-4 shadow-2xs grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <select
            value={deptFilter}
            disabled={session.role === "DEPT_OFFICER" && (session.departmentIds?.length ?? 0) <= 1}
            onChange={(e) => setDeptFilter(e.target.value)}
            className="rounded-xl border border-[#DFD2C3] bg-[#FFFCF7] px-3 py-2 text-[#25221F]"
          >
            <option value="ALL">All Authorized Departments</option>
            {departments.map((d) => (
              <option key={d.department_id} value={d.department_id}>
                {d.department_id} • {d.department_name}
              </option>
            ))}
          </select>

          <select
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value)}
            className="rounded-xl border border-[#DFD2C3] bg-[#FFFCF7] px-3 py-2 text-[#25221F]"
          >
            <option value="ALL">All Categories</option>
            {categories.map((c) => (
              <option key={c.category_id} value={c.category_id}>
                {c.category} — {c.subcategory}
              </option>
            ))}
          </select>

          <select
            value={talukaFilter}
            onChange={(e) => setTalukaFilter(e.target.value)}
            className="rounded-xl border border-[#DFD2C3] bg-[#FFFCF7] px-3 py-2 text-[#25221F]"
          >
            <option value="ALL">All Talukas</option>
            {availableTalukas.map((tk) => (
              <option key={tk} value={tk}>
                {tk}
              </option>
            ))}
          </select>

          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            className="rounded-xl border border-[#DFD2C3] bg-[#FFFCF7] px-3 py-2 text-[#25221F]"
          >
            <option value="ALL">All Priorities</option>
            <option value="CRITICAL">Critical</option>
            <option value="HIGH">High</option>
            <option value="MEDIUM">Medium</option>
            <option value="LOW">Low</option>
          </select>

          <select
            value={cityFilter}
            onChange={(e) => setCityFilter(e.target.value)}
            className="rounded-xl border border-[#DFD2C3] bg-[#FFFCF7] px-3 py-2 text-[#25221F]"
          >
            <option value="ALL">All Cities</option>
            {DEFAULT_SUPPORTED_CITIES.map((c) => (
              <option key={c.city} value={c.city}>
                {c.city}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-xl border border-[#DFD2C3] bg-[#FFFCF7] px-3 py-2 text-[#25221F]"
          >
            <option value="ALL">All Statuses</option>
            <option value="__PENDING__">Pending</option>
            <option value="__IN_PROGRESS__">In Progress</option>
            <option value="__RESOLVED__">Resolved</option>
            <option value="__DISPUTED__">Disputed / Reopened</option>
          </select>

          {availableOfficers.length > 0 && (
            <select
              aria-label="Filter by assigned officer"
              value={assignedOfficerFilter}
              onChange={(e) => setAssignedOfficerFilter(e.target.value)}
              className="rounded-xl border border-[#DFD2C3] bg-[#FFFCF7] px-3 py-2 text-[#25221F]"
            >
              <option value="ALL">All Assigned Officers</option>
              <option value="__UNASSIGNED__">Unassigned</option>
              {availableOfficers.map((o) => (
                <option key={o.user_id} value={o.user_id}>
                  {o.full_name} ({o.role})
                </option>
              ))}
            </select>
          )}

          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="rounded-xl border border-[#DFD2C3] bg-[#FFFCF7] px-3 py-2 text-[#25221F]"
            aria-label="From date"
          />
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="rounded-xl border border-[#DFD2C3] bg-[#FFFCF7] px-3 py-2 text-[#25221F]"
            aria-label="To date"
          />
          <button
            type="button"
            onClick={() => {
              setDeptFilter(
                session.role === "DEPT_OFFICER" && session.departmentIds?.length === 1
                  ? session.departmentIds[0]
                  : "ALL"
              );
              setCatFilter("ALL");
              setStatusFilter("ALL");
              setSlaStateFilter("ALL");
              setPriorityFilter("ALL");
              setCityFilter("ALL");
              setTalukaFilter("ALL");
              setLocalityFilter("ALL");
              setAssignedOfficerFilter("ALL");
              setConfirmedOnly(false);
              setDateFrom("");
              setDateTo("");
              setSelectedTaluka(null);
              setActiveKpi("TOTAL");
            }}
            className="rounded-xl border border-[#DFD2C3] bg-[#FAF5EE] px-3 py-2 font-semibold text-[#25221F] hover:bg-[#F2E7DA] cursor-pointer"
          >
            Reset Filters
          </button>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
          {error}
        </div>
      )}

      {/* 2. SIX HORIZONTALLY ARRANGED KPI SUMMARY CARDS */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {[
          { key: "TOTAL", label: "Total Grievances", value: summary.total, icon: Layers, tone: "text-[#25221F]" },
          { key: "INCIDENTS", label: "Total Incidents", value: summary.totalIncidents ?? 0, icon: GitMerge, tone: "text-[#C65325]" },
          { key: "ACTIVE", label: "Active Grievances", value: summary.open, icon: Activity, tone: "text-blue-700" },
          { key: "RESOLVED", label: "Resolved Grievances", value: summary.resolved, icon: CheckCircle2, tone: "text-emerald-700" },
          { key: "OVERDUE", label: "Overdue Grievances", value: summary.breached, icon: AlertTriangle, tone: "text-red-700" },
          { key: "GROUPED", label: "Grouped Incidents", value: summary.groupedGrievances ?? 0, icon: MapPin, tone: "text-amber-700" },
        ].map((card) => {
          const active = activeKpi === card.key;
          return (
            <button
              key={card.key}
              type="button"
              onClick={() => applyKpiFilter(card.key)}
              className={`text-left rounded-2xl border p-4 shadow-2xs transition cursor-pointer ${
                active
                  ? "border-[#C65325] bg-[#FFF8F4] ring-1 ring-[#C65325]/30"
                  : "border-[#E7DDD1] bg-white hover:border-[#C65325]/60"
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-[11px] font-semibold text-[#6E655D] truncate">
                  {card.label}
                </span>
                <card.icon className={`h-4 w-4 shrink-0 ${card.tone}`} />
              </div>
              <div className={`mt-2 text-2xl font-bold tabular-nums ${card.tone}`}>
                {loading ? "—" : card.value}
              </div>
            </button>
          );
        })}
      </div>

      {/* 3. MAIN INTERACTIVE MAP (CENTRE-LEFT) + 4. RIGHT-SIDE ANALYTICS */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 items-start">
        {/* Centre-Left Large Map Panel */}
        <div className="lg:col-span-8 space-y-4">
          <div
            ref={mapPanelRef}
            className="rounded-2xl border border-[#E7DDD1] bg-white p-4 shadow-2xs space-y-3"
          >
            {/* Map Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Department quick filter"
                  value={deptFilter}
                  disabled={session.role === "DEPT_OFFICER" && (session.departmentIds?.length ?? 0) <= 1}
                  onChange={(e) => setDeptFilter(e.target.value)}
                  className="rounded-xl border border-[#DFD2C3] bg-[#FFFCF7] px-3 py-1.5 text-xs font-semibold text-[#25221F]"
                >
                  <option value="ALL">All Departments</option>
                  {departments.map((d) => (
                    <option key={d.department_id} value={d.department_id}>
                      {d.department_name}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={() => setShowHeatmap((v) => !v)}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                    showHeatmap
                      ? "border-[#C65325] bg-[#C65325] text-white"
                      : "border-[#DFD2C3] bg-[#FFFCF7] text-[#25221F]"
                  }`}
                >
                  <Flame className="h-3.5 w-3.5" />
                  Heatmap
                </button>

                <button
                  type="button"
                  onClick={() => setShowIncidentClusters((v) => !v)}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                    showIncidentClusters
                      ? "border-[#C65325] bg-[#FFF4EE] text-[#C65325]"
                      : "border-[#DFD2C3] bg-[#FFFCF7] text-[#6E655D]"
                  }`}
                >
                  <GitMerge className="h-3.5 w-3.5" />
                  AI Incidents ({incidentClusters.length})
                </button>
              </div>

              <button
                type="button"
                onClick={() => void toggleFullscreen()}
                className="inline-flex items-center gap-1 rounded-xl border border-[#DFD2C3] bg-[#FFFCF7] px-3 py-1.5 text-xs font-semibold text-[#25221F] hover:bg-[#FAF5EE] cursor-pointer"
              >
                {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
                {isFullscreen ? "Exit Fullscreen" : "Fullscreen"}
              </button>
            </div>

            <LeafletSlaMap
              markers={activeMarkers}
              talukas={talukas}
              selectedTaluka={selectedTaluka}
              onSelectTaluka={setSelectedTaluka}
              onSelectCase={setSelectedCase}
              onOpenCase={onOpenCase}
              isDark={isDark}
              showHeatmap={showHeatmap}
              showIncidentClusters={showIncidentClusters}
              incidentClusters={incidentClusters}
              heightClass={isFullscreen ? "h-[82vh]" : "h-[540px]"}
            />

            {/* Map Legend */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-[#5A534D]">
              <div className="flex flex-wrap items-center gap-3">
                <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-[#DC2626]" /> Overdue / Breached</span>
                <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-[#EA580C]" /> Approaching SLA</span>
                <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-[#2563EB]" /> Active / On Track</span>
                <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-[#16A34A]" /> Resolved</span>
                <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded-full bg-[#C65325] border border-white shadow-2xs" /> AI Incident Cluster</span>
              </div>
              <span>{activeMarkers.length} mapped grievances</span>
            </div>
          </div>

          {/* 5. MARKER CLICK GRIEVANCE DETAIL + BEFORE/AFTER PHOTOS */}
          {selectedCase && (
            <div className="rounded-2xl border border-[#E7DDD1] bg-white p-5 shadow-2xs space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#F0E8DE] pb-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm font-bold text-[#C65325]">
                      {selectedCase.grievance_id}
                    </span>
                    <span className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${SLA_BADGE_CLASSES[selectedCase.sla_state] ?? ""}`}>
                      {selectedCase.sla_state}
                    </span>
                    {selectedCase.incident_id && (
                      <span className="rounded-full border border-[#F2D5C8] bg-[#FFF4EE] px-2.5 py-0.5 text-[10px] font-bold text-[#C65325]">
                        Incident {selectedCase.incident_id}
                      </span>
                    )}
                  </div>
                  <h3 className="mt-1 font-serif text-base font-bold text-[#25221F]">
                    {selectedCase.title}
                  </h3>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenCase(selectedCase.grievance_id)}
                    className="rounded-xl bg-[#C65325] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#AE451C] cursor-pointer"
                  >
                    View Full Grievance
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedCase(null)}
                    className="rounded-lg p-1.5 text-[#6E655D] hover:bg-[#FAF5EE]"
                    aria-label="Close marker details"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                <div>
                  <div className="text-[#6E655D]">Department</div>
                  <div className="font-semibold text-[#25221F]">{selectedCase.department_name}</div>
                </div>
                <div>
                  <div className="text-[#6E655D]">Location</div>
                  <div className="font-semibold text-[#25221F]">
                    {selectedCase.locality}, {selectedCase.taluka}
                  </div>
                </div>
                <div>
                  <div className="text-[#6E655D]">Priority &amp; Status</div>
                  <div className="font-semibold text-[#25221F]">
                    {selectedCase.priority} &bull; {selectedCase.status}
                  </div>
                </div>
                <div>
                  <div className="text-[#6E655D]">Registration Date</div>
                  <div className="font-semibold text-[#25221F]">{selectedCase.submission_date}</div>
                </div>
                <div>
                  <div className="text-[#6E655D]">Assigned Officer</div>
                  <div className="font-semibold text-[#25221F]">{selectedCase.assigned_officer_name}</div>
                </div>
              </div>

              {/* Before & After Work Photos when available */}
              <WorkPhotoDocumentation
                grievanceId={selectedCase.grievance_id}
                mode={session.role === "CITIZEN" ? "CITIZEN" : session.role === "DEPT_STAFF" ? "STAFF" : "OFFICER"}
              />
            </div>
          )}
        </div>

        {/* 4. RIGHT-SIDE FOUR COMPACT ANALYTICS CARDS */}
        <div className="lg:col-span-4 space-y-4">
          {/* A. Area-wise Grievance Ranking */}
          <div className="rounded-2xl border border-[#E7DDD1] bg-white p-4 shadow-2xs space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-1.5 text-sm font-bold text-[#25221F]">
                <MapPin className="h-4 w-4 text-[#C65325]" />
                Area-wise Grievance Ranking
              </h2>
              {(localityFilter !== "ALL" || talukaFilter !== "ALL") ? (
                <button
                  type="button"
                  onClick={() => {
                    setLocalityFilter("ALL");
                    setTalukaFilter("ALL");
                    setSelectedTaluka(null);
                  }}
                  className="text-[11px] font-semibold text-[#C65325] hover:underline cursor-pointer"
                >
                  Clear area
                </button>
              ) : (
                <span className="text-[11px] text-[#6E655D]">Click to filter</span>
              )}
            </div>
            <div className="space-y-2 text-xs">
              {loading && analytics.areaRanking.length === 0 ? (
                <div className="space-y-2 animate-pulse">
                  {[1, 2, 3, 4].map((i) => (
                    <div key={i} className="h-7 rounded-lg bg-[#FAF5EE]" />
                  ))}
                </div>
              ) : analytics.areaRanking.length === 0 ? (
                <p className="text-[#6E655D]">No area data for current filters.</p>
              ) : (
                analytics.areaRanking.map((a, idx) => {
                  const isAreaSelected =
                    (localityFilter !== "ALL" && localityFilter === a.area) ||
                    (localityFilter === "ALL" && talukaFilter === a.taluka && a.area === a.taluka);
                  return (
                    <button
                      key={`${a.area}-${a.taluka}-${idx}`}
                      type="button"
                      onClick={() => {
                        if (isAreaSelected) {
                          setLocalityFilter("ALL");
                          setTalukaFilter("ALL");
                          setSelectedTaluka(null);
                        } else if (a.area && a.area !== a.taluka) {
                          setLocalityFilter(a.area);
                          setTalukaFilter(a.taluka);
                          setSelectedTaluka(a.taluka);
                        } else {
                          setLocalityFilter("ALL");
                          setTalukaFilter(a.taluka);
                          setSelectedTaluka(a.taluka);
                        }
                      }}
                      className={`w-full text-left rounded-lg p-1.5 -mx-1.5 transition cursor-pointer space-y-1 ${
                        isAreaSelected ? "bg-[#FFF4EE] ring-1 ring-[#C65325]/40" : "hover:bg-[#FAF5EE]"
                      }`}
                    >
                      <div className="flex justify-between">
                        <span className="truncate font-semibold text-[#25221F] max-w-[72%]">
                          {idx + 1}. {a.area}
                        </span>
                        <span className="font-mono font-bold text-[#C65325] tabular-nums">{a.count}</span>
                      </div>
                      <div className="h-2 rounded-full bg-[#F7ECDF] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#C65325] transition-all duration-300"
                          style={{ width: `${Math.round((a.count / maxAreaCount) * 100)}%` }}
                        />
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* B. Grievance Status Distribution (Donut Chart) */}
          <div className="rounded-2xl border border-[#E7DDD1] bg-white p-4 shadow-2xs space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-1.5 text-sm font-bold text-[#25221F]">
                <Clock className="h-4 w-4 text-[#C65325]" />
                Grievance Status Distribution
              </h2>
              {statusFilter !== "ALL" && (
                <button
                  type="button"
                  onClick={() => setStatusFilter("ALL")}
                  className="text-[11px] font-semibold text-[#C65325] hover:underline cursor-pointer"
                >
                  Clear status
                </button>
              )}
            </div>
            <StatusDonutChart
              dist={analytics.statusDistribution}
              activeStatus={statusFilter}
              onSelectStatus={(tok) =>
                setStatusFilter((prev) => (prev === tok ? "ALL" : tok))
              }
            />
          </div>

          {/* C. Department-wise Grievances (Bar Chart) */}
          <div className="rounded-2xl border border-[#E7DDD1] bg-white p-4 shadow-2xs space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-1.5 text-sm font-bold text-[#25221F]">
                <Building2 className="h-4 w-4 text-[#C65325]" />
                Department-wise Grievances
              </h2>
              {deptFilter !== "ALL" && !(session.role === "DEPT_OFFICER" && (session.departmentIds?.length ?? 0) <= 1) && (
                <button
                  type="button"
                  onClick={() => setDeptFilter("ALL")}
                  className="text-[11px] font-semibold text-[#C65325] hover:underline cursor-pointer"
                >
                  Clear dept
                </button>
              )}
            </div>
            <div className="space-y-1.5 text-xs max-h-64 overflow-y-auto pr-1">
              {analytics.departmentDistribution.length === 0 ? (
                <p className="text-[#6E655D]">No department data for current filters.</p>
              ) : (
                analytics.departmentDistribution.map((d) => {
                  const isDeptSelected = deptFilter === d.department_id;
                  const deptLocked = session.role === "DEPT_OFFICER" && (session.departmentIds?.length ?? 0) <= 1;
                  return (
                    <button
                      key={d.department_id}
                      type="button"
                      disabled={deptLocked}
                      onClick={() =>
                        setDeptFilter((prev) => (prev === d.department_id ? "ALL" : d.department_id))
                      }
                      className={`w-full text-left rounded-lg p-1.5 -mx-1.5 transition space-y-1 ${
                        deptLocked ? "cursor-default" : "cursor-pointer"
                      } ${isDeptSelected ? "bg-[#FFF4EE] ring-1 ring-[#C65325]/40" : "hover:bg-[#FAF5EE]"}`}
                    >
                      <div className="flex justify-between">
                        <span className="truncate text-[#3D3732] max-w-[78%]">{d.department_name}</span>
                        <span className="font-mono font-bold text-[#25221F] tabular-nums">{d.count}</span>
                      </div>
                      <div className="h-2 rounded-full bg-[#F3ECE3] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#8C4A2B] transition-all duration-300"
                          style={{ width: `${Math.round((d.count / maxDeptCount) * 100)}%` }}
                        />
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* D. Major Grievance Categories */}
          <div className="rounded-2xl border border-[#E7DDD1] bg-white p-4 shadow-2xs space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-1.5 text-sm font-bold text-[#25221F]">
                <BarChart3 className="h-4 w-4 text-[#C65325]" />
                Major Grievance Categories
              </h2>
              {catFilter !== "ALL" && (
                <button
                  type="button"
                  onClick={() => setCatFilter("ALL")}
                  className="text-[11px] font-semibold text-[#C65325] hover:underline cursor-pointer"
                >
                  Clear category
                </button>
              )}
            </div>
            <div className="space-y-1.5 text-xs">
              {analytics.categoryDistribution.length === 0 ? (
                <p className="text-[#6E655D]">No category data for current filters.</p>
              ) : (
                analytics.categoryDistribution.map((c) => {
                  const isCatSelected = Boolean(c.category_id && catFilter === c.category_id);
                  return (
                    <button
                      key={c.category_id || c.category}
                      type="button"
                      disabled={!c.category_id}
                      onClick={() => {
                        if (!c.category_id) return;
                        setCatFilter((prev) => (prev === c.category_id ? "ALL" : c.category_id!));
                      }}
                      className={`w-full text-left rounded-lg p-1.5 -mx-1.5 transition cursor-pointer space-y-1 ${
                        isCatSelected ? "bg-[#FFF4EE] ring-1 ring-[#C65325]/40" : "hover:bg-[#FAF5EE]"
                      }`}
                    >
                      <div className="flex justify-between">
                        <span className="truncate text-[#3D3732] max-w-[78%]">{c.category}</span>
                        <span className="font-mono font-bold text-[#25221F] tabular-nums">{c.count}</span>
                      </div>
                      <div className="h-2 rounded-full bg-[#F7ECDF] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-amber-600 transition-all duration-300"
                          style={{ width: `${Math.round((c.count / maxCatCount) * 100)}%` }}
                        />
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
