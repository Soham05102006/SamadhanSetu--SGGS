"use client";

import React, { useCallback, useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Lock, Search, ShieldAlert, UserCheck, XCircle } from "lucide-react";
import { StatusBadge } from "@/components/Badges";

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
  const [filter, setFilter] = useState("ALL");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);

  const [selected, setSelected] = useState<CitizenDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [reasonInput, setReasonInput] = useState("");
  const [suspModal, setSuspModal] = useState<"SUSPEND" | "DISABLE" | null>(null);
  const [suspType, setSuspType] = useState<"Temporary" | "Indefinite" | "Permanent">("Temporary");
  const [suspDays, setSuspDays] = useState("7");
  const [suspEvidence, setSuspEvidence] = useState("");
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const loadList = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        filter,
        page: String(page),
        pageSize: "15",
      });
      if (q.trim()) params.set("q", q.trim());
      const res = await fetch(`/api/admin/users?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setStats(data.stats);
        setCitizens(data.items ?? []);
        setTotal(data.total ?? 0);
      }
    } finally {
      setLoading(false);
    }
  }, [filter, q, page]);

  useEffect(() => {
    loadList();
  }, [loadList]);

  async function openProfile(userId: string) {
    setLoadingDetail(true);
    setMsg(null);
    setReasonInput("");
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
        setMsg({ type: "ok", text: `Verification updated to '${decision}' and audited.` });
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
        setSuspModal(null);
        setMsg({ type: "ok", text: `Account action '${action}' recorded and audited.` });
        await loadList();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* 6 Citizen Overview KPI Cards */}
      {stats && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <button
            type="button"
            onClick={() => {
              setFilter("ALL");
              setPage(1);
            }}
            className="text-left bg-white rounded-xl border border-[#cde4d8] p-3.5 hover:border-[#143d2b]"
          >
            <div className="text-[11px] font-semibold text-[#527061]">Total Citizens</div>
            <div className="text-xl font-bold text-[#102a1e] mt-1 tabular-nums">{stats.totalCitizens}</div>
            <div className="text-[11px] text-[#527061]">Registered accounts</div>
          </button>
          <button
            type="button"
            onClick={() => {
              setFilter("Verified");
              setPage(1);
            }}
            className="text-left bg-white rounded-xl border border-emerald-200 p-3.5 hover:border-emerald-600"
          >
            <div className="text-[11px] font-semibold text-emerald-800">Verified</div>
            <div className="text-xl font-bold text-emerald-900 mt-1 tabular-nums">{stats.verifiedCitizens}</div>
            <div className="text-[11px] text-[#527061]">Approved (Demo)</div>
          </button>
          <button
            type="button"
            onClick={() => {
              setFilter("Pending Verification");
              setPage(1);
            }}
            className="text-left bg-white rounded-xl border border-amber-200 p-3.5 hover:border-amber-600"
          >
            <div className="text-[11px] font-semibold text-amber-800">Pending Verification</div>
            <div className="text-xl font-bold text-amber-900 mt-1 tabular-nums">{stats.pendingVerification}</div>
            <div className="text-[11px] text-[#527061]">Needs Admin review</div>
          </button>
          <button
            type="button"
            onClick={() => {
              setFilter("Suspended");
              setPage(1);
            }}
            className="text-left bg-white rounded-xl border border-rose-200 p-3.5 hover:border-rose-600"
          >
            <div className="text-[11px] font-semibold text-rose-800">Suspended</div>
            <div className="text-xl font-bold text-rose-900 mt-1 tabular-nums">{stats.suspendedCitizens}</div>
            <div className="text-[11px] text-[#527061]">Blocked from submitting</div>
          </button>
          <div className="bg-white rounded-xl border border-[#cde4d8] p-3.5">
            <div className="text-[11px] font-semibold text-[#527061]">Active Users</div>
            <div className="text-xl font-bold text-[#143d2b] mt-1 tabular-nums">{stats.activeCitizens}</div>
            <div className="text-[11px] text-[#527061]">In good standing</div>
          </div>
          <button
            type="button"
            onClick={() => {
              setFilter("Flagged");
              setPage(1);
            }}
            className="text-left bg-white rounded-xl border border-rose-200 p-3.5 hover:border-rose-600"
          >
            <div className="text-[11px] font-semibold text-rose-800">Flagged Accounts</div>
            <div className="text-xl font-bold text-rose-900 mt-1 tabular-nums">{stats.flaggedAccounts}</div>
            <div className="text-[11px] text-[#527061]">Signals for review</div>
          </button>
        </div>
      )}

      {/* Search & Filter Bar */}
      <div className="bg-white rounded-xl border border-[#cde4d8] p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative flex items-center min-w-[220px] flex-1 max-w-sm">
            <Search className="w-4 h-4 text-[#527061] absolute left-3 pointer-events-none" />
            <input
              type="text"
              aria-label="Search citizens"
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
              }}
              placeholder="Search citizen name, ID, email..."
              className="h-9 w-full pl-9 pr-3 rounded-[10px] border border-[#cde4d8] bg-[#f4f9f6] text-[13px]"
            />
          </div>
          <select
            aria-label="Filter citizen accounts"
            value={filter}
            onChange={(e) => {
              setFilter(e.target.value);
              setPage(1);
            }}
            className="h-9 rounded-[10px] border border-[#cde4d8] bg-[#f4f9f6] px-2.5 text-[13px]"
          >
            <option value="ALL">All Citizens</option>
            <option value="Verified">Verified</option>
            <option value="Pending Verification">Pending Verification</option>
            <option value="Additional Information Required">Info Required</option>
            <option value="Rejected">Verification Rejected</option>
            <option value="Suspended">Suspended / Disabled</option>
            <option value="Flagged">Flagged Accounts</option>
          </select>
        </div>
        <span className="text-xs text-[#527061]">
          {loading ? "Loading..." : `${total} citizen account(s)`}
        </span>
      </div>

      {/* Directory Table + Right-Side Profile Drawer */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        <div className={`${selected ? "xl:col-span-6" : "xl:col-span-12"} bg-white rounded-xl border border-[#cde4d8] overflow-hidden`}>
          <div className="px-4 py-3 bg-[#f4f9f6] border-b border-[#cde4d8] flex items-center justify-between">
            <span className="text-sm font-semibold text-[#102a1e] flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-[#143d2b]" />
              Citizen Directory (Synthetic Demo Accounts)
            </span>
            <span className="text-[11px] text-[#527061]">Separate from Staff</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#f4f9f6]/60 text-[#527061] border-b border-[#cde4d8]">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Citizen</th>
                  <th className="px-4 py-2.5 font-semibold">Verification</th>
                  <th className="px-4 py-2.5 font-semibold">Account</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Cases</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Profile</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e8f5ee]">
                {citizens.map((c) => (
                  <tr
                    key={c.user_id}
                    className={selected?.citizen.user_id === c.user_id ? "bg-[#e8f5ee]/70" : "hover:bg-[#f4f9f6]"}
                  >
                    <td className="px-4 py-3">
                      <div className="font-semibold text-[#102a1e] flex items-center gap-1.5">
                        <span>{c.full_name}</span>
                        {c.is_flagged && (
                          <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 text-[10px] font-semibold">
                            FLAGGED
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-[#527061]">
                        {c.user_id} • {c.mobile_masked}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                          c.verification_status === "Verified"
                            ? "bg-emerald-100 text-emerald-900"
                            : c.verification_status === "Rejected"
                              ? "bg-rose-100 text-rose-900"
                              : "bg-amber-100 text-amber-900"
                        }`}
                      >
                        {c.verification_status}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                          c.account_status === "Active"
                            ? "bg-[#e8f5ee] text-[#143d2b]"
                            : "bg-rose-100 text-rose-900"
                        }`}
                      >
                        {c.account_status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      <strong>{c.total_complaints}</strong>
                      {c.flagged_complaints > 0 && (
                        <span className="text-rose-700 ml-1">({c.flagged_complaints} spam)</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        disabled={loadingDetail}
                        onClick={() => openProfile(c.user_id)}
                        className="h-7 px-2.5 rounded-lg bg-[#e8f5ee] hover:bg-[#cde4d8] text-[#143d2b] border border-[#cde4d8] font-semibold"
                      >
                        Inspect
                      </button>
                    </td>
                  </tr>
                ))}
                {citizens.length === 0 && !loading && (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-[#527061]">
                      No citizen accounts match your filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Right-Side Citizen Profile Drawer */}
        {selected && (
          <div className="xl:col-span-6 bg-white rounded-xl border border-[#cde4d8] p-5 space-y-4 text-xs">
            <div className="flex items-start justify-between gap-2 border-b border-[#e8f5ee] pb-3">
              <div>
                <div className="font-bold text-base text-[#102a1e]">{selected.citizen.full_name}</div>
                <div className="text-[11px] text-[#527061]">
                  {selected.citizen.user_id} • {selected.citizen.email_demo} • Mobile: {selected.citizen.mobile_masked}
                </div>
                <div className="text-[11px] text-[#527061] mt-0.5">{selected.citizen.verification_note}</div>
              </div>
              <button type="button" onClick={() => setSelected(null)} className="text-[#527061] font-semibold">
                Close
              </button>
            </div>

            {msg && (
              <div
                className={`px-3 py-2 rounded-lg border font-semibold ${
                  msg.type === "ok"
                    ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                    : "bg-rose-50 border-rose-200 text-rose-900"
                }`}
              >
                {msg.text}
              </div>
            )}

            {/* Complaint Summary */}
            <div className="grid grid-cols-5 gap-2 text-center">
              <div className="p-2 rounded-lg bg-[#f4f9f6] border border-[#cde4d8]">
                <div className="text-[10px] text-[#527061]">Total</div>
                <div className="font-bold text-sm">{selected.complaintStats.total}</div>
              </div>
              <div className="p-2 rounded-lg bg-[#f4f9f6] border border-[#cde4d8]">
                <div className="text-[10px] text-[#527061]">Resolved</div>
                <div className="font-bold text-sm text-emerald-800">{selected.complaintStats.resolved}</div>
              </div>
              <div className="p-2 rounded-lg bg-[#f4f9f6] border border-[#cde4d8]">
                <div className="text-[10px] text-[#527061]">Pending</div>
                <div className="font-bold text-sm">{selected.complaintStats.pending}</div>
              </div>
              <div className="p-2 rounded-lg bg-[#f4f9f6] border border-[#cde4d8]">
                <div className="text-[10px] text-[#527061]">Disputed</div>
                <div className="font-bold text-sm">{selected.complaintStats.disputed}</div>
              </div>
              <div className="p-2 rounded-lg bg-[#f4f9f6] border border-[#cde4d8]">
                <div className="text-[10px] text-[#527061]">Flagged</div>
                <div className="font-bold text-sm text-rose-800">{selected.complaintStats.flagged}</div>
              </div>
            </div>

            {/* Mandatory Reason Input for Verification / Moderation */}
            <div className="space-y-2 pt-2 border-t border-[#e8f5ee]">
              <label htmlFor="citizen-mod-reason" className="block font-semibold text-[#102a1e]">
                Verification / Moderation Reason (Required for reject, flag, or suspend)
              </label>
              <input
                id="citizen-mod-reason"
                type="text"
                value={reasonInput}
                onChange={(e) => setReasonInput(e.target.value)}
                placeholder="Enter auditable reason..."
                className="h-9 w-full rounded-[10px] border border-[#cde4d8] bg-[#f4f9f6] px-3"
              />

              <div className="flex flex-wrap gap-1.5 pt-1">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => runVerification("Verified")}
                  className="h-8 px-2.5 rounded-lg bg-emerald-700 text-white font-semibold inline-flex items-center gap-1"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Approve Verification
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => runVerification("Additional Information Required")}
                  className="h-8 px-2.5 rounded-lg bg-amber-50 text-amber-900 border border-amber-200 font-semibold"
                >
                  Request Info
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => runVerification("Rejected")}
                  className="h-8 px-2.5 rounded-lg bg-rose-50 text-rose-900 border border-rose-200 font-semibold inline-flex items-center gap-1"
                >
                  <XCircle className="w-3.5 h-3.5" />
                  Reject Verification
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5 pt-2 border-t border-[#e8f5ee]">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => runModeration(selected.citizen.is_flagged ? "CLEAR_FLAG" : "FLAG")}
                  className="h-8 px-2.5 rounded-lg bg-amber-50 text-amber-900 border border-amber-200 font-semibold inline-flex items-center gap-1"
                >
                  <AlertTriangle className="w-3.5 h-3.5" />
                  {selected.citizen.is_flagged ? "Clear Flag" : "Flag Account"}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => runModeration("WARN")}
                  className="h-8 px-2.5 rounded-lg bg-[#f4f9f6] text-[#143d2b] border border-[#cde4d8] font-semibold"
                >
                  Issue Warning
                </button>
                {selected.citizen.account_status === "Active" ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setSuspModal("SUSPEND")}
                    className="h-8 px-2.5 rounded-lg bg-rose-700 text-white font-semibold inline-flex items-center gap-1"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    Suspend User
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => runModeration("REINSTATE")}
                    className="h-8 px-2.5 rounded-lg bg-[#143d2b] text-white font-semibold inline-flex items-center gap-1"
                  >
                    <ShieldAlert className="w-3.5 h-3.5" />
                    Reinstate Account
                  </button>
                )}
              </div>
            </div>

            {/* Suspension Confirmation Box */}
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
                    <option value="Temporary">Temporary</option>
                    <option value="Indefinite">Indefinite</option>
                    <option value="Permanent">Permanent Deactivation</option>
                  </select>
                  {suspType === "Temporary" && (
                    <input
                      type="number"
                      min={1}
                      max={365}
                      value={suspDays}
                      onChange={(e) => setSuspDays(e.target.value)}
                      placeholder="Days"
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
                  Suspended citizens cannot submit new complaints, while all existing complaints and history remain preserved.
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
                    onClick={() => setSuspModal(null)}
                    className="h-8 px-3 rounded-lg bg-white border border-rose-200 font-semibold"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {/* Recent Citizen Complaints */}
            {selected.complaints.length > 0 && (
              <div className="pt-2 border-t border-[#e8f5ee] space-y-1.5">
                <div className="font-semibold text-[#102a1e]">Submitted Complaints ({selected.complaints.length})</div>
                <div className="divide-y divide-[#e8f5ee] border border-[#cde4d8] rounded-lg">
                  {selected.complaints.slice(0, 5).map((g) => (
                    <div key={String(g.grievance_id)} className="px-3 py-2 flex items-center justify-between gap-2">
                      <span className="truncate">
                        <strong className="text-[#143d2b]">{String(g.grievance_id)}</strong> • {String(g.subcategory)}
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        <StatusBadge status={String(g.status)} />
                        <button
                          type="button"
                          onClick={() => onOpenCase(String(g.grievance_id))}
                          className="text-[#143d2b] font-semibold hover:underline"
                        >
                          Open
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
