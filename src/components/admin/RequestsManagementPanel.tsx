"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ExternalLink,
  HelpCircle,
  Inbox,
  RefreshCw,
  Search,
} from "lucide-react";
import { PriorityBadge, StatusBadge } from "@/components/Badges";
import { CommsPortalPanel } from "@/components/CommsPortalPanel";
import { LeaveReassignmentPanel } from "@/components/admin/LeaveReassignmentPanel";
import { useAdminContext } from "@/components/admin/AdminContext";
import { EmptyStateCard } from "@/components/ui/DesignSystem";

interface CitizenInfoRequestRow {
  request_id: string;
  grievance_id: string;
  requested_by_role: string;
  requested_by_name: string;
  question: string;
  citizen_response: string | null;
  status: string;
  created_at: string;
  responded_at: string | null;
  department_id: string;
  subcategory: string;
  grievance_status: string;
  identity_hiding: number | boolean;
}

interface CitizenEscalationRow {
  grievance_id: string;
  department_id: string;
  category_id: string;
  subcategory: string;
  status: string;
  priority: string;
  dispute_reason: string | null;
  reopen_count: number;
  submission_date: string;
  updated_at: string;
  identity_hiding: number | boolean;
}

export function RequestsManagementPanel() {
  const { session, accounts, showToast } = useAdminContext();
  const isAdmin = session?.role === "ADMIN";

  const [section, setSection] = useState<
    "officer_requests" | "official_comms" | "citizen_requests"
  >("officer_requests");
  const [officerSubTab, setOfficerSubTab] = useState<"general" | "leave_reassignment">("general");

  useEffect(() => {
    if (typeof window !== "undefined") {
      const tab = new URLSearchParams(window.location.search).get("tab");
      if (tab === "leave" || tab === "reassignment") {
        setSection("officer_requests");
        setOfficerSubTab("leave_reassignment");
      } else if (tab === "comms") {
        setSection("official_comms");
      } else if (tab === "citizen") {
        setSection("citizen_requests");
      }
    }
  }, []);
  const [loadingCitizen, setLoadingCitizen] = useState(false);
  const [citizenError, setCitizenError] = useState<string | null>(null);
  const [infoRequests, setInfoRequests] = useState<CitizenInfoRequestRow[]>([]);
  const [escalations, setEscalations] = useState<CitizenEscalationRow[]>([]);
  const [citizenSearch, setCitizenSearch] = useState("");
  const [citizenStatusFilter, setCitizenStatusFilter] = useState("ALL");
  const [remarkByGid, setRemarkByGid] = useState<Record<string, string>>({});
  const [busyGid, setBusyGid] = useState<string | null>(null);

  const loadCitizenRequests = useCallback(async () => {
    if (!isAdmin) return;
    setLoadingCitizen(true);
    setCitizenError(null);
    try {
      const res = await fetch("/api/admin/citizen-requests");
      const json = await res.json();
      if (!res.ok) {
        setCitizenError(json.error || "Failed to load citizen requests.");
      } else {
        setInfoRequests(json.infoRequests ?? []);
        setEscalations(json.citizenEscalations ?? []);
      }
    } catch {
      setCitizenError("Network error while loading citizen requests.");
    } finally {
      setLoadingCitizen(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    if (isAdmin && section === "citizen_requests") {
      void loadCitizenRequests();
    }
  }, [isAdmin, section, loadCitizenRequests]);

  const filteredInfoRequests = useMemo(() => {
    const q = citizenSearch.trim().toLowerCase();
    return infoRequests.filter((r) => {
      if (citizenStatusFilter !== "ALL" && r.status !== citizenStatusFilter) return false;
      if (
        q &&
        !`${r.request_id} ${r.grievance_id} ${r.question} ${r.citizen_response ?? ""} ${r.subcategory}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [infoRequests, citizenSearch, citizenStatusFilter]);

  const filteredEscalations = useMemo(() => {
    const q = citizenSearch.trim().toLowerCase();
    return escalations.filter((e) => {
      if (
        q &&
        !`${e.grievance_id} ${e.subcategory} ${e.dispute_reason ?? ""} ${e.status}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [escalations, citizenSearch]);

  async function handleEscalationDecision(
    grievanceId: string,
    action: "ACCEPT_CASE" | "DIRECT_DEPT_OFFICER"
  ) {
    setBusyGid(grievanceId);
    try {
      const note =
        remarkByGid[grievanceId]?.trim() ||
        (action === "ACCEPT_CASE"
          ? "Reopened/disputed request accepted for active resolution by Super Admin."
          : "Directed to Department Officer for immediate verification.");
      const res = await fetch(`/api/grievances/${encodeURIComponent(grievanceId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, note }),
      });
      const json = await res.json();
      if (!res.ok) {
        showToast("err", json.error || "Unable to update escalation request.");
      } else {
        showToast("ok", `Updated ${grievanceId} successfully.`);
        await loadCitizenRequests();
      }
    } catch {
      showToast("err", "Network error updating escalation.");
    } finally {
      setBusyGid(null);
    }
  }

  if (!session) return null;

  return (
    <div className="space-y-5">
      <div className="bg-white rounded-lg border border-[#E2E8F0] p-5 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#142B4A] flex items-center gap-2">
            <Inbox className="w-5 h-5 text-[#2563EB]" />
            Requests Management
          </h1>
          <p className="text-xs text-[#64748B] mt-1">
            Review internal officer requests (approve, reject, remark, track history) and citizen clarification/reopen escalations.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSection("officer_requests")}
            className={`h-9 px-3.5 rounded-lg text-xs font-semibold cursor-pointer ${
              section === "officer_requests"
                ? "bg-[#142B4A] text-white"
                : "bg-white border border-[#E2E8F0] text-[#142B4A] hover:bg-[#F8FAFC]"
            }`}
          >
            A. Officer &amp; Internal Requests
          </button>
          <button
            type="button"
            onClick={() => setSection("official_comms")}
            className={`h-9 px-3.5 rounded-lg text-xs font-semibold cursor-pointer ${
              section === "official_comms"
                ? "bg-[#142B4A] text-white"
                : "bg-white border border-[#E2E8F0] text-[#142B4A] hover:bg-[#F8FAFC]"
            }`}
          >
            B. Official Communications
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={() => setSection("citizen_requests")}
              className={`h-9 px-3.5 rounded-lg text-xs font-semibold cursor-pointer ${
                section === "citizen_requests"
                  ? "bg-[#142B4A] text-white"
                  : "bg-white border border-[#E2E8F0] text-[#142B4A] hover:bg-[#F8FAFC]"
              }`}
            >
              C. Citizen Clarifications &amp; Reopen Requests
            </button>
          )}
        </div>
      </div>

      {section === "officer_requests" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2 bg-white rounded-lg border border-[#E2E8F0] p-2.5">
            <button
              type="button"
              onClick={() => setOfficerSubTab("general")}
              className={`h-8 px-3 rounded-lg text-xs font-semibold cursor-pointer ${
                officerSubTab === "general"
                  ? "bg-[#2563EB] text-white"
                  : "bg-slate-50 text-[#142B4A] hover:bg-slate-100"
              }`}
            >
              General &amp; Administrative Requests
            </button>
            <button
              type="button"
              onClick={() => setOfficerSubTab("leave_reassignment")}
              className={`h-8 px-3 rounded-lg text-xs font-semibold cursor-pointer ${
                officerSubTab === "leave_reassignment"
                  ? "bg-[#2563EB] text-white"
                  : "bg-slate-50 text-[#142B4A] hover:bg-slate-100"
              }`}
            >
              Leave Applications &amp; Reassignments
            </button>
          </div>

          {officerSubTab === "general" ? (
            <CommsPortalPanel session={session} accounts={accounts} initialTab="requests" />
          ) : (
            <LeaveReassignmentPanel />
          )}
        </div>
      )}

      {section === "official_comms" && (
        <CommsPortalPanel session={session} accounts={accounts} initialTab="communications" />
      )}

      {section === "citizen_requests" && isAdmin && (
        <div className="space-y-5">
          <div className="bg-white rounded-lg border border-[#E2E8F0] p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
            <div className="relative w-full sm:w-auto sm:flex-1 sm:min-w-[220px]">
              <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-2.5" />
              <input
                type="search"
                value={citizenSearch}
                onChange={(e) => setCitizenSearch(e.target.value)}
                placeholder="Search grievance ID, question, dispute reason..."
                className="w-full h-9 pl-9 pr-3 rounded-lg border border-[#CBD5E1] text-xs"
              />
            </div>
            <div className="flex items-center gap-2">
              <select
                value={citizenStatusFilter}
                onChange={(e) => setCitizenStatusFilter(e.target.value)}
                className="h-9 px-3 rounded-lg border border-[#CBD5E1] bg-white text-xs"
              >
                <option value="ALL">All Info Request Statuses</option>
                <option value="OPEN">OPEN (Awaiting Citizen)</option>
                <option value="ANSWERED">ANSWERED</option>
              </select>
              <button
                type="button"
                onClick={() => void loadCitizenRequests()}
                className="h-9 inline-flex items-center gap-1.5 px-3 rounded-lg border border-[#CBD5E1] bg-white text-xs font-semibold text-[#142B4A] cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingCitizen ? "animate-spin" : ""}`} />
                Refresh
              </button>
            </div>
          </div>

          {citizenError && (
            <div className="p-4 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-900">
              {citizenError}
            </div>
          )}

          {/* Citizen Disputes & Reopen Requests */}
          <div className="bg-white rounded-lg border border-[#E2E8F0] p-5 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-[#142B4A] flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600" />
                Citizen Dispute &amp; Reopen Escalations ({filteredEscalations.length})
              </h2>
            </div>
            {filteredEscalations.length === 0 ? (
              <EmptyStateCard
                icon={AlertTriangle}
                title="No disputed or reopened requests"
                description="Citizen-initiated disputes and reopen escalations appear here."
              />
            ) : (
              <div className="space-y-3">
                {filteredEscalations.map((e) => (
                  <div
                    key={e.grievance_id}
                    className="p-4 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] space-y-2.5 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-bold text-[#142B4A]">{e.grievance_id}</span>
                        <StatusBadge status={e.status} />
                        <PriorityBadge priority={e.priority as "LOW" | "MEDIUM" | "HIGH" | "CRITICAL"} />
                        <span className="text-[#64748B]">
                          Dept: <strong>{e.department_id}</strong> • Reopened:{" "}
                          <strong>{e.reopen_count}</strong>x
                        </span>
                      </div>
                      <Link
                        href={`/admin/complaints?grievanceId=${encodeURIComponent(e.grievance_id)}`}
                        className="inline-flex items-center gap-1 text-[#2563EB] font-semibold hover:underline"
                      >
                        Inspect Complaint <ExternalLink className="w-3 h-3" />
                      </Link>
                    </div>
                    <div className="text-[#334155]">
                      <strong>Category:</strong> {e.subcategory}
                    </div>
                    {e.dispute_reason && (
                      <div className="p-2.5 rounded-lg bg-white border border-amber-200 text-[#172033]">
                        <span className="font-semibold text-amber-800">Citizen Dispute Reason: </span>
                        {e.dispute_reason}
                      </div>
                    )}
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <input
                        type="text"
                        value={remarkByGid[e.grievance_id] ?? ""}
                        onChange={(ev) =>
                          setRemarkByGid((prev) => ({ ...prev, [e.grievance_id]: ev.target.value }))
                        }
                        placeholder="Add administrative remark before action..."
                        className="h-8 px-2.5 rounded-lg border border-[#CBD5E1] bg-white w-full sm:w-auto sm:flex-1 sm:min-w-[200px]"
                      />
                      <button
                        type="button"
                        disabled={busyGid === e.grievance_id}
                        onClick={() => void handleEscalationDecision(e.grievance_id, "DIRECT_DEPT_OFFICER")}
                        className="h-8 px-3 rounded-lg bg-[#142B4A] hover:bg-[#1D3B63] text-white font-semibold cursor-pointer disabled:opacity-60"
                      >
                        Escalate to Dept Officer
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Info Clarification Requests */}
          <div className="bg-white rounded-lg border border-[#E2E8F0] p-5 shadow-sm space-y-3">
            <h2 className="text-sm font-bold text-[#142B4A] flex items-center gap-2">
              <HelpCircle className="w-4 h-4 text-[#2563EB]" />
              Citizen Clarification Info Requests ({filteredInfoRequests.length})
            </h2>
            {filteredInfoRequests.length === 0 ? (
              <EmptyStateCard
                icon={HelpCircle}
                title="No clarification info requests"
                description="Officer requests for additional citizen details appear here."
              />
            ) : (
              <div className="overflow-x-auto border border-[#E2E8F0] rounded-md">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F8FAFC] text-[#64748B] border-b border-[#E2E8F0]">
                    <tr>
                      <th className="p-3">Request / Case</th>
                      <th className="p-3">Requested By</th>
                      <th className="p-3">Question &amp; Citizen Response</th>
                      <th className="p-3">Status</th>
                      <th className="p-3">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9]">
                    {filteredInfoRequests.map((r) => (
                      <tr key={r.request_id} className="hover:bg-[#F8FAFC]">
                        <td className="p-3">
                          <div className="font-mono font-bold text-[#142B4A]">{r.grievance_id}</div>
                          <div className="text-[11px] text-[#64748B]">{r.subcategory}</div>
                        </td>
                        <td className="p-3">
                          <div className="font-semibold text-[#142B4A]">{r.requested_by_name}</div>
                          <div className="text-[11px] text-[#64748B]">{r.requested_by_role}</div>
                        </td>
                        <td className="p-3 max-w-md space-y-1">
                          <div className="text-[#172033]">{r.question}</div>
                          {r.citizen_response && (
                            <div className="p-2 rounded bg-emerald-50 border border-emerald-200 text-emerald-950">
                              <strong>Citizen Reply:</strong> {r.citizen_response}
                            </div>
                          )}
                        </td>
                        <td className="p-3">
                          <span
                            className={`px-2 py-0.5 rounded-[4px] text-[10px] font-bold border ${
                              r.status === "OPEN"
                                ? "bg-amber-50 text-amber-800 border-amber-200"
                                : "bg-emerald-50 text-emerald-800 border-emerald-200"
                            }`}
                          >
                            {r.status}
                          </span>
                        </td>
                        <td className="p-3">
                          <Link
                            href={`/admin/complaints?grievanceId=${encodeURIComponent(r.grievance_id)}`}
                            className="inline-flex items-center gap-1 text-[#2563EB] font-semibold hover:underline"
                          >
                            Open Case <ExternalLink className="w-3 h-3" />
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
