"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Clock,
  Flame,
  Info,
  Loader2,
  MapPin,
  RefreshCw,
  Search,
  Settings2,
  ShieldAlert,
  TrendingUp,
  X,
} from "lucide-react";
import type {
  HotspotConfig,
  HotspotSeverityLevel,
  HotspotStatus,
  HotspotSummaryDTO,
  TimeWindowKey,
} from "@/lib/hotspots/hotspot-types";
import type { MapHotspotPoint } from "./HotspotLeafletMap";

const HotspotLeafletMap = dynamic(() => import("./HotspotLeafletMap"), {
  ssr: false,
  loading: () => (
    <div className="h-[340px] w-full rounded-xl border border-[#E7DDD1] bg-[#FAF5EE] flex items-center justify-center text-sm text-[#6E655D]">
      Loading interactive hotspot map...
    </div>
  ),
});

interface DashboardResponse {
  ok: boolean;
  overview: {
    total: number;
    critical: number;
    high: number;
    emerging: number;
    recurringAfterResolution: number;
    insufficientData: number;
  };
  hotspots: HotspotSummaryDTO[];
  allMapHotspots: MapHotspotPoint[];
  pagination: { page: number; pageSize: number; total: number; totalPages: number };
  facets: { categories: string[] };
  charts: {
    byCategory: Array<{ name: string; count: number }>;
    byDepartment: Array<{ name: string; count: number }>;
    byWard: Array<{ name: string; count: number }>;
    bySeverity: Array<{ name: string; count: number }>;
  };
  config: HotspotConfig;
  lastAnalysisAt: string | null;
  lastAnalysisDurationMs: number | null;
}

interface HotspotDetailResponse {
  ok: boolean;
  hotspot: HotspotSummaryDTO;
  insights: Array<{
    id: string;
    insight_type: string;
    explanation: string;
    suggested_action: string;
    evidence_reference: string;
    suggested_department_id: string | null;
    suggested_priority: string;
    human_verification_required: boolean;
    is_hypothesis: boolean;
    confidence: number;
  }>;
  metrics: Array<{
    period_key: string;
    complaint_count: number;
    distinct_citizen_count: number;
    recurrence_count: number;
    growth_rate: number;
  }>;
  timeline: Array<{ date: string; count: number; resolved: number; recurring: number }>;
  linkedGrievances: Array<{
    grievance_id: string;
    category: string;
    subcategory: string;
    status: string;
    priority: string;
    submission_date: string;
    resolution_date: string | null;
    resolution_text: string | null;
    reopen_count: number;
    locality: string;
    complaint_excerpt: string;
    relationship_type: string;
    matching_confidence: number;
    is_duplicate_of: string | null;
  }>;
}

function severityBadge(level: HotspotSeverityLevel) {
  switch (level) {
    case "CRITICAL":
      return "bg-red-50 text-red-800 border-red-200";
    case "HIGH":
      return "bg-orange-50 text-[#C65325] border-orange-200";
    case "MODERATE":
      return "bg-amber-50 text-amber-800 border-amber-200";
    default:
      return "bg-blue-50 text-blue-800 border-blue-200";
  }
}

function patternLabel(p: string): string {
  switch (p) {
    case "HIGH_FREQUENCY":
      return "High Frequency";
    case "SLOWLY_GROWING":
      return "Slowly Growing";
    case "SUDDEN_OUTBREAK":
      return "Sudden Outbreak";
    case "PERSISTENT_UNRESOLVED":
      return "Persistent Unresolved";
    case "REPEATED_REPAIR_FAILURE":
      return "Repeated After Resolution";
    case "SEASONAL_PATTERN":
      return "Possible Seasonal Pattern";
    case "MULTI_CATEGORY":
      return "Multi-Category Locality";
    case "DEPARTMENTAL_HOTSPOT":
      return "Departmental Hotspot";
    case "CRITICAL_INFRASTRUCTURE":
      return "Critical Safety / Infra";
    case "EMERGING_HOTSPOT":
      return "Emerging Hotspot";
    default:
      return p;
  }
}

export function HotspotsPanel() {
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [windowKey, setWindowKey] = useState<TimeWindowKey>("30d");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [category, setCategory] = useState("ALL");
  const [severity, setSeverity] = useState("ALL");
  const [pattern, setPattern] = useState("ALL");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<"score_desc" | "count_desc" | "recent_desc" | "recurrence_desc">("score_desc");
  const [page, setPage] = useState(1);

  const [selectedHotspotId, setSelectedHotspotId] = useState<string | null>(null);
  const [detail, setDetail] = useState<HotspotDetailResponse | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [statusUpdating, setStatusUpdating] = useState(false);

  const [showConfigModal, setShowConfigModal] = useState(false);
  const [configDraft, setConfigDraft] = useState<HotspotConfig | null>(null);
  const [savingConfig, setSavingConfig] = useState(false);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        window: windowKey,
        category,
        severity,
        pattern,
        sort,
        page: String(page),
        pageSize: "10",
      });
      if (search.trim()) qs.set("search", search.trim());
      if (windowKey === "custom") {
        if (customFrom) qs.set("from", customFrom);
        if (customTo) qs.set("to", customTo);
      }
      const res = await fetch(`/api/admin/hotspots?${qs.toString()}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || "Failed to load hotspot analytics.");
      }
      setData(json as DashboardResponse);
      setConfigDraft(json.config);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load hotspot analytics.");
    } finally {
      setLoading(false);
    }
  }, [windowKey, customFrom, customTo, category, severity, pattern, search, sort, page]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const handleManualRefresh = async () => {
    setRefreshing(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/hotspots", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "REFRESH" }),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error || "Refresh failed.");
      }
      await loadDashboard();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Refresh failed.");
    } finally {
      setRefreshing(false);
    }
  };

  const openHotspotDetail = useCallback(async (hotspotId: string) => {
    setSelectedHotspotId(hotspotId);
    setDetailLoading(true);
    setDetail(null);
    try {
      const res = await fetch(`/api/admin/hotspots/${encodeURIComponent(hotspotId)}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (res.ok) {
        setDetail(json as HotspotDetailResponse);
      }
    } finally {
      setDetailLoading(false);
    }
  }, []);

  const handleStatusChange = async (status: HotspotStatus) => {
    if (!selectedHotspotId) return;
    setStatusUpdating(true);
    try {
      const res = await fetch(`/api/admin/hotspots/${encodeURIComponent(selectedHotspotId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      if (res.ok) {
        await Promise.all([openHotspotDetail(selectedHotspotId), loadDashboard()]);
      }
    } finally {
      setStatusUpdating(false);
    }
  };

  const handleSaveConfig = async () => {
    if (!configDraft) return;
    setSavingConfig(true);
    try {
      const res = await fetch("/api/admin/hotspots", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "UPDATE_CONFIG", config: configDraft }),
      });
      if (res.ok) {
        setShowConfigModal(false);
        await loadDashboard();
      }
    } finally {
      setSavingConfig(false);
    }
  };

  const unmappedHotspots = useMemo(
    () =>
      (data?.allMapHotspots ?? []).filter(
        (h) => typeof h.latitude !== "number" || typeof h.longitude !== "number"
      ),
    [data]
  );

  const mappedHotspotsCount = useMemo(
    () => (data?.allMapHotspots ?? []).length - unmappedHotspots.length,
    [data, unmappedHotspots]
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 rounded-2xl border border-[#E7DDD1] bg-[#FFFCF7] p-5 shadow-sm lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full border border-[#F2D5C8] bg-[#FFF4EE] px-3 py-1 text-xs font-semibold text-[#C65325]">
            <Flame className="h-3.5 w-3.5" />
            E6 Civic Problem Intelligence
          </div>
          <h1 className="mt-2 font-serif text-2xl font-bold text-[#25221F]">
            Recurring Hotspots &amp; Civic Problem Intelligence
          </h1>
          <p className="mt-1 text-sm text-[#6E655D]">
            Detects geographical, departmental, temporal, and post-resolution recurring patterns with duplicate suppression and privacy-preserving aggregation.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {data?.lastAnalysisAt && (
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#E7DDD1] bg-white px-3 py-1.5 text-xs text-[#5A534D]">
              <Clock className="h-3.5 w-3.5 text-[#C65325]" />
              Last run: {new Date(data.lastAnalysisAt).toLocaleString()}
              {data.lastAnalysisDurationMs !== null ? ` (${data.lastAnalysisDurationMs}ms)` : ""}
            </span>
          )}
          <button
            type="button"
            onClick={() => setShowConfigModal(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#DFD2C3] bg-white px-3.5 py-2 text-xs font-semibold text-[#25221F] hover:bg-[#FAF5EE] transition"
          >
            <Settings2 className="h-4 w-4 text-[#C65325]" />
            Thresholds
          </button>
          <button
            type="button"
            onClick={handleManualRefresh}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#C65325] px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-[#AE451C] disabled:opacity-60 transition"
          >
            {refreshing ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
            Run Detection Now
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </div>
      )}

      {/* Overview KPI Cards */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
        {[
          { label: "Total Hotspots", value: data?.overview.total ?? 0, icon: Flame, tone: "text-[#25221F]" },
          { label: "Critical Hotspots", value: data?.overview.critical ?? 0, icon: ShieldAlert, tone: "text-red-700" },
          { label: "High-Priority", value: data?.overview.high ?? 0, icon: AlertTriangle, tone: "text-[#C65325]" },
          { label: "Emerging", value: data?.overview.emerging ?? 0, icon: TrendingUp, tone: "text-amber-700" },
          { label: "Recurring Post-Fix", value: data?.overview.recurringAfterResolution ?? 0, icon: Activity, tone: "text-purple-700" },
          { label: "Insufficient Data", value: data?.overview.insufficientData ?? 0, icon: Info, tone: "text-slate-600" },
        ].map((card) => (
          <div
            key={card.label}
            className="rounded-2xl border border-[#E7DDD1] bg-white p-4 shadow-sm hover:shadow-md transition"
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-[#756C63]">
                {card.label}
              </span>
              <card.icon className={`h-4 w-4 ${card.tone}`} />
            </div>
            <div className={`mt-2 text-2xl font-bold ${card.tone}`}>
              {loading ? "—" : card.value}
            </div>
          </div>
        ))}
      </div>

      {/* Filters & Time Window */}
      <div className="rounded-2xl border border-[#E7DDD1] bg-white p-4 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-[#5A534D] mr-1">Time Window:</span>
          {(["24h", "7d", "30d", "90d", "6m", "12m", "custom"] as TimeWindowKey[]).map((w) => (
            <button
              key={w}
              type="button"
              onClick={() => {
                setWindowKey(w);
                setPage(1);
              }}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                windowKey === w
                  ? "bg-[#C65325] text-white"
                  : "border border-[#E7DDD1] bg-[#FFFCF7] text-[#4B453F] hover:bg-[#FAF1E6]"
              }`}
            >
              {w === "custom" ? "Custom" : w.toUpperCase()}
            </button>
          ))}
          {windowKey === "custom" && (
            <div className="flex items-center gap-2 ml-2">
              <input
                type="date"
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
                className="rounded-lg border border-[#DFD2C3] px-2.5 py-1 text-xs"
              />
              <span className="text-xs text-[#6E655D]">to</span>
              <input
                type="date"
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
                className="rounded-lg border border-[#DFD2C3] px-2.5 py-1 text-xs"
              />
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="relative">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-[#8A8076]" />
            <input
              type="text"
              placeholder="Search location, ID, category..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="w-full rounded-xl border border-[#DFD2C3] bg-[#FFFCF7] pl-9 pr-3 py-2 text-xs text-[#25221F] focus:border-[#C65325] focus:outline-none"
            />
          </div>
          <select
            value={category}
            onChange={(e) => {
              setCategory(e.target.value);
              setPage(1);
            }}
            className="rounded-xl border border-[#DFD2C3] bg-[#FFFCF7] px-3 py-2 text-xs text-[#25221F]"
          >
            <option value="ALL">All Categories</option>
            {(data?.facets.categories ?? []).map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <select
            value={severity}
            onChange={(e) => {
              setSeverity(e.target.value);
              setPage(1);
            }}
            className="rounded-xl border border-[#DFD2C3] bg-[#FFFCF7] px-3 py-2 text-xs text-[#25221F]"
          >
            <option value="ALL">All Severities</option>
            <option value="CRITICAL">Critical (75–100)</option>
            <option value="HIGH">High (50–74)</option>
            <option value="MODERATE">Moderate (25–49)</option>
            <option value="LOW">Low (0–24)</option>
          </select>
          <select
            value={pattern}
            onChange={(e) => {
              setPattern(e.target.value);
              setPage(1);
            }}
            className="rounded-xl border border-[#DFD2C3] bg-[#FFFCF7] px-3 py-2 text-xs text-[#25221F]"
          >
            <option value="ALL">All Patterns</option>
            <option value="HIGH_FREQUENCY">High Frequency</option>
            <option value="SUDDEN_OUTBREAK">Sudden Outbreak</option>
            <option value="SLOWLY_GROWING">Slowly Growing</option>
            <option value="EMERGING_HOTSPOT">Emerging Hotspot</option>
            <option value="REPEATED_REPAIR_FAILURE">Repeated After Resolution</option>
            <option value="PERSISTENT_UNRESOLVED">Persistent Unresolved</option>
            <option value="SEASONAL_PATTERN">Possible Seasonal Pattern</option>
            <option value="MULTI_CATEGORY">Multi-Category Locality</option>
            <option value="CRITICAL_INFRASTRUCTURE">Critical Safety / Infra</option>
          </select>
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as typeof sort)}
            className="rounded-xl border border-[#DFD2C3] bg-[#FFFCF7] px-3 py-2 text-xs text-[#25221F]"
          >
            <option value="score_desc">Sort: Highest Score</option>
            <option value="count_desc">Sort: Most Complaints</option>
            <option value="recurrence_desc">Sort: Most Recurrences</option>
            <option value="recent_desc">Sort: Most Recent</option>
          </select>
        </div>
      </div>

      {/* Map + Locality Fallback Table */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 rounded-2xl border border-[#E7DDD1] bg-white p-4 shadow-sm">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-2 font-serif text-base font-bold text-[#25221F]">
              <MapPin className="h-4 w-4 text-[#C65325]" />
              Geographical Hotspot Clusters ({mappedHotspotsCount} mapped)
            </h2>
            <span className="text-[11px] text-[#756C63]">
              Clustered by coordinate proximity (no fabricated coordinates)
            </span>
          </div>
          <HotspotLeafletMap
            points={data?.allMapHotspots ?? []}
            onSelectHotspot={(id) => void openHotspotDetail(id)}
          />
        </div>

        <div className="rounded-2xl border border-[#E7DDD1] bg-white p-4 shadow-sm flex flex-col">
          <h2 className="flex items-center gap-2 font-serif text-base font-bold text-[#25221F] mb-2">
            <Info className="h-4 w-4 text-[#C65325]" />
            Locality-Only Hotspots ({unmappedHotspots.length})
          </h2>
          <p className="text-xs text-[#6E655D] mb-3">
            Hotspots without GPS coordinates are listed here using normalized ward/locality matching with lower location confidence.
          </p>
          <div className="flex-1 overflow-y-auto max-h-[270px] space-y-2 pr-1">
            {unmappedHotspots.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#DFD2C3] p-4 text-center text-xs text-[#756C63]">
                All detected hotspots in this window have coordinate clusters.
              </div>
            ) : (
              unmappedHotspots.map((u) => (
                <button
                  key={u.hotspot_id}
                  type="button"
                  onClick={() => void openHotspotDetail(u.hotspot_id)}
                  className="w-full text-left rounded-xl border border-[#E7DDD1] bg-[#FFFCF7] p-3 hover:border-[#C65325] transition"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#25221F] truncate">{u.location_name}</span>
                    <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${severityBadge(u.severity_level)}`}>
                      {u.hotspot_score}
                    </span>
                  </div>
                  <div className="mt-1 text-[11px] text-[#6E655D]">
                    {u.primary_category} &bull; {u.complaint_count} complaints ({u.location_precision})
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Distribution & Trend Charts */}
      {data && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {[
            { title: "Category-wise Complaints", items: data.charts.byCategory, barClass: "bg-[#C65325]" },
            { title: "Department-wise Concentration", items: data.charts.byDepartment, barClass: "bg-[#8C4A2B]" },
            { title: "Ward / Locality Concentration", items: data.charts.byWard, barClass: "bg-amber-600" },
          ].map((chart) => {
            const maxVal = Math.max(1, ...chart.items.map((i) => i.count));
            return (
              <div key={chart.title} className="rounded-2xl border border-[#E7DDD1] bg-white p-4 shadow-sm">
                <h3 className="flex items-center gap-1.5 text-sm font-bold text-[#25221F] mb-3">
                  <BarChart3 className="h-4 w-4 text-[#C65325]" />
                  {chart.title}
                </h3>
                {chart.items.length === 0 ? (
                  <p className="text-xs text-[#756C63]">Insufficient data for this window.</p>
                ) : (
                  <div className="space-y-2.5">
                    {chart.items.slice(0, 6).map((item) => (
                      <div key={item.name}>
                        <div className="flex justify-between text-xs mb-1">
                          <span className="truncate font-medium text-[#3D3732] max-w-[75%]">{item.name}</span>
                          <span className="font-mono font-semibold text-[#25221F]">{item.count}</span>
                        </div>
                        <div className="h-2 w-full rounded-full bg-[#F3ECE3] overflow-hidden">
                          <div
                            className={`h-full rounded-full ${chart.barClass}`}
                            style={{ width: `${Math.round((item.count / maxVal) * 100)}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Hotspot Table */}
      <div className="rounded-2xl border border-[#E7DDD1] bg-white shadow-sm overflow-hidden">
        <div className="border-b border-[#E7DDD1] bg-[#FFFCF7] px-5 py-3.5 flex items-center justify-between">
          <h2 className="font-serif text-base font-bold text-[#25221F]">
            Detected Recurring Hotspots ({data?.pagination.total ?? 0})
          </h2>
          <span className="text-xs text-[#6E655D]">
            Page {data?.pagination.page ?? 1} of {data?.pagination.totalPages ?? 1}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#E7DDD1] bg-[#FAF5EE] text-[11px] uppercase tracking-wider text-[#6E655D]">
              <tr>
                <th className="px-4 py-3">Hotspot / Location</th>
                <th className="px-4 py-3">Category &amp; Dept</th>
                <th className="px-4 py-3">Volume &amp; Citizens</th>
                <th className="px-4 py-3">Recurrence &amp; Trend</th>
                <th className="px-4 py-3">Score &amp; Confidence</th>
                <th className="px-4 py-3">Patterns</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0E8DE]">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-sm text-[#6E655D]">
                    Analysing recurring complaint clusters...
                  </td>
                </tr>
              ) : (data?.hotspots.length ?? 0) === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-sm text-[#6E655D]">
                    No recurring hotspots match the selected filters.
                  </td>
                </tr>
              ) : (
                data!.hotspots.map((h) => (
                  <tr key={h.hotspot_id} className="hover:bg-[#FFFCF7] transition">
                    <td className="px-4 py-3.5 align-top">
                      <div className="font-mono text-[11px] font-semibold text-[#C65325]">{h.hotspot_id}</div>
                      <div className="font-bold text-[#25221F] mt-0.5">{h.location_name}</div>
                      <div className="text-[11px] text-[#6E655D]">
                        {h.taluka || "Nanded"} &bull; {h.location_precision}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 align-top">
                      <div className="font-semibold text-[#25221F]">{h.primary_category}</div>
                      <div className="text-[11px] text-[#6E655D] mt-0.5">{h.department_name || "Unassigned"}</div>
                      {h.related_categories.length > 0 && (
                        <div className="text-[10px] text-amber-800 mt-1">
                          +{h.related_categories.length} related in locality
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3.5 align-top">
                      <div className="font-semibold text-[#25221F]">{h.complaint_count} effective</div>
                      <div className="text-[11px] text-[#6E655D]">{h.distinct_citizen_count} distinct citizens</div>
                      {h.duplicate_suppressed_count > 0 && (
                        <div className="text-[10px] text-amber-700">{h.duplicate_suppressed_count} dupes suppressed</div>
                      )}
                    </td>
                    <td className="px-4 py-3.5 align-top">
                      <div className="font-semibold text-[#25221F]">{h.recurrence_count} post-fix</div>
                      <div className="text-[11px] text-[#6E655D]">Trend: {h.trend_direction}</div>
                      <div className="text-[10px] text-[#8A8076]">
                        Last: {h.last_reported_at.slice(0, 10)}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 align-top">
                      <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${severityBadge(h.severity_level)}`}>
                        {h.hotspot_score}/100 &bull; {h.severity_level}
                      </span>
                      <div className="text-[11px] text-[#6E655D] mt-1">
                        Confidence: {Math.round(h.confidence_score * 100)}% &bull; Coverage: {Math.round(h.data_coverage * 100)}%
                      </div>
                    </td>
                    <td className="px-4 py-3.5 align-top">
                      <div className="flex flex-wrap gap-1 max-w-[200px]">
                        {h.pattern_types.slice(0, 3).map((p) => (
                          <span
                            key={p}
                            className="rounded-md border border-[#E7DDD1] bg-[#FAF5EE] px-1.5 py-0.5 text-[10px] font-medium text-[#4B453F]"
                          >
                            {patternLabel(p)}
                          </span>
                        ))}
                        {h.is_bulk_flagged && (
                          <span className="rounded-md border border-red-200 bg-red-50 px-1.5 py-0.5 text-[10px] font-semibold text-red-700">
                            Burst Flagged
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 align-top text-right">
                      <button
                        type="button"
                        onClick={() => void openHotspotDetail(h.hotspot_id)}
                        className="rounded-lg bg-[#C65325] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#AE451C] transition"
                      >
                        View Details
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {data && data.pagination.totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-[#E7DDD1] px-5 py-3 bg-[#FFFCF7]">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded-lg border border-[#DFD2C3] bg-white px-3 py-1 text-xs font-semibold disabled:opacity-50"
            >
              Previous
            </button>
            <span className="text-xs text-[#5A534D]">
              Page {page} of {data.pagination.totalPages}
            </span>
            <button
              type="button"
              disabled={page >= data.pagination.totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="rounded-lg border border-[#DFD2C3] bg-white px-3 py-1 text-xs font-semibold disabled:opacity-50"
            >
              Next
            </button>
          </div>
        )}
      </div>

      {/* Hotspot Detail Modal */}
      {selectedHotspotId && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4"
          onClick={() => setSelectedHotspotId(null)}
        >
          <div
            className="max-h-[88vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-[#E7DDD1] bg-[#FFFCF7] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-[#E7DDD1] bg-[#C65325] px-6 py-4 text-white">
              <div>
                <div className="text-xs font-mono opacity-90">{selectedHotspotId}</div>
                <h2 className="font-serif text-lg font-bold">
                  {detail?.hotspot.location_name ?? "Loading Hotspot Details..."}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedHotspotId(null)}
                className="rounded-lg p-1.5 hover:bg-white/20 transition"
                aria-label="Close modal"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {detailLoading || !detail ? (
              <div className="p-10 text-center text-sm text-[#6E655D]">
                <Loader2 className="mx-auto h-6 w-6 animate-spin text-[#C65325] mb-2" />
                Loading evidence, timeline, and linked complaints...
              </div>
            ) : (
              <div className="p-6 space-y-6">
                {/* Summary & Status Actions */}
                <div className="rounded-xl border border-[#E7DDD1] bg-white p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`rounded-full border px-3 py-1 text-xs font-bold ${severityBadge(detail.hotspot.severity_level)}`}>
                        Score {detail.hotspot.hotspot_score}/100 ({detail.hotspot.severity_level})
                      </span>
                      <span className="rounded-full border border-[#E7DDD1] bg-[#FAF5EE] px-3 py-1 text-xs font-semibold text-[#4B453F]">
                        Confidence: {Math.round(detail.hotspot.confidence_score * 100)}%
                      </span>
                      <span className="rounded-full border border-[#E7DDD1] bg-[#FAF5EE] px-3 py-1 text-xs font-semibold text-[#4B453F]">
                        Status: {detail.hotspot.status}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {(["ACKNOWLEDGED", "PREVENTIVE_ACTION_PLANNED", "RESOLVED", "DISMISSED"] as HotspotStatus[]).map((st) => (
                        <button
                          key={st}
                          type="button"
                          disabled={statusUpdating || detail.hotspot.status === st}
                          onClick={() => void handleStatusChange(st)}
                          className="rounded-lg border border-[#DFD2C3] bg-[#FFFCF7] px-2.5 py-1 text-[11px] font-semibold text-[#25221F] hover:border-[#C65325] disabled:opacity-50"
                        >
                          {st.replaceAll("_", " ")}
                        </button>
                      ))}
                    </div>
                  </div>
                  <p className="text-sm text-[#25221F] leading-relaxed">{detail.hotspot.explanation_text}</p>
                </div>

                {/* Insights: Hypotheses & Preventive Actions */}
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div className="rounded-xl border border-[#E7DDD1] bg-white p-4">
                    <h3 className="text-sm font-bold text-[#25221F] mb-2">
                      AI Root-Cause Hypotheses (Advisory)
                    </h3>
                    <div className="space-y-2">
                      {detail.insights
                        .filter((i) => i.insight_type === "ROOT_CAUSE_HYPOTHESIS")
                        .map((i) => (
                          <div key={i.id} className="rounded-lg border border-amber-200 bg-amber-50/70 p-2.5 text-xs text-[#3D3732]">
                            <span className="inline-block rounded bg-amber-200/80 px-1.5 py-0.5 text-[10px] font-bold text-amber-900 mr-1.5">
                              HYPOTHESIS &bull; VERIFY
                            </span>
                            {i.explanation}
                          </div>
                        ))}
                    </div>
                  </div>

                  <div className="rounded-xl border border-[#E7DDD1] bg-white p-4">
                    <h3 className="text-sm font-bold text-[#25221F] mb-2">
                      Recommended Preventive Actions
                    </h3>
                    <div className="space-y-2">
                      {detail.insights
                        .filter((i) => i.insight_type === "PREVENTIVE_ACTION")
                        .map((i) => (
                          <div key={i.id} className="rounded-lg border border-[#E7DDD1] bg-[#FFFCF7] p-2.5 text-xs text-[#25221F]">
                            <div className="flex items-start gap-2">
                              <CheckCircle2 className="h-4 w-4 text-[#C65325] shrink-0 mt-0.5" />
                              <div>
                                <div className="font-semibold">{i.suggested_action}</div>
                                <div className="text-[11px] text-[#6E655D] mt-0.5">
                                  Evidence: {i.evidence_reference} &bull; Human verification required
                                </div>
                              </div>
                            </div>
                          </div>
                        ))}
                    </div>
                  </div>
                </div>

                {/* Linked Complaints (PII-Masked) */}
                <div className="rounded-xl border border-[#E7DDD1] bg-white p-4">
                  <h3 className="text-sm font-bold text-[#25221F] mb-3">
                    Linked Complaints ({detail.linkedGrievances.length} records, citizen PII masked)
                  </h3>
                  <div className="overflow-x-auto max-h-[260px]">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-[#E7DDD1] bg-[#FAF5EE] text-[10px] uppercase text-[#6E655D]">
                        <tr>
                          <th className="px-3 py-2">Grievance ID</th>
                          <th className="px-3 py-2">Relationship</th>
                          <th className="px-3 py-2">Status &amp; Date</th>
                          <th className="px-3 py-2">Excerpt</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F0E8DE]">
                        {detail.linkedGrievances.map((g) => (
                          <tr key={g.grievance_id}>
                            <td className="px-3 py-2 font-mono font-semibold text-[#C65325]">
                              {g.grievance_id}
                            </td>
                            <td className="px-3 py-2">
                              <span className="rounded bg-[#FAF5EE] px-1.5 py-0.5 text-[10px] font-semibold">
                                {g.relationship_type}
                              </span>
                            </td>
                            <td className="px-3 py-2 text-[11px] text-[#5A534D]">
                              {g.status} &bull; {g.submission_date.slice(0, 10)}
                            </td>
                            <td className="px-3 py-2 text-[11px] text-[#25221F] max-w-md truncate">
                              {g.complaint_excerpt}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Config Modal */}
      {showConfigModal && configDraft && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setShowConfigModal(false)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-[#E7DDD1] bg-[#FFFCF7] p-6 shadow-xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-serif text-lg font-bold text-[#25221F]">
                Hotspot Detection Thresholds &amp; Radius
              </h3>
              <button type="button" onClick={() => setShowConfigModal(false)}>
                <X className="h-5 w-5 text-[#6E655D]" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <label className="space-y-1">
                <span className="font-semibold text-[#4B453F]">DBSCAN Radius (km)</span>
                <input
                  type="number"
                  step="0.1"
                  value={configDraft.dbscan_radius_km}
                  onChange={(e) =>
                    setConfigDraft({ ...configDraft, dbscan_radius_km: Number(e.target.value) })
                  }
                  className="w-full rounded-lg border border-[#DFD2C3] bg-white px-3 py-1.5"
                />
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-[#4B453F]">Min Cluster Size</span>
                <input
                  type="number"
                  value={configDraft.min_cluster_size}
                  onChange={(e) =>
                    setConfigDraft({ ...configDraft, min_cluster_size: Number(e.target.value) })
                  }
                  className="w-full rounded-lg border border-[#DFD2C3] bg-white px-3 py-1.5"
                />
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-[#4B453F]">High Threshold</span>
                <input
                  type="number"
                  value={configDraft.thresholds.high}
                  onChange={(e) =>
                    setConfigDraft({
                      ...configDraft,
                      thresholds: { ...configDraft.thresholds, high: Number(e.target.value) },
                    })
                  }
                  className="w-full rounded-lg border border-[#DFD2C3] bg-white px-3 py-1.5"
                />
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-[#4B453F]">Critical Threshold</span>
                <input
                  type="number"
                  value={configDraft.thresholds.critical}
                  onChange={(e) =>
                    setConfigDraft({
                      ...configDraft,
                      thresholds: { ...configDraft.thresholds, critical: Number(e.target.value) },
                    })
                  }
                  className="w-full rounded-lg border border-[#DFD2C3] bg-white px-3 py-1.5"
                />
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowConfigModal(false)}
                className="rounded-xl border border-[#DFD2C3] bg-white px-4 py-2 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingConfig}
                onClick={() => void handleSaveConfig()}
                className="rounded-xl bg-[#C65325] px-4 py-2 text-xs font-semibold text-white hover:bg-[#AE451C] disabled:opacity-60"
              >
                {savingConfig ? "Saving..." : "Save & Re-Analyze"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
