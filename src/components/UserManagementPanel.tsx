"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  Flag,
  Lock,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  Users,
  X,
  XCircle,
} from "lucide-react";
import { PriorityBadge, StatusBadge } from "@/components/Badges";
import { ConfirmDialog } from "@/components/ConfirmDialog";

interface CitizenRow {
  user_id: string;
  full_name: string;
  email_demo: string;
  mobile_masked: string;
  verification_status: string;
  account_status: string;
  is_flagged: boolean;
  flag_reason: string | null;
  is_active: boolean;
  last_login_at: string | null;
  created_at: string;
  total_complaints: number;
  flagged_complaints: number;
}

interface CitizenDetail {
  citizen: CitizenRow & { verification_note: string };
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

function VerificationBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    Verified: "bg-emerald-50 text-emerald-900 border-emerald-200",
    "Pending Verification": "bg-amber-50 text-amber-900 border-amber-200",
    "Additional Information Required": "bg-sky-50 text-sky-900 border-sky-200",
    Rejected: "bg-rose-50 text-rose-900 border-rose-200",
  };
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
        styles[status] ?? "bg-slate-50 text-slate-800 border-[#E2E8F0]"
      }`}
    >
      {status}
    </span>
  );
}

function AccountBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    Active: "bg-[#F1F5F9] text-[#142B49] border-[#E2E8F0]",
    Suspended: "bg-rose-50 text-rose-900 border-rose-200",
    Disabled: "bg-slate-200 text-slate-900 border-slate-300",
  };
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
        styles[status] ?? "bg-slate-100 text-slate-800 border-[#E2E8F0]"
      }`}
    >
      {status}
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
  const pageSize = 15;

  const [verificationFilter, setVerificationFilter] = useState("ALL");
  const [accountFilter, setAccountFilter] = useState("ALL");
  const [flaggedOnly, setFlaggedOnly] = useState(false);
  const [qInput, setQInput] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");

  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);
  const [lastRefreshedAt, setLastRefreshedAt] = useState<string | null>(null);

  const [selected, setSelected] = useState<CitizenDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [drawerTab, setDrawerTab] = useState<"complaints" | "verification" | "moderation">("complaints");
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
  const [suspEvidence, setSuspEvidence] = useState("");
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Debounce search input (300ms) and reset page to 1
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQ(qInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [qInput]);

  const loadList = useCallback(async () => {
    setLoading(true);
    setListError(null);
    try {
      const params = new URLSearchParams({
        page: String(page),
        pageSize: String(pageSize),
      });
      if (verificationFilter !== "ALL") params.set("verificationStatus", verificationFilter);
      if (accountFilter !== "ALL") params.set("accountStatus", accountFilter);
      if (flaggedOnly) params.set("flaggedOnly", "true");
      if (debouncedQ) params.set("q", debouncedQ);

      const res = await fetch(`/api/admin/users?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setStats(data.stats);
        setCitizens(data.items ?? []);
        setTotal(data.total ?? 0);
        setLastRefreshedAt(new Date().toLocaleTimeString());
      } else {
        const err = await res.json().catch(() => ({}));
        setListError(err.error || `Unable to load citizens (HTTP ${res.status}).`);
      }
    } catch {
      setListError("Network error while loading citizen directory. Previous results preserved.");
    } finally {
      setLoading(false);
    }
  }, [verificationFilter, accountFilter, flaggedOnly, debouncedQ, page]);

  useEffect(() => {
    loadList();
  }, [loadList]);

  function clearFilters() {
    setVerificationFilter("ALL");
    setAccountFilter("ALL");
    setFlaggedOnly(false);
    setQInput("");
    setDebouncedQ("");
    setPage(1);
  }

  const hasActiveFilters =
    verificationFilter !== "ALL" ||
    accountFilter !== "ALL" ||
    flaggedOnly ||
    Boolean(qInput.trim());

  async function openProfile(userId: string) {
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

  async function runVerification(decision: "Verified" | "Rejected" | "Additional Information Required") {
    if (!selected) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch(`/api/admin/users/${encodeURIComponent(selected.citizen.user_id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "verification", decision, reason: reasonInput }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMsg({ type: "err", text: data.error || "Verification update failed." });
      } else {
        setSelected(data);
        setReasonInput("");
        setMsg({ type: "ok", text: `Verification updated to '${decision}' and logged to System Audit.` });
        await loadList();
      }
    } finally {
      setBusy(false);
    }
  }

  async function runModeration(
    action: "FLAG" | "CLEAR_FLAG" | "WARN" | "SUSPEND" | "REINSTATE" | "DISABLE",
    extra?: { suspensionType?: "Temporary" | "Indefinite" | "Permanent"; durationDays?: number; evidenceIds?: string[] }
  ) {
    if (!selected) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch(`/api/admin/users/${encodeURIComponent(selected.citizen.user_id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "moderation",
          action,
          reason: reasonInput,
          ...extra,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMsg({ type: "err", text: data.error || "Moderation action failed." });
      } else {
        setSelected(data);
        setReasonInput("");
        setSuspModal(false);
        setMsg({ type: "ok", text: `Moderation action '${action}' recorded and audited.` });
        await loadList();
      }
    } finally {
      setBusy(false);
    }
  }

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="space-y-4">
      <ConfirmDialog
        open={Boolean(confirmState)}
        title={confirmState?.title ?? ""}
        description={confirmState?.description ?? ""}
        confirmLabel={confirmState?.confirmLabel ?? "Confirm"}
        tone={confirmState?.tone ?? "primary"}
        busy={busy}
        onCancel={() => setConfirmState(null)}
        onConfirm={async () => {
          if (!confirmState) return;
          const fn = confirmState.onConfirm;
          setConfirmState(null);
          await fn();
        }}
      />

      {listError && (
        <div className="bg-rose-50 border border-rose-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-rose-900">
          <span>{listError}</span>
          <button
            type="button"
            onClick={loadList}
            className="h-8 px-3 rounded-lg bg-white border border-rose-200 font-semibold hover:bg-rose-100"
          >
            Retry
          </button>
        </div>
      )}
      {/* A. Professional Page Header */}
      <div className="bg-white rounded-xl border border-[#E2E8F0] p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-bold text-[#172B4D] flex items-center gap-2">
              <Users className="w-5 h-5 text-[#142B49]" />
              Citizen User Management
            </h2>
            <span className="px-2.5 py-0.5 rounded-full bg-[#F1F5F9] text-[#142B49] border border-[#E2E8F0] text-xs font-semibold tabular-nums">
              {stats?.totalCitizens ?? 0} Registered Citizens
            </span>
          </div>
          <p className="text-xs text-[#64748B]">
            Manage citizen accounts, review verification status, investigate suspicious activity and maintain account integrity.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {lastRefreshedAt && (
            <span className="text-[11px] text-[#64748B] inline-flex items-center gap-1">
              <Clock className="w-3.5 h-3.5" />
              Refreshed {lastRefreshedAt}
            </span>
          )}
          <button
            type="button"
            disabled={loading}
            onClick={loadList}
            className="h-9 inline-flex items-center gap-1.5 px-3.5 rounded-[10px] bg-[#F8FAFC] hover:bg-[#F1F5F9] text-[#142B49] border border-[#E2E8F0] text-xs font-semibold transition disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* B. Overview KPI Section */}
      {stats && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3" aria-label="Citizen account statistics">
          <button
            type="button"
            onClick={clearFilters}
            className={`text-left rounded-xl border p-3.5 transition ${
              !hasActiveFilters
                ? "bg-[#F1F5F9]/60 border-[#142B49] ring-1 ring-[#142B49]"
                : "bg-white border-[#E2E8F0] hover:border-[#142B49]"
            }`}
          >
            <div className="text-[11px] font-semibold text-[#64748B]">Total Citizens</div>
            <div className="text-xl font-bold text-[#172B4D] mt-1 tabular-nums">{stats.totalCitizens}</div>
            <div className="text-[11px] text-[#64748B] mt-0.5">All citizen rows</div>
          </button>

          <button
            type="button"
            onClick={() => {
              setVerificationFilter(verificationFilter === "Verified" ? "ALL" : "Verified");
              setAccountFilter("ALL");
              setFlaggedOnly(false);
              setPage(1);
            }}
            className={`text-left rounded-xl border p-3.5 transition ${
              verificationFilter === "Verified"
                ? "bg-emerald-50 border-emerald-600 ring-1 ring-emerald-600"
                : "bg-white border-[#E2E8F0] hover:border-emerald-600"
            }`}
          >
            <div className="text-[11px] font-semibold text-emerald-800">Verified</div>
            <div className="text-xl font-bold text-emerald-900 mt-1 tabular-nums">{stats.verifiedCitizens}</div>
            <div className="text-[11px] text-[#64748B] mt-0.5">Approved accounts</div>
          </button>

          <button
            type="button"
            onClick={() => {
              setVerificationFilter(
                verificationFilter === "Pending Verification" ? "ALL" : "Pending Verification"
              );
              setAccountFilter("ALL");
              setFlaggedOnly(false);
              setPage(1);
            }}
            className={`text-left rounded-xl border p-3.5 transition ${
              verificationFilter === "Pending Verification"
                ? "bg-amber-50 border-amber-600 ring-1 ring-amber-600"
                : "bg-white border-[#E2E8F0] hover:border-amber-600"
            }`}
          >
            <div className="text-[11px] font-semibold text-amber-800">Pending Verification</div>
            <div className="text-xl font-bold text-amber-900 mt-1 tabular-nums">{stats.pendingVerification}</div>
            <div className="text-[11px] text-[#64748B] mt-0.5">Awaiting review</div>
          </button>

          <button
            type="button"
            onClick={() => {
              setAccountFilter(accountFilter === "Suspended" ? "ALL" : "Suspended");
              setVerificationFilter("ALL");
              setFlaggedOnly(false);
              setPage(1);
            }}
            className={`text-left rounded-xl border p-3.5 transition ${
              accountFilter === "Suspended"
                ? "bg-rose-50 border-rose-600 ring-1 ring-rose-600"
                : "bg-white border-[#E2E8F0] hover:border-rose-600"
            }`}
          >
            <div className="text-[11px] font-semibold text-rose-800">Suspended / Disabled</div>
            <div className="text-xl font-bold text-rose-900 mt-1 tabular-nums">{stats.suspendedCitizens}</div>
            <div className="text-[11px] text-[#64748B] mt-0.5">Submission blocked</div>
          </button>

          <button
            type="button"
            onClick={() => {
              setAccountFilter(accountFilter === "Active" ? "ALL" : "Active");
              setVerificationFilter("ALL");
              setFlaggedOnly(false);
              setPage(1);
            }}
            className={`text-left rounded-xl border p-3.5 transition ${
              accountFilter === "Active"
                ? "bg-[#F1F5F9] border-[#142B49] ring-1 ring-[#142B49]"
                : "bg-white border-[#E2E8F0] hover:border-[#142B49]"
            }`}
          >
            <div className="text-[11px] font-semibold text-[#142B49]">Active Accounts</div>
            <div className="text-xl font-bold text-[#142B49] mt-1 tabular-nums">{stats.activeCitizens}</div>
            <div className="text-[11px] text-[#64748B] mt-0.5">In good standing</div>
          </button>

          <button
            type="button"
            onClick={() => {
              setFlaggedOnly((v) => !v);
              setVerificationFilter("ALL");
              setAccountFilter("ALL");
              setPage(1);
            }}
            className={`text-left rounded-xl border p-3.5 transition ${
              flaggedOnly
                ? "bg-rose-50 border-rose-600 ring-1 ring-rose-600"
                : "bg-white border-[#E2E8F0] hover:border-rose-600"
            }`}
          >
            <div className="text-[11px] font-semibold text-rose-800">Flagged Accounts</div>
            <div className="text-xl font-bold text-rose-900 mt-1 tabular-nums">{stats.flaggedAccounts}</div>
            <div className="text-[11px] text-[#64748B] mt-0.5">Signals for review</div>
          </button>
        </div>
      )}

      {/* D. Search and Filters */}
      <div className="bg-white rounded-xl border border-[#E2E8F0] p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative flex items-center min-w-[220px] flex-1 max-w-sm">
            <Search className="w-4 h-4 text-[#64748B] absolute left-3 pointer-events-none" />
            <input
              type="text"
              aria-label="Search citizens by name, ID, or email"
              value={qInput}
              onChange={(e) => setQInput(e.target.value)}
              placeholder="Search name, USR-CITIZEN-..., email..."
              className="h-9 w-full pl-9 pr-3 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] text-[13px] text-[#172B4D] placeholder:text-[#64748B]"
            />
          </div>

          <select
            aria-label="Filter by verification status"
            value={verificationFilter}
            onChange={(e) => {
              setVerificationFilter(e.target.value);
              setPage(1);
            }}
            className="h-9 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 text-[13px] text-[#172B4D]"
          >
            <option value="ALL">All Verification States</option>
            <option value="Verified">Verified</option>
            <option value="Pending Verification">Pending Verification</option>
            <option value="Additional Information Required">Additional Info Required</option>
            <option value="Rejected">Rejected</option>
          </select>

          <select
            aria-label="Filter by account status"
            value={accountFilter}
            onChange={(e) => {
              setAccountFilter(e.target.value);
              setPage(1);
            }}
            className="h-9 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 text-[13px] text-[#172B4D]"
          >
            <option value="ALL">All Account States</option>
            <option value="Active">Active</option>
            <option value="Suspended">Suspended / Disabled</option>
          </select>

          <button
            type="button"
            onClick={() => {
              setFlaggedOnly((v) => !v);
              setPage(1);
            }}
            className={`h-9 inline-flex items-center gap-1.5 px-3 rounded-[10px] border text-xs font-semibold transition ${
              flaggedOnly
                ? "bg-rose-50 border-rose-300 text-rose-900"
                : "bg-[#F8FAFC] border-[#E2E8F0] text-[#142B49] hover:bg-[#F1F5F9]"
            }`}
          >
            <Flag className="w-3.5 h-3.5" />
            Flagged Only
          </button>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="h-9 px-3 rounded-[10px] text-xs font-semibold text-[#64748B] hover:text-[#172B4D] hover:bg-[#F8FAFC] transition"
            >
              Clear filters
            </button>
          )}
        </div>

        <span className="text-xs text-[#64748B] tabular-nums">
          {loading ? "Loading..." : `${total} matching citizen(s)`}
        </span>
      </div>

      {/* C. Citizen Directory (Desktop Table + Mobile Cards) */}
      <div className="bg-white rounded-xl border border-[#E2E8F0] overflow-hidden">
        <div className="px-4 py-3 bg-[#F8FAFC] border-b border-[#E2E8F0] flex items-center justify-between">
          <span className="text-sm font-semibold text-[#172B4D] flex items-center gap-2">
            <UserCheck className="w-4 h-4 text-[#142B49]" />
            Citizen Directory
          </span>
          <span className="text-[11px] text-[#64748B]">Synthetic demo accounts • Mobile masked</span>
        </div>

        {/* Desktop Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F8FAFC]/80 text-[#64748B] border-b border-[#E2E8F0] sticky top-0">
              <tr>
                <th className="px-4 py-2.5 font-semibold">Citizen</th>
                <th className="px-4 py-2.5 font-semibold">Contact (Masked)</th>
                <th className="px-4 py-2.5 font-semibold">Verification</th>
                <th className="px-4 py-2.5 font-semibold">Account Status</th>
                <th className="px-4 py-2.5 font-semibold text-right">Complaints</th>
                <th className="px-4 py-2.5 font-semibold">Registered</th>
                <th className="px-4 py-2.5 font-semibold text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9]">
              {citizens.map((c) => (
                <tr key={c.user_id} className="hover:bg-[#F8FAFC] transition">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-full bg-[#F1F5F9] border border-[#E2E8F0] text-[#142B49] font-bold text-[11px] flex items-center justify-center shrink-0">
                        {getInitials(c.full_name)}
                      </div>
                      <div className="min-w-0">
                        <div className="font-semibold text-[#172B4D] flex items-center gap-1.5">
                          <span className="truncate">{c.full_name}</span>
                          {c.is_flagged && (
                            <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 text-[10px] font-semibold shrink-0">
                              FLAGGED
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-[#64748B] font-mono">{c.user_id}</div>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="text-[#172B4D] truncate max-w-[200px]">{c.email_demo}</div>
                    <div className="text-[11px] text-[#64748B] tabular-nums">{c.mobile_masked}</div>
                  </td>
                  <td className="px-4 py-3">
                    <VerificationBadge status={c.verification_status} />
                  </td>
                  <td className="px-4 py-3">
                    <AccountBadge status={c.account_status} />
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    <span className="font-semibold text-[#172B4D]">{c.total_complaints}</span>
                    {c.flagged_complaints > 0 && (
                      <span className="block text-[11px] text-rose-700">{c.flagged_complaints} quarantined</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-[#64748B] tabular-nums whitespace-nowrap">
                    {new Date(c.created_at).toLocaleDateString()}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      disabled={loadingDetail}
                      onClick={() => openProfile(c.user_id)}
                      className="h-8 inline-flex items-center gap-1.5 px-3 rounded-lg bg-[#F1F5F9] hover:bg-[#E2E8F0] text-[#142B49] border border-[#E2E8F0] font-semibold transition"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      View Profile
                    </button>
                  </td>
                </tr>
              ))}
              {citizens.length === 0 && !loading && (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-[#64748B]">
                    No citizen accounts match your current search or filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Mobile Stacked Cards */}
        <div className="md:hidden divide-y divide-[#F1F5F9]">
          {citizens.map((c) => (
            <div key={c.user_id} className="p-4 space-y-2.5 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-full bg-[#F1F5F9] border border-[#E2E8F0] text-[#142B49] font-bold text-[11px] flex items-center justify-center shrink-0">
                    {getInitials(c.full_name)}
                  </div>
                  <div className="min-w-0">
                    <div className="font-semibold text-[#172B4D] truncate">{c.full_name}</div>
                    <div className="text-[11px] text-[#64748B]">{c.user_id} • {c.mobile_masked}</div>
                  </div>
                </div>
                {c.is_flagged && (
                  <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 text-[10px] font-semibold shrink-0">
                    FLAGGED
                  </span>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                <VerificationBadge status={c.verification_status} />
                <AccountBadge status={c.account_status} />
                <span className="px-2 py-0.5 rounded-full bg-[#F8FAFC] border border-[#E2E8F0] text-[11px] text-[#64748B]">
                  {c.total_complaints} complaints
                </span>
              </div>
              <button
                type="button"
                disabled={loadingDetail}
                onClick={() => openProfile(c.user_id)}
                className="w-full h-9 rounded-lg bg-[#F1F5F9] hover:bg-[#E2E8F0] text-[#142B49] border border-[#E2E8F0] font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <Eye className="w-3.5 h-3.5" />
                View Profile
              </button>
            </div>
          ))}
          {citizens.length === 0 && !loading && (
            <div className="p-8 text-center text-xs text-[#64748B]">
              No citizen accounts match your current search or filters.
            </div>
          )}
        </div>

        {/* Functional Server-Side Pagination Footer */}
        <div className="px-4 py-3 bg-[#F8FAFC] border-t border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-[#64748B] tabular-nums">
            {total === 0
              ? "0 results"
              : `Showing ${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, total)} of ${total} • Page ${page} of ${totalPages}`}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label="Previous citizen page"
              disabled={loading || page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="h-8 px-2.5 inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-white text-[#142B49] font-semibold hover:bg-[#F1F5F9] disabled:opacity-40"
            >
              <ChevronLeft className="w-4 h-4" />
              Previous
            </button>
            <button
              type="button"
              aria-label="Next citizen page"
              disabled={loading || page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="h-8 px-2.5 inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-white text-[#142B49] font-semibold hover:bg-[#F1F5F9] disabled:opacity-40"
            >
              Next
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* E. Slide-Over Citizen Profile Drawer */}
      {selected && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-[#0F213A]/40 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-label={`Citizen profile for ${selected.citizen.full_name}`}
        >
          <div className="w-full max-w-2xl bg-white h-full overflow-y-auto border-l border-[#E2E8F0] shadow-2xl flex flex-col">
            {/* Drawer Header */}
            <div className="sticky top-0 z-10 bg-white border-b border-[#E2E8F0] px-5 py-4 flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-full bg-[#142B49] text-white font-bold text-sm flex items-center justify-center shrink-0">
                  {getInitials(selected.citizen.full_name)}
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-bold text-[#172B4D] truncate">
                      {selected.citizen.full_name}
                    </h3>
                    <VerificationBadge status={selected.citizen.verification_status} />
                    <AccountBadge status={selected.citizen.account_status} />
                  </div>
                  <div className="text-xs text-[#64748B] mt-0.5">
                    {selected.citizen.user_id} • {selected.citizen.email_demo}
                  </div>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close citizen profile"
                onClick={() => setSelected(null)}
                className="p-2 rounded-lg border border-[#E2E8F0] text-[#64748B] hover:text-[#172B4D] hover:bg-[#F8FAFC]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-5 text-xs flex-1">
              {msg && (
                <div
                  className={`px-3.5 py-2.5 rounded-xl border font-semibold ${
                    msg.type === "ok"
                      ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                      : "bg-rose-50 border-rose-200 text-rose-900"
                  }`}
                >
                  {msg.text}
                </div>
              )}

              {/* 1. Personal Information */}
              <section className="rounded-xl border border-[#E2E8F0] p-4 space-y-3">
                <div className="text-sm font-semibold text-[#172B4D]">Personal &amp; Account Information</div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <div>
                    <div className="text-[11px] text-[#64748B]">User ID</div>
                    <div className="font-semibold text-[#172B4D] font-mono mt-0.5">{selected.citizen.user_id}</div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[#64748B]">Masked Mobile</div>
                    <div className="font-semibold text-[#172B4D] tabular-nums mt-0.5">{selected.citizen.mobile_masked}</div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[#64748B]">Registered</div>
                    <div className="font-semibold text-[#172B4D] mt-0.5">
                      {new Date(selected.citizen.created_at).toLocaleDateString()}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[#64748B]">Last Login</div>
                    <div className="font-semibold text-[#172B4D] mt-0.5">
                      {selected.citizen.last_login_at
                        ? new Date(selected.citizen.last_login_at).toLocaleString()
                        : "Not recorded (Demo)"}
                    </div>
                  </div>
                  <div className="col-span-2">
                    <div className="text-[11px] text-[#64748B]">Verification Policy Notice</div>
                    <div className="text-[#334155] mt-0.5">{selected.citizen.verification_note}</div>
                  </div>
                </div>
                {selected.citizen.is_flagged && selected.citizen.flag_reason && (
                  <div className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-rose-900">
                    <strong>Active Flag Signal:</strong> {selected.citizen.flag_reason}
                  </div>
                )}
              </section>

              {/* 2. Complaint Overview */}
              <section className="space-y-2">
                <div className="text-sm font-semibold text-[#172B4D]">Complaint Overview</div>
                <div className="grid grid-cols-5 gap-2 text-center">
                  <div className="p-2.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
                    <div className="text-[10px] text-[#64748B]">Total</div>
                    <div className="font-bold text-base text-[#172B4D] tabular-nums">{selected.complaintStats.total}</div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
                    <div className="text-[10px] text-[#64748B]">Resolved</div>
                    <div className="font-bold text-base text-emerald-800 tabular-nums">{selected.complaintStats.resolved}</div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
                    <div className="text-[10px] text-[#64748B]">Pending</div>
                    <div className="font-bold text-base text-[#142B49] tabular-nums">{selected.complaintStats.pending}</div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
                    <div className="text-[10px] text-[#64748B]">Disputed</div>
                    <div className="font-bold text-base text-amber-800 tabular-nums">{selected.complaintStats.disputed}</div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
                    <div className="text-[10px] text-[#64748B]">Quarantined</div>
                    <div className="font-bold text-base text-rose-800 tabular-nums">{selected.complaintStats.flagged}</div>
                  </div>
                </div>
              </section>

              {/* Verification & Account Moderation Controls */}
              <section className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-3">
                <div className="text-sm font-semibold text-[#172B4D] flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-[#142B49]" />
                  Verification &amp; Account Moderation
                </div>
                <div>
                  <label htmlFor="citizen-mod-reason" className="block font-semibold text-[#64748B] mb-1">
                    Auditable Reason (Required for reject, info request, flag, warn, suspend, reinstate)
                  </label>
                  <input
                    id="citizen-mod-reason"
                    type="text"
                    value={reasonInput}
                    onChange={(e) => setReasonInput(e.target.value)}
                    placeholder="Enter verification or moderation reason..."
                    className="h-9 w-full rounded-[10px] border border-[#E2E8F0] bg-white px-3 text-[13px]"
                  />
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      setConfirmState({
                        title: "Approve Citizen Verification?",
                        description: `Mark ${selected.citizen.full_name} (${selected.citizen.user_id}) as Verified (Synthetic demo verification).`,
                        confirmLabel: "Approve Verification",
                        tone: "primary",
                        onConfirm: () => runVerification("Verified"),
                      })
                    }
                    className="h-8 px-3 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-semibold inline-flex items-center gap-1"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Approve Verification
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => runVerification("Additional Information Required")}
                    className="h-8 px-3 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-900 border border-sky-200 font-semibold"
                  >
                    Request Info
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      setConfirmState({
                        title: "Reject Citizen Verification?",
                        description: `Reject verification for ${selected.citizen.full_name}. Requires an auditable reason.`,
                        confirmLabel: "Reject Verification",
                        tone: "danger",
                        onConfirm: () => runVerification("Rejected"),
                      })
                    }
                    className="h-8 px-3 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-900 border border-rose-200 font-semibold inline-flex items-center gap-1"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    Reject Verification
                  </button>
                </div>

                <div className="flex flex-wrap gap-2 pt-2 border-t border-[#F1F5F9]">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => runModeration(selected.citizen.is_flagged ? "CLEAR_FLAG" : "FLAG")}
                    className="h-8 px-3 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 font-semibold inline-flex items-center gap-1"
                  >
                    <AlertTriangle className="w-3.5 h-3.5" />
                    {selected.citizen.is_flagged ? "Clear Flag" : "Flag Account"}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => runModeration("WARN")}
                    className="h-8 px-3 rounded-lg bg-white hover:bg-[#F8FAFC] text-[#142B49] border border-[#E2E8F0] font-semibold"
                  >
                    Issue Warning
                  </button>
                  {selected.citizen.account_status === "Active" ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setSuspModal(true)}
                      className="h-8 px-3 rounded-lg bg-rose-700 hover:bg-rose-800 text-white font-semibold inline-flex items-center gap-1"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      Suspend User
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        setConfirmState({
                          title: "Reinstate Citizen Account?",
                          description: `Restore active submission access for ${selected.citizen.full_name} (${selected.citizen.user_id}). Requires an auditable reason.`,
                          confirmLabel: "Reinstate Account",
                          tone: "primary",
                          onConfirm: () => runModeration("REINSTATE"),
                        })
                      }
                      className="h-8 px-3 rounded-lg bg-[#142B49] hover:bg-[#1D3B63] text-white font-semibold inline-flex items-center gap-1"
                    >
                      <ShieldAlert className="w-3.5 h-3.5" />
                      Reinstate Account
                    </button>
                  )}
                </div>

                {suspModal && (
                  <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 space-y-2.5">
                    <div className="font-bold text-rose-950">
                      Confirm Account Suspension — {selected.citizen.full_name} ({selected.citizen.user_id})
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <select
                        aria-label="Suspension type"
                        value={suspType}
                        onChange={(e) => setSuspType(e.target.value as "Temporary" | "Indefinite" | "Permanent")}
                        className="h-8 rounded-lg border border-rose-200 bg-white px-2"
                      >
                        <option value="Temporary">Temporary Suspension</option>
                        <option value="Indefinite">Indefinite Suspension</option>
                        <option value="Permanent">Permanent Deactivation</option>
                      </select>
                      {suspType === "Temporary" && (
                        <input
                          type="number"
                          min={1}
                          max={365}
                          value={suspDays}
                          onChange={(e) => setSuspDays(e.target.value)}
                          placeholder="Duration (days)"
                          className="h-8 rounded-lg border border-rose-200 bg-white px-2"
                        />
                      )}
                      <input
                        type="text"
                        value={suspEvidence}
                        onChange={(e) => setSuspEvidence(e.target.value)}
                        placeholder="Evidence IDs (comma-sep)"
                        className="h-8 rounded-lg border border-rose-200 bg-white px-2"
                      />
                    </div>
                    <div className="text-[11px] text-rose-900">
                      Suspended users are blocked from submitting new complaints while existing complaints remain preserved.
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={busy || !reasonInput.trim()}
                        onClick={() =>
                          runModeration(suspType === "Permanent" ? "DISABLE" : "SUSPEND", {
                            suspensionType: suspType,
                            durationDays: suspType === "Temporary" ? Number(suspDays) || 7 : undefined,
                            evidenceIds: suspEvidence.split(",").map((s) => s.trim()).filter(Boolean),
                          })
                        }
                        className="h-8 px-3 rounded-lg bg-rose-700 text-white font-semibold disabled:opacity-40"
                      >
                        Confirm Suspension
                      </button>
                      <button
                        type="button"
                        onClick={() => setSuspModal(false)}
                        className="h-8 px-3 rounded-lg bg-white border border-rose-200 font-semibold"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </section>

              {/* Tabbed History Section */}
              <section className="space-y-3">
                <div className="flex flex-wrap gap-1.5 border-b border-[#F1F5F9] pb-2">
                  <button
                    type="button"
                    onClick={() => setDrawerTab("complaints")}
                    className={`h-8 px-3 rounded-lg font-semibold transition ${
                      drawerTab === "complaints"
                        ? "bg-[#142B49] text-white"
                        : "bg-[#F8FAFC] text-[#142B49] hover:bg-[#F1F5F9]"
                    }`}
                  >
                    Complaint History ({selected.complaints.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setDrawerTab("verification")}
                    className={`h-8 px-3 rounded-lg font-semibold transition ${
                      drawerTab === "verification"
                        ? "bg-[#142B49] text-white"
                        : "bg-[#F8FAFC] text-[#142B49] hover:bg-[#F1F5F9]"
                    }`}
                  >
                    Verification History ({selected.verifications.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setDrawerTab("moderation")}
                    className={`h-8 px-3 rounded-lg font-semibold transition ${
                      drawerTab === "moderation"
                        ? "bg-[#142B49] text-white"
                        : "bg-[#F8FAFC] text-[#142B49] hover:bg-[#F1F5F9]"
                    }`}
                  >
                    Moderation History ({selected.suspensions.length + selected.flags.length})
                  </button>
                </div>

                {drawerTab === "complaints" && (
                  selected.complaints.length === 0 ? (
                    <div className="p-4 rounded-xl border border-[#E2E8F0] text-center text-[#64748B]">
                      No complaints linked to this citizen account yet.
                    </div>
                  ) : (
                    <div className="divide-y divide-[#F1F5F9] border border-[#E2E8F0] rounded-xl overflow-hidden">
                      {selected.complaints.map((g) => (
                        <div key={String(g.grievance_id)} className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 hover:bg-[#F8FAFC]">
                          <div className="min-w-0">
                            <div className="font-semibold text-[#142B49]">
                              {String(g.grievance_id)} • {String(g.department_id)} • {String(g.submission_date)}
                            </div>
                            <div className="text-[#172B4D] truncate">{String(g.subcategory)}</div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <PriorityBadge priority={String(g.priority)} />
                            <StatusBadge status={String(g.status)} />
                            <button
                              type="button"
                              onClick={() => {
                                const gid = String(g.grievance_id);
                                setSelected(null);
                                onOpenCase(gid);
                              }}
                              className="h-7 px-2.5 rounded-lg bg-[#F1F5F9] text-[#142B49] font-semibold hover:bg-[#E2E8F0]"
                            >
                              Open
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )
                )}

                {drawerTab === "verification" && (
                  selected.verifications.length === 0 ? (
                    <div className="p-4 rounded-xl border border-[#E2E8F0] text-center text-[#64748B]">
                      No verification decisions recorded yet.
                    </div>
                  ) : (
                    <div className="divide-y divide-[#F1F5F9] border border-[#E2E8F0] rounded-xl">
                      {selected.verifications.map((v) => (
                        <div key={String(v.verification_id)} className="px-3.5 py-2.5 space-y-0.5">
                          <div className="flex items-center justify-between gap-2">
                            <strong className="text-[#142B49]">{String(v.decision)}</strong>
                            <span className="text-[11px] text-[#64748B] tabular-nums">
                              {new Date(String(v.created_at)).toLocaleString()}
                            </span>
                          </div>
                          <div className="text-[#334155]">{String(v.reason)}</div>
                          <div className="text-[11px] text-[#64748B]">Reviewed by: {String(v.reviewed_by_name)}</div>
                        </div>
                      ))}
                    </div>
                  )
                )}

                {drawerTab === "moderation" && (
                  selected.suspensions.length === 0 && selected.flags.length === 0 ? (
                    <div className="p-4 rounded-xl border border-[#E2E8F0] text-center text-[#64748B]">
                      No suspensions, flags, or warnings recorded.
                    </div>
                  ) : (
                    <div className="divide-y divide-[#F1F5F9] border border-[#E2E8F0] rounded-xl">
                      {selected.suspensions.map((s) => (
                        <div key={String(s.suspension_id)} className="px-3.5 py-2.5 space-y-0.5">
                          <div className="flex items-center justify-between gap-2">
                            <strong className="text-rose-900">
                              {String(s.action)} ({String(s.suspension_type)}
                              {s.duration_days ? ` · ${String(s.duration_days)}d` : ""})
                            </strong>
                            <span className="text-[11px] text-[#64748B] tabular-nums">
                              {new Date(String(s.created_at)).toLocaleString()}
                            </span>
                          </div>
                          <div className="text-[#334155]">{String(s.reason)}</div>
                          <div className="text-[11px] text-[#64748B]">Actioned by: {String(s.acted_by_name)}</div>
                        </div>
                      ))}
                      {selected.flags.map((f) => (
                        <div key={String(f.flag_id)} className="px-3.5 py-2.5 space-y-0.5">
                          <div className="flex items-center justify-between gap-2">
                            <strong className="text-amber-900">{String(f.flag_type)}</strong>
                            <span className="text-[11px] text-[#64748B] tabular-nums">
                              {new Date(String(f.created_at)).toLocaleString()}
                            </span>
                          </div>
                          <div className="text-[#334155]">{String(f.reason)}</div>
                          <div className="text-[11px] text-[#64748B]">Actioned by: {String(f.acted_by_name)}</div>
                        </div>
                      ))}
                    </div>
                  )
                )}
              </section>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
