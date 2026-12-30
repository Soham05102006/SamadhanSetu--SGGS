"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Layers,
  LayoutGrid,
  List,
  Lock,
  MapPin,
  Search,
  ShieldAlert,
  Split,
  User,
  X,
} from "lucide-react";
import { PriorityBadge, StatusBadge } from "@/components/Badges";
import { IncidentIntelligenceModal } from "@/components/shared/IncidentIntelligenceModal";
import type { IncidentClusterSummary } from "@/lib/grievance-service";
import type { GrievanceRecord, PriorityLevel } from "@/lib/types";

interface IncidentClusterPanelProps {
  cluster: IncidentClusterSummary;
  busy?: boolean;
  onOpenMember: (grievanceId: string) => void;
  onInspectMember?: (grievanceId: string) => void;
  onReviewPossibleMatch?: (candidateId: string, decision: "CONFIRM" | "SEPARATE") => Promise<void>;
  onClose?: () => void;
}

const PRIORITY_RANK: Record<PriorityLevel, number> = {
  CRITICAL: 4,
  HIGH: 3,
  MEDIUM: 2,
  LOW: 1,
};

function getHighestSeverity(members: GrievanceRecord[]): PriorityLevel {
  if (members.length === 0) return "MEDIUM";
  let best: PriorityLevel = "LOW";
  for (const m of members) {
    if (PRIORITY_RANK[m.priority] > PRIORITY_RANK[best]) {
      best = m.priority;
    }
  }
  return best;
}

function extractGrievanceId(text: string): string | null {
  const match = text.match(/GRV-\d+/i);
  return match ? match[0].toUpperCase() : null;
}

export function IncidentClusterPanel({
  cluster,
  busy = false,
  onOpenMember,
  onInspectMember,
  onReviewPossibleMatch,
  onClose,
}: IncidentClusterPanelProps) {
  const isPossible = cluster.groupingState === "POSSIBLE_MATCH";
  const [memberPage, setMemberPage] = useState(1);
  const [memberView, setMemberView] = useState<"card" | "table">("card");
  const [memberSearch, setMemberSearch] = useState("");
  const [memberPriorityFilter, setMemberPriorityFilter] = useState<string>("ALL");
  const [showAllMatchesModal, setShowAllMatchesModal] = useState(false);
  const [matchSearch, setMatchSearch] = useState("");
  const [matchModalPage, setMatchModalPage] = useState(1);
  const [showIntelligenceModal, setShowIntelligenceModal] = useState(false);

  useEffect(() => {
    setMemberPage(1);
    setMemberSearch("");
    setMemberPriorityFilter("ALL");
    setMatchModalPage(1);
    setMatchSearch("");
    setShowAllMatchesModal(false);
  }, [cluster.clusterKey]);

  const inspectHandler = onInspectMember ?? onOpenMember;

  const memberById = useMemo(() => {
    const map = new Map<string, GrievanceRecord>();
    for (const m of cluster.members) {
      map.set(m.grievance_id.toUpperCase(), m);
    }
    return map;
  }, [cluster.members]);

  const primaryMember = cluster.members[0] ?? null;
  const incidentCategory = primaryMember
    ? `${primaryMember.category} — ${primaryMember.subcategory}`
    : "Uncategorized";
  const highestSeverity = useMemo(() => getHighestSeverity(cluster.members), [cluster.members]);
  const hasSensitive = cluster.members.some((m) => m.sensitive || m.identity_hiding);
  const confirmedCount = useMemo(() => {
    if (!cluster.incidentId) return 0;
    return cluster.members.filter(
      (m) => !(isPossible && m.grievance_id === cluster.possibleCandidateId)
    ).length;
  }, [cluster.incidentId, cluster.members, cluster.possibleCandidateId, isPossible]);

  // Matched reports rows derived from matchEvidence (plus fallback if empty)
  const matchedRows = useMemo(() => {
    return cluster.matchEvidence.map((ev, idx) => {
      const gid = extractGrievanceId(ev);
      const linked = gid ? memberById.get(gid) ?? null : null;
      return {
        key: `${idx}-${gid ?? "ev"}`,
        reportId: gid,
        evidence: ev,
        linked,
      };
    });
  }, [cluster.matchEvidence, memberById]);

  const previewMatches = matchedRows.slice(0, 5);

  const filteredModalMatches = useMemo(() => {
    const q = matchSearch.trim().toLowerCase();
    if (!q) return matchedRows;
    return matchedRows.filter(
      (row) =>
        row.evidence.toLowerCase().includes(q) ||
        (row.reportId && row.reportId.toLowerCase().includes(q)) ||
        (row.linked &&
          (row.linked.category.toLowerCase().includes(q) ||
            row.linked.subcategory.toLowerCase().includes(q) ||
            row.linked.status.toLowerCase().includes(q)))
    );
  }, [matchedRows, matchSearch]);

  const modalPageSize = 10;
  const totalModalPages = Math.max(1, Math.ceil(filteredModalMatches.length / modalPageSize));
  const safeModalPage = Math.min(matchModalPage, totalModalPages);
  const visibleModalMatches = filteredModalMatches.slice(
    (safeModalPage - 1) * modalPageSize,
    safeModalPage * modalPageSize
  );

  // Member complaints filtering & pagination
  const filteredMembers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    return cluster.members.filter((m) => {
      if (memberPriorityFilter !== "ALL" && m.priority !== memberPriorityFilter) return false;
      if (!q) return true;
      return (
        m.grievance_id.toLowerCase().includes(q) ||
        m.complaint_text.toLowerCase().includes(q) ||
        m.subcategory.toLowerCase().includes(q) ||
        m.broad_location_locality.toLowerCase().includes(q) ||
        (m.citizen_name || "").toLowerCase().includes(q)
      );
    });
  }, [cluster.members, memberSearch, memberPriorityFilter]);

  const memberPageSize = memberView === "table" ? 10 : 6;
  const totalMembers = cluster.members.length;
  const filteredMemberCount = filteredMembers.length;
  const totalMemberPages = Math.max(1, Math.ceil(filteredMemberCount / memberPageSize));
  const safeMemberPage = Math.min(memberPage, totalMemberPages);
  const startIdx = (safeMemberPage - 1) * memberPageSize;
  const visibleMembers = filteredMembers.slice(startIdx, startIdx + memberPageSize);

  return (
    <div className="space-y-4">
      {/* 1. Incident Group Summary */}
      <section className="bg-white rounded-lg border border-[#E2E8F0] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1.5 min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#142B4A]">
                <Layers className="w-4 h-4 shrink-0" />
                {cluster.incidentId ?? "Unconfirmed Possible Match"}
              </span>
              <span
                className={`px-2.5 py-0.5 rounded-[4px] text-[11px] font-semibold border ${
                  isPossible
                    ? "bg-amber-100 text-amber-900 border-amber-300"
                    : "bg-emerald-100 text-emerald-900 border-emerald-300"
                }`}
              >
                {isPossible ? "Possible match — review needed" : "Confirmed group"}
              </span>
              <PriorityBadge priority={highestSeverity} />
              {hasSensitive && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[4px] bg-rose-50 text-rose-800 border border-rose-200 text-[11px] font-semibold">
                  <ShieldAlert className="w-3 h-3" />
                  Contains Sensitive Case
                </span>
              )}
              {cluster.incidentId && (
                <button
                  type="button"
                  onClick={() => setShowIntelligenceModal(true)}
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-[4px] bg-[#C65325] text-white text-[11px] font-semibold hover:bg-[#AE451C] transition cursor-pointer"
                >
                  <MapPin className="w-3 h-3" />
                  Incident Intelligence &amp; Map
                </button>
              )}
            </div>

            <h2 className="text-base sm:text-lg font-bold text-[#172033] break-words">
              {cluster.title}
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-4 gap-y-1.5 pt-1 text-xs text-[#64748B]">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="font-semibold text-[#142B4A] shrink-0">Category:</span>
                <span className="truncate">{incidentCategory}</span>
              </div>
              <div className="flex items-center gap-1.5 min-w-0">
                <MapPin className="w-3.5 h-3.5 text-[#2563EB] shrink-0" />
                <span className="truncate">
                  {cluster.locality}, {cluster.taluka}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-[#2563EB] shrink-0" />
                <span className="truncate">
                  Created: <strong className="text-[#172033]">{cluster.minDate}</strong>
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-[#2563EB] shrink-0" />
                <span className="truncate">
                  Updated: <strong className="text-[#172033]">{cluster.maxDate}</strong>
                </span>
              </div>
            </div>
          </div>

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close cluster details"
              className="p-1.5 rounded-lg border border-[#E2E8F0] text-[#64748B] hover:bg-[#F8FAFC] shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* 2. Important Incident Statistics */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-[#F1F5F9]">
          <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">
              Total Matched Reports
            </div>
            <div className="mt-0.5 text-xl font-bold text-[#172033] tabular-nums">
              {cluster.reportCount}
            </div>
            <div className="text-[11px] text-[#64748B]">
              Languages: {cluster.languages.map((l) => l.toUpperCase()).join(", ") || "EN"}
            </div>
          </div>

          <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-emerald-800">
              Confirmed Reports
            </div>
            <div className="mt-0.5 text-xl font-bold text-emerald-950 tabular-nums">
              {confirmedCount}
            </div>
            <div className="text-[11px] text-[#64748B]">
              {cluster.incidentId ? "Linked to incident ID" : "Pending confirmation"}
            </div>
          </div>

          <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-[#142B4A]">
              Individual Complaints
            </div>
            <div className="mt-0.5 text-xl font-bold text-[#172033] tabular-nums">
              {totalMembers}
            </div>
            <div className="text-[11px] text-[#64748B]">Separate grievance records</div>
          </div>

          <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-amber-800">
              Incident Severity
            </div>
            <div className="mt-1 flex items-center gap-2">
              <PriorityBadge priority={highestSeverity} />
            </div>
            <div className="mt-0.5 text-[11px] text-[#64748B]">
              Highest member priority
            </div>
          </div>
        </div>

        {/* Human Review Action Bar for Possible Matches */}
        {isPossible && cluster.possibleCandidateId && onReviewPossibleMatch && (
          <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-300 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-amber-950 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <div>
                <strong>Human Review Needed:</strong> Confirm whether{" "}
                <span className="font-semibold">{cluster.possibleCandidateId}</span> belongs to the same
                incident as {cluster.possibleTargetId ?? "the candidate report"}, or keep them separate.
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => onReviewPossibleMatch(cluster.possibleCandidateId!, "CONFIRM")}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#142B4A] text-white text-xs font-semibold hover:bg-[#1D3B63] disabled:opacity-50"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Confirm Match
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => onReviewPossibleMatch(cluster.possibleCandidateId!, "SEPARATE")}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-amber-300 text-amber-950 text-xs font-semibold hover:bg-amber-100 disabled:opacity-50"
              >
                <Split className="w-3.5 h-3.5" />
                Keep Separate
              </button>
            </div>
          </div>
        )}
      </section>

      {/* 3. Matched Reports Preview (max 5 rows + View All modal) */}
      <section className="bg-white rounded-lg border border-[#E2E8F0] p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-bold text-[#172033]">Matched Reports</h3>
            <span className="px-2 py-0.5 rounded-[4px] bg-[#F1F5F9] text-[#142B4A] border border-[#E2E8F0] text-xs font-semibold tabular-nums">
              {matchedRows.length}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[11px] text-[#64748B] hidden sm:inline">
              Links related reports without merging citizen records
            </span>
            {matchedRows.length > 5 && (
              <button
                type="button"
                onClick={() => {
                  setMatchModalPage(1);
                  setShowAllMatchesModal(true);
                }}
                className="px-3 py-1.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-xs font-semibold text-[#142B4A] hover:bg-[#F1F5F9] transition"
              >
                View All ({matchedRows.length})
              </button>
            )}
          </div>
        </div>

        {matchedRows.length === 0 ? (
          <div className="rounded-lg border border-dashed border-[#E2E8F0] bg-[#F8FAFC] px-4 py-6 text-center text-xs text-[#64748B]">
            No matched report evidence entries recorded for this cluster yet.
          </div>
        ) : (
          <div className="divide-y divide-[#F1F5F9] rounded-lg border border-[#E2E8F0] overflow-hidden">
            {previewMatches.map((row) => (
              <div
                key={row.key}
                className="px-3.5 py-2.5 bg-white hover:bg-[#F8FAFC] flex flex-wrap items-center justify-between gap-2 text-xs transition"
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    {row.reportId && row.linked ? (
                      <button
                        type="button"
                        onClick={() => inspectHandler(row.linked!.grievance_id)}
                        className="font-bold text-[#142B4A] hover:underline tabular-nums"
                      >
                        {row.reportId}
                      </button>
                    ) : row.reportId ? (
                      <span className="font-bold text-[#142B4A] tabular-nums">{row.reportId}</span>
                    ) : null}
                    {row.linked && (
                      <>
                        <StatusBadge status={row.linked.status} />
                        <span className="text-[11px] text-[#64748B]">
                          {row.linked.submission_date} • {row.linked.subcategory}
                        </span>
                      </>
                    )}
                  </div>
                  <p className="text-[11px] text-[#64748B] line-clamp-1">{row.evidence}</p>
                </div>
                {row.reportId && row.linked && (
                  <button
                    type="button"
                    onClick={() => inspectHandler(row.linked!.grievance_id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-[11px] font-semibold text-[#142B4A] hover:bg-[#F1F5F9] shrink-0"
                  >
                    Inspect
                    <ExternalLink className="w-3 h-3" />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        {matchedRows.length > 5 && (
          <div className="text-[11px] text-[#64748B] flex items-center justify-between">
            <span>Showing 5 of {matchedRows.length} matched report entries</span>
            <button
              type="button"
              onClick={() => setShowAllMatchesModal(true)}
              className="font-semibold text-[#142B4A] hover:underline"
            >
              Show all {matchedRows.length} matched reports →
            </button>
          </div>
        )}
      </section>

      {/* 4. Individual Member Complaints */}
      <section className="bg-white rounded-lg border border-[#E2E8F0] p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-bold text-[#172033]">Linked Citizen Reports</h3>
            <span className="px-2 py-0.5 rounded-[4px] bg-[#F1F5F9] text-[#142B4A] border border-[#E2E8F0] text-xs font-semibold tabular-nums">
              {filteredMemberCount}
              {filteredMemberCount !== totalMembers ? ` / ${totalMembers}` : ""}
            </span>
            {filteredMemberCount > 0 && (
              <span className="text-xs text-[#64748B] hidden sm:inline">
                (Showing {startIdx + 1}–{Math.min(startIdx + memberPageSize, filteredMemberCount)})
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                aria-label="Search linked reports"
                value={memberSearch}
                onChange={(e) => {
                  setMemberSearch(e.target.value);
                  setMemberPage(1);
                }}
                placeholder="Search ID, text, citizen..."
                className="h-8 pl-8 pr-2.5 w-44 sm:w-52 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-xs text-[#172033]"
              />
            </div>
            <select
              aria-label="Filter linked reports by priority"
              value={memberPriorityFilter}
              onChange={(e) => {
                setMemberPriorityFilter(e.target.value);
                setMemberPage(1);
              }}
              className="h-8 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2 text-xs text-[#172033]"
            >
              <option value="ALL">All Priorities</option>
              <option value="CRITICAL">CRITICAL</option>
              <option value="HIGH">HIGH</option>
              <option value="MEDIUM">MEDIUM</option>
              <option value="LOW">LOW</option>
            </select>
            <div
              className="inline-flex rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-0.5"
              role="group"
              aria-label="Member complaints view mode"
            >
            <button
              type="button"
              onClick={() => {
                setMemberView("card");
                setMemberPage(1);
              }}
              className={`h-7 px-2.5 rounded-md inline-flex items-center gap-1 text-xs font-semibold transition ${
                memberView === "card" ? "bg-[#142B4A] text-white" : "text-[#64748B] hover:text-[#172033]"
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              Cards
            </button>
            <button
              type="button"
              onClick={() => {
                setMemberView("table");
                setMemberPage(1);
              }}
              className={`h-7 px-2.5 rounded-md inline-flex items-center gap-1 text-xs font-semibold transition ${
                memberView === "table" ? "bg-[#142B4A] text-white" : "text-[#64748B] hover:text-[#172033]"
              }`}
            >
              <List className="w-3.5 h-3.5" />
              Table
            </button>
          </div>
          </div>
        </div>

        {filteredMemberCount === 0 ? (
          <div className="rounded-lg border border-dashed border-[#E2E8F0] bg-[#F8FAFC] px-4 py-8 text-center text-xs text-[#64748B]">
            No individual member complaints are attached to this incident group.
          </div>
        ) : memberView === "table" ? (
          <div className="overflow-x-auto rounded-md border border-[#E2E8F0]">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-[#F8FAFC] text-[#142B4A] border-b border-[#E2E8F0]">
                <tr>
                  <th className="py-2.5 px-3 font-semibold">Complaint ID</th>
                  <th className="py-2.5 px-3 font-semibold">Title &amp; Category</th>
                  <th className="py-2.5 px-3 font-semibold">Citizen</th>
                  <th className="py-2.5 px-3 font-semibold">Location &amp; Dept</th>
                  <th className="py-2.5 px-3 font-semibold">Date</th>
                  <th className="py-2.5 px-3 font-semibold">Priority</th>
                  <th className="py-2.5 px-3 font-semibold">Status</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {visibleMembers.map((m) => {
                  const isCandidate = isPossible && m.grievance_id === cluster.possibleCandidateId;
                  return (
                    <tr key={m.grievance_id} className="hover:bg-[#F8FAFC] transition">
                      <td className="py-2.5 px-3 font-bold text-[#142B4A] whitespace-nowrap">
                        <div>{m.grievance_id}</div>
                        <span
                          className={`inline-block mt-0.5 px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                            isCandidate
                              ? "bg-amber-50 text-amber-900 border-amber-200"
                              : "bg-emerald-50 text-emerald-900 border-emerald-200"
                          }`}
                        >
                          {isCandidate ? "Possible match" : cluster.incidentId ? "Confirmed" : "Reference"}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 max-w-[240px]">
                        <div className="font-semibold text-[#172033] truncate">{m.subcategory}</div>
                        <div className="text-[11px] text-[#64748B] truncate">{m.category}</div>
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap text-[#64748B]">
                        {m.identity_hiding ? (
                          <span className="inline-flex items-center gap-1 text-rose-800 font-medium">
                            <Lock className="w-3 h-3" />
                            Protected
                          </span>
                        ) : (
                          m.citizen_name || "Citizen"
                        )}
                      </td>
                      <td className="py-2.5 px-3 max-w-[200px]">
                        <div className="text-[#172033] truncate">
                          {m.broad_location_locality}, {m.broad_location_taluka}
                        </div>
                        <div className="text-[11px] text-[#64748B] truncate">
                          {m.department_name || m.department_id}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap text-[#64748B] tabular-nums">
                        {m.submission_date}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <PriorityBadge priority={m.priority} />
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <StatusBadge status={m.status} />
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => inspectHandler(m.grievance_id)}
                          className="px-2.5 py-1 rounded-lg bg-[#142B4A] text-white text-[11px] font-semibold hover:bg-[#1D3B63]"
                        >
                          Inspect
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {visibleMembers.map((m) => {
              const isCandidate = isPossible && m.grievance_id === cluster.possibleCandidateId;
              return (
                <article
                  key={m.grievance_id}
                  className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC]/40 hover:bg-white p-4 flex flex-col justify-between gap-3 hover:border-[#2563EB]/50 transition"
                >
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-bold text-[#142B4A] tabular-nums">
                          {m.grievance_id}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-white border border-[#E2E8F0] text-[10px] font-semibold uppercase text-[#142B4A]">
                          {m.language}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-semibold border ${
                            isCandidate
                              ? "bg-amber-50 text-amber-900 border-amber-200"
                              : "bg-emerald-50 text-emerald-900 border-emerald-200"
                          }`}
                        >
                          {isCandidate
                            ? "Possible match"
                            : cluster.incidentId
                              ? "Confirmed member"
                              : "Reference report"}
                        </span>
                        {m.identity_hiding && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-50 text-rose-900 border border-rose-200 text-[10px] font-semibold">
                            <Lock className="w-3 h-3" />
                            Identity Protected
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <PriorityBadge priority={m.priority} />
                        <StatusBadge status={m.status} />
                      </div>
                    </div>

                    <div>
                      <div className="text-xs font-bold text-[#172033] line-clamp-1">
                        {m.subcategory}
                      </div>
                      <div className="text-[11px] text-[#64748B]">{m.category}</div>
                    </div>

                    <p className="text-xs text-[#334155] leading-relaxed line-clamp-2">
                      {m.complaint_text}
                    </p>
                  </div>

                  <div className="pt-2.5 border-t border-[#F1F5F9] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#64748B]">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 min-w-0">
                      <span className="inline-flex items-center gap-1 truncate">
                        <User className="w-3 h-3 text-[#2563EB] shrink-0" />
                        {m.identity_hiding ? "Identity Protected" : m.citizen_name || "Citizen"}
                      </span>
                      <span className="inline-flex items-center gap-1 truncate">
                        <Building2 className="w-3 h-3 text-[#2563EB] shrink-0" />
                        {m.department_name || m.department_id}
                      </span>
                      <span className="inline-flex items-center gap-1 truncate">
                        <MapPin className="w-3 h-3 text-[#2563EB] shrink-0" />
                        {m.broad_location_locality}, {m.broad_location_taluka}
                      </span>
                      <span className="inline-flex items-center gap-1 shrink-0 tabular-nums">
                        <Calendar className="w-3 h-3 text-[#2563EB] shrink-0" />
                        {m.submission_date}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => inspectHandler(m.grievance_id)}
                        className="px-3 py-1.5 rounded-lg bg-[#142B4A] text-white text-xs font-semibold hover:bg-[#1D3B63] transition"
                      >
                        View Details
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenMember(m.grievance_id)}
                        title="Open in Full Queue"
                        className="px-2.5 py-1.5 rounded-lg border border-[#E2E8F0] bg-white text-[#142B4A] text-xs font-semibold hover:bg-[#F8FAFC] transition"
                      >
                        Queue
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {totalMemberPages > 1 && (
          <div className="flex items-center justify-between pt-3 border-t border-[#E2E8F0]">
            <span className="text-xs text-[#64748B] tabular-nums">
              Page {safeMemberPage} of {totalMemberPages}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safeMemberPage <= 1}
                onClick={() => setMemberPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E2E8F0] bg-white text-xs font-semibold text-[#142B4A] hover:bg-[#F8FAFC] disabled:opacity-40"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                Previous
              </button>
              <button
                type="button"
                disabled={safeMemberPage >= totalMemberPages}
                onClick={() => setMemberPage((p) => Math.min(totalMemberPages, p + 1))}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E2E8F0] bg-white text-xs font-semibold text-[#142B4A] hover:bg-[#F8FAFC] disabled:opacity-40"
              >
                Next
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Modal for All Matched Reports */}
      {showAllMatchesModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="All Matched Reports"
          onClick={() => setShowAllMatchesModal(false)}
        >
          <div
            className="w-full max-w-4xl max-h-[85vh] bg-white rounded-lg border border-[#E2E8F0] shadow-xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-[#F8FAFC] border-b border-[#E2E8F0] flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-[#172033]">
                  All Matched Reports ({filteredModalMatches.length})
                </h3>
                <p className="text-xs text-[#64748B]">
                  {cluster.incidentId ?? "Possible Match"} • {cluster.title}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAllMatchesModal(false)}
                aria-label="Close matched reports modal"
                className="p-1.5 rounded-lg border border-[#E2E8F0] bg-white text-[#64748B] hover:text-[#172033]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-3.5 sm:px-5 py-3 border-b border-[#F1F5F9] flex flex-wrap items-center gap-2">
              <div className="relative w-full sm:w-auto sm:flex-1 sm:min-w-[220px]">
                <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={matchSearch}
                  onChange={(e) => {
                    setMatchSearch(e.target.value);
                    setMatchModalPage(1);
                  }}
                  placeholder="Search report ID, category, status, or match evidence..."
                  className="w-full h-9 pl-8 pr-3 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-xs text-[#172033]"
                />
              </div>
              <span className="text-xs text-[#64748B] tabular-nums">
                Showing {visibleModalMatches.length} of {filteredModalMatches.length}
              </span>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-[#F1F5F9]">
              {visibleModalMatches.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#64748B]">
                  No matched reports match your search.
                </div>
              ) : (
                visibleModalMatches.map((row) => (
                  <div
                    key={row.key}
                    className="px-5 py-3 flex flex-wrap items-center justify-between gap-3 hover:bg-[#F8FAFC] text-xs"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {row.reportId ? (
                          <span className="font-bold text-[#142B4A] tabular-nums">{row.reportId}</span>
                        ) : (
                          <span className="font-semibold text-[#142B4A]">Match Rule Evidence</span>
                        )}
                        {row.linked && (
                          <>
                            <StatusBadge status={row.linked.status} />
                            <span className="text-[11px] text-[#64748B]">
                              {row.linked.submission_date} • {row.linked.category} — {row.linked.subcategory}
                            </span>
                          </>
                        )}
                      </div>
                      <p className="text-[11px] text-[#64748B]">{row.evidence}</p>
                    </div>
                    {row.reportId && row.linked && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowAllMatchesModal(false);
                          inspectHandler(row.linked!.grievance_id);
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#142B4A] text-white text-[11px] font-semibold hover:bg-[#1D3B63] shrink-0"
                      >
                        Inspect Complaint
                        <ExternalLink className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>

            {totalModalPages > 1 && (
              <div className="px-5 py-3 bg-[#F8FAFC] border-t border-[#E2E8F0] flex items-center justify-between text-xs">
                <span className="text-[#64748B] tabular-nums">
                  Page {safeModalPage} of {totalModalPages}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={safeModalPage <= 1}
                    onClick={() => setMatchModalPage((p) => Math.max(1, p - 1))}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#E2E8F0] bg-white font-semibold text-[#142B4A] disabled:opacity-40"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    Prev
                  </button>
                  <button
                    type="button"
                    disabled={safeModalPage >= totalModalPages}
                    onClick={() => setMatchModalPage((p) => Math.min(totalModalPages, p + 1))}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#E2E8F0] bg-white font-semibold text-[#142B4A] disabled:opacity-40"
                  >
                    Next
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
      {showIntelligenceModal && cluster.incidentId && (
        <IncidentIntelligenceModal
          incidentId={cluster.incidentId}
          onClose={() => setShowIntelligenceModal(false)}
        />
      )}
    </div>
  );
}
