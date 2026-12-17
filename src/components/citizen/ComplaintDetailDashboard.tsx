"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  GitMerge,
  Info,
  Layers,
  Mail,
  MapPin,
  MessageSquare,
  Paperclip,
  Printer,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { PolicyFlagBadge, PriorityBadge, StatusBadge } from "@/components/Badges";
import { InteractiveComplaintTimeline } from "@/components/citizen/InteractiveComplaintTimeline";
import { LANGUAGE_LABELS, type UI_COPY } from "@/lib/i18n";
import type {
  AgentRunRecord,
  AttachmentRecord,
  AuditEventRecord,
  DepartmentRecord,
  GrievanceRecord,
  IncidentRecord,
  InfoRequestRecord,
  MockNotificationRecord,
  MockWorkOrderRecord,
  SimilarCaseMatch,
} from "@/lib/types";

type CopyType = (typeof UI_COPY)["en"];

export interface TrackedCaseData {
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
  incidentMembers?: GrievanceRecord[];
  similarCases?: SimilarCaseMatch[];
  agentRuns?: AgentRunRecord[];
  workOrders?: MockWorkOrderRecord[];
  notifications?: MockNotificationRecord[];
}

interface ComplaintDetailDashboardProps {
  t: CopyType;
  trackedCase: TrackedCaseData;
  departments: DepartmentRecord[];
  infoResponseText: Record<string, string>;
  onChangeInfoResponse: (requestId: string, text: string) => void;
  onRespondInfo: (requestId: string) => Promise<void>;
  disputeReason: string;
  onChangeDisputeReason: (val: string) => void;
  disputeMsg: string | null;
  onDisputeOrReopen: (action: "CITIZEN_DISPUTE" | "CITIZEN_REOPEN") => Promise<void>;
  onSelectRelatedCase: (grievanceId: string) => void;
  onNotify: (type: "success" | "info" | "error", msg: string) => void;
}

export function ComplaintDetailSkeleton() {
  return (
    <div className="space-y-5 animate-pulse" aria-live="polite" aria-label="Loading complaint details">
      <div className="bg-white rounded-2xl border border-[#cde4d8] p-6 space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div className="space-y-2">
            <div className="h-3.5 w-36 rounded bg-[#e8f5ee]" />
            <div className="h-6 w-64 rounded bg-[#e8f5ee]" />
          </div>
          <div className="flex gap-2">
            <div className="h-6 w-20 rounded-full bg-[#e8f5ee]" />
            <div className="h-6 w-28 rounded-full bg-[#e8f5ee]" />
          </div>
        </div>
        <div className="h-16 w-full rounded-xl bg-[#f4f9f6]" />
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="h-14 rounded-xl bg-[#f4f9f6]" />
          <div className="h-14 rounded-xl bg-[#f4f9f6]" />
          <div className="h-14 rounded-xl bg-[#f4f9f6]" />
          <div className="h-14 rounded-xl bg-[#f4f9f6]" />
        </div>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 h-72 rounded-2xl bg-white border border-[#cde4d8]" />
        <div className="lg:col-span-5 h-72 rounded-2xl bg-white border border-[#cde4d8]" />
      </div>
    </div>
  );
}

export function ComplaintDetailDashboard({
  t,
  trackedCase,
  departments,
  infoResponseText,
  onChangeInfoResponse,
  onRespondInfo,
  disputeReason,
  onChangeDisputeReason,
  disputeMsg,
  onDisputeOrReopen,
  onSelectRelatedCase,
  onNotify,
}: ComplaintDetailDashboardProps) {
  const {
    grievance,
    departmentDemo,
    attachments,
    auditEvents,
    infoRequests,
    incident,
    incidentMembers = [],
    similarCases = [],
    agentRuns = [],
    workOrders = [],
    notifications = [],
  } = trackedCase;

  const [copied, setCopied] = useState(false);
  const [showFullComplaint, setShowFullComplaint] = useState(false);
  const [showAuditLog, setShowAuditLog] = useState(false);
  const [replyingId, setReplyingId] = useState<string | null>(null);
  const [submittingDispute, setSubmittingDispute] = useState(false);

  const deptMeta = useMemo(
    () => departments.find((d) => d.department_id === grievance.department_id),
    [departments, grievance.department_id]
  );

  const aiRoutingExplanation = useMemo(() => {
    const aiEvt = auditEvents.find((e) => e.action === "AI_TRIAGED_AND_ROUTED");
    if (aiEvt) return aiEvt.explanation;
    const policyRun = agentRuns.find((r) => r.agent_name === "POLICY_GATE_AGENT");
    if (policyRun) return `${policyRun.outcome}: ${policyRun.policy_rule}`;
    return `Category Master rule ${grievance.category_id} routes ${grievance.subcategory} issues to ${
      grievance.department_name ?? grievance.department_id
    }.`;
  }, [auditEvents, agentRuns, grievance]);

  const assignmentDate = useMemo(() => {
    const assignEvt = auditEvents.find((e) =>
      [
        "FORWARD_TO_OFFICER",
        "ACCEPT_CASE",
        "ASSIGN_OPERATOR_TEAM",
        "AI_TRIAGED_AND_ROUTED",
      ].includes(e.action)
    );
    if (assignEvt) {
      const d = new Date(assignEvt.created_at);
      return Number.isNaN(d.getTime()) ? assignEvt.created_at : d.toLocaleDateString();
    }
    return grievance.submission_date;
  }, [auditEvents, grievance.submission_date]);

  const recommendedNextAction = useMemo(() => {
    const openRequests = infoRequests.filter((ir) => ir.status === "OPEN");
    if (openRequests.length > 0) {
      return `Please respond to ${openRequests.length} open information request(s) below so the officer can proceed.`;
    }
    if (grievance.status === "Quarantined for Review") {
      return "Held for human officer verification; no citizen action needed right now.";
    }
    if (grievance.status === "Needs Info") {
      return "Additional location or issue details are needed; check Information Requests below.";
    }
    if (["Resolved", "Closed"].includes(grievance.status)) {
      return "Review the resolution summary. If the issue persists, you may Dispute or Request Reopening below.";
    }
    if (grievance.status === "Disputed" || grievance.status === "Reopened") {
      return "Escalated for Category Grievance Officer review.";
    }
    return `Currently handled by ${
      grievance.department_name ?? grievance.department_id
    } under a ${grievance.sla_days}-day SLA (${grievance.sla_risk_level} delay risk estimate).`;
  }, [grievance, infoRequests]);

  const citizenInboxMessages = notifications.filter(
    (n) => n.channel === "CITIZEN_INBOX_DEMO"
  );

  async function handleCopyId() {
    try {
      await navigator.clipboard.writeText(grievance.grievance_id);
      setCopied(true);
      onNotify("success", `Copied ${grievance.grievance_id} to clipboard.`);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      onNotify("error", "Clipboard access unavailable in this browser.");
    }
  }

  function handlePrintReceipt() {
    window.print();
  }

  const lastUpdatedFormatted = useMemo(() => {
    const d = new Date(grievance.updated_at);
    return Number.isNaN(d.getTime()) ? grievance.updated_at : d.toLocaleString();
  }, [grievance.updated_at]);

  return (
    <div className="space-y-6 animate-fade-slide-up">
      {/* Official Printable Receipt Header (only visible in Print / PDF export) */}
      <div className="print-only border-b-2 border-[#143d2b] pb-4 mb-4">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-bold text-[#102a1e]">
              SamadhanSetu — Citizen Grievance Tracking Receipt
            </h1>
            <p className="text-xs text-[#527061]">
              Nanded District Civic Grievance Redressal Portal (Hackathon Demo)
            </p>
          </div>
          <div className="text-right text-xs">
            <div className="font-mono font-bold text-base">{grievance.grievance_id}</div>
            <div>Printed: {new Date().toLocaleString()}</div>
          </div>
        </div>
      </div>

      {/* A & B: Complaint Overview + Status + Citizen Actions */}
      <section
        aria-label="Complaint Details"
        className="bg-white rounded-2xl border border-[#cde4d8] shadow-sm overflow-hidden"
      >
        {/* Top Forest Header Strip */}
        <div className="bg-gradient-to-r from-[#143d2b] via-[#194a34] to-[#1e573e] px-5 sm:px-6 py-5 text-white">
          <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2 text-xs text-emerald-100/90">
                <span className="font-mono font-bold bg-white/15 px-2.5 py-0.5 rounded-md border border-white/20 text-white">
                  {grievance.grievance_id}
                </span>
                <span>•</span>
                <span className="inline-flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
                  Submitted {grievance.submission_date}
                </span>
                {grievance.identity_hiding && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-400/20 border border-emerald-300/40 text-emerald-100 text-[11px] font-semibold">
                    <EyeOff className="w-3 h-3" aria-hidden="true" />
                    Identity Protected
                  </span>
                )}
              </div>
              <h3 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
                {grievance.subcategory}
              </h3>
              <p className="text-xs text-emerald-100/85">
                {grievance.category_id} • {grievance.category}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <PriorityBadge priority={grievance.priority} />
              <StatusBadge status={grievance.status} />
            </div>
          </div>
        </div>

        <div className="p-5 sm:p-6 space-y-5">
          {/* Action Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 pb-4 border-b border-[#e8f5ee] no-print">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowFullComplaint((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#f4f9f6] hover:bg-[#e8f5ee] border border-[#cde4d8] text-xs font-semibold text-[#143d2b] transition-colors cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {showFullComplaint ? t.hideFullComplaintBtn : t.viewFullComplaintBtn}
                </span>
              </button>

              <button
                type="button"
                onClick={handleCopyId}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#f4f9f6] hover:bg-[#e8f5ee] border border-[#cde4d8] text-xs font-semibold text-[#143d2b] transition-colors cursor-pointer"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                    <span>{t.copiedIdBtn}</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{t.copyIdBtn}</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handlePrintReceipt}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#143d2b] hover:bg-[#1b4d36] text-white text-xs font-semibold shadow-2xs transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <Printer className="w-3.5 h-3.5 hidden sm:inline" aria-hidden="true" />
                <span>{t.printReceiptBtn}</span>
              </button>
            </div>

            <div className="text-[11px] text-[#527061]">
              Last updated: <span className="font-semibold text-[#102a1e]">{lastUpdatedFormatted}</span>
            </div>
          </div>

          {/* Description */}
          <div className="rounded-xl bg-[#f8fcfa] border border-[#e0efe7] p-4 space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#527061]">
              Citizen Complaint Description
            </div>
            <p className="text-sm text-[#102a1e] leading-relaxed whitespace-pre-wrap">
              {grievance.complaint_text}
            </p>
          </div>

          {/* Key Metadata Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-xl bg-[#f4f9f6] border border-[#cde4d8] p-3.5">
              <div className="text-[11px] font-semibold text-[#527061] flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5 text-[#143d2b]" aria-hidden="true" />
                Assigned Department
              </div>
              <div className="text-xs sm:text-sm font-bold text-[#102a1e] mt-1">
                {grievance.department_name ?? grievance.department_id}
              </div>
            </div>

            <div className="rounded-xl bg-[#f4f9f6] border border-[#cde4d8] p-3.5">
              <div className="text-[11px] font-semibold text-[#527061] flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-[#143d2b]" aria-hidden="true" />
                Location
              </div>
              <div className="text-xs sm:text-sm font-bold text-[#102a1e] mt-1">
                {grievance.broad_location_locality}, {grievance.broad_location_taluka}
              </div>
            </div>

            <div className="rounded-xl bg-[#f4f9f6] border border-[#cde4d8] p-3.5">
              <div className="text-[11px] font-semibold text-[#527061] flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-[#143d2b]" aria-hidden="true" />
                Policy SLA &amp; Risk
              </div>
              <div className="text-xs sm:text-sm font-bold text-[#102a1e] mt-1">
                {grievance.sla_days} day(s) • {grievance.sla_risk_level} risk
              </div>
            </div>

            <div className="rounded-xl bg-[#f4f9f6] border border-[#cde4d8] p-3.5">
              <div className="text-[11px] font-semibold text-[#527061] flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-[#143d2b]" aria-hidden="true" />
                Language &amp; Category
              </div>
              <div className="text-xs sm:text-sm font-bold text-[#102a1e] mt-1 truncate">
                {LANGUAGE_LABELS[grievance.language] ?? grievance.language}
              </div>
            </div>
          </div>

          {/* Resolution / Quarantine / Dispute Callout when present */}
          {grievance.resolution_text && (
            <div className="rounded-xl bg-emerald-50 border border-emerald-300 p-4 flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-1">
                <div className="text-xs font-bold uppercase tracking-wide text-emerald-900">
                  Official Resolution Summary
                  {grievance.resolution_date ? ` (${grievance.resolution_date})` : ""}
                </div>
                <p className="text-sm text-emerald-950">{grievance.resolution_text}</p>
              </div>
            </div>
          )}

          {grievance.is_quarantined && (
            <div className="rounded-xl bg-rose-50 border border-rose-300 p-4 flex items-start gap-3 text-rose-950">
              <AlertTriangle className="w-5 h-5 text-rose-700 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <div className="text-xs font-bold uppercase tracking-wide">
                  Quarantined for Human Officer Verification
                </div>
                <p className="text-xs mt-0.5">
                  This record is held for officer review and was not silently deleted.
                </p>
              </div>
            </div>
          )}

          {/* Expandable Full Complaint & Attachments Drawer */}
          {showFullComplaint && (
            <div className="rounded-2xl bg-[#f4f9f6] border border-[#cde4d8] p-4 sm:p-5 space-y-4 animate-fade-slide-up">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold uppercase tracking-wider text-[#143d2b]">
                  {t.fullComplaintHeading}
                </h4>
                {grievance.trace_id && (
                  <span className="text-[11px] font-mono text-[#527061]">
                    Trace: {grievance.trace_id}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="bg-white rounded-xl p-3 border border-[#e0efe7]">
                  <div className="text-[#527061]">Data Origin</div>
                  <div className="font-semibold text-[#102a1e] mt-0.5">
                    {grievance.data_origin}
                  </div>
                </div>
                <div className="bg-white rounded-xl p-3 border border-[#e0efe7]">
                  <div className="text-[#527061]">Routing Mode</div>
                  <div className="font-semibold text-[#102a1e] mt-0.5">
                    {grievance.routing_mode.replace(/_/g, " ")}
                  </div>
                </div>
                <div className="bg-white rounded-xl p-3 border border-[#e0efe7]">
                  <div className="text-[#527061]">Recorded Citizen Feedback</div>
                  <div className="font-semibold text-[#102a1e] mt-0.5">
                    {grievance.citizen_feedback || "Not yet provided"}
                  </div>
                </div>
              </div>

              {attachments.length > 0 ? (
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-[#143d2b] flex items-center gap-1.5">
                    <Paperclip className="w-3.5 h-3.5" aria-hidden="true" />
                    Submitted Attachments ({attachments.length})
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {attachments.map((att) => (
                      <a
                        key={att.attachment_id}
                        href={`/api/attachments/${encodeURIComponent(att.attachment_id)}`}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-center justify-between gap-2 bg-white rounded-xl border border-[#cde4d8] px-3 py-2.5 text-xs hover:border-[#143d2b] transition-colors"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <FileText className="w-4 h-4 text-[#143d2b] shrink-0" aria-hidden="true" />
                          <span className="font-semibold text-[#102a1e] truncate">
                            {att.original_name}
                          </span>
                        </div>
                        <ExternalLink className="w-3.5 h-3.5 text-[#527061] shrink-0" aria-hidden="true" />
                      </a>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="text-xs text-[#527061]">No files attached to this complaint.</div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Main 2-Column Dashboard Grid: Timeline + AI Insights / Department */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Interactive 6-Step Progress Timeline */}
        <div className="lg:col-span-7 space-y-6">
          <InteractiveComplaintTimeline
            grievance={grievance}
            auditEvents={auditEvents}
            agentRuns={agentRuns}
            workOrders={workOrders}
            heading={t.timelineHeading}
          />

          {/* Citizen Inbox Messages */}
          {citizenInboxMessages.length > 0 && (
            <section className="bg-white rounded-2xl border border-[#cde4d8] p-5 shadow-sm space-y-3">
              <div className="text-xs font-bold uppercase tracking-wide text-[#143d2b] flex items-center gap-2">
                <MessageSquare className="w-4 h-4" aria-hidden="true" />
                {t.notificationsTitle}
              </div>
              <div className="space-y-2">
                {citizenInboxMessages.map((n) => (
                  <div
                    key={n.notification_id}
                    className="text-xs rounded-xl bg-[#f4f9f6] border border-[#cde4d8] px-3.5 py-2.5 text-[#102a1e]"
                  >
                    {n.message}
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Officer Info Requests */}
          {infoRequests.length > 0 && (
            <section className="bg-amber-50 border border-amber-300 rounded-2xl p-5 space-y-3 shadow-sm">
              <div className="text-sm font-bold text-amber-950 flex items-center gap-2">
                <Info className="w-4 h-4" aria-hidden="true" />
                {t.infoRequestsTitle}
              </div>
              {infoRequests.map((ir) => (
                <div
                  key={ir.request_id}
                  className="bg-white rounded-xl p-3.5 border border-amber-200 space-y-2.5"
                >
                  <div className="text-xs font-semibold text-[#102a1e]">
                    {ir.requested_by_name}: &ldquo;{ir.question}&rdquo;
                  </div>
                  {ir.status === "OPEN" ? (
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={infoResponseText[ir.request_id] ?? ""}
                        onChange={(e) => onChangeInfoResponse(ir.request_id, e.target.value)}
                        placeholder={t.replyPlaceholder}
                        className="flex-1 rounded-xl border border-[#cde4d8] bg-[#f8fcfa] px-3 py-2 text-xs focus:bg-white focus:border-[#143d2b] focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={replyingId === ir.request_id || !(infoResponseText[ir.request_id] ?? "").trim()}
                        onClick={async () => {
                          setReplyingId(ir.request_id);
                          try {
                            await onRespondInfo(ir.request_id);
                          } finally {
                            setReplyingId(null);
                          }
                        }}
                        className="px-4 py-2 rounded-xl bg-[#143d2b] hover:bg-[#1b4d36] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                      >
                        {replyingId === ir.request_id ? "Sending..." : t.sendReplyBtn}
                      </button>
                    </div>
                  ) : (
                    <div className="text-xs text-emerald-900 bg-emerald-50 rounded-lg px-3 py-2 border border-emerald-200">
                      Your reply: &ldquo;{ir.citizen_response}&rdquo;
                    </div>
                  )}
                </div>
              ))}
            </section>
          )}

          {/* Citizen Dispute / Reopen for Resolved or Closed Cases */}
          {["Resolved", "Closed"].includes(grievance.status) && (
            <section className="bg-white rounded-2xl border border-[#cde4d8] p-5 shadow-sm space-y-3 no-print">
              <div className="text-xs font-bold text-[#143d2b]">{t.disputeTitle}</div>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={disputeReason}
                  onChange={(e) => onChangeDisputeReason(e.target.value)}
                  placeholder={t.disputePlaceholder}
                  className="flex-1 rounded-xl border border-[#cde4d8] bg-[#f8fcfa] px-3.5 py-2 text-xs focus:bg-white focus:border-[#143d2b] focus:outline-none"
                />
                <button
                  type="button"
                  disabled={!disputeReason.trim() || submittingDispute}
                  onClick={async () => {
                    setSubmittingDispute(true);
                    try {
                      await onDisputeOrReopen("CITIZEN_DISPUTE");
                    } finally {
                      setSubmittingDispute(false);
                    }
                  }}
                  className="px-3.5 py-2 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                >
                  {t.disputeBtn}
                </button>
                <button
                  type="button"
                  disabled={!disputeReason.trim() || submittingDispute}
                  onClick={async () => {
                    setSubmittingDispute(true);
                    try {
                      await onDisputeOrReopen("CITIZEN_REOPEN");
                    } finally {
                      setSubmittingDispute(false);
                    }
                  }}
                  className="px-3.5 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                >
                  {t.reopenBtn}
                </button>
              </div>
              {disputeMsg && (
                <div className="text-xs text-[#143d2b] font-semibold bg-[#e8f5ee] border border-[#cde4d8] rounded-lg px-3 py-2">
                  {disputeMsg}
                </div>
              )}
            </section>
          )}
        </div>

        {/* Right Column: AI Insights Card + Department Card + Full Audit Log */}
        <div className="lg:col-span-5 space-y-6">
          {/* AI-Powered Complaint Insights Card */}
          <section
            aria-label={t.aiInsightsHeading}
            className="bg-white rounded-2xl border border-[#cde4d8] shadow-sm overflow-hidden"
          >
            <div className="bg-[#f4f9f6] border-b border-[#cde4d8] px-5 py-3.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-bold text-sm text-[#143d2b]">
                <Sparkles className="w-4 h-4 text-emerald-700" aria-hidden="true" />
                <span>{t.aiInsightsHeading}</span>
              </div>
              <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-white border border-[#cde4d8] text-[#143d2b]">
                {Math.round((grievance.ai_confidence ?? 0.85) * 100)}% confidence
              </span>
            </div>

            <div className="p-5 space-y-4 text-xs">
              {/* AI Summary */}
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#527061]">
                  AI Structured Summary
                </div>
                <p className="mt-1 text-sm font-medium text-[#102a1e] leading-relaxed">
                  {grievance.ai_summary ||
                    `${grievance.subcategory} reported in ${grievance.broad_location_locality}, ${grievance.broad_location_taluka}.`}
                </p>
              </div>

              {/* Why Assigned */}
              <div className="rounded-xl bg-[#f8fcfa] border border-[#e0efe7] p-3 space-y-1">
                <div className="font-bold text-[#143d2b]">Why This Department Was Assigned</div>
                <p className="text-[#2f4f3f] leading-relaxed">{aiRoutingExplanation}</p>
              </div>

              {/* Priority & SLA Risk Estimate */}
              <div className="rounded-xl bg-[#f8fcfa] border border-[#e0efe7] p-3 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[#143d2b] inline-flex items-center gap-1.5">
                    <Activity className="w-3.5 h-3.5" aria-hidden="true" />
                    Priority &amp; SLA Risk Estimate
                  </span>
                  <PriorityBadge priority={grievance.priority} />
                </div>
                <div className="text-[#2f4f3f]">
                  Estimated delay risk: <strong>{grievance.sla_risk_level}</strong> (score{" "}
                  {Math.round((grievance.sla_risk_score ?? 0.1) * 100)}%, {grievance.sla_days}-day SLA)
                </div>
                {grievance.sla_risk_factors.length > 0 && (
                  <ul className="list-disc pl-4 text-[11px] text-[#527061] space-y-0.5">
                    {grievance.sla_risk_factors.slice(0, 3).map((f, i) => (
                      <li key={i}>{f}</li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Related / Duplicate Complaints */}
              {(incident || similarCases.length > 0) && (
                <div className="rounded-xl bg-[#f8fcfa] border border-[#e0efe7] p-3 space-y-2">
                  <div className="font-bold text-[#143d2b] inline-flex items-center gap-1.5">
                    <GitMerge className="w-3.5 h-3.5" aria-hidden="true" />
                    Related &amp; Clustered Complaints
                  </div>
                  {incident && (
                    <div className="rounded-lg bg-[#e8f5ee] border border-[#cde4d8] px-3 py-2 text-[#143d2b]">
                      Linked Incident Cluster: <strong>{incident.incident_id}</strong> (
                      {incident.complaint_count} related report(s) in {incident.locality})
                      {incidentMembers.length > 0 && (
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {incidentMembers.slice(0, 4).map((m) => (
                            <button
                              key={m.grievance_id}
                              type="button"
                              onClick={() => onSelectRelatedCase(m.grievance_id)}
                              className="px-2 py-0.5 rounded bg-white border border-[#cde4d8] font-mono text-[11px] font-semibold hover:bg-[#f4f9f6] cursor-pointer"
                            >
                              {m.grievance_id}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {similarCases.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-[11px] text-[#527061]">
                        Similar historical cases ({similarCases.length}):
                      </div>
                      {similarCases.slice(0, 3).map((sc) => (
                        <button
                          key={sc.grievance_id}
                          type="button"
                          onClick={() => onSelectRelatedCase(sc.grievance_id)}
                          className="w-full text-left rounded-lg bg-white border border-[#e0efe7] hover:border-[#143d2b] px-2.5 py-2 transition-colors cursor-pointer"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono font-bold text-[#143d2b]">
                              {sc.grievance_id}
                            </span>
                            <span className="text-[10px] font-semibold text-[#527061]">
                              {Math.round(sc.similarityScore * 100)}% match • {sc.status}
                            </span>
                          </div>
                          <div className="text-[11px] text-[#2f4f3f] truncate mt-0.5">
                            {sc.similarityReason}
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Recommended Next Action */}
              <div className="rounded-xl bg-[#e8f5ee]/70 border border-[#cde4d8] p-3 space-y-1">
                <div className="font-bold text-[#143d2b] inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  Recommended Next Step
                </div>
                <p className="text-[#102a1e] leading-relaxed">{recommendedNextAction}</p>
              </div>

              {grievance.policy_flags.length > 0 && (
                <div className="flex flex-wrap gap-1 pt-1">
                  {grievance.policy_flags.map((flag) => (
                    <PolicyFlagBadge key={flag} flag={flag} />
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* Department Information Card */}
          <section
            aria-label={t.deptInfoHeading}
            className="bg-white rounded-2xl border border-[#cde4d8] p-5 shadow-sm space-y-3.5"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#e8f5ee] border border-[#cde4d8] flex items-center justify-center text-[#143d2b] shrink-0">
                  <Building2 className="w-5 h-5" aria-hidden="true" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-[#102a1e]">{t.deptInfoHeading}</h3>
                  <div className="text-xs font-semibold text-[#143d2b] mt-0.5">
                    {grievance.department_name ?? grievance.department_id}
                  </div>
                </div>
              </div>
              <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded bg-[#f4f9f6] border border-[#cde4d8] text-[#143d2b]">
                {grievance.department_id}
              </span>
            </div>

            {deptMeta?.service_scope && (
              <p className="text-xs text-[#2f4f3f] leading-relaxed">{deptMeta.service_scope}</p>
            )}

            <div className="space-y-2 text-xs bg-[#f8fcfa] rounded-xl border border-[#e0efe7] p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#527061]">Assignment Date</span>
                <span className="font-semibold text-[#102a1e]">{assignmentDate}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#527061]">Current Status</span>
                <StatusBadge status={grievance.status} />
              </div>
              {grievance.assigned_team && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#527061]">Assigned Team / Unit</span>
                  <span className="font-semibold text-[#102a1e]">{grievance.assigned_team}</span>
                </div>
              )}
              {departmentDemo?.contact_email_demo && (
                <div className="pt-1.5 border-t border-[#e0efe7] space-y-1">
                  <div className="text-[11px] font-semibold text-[#527061] flex items-center gap-1">
                    <Mail className="w-3 h-3" aria-hidden="true" />
                    Synthetic Demo Channel (No real email sent)
                  </div>
                  <div className="font-mono text-[11px] text-[#143d2b] break-all">
                    {departmentDemo.contact_email_demo}
                  </div>
                </div>
              )}
            </div>

            <Link
              href={`/departments/${encodeURIComponent(grievance.department_id)}`}
              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#f4f9f6] hover:bg-[#e8f5ee] border border-[#cde4d8] text-xs font-semibold text-[#143d2b] transition-colors no-print"
            >
              <span>Open Department Directory Page</span>
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            </Link>
          </section>

          {/* Collapsible Raw Audit Log */}
          <section className="bg-white rounded-2xl border border-[#cde4d8] p-5 shadow-sm">
            <button
              type="button"
              onClick={() => setShowAuditLog((v) => !v)}
              aria-expanded={showAuditLog}
              className="w-full flex items-center justify-between text-xs font-bold uppercase tracking-wide text-[#143d2b] cursor-pointer"
            >
              <span>
                {t.auditTimelineTitle} ({auditEvents.length})
              </span>
              {showAuditLog ? (
                <ChevronUp className="w-4 h-4" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-4 h-4" aria-hidden="true" />
              )}
            </button>

            {showAuditLog && (
              <div className="mt-4 space-y-3 animate-fade-slide-up">
                {auditEvents.map((ev) => (
                  <div
                    key={ev.event_id}
                    className="text-xs border-l-2 border-[#1b4d36] pl-3 py-0.5 space-y-0.5"
                  >
                    <div className="font-semibold text-[#102a1e]">
                      {ev.action.replace(/_/g, " ")}{" "}
                      <span className="text-[#527061] font-normal">
                        • {ev.actor_name} ({new Date(ev.created_at).toLocaleString()})
                      </span>
                    </div>
                    <div className="text-[#2f4f3f]">{ev.explanation}</div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

