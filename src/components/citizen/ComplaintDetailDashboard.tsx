"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { WorkPhotoDocumentation } from "@/components/shared/WorkPhotoDocumentation";
import {
  Activity,
  AlertTriangle,
  BellRing,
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
  Share2,
  ShieldCheck,
  Sparkles,
  Star,
} from "lucide-react";
import { PolicyFlagBadge, PriorityBadge, StatusBadge } from "@/components/Badges";
import { InteractiveComplaintTimeline } from "@/components/citizen/InteractiveComplaintTimeline";
import { TrackQrCode, buildTrackUrl } from "@/components/citizen/TrackQrCode";
import { LANGUAGE_LABELS, type LangCode, type UI_COPY } from "@/lib/i18n";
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
  linkedTasksSummary?: {
    tasks: Array<{
      task_id: string;
      task_code: string;
      title: string;
      department_name: string;
      status: string;
      is_required: boolean;
      due_date: string | null;
      completed_at: string | null;
      dependsOnCodes: string[];
    }>;
    requiredTotal: number;
    requiredCompleted: number;
    progressPercent: number;
  };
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
  onRefresh?: () => void;
  refreshing?: boolean;
  lang?: LangCode;
  autoSync?: boolean;
  onToggleAutoSync?: () => void;
  lastSyncedAt?: string | null;
  onSendReminder?: (note: string) => Promise<{ ok: boolean; error?: string }>;
  onSubmitFeedback?: (rating: number, comment: string) => Promise<{ ok: boolean; error?: string }>;
  onNotify: (type: "success" | "info" | "error", msg: string) => void;
  isAuthenticated?: boolean;
}

export function ComplaintDetailSkeleton() {
  return (
    <div className="space-y-5 animate-pulse" aria-live="polite" aria-label="Loading complaint details">
      <div className="bg-[#FFFDFB] rounded-lg border border-[#E9DDD0] p-6 space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div className="space-y-2">
            <div className="h-3.5 w-36 rounded bg-[#F7ECDF]" />
            <div className="h-6 w-64 rounded bg-[#F7ECDF]" />
          </div>
          <div className="flex gap-2">
            <div className="h-6 w-20 rounded-md bg-[#F7ECDF]" />
            <div className="h-6 w-28 rounded-md bg-[#F7ECDF]" />
          </div>
        </div>
        <div className="h-16 w-full rounded-lg bg-[#FBF4EC]" />
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="h-14 rounded-lg bg-[#FBF4EC]" />
          <div className="h-14 rounded-lg bg-[#FBF4EC]" />
          <div className="h-14 rounded-lg bg-[#FBF4EC]" />
          <div className="h-14 rounded-lg bg-[#FBF4EC]" />
        </div>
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
  onRefresh,
  refreshing = false,
  lang = "en",
  autoSync = false,
  onToggleAutoSync,
  lastSyncedAt = null,
  onSendReminder,
  onSubmitFeedback,
  onNotify,
  isAuthenticated = true,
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
  const [linkCopied, setLinkCopied] = useState(false);
  const [showAuditLog, setShowAuditLog] = useState(false);
  const [replyingId, setReplyingId] = useState<string | null>(null);
  const [submittingDispute, setSubmittingDispute] = useState(false);
  const [reminderNote, setReminderNote] = useState("");
  const [sendingReminder, setSendingReminder] = useState(false);
  const [reminderMsg, setReminderMsg] = useState<string | null>(null);
  const [feedbackRating, setFeedbackRating] = useState(5);
  const [feedbackComment, setFeedbackComment] = useState("");
  const [submittingFeedback, setSubmittingFeedback] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);
  const [imageDetections, setImageDetections] = useState<
    Array<{
      detection_id: string;
      image_id: string;
      issue_name: string;
      mapped_department_id: string | null;
      mapped_department_name: string;
      description: string;
      severity: string;
      confidence: number;
      recommended_action: string;
      requires_human_review: boolean;
      linked_task_id: string | null;
    }>
  >([]);

  useEffect(() => {
    let active = true;
    if (!isAuthenticated || !grievance.grievance_id) return;
    fetch(`/api/complaints/${encodeURIComponent(grievance.grievance_id)}/detections`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (active && data?.ok && Array.isArray(data.detections)) {
          setImageDetections(data.detections);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isAuthenticated, grievance.grievance_id]);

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

  async function handleCopyTrackLink() {
    try {
      const url = buildTrackUrl(grievance.grievance_id);
      await navigator.clipboard.writeText(url);
      setLinkCopied(true);
      onNotify("success", `Tracking link copied for ${grievance.grievance_id}.`);
      setTimeout(() => setLinkCopied(false), 2200);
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
      <div className="print-only border-b-2 border-[#C24A18] pb-4 mb-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-[#15110E]">
              SamadhanSetu — Citizen Grievance Tracking Receipt
            </h1>
            <p className="text-xs text-[#6B615A]">
              Nanded District Civic Grievance Redressal Portal
            </p>
            <div className="mt-1 text-xs">
              <span className="font-mono font-bold text-base">{grievance.grievance_id}</span>
              <span className="ml-3 text-[#6B615A]">Printed: {new Date().toLocaleString()}</span>
            </div>
          </div>
          <TrackQrCode grievanceId={grievance.grievance_id} size={72} />
        </div>
      </div>

      <section
        aria-label="Complaint Details"
        className="bg-[#FFFDFB] rounded-lg border border-[#E9DDD0] shadow-2xs overflow-hidden"
      >
        <div className="bg-[#C24A18] px-5 sm:px-6 py-5 text-white">
          <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2 text-xs text-white/90">
                <span className="font-mono font-bold bg-[#FFFDFB]/15 px-2.5 py-0.5 rounded border border-white/20 text-white">
                  {grievance.grievance_id}
                </span>
                <span>•</span>
                <span className="inline-flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
                  Submitted {grievance.submission_date}
                </span>
                {grievance.identity_hiding && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white/15 border border-white/30 text-white text-[11px] font-semibold">
                    <EyeOff className="w-3 h-3" aria-hidden="true" />
                    Identity Protected
                  </span>
                )}
              </div>
              <h3 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
                {grievance.subcategory}
              </h3>
              <p className="text-xs text-white/85">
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
          <div className="flex flex-wrap items-center justify-between gap-2.5 pb-4 border-b border-[#EFE5DA] no-print">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleCopyId}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#FDF8F3] hover:bg-[#F7ECDF] border border-[#E9DDD0] text-xs font-semibold text-[#C24A18] transition-colors cursor-pointer"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#2F6B4F]" aria-hidden="true" />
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
                onClick={handleCopyTrackLink}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#FDF8F3] hover:bg-[#F7ECDF] border border-[#E9DDD0] text-xs font-semibold text-[#C24A18] transition-colors cursor-pointer"
              >
                {linkCopied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#2F6B4F]" aria-hidden="true" />
                    <span>Link Copied</span>
                  </>
                ) : (
                  <>
                    <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Copy Track Link</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handlePrintReceipt}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#C24A18] hover:bg-[#A63D12] text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <Printer className="w-3.5 h-3.5 hidden sm:inline" aria-hidden="true" />
                <span>{t.printReceiptBtn}</span>
              </button>
            </div>

            <div className="text-[11px] text-[#6B615A]">
              Last updated: <span className="font-semibold text-[#15110E]">{lastUpdatedFormatted}</span>
            </div>
          </div>

          <div className="rounded-lg bg-[#FDF8F3] border border-[#E9DDD0] p-4 space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#6B615A]">
              Citizen Complaint Description
            </div>
            <p className="text-sm text-[#15110E] leading-relaxed whitespace-pre-wrap">
              {grievance.complaint_text}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-lg bg-[#FDF8F3] border border-[#E9DDD0] p-3.5">
              <div className="text-[11px] font-semibold text-[#6B615A] flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5 text-[#C24A18]" aria-hidden="true" />
                Assigned Department
              </div>
              <div className="text-xs sm:text-sm font-bold text-[#15110E] mt-1">
                {grievance.department_name ?? grievance.department_id}
              </div>
            </div>

            <div className="rounded-lg bg-[#FDF8F3] border border-[#E9DDD0] p-3.5">
              <div className="text-[11px] font-semibold text-[#6B615A] flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-[#C24A18]" aria-hidden="true" />
                Location
              </div>
              <div className="text-xs sm:text-sm font-bold text-[#15110E] mt-1">
                {grievance.broad_location_locality}, {grievance.broad_location_taluka}
              </div>
            </div>

            <div className="rounded-lg bg-[#FDF8F3] border border-[#E9DDD0] p-3.5">
              <div className="text-[11px] font-semibold text-[#6B615A] flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-[#2F6B4F]" aria-hidden="true" />
                Policy SLA &amp; Risk
              </div>
              <div className="text-xs sm:text-sm font-bold text-[#15110E] mt-1">
                {grievance.sla_days} day(s) • {grievance.sla_risk_level} risk
              </div>
            </div>

            <div className="rounded-lg bg-[#FDF8F3] border border-[#E9DDD0] p-3.5">
              <div className="text-[11px] font-semibold text-[#6B615A] flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-[#C24A18]" aria-hidden="true" />
                Language &amp; Category
              </div>
              <div className="text-xs sm:text-sm font-bold text-[#15110E] mt-1 truncate">
                {LANGUAGE_LABELS[grievance.language] ?? grievance.language}
              </div>
            </div>
          </div>

          {grievance.resolution_text && (
            <div className="rounded-lg bg-[#E3EFE6] border border-[#CBE0D1] p-4 flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-[#2F6B4F] shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-1">
                <div className="text-xs font-bold uppercase tracking-wide text-[#2F6B4F]">
                  Official Resolution Summary
                  {grievance.resolution_date ? ` (${grievance.resolution_date})` : ""}
                </div>
                <p className="text-sm text-[#15110E]">{grievance.resolution_text}</p>
              </div>
            </div>
          )}

          {grievance.is_quarantined && (
            <div className="rounded-lg bg-rose-50 border border-rose-200 p-4 flex items-start gap-3 text-rose-950">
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

          {attachments.length > 0 && (
            <div className="rounded-lg bg-[#FDF8F3] border border-[#E9DDD0] p-4 space-y-2.5">
              <div className="text-xs font-semibold text-[#C24A18] flex items-center gap-1.5">
                <Paperclip className="w-3.5 h-3.5" aria-hidden="true" />
                Submitted Attachments ({attachments.length})
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {attachments.map((att) => {
                  const isImage = att.mime_type.startsWith("image/");
                  return (
                    <a
                      key={att.attachment_id}
                      href={`/api/attachments/${encodeURIComponent(att.attachment_id)}`}
                      target="_blank"
                      rel="noreferrer"
                      className="flex flex-col gap-2 bg-[#FFFDFB] rounded-lg border border-[#E9DDD0] p-2.5 text-xs hover:border-[#C24A18] transition-colors"
                    >
                      {isImage && isAuthenticated && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={`/api/attachments/${encodeURIComponent(att.attachment_id)}`}
                          alt={att.original_name}
                          className="w-full h-32 object-cover rounded-md border border-[#EFE5DA] bg-[#FDF8F3]"
                        />
                      )}
                      <div className="flex items-center justify-between gap-2 px-1">
                        <div className="flex items-center gap-2 min-w-0">
                          <FileText className="w-4 h-4 text-[#C24A18] shrink-0" aria-hidden="true" />
                          <span className="font-semibold text-[#15110E] truncate">
                            {att.original_name}
                          </span>
                        </div>
                        <ExternalLink className="w-3.5 h-3.5 text-[#6B615A] shrink-0" aria-hidden="true" />
                      </div>
                    </a>
                  );
                })}
              </div>
            </div>
          )}

          {imageDetections.length > 0 && (
            <div className="rounded-lg bg-[#FFFDFB] border border-[#E9DDD0] p-4 space-y-2.5">
              <div className="text-xs font-semibold text-[#C24A18] flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                AI Image Detections ({imageDetections.length})
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {imageDetections.map((det) => (
                  <div
                    key={det.detection_id}
                    className="rounded-md border border-[#EFE5DA] bg-[#FDF8F3] p-3 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-[#15110E]">{det.issue_name}</span>
                      <span className="px-1.5 py-0.5 rounded bg-white border border-[#E9DDD0] text-[10px] font-bold">
                        {det.severity}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#4A423B]">{det.description}</p>
                    <div className="text-[11px] text-[#6B615A]">
                      {det.mapped_department_name} ({det.mapped_department_id}) • {Math.round(det.confidence * 100)}% confidence
                      {det.linked_task_id ? ` • Task ${det.linked_task_id}` : ""}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-6">
          {trackedCase.linkedTasksSummary && trackedCase.linkedTasksSummary.tasks.length > 0 && (
            <section className="bg-[#FFFDFB] rounded-lg border border-[#E9DDD0] p-5 shadow-2xs space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-bold uppercase tracking-wide text-[#142B49] flex items-center gap-2">
                  <Layers className="w-4 h-4 text-[#C24A18]" aria-hidden="true" />
                  Multi-Department Repair Progress
                </div>
                <span className="text-xs font-mono font-bold text-[#2F6B4F]">
                  {trackedCase.linkedTasksSummary.requiredCompleted}/{trackedCase.linkedTasksSummary.requiredTotal} Complete ({trackedCase.linkedTasksSummary.progressPercent}%)
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-[#F7ECDF] overflow-hidden">
                <div
                  className="h-full bg-[#2F6B4F] transition-all"
                  style={{ width: `${trackedCase.linkedTasksSummary.progressPercent}%` }}
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {trackedCase.linkedTasksSummary.tasks.map((lt) => (
                  <div
                    key={lt.task_id}
                    className="rounded-lg border border-[#EFE5DA] bg-[#FDF8F3] p-3 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-bold text-[#15110E]">{lt.task_code}</span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                          lt.status === "COMPLETED"
                            ? "bg-[#E3EFE6] text-[#2F6B4F] border-[#CBE0D1]"
                            : lt.status === "BLOCKED"
                              ? "bg-slate-100 text-slate-700 border-slate-300"
                              : "bg-amber-50 text-amber-800 border-amber-200"
                        }`}
                      >
                        {lt.status}
                      </span>
                    </div>
                    <div className="font-semibold text-[#15110E]">{lt.title}</div>
                    <div className="text-[11px] text-[#6B615A]">{lt.department_name}</div>
                    {lt.dependsOnCodes.length > 0 && lt.status === "BLOCKED" && (
                      <div className="text-[10.5px] text-amber-800">
                        Waiting for: {lt.dependsOnCodes.join(", ")}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}

          <InteractiveComplaintTimeline
            grievance={grievance}
            auditEvents={auditEvents}
            agentRuns={agentRuns}
            workOrders={workOrders}
            heading={t.timelineHeading}
            lang={lang}
            onRefresh={onRefresh}
            refreshing={refreshing}
            autoSync={autoSync}
            onToggleAutoSync={onToggleAutoSync}
            lastSyncedAt={lastSyncedAt}
          />

          {citizenInboxMessages.length > 0 && (
            <section className="bg-[#FFFDFB] rounded-lg border border-[#E9DDD0] p-5 shadow-2xs space-y-3">
              <div className="text-xs font-bold uppercase tracking-wide text-[#C24A18] flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-[#C24A18]" aria-hidden="true" />
                {t.notificationsTitle}
              </div>
              <div className="space-y-2">
                {citizenInboxMessages.map((n) => (
                  <div
                    key={n.notification_id}
                    className="text-xs rounded-lg bg-[#FDF8F3] border border-[#E9DDD0] px-3.5 py-2.5 text-[#15110E]"
                  >
                    {n.message}
                  </div>
                ))}
              </div>
            </section>
          )}

          {infoRequests.length > 0 && (
            <section className="bg-amber-50 border border-amber-200 rounded-lg p-5 space-y-3 shadow-2xs">
              <div className="text-sm font-bold text-amber-950 flex items-center gap-2">
                <Info className="w-4 h-4" aria-hidden="true" />
                {t.infoRequestsTitle}
              </div>
              {infoRequests.map((ir) => (
                <div
                  key={ir.request_id}
                  className="bg-[#FFFDFB] rounded-lg p-3.5 border border-amber-200 space-y-2.5"
                >
                  <div className="text-xs font-semibold text-[#15110E]">
                    {ir.requested_by_name}: &ldquo;{ir.question}&rdquo;
                  </div>
                  {ir.status === "OPEN" ? (
                    isAuthenticated ? (
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          value={infoResponseText[ir.request_id] ?? ""}
                          onChange={(e) => onChangeInfoResponse(ir.request_id, e.target.value)}
                          placeholder={t.replyPlaceholder}
                          className="flex-1 rounded-lg border border-[#E9DDD0] bg-[#FDF8F3] px-3 py-2 text-xs focus:bg-[#FFFDFB] focus:border-[#C24A18] focus:outline-none"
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
                          className="px-4 py-2 rounded-lg bg-[#C24A18] hover:bg-[#A63D12] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                        >
                          {replyingId === ir.request_id ? "Sending..." : t.sendReplyBtn}
                        </button>
                      </div>
                    ) : (
                      <div className="text-xs text-[#6B615A] bg-[#FDF8F3] rounded-md px-3 py-2 border border-[#E9DDD0]">
                        Sign in with the submitting citizen account to send a reply to this officer request.
                      </div>
                    )
                  ) : (
                    <div className="text-xs text-[#2F6B4F] bg-[#E3EFE6] rounded-md px-3 py-2 border border-[#CBE0D1]">
                      Your reply: &ldquo;{ir.citizen_response}&rdquo;
                    </div>
                  )}
                </div>
              ))}
            </section>
          )}

          {!["Resolved", "Closed", "Quarantined for Review"].includes(grievance.status) &&
            isAuthenticated &&
            onSendReminder && (
              <section className="bg-[#FFFDFB] rounded-lg border border-[#E9DDD0] p-5 shadow-2xs space-y-3 no-print">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-bold text-[#C24A18] inline-flex items-center gap-1.5">
                    <BellRing className="w-4 h-4" aria-hidden="true" />
                    <span>Follow Up / Status Reminder</span>
                  </div>
                  <span className="text-[11px] text-[#6B615A]">Logged directly in department desk</span>
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={reminderNote}
                    onChange={(e) => setReminderNote(e.target.value)}
                    placeholder="Optional note for department officer (e.g., Issue still pending inspection)..."
                    className="flex-1 rounded-lg border border-[#E9DDD0] bg-[#FDF8F3] px-3.5 py-2 text-xs focus:bg-[#FFFDFB] focus:border-[#C24A18] focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={sendingReminder}
                    onClick={async () => {
                      setSendingReminder(true);
                      setReminderMsg(null);
                      try {
                        const res = await onSendReminder(reminderNote);
                        if (res.ok) {
                          setReminderNote("");
                          setReminderMsg("Status reminder sent and logged for the assigned department.");
                        } else if (res.error) {
                          setReminderMsg(res.error);
                        }
                      } finally {
                        setSendingReminder(false);
                      }
                    }}
                    className="px-4 py-2 rounded-lg bg-[#C24A18] hover:bg-[#A63D12] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer shrink-0"
                  >
                    {sendingReminder ? "Sending..." : "Send Status Reminder"}
                  </button>
                </div>
                {reminderMsg && (
                  <div className="text-xs text-[#2B2420] font-medium bg-[#FDF8F3] border border-[#E9DDD0] rounded-lg px-3 py-2">
                    {reminderMsg}
                  </div>
                )}
              </section>
            )}

          {["Resolved", "Closed"].includes(grievance.status) && (
            <section className="bg-[#FFFDFB] rounded-lg border border-[#E9DDD0] p-5 shadow-2xs space-y-3 no-print">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-bold text-[#2F6B4F] inline-flex items-center gap-1.5">
                  <Star className="w-4 h-4 fill-amber-400 text-amber-500" aria-hidden="true" />
                  <span>Citizen Satisfaction Rating &amp; Feedback</span>
                </div>
                {grievance.citizen_feedback && grievance.citizen_feedback !== "Not yet provided" && (
                  <span className="px-2.5 py-0.5 rounded-md bg-[#E3EFE6] border border-[#CBE0D1] text-[11px] font-semibold text-[#2F6B4F]">
                    Recorded: {grievance.citizen_feedback}
                  </span>
                )}
              </div>

              {isAuthenticated && onSubmitFeedback && (
                <div className="space-y-2.5">
                  <div className="flex items-center gap-1.5">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        key={star}
                        type="button"
                        onClick={() => setFeedbackRating(star)}
                        aria-label={`Rate ${star} out of 5 stars`}
                        className="p-1 rounded hover:bg-[#F7ECDF] transition-colors cursor-pointer"
                      >
                        <Star
                          className={`w-5 h-5 ${
                            star <= feedbackRating
                              ? "fill-amber-400 text-amber-500"
                              : "text-[#D5C3B0]"
                          }`}
                        />
                      </button>
                    ))}
                    <span className="ml-2 text-xs font-semibold text-[#15110E]">
                      {feedbackRating}/5 Stars
                    </span>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={feedbackComment}
                      onChange={(e) => setFeedbackComment(e.target.value)}
                      placeholder="Share your feedback on resolution quality (optional)..."
                      className="flex-1 rounded-lg border border-[#E9DDD0] bg-[#FDF8F3] px-3.5 py-2 text-xs focus:bg-[#FFFDFB] focus:border-[#2F6B4F] focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={submittingFeedback}
                      onClick={async () => {
                        setSubmittingFeedback(true);
                        setFeedbackMsg(null);
                        try {
                          const res = await onSubmitFeedback(feedbackRating, feedbackComment);
                          if (res.ok) {
                            setFeedbackComment("");
                            setFeedbackMsg("Thank you! Your satisfaction rating has been saved.");
                          } else if (res.error) {
                            setFeedbackMsg(res.error);
                          }
                        } finally {
                          setSubmittingFeedback(false);
                        }
                      }}
                      className="px-4 py-2 rounded-lg bg-[#2F6B4F] hover:bg-[#24533D] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer shrink-0"
                    >
                      {submittingFeedback ? "Saving..." : "Submit Rating"}
                    </button>
                  </div>
                  {feedbackMsg && (
                    <div className="text-xs text-[#2F6B4F] font-semibold bg-[#E3EFE6] border border-[#CBE0D1] rounded-lg px-3 py-2">
                      {feedbackMsg}
                    </div>
                  )}
                </div>
              )}
            </section>
          )}

          {isAuthenticated && (
            <div className="no-print">
              <WorkPhotoDocumentation
                grievanceId={grievance.grievance_id}
                mode="CITIZEN"
                onUpdated={onRefresh}
                onRequestDispute={() => {
                  const el = document.getElementById("citizen-dispute-section");
                  el?.scrollIntoView({ behavior: "smooth", block: "center" });
                }}
              />
            </div>
          )}

          {["Resolved", "Closed"].includes(grievance.status) && isAuthenticated && (
            <section id="citizen-dispute-section" className="bg-[#FFFDFB] rounded-lg border border-[#E9DDD0] p-5 shadow-2xs space-y-3 no-print">
              <div className="text-xs font-bold text-[#C24A18]">{t.disputeTitle}</div>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={disputeReason}
                  onChange={(e) => onChangeDisputeReason(e.target.value)}
                  placeholder={t.disputePlaceholder}
                  className="flex-1 rounded-lg border border-[#E9DDD0] bg-[#FDF8F3] px-3.5 py-2 text-xs focus:bg-[#FFFDFB] focus:border-[#C24A18] focus:outline-none"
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
                  className="px-3.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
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
                  className="px-3.5 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                >
                  {t.reopenBtn}
                </button>
              </div>
              {disputeMsg && (
                <div className="text-xs text-[#C24A18] font-semibold bg-[#FCEEE5] border border-[#E8D7C3] rounded-lg px-3 py-2">
                  {disputeMsg}
                </div>
              )}
            </section>
          )}
        </div>

        <div className="lg:col-span-5 space-y-6">
          <section
            aria-label={t.aiInsightsHeading}
            className="bg-[#FFFDFB] rounded-lg border border-[#E9DDD0] shadow-2xs overflow-hidden"
          >
            <div className="bg-[#FDF8F3] border-b border-[#E9DDD0] px-5 py-3.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-bold text-sm text-[#C24A18]">
                <Sparkles className="w-4 h-4 text-[#C24A18]" aria-hidden="true" />
                <span>{t.aiInsightsHeading}</span>
              </div>
              <span className="text-[11px] font-bold px-2.5 py-0.5 rounded bg-[#FFFDFB] border border-[#E9DDD0] text-[#C24A18]">
                {Math.round((grievance.ai_confidence ?? 0.85) * 100)}% confidence
              </span>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#6B615A]">
                  AI Structured Summary
                </div>
                <p className="mt-1 text-sm font-medium text-[#15110E] leading-relaxed">
                  {grievance.ai_summary ||
                    `${grievance.subcategory} reported in ${grievance.broad_location_locality}, ${grievance.broad_location_taluka}.`}
                </p>
              </div>

              <div className="rounded-lg bg-[#FDF8F3] border border-[#E9DDD0] p-3 space-y-1">
                <div className="font-bold text-[#C24A18]">Why This Department Was Assigned</div>
                <p className="text-[#2B2420] leading-relaxed">{aiRoutingExplanation}</p>
              </div>

              <div className="rounded-lg bg-[#FDF8F3] border border-[#E9DDD0] p-3 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[#C24A18] inline-flex items-center gap-1.5">
                    <Activity className="w-3.5 h-3.5 text-[#2F6B4F]" aria-hidden="true" />
                    Priority &amp; SLA Risk Estimate
                  </span>
                  <PriorityBadge priority={grievance.priority} />
                </div>
                <div className="text-[#2B2420]">
                  Estimated delay risk: <strong>{grievance.sla_risk_level}</strong> (score{" "}
                  {Math.round((grievance.sla_risk_score ?? 0.1) * 100)}%, {grievance.sla_days}-day SLA)
                </div>
                {grievance.sla_risk_factors.length > 0 && (
                  <ul className="list-disc pl-4 text-[11px] text-[#6B615A] space-y-0.5">
                    {grievance.sla_risk_factors.slice(0, 3).map((f, i) => (
                      <li key={i}>{f}</li>
                    ))}
                  </ul>
                )}
              </div>

              {(incident || similarCases.length > 0) && (
                <div className="rounded-lg bg-[#FDF8F3] border border-[#E9DDD0] p-3 space-y-2">
                  <div className="font-bold text-[#C24A18] inline-flex items-center gap-1.5">
                    <GitMerge className="w-3.5 h-3.5 text-[#C24A18]" aria-hidden="true" />
                    Related &amp; Clustered Complaints
                  </div>
                  {incident && (
                    <div className="rounded-lg bg-[#FCEEE5] border border-[#E8D7C3] px-3 py-2 text-[#C24A18]">
                      Linked Incident Cluster: <strong>{incident.incident_id}</strong> (
                      {incident.complaint_count} related report(s) in {incident.locality})
                      {incidentMembers.length > 0 && (
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {incidentMembers.slice(0, 4).map((m) => (
                            <button
                              key={m.grievance_id}
                              type="button"
                              onClick={() => onSelectRelatedCase(m.grievance_id)}
                              className="px-2 py-0.5 rounded bg-[#FFFDFB] border border-[#E8D7C3] font-mono text-[11px] font-semibold hover:bg-[#FBF4EC] cursor-pointer"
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
                      <div className="text-[11px] text-[#6B615A]">
                        Similar historical cases ({similarCases.length}):
                      </div>
                      {similarCases.slice(0, 3).map((sc) => (
                        <button
                          key={sc.grievance_id}
                          type="button"
                          onClick={() => onSelectRelatedCase(sc.grievance_id)}
                          className="w-full text-left rounded-lg bg-[#FFFDFB] border border-[#E9DDD0] hover:border-[#C24A18] px-2.5 py-2 transition-colors cursor-pointer"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono font-bold text-[#C24A18]">
                              {sc.grievance_id}
                            </span>
                            <span className="text-[10px] font-semibold text-[#6B615A]">
                              {Math.round(sc.similarityScore * 100)}% match • {sc.status}
                            </span>
                          </div>
                          <div className="text-[11px] text-[#2B2420] truncate mt-0.5">
                            {sc.similarityReason}
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="rounded-lg bg-[#E3EFE6]/70 border border-[#CBE0D1] p-3 space-y-1">
                <div className="font-bold text-[#2F6B4F] inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  Recommended Next Step
                </div>
                <p className="text-[#15110E] leading-relaxed">{recommendedNextAction}</p>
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

          <section
            aria-label={t.deptInfoHeading}
            className="bg-[#FFFDFB] rounded-lg border border-[#E9DDD0] p-5 shadow-2xs space-y-3.5"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-lg bg-[#FCEEE5] border border-[#E8D7C3] flex items-center justify-center text-[#C24A18] shrink-0">
                  <Building2 className="w-5 h-5" aria-hidden="true" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-[#15110E]">{t.deptInfoHeading}</h3>
                  <div className="text-xs font-semibold text-[#C24A18] mt-0.5">
                    {grievance.department_name ?? grievance.department_id}
                  </div>
                </div>
              </div>
              <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded bg-[#F7ECDF] border border-[#E9DDD0] text-[#C24A18]">
                {grievance.department_id}
              </span>
            </div>

            {deptMeta?.service_scope && (
              <p className="text-xs text-[#6B615A] leading-relaxed">{deptMeta.service_scope}</p>
            )}

            <div className="space-y-2 text-xs bg-[#FDF8F3] rounded-lg border border-[#E9DDD0] p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#6B615A]">Assignment Date</span>
                <span className="font-semibold text-[#15110E]">{assignmentDate}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#6B615A]">Current Status</span>
                <StatusBadge status={grievance.status} />
              </div>
              {grievance.assigned_team && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#6B615A]">Assigned Team / Unit</span>
                  <span className="font-semibold text-[#15110E]">{grievance.assigned_team}</span>
                </div>
              )}
              {departmentDemo?.contact_email_demo && (
                <div className="pt-1.5 border-t border-[#E9DDD0] space-y-1">
                  <div className="text-[11px] font-semibold text-[#6B615A] flex items-center gap-1">
                    <Mail className="w-3 h-3" aria-hidden="true" />
                    Synthetic Demo Channel (No real email sent)
                  </div>
                  <div className="font-mono text-[11px] text-[#C24A18] break-all">
                    {departmentDemo.contact_email_demo}
                  </div>
                </div>
              )}
            </div>
          </section>

          <section className="bg-[#FFFDFB] rounded-lg border border-[#E9DDD0] p-5 shadow-2xs">
            <button
              type="button"
              onClick={() => setShowAuditLog((v) => !v)}
              aria-expanded={showAuditLog}
              className="w-full flex items-center justify-between text-xs font-bold uppercase tracking-wide text-[#C24A18] cursor-pointer"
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
                    className="text-xs border-l-2 border-[#C24A18] pl-3 py-0.5 space-y-0.5"
                  >
                    <div className="font-semibold text-[#15110E]">
                      {ev.action.replace(/_/g, " ")}{" "}
                      <span className="text-[#6B615A] font-normal">
                        • {ev.actor_name} ({new Date(ev.created_at).toLocaleString()})
                      </span>
                    </div>
                    <div className="text-[#2B2420]">{ev.explanation}</div>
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
