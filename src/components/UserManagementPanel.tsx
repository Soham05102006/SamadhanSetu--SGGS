"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowDownUp,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Columns3,
  Download,
  Edit3,
  Eye,
  FileSpreadsheet,
  History,
  Lock,
  MoreVertical,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  X,
} from "lucide-react";
import { PriorityBadge, StatusBadge } from "@/components/Badges";
import { ConfirmDialog } from "@/components/ConfirmDialog";

interface CitizenRow {
  user_id: string;
  full_name: string;
  email_demo: string;
  mobile_masked: string;
  district: string;
  taluka: string;
  verification_status: string;
  account_status: string;
  display_status: "Active" | "Inactive" | "Blocked";
  is_flagged: boolean;
  flag_reason: string | null;
  is_active: boolean;
  last_login_at: string | null;
  created_at: string;
  total_complaints: number;
  flagged_complaints: number;
}

interface CitizenDetail {
  citizen: CitizenRow & {
    locality: string;
    verification_note: string;
  };
  complaintStats: {
    total: number;
    resolved: number;
    pending: number;
    disputed: number;
    flagged: number;
  };
  complaints: Array<Record<string, unknown>>;
  verifications: Array<Record<string, unknown>>;
  suspensions: Array<Record<string, unknown>>;
  flags: Array<Record<string, unknown>>;
}

type ColumnKey =
  | "user_id"
  | "full_name"
  | "email_demo"
  | "mobile_masked"
  | "district"
  | "taluka"
  | "verification_status"
  | "display_status"
  | "created_at";

const ALL_COLUMNS: Array<{ key: ColumnKey; label: string; locked?: boolean }> = [
  { key: "user_id", label: "Citizen ID", locked: true },
  { key: "full_name", label: "Name", locked: true },
  { key: "email_demo", label: "Email" },
  { key: "mobile_masked", label: "Mobile" },
  { key: "district", label: "District" },
  { key: "taluka", label: "Taluka" },
  { key: "verification_status", label: "Verification" },
  { key: "display_status", label: "Status" },
  { key: "created_at", label: "Registration Date" },
];

function getInitials(name: string): string {
  const parts = name
    .replace(/\(Demo\)/gi, "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "C";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function StatusPill({ status }: { status: "Active" | "Inactive" | "Blocked" }) {
  const styles: Record<string, string> = {
    Active:
      "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800",
    Inactive:
      "bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700",
    Blocked:
      "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800",
  };
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-[4px] text-[11px] font-semibold border ${
        styles[status] ?? styles.Inactive
      }`}
    >
      <span
        className={`w-1.5 h-1.5 rounded-full ${
          status === "Active"
            ? "bg-emerald-500"
            : status === "Blocked"
              ? "bg-rose-500"
              : "bg-slate-400"
        }`}
      />
      {status}
    </span>
  );
}

function VerificationBadge({ status }: { status: string }) {
  const isVerified = status === "Verified";
  const styles: Record<string, string> = {
    Verified:
      "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800",
    "Pending Verification":
      "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800",
    "Additional Information Required":
      "bg-sky-50 text-sky-800 border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800",
    Rejected:
      "bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800",
  };
  return (
    <span
      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-[4px] text-xs font-semibold border ${
        styles[status] ??
        "bg-slate-100 text-slate-800 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700"
      }`}
    >
      {isVerified && <CheckCircle2 className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />}
      {status === "Additional Information Required" ? "Info Required" : status}
    </span>
  );
}

export function UserManagementPanel({
  onOpenCase,
}: {
  onOpenCase: (grievanceId: string) => void;
}) {
  const [stats, setStats] = useState<{
    totalCitizens: number;
    verifiedCitizens: number;
    pendingVerification: number;
    suspendedCitizens: number;
    activeCitizens: number;
    flaggedAccounts: number;
  } | null>(null);

  const [citizens, setCitizens] = useState<CitizenRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const [districtOptions, setDistrictOptions] = useState<string[]>([]);
  const [talukasByDistrict, setTalukasByDistrict] = useState<Record<string, string[]>>({});

  // Search & Filters
  const [qInput, setQInput] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [verificationFilter, setVerificationFilter] = useState("ALL");
  const [districtFilter, setDistrictFilter] = useState("ALL");
  const [talukaFilter, setTalukaFilter] = useState("ALL");
  const [datePreset, setDatePreset] = useState("ALL");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  // Sorting
  const [sortBy, setSortBy] = useState<string>("created_at");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");

  // Column Management
  const [visibleCols, setVisibleCols] = useState<Record<ColumnKey, boolean>>({
    user_id: true,
    full_name: true,
    email_demo: true,
    mobile_masked: true,
    district: true,
    taluka: true,
    verification_status: true,
    display_status: true,
    created_at: true,
  });
  const [colMenuOpen, setColMenuOpen] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);

  // Selection & Row Action Menu
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [openActionId, setOpenActionId] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);

  // Drawer & Modals
  const [selected, setSelected] = useState<CitizenDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [drawerTab, setDrawerTab] = useState<"profile" | "complaints" | "activity">("profile");
  const [editTarget, setEditTarget] = useState<CitizenRow | null>(null);
  const [editName, setEditName] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editDistrict, setEditDistrict] = useState("");
  const [editTaluka, setEditTaluka] = useState("");

  const [confirmState, setConfirmState] = useState<{
    title: string;
    description: string;
    confirmLabel: string;
    tone: "danger" | "warning" | "primary";
    onConfirm: () => Promise<void>;
  } | null>(null);
  const [reasonInput, setReasonInput] = useState("");
  const [suspModal, setSuspModal] = useState(false);
  const [suspType, setSuspType] = useState<"Temporary" | "Indefinite" | "Permanent">("Temporary");
  const [suspDays, setSuspDays] = useState("7");
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQ(qInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [qInput]);

  const availableTalukas = useMemo(() => {
    if (districtFilter !== "ALL") {
      return talukasByDistrict[districtFilter] ?? [];
    }
    const all = new Set<string>();
    for (const list of Object.values(talukasByDistrict)) {
      for (const t of list) all.add(t);
    }
    return Array.from(all).sort();
  }, [districtFilter, talukasByDistrict]);

  const buildQueryParams = useCallback(
    (override?: { exportFmt?: "csv" | "xlsx"; ids?: string[] }) => {
      const params = new URLSearchParams({
        page: String(page),
        pageSize: String(pageSize),
        sortBy,
        sortDir,
      });
      if (statusFilter !== "ALL") params.set("accountStatus", statusFilter);
      if (verificationFilter !== "ALL") params.set("verificationStatus", verificationFilter);
      if (districtFilter !== "ALL") params.set("district", districtFilter);
      if (talukaFilter !== "ALL") params.set("taluka", talukaFilter);
      if (datePreset !== "ALL" && datePreset !== "CUSTOM") params.set("datePreset", datePreset);
      if (datePreset === "CUSTOM" && dateFrom) params.set("dateFrom", dateFrom);
      if (datePreset === "CUSTOM" && dateTo) params.set("dateTo", dateTo);
      if (debouncedQ) params.set("q", debouncedQ);
      if (override?.exportFmt) params.set("export", override.exportFmt);
      if (override?.ids && override.ids.length > 0) params.set("ids", override.ids.join(","));
      return params;
    },
    [
      page,
      pageSize,
      sortBy,
      sortDir,
      statusFilter,
      verificationFilter,
      districtFilter,
      talukaFilter,
      datePreset,
      dateFrom,
      dateTo,
      debouncedQ,
    ]
  );

  const loadList = useCallback(async () => {
    setLoading(true);
    setListError(null);
    try {
      const params = buildQueryParams();
      const res = await fetch(`/api/admin/users?${params.toString()}`, { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setStats(data.stats);
        setCitizens(data.items ?? []);
        setTotal(data.total ?? 0);
        if (Array.isArray(data.districtOptions)) setDistrictOptions(data.districtOptions);
        if (data.talukasByDistrict) setTalukasByDistrict(data.talukasByDistrict);
      } else {
        const err = await res.json().catch(() => ({}));
        setListError(err.error || `Unable to load citizen directory (HTTP ${res.status}).`);
      }
    } catch {
      setListError("Network error while loading citizen directory.");
    } finally {
      setLoading(false);
    }
  }, [buildQueryParams]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  const hasActiveFilters =
    statusFilter !== "ALL" ||
    verificationFilter !== "ALL" ||
    districtFilter !== "ALL" ||
    talukaFilter !== "ALL" ||
    datePreset !== "ALL" ||
    Boolean(qInput.trim());

  function resetFilters() {
    setQInput("");
    setDebouncedQ("");
    setStatusFilter("ALL");
    setVerificationFilter("ALL");
    setDistrictFilter("ALL");
    setTalukaFilter("ALL");
    setDatePreset("ALL");
    setDateFrom("");
    setDateTo("");
    setPage(1);
  }

  function handleSort(col: string) {
    if (sortBy === col) {
      setSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortBy(col);
      setSortDir("asc");
    }
    setPage(1);
  }

  function toggleSelectAllVisible() {
    const visibleIds = citizens.map((c) => c.user_id);
    const allSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedIds.has(id));
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allSelected) {
        for (const id of visibleIds) next.delete(id);
      } else {
        for (const id of visibleIds) next.add(id);
      }
      return next;
    });
  }

  function toggleSelectOne(userId: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(userId)) next.delete(userId);
      else next.add(userId);
      return next;
    });
  }

  function triggerExport(fmt: "csv" | "xlsx", onlySelected: boolean) {
    const ids = onlySelected && selectedIds.size > 0 ? Array.from(selectedIds) : undefined;
    const params = buildQueryParams({ exportFmt: fmt, ids });
    window.location.href = `/api/admin/users?${params.toString()}`;
    setExportMenuOpen(false);
  }

  async function openProfile(userId: string, tab: "profile" | "complaints" | "activity" = "profile") {
    setOpenActionId(null);
    setDrawerTab(tab);
    setLoadingDetail(true);
    setMsg(null);
    setReasonInput("");
    setSuspModal(false);
    try {
      const res = await fetch(`/api/admin/users/${encodeURIComponent(userId)}`);
      if (res.ok) {
        setSelected(await res.json());
      }
    } finally {
      setLoadingDetail(false);
    }
  }

  function openEditModal(c: CitizenRow) {
    setOpenActionId(null);
    setEditTarget(c);
    setEditName(c.full_name);
    setEditEmail(c.email_demo);
    setEditDistrict(c.district === "Not specified" ? "" : c.district);
    setEditTaluka(c.taluka === "Not specified" ? "" : c.taluka);
  }

  async function saveEditProfile(e: React.FormEvent) {
    e.preventDefault();
    if (!editTarget) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch(`/api/admin/users/${encodeURIComponent(editTarget.user_id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "edit",
          fullName: editName,
          email: editEmail,
          district: editDistrict,
          taluka: editTaluka,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMsg({ type: "err", text: data.error || "Failed to update citizen profile." });
        return;
      }
      setEditTarget(null);
      if (selected?.citizen.user_id === editTarget.user_id) {
        setSelected(data);
      }
      await loadList();
    } finally {
      setBusy(false);
    }
  }

  async function runVerification(
    userId: string,
    decision: "Verified" | "Rejected" | "Additional Information Required",
    reason?: string
  ) {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch(`/api/admin/users/${encodeURIComponent(userId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "verification", decision, reason }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMsg({ type: "err", text: data.error || "Verification update failed." });
        return;
      }
      setSelected(data);
      setReasonInput("");
      setMsg({ type: "ok", text: `Verification marked ${decision}.` });
      await loadList();
    } finally {
      setBusy(false);
    }
  }

  async function runModeration(
    userId: string,
    payload: {
      action: "FLAG" | "CLEAR_FLAG" | "WARN" | "SUSPEND" | "REINSTATE" | "DISABLE";
      reason: string;
      suspensionType?: "Temporary" | "Indefinite" | "Permanent";
      durationDays?: number;
    }
  ) {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch(`/api/admin/users/${encodeURIComponent(userId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "moderation", ...payload }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMsg({ type: "err", text: data.error || "Moderation update failed." });
        return;
      }
      setSelected(data);
      setReasonInput("");
      setSuspModal(false);
      setMsg({ type: "ok", text: `Account status updated (${payload.action}).` });
      await loadList();
    } finally {
      setBusy(false);
    }
  }

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const startRow = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const endRow = Math.min(total, page * pageSize);
  const allVisibleSelected =
    citizens.length > 0 && citizens.every((c) => selectedIds.has(c.user_id));

  return (
    <div className="space-y-4">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0F172A] dark:text-slate-100">
            Citizen Directory
          </h1>
          <p className="text-sm text-[#64748B] dark:text-slate-400 mt-0.5">
            Manage, search, filter and monitor registered citizens.{" "}
            <span className="font-semibold text-[#334155] dark:text-slate-200">
              {stats?.totalCitizens ?? total} citizen records · Search, filter, view and export
            </span>
          </p>
        </div>

        <div className="flex items-center gap-2 relative">
          {/* Columns Popover */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setColMenuOpen((v) => !v);
                setExportMenuOpen(false);
              }}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-[#334155] dark:text-slate-200 hover:bg-[#F8FAFC] dark:hover:bg-slate-800"
            >
              <Columns3 className="w-3.5 h-3.5" />
              Columns
            </button>
            {colMenuOpen && (
              <div className="absolute right-0 mt-1.5 w-52 rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg p-2 z-30 space-y-1">
                <p className="px-2 py-1 text-[11px] font-semibold text-[#64748B] dark:text-slate-400">
                  Toggle Columns
                </p>
                {ALL_COLUMNS.map((col) => (
                  <label
                    key={col.key}
                    className={`flex items-center justify-between px-2 py-1.5 rounded-lg text-xs ${
                      col.locked
                        ? "opacity-60 cursor-not-allowed text-[#64748B]"
                        : "hover:bg-[#F8FAFC] dark:hover:bg-slate-800 cursor-pointer text-[#0F172A] dark:text-slate-200"
                    }`}
                  >
                    <span>{col.label}</span>
                    <input
                      type="checkbox"
                      disabled={col.locked}
                      checked={visibleCols[col.key]}
                      onChange={(e) =>
                        setVisibleCols((prev) => ({ ...prev, [col.key]: e.target.checked }))
                      }
                    />
                  </label>
                ))}
              </div>
            )}
          </div>

          {/* Export Dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setExportMenuOpen((v) => !v);
                setColMenuOpen(false);
              }}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-[#334155] dark:text-slate-200 hover:bg-[#F8FAFC] dark:hover:bg-slate-800"
            >
              <Download className="w-3.5 h-3.5" />
              Export
            </button>
            {exportMenuOpen && (
              <div className="absolute right-0 mt-1.5 w-48 rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg p-1.5 z-30 space-y-1">
                <button
                  type="button"
                  onClick={() => triggerExport("csv", false)}
                  className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs text-[#0F172A] dark:text-slate-200 hover:bg-[#F8FAFC] dark:hover:bg-slate-800 flex items-center gap-2"
                >
                  <Download className="w-3.5 h-3.5 text-[#64748B]" /> Export CSV
                </button>
                <button
                  type="button"
                  onClick={() => triggerExport("xlsx", false)}
                  className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs text-[#0F172A] dark:text-slate-200 hover:bg-[#F8FAFC] dark:hover:bg-slate-800 flex items-center gap-2"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" /> Export Excel (.xlsx)
                </button>
              </div>
            )}
          </div>

          <a
            href="/admin/complaints"
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg bg-[#142B49] hover:bg-[#0F223B] text-white text-xs font-semibold transition-colors"
          >
            Citizen Complaints →
          </a>

          <button
            type="button"
            onClick={() => void loadList()}
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-[#334155] dark:text-slate-200 hover:bg-[#F8FAFC] dark:hover:bg-slate-800"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Main White Card Container (UpToSkills Table Pattern) */}
      <div className="bg-white dark:bg-slate-900 rounded-lg border border-[#E2E8F0] dark:border-slate-700 shadow-xs">
        {/* Prominent Full-Width Search & Filters */}
        <div className="p-4 border-b border-[#E2E8F0] dark:border-slate-800 space-y-3">
          <div className="relative w-full">
            <Search className="w-4 h-4 text-[#94A3B8] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              aria-label="Search citizen directory"
              value={qInput}
              onChange={(e) => setQInput(e.target.value)}
              placeholder="Search name, citizen ID, email, mobile, district, taluka..."
              className="w-full h-10 pl-10 pr-4 rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800 text-sm text-[#0F172A] dark:text-slate-100 placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="h-9 rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-[13px] text-[#334155] dark:text-slate-200"
            >
              <option value="ALL">All Status</option>
              <option value="Active">Active</option>
              <option value="Inactive">Inactive</option>
              <option value="Blocked">Blocked</option>
            </select>

            <select
              aria-label="Filter by verification status"
              value={verificationFilter}
              onChange={(e) => {
                setVerificationFilter(e.target.value);
                setPage(1);
              }}
              className="h-9 rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-[13px] text-[#334155] dark:text-slate-200"
            >
              <option value="ALL">All Verification</option>
              <option value="Verified">Verified</option>
              <option value="Pending Verification">Pending Verification</option>
              <option value="Additional Information Required">Info Required</option>
              <option value="Rejected">Rejected</option>
            </select>

            <select
              aria-label="Filter by district"
              value={districtFilter}
              onChange={(e) => {
                setDistrictFilter(e.target.value);
                setTalukaFilter("ALL");
                setPage(1);
              }}
              className="h-8 rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 text-xs text-[#334155] dark:text-slate-200"
            >
              <option value="ALL">All Districts</option>
              {districtOptions.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by taluka"
              value={talukaFilter}
              onChange={(e) => {
                setTalukaFilter(e.target.value);
                setPage(1);
              }}
              className="h-8 rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 text-xs text-[#334155] dark:text-slate-200"
            >
              <option value="ALL">All Talukas</option>
              {availableTalukas.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by registration date"
              value={datePreset}
              onChange={(e) => {
                setDatePreset(e.target.value);
                setPage(1);
              }}
              className="h-8 rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 text-xs text-[#334155] dark:text-slate-200"
            >
              <option value="ALL">Registration Date: All</option>
              <option value="TODAY">Today</option>
              <option value="LAST_7_DAYS">Last 7 Days</option>
              <option value="LAST_30_DAYS">Last 30 Days</option>
              <option value="CUSTOM">Custom Date Range</option>
            </select>

            {datePreset === "CUSTOM" && (
              <div className="flex items-center gap-1.5">
                <input
                  type="date"
                  aria-label="Registration date from"
                  value={dateFrom}
                  onChange={(e) => {
                    setDateFrom(e.target.value);
                    setPage(1);
                  }}
                  className="h-8 rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-slate-800 px-2 text-xs text-[#334155] dark:text-slate-200"
                />
                <span className="text-xs text-[#64748B]">to</span>
                <input
                  type="date"
                  aria-label="Registration date to"
                  value={dateTo}
                  onChange={(e) => {
                    setDateTo(e.target.value);
                    setPage(1);
                  }}
                  className="h-8 rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-slate-800 px-2 text-xs text-[#334155] dark:text-slate-200"
                />
              </div>
            )}

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg border border-[#E2E8F0] dark:border-slate-700 text-xs font-medium text-[#475569] dark:text-slate-300 hover:bg-[#F1F5F9] dark:hover:bg-slate-800"
              >
                <RotateCcw className="w-3 h-3" /> Reset Filters
              </button>
            )}
          </div>
        </div>

        {/* Bulk Selection Bar */}
        {selectedIds.size > 0 && (
          <div className="px-4 py-2.5 bg-blue-50/70 dark:bg-blue-950/30 border-b border-blue-200 dark:border-blue-900/60 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-blue-900 dark:text-blue-200">
              {selectedIds.size} citizen{selectedIds.size > 1 ? "s" : ""} selected
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => triggerExport("csv", true)}
                className="px-2.5 py-1 rounded-md bg-white dark:bg-slate-800 border border-blue-200 dark:border-slate-700 font-medium text-[#0F172A] dark:text-slate-200 hover:bg-blue-50"
              >
                Export Selected CSV
              </button>
              <button
                type="button"
                onClick={() => triggerExport("xlsx", true)}
                className="px-2.5 py-1 rounded-md bg-white dark:bg-slate-800 border border-blue-200 dark:border-slate-700 font-medium text-[#0F172A] dark:text-slate-200 hover:bg-blue-50"
              >
                Export Selected Excel
              </button>
              <button
                type="button"
                onClick={() => setSelectedIds(new Set())}
                className="px-2.5 py-1 rounded-md text-[#64748B] dark:text-slate-300 hover:underline"
              >
                Clear Selection
              </button>
            </div>
          </div>
        )}

        {listError && (
          <div className="m-4 p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-800 dark:text-rose-200 flex items-center justify-between">
            <span>{listError}</span>
            <button
              type="button"
              onClick={() => void loadList()}
              className="px-2.5 py-1 rounded bg-rose-700 text-white font-medium"
            >
              Retry
            </button>
          </div>
        )}

        {/* Clean Data Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-[13px]">
            <thead>
              <tr className="border-b border-[#E2E8F0] dark:border-slate-800 bg-[#F8FAFC] dark:bg-slate-800/60 text-[#475569] dark:text-slate-300 font-semibold text-[11px] uppercase tracking-wider">
                <th className="py-2.5 pl-3 pr-1.5 w-9">
                  <input
                    type="checkbox"
                    aria-label="Select all visible citizens"
                    checked={allVisibleSelected}
                    onChange={toggleSelectAllVisible}
                  />
                </th>
                {visibleCols.user_id && (
                  <th className="py-2.5 px-2 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => handleSort("user_id")}
                      className="inline-flex items-center gap-1 hover:text-[#0F172A] dark:hover:text-slate-200"
                    >
                      Citizen ID <ArrowDownUp className="w-3 h-3" />
                    </button>
                  </th>
                )}
                {visibleCols.full_name && (
                  <th className="py-2.5 px-2 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => handleSort("full_name")}
                      className="inline-flex items-center gap-1 hover:text-[#0F172A] dark:hover:text-slate-200"
                    >
                      Name <ArrowDownUp className="w-3 h-3" />
                    </button>
                  </th>
                )}
                {visibleCols.email_demo && (
                  <th className="py-2.5 px-2 whitespace-nowrap hidden md:table-cell">
                    <button
                      type="button"
                      onClick={() => handleSort("email_demo")}
                      className="inline-flex items-center gap-1 hover:text-[#0F172A] dark:hover:text-slate-200"
                    >
                      Email <ArrowDownUp className="w-3 h-3" />
                    </button>
                  </th>
                )}
                {visibleCols.mobile_masked && <th className="py-2.5 px-2 whitespace-nowrap hidden 2xl:table-cell">Mobile</th>}
                {visibleCols.district && (
                  <th className="py-2.5 px-2 whitespace-nowrap hidden xl:table-cell">
                    <button
                      type="button"
                      onClick={() => handleSort("district")}
                      className="inline-flex items-center gap-1 hover:text-[#0F172A] dark:hover:text-slate-200"
                    >
                      District <ArrowDownUp className="w-3 h-3" />
                    </button>
                  </th>
                )}
                {visibleCols.taluka && (
                  <th className="py-2.5 px-2 whitespace-nowrap hidden lg:table-cell">
                    <button
                      type="button"
                      onClick={() => handleSort("taluka")}
                      className="inline-flex items-center gap-1 hover:text-[#0F172A] dark:hover:text-slate-200"
                    >
                      Taluka <ArrowDownUp className="w-3 h-3" />
                    </button>
                  </th>
                )}
                {visibleCols.verification_status && (
                  <th className="py-2.5 px-2 whitespace-nowrap">Verification</th>
                )}
                {visibleCols.display_status && (
                  <th className="py-2.5 px-2 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => handleSort("account_status")}
                      className="inline-flex items-center gap-1 hover:text-[#0F172A] dark:hover:text-slate-200"
                    >
                      Status <ArrowDownUp className="w-3 h-3" />
                    </button>
                  </th>
                )}
                {visibleCols.created_at && (
                  <th className="py-2.5 px-2 whitespace-nowrap hidden xl:table-cell">
                    <button
                      type="button"
                      onClick={() => handleSort("created_at")}
                      className="inline-flex items-center gap-1 hover:text-[#0F172A] dark:hover:text-slate-200"
                    >
                      Registered <ArrowDownUp className="w-3 h-3" />
                    </button>
                  </th>
                )}
                <th className="py-2.5 pl-2 pr-3 text-right whitespace-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9] dark:divide-slate-800">
              {loading && citizens.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-10 text-center text-[#64748B] dark:text-slate-400">
                    Loading citizen directory...
                  </td>
                </tr>
              ) : citizens.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-10 text-center text-[#64748B] dark:text-slate-400">
                    No citizen records match your current search or filters.
                  </td>
                </tr>
              ) : (
                citizens.map((c) => {
                  const isChecked = selectedIds.has(c.user_id);
                  return (
                    <tr
                      key={c.user_id}
                      className="hover:bg-[#F8FAFC] dark:hover:bg-slate-800/60 transition-colors"
                    >
                      <td className="py-2.5 pl-3 pr-1.5">
                        <input
                          type="checkbox"
                          aria-label={`Select ${c.full_name}`}
                          checked={isChecked}
                          onChange={() => toggleSelectOne(c.user_id)}
                        />
                      </td>
                      {visibleCols.user_id && (
                        <td className="py-2.5 px-2 font-mono text-xs font-semibold text-[#334155] dark:text-slate-300 whitespace-nowrap">
                          {c.user_id}
                        </td>
                      )}
                      {visibleCols.full_name && (
                        <td className="py-2.5 px-2 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <span className="w-7 h-7 rounded-full bg-[#EFF6FF] dark:bg-blue-950 text-[#1E40AF] dark:text-blue-300 border border-[#DBEAFE] dark:border-blue-800 text-[11px] font-bold flex items-center justify-center shrink-0">
                              {getInitials(c.full_name)}
                            </span>
                            <div className="min-w-0">
                              <p
                                className="font-semibold text-[13px] text-[#0F172A] dark:text-slate-100 truncate max-w-[155px]"
                                title={c.full_name}
                              >
                                {c.full_name}
                              </p>
                              <p className="text-[11px] text-[#64748B] dark:text-slate-400">
                                {c.total_complaints} complaints
                                {c.is_flagged ? " · Flagged" : ""}
                              </p>
                            </div>
                          </div>
                        </td>
                      )}
                      {visibleCols.email_demo && (
                        <td className="py-2.5 px-2 text-xs text-[#475569] dark:text-slate-300 hidden md:table-cell">
                          <span className="block truncate max-w-[155px]" title={c.email_demo}>
                            {c.email_demo}
                          </span>
                        </td>
                      )}
                      {visibleCols.mobile_masked && (
                        <td className="py-2.5 px-2 font-mono text-xs text-[#475569] dark:text-slate-300 whitespace-nowrap hidden 2xl:table-cell">
                          {c.mobile_masked}
                        </td>
                      )}
                      {visibleCols.district && (
                        <td className="py-2.5 px-2 text-xs text-[#334155] dark:text-slate-300 whitespace-nowrap hidden xl:table-cell">
                          {c.district}
                        </td>
                      )}
                      {visibleCols.taluka && (
                        <td className="py-2.5 px-2 text-xs text-[#334155] dark:text-slate-300 whitespace-nowrap hidden lg:table-cell">
                          {c.taluka}
                        </td>
                      )}
                      {visibleCols.verification_status && (
                        <td className="py-2.5 px-2 whitespace-nowrap">
                          <VerificationBadge status={c.verification_status} />
                        </td>
                      )}
                      {visibleCols.display_status && (
                        <td className="py-2.5 px-2 whitespace-nowrap">
                          <StatusPill status={c.display_status} />
                        </td>
                      )}
                      {visibleCols.created_at && (
                        <td className="py-2.5 px-2 text-xs text-[#64748B] dark:text-slate-400 whitespace-nowrap hidden xl:table-cell">
                          {c.created_at.slice(0, 10)}
                        </td>
                      )}
                      <td className="py-2.5 pl-2 pr-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1 relative">
                          <button
                            type="button"
                            onClick={() => void openProfile(c.user_id, "profile")}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-semibold text-[#1E40AF] dark:text-blue-400 hover:bg-[#F8FAFC] dark:hover:bg-slate-700"
                          >
                            <Eye className="w-3 h-3" /> View
                          </button>

                          <button
                            type="button"
                            aria-label={`More actions for ${c.full_name}`}
                            onClick={() =>
                              setOpenActionId((prev) => (prev === c.user_id ? null : c.user_id))
                            }
                            className="p-1.5 rounded-md border border-transparent hover:border-[#E2E8F0] dark:hover:border-slate-700 hover:bg-[#F8FAFC] dark:hover:bg-slate-800 text-[#64748B] dark:text-slate-300"
                          >
                            <MoreVertical className="w-3.5 h-3.5" />
                          </button>

                          {openActionId === c.user_id && (
                            <div className="absolute right-0 top-8 w-52 rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg p-1.5 z-30 text-left space-y-0.5">
                              <button
                                type="button"
                                onClick={() => void openProfile(c.user_id, "profile")}
                                className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs text-[#0F172A] dark:text-slate-200 hover:bg-[#F8FAFC] dark:hover:bg-slate-800 flex items-center gap-2"
                              >
                                <Eye className="w-3.5 h-3.5 text-[#64748B]" /> View Citizen Profile
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditModal(c)}
                                className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs text-[#0F172A] dark:text-slate-200 hover:bg-[#F8FAFC] dark:hover:bg-slate-800 flex items-center gap-2"
                              >
                                <Edit3 className="w-3.5 h-3.5 text-[#64748B]" /> Edit Citizen Info
                              </button>
                              <button
                                type="button"
                                onClick={() => void openProfile(c.user_id, "complaints")}
                                className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs text-[#0F172A] dark:text-slate-200 hover:bg-[#F8FAFC] dark:hover:bg-slate-800 flex items-center gap-2"
                              >
                                <UserCheck className="w-3.5 h-3.5 text-[#64748B]" /> View Complaint History
                              </button>
                              <button
                                type="button"
                                onClick={() => void openProfile(c.user_id, "activity")}
                                className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs text-[#0F172A] dark:text-slate-200 hover:bg-[#F8FAFC] dark:hover:bg-slate-800 flex items-center gap-2"
                              >
                                <History className="w-3.5 h-3.5 text-[#64748B]" /> View Activity History
                              </button>
                              <button
                                type="button"
                                onClick={() => void openProfile(c.user_id, "activity")}
                                className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center gap-2"
                              >
                                <ShieldAlert className="w-3.5 h-3.5" /> Change Account Status
                              </button>
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        <div className="px-4 py-3 border-t border-[#E2E8F0] dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs text-[#64748B] dark:text-slate-400">
          <div className="flex items-center gap-3">
            <span>
              Showing <strong className="text-[#0F172A] dark:text-slate-100">{startRow}</strong>–
              <strong className="text-[#0F172A] dark:text-slate-100">{endRow}</strong> of{" "}
              <strong className="text-[#0F172A] dark:text-slate-100">{total}</strong> citizens
            </span>
            <select
              aria-label="Records per page"
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(1);
              }}
              className="h-7 rounded-md border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-slate-800 px-2 text-xs text-[#0F172A] dark:text-slate-200"
            >
              <option value={10}>10 / page</option>
              <option value={25}>25 / page</option>
              <option value={50}>50 / page</option>
              <option value={100}>100 / page</option>
            </select>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#E2E8F0] dark:border-slate-700 disabled:opacity-40 hover:bg-[#F8FAFC] dark:hover:bg-slate-800 text-[#0F172A] dark:text-slate-200"
            >
              <ChevronLeft className="w-3.5 h-3.5" /> Previous
            </button>
            {Array.from({ length: totalPages }, (_, i) => i + 1)
              .slice(Math.max(0, page - 3), Math.min(totalPages, page + 2))
              .map((pNum) => (
                <button
                  key={pNum}
                  type="button"
                  onClick={() => setPage(pNum)}
                  className={`px-2.5 py-1 rounded-md border text-xs font-semibold ${
                    pNum === page
                      ? "bg-[#1E40AF] text-white border-[#1E40AF]"
                      : "border-[#E2E8F0] dark:border-slate-700 text-[#334155] dark:text-slate-300 hover:bg-[#F8FAFC] dark:hover:bg-slate-800"
                  }`}
                >
                  {pNum}
                </button>
              ))}
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#E2E8F0] dark:border-slate-700 disabled:opacity-40 hover:bg-[#F8FAFC] dark:hover:bg-slate-800 text-[#0F172A] dark:text-slate-200"
            >
              Next <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Edit Citizen Modal */}
      {editTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={saveEditProfile}
            className="w-full max-w-md rounded-lg bg-white dark:bg-slate-900 border border-[#E2E8F0] dark:border-slate-700 shadow-xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#0F172A] dark:text-slate-100">
                Edit Citizen Information ({editTarget.user_id})
              </h3>
              <button
                type="button"
                onClick={() => setEditTarget(null)}
                className="p-1 rounded-lg hover:bg-[#F1F5F9] dark:hover:bg-slate-800 text-[#64748B]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <label className="block space-y-1">
                <span className="font-semibold text-[#334155] dark:text-slate-300">Full Name</span>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800 text-[#0F172A] dark:text-slate-100"
                />
              </label>
              <label className="block space-y-1">
                <span className="font-semibold text-[#334155] dark:text-slate-300">Email Address</span>
                <input
                  type="email"
                  required
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800 text-[#0F172A] dark:text-slate-100"
                />
              </label>
              <div className="grid grid-cols-2 gap-2.5">
                <label className="block space-y-1">
                  <span className="font-semibold text-[#334155] dark:text-slate-300">District</span>
                  <input
                    type="text"
                    value={editDistrict}
                    onChange={(e) => setEditDistrict(e.target.value)}
                    placeholder="Nanded"
                    className="w-full h-9 px-3 rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800 text-[#0F172A] dark:text-slate-100"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="font-semibold text-[#334155] dark:text-slate-300">Taluka</span>
                  <input
                    type="text"
                    value={editTaluka}
                    onChange={(e) => setEditTaluka(e.target.value)}
                    placeholder="Mukhed"
                    className="w-full h-9 px-3 rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800 text-[#0F172A] dark:text-slate-100"
                  />
                </label>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditTarget(null)}
                className="px-3 py-1.5 rounded-lg border border-[#E2E8F0] dark:border-slate-700 text-xs font-medium text-[#475569] dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-3 py-1.5 rounded-lg bg-[#1E40AF] text-white text-xs font-semibold hover:bg-[#1D4ED8] disabled:opacity-50"
              >
                {busy ? "Saving..." : "Save Changes"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Citizen Profile Details Side Drawer */}
      {(selected || loadingDetail) && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 flex justify-end">
          <div className="w-full max-w-2xl bg-white dark:bg-slate-900 h-full overflow-y-auto shadow-2xl border-l border-[#E2E8F0] dark:border-slate-700 p-5 space-y-4">
            {loadingDetail && !selected ? (
              <div className="py-12 text-center text-xs text-[#64748B]">
                Loading citizen profile...
              </div>
            ) : (
              selected && (
                <>
                  <div className="flex items-start justify-between gap-3 border-b border-[#E2E8F0] dark:border-slate-800 pb-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <h2 className="text-base font-bold text-[#0F172A] dark:text-slate-100">
                          {selected.citizen.full_name}
                        </h2>
                        <StatusPill status={selected.citizen.display_status} />
                      </div>
                      <p className="text-xs font-mono text-[#64748B] dark:text-slate-400 mt-0.5">
                        {selected.citizen.user_id} · {selected.citizen.email_demo}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelected(null)}
                      aria-label="Close citizen profile drawer"
                      className="p-1.5 rounded-lg hover:bg-[#F1F5F9] dark:hover:bg-slate-800 text-[#64748B]"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  {msg && (
                    <div
                      className={`p-3 rounded-lg text-xs font-medium border ${
                        msg.type === "ok"
                          ? "bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800"
                          : "bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800"
                      }`}
                    >
                      {msg.text}
                    </div>
                  )}

                  {/* Drawer Tabs */}
                  <div className="flex items-center gap-2 border-b border-[#E2E8F0] dark:border-slate-800 pb-2 text-xs">
                    {(
                      [
                        { id: "profile", label: "Profile & Info" },
                        { id: "complaints", label: `Complaints (${selected.complaintStats.total})` },
                        { id: "activity", label: "Status & Activity" },
                      ] as const
                    ).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setDrawerTab(t.id)}
                        className={`px-3 py-1.5 rounded-lg font-semibold ${
                          drawerTab === t.id
                            ? "bg-[#1E40AF] text-white"
                            : "text-[#64748B] dark:text-slate-400 hover:bg-[#F8FAFC] dark:hover:bg-slate-800"
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>

                  {drawerTab === "profile" && (
                    <div className="space-y-4 text-xs">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="rounded-lg border border-[#E2E8F0] dark:border-slate-700 p-3.5 space-y-1.5">
                          <p className="font-bold text-[#0F172A] dark:text-slate-100">
                            Personal Information
                          </p>
                          <p className="text-[#475569] dark:text-slate-300">
                            <strong>Citizen ID:</strong> {selected.citizen.user_id}
                          </p>
                          <p className="text-[#475569] dark:text-slate-300">
                            <strong>Full Name:</strong> {selected.citizen.full_name}
                          </p>
                          <p className="text-[#475569] dark:text-slate-300">
                            <strong>Email:</strong> {selected.citizen.email_demo}
                          </p>
                          <p className="text-[#475569] dark:text-slate-300">
                            <strong>Mobile:</strong> {selected.citizen.mobile_masked}
                          </p>
                        </div>

                        <div className="rounded-lg border border-[#E2E8F0] dark:border-slate-700 p-3.5 space-y-1.5">
                          <p className="font-bold text-[#0F172A] dark:text-slate-100">
                            Location Information
                          </p>
                          <p className="text-[#475569] dark:text-slate-300">
                            <strong>District:</strong> {selected.citizen.district}
                          </p>
                          <p className="text-[#475569] dark:text-slate-300">
                            <strong>Taluka:</strong> {selected.citizen.taluka}
                          </p>
                          <p className="text-[#475569] dark:text-slate-300">
                            <strong>Locality:</strong> {selected.citizen.locality}
                          </p>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="rounded-lg border border-[#E2E8F0] dark:border-slate-700 p-3.5 space-y-1.5">
                          <p className="font-bold text-[#0F172A] dark:text-slate-100">
                            Account Information
                          </p>
                          <p className="text-[#475569] dark:text-slate-300">
                            <strong>Registration Date:</strong>{" "}
                            {selected.citizen.created_at.slice(0, 10)}
                          </p>
                          <p className="text-[#475569] dark:text-slate-300">
                            <strong>Account Status:</strong> {selected.citizen.display_status} (
                            {selected.citizen.account_status})
                          </p>
                          <div className="flex items-center gap-2">
                            <strong className="text-[#475569] dark:text-slate-300">
                              Verification:
                            </strong>
                            <VerificationBadge status={selected.citizen.verification_status} />
                          </div>
                          {selected.citizen.last_login_at && (
                            <p className="text-[#475569] dark:text-slate-300">
                              <strong>Last Login:</strong>{" "}
                              {selected.citizen.last_login_at.slice(0, 16).replace("T", " ")}
                            </p>
                          )}
                        </div>

                        <div className="rounded-lg border border-[#E2E8F0] dark:border-slate-700 p-3.5 space-y-1.5">
                          <p className="font-bold text-[#0F172A] dark:text-slate-100">
                            Grievance Summary
                          </p>
                          <div className="grid grid-cols-3 gap-2 pt-1">
                            <div className="rounded-lg bg-[#F8FAFC] dark:bg-slate-800 p-2 text-center">
                              <p className="text-[10px] text-[#64748B]">Total</p>
                              <p className="text-base font-bold text-[#0F172A] dark:text-slate-100">
                                {selected.complaintStats.total}
                              </p>
                            </div>
                            <div className="rounded-lg bg-amber-50 dark:bg-amber-950/30 p-2 text-center">
                              <p className="text-[10px] text-amber-700 dark:text-amber-300">Open</p>
                              <p className="text-base font-bold text-amber-800 dark:text-amber-200">
                                {selected.complaintStats.pending}
                              </p>
                            </div>
                            <div className="rounded-lg bg-emerald-50 dark:bg-emerald-950/30 p-2 text-center">
                              <p className="text-[10px] text-emerald-700 dark:text-emerald-300">
                                Resolved
                              </p>
                              <p className="text-base font-bold text-emerald-800 dark:text-emerald-200">
                                {selected.complaintStats.resolved}
                              </p>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {drawerTab === "complaints" && (
                    <div className="space-y-2 text-xs">
                      {selected.complaints.length === 0 ? (
                        <p className="py-6 text-center text-[#64748B]">
                          No complaints registered by this citizen.
                        </p>
                      ) : (
                        selected.complaints.map((c) => {
                          const gid = String(c.grievance_id);
                          return (
                            <div
                              key={gid}
                              className="rounded-lg border border-[#E2E8F0] dark:border-slate-700 p-3 flex items-center justify-between gap-2"
                            >
                              <div>
                                <div className="flex items-center gap-2">
                                  <span className="font-mono font-bold text-[#0F172A] dark:text-slate-100">
                                    {gid}
                                  </span>
                                  <StatusBadge status={String(c.status)} />
                                  <PriorityBadge priority={String(c.priority) as "CRITICAL" | "HIGH" | "MEDIUM" | "LOW"} />
                                </div>
                                <p className="text-[#475569] dark:text-slate-300 mt-1">
                                  {String(c.subcategory)} · {String(c.submission_date)}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => onOpenCase(gid)}
                                className="text-xs font-semibold text-[#1E40AF] dark:text-blue-400 hover:underline"
                              >
                                Open &rarr;
                              </button>
                            </div>
                          );
                        })
                      )}
                    </div>
                  )}

                  {drawerTab === "activity" && (
                    <div className="space-y-4 text-xs">
                      {/* Verification & Account Status Controls */}
                      <div className="rounded-lg border border-[#E2E8F0] dark:border-slate-700 p-3.5 space-y-3">
                        <p className="font-bold text-[#0F172A] dark:text-slate-100 flex items-center gap-1.5">
                          <ShieldCheck className="w-4 h-4 text-emerald-600" /> Verification &amp;
                          Account Moderation
                        </p>
                        <textarea
                          rows={2}
                          value={reasonInput}
                          onChange={(e) => setReasonInput(e.target.value)}
                          placeholder="Mandatory reason for rejection, suspension, or reinstatement..."
                          className="w-full rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800 p-2 text-xs text-[#0F172A] dark:text-slate-100"
                        />
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void runVerification(
                                selected.citizen.user_id,
                                "Verified",
                                reasonInput || "Verified by Admin"
                              )
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold hover:bg-emerald-700"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" /> Verify
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => setSuspModal((v) => !v)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-600 text-white font-semibold hover:bg-rose-700"
                          >
                            <Lock className="w-3.5 h-3.5" /> Suspend / Block
                          </button>
                          {selected.citizen.account_status !== "Active" && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                setConfirmState({
                                  title: "Reinstate Citizen Account",
                                  description: `Restore active access for ${selected.citizen.full_name}?`,
                                  confirmLabel: "Reinstate",
                                  tone: "primary",
                                  onConfirm: async () => {
                                    await runModeration(selected.citizen.user_id, {
                                      action: "REINSTATE",
                                      reason: reasonInput.trim() || "Reinstated by Admin",
                                    });
                                    setConfirmState(null);
                                  },
                                })
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-600 text-white font-semibold hover:bg-blue-700"
                            >
                              Reinstate Active
                            </button>
                          )}
                        </div>

                        {suspModal && (
                          <div className="p-3 rounded-lg bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 space-y-2">
                            <div className="flex flex-wrap gap-2">
                              <select
                                value={suspType}
                                onChange={(e) =>
                                  setSuspType(
                                    e.target.value as "Temporary" | "Indefinite" | "Permanent"
                                  )
                                }
                                className="h-8 rounded border border-rose-200 dark:border-rose-800 bg-white dark:bg-slate-800 px-2"
                              >
                                <option value="Temporary">Temporary</option>
                                <option value="Indefinite">Indefinite</option>
                                <option value="Permanent">Permanent</option>
                              </select>
                              {suspType === "Temporary" && (
                                <input
                                  type="number"
                                  min={1}
                                  value={suspDays}
                                  onChange={(e) => setSuspDays(e.target.value)}
                                  className="h-8 w-20 rounded border border-rose-200 dark:border-rose-800 bg-white dark:bg-slate-800 px-2"
                                />
                              )}
                              <button
                                type="button"
                                disabled={busy || !reasonInput.trim()}
                                onClick={() =>
                                  setConfirmState({
                                    title: "Confirm Account Suspension",
                                    description: `Block grievance submissions for ${selected.citizen.full_name}?`,
                                    confirmLabel: "Confirm Block",
                                    tone: "danger",
                                    onConfirm: async () => {
                                      await runModeration(selected.citizen.user_id, {
                                        action:
                                          suspType === "Permanent" ? "DISABLE" : "SUSPEND",
                                        reason: reasonInput.trim(),
                                        suspensionType: suspType,
                                        durationDays:
                                          suspType === "Temporary"
                                            ? Number(suspDays) || 7
                                            : undefined,
                                      });
                                      setConfirmState(null);
                                    },
                                  })
                                }
                                className="px-3 py-1 rounded bg-rose-700 text-white font-semibold disabled:opacity-50"
                              >
                                Apply Block
                              </button>
                            </div>
                          </div>
                        )}
                      </div>

                      {/* History Lists */}
                      <div className="space-y-2">
                        <p className="font-bold text-[#0F172A] dark:text-slate-100">
                          Verification &amp; Moderation Log
                        </p>
                        {[...selected.verifications, ...selected.suspensions, ...selected.flags]
                          .sort((a, b) =>
                            String(b.created_at ?? "").localeCompare(String(a.created_at ?? ""))
                          )
                          .slice(0, 12)
                          .map((ev, idx) => (
                            <div
                              key={idx}
                              className="rounded-lg border border-[#E2E8F0] dark:border-slate-700 p-2.5 flex items-center justify-between gap-2"
                            >
                              <div>
                                <p className="font-semibold text-[#0F172A] dark:text-slate-100">
                                  {String(ev.decision ?? ev.action ?? ev.flag_type ?? "Event")}
                                </p>
                                <p className="text-[#64748B] dark:text-slate-400">
                                  {String(ev.reason ?? "")}
                                </p>
                              </div>
                              <span className="text-[10px] text-[#64748B] whitespace-nowrap">
                                {String(ev.created_at ?? "").slice(0, 10)}
                              </span>
                            </div>
                          ))}
                      </div>
                    </div>
                  )}
                </>
              )
            )}
          </div>
        </div>
      )}

      {confirmState && (
        <ConfirmDialog
          open={true}
          title={confirmState.title}
          description={confirmState.description}
          confirmLabel={confirmState.confirmLabel}
          tone={confirmState.tone}
          onConfirm={() => void confirmState.onConfirm()}
          onCancel={() => setConfirmState(null)}
        />
      )}
    </div>
  );
}
