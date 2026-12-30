"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { notifyGrievanceDataChanged } from "@/lib/client-cache";
import type { SelectedGisLocation } from "@/components/citizen/NandedLocationPicker";

const NandedLocationPicker = dynamic(
  () => import("@/components/citizen/NandedLocationPicker").then((m) => m.NandedLocationPicker),
  { ssr: false, loading: () => <div className="h-[220px] rounded-lg bg-slate-100 animate-pulse" /> }
);
import {
  Activity,
  AlertTriangle,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Database,
  FileText,
  GitMerge,
  Languages,
  Paperclip,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  Wrench,
  X,
} from "lucide-react";
import { PriorityBadge, StatusBadge } from "@/components/Badges";
import type {
  AgentRunRecord,
  AttachmentRecord,
  AuditEventRecord,
  CategoryRecord,
  DepartmentRecord,
  GrievanceRecord,
  IncidentRecord,
  InfoRequestRecord,
  MockNotificationRecord,
  MockWorkOrderRecord,
} from "@/lib/types";

interface GrievanceDetailPayload {
  grievance: GrievanceRecord;
  departmentDemo?: {
    contact_email_demo: string;
    mock_webhook_id: string;
    contact_channel: string;
  };
  attachments: AttachmentRecord[];
  auditEvents: AuditEventRecord[];
  infoRequests: InfoRequestRecord[];
  incident: IncidentRecord | null;
  incidentMembers: GrievanceRecord[];
  similarCases: Array<{
    grievance_id: string;
    complaint_text: string;
    status: string;
    broad_location_taluka: string;
    broad_location_locality: string;
    submission_date: string;
    similarityScore: number;
    similarityReason: string;
  }>;
  agentRuns: AgentRunRecord[];
  workOrders: MockWorkOrderRecord[];
  notifications: MockNotificationRecord[];
  policyDecision?: {
    decision_id: string;
    policy_version_id: string;
    matched_category_id: string;
    matched_rule_summary: string;
    department_id: string;
    department_name: string;
    sla_days: number;
    priority: string;
    confidence: number;
    locality_rule_used: boolean;
    human_review_required: boolean;
    human_review_status: string;
    overridden_by_officer: boolean;
    override_reason: string | null;
    explanation?: {
      steps?: string[];
      localRuleTaluka?: string | null;
      escalationHours?: string;
      evidenceMode?: string;
    };
  } | null;
  traceInfo?: { traceId: string | null; note?: string };
}

interface ComplaintDetailModalProps {
  grievanceId: string | null;
  isOpen: boolean;
  onClose: () => void;
  categories: CategoryRecord[];
  departments: DepartmentRecord[];
  onActionSuccess?: () => Promise<void> | void;
  showToast: (type: "ok" | "err", text: string) => void;
}

const SIX_AGENTS = [
  {
    key: "INTAKE_AGENT",
    order: 1,
    title: "INTAKE_AGENT",
    subtitle: "Multilingual intake (EN/HI/MR), field extraction & completeness check",
    icon: Languages,
    description:
      "Detects input language, extracts category/location/urgency, and opens info requests if critical details are missing.",
  },
  {
    key: "POLICY_GATE_AGENT",
    order: 2,
    title: "POLICY_GATE_AGENT",
    subtitle: "Category Master policy enforcement, sensitivity & confidence threshold",
    icon: ShieldCheck,
    description:
      "Enforces sensitivity, identity-hiding, 0.72 confidence threshold, and spam quarantine rules to block prohibited auto-actions.",
  },
  {
    key: "CASE_MEMORY_RAG_AGENT",
    order: 3,
    title: "CASE_MEMORY_RAG_AGENT",
    subtitle: "Historical grievance similarity retrieval (advisory evidence only)",
    icon: Database,
    description:
      "Retrieves similar historical complaints in the same category/region as supporting evidence. Never overrides Category Master policies.",
  },
  {
    key: "INCIDENT_GROUPING_AGENT",
    order: 4,
    title: "INCIDENT_GROUPING_AGENT",
    subtitle: "Cross-language issue, category, location & 14-day window clustering",
    icon: GitMerge,
    description:
      "Groups related reports by issue meaning, category, taluka/locality, and a 14-day window without merging independent citizen records.",
  },
  {
    key: "SLA_RISK_AGENT",
    order: 5,
    title: "SLA_RISK_AGENT",
    subtitle: "Estimated delay risk from configured SLA days & historical resolution",
    icon: Activity,
    description:
      "Produces an estimated SLA risk level (LOW, MEDIUM, HIGH) from historical category durations and active incident workload.",
  },
  {
    key: "ACTION_TOOLS_AGENT",
    order: 6,
    title: "ACTION_TOOLS_AGENT",
    subtitle: "Idempotent mock work-order & notification dispatch / human deferral",
    icon: Wrench,
    description:
      "Creates idempotent demo work orders and mock notifications when auto-eligible, or defers to human officer review.",
  },
] as const;

function mapAgentOutcomeVisual(outcome?: string): {
  label: string;
  badgeClass: string;
  completed: boolean;
} {
  switch (outcome) {
    case "PASS":
    case "AUTO_ACTION":
    case "WITHIN_SLA":
      return {
        label: outcome === "AUTO_ACTION" ? "Completed (Auto)" : "Completed",
        badgeClass:
          "bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800",
        completed: true,
      };
    case "CLUSTERED":
      return {
        label: "Clustered",
        badgeClass:
          "bg-blue-50 text-blue-800 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800",
        completed: true,
      };
    case "NEEDS_INFO":
      return {
        label: "Needs Information",
        badgeClass:
          "bg-orange-50 text-orange-800 border-orange-200 dark:bg-orange-950/50 dark:text-orange-300 dark:border-orange-800",
        completed: false,
      };
    case "HUMAN_REVIEW":
    case "POSSIBLE_MATCH_REVIEW":
      return {
        label: "Human Review Required",
        badgeClass:
          "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800",
        completed: false,
      };
    case "DEFERRED_TO_HUMAN":
      return {
        label: "Deferred to Human",
        badgeClass:
          "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800",
        completed: false,
      };
    case "QUARANTINED":
      return {
        label: "Quarantined",
        badgeClass:
          "bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800",
        completed: false,
      };
    case "AT_RISK":
      return {
        label: "At Risk (HIGH)",
        badgeClass:
          "bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800",
        completed: true,
      };
    case "NO_MATCH":
    case "STANDALONE":
      return {
        label: outcome === "NO_MATCH" ? "No Match" : "Standalone",
        badgeClass:
          "bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700",
        completed: true,
      };
    default:
      return {
        label: outcome || "Not Recorded",
        badgeClass:
          "bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700",
        completed: false,
      };
  }
}

export function ComplaintDetailModal({
  grievanceId,
  isOpen,
  onClose,
  categories,
  departments,
  onActionSuccess,
  showToast,
}: ComplaintDetailModalProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<GrievanceDetailPayload | null>(null);

  const [overrideCatId, setOverrideCatId] = useState("");
  const [overrideDeptId, setOverrideDeptId] = useState("");
  const [reviewNote, setReviewNote] = useState("");
  const [showWhyRouted, setShowWhyRouted] = useState(false);
  const [busyAction, setBusyAction] = useState(false);

  const [expandedAgents, setExpandedAgents] = useState<Record<string, boolean>>({
    INTAKE_AGENT: true,
    POLICY_GATE_AGENT: true,
  });

  const previousFocusRef = useRef<HTMLElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  const fetchDetail = useCallback(async (gid: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/grievances/${encodeURIComponent(gid)}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || `Failed to load complaint ${gid} (HTTP ${res.status}).`);
        setDetail(null);
      } else {
        const payload = json as GrievanceDetailPayload;
        setDetail(payload);
        setOverrideCatId(payload.grievance.category_id);
        setOverrideDeptId(payload.grievance.department_id);
        setReviewNote("");
        setShowWhyRouted(false);
      }
    } catch {
      setError("Network error while loading complaint details.");
      setDetail(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isOpen || !grievanceId) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    setDetail(null);
    void fetchDetail(grievanceId);
  }, [isOpen, grievanceId, fetchDetail]);

  // Background scroll lock + Escape key + Focus restoration
  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    setTimeout(() => closeBtnRef.current?.focus(), 0);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
      previousFocusRef.current?.focus?.();
    };
  }, [isOpen, onClose]);

  if (!isOpen || !grievanceId) return null;

  const g = detail?.grievance;
  const agentRunByName = new Map<string, AgentRunRecord>();
  for (const run of detail?.agentRuns ?? []) {
    if (!agentRunByName.has(run.agent_name)) {
      agentRunByName.set(run.agent_name, run);
    }
  }

  const executedAgents = SIX_AGENTS.filter((a) => agentRunByName.has(a.key));
  const completedCount = executedAgents.filter(
    (a) => mapAgentOutcomeVisual(agentRunByName.get(a.key)?.outcome).completed
  ).length;
  const totalDurationMs = executedAgents.reduce(
    (sum, a) => sum + (agentRunByName.get(a.key)?.duration_ms ?? 0),
    0
  );

  async function handleRoutingAction(
    action: "APPROVE_ROUTING" | "DIRECT_DEPT_OFFICER"
  ) {
    if (!g) return;
    setBusyAction(true);
    try {
      const selectedCat = categories.find((c) => c.category_id === overrideCatId);
      const targetDept = overrideDeptId || selectedCat?.responsible_department_id || g.department_id;
      const res = await fetch(`/api/grievances/${encodeURIComponent(g.grievance_id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          targetCategoryId: overrideCatId || g.category_id,
          targetDepartmentId: targetDept,
          note: reviewNote.trim() || `Human AI review decision (${action}) recorded by Super Admin.`,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        showToast("err", json.error || "Routing action failed.");
      } else {
        showToast("ok", `Routing updated for ${g.grievance_id}.`);
        setDetail(json as GrievanceDetailPayload);
        notifyGrievanceDataChanged();
        await onActionSuccess?.();
      }
    } catch {
      showToast("err", "Network error applying routing action.");
    } finally {
      setBusyAction(false);
    }
  }

  async function handleRerunPipeline() {
    if (!g) return;
    setBusyAction(true);
    try {
      const res = await fetch(`/api/grievances/${encodeURIComponent(g.grievance_id)}/agents`, {
        method: "POST",
      });
      const json = await res.json();
      if (!res.ok) {
        showToast("err", json.error || "Failed to re-run 6-agent pipeline.");
      } else {
        showToast("ok", `Re-ran 6-agent AI pipeline on ${g.grievance_id}.`);
        setDetail(json as GrievanceDetailPayload);
        notifyGrievanceDataChanged();
        await onActionSuccess?.();
      }
    } catch {
      showToast("err", "Network error re-running AI pipeline.");
    } finally {
      setBusyAction(false);
    }
  }

  function toggleAllAgents(expand: boolean) {
    const next: Record<string, boolean> = {};
    for (const a of SIX_AGENTS) next[a.key] = expand;
    setExpandedAgents(next);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-[rgba(8,18,35,0.55)] backdrop-blur-[6px] animate-in fade-in duration-150"
      role="dialog"
      aria-modal="true"
      aria-labelledby="complaint-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="w-[92vw] max-w-[1200px] max-h-[89vh] flex flex-col bg-white dark:bg-slate-900 rounded-[14px] border border-[#E2E8F0] dark:border-slate-700 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Sticky Modal Header */}
        <div className="shrink-0 px-5 sm:px-6 py-4 border-b border-[#E2E8F0] dark:border-slate-800 bg-[#F8FAFC] dark:bg-slate-900 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-[#142B4A] text-white flex items-center justify-center shrink-0">
              <FileText className="w-4 h-4" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2
                  id="complaint-modal-title"
                  className="text-base sm:text-lg font-bold text-[#0F172A] dark:text-slate-100"
                >
                  Complaint Details
                </h2>
                <span className="font-mono text-sm font-bold px-2.5 py-0.5 rounded-[4px] bg-[#142B4A] text-white">
                  {grievanceId}
                </span>
                {g && (
                  <>
                    <StatusBadge status={g.status} />
                    <PriorityBadge priority={g.priority} />
                    {g.sensitive && (
                      <span className="px-2 py-0.5 rounded-[4px] text-[11px] font-bold bg-rose-50 text-rose-800 border border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800">
                        Sensitive
                      </span>
                    )}
                    {(g.routing_mode === "HUMAN_REVIEW" || g.sensitive) && (
                      <span className="px-2 py-0.5 rounded-[4px] text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800">
                        Human Review
                      </span>
                    )}
                    <span className="px-2 py-0.5 rounded-[4px] text-[11px] font-semibold bg-blue-50 text-blue-800 border border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800">
                      AI Conf: {Math.round(g.ai_confidence * 100)}%
                    </span>
                  </>
                )}
              </div>
              <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5">
                AI-Generated Complaint Analysis · Authoritative PostgreSQL Record &amp; Six-Agent Trace
              </p>
            </div>
          </div>

          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Close complaint details modal"
            className="p-2 rounded-md border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-slate-800 text-[#475569] dark:text-slate-300 hover:bg-[#F1F5F9] dark:hover:bg-slate-700 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Modal Content */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5 text-xs">
          {loading && !detail ? (
            <div className="space-y-4 animate-pulse">
              <div className="h-32 rounded-lg bg-slate-100 dark:bg-slate-800" />
              <div className="h-28 rounded-lg bg-slate-100 dark:bg-slate-800" />
              <div className="h-48 rounded-lg bg-slate-100 dark:bg-slate-800" />
            </div>
          ) : error ? (
            <div className="p-5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-200 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span className="font-semibold">{error}</span>
              </div>
              <button
                type="button"
                onClick={() => void fetchDetail(grievanceId)}
                className="px-3 py-1.5 rounded-md bg-rose-700 text-white font-semibold hover:bg-rose-800"
              >
                Retry
              </button>
            </div>
          ) : (
            g &&
            detail && (
              <>
                {/* 1. Complaint Overview Grid */}
                <section className="rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-slate-900 p-4 space-y-3">
                  <h3 className="text-sm font-bold text-[#142B4A] dark:text-slate-100">
                    Complaint Overview
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-2 text-xs">
                    {[
                      ["Grievance ID", g.grievance_id],
                      [
                        "Citizen Reference",
                        g.identity_hiding || g.sensitive
                          ? "Protected Identity (Policy Masked)"
                          : g.citizen_name || g.citizen_user_id || "Not Available",
                      ],
                      ["Original Language", (g.language || "en").toUpperCase()],
                      ["Submission Date", g.submission_date || "Not Available"],
                      ["Category", `${g.category_id} — ${g.category}`],
                      ["Subcategory", g.subcategory || "Not Available"],
                      ["Department", `${g.department_id} — ${g.department_name || g.department_id}`],
                      ["Taluka", g.broad_location_taluka || "Not Available"],
                      [
                        "Locality",
                        g.sensitive || g.identity_hiding
                          ? "Protected Locality (Taluka-level only)"
                          : g.broad_location_locality || "Not Available",
                      ],
                      ["Priority", g.priority],
                      ["Current Status", g.status],
                      ["AI Confidence", `${Math.round(g.ai_confidence * 100)}%`],
                      ["Routing Mode", g.routing_mode],
                      ["Sensitivity Status", g.sensitive ? "Sensitive (Protected)" : "Standard"],
                      ["Identity Hiding", g.identity_hiding ? "Enabled" : "Not Required"],
                      ["SLA Duration", `${g.sla_days} day(s) (Due: ${g.sla_due_date || "N/A"})`],
                      ["SLA Risk Level", g.sla_risk_level],
                      ["Assigned Officer", g.assigned_officer_name || g.assigned_team || "Unassigned"],
                      ["Incident ID", g.incident_id || "Not Available"],
                      [
                        "GIS Coordinates",
                        typeof g.latitude === "number" && typeof g.longitude === "number"
                          ? `${g.latitude.toFixed(5)}, ${g.longitude.toFixed(5)}${g.ward_name ? ` (${g.ward_name})` : ""}`
                          : "Not pinned yet",
                      ],
                    ].map(([label, val]) => (
                      <div
                        key={label}
                        className="flex items-baseline justify-between gap-3 py-1.5 border-b border-[#F1F5F9] dark:border-slate-800"
                      >
                        <span className="font-semibold text-[#64748B] dark:text-slate-400 shrink-0">
                          {label}
                        </span>
                        <span className="text-[#0F172A] dark:text-slate-100 font-medium text-right break-words">
                          {val}
                        </span>
                      </div>
                    ))}
                  </div>
                  {(g.latitude == null || g.longitude == null) && (
                    <div className="mt-3 pt-3 border-t border-[#E2E8F0] dark:border-slate-800 space-y-2">
                      <div className="text-xs font-semibold text-amber-800 dark:text-amber-300">
                        This complaint has no verified Nanded map coordinates. Pin its location below to make it visible on GIS maps:
                      </div>
                      <NandedLocationPicker
                        onConfirm={async (loc: SelectedGisLocation) => {
                          const r = await fetch(`/api/grievances/${encodeURIComponent(g.grievance_id)}`, {
                            method: "PATCH",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({
                              action: "UPDATE_LOCATION",
                              lat: loc.lat,
                              lng: loc.lng,
                              resolvedAddress: loc.resolvedAddress,
                              wardName: loc.wardName,
                              locationMethod: loc.locationMethod,
                            }),
                          });
                          if (r.ok) {
                            showToast("ok", `Pinned ${g.grievance_id} on Nanded GIS map.`);
                            await fetchDetail(g.grievance_id);
                            notifyGrievanceDataChanged();
                            onActionSuccess?.();
                          } else {
                            const err = await r.json().catch(() => ({}));
                            showToast("err", err.error ?? "Failed to update complaint coordinates.");
                          }
                        }}
                      />
                    </div>
                  )}
                </section>

                {/* 2. Original Citizen Complaint (Verbatim Language Preserved) */}
                <section className="rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800/50 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-[#142B4A] dark:text-slate-100">
                      Original Citizen Complaint
                    </h3>
                    <span className="px-2 py-0.5 rounded-[4px] text-[11px] font-semibold bg-white dark:bg-slate-900 border border-[#CBD5E1] dark:border-slate-700 text-[#334155] dark:text-slate-300">
                      Verbatim Language: {(g.language || "en").toUpperCase()}
                    </span>
                  </div>
                  <p className="text-[13.5px] leading-relaxed text-[#0F172A] dark:text-slate-100 bg-white dark:bg-slate-900 rounded-md border border-[#E2E8F0] dark:border-slate-700 p-3.5 whitespace-pre-wrap">
                    {g.complaint_text}
                  </p>
                  {g.ai_summary && (
                    <div className="rounded-md bg-white dark:bg-slate-900 border border-[#E2E8F0] dark:border-slate-700 p-3">
                      <span className="font-bold text-[#334155] dark:text-slate-200">
                        Normalized AI Summary:{" "}
                      </span>
                      <span className="text-[#475569] dark:text-slate-300">{g.ai_summary}</span>
                    </div>
                  )}
                </section>

                {/* 3. AI Classification & Analysis + SLA & Incident Grid */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <section className="rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-slate-900 p-4 space-y-2.5">
                    <h3 className="text-sm font-bold text-[#142B4A] dark:text-slate-100">
                      AI Classification &amp; Analysis
                    </h3>
                    <div className="space-y-1.5 text-xs text-[#334155] dark:text-slate-300">
                      <p>
                        <strong>Predicted Category:</strong> {g.category} / {g.subcategory} ({g.category_id})
                      </p>
                      <p>
                        <strong>Department Recommendation:</strong> {g.department_name || g.department_id}
                      </p>
                      <p>
                        <strong>Priority Classification:</strong> {g.priority} ·{" "}
                        <strong>AI Confidence:</strong> {Math.round(g.ai_confidence * 100)}%
                      </p>
                      <p>
                        <strong>Extracted Location:</strong>{" "}
                        {g.sensitive || g.identity_hiding
                          ? `${g.broad_location_taluka} (Locality Protected)`
                          : `${g.broad_location_locality || "N/A"}, ${g.broad_location_taluka || "N/A"}`}
                      </p>
                      <p>
                        <strong>Sensitivity &amp; Identity:</strong>{" "}
                        {g.sensitive ? "Sensitive policy enforced" : "Standard"} ·{" "}
                        {g.identity_hiding ? "Identity masked" : "Standard visibility"}
                      </p>
                      <p>
                        <strong>Spam / Quarantine:</strong>{" "}
                        {g.is_quarantined ? "Quarantined for Admin review" : "Clean intake"}
                      </p>
                      <p>
                        <strong>Missing Information:</strong>{" "}
                        {g.missing_fields.length > 0 ? g.missing_fields.join(", ") : "None"}
                      </p>
                      {detail.infoRequests.length > 0 && (
                        <div className="pt-1 space-y-1">
                          <strong>Follow-up Questions:</strong>
                          {detail.infoRequests.map((ir) => (
                            <div
                              key={ir.request_id}
                              className="p-2 rounded bg-[#F8FAFC] border border-[#E2E8F0] space-y-1"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-1.5">
                                <span className="font-medium text-[#142B4A]">
                                  {ir.question} ({ir.status})
                                </span>
                                {ir.requires_officer_attention ? (
                                  <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-bold">
                                    Requires Officer Attention
                                  </span>
                                ) : null}
                              </div>
                              <div className="text-[11px] text-[#64748B] flex flex-wrap gap-x-3 gap-y-0.5">
                                <span>State: {ir.citizen_response_state ?? "AWAITING_RESPONSE"}</span>
                                <span>Reminders: {ir.reminder_count ?? 0}</span>
                                <span>Follow-ups: {ir.followup_count ?? 0}</span>
                                <span>Delivery: {ir.delivery_status ?? "SENT"}</span>
                                {ir.responded_at && <span>Responded: {ir.responded_at.slice(0, 10)}</span>}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </section>

                  <section className="rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-slate-900 p-4 space-y-2.5">
                    <h3 className="text-sm font-bold text-[#142B4A] dark:text-slate-100">
                      SLA &amp; Incident Information
                    </h3>
                    <div className="space-y-1.5 text-xs text-[#334155] dark:text-slate-300">
                      <p>
                        <strong>Configured SLA:</strong> {g.sla_days} day(s) · Due{" "}
                        {g.sla_due_date || "Not Available"}
                      </p>
                      <p>
                        <strong>Estimated SLA Risk:</strong>{" "}
                        <span className="font-bold">{g.sla_risk_level}</span> (Score:{" "}
                        {Math.round(g.sla_risk_score * 100)}% —{" "}
                        <span className="italic">AI estimate, not a verified prediction</span>)
                      </p>
                      {g.sla_risk_factors.length > 0 && (
                        <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-[#475569] dark:text-slate-400">
                          {g.sla_risk_factors.map((f, idx) => (
                            <li key={idx}>{f}</li>
                          ))}
                        </ul>
                      )}
                      <p className="pt-1">
                        <strong>Linked Incident Group:</strong>{" "}
                        {detail.incident
                          ? `${detail.incident.incident_id} — ${detail.incident.title} (${detail.incident.complaint_count} linked reports)`
                          : g.possible_incident_id
                            ? `Possible match ${g.possible_incident_id} (awaiting human review)`
                            : "Not linked to an incident cluster"}
                      </p>
                      <div className="pt-2">
                        <button
                          type="button"
                          onClick={() => setShowWhyRouted((prev) => !prev)}
                          className="px-3 py-1.5 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-[#1E40AF] text-xs font-semibold cursor-pointer"
                        >
                          Why was this complaint routed here?
                        </button>
                        {showWhyRouted && (
                          <div className="mt-2 rounded-lg border border-slate-200 bg-[#F8FAFC] p-3 space-y-1.5 text-[11px] text-[#334155]">
                            {detail.policyDecision ? (
                              <>
                                <div>
                                  <strong>Policy Version Used:</strong>{" "}
                                  <span className="font-mono">{detail.policyDecision.policy_version_id}</span> •{" "}
                                  <strong>Category:</strong> {detail.policyDecision.matched_category_id}
                                </div>
                                <div>
                                  <strong>Matched Rule:</strong> {detail.policyDecision.matched_rule_summary}
                                </div>
                                <div>
                                  <strong>Department:</strong> {detail.policyDecision.department_id} ({detail.policyDecision.department_name}) •{" "}
                                  <strong>Priority:</strong> {detail.policyDecision.priority} •{" "}
                                  <strong>SLA:</strong> {detail.policyDecision.sla_days} working day(s)
                                </div>
                                <div>
                                  <strong>Confidence:</strong> {Math.round(detail.policyDecision.confidence * 100)}% •{" "}
                                  <strong>Locality Rule:</strong> {detail.policyDecision.locality_rule_used ? "Yes" : "No"} •{" "}
                                  <strong>Human Review:</strong> {detail.policyDecision.human_review_status} •{" "}
                                  <strong>Officer Override:</strong> {detail.policyDecision.overridden_by_officer ? `Yes (${detail.policyDecision.override_reason || "recorded"})` : "No"}
                                </div>
                                {Array.isArray(detail.policyDecision.explanation?.steps) &&
                                  detail.policyDecision.explanation!.steps!.length > 0 && (
                                    <ul className="list-disc pl-4 space-y-0.5 pt-1 text-[#475569]">
                                      {detail.policyDecision.explanation!.steps!.map((s, i) => (
                                        <li key={i}>{s}</li>
                                      ))}
                                    </ul>
                                  )}
                              </>
                            ) : (
                              <div>
                                Routed under baseline category {g.category_id} to {g.department_id} ({g.department_name}) with {g.sla_days}d SLA and {Math.round(g.ai_confidence * 100)}% AI confidence.
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </section>
                </div>

                {/* 4. Department Routing & Human Review */}
                <section className="rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-slate-900 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-[#142B4A] dark:text-slate-100">
                      Department Routing &amp; Human Review
                    </h3>
                    <span className="text-[11px] font-semibold text-[#64748B] dark:text-slate-400">
                      Routing Mode: {g.routing_mode}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <label className="space-y-1">
                      <span className="font-semibold text-[#64748B] dark:text-slate-400">
                        Override Category
                      </span>
                      <select
                        value={overrideCatId}
                        onChange={(e) => {
                          const cid = e.target.value;
                          setOverrideCatId(cid);
                          const match = categories.find((c) => c.category_id === cid);
                          if (match) setOverrideDeptId(match.responsible_department_id);
                        }}
                        className="w-full h-9 px-2.5 rounded-md border border-[#CBD5E1] dark:border-slate-700 bg-white dark:bg-slate-800 text-[#0F172A] dark:text-slate-100"
                      >
                        {categories.map((c) => (
                          <option key={c.category_id} value={c.category_id}>
                            {c.subcategory} ({c.category})
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="space-y-1">
                      <span className="font-semibold text-[#64748B] dark:text-slate-400">
                        Override Department
                      </span>
                      <select
                        value={overrideDeptId}
                        onChange={(e) => setOverrideDeptId(e.target.value)}
                        className="w-full h-9 px-2.5 rounded-md border border-[#CBD5E1] dark:border-slate-700 bg-white dark:bg-slate-800 text-[#0F172A] dark:text-slate-100"
                      >
                        {departments.map((d) => (
                          <option key={d.department_id} value={d.department_id}>
                            {d.department_name}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="space-y-1">
                      <span className="font-semibold text-[#64748B] dark:text-slate-400">
                        Admin Review Note
                      </span>
                      <input
                        type="text"
                        value={reviewNote}
                        onChange={(e) => setReviewNote(e.target.value)}
                        placeholder="Rationale for human decision..."
                        className="w-full h-9 px-2.5 rounded-md border border-[#CBD5E1] dark:border-slate-700 bg-white dark:bg-slate-800 text-[#0F172A] dark:text-slate-100"
                      />
                    </label>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() => void handleRoutingAction("APPROVE_ROUTING")}
                      className="h-8 px-3 rounded-md bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-semibold cursor-pointer disabled:opacity-60"
                    >
                      Approve / Override Routing
                    </button>
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() => void handleRoutingAction("DIRECT_DEPT_OFFICER")}
                      className="h-8 px-3 rounded-md bg-[#142B4A] hover:bg-[#1D3B63] text-white font-semibold cursor-pointer disabled:opacity-60"
                    >
                      Direct to Dept Officer
                    </button>
                  </div>

                  {detail.auditEvents.length > 0 && (
                    <div className="pt-2 border-t border-[#F1F5F9] dark:border-slate-800 space-y-1.5">
                      <p className="font-semibold text-[#64748B] dark:text-slate-400">
                        Recent Audit &amp; Review History
                      </p>
                      <div className="space-y-1 max-h-32 overflow-y-auto">
                        {detail.auditEvents.slice(-5).reverse().map((ev) => (
                          <div
                            key={ev.event_id}
                            className="flex items-center justify-between gap-2 text-[11px] py-1 border-b border-[#F8FAFC] dark:border-slate-800"
                          >
                            <span className="text-[#334155] dark:text-slate-300">
                              <strong>{ev.action}</strong> by {ev.actor_name} — {ev.explanation}
                            </span>
                            <span className="text-[#64748B] shrink-0">
                              {ev.created_at.slice(0, 10)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </section>

                {/* 5. Attachments */}
                {detail.attachments.length > 0 && (
                  <section className="rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-slate-900 p-4 space-y-2.5">
                    <h3 className="text-sm font-bold text-[#142B4A] dark:text-slate-100 flex items-center gap-1.5">
                      <Paperclip className="w-4 h-4" /> Attachments ({detail.attachments.length})
                    </h3>
                    <div className="space-y-2">
                      {detail.attachments.map((att) => (
                        <div
                          key={att.attachment_id}
                          className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-md border border-[#E2E8F0] dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800"
                        >
                          <div>
                            <p className="font-semibold text-[#0F172A] dark:text-slate-100">
                              {att.original_name}
                            </p>
                            <p className="text-[11px] text-[#64748B] dark:text-slate-400">
                              {att.mime_type} · {Math.max(1, Math.round(att.size_bytes / 1024))} KB ·
                              Uploaded {att.uploaded_at.slice(0, 10)}
                            </p>
                          </div>
                          <a
                            href={`/api/attachments/${encodeURIComponent(att.attachment_id)}`}
                            target="_blank"
                            rel="noreferrer"
                            className="px-2.5 py-1 rounded-md border border-[#CBD5E1] dark:border-slate-600 bg-white dark:bg-slate-900 font-semibold text-[#2563EB] hover:underline"
                          >
                            Download / Preview
                          </a>
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                {/* 6. Six-Agent AI Processing Pipeline */}
                <section className="rounded-lg border border-[#CBD5E1] dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800/40 p-4 sm:p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-lg bg-[#142B4A] text-white flex items-center justify-center shrink-0">
                        <Bot className="w-4 h-4" />
                      </div>
                      <div>
                        <h3 className="text-sm font-bold text-[#142B4A] dark:text-slate-100">
                          Six-Agent AI Processing Pipeline
                        </h3>
                        <p className="text-[11px] text-[#64748B] dark:text-slate-400">
                          Deterministic rule-based &amp; lexical/BM25-style retrieval pipeline with policy-gate enforcement
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      <button
                        type="button"
                        onClick={() => toggleAllAgents(true)}
                        className="px-2 py-1 rounded border border-[#CBD5E1] dark:border-slate-700 bg-white dark:bg-slate-900 text-[#334155] dark:text-slate-300 font-medium"
                      >
                        Expand All
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleAllAgents(false)}
                        className="px-2 py-1 rounded border border-[#CBD5E1] dark:border-slate-700 bg-white dark:bg-slate-900 text-[#334155] dark:text-slate-300 font-medium"
                      >
                        Collapse All
                      </button>
                    </div>
                  </div>

                  {/* Pipeline Summary Bar */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-[11px]">
                    <div className="rounded-md border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-slate-900 p-2.5">
                      <span className="text-[#64748B] dark:text-slate-400">Agents Executed</span>
                      <p className="font-bold text-sm text-[#0F172A] dark:text-slate-100">
                        {executedAgents.length} / 6
                      </p>
                    </div>
                    <div className="rounded-md border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-slate-900 p-2.5">
                      <span className="text-[#64748B] dark:text-slate-400">Completed Steps</span>
                      <p className="font-bold text-sm text-emerald-700 dark:text-emerald-400">
                        {completedCount}
                      </p>
                    </div>
                    <div className="rounded-md border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-slate-900 p-2.5">
                      <span className="text-[#64748B] dark:text-slate-400">Human Review</span>
                      <p className="font-bold text-sm text-amber-700 dark:text-amber-400">
                        {g.routing_mode === "HUMAN_REVIEW" || g.sensitive ? "Required" : "No Hold"}
                      </p>
                    </div>
                    <div className="rounded-md border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-slate-900 p-2.5">
                      <span className="text-[#64748B] dark:text-slate-400">Routing Mode</span>
                      <p className="font-bold text-[#0F172A] dark:text-slate-100 truncate">
                        {g.routing_mode}
                      </p>
                    </div>
                    <div className="rounded-md border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-slate-900 p-2.5">
                      <span className="text-[#64748B] dark:text-slate-400">SLA Risk</span>
                      <p className="font-bold text-sm text-[#0F172A] dark:text-slate-100">
                        {g.sla_risk_level}
                      </p>
                    </div>
                    <div className="rounded-md border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-slate-900 p-2.5">
                      <span className="text-[#64748B] dark:text-slate-400">Trace ID</span>
                      <p className="font-mono font-semibold text-[#142B4A] dark:text-blue-300 truncate">
                        {g.trace_id || "Not Recorded"} ({totalDurationMs} ms)
                      </p>
                    </div>
                  </div>

                  {executedAgents.length === 0 ? (
                    <div className="rounded-md border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-4 flex flex-wrap items-center justify-between gap-3">
                      <span className="text-amber-900 dark:text-amber-200 font-medium">
                        No agent_runs execution trace is recorded for this grievance yet.
                      </span>
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={() => void handleRerunPipeline()}
                        className="px-3 py-1.5 rounded-md bg-[#142B4A] text-white font-semibold"
                      >
                        Run 6-Agent AI Pipeline
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-0">
                      {SIX_AGENTS.map((agent, idx) => {
                        const run = agentRunByName.get(agent.key);
                        const visual = mapAgentOutcomeVisual(run?.outcome);
                        const isExpanded = Boolean(expandedAgents[agent.key]);
                        const Icon = agent.icon;

                        return (
                          <div key={agent.key} className="relative">
                            <div className="rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden">
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedAgents((prev) => ({
                                    ...prev,
                                    [agent.key]: !prev[agent.key],
                                  }))
                                }
                                className="w-full px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-left hover:bg-[#F8FAFC] dark:hover:bg-slate-800/70 cursor-pointer"
                              >
                                <div className="flex items-center gap-2.5">
                                  <span className="w-7 h-7 rounded-md bg-[#EFF6FF] dark:bg-blue-950 text-[#142B4A] dark:text-blue-300 border border-[#DBEAFE] dark:border-blue-800 flex items-center justify-center shrink-0">
                                    <Icon className="w-3.5 h-3.5" />
                                  </span>
                                  <div>
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span className="font-mono font-bold text-[#0F172A] dark:text-slate-100">
                                        {agent.order}. {agent.title}
                                      </span>
                                      <span
                                        className={`px-2 py-0.5 rounded-[4px] text-[10px] font-semibold border ${visual.badgeClass}`}
                                      >
                                        {visual.label}
                                      </span>
                                    </div>
                                    <p className="text-[11px] text-[#64748B] dark:text-slate-400">
                                      {agent.subtitle}
                                    </p>
                                  </div>
                                </div>

                                <div className="flex items-center gap-3 text-[11px] text-[#64748B] dark:text-slate-400">
                                  {run?.confidence !== null && run?.confidence !== undefined && (
                                    <span className="font-semibold text-[#0F172A] dark:text-slate-200">
                                      {Math.round(run.confidence * 100)}%
                                    </span>
                                  )}
                                  {run && (
                                    <span className="inline-flex items-center gap-1 tabular-nums">
                                      <Clock className="w-3 h-3" /> {run.duration_ms} ms
                                    </span>
                                  )}
                                  {isExpanded ? (
                                    <ChevronDown className="w-4 h-4" />
                                  ) : (
                                    <ChevronRight className="w-4 h-4" />
                                  )}
                                </div>
                              </button>

                              {isExpanded && (
                                <div className="px-4 pb-3.5 pt-2 border-t border-[#F1F5F9] dark:border-slate-800 space-y-2 text-xs bg-[#F8FAFC]/50 dark:bg-slate-800/30">
                                  <p className="text-[11px] text-[#475569] dark:text-slate-300">
                                    {agent.description}
                                  </p>
                                  {!run ? (
                                    <p className="text-[11px] italic text-[#64748B]">
                                      No recorded execution step for {agent.title}.
                                    </p>
                                  ) : (
                                    <div className="space-y-1.5">
                                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                                        <div>
                                          <strong>Routing Decision:</strong>{" "}
                                          <span className="font-mono">{run.routing_decision}</span>
                                        </div>
                                        <div>
                                          <strong>Action Taken:</strong>{" "}
                                          {run.action_taken || "Recorded assessment only"}
                                        </div>
                                      </div>
                                      {run.policy_rule && (
                                        <p className="text-[11px] text-[#334155] dark:text-slate-300">
                                          <strong>Policy Rule:</strong> {run.policy_rule}
                                        </p>
                                      )}
                                      {run.evidence.length > 0 && (
                                        <div className="space-y-1">
                                          <strong className="text-[11px]">Recorded Evidence:</strong>
                                          <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-[#475569] dark:text-slate-300">
                                            {run.evidence.map((ev, i) => (
                                              <li key={i}>{ev}</li>
                                            ))}
                                          </ul>
                                        </div>
                                      )}

                                      {agent.key === "ACTION_TOOLS_AGENT" &&
                                        (detail.workOrders.length > 0 ||
                                          detail.notifications.length > 0) && (
                                          <div className="pt-1 space-y-1 text-[11px]">
                                            {detail.workOrders.map((wo) => (
                                              <div
                                                key={wo.work_order_id}
                                                className="p-2 rounded bg-white dark:bg-slate-900 border border-[#E2E8F0] dark:border-slate-700"
                                              >
                                                <strong>Mock Work Order:</strong> {wo.work_order_id} (
                                                {wo.department_id} · {wo.status})
                                              </div>
                                            ))}
                                            {detail.notifications.map((n) => (
                                              <div
                                                key={n.notification_id}
                                                className="p-2 rounded bg-white dark:bg-slate-900 border border-[#E2E8F0] dark:border-slate-700"
                                              >
                                                <strong>Mock Notification:</strong> {n.notification_id}{" "}
                                                ({n.channel})
                                              </div>
                                            ))}
                                          </div>
                                        )}
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>

                            {idx < SIX_AGENTS.length - 1 && (
                              <div className="flex justify-center py-1" aria-hidden="true">
                                <div className="w-0.5 h-3 bg-[#CBD5E1] dark:bg-slate-700" />
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              </>
            )
          )}
        </div>

        {/* Sticky Modal Footer */}
        <div className="shrink-0 px-5 sm:px-6 py-3 border-t border-[#E2E8F0] dark:border-slate-800 bg-[#F8FAFC] dark:bg-slate-900 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="text-[#64748B] dark:text-slate-400">
            {g?.trace_id ? (
              <span>
                Trace: <strong className="font-mono text-[#0F172A] dark:text-slate-200">{g.trace_id}</strong>
              </span>
            ) : (
              <span>Grievance ID: {grievanceId}</span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {g && (
              <button
                type="button"
                disabled={busyAction}
                onClick={() => void handleRerunPipeline()}
                className="h-8 inline-flex items-center gap-1.5 px-3 rounded-md border border-[#CBD5E1] dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-[#F1F5F9] dark:hover:bg-slate-700 text-[#0F172A] dark:text-slate-200 font-semibold cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${busyAction ? "animate-spin" : ""}`} />
                Re-run 6-Agent AI
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="h-8 px-4 rounded-md bg-[#142B4A] hover:bg-[#1D3B63] text-white font-semibold cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
