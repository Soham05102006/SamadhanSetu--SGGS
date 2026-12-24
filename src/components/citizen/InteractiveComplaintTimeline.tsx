"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  Building2,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  Clock,
  Radio,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Wrench,
} from "lucide-react";
import type { LangCode } from "@/lib/i18n";
import type {
  AgentRunRecord,
  AuditEventRecord,
  GrievanceRecord,
  MockWorkOrderRecord,
} from "@/lib/types";

type StepState = "completed" | "current" | "pending" | "attention";
type StepFilter = "all" | "completed" | "remaining";

interface TimelineStep {
  key: string;
  stepNumber: number;
  title: string;
  statusLabel: string;
  state: StepState;
  timestamp: string | null;
  explanation: string;
  nextHint?: string | null;
  department?: string | null;
  tag?: string | null;
  actor?: string | null;
  evidence?: string[];
  policyRationale?: string | null;
  agentSummaries?: Array<{ agent: string; outcome: string; confidence: number | null }>;
  workOrderItems?: MockWorkOrderRecord[];
}

const TIMELINE_I18N: Record<
  LangCode,
  {
    subtitle: string;
    refreshBtn: string;
    refreshingBtn: string;
    autoSyncOn: string;
    autoSyncOff: string;
    lastSynced: string;
    expandAll: string;
    collapseAll: string;
    milestonesDone: (done: number, total: number, pct: number) => string;
    currentStatus: string;
    slaTarget: string;
    assignedDesk: string;
    nextExpected: string;
    filterAll: string;
    filterCompleted: string;
    filterRemaining: string;
    awaitingMilestone: string;
    inspectAudit: string;
    hideAudit: string;
    stepPrefix: string;
    stepTitles: {
      submitted: string;
      ai: string;
      assigned: string;
      review: string;
      action: string;
      resolved: string;
    };
    badges: {
      completed: string;
      pending: string;
      inProgress: string;
      inQueue: string;
      heldVerification: string;
    };
    recordedActor: string;
    policyRule: string;
    evidenceLabel: string;
    agentPipelineLabel: string;
    workOrdersLabel: string;
  }
> = {
  en: {
    subtitle:
      "Live milestone tracking synchronized with database status, department actions, and audit logs.",
    refreshBtn: "Refresh Status",
    refreshingBtn: "Refreshing...",
    autoSyncOn: "Auto-Sync ON (30s)",
    autoSyncOff: "Auto-Sync",
    lastSynced: "Synced",
    expandAll: "Expand all details",
    collapseAll: "Collapse all",
    milestonesDone: (done, total, pct) => `${done} of ${total} milestones (${pct}%)`,
    currentStatus: "Current Status",
    slaTarget: "SLA Target",
    assignedDesk: "Assigned Desk",
    nextExpected: "Expected Next Milestone",
    filterAll: "All Steps",
    filterCompleted: "Completed",
    filterRemaining: "Remaining",
    awaitingMilestone: "Awaiting milestone",
    inspectAudit: "Inspect audit details",
    hideAudit: "Hide audit details",
    stepPrefix: "Step",
    stepTitles: {
      submitted: "Complaint Submitted",
      ai: "AI Analysis Completed",
      assigned: "Complaint Assigned to Department",
      review: "Department Reviewing Complaint",
      action: "Action Taken",
      resolved: "Complaint Resolved",
    },
    badges: {
      completed: "Completed",
      pending: "Pending",
      inProgress: "In Progress",
      inQueue: "In Queue",
      heldVerification: "Held Pending Verification",
    },
    recordedActor: "Recorded Actor",
    policyRule: "Policy Rule",
    evidenceLabel: "Evidence",
    agentPipelineLabel: "AI Agent Pipeline Steps",
    workOrdersLabel: "Department Work Orders",
  },
  hi: {
    subtitle: "डेटाबेस स्थिति, विभागीय कार्रवाई और ऑडिट लॉग से जुड़ी लाइव प्रगति टाइमलाइन।",
    refreshBtn: "स्थिति रिफ्रेश करें",
    refreshingBtn: "रिफ्रेश हो रहा है...",
    autoSyncOn: "ऑटो-सिंक चालू (30s)",
    autoSyncOff: "ऑटो-सिंक",
    lastSynced: "अपडेट",
    expandAll: "सभी विवरण देखें",
    collapseAll: "विवरण बंद करें",
    milestonesDone: (done, total, pct) => `${total} में से ${done} चरण पूर्ण (${pct}%)`,
    currentStatus: "वर्तमान स्थिति",
    slaTarget: "SLA समय-सीमा",
    assignedDesk: "नियुक्त विभाग / डेस्क",
    nextExpected: "अगला अपेक्षित चरण",
    filterAll: "सभी चरण",
    filterCompleted: "पूर्ण",
    filterRemaining: "शेष",
    awaitingMilestone: "प्रतीक्षारत चरण",
    inspectAudit: "ऑडिट विवरण देखें",
    hideAudit: "विवरण छुपाएं",
    stepPrefix: "चरण",
    stepTitles: {
      submitted: "शिकायत दर्ज हुई",
      ai: "AI विश्लेषण पूर्ण",
      assigned: "विभाग को शिकायत सौंपी गई",
      review: "विभाग द्वारा समीक्षा",
      action: "विभागीय कार्रवाई",
      resolved: "शिकायत का समाधान",
    },
    badges: {
      completed: "पूर्ण",
      pending: "लंबित",
      inProgress: "प्रगति पर",
      inQueue: "कतार में",
      heldVerification: "सत्यापन हेतु रोका गया",
    },
    recordedActor: "दर्जकर्ता अधिकारी/सिस्टम",
    policyRule: "नीति नियम",
    evidenceLabel: "साक्ष्य",
    agentPipelineLabel: "AI एजेंट पाइपलाइन चरण",
    workOrdersLabel: "विभागीय कार्य आदेश",
  },
  mr: {
    subtitle: "डेटाबेस स्थिती, विभागीय कारवाई आणि ऑडिट नोंदींशी जोडलेली थेट प्रगती टाइमलाइन.",
    refreshBtn: "स्थिती रिफ्रेश करा",
    refreshingBtn: "रिफ्रेश होत आहे...",
    autoSyncOn: "ऑटो-सिंक सुरू (30s)",
    autoSyncOff: "ऑटो-सिंक",
    lastSynced: "सिंक",
    expandAll: "सर्व तपशील पहा",
    collapseAll: "तपशील बंद करा",
    milestonesDone: (done, total, pct) => `${total} पैकी ${done} टप्पे पूर्ण (${pct}%)`,
    currentStatus: "सध्याची स्थिती",
    slaTarget: "SLA कालमर्यादा",
    assignedDesk: "नेमलेला विभाग / डेस्क",
    nextExpected: "पुढील अपेक्षित टप्पा",
    filterAll: "सर्व टप्पे",
    filterCompleted: "पूर्ण",
    filterRemaining: "बाकी",
    awaitingMilestone: "प्रतीक्षित टप्पा",
    inspectAudit: "ऑडिट तपशील पहा",
    hideAudit: "तपशील लपवा",
    stepPrefix: "टप्पा",
    stepTitles: {
      submitted: "तक्रार नोंदवली गेली",
      ai: "AI विश्लेषण पूर्ण",
      assigned: "विभागाकडे तक्रार वर्ग",
      review: "विभागीय तपासणी सुरू",
      action: "प्रत्यक्ष कारवाई",
      resolved: "तक्रार निवारण पूर्ण",
    },
    badges: {
      completed: "पूर्ण",
      pending: "प्रलंबित",
      inProgress: "कार्य सुरू",
      inQueue: "रांगेत",
      heldVerification: "पडताळणीसाठी थांबवले",
    },
    recordedActor: "नोंदवलेले अधिकारी/प्रणाली",
    policyRule: "धोरण नियम",
    evidenceLabel: "पुरावे",
    agentPipelineLabel: "AI एजंट पाइपलाइन टप्पे",
    workOrdersLabel: "विभागीय कार्यादेश",
  },
};

function formatTimestamp(raw: string | null | undefined): string | null {
  if (!raw) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw;
  return d.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function cleanText(val: string | null | undefined): string {
  if (!val) return "";
  return val
    .replace(/^\[DEMO\]\s*/i, "")
    .replace(/\s*\(Demo\)\s*/gi, " ")
    .replace(/\bMock Work Order\b/gi, "Work Order")
    .replace(/\bmock work order\b/gi, "work order")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function formatWorkOrderStatus(status: string): string {
  const s = status.toUpperCase();
  if (s === "CREATED_DEMO" || s === "CREATED") return "Queued";
  if (s === "COMPLETED" || s === "DONE") return "Completed";
  if (s === "IN_PROGRESS") return "In Progress";
  return status.replace(/_DEMO$/i, "").replace(/_/g, " ");
}

function computeSlaSummary(g: GrievanceRecord, lang: LangCode): {
  label: string;
  tone: "ok" | "warn" | "danger" | "done";
} {
  const isDone = g.status === "Resolved" || g.status === "Closed";
  if (isDone) {
    return {
      label: g.resolution_date
        ? lang === "hi"
          ? `${g.resolution_date} को पूर्ण (SLA ${g.sla_days} दिन)`
          : lang === "mr"
            ? `${g.resolution_date} रोजी पूर्ण (SLA ${g.sla_days} दिवस)`
            : `Closed on ${g.resolution_date} (SLA ${g.sla_days}d)`
        : `Completed within ${g.sla_days}d SLA`,
      tone: "done",
    };
  }
  const baseMs = Date.parse(g.submission_date || g.created_at);
  if (Number.isNaN(baseMs)) {
    return { label: `${g.sla_days} day(s) target SLA`, tone: "ok" };
  }
  const dueMs = baseMs + Math.max(1, g.sla_days) * 86_400_000;
  const diffDays = Math.ceil((dueMs - Date.now()) / 86_400_000);
  const dueDateStr = g.sla_due_date || new Date(dueMs).toISOString().slice(0, 10);
  if (diffDays < 0) {
    return {
      label:
        lang === "hi"
          ? `${Math.abs(diffDays)} दिन विलंबित (अंतिम तिथि ${dueDateStr})`
          : lang === "mr"
            ? `${Math.abs(diffDays)} दिवस उशीर (अंतिम तारीख ${dueDateStr})`
            : `Overdue by ${Math.abs(diffDays)}d (Due ${dueDateStr})`,
      tone: "danger",
    };
  }
  if (diffDays <= 2) {
    return {
      label: diffDays === 0 ? `Due today (${dueDateStr})` : `${diffDays}d left (Due ${dueDateStr})`,
      tone: "warn",
    };
  }
  return {
    label:
      lang === "hi"
        ? `${diffDays} दिन शेष (लक्ष्य ${dueDateStr})`
        : lang === "mr"
          ? `${diffDays} दिवस बाकी (लक्ष्य ${dueDateStr})`
          : `${diffDays}d left (Due ${dueDateStr})`,
    tone: "ok",
  };
}

function computeNextEtaText(g: GrievanceRecord, deptLabel: string, lang: LangCode): string | null {
  if (g.status === "Resolved" || g.status === "Closed") return null;
  if (g.status === "Needs Info") {
    return lang === "hi"
      ? "नागरिक उत्तर मिलने के बाद अधिकारी तुरंत समीक्षा करेंगे।"
      : lang === "mr"
        ? "नागरिकाचा प्रतिसाद मिळाल्यावर अधिकारी पुढील तपासणी करतील."
        : "Officer resumes immediately after your information reply.";
  }
  if (g.status === "Forwarded to Officer" || g.status === "Under Operator Review" || g.status === "Submitted") {
    return lang === "hi"
      ? `${deptLabel} अधिकारी द्वारा जांच व कार्य प्रारंभ (लक्ष्य: ${g.sla_due_date || `${g.sla_days} दिन`}).`
      : lang === "mr"
        ? `${deptLabel} अधिकाऱ्यांकडून तपासणी व प्रत्यक्ष कामाची सुरुवात (लक्ष्य: ${g.sla_due_date || `${g.sla_days} दिवस`}).`
        : `Field/action initiation by ${deptLabel} officer (SLA target ${g.sla_due_date || `${g.sla_days}d`}).`;
  }
  if (g.status === "In Progress") {
    return lang === "hi"
      ? `कार्य प्रगति पर — अंतिम समाधान लक्ष्य ${g.sla_due_date || `${g.sla_days} दिन`}।`
      : lang === "mr"
        ? `प्रत्यक्ष काम सुरू आहे — अंतिम निवारण लक्ष्य ${g.sla_due_date || `${g.sla_days} दिवस`}.`
        : `Department execution underway — final resolution targeted by ${g.sla_due_date || `${g.sla_days}d SLA`}.`;
  }
  if (g.status === "Disputed" || g.status === "Reopened") {
    return lang === "hi"
      ? "श्रेणी शिकायत अधिकारी द्वारा पुनः समीक्षा लंबित है।"
      : lang === "mr"
        ? "श्रेणी तक्रार अधिकाऱ्यांची फेरतपासणी प्रलंबित आहे."
        : "Category Grievance Officer re-verification & decision pending.";
  }
  return `Target resolution by ${g.sla_due_date || `${g.sla_days}d`}.`;
}

function findFirstEvent(events: AuditEventRecord[], actions: string[]): AuditEventRecord | undefined {
  return events.find((e) => actions.includes(e.action));
}

function findLastMatchingEvent(
  events: AuditEventRecord[],
  predicate: (e: AuditEventRecord) => boolean
): AuditEventRecord | undefined {
  for (let i = events.length - 1; i >= 0; i--) {
    if (predicate(events[i])) return events[i];
  }
  return undefined;
}

function parseBulkTargetStatus(evt: AuditEventRecord): string | null {
  const m = evt.explanation.match(/Bulk status changed to ([^:]+?)(?::|$)/i);
  if (m?.[1]) return m[1].trim();
  const evMatch = evt.evidence?.find((line) => line.toLowerCase().startsWith("new status:"));
  if (evMatch) return evMatch.split(":").slice(1).join(":").trim();
  return null;
}

interface InteractiveComplaintTimelineProps {
  grievance: GrievanceRecord;
  auditEvents: AuditEventRecord[];
  agentRuns: AgentRunRecord[];
  workOrders: MockWorkOrderRecord[];
  heading: string;
  lang?: LangCode;
  onRefresh?: () => void;
  refreshing?: boolean;
  autoSync?: boolean;
  onToggleAutoSync?: () => void;
  lastSyncedAt?: string | null;
}

export function InteractiveComplaintTimeline({
  grievance,
  auditEvents,
  agentRuns,
  workOrders,
  heading,
  lang = "en",
  onRefresh,
  refreshing = false,
  autoSync = false,
  onToggleAutoSync,
  lastSyncedAt = null,
}: InteractiveComplaintTimelineProps) {
  const [expandedKeys, setExpandedKeys] = useState<Record<string, boolean>>({});
  const [stepFilter, setStepFilter] = useState<StepFilter>("all");
  const copy = TIMELINE_I18N[lang];

  const steps: TimelineStep[] = useMemo(() => {
    const status = grievance.status;
    const deptLabel = grievance.department_name ?? grievance.department_id;

    const isResolved = status === "Resolved" || status === "Closed";
    const isReopenOrDispute = status === "Disputed" || status === "Reopened";
    const isQuarantined = status === "Quarantined for Review" || grievance.is_quarantined;
    const isInProgress = status === "In Progress";
    const isReviewStage =
      status === "Submitted" ||
      status === "Under Operator Review" ||
      status === "Forwarded to Officer" ||
      status === "Grievance Officer Review" ||
      status === "Needs Info" ||
      status === "Returned for Correction";
    const isReviewAttention =
      status === "Needs Info" || status === "Returned for Correction";

    const submitEvt = findFirstEvent(auditEvents, [
      "CITIZEN_CONFIRMED_SUBMISSION",
      "SEED_IMPORT",
    ]);

    const aiEvt = findLastMatchingEvent(auditEvents, (e) =>
      ["AI_TRIAGED_AND_ROUTED", "QUARANTINED_SUSPECTED_SPAM", "RERUN_AGENT_PIPELINE"].includes(
        e.action
      )
    );

    const assignEvt = findLastMatchingEvent(auditEvents, (e) =>
      ["ASSIGN_OPERATOR_TEAM"].includes(e.action)
    );

    const reviewActions = new Set([
      "OPERATOR_REVIEW",
      "FORWARD_TO_OFFICER",
      "FORWARD_TO_CATEGORY_OFFICER",
      "REQUEST_INFO",
      "RETURN_FOR_CORRECTION",
      "CITIZEN_PROVIDED_INFO",
      "CITIZEN_INFO_RESPONSE",
      "RESTORE_FROM_QUARANTINE",
      "REVIEW_PRIORITY",
      "QUARANTINED_SUSPECTED_SPAM",
      "CITIZEN_REMINDER",
    ]);

    const reviewEvt = findLastMatchingEvent(auditEvents, (e) => {
      if (reviewActions.has(e.action)) return true;
      if (e.action === "BULK_SET_STATUS" || e.action === "UPDATE_STATUS") {
        const target = parseBulkTargetStatus(e);
        if (!target) return true;
        return [
          "Submitted",
          "Under Operator Review",
          "Forwarded to Officer",
          "Grievance Officer Review",
          "Needs Info",
          "Returned for Correction",
        ].includes(target);
      }
      return false;
    });

    const actionEvt = findLastMatchingEvent(auditEvents, (e) => {
      if (["ACCEPT_CASE", "APPROVE_ROUTING", "DIRECT_DEPT_OFFICER"].includes(e.action)) {
        return true;
      }
      if (e.action === "CREATE_MOCK_WORK_ORDER" && e.actor_type === "HUMAN") {
        return true;
      }
      if (e.action === "BULK_SET_STATUS" || e.action === "UPDATE_STATUS") {
        const target = parseBulkTargetStatus(e);
        return target === "In Progress";
      }
      return false;
    });

    const resolvedEvt = findLastMatchingEvent(auditEvents, (e) => {
      if (["RESOLVE", "CLOSE", "CITIZEN_DISPUTE", "CITIZEN_REOPEN", "CITIZEN_FEEDBACK"].includes(e.action)) {
        return true;
      }
      if (e.action === "BULK_SET_STATUS" || e.action === "UPDATE_STATUS") {
        const target = parseBulkTargetStatus(e);
        return target === "Resolved" || target === "Closed";
      }
      return false;
    });

    const humanWorkOrders = workOrders.filter((w) => w.actor !== "AI_SYSTEM");
    const preQueuedWorkOrders = workOrders.filter((w) => w.actor === "AI_SYSTEM");

    const progressLevel = isResolved
      ? 6
      : isReopenOrDispute
        ? 6
        : isInProgress
          ? 5
          : isQuarantined
            ? 3
            : isReviewStage
              ? 4
              : 3;

    const confPct =
      typeof grievance.ai_confidence === "number" && grievance.ai_confidence > 0
        ? Math.round(grievance.ai_confidence * 100)
        : null;

    // Step 1: Complaint Submitted
    const s1: TimelineStep = {
      key: "submitted",
      stepNumber: 1,
      title: copy.stepTitles.submitted,
      statusLabel: copy.badges.completed,
      state: "completed",
      timestamp: formatTimestamp(submitEvt?.created_at ?? grievance.created_at ?? grievance.submission_date),
      explanation:
        cleanText(submitEvt?.explanation) ||
        `Complaint registered with Grievance ID ${grievance.grievance_id} for ${grievance.broad_location_locality}, ${grievance.broad_location_taluka}.`,
      tag: `${grievance.grievance_id} • ${grievance.language.toUpperCase()}`,
      actor: cleanText(submitEvt?.actor_name) || null,
      evidence: submitEvt?.evidence,
      policyRationale: submitEvt?.policy_rationale,
    };

    // Step 2: AI Analysis Completed
    const aiCompleted = Boolean(aiEvt || agentRuns.length > 0 || grievance.ai_summary || progressLevel >= 2);
    const s2: TimelineStep = {
      key: "ai",
      stepNumber: 2,
      title: copy.stepTitles.ai,
      statusLabel: aiCompleted ? copy.badges.completed : copy.badges.pending,
      state: aiCompleted ? "completed" : "pending",
      timestamp: aiCompleted
        ? formatTimestamp(aiEvt?.created_at ?? agentRuns[0]?.created_at ?? grievance.created_at)
        : null,
      explanation:
        cleanText(aiEvt?.explanation) ||
        `Categorized under ${grievance.category_id} (${grievance.subcategory})${confPct ? ` with ${confPct}% AI confidence` : ""} and checked against district SLA & policy rules.`,
      tag:
        agentRuns.length > 0
          ? `${agentRuns.length}-Agent Triage Verified${confPct ? ` (${confPct}%)` : ""}`
          : confPct
            ? `Confidence ${confPct}%`
            : null,
      actor: cleanText(aiEvt?.actor_name) || (agentRuns.length > 0 ? "6-Agent Triage Pipeline" : null),
      evidence: aiEvt?.evidence,
      policyRationale: aiEvt?.policy_rationale,
      agentSummaries: agentRuns.map((r) => ({
        agent: r.agent_name,
        outcome: r.outcome,
        confidence: r.confidence ?? null,
      })),
    };

    // Step 3: Complaint Assigned to Department
    const assignedDone = !isQuarantined && progressLevel >= 3;
    const assigneeNote = grievance.assigned_officer_name
      ? ` Assigned officer: ${cleanText(grievance.assigned_officer_name)}.`
      : grievance.assigned_team
        ? ` Assigned unit: ${cleanText(grievance.assigned_team)}.`
        : "";
    const s3: TimelineStep = {
      key: "assigned",
      stepNumber: 3,
      title: copy.stepTitles.assigned,
      statusLabel: isQuarantined
        ? copy.badges.heldVerification
        : assignedDone
          ? copy.badges.completed
          : copy.badges.pending,
      state: isQuarantined
        ? "attention"
        : assignedDone
          ? "completed"
          : "pending",
      timestamp: isQuarantined
        ? formatTimestamp(aiEvt?.created_at ?? grievance.updated_at)
        : assignedDone
          ? formatTimestamp(assignEvt?.created_at ?? aiEvt?.created_at ?? grievance.created_at)
          : null,
      explanation: isQuarantined
        ? "Held for human officer verification before departmental dispatch."
        : cleanText(assignEvt?.explanation) ||
          `Routed to ${deptLabel} queue with ${grievance.priority} priority (${grievance.sla_days}-day SLA target).${assigneeNote}`,
      department: deptLabel,
      actor:
        cleanText(assignEvt?.actor_name) ||
        cleanText(grievance.assigned_officer_name) ||
        cleanText(grievance.assigned_team) ||
        null,
      evidence: assignEvt?.evidence,
      policyRationale: assignEvt?.policy_rationale,
    };

    // Step 4: Department Reviewing Complaint
    const reviewDone = isInProgress || isResolved || isReopenOrDispute;
    const reviewCurrent = !isQuarantined && isReviewStage;
    const reviewDefaultExplanation =
      status === "Needs Info"
        ? "Officer requested additional details from citizen before departmental action."
        : status === "Returned for Correction"
          ? "Returned by reviewer for routing or detail correction."
          : status === "Grievance Officer Review"
            ? "Under mandatory Category Grievance Officer review per district policy."
            : status === "Forwarded to Officer"
              ? `Forwarded to ${deptLabel} officer for review, inspection, and action scheduling.`
              : status === "Under Operator Review"
                ? `Currently under review by ${deptLabel} intake desk.`
                : status === "Submitted"
                  ? `Queued in ${deptLabel} inbox awaiting initial officer pickup.`
                  : reviewDone
                    ? `Review completed and cleared for ${deptLabel} field execution.`
                    : `Queued for ${deptLabel} verification.`;

    const s4: TimelineStep = {
      key: "review",
      stepNumber: 4,
      title: copy.stepTitles.review,
      statusLabel: isQuarantined
        ? copy.badges.pending
        : reviewDone
          ? copy.badges.completed
          : reviewCurrent
            ? status === "Submitted"
              ? copy.badges.inQueue
              : status
            : copy.badges.pending,
      state: isQuarantined
        ? "pending"
        : isReviewAttention
          ? "attention"
          : reviewDone
            ? "completed"
            : reviewCurrent
              ? "current"
              : "pending",
      timestamp:
        reviewDone || reviewCurrent
          ? formatTimestamp(reviewEvt?.created_at ?? (reviewCurrent ? grievance.updated_at : null))
          : null,
      explanation: cleanText(reviewEvt?.explanation) || reviewDefaultExplanation,
      nextHint: reviewCurrent
        ? status === "Needs Info"
          ? "Please reply to the Information Request below so the officer can proceed."
          : "Department officer is reviewing this case before starting field action."
        : !reviewDone
          ? "Officer verifies scope & details before field execution."
          : null,
      department: !isQuarantined ? deptLabel : null,
      actor: cleanText(reviewEvt?.actor_name) || null,
      evidence: reviewEvt?.evidence,
      policyRationale: reviewEvt?.policy_rationale,
    };

    // Step 5: Action Taken
    const actionDone = isResolved || isReopenOrDispute;
    const actionCurrent = !actionDone && isInProgress;
    const activeWorkOrders = humanWorkOrders.length > 0 ? humanWorkOrders : workOrders;
    const primaryWo = activeWorkOrders[0];

    const actionExplanation = (() => {
      if (actionEvt?.explanation) return cleanText(actionEvt.explanation);
      if (actionDone) {
        return humanWorkOrders.length > 0
          ? `Action completed under work order ${humanWorkOrders[0].work_order_id} (${cleanText(humanWorkOrders[0].title)}).`
          : `Departmental action completed by ${deptLabel}.`;
      }
      if (actionCurrent) {
        return primaryWo
          ? `Active field execution underway — ${primaryWo.work_order_id}: ${cleanText(primaryWo.title)}`
          : `Active field / departmental execution underway in ${deptLabel}.`;
      }
      if (preQueuedWorkOrders.length > 0) {
        return `Awaiting ${deptLabel} officer to start execution (work order ${preQueuedWorkOrders[0].work_order_id} is pre-queued).`;
      }
      return `Awaiting ${deptLabel} officer action and field execution.`;
    })();

    const s5: TimelineStep = {
      key: "action",
      stepNumber: 5,
      title: copy.stepTitles.action,
      statusLabel: actionDone
        ? copy.badges.completed
        : actionCurrent
          ? copy.badges.inProgress
          : copy.badges.pending,
      state: actionDone ? "completed" : actionCurrent ? "current" : "pending",
      timestamp:
        actionDone || actionCurrent
          ? formatTimestamp(
              actionEvt?.created_at ??
                humanWorkOrders[0]?.created_at ??
                (actionCurrent ? grievance.updated_at : null)
            )
          : null,
      explanation: actionExplanation,
      nextHint:
        !actionDone && !actionCurrent
          ? "Once an officer accepts the case and starts work, progress appears here."
          : null,
      tag:
        workOrders.length > 0
          ? actionDone || actionCurrent
            ? `${workOrders.length} Work Order(s)`
            : `${workOrders.length} Work Order Pre-Queued`
          : null,
      department: actionDone || actionCurrent ? deptLabel : null,
      actor:
        actionDone || actionCurrent
          ? cleanText(actionEvt?.actor_name) ||
            cleanText(humanWorkOrders[0]?.actor) ||
            cleanText(grievance.assigned_officer_name) ||
            null
          : null,
      evidence: actionDone || actionCurrent ? actionEvt?.evidence : undefined,
      policyRationale: actionDone || actionCurrent ? actionEvt?.policy_rationale : undefined,
      workOrderItems: workOrders.length > 0 ? workOrders : undefined,
    };

    // Step 6: Complaint Resolved
    const hasRating =
      grievance.citizen_feedback && grievance.citizen_feedback !== "Not yet provided";
    const s6: TimelineStep = {
      key: "resolved",
      stepNumber: 6,
      title: copy.stepTitles.resolved,
      statusLabel: isResolved
        ? status
        : isReopenOrDispute
          ? status
          : copy.badges.pending,
      state: isResolved ? "completed" : isReopenOrDispute ? "attention" : "pending",
      timestamp:
        isResolved || isReopenOrDispute
          ? formatTimestamp(resolvedEvt?.created_at ?? grievance.resolution_date ?? grievance.updated_at)
          : null,
      explanation: isResolved
        ? cleanText(grievance.resolution_text) ||
          cleanText(resolvedEvt?.explanation) ||
          `Case marked ${status} on ${grievance.resolution_date ?? grievance.updated_at}.`
        : isReopenOrDispute
          ? `Citizen requested review (${grievance.dispute_reason ?? status}). Pending Category Grievance Officer decision.`
          : `Target resolution SLA: ${grievance.sla_days} day(s) from ${grievance.submission_date}.`,
      nextHint:
        !isResolved && !isReopenOrDispute
          ? "Once resolved, you can rate the service, review the outcome, or reopen if unsatisfied."
          : null,
      tag: isResolved && hasRating ? `Citizen Feedback: ${grievance.citizen_feedback}` : null,
      department: isResolved ? deptLabel : null,
      actor:
        isResolved || isReopenOrDispute
          ? cleanText(resolvedEvt?.actor_name) ||
            (grievance.resolution_actor && grievance.resolution_actor !== "NOT_RESOLVED"
              ? cleanText(grievance.resolution_actor)
              : null)
          : null,
      evidence: resolvedEvt?.evidence,
      policyRationale: resolvedEvt?.policy_rationale,
    };

    return [s1, s2, s3, s4, s5, s6];
  }, [grievance, auditEvents, agentRuns, workOrders, copy]);

  const completedCount = steps.filter((s) => s.state === "completed").length;
  const remainingCount = steps.length - completedCount;
  const progressPct = Math.round((completedCount / steps.length) * 100);
  const deptLabel = grievance.department_name ?? grievance.department_id;
  const slaSummary = useMemo(() => computeSlaSummary(grievance, lang), [grievance, lang]);
  const nextEtaText = useMemo(
    () => computeNextEtaText(grievance, deptLabel, lang),
    [grievance, deptLabel, lang]
  );
  const assignedDesk =
    cleanText(grievance.assigned_officer_name) ||
    cleanText(grievance.assigned_team) ||
    grievance.department_name ||
    grievance.department_id;

  const visibleSteps = useMemo(() => {
    if (stepFilter === "completed") return steps.filter((s) => s.state === "completed");
    if (stepFilter === "remaining") return steps.filter((s) => s.state !== "completed");
    return steps;
  }, [steps, stepFilter]);

  const expandableKeys = visibleSteps
    .filter((s) =>
      Boolean(
        (s.evidence && s.evidence.length > 0) ||
          s.policyRationale ||
          s.actor ||
          (s.agentSummaries && s.agentSummaries.length > 0) ||
          (s.workOrderItems && s.workOrderItems.length > 0)
      )
    )
    .map((s) => s.key);

  const anyExpanded = expandableKeys.some((k) => expandedKeys[k]);

  function toggleExpandAll() {
    if (anyExpanded) {
      setExpandedKeys({});
    } else {
      const next: Record<string, boolean> = {};
      for (const k of expandableKeys) next[k] = true;
      setExpandedKeys(next);
    }
  }

  const slaBadgeClass =
    slaSummary.tone === "done"
      ? "bg-[#E3EFE6] text-[#2F6B4F] border-[#CBE0D1]"
      : slaSummary.tone === "danger"
        ? "bg-rose-50 text-rose-700 border-rose-200"
        : slaSummary.tone === "warn"
          ? "bg-amber-50 text-amber-800 border-amber-200"
          : "bg-[#FBF4EC] text-[#2B2420] border-[#E9DDD0]";

  const lastSyncedFormatted = lastSyncedAt ? formatTimestamp(lastSyncedAt) : null;

  return (
    <section
      aria-label={heading}
      className="bg-[#FFFDFB] rounded-xl border border-[#E9DDD0] p-5 sm:p-6 shadow-2xs space-y-4"
    >
      {/* Header + Live Sync + Progress Counter */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-serif text-base sm:text-lg font-bold text-[#15110E]">{heading}</h3>
          <p className="text-xs text-[#6B615A] mt-0.5">{copy.subtitle}</p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {onToggleAutoSync && (
            <button
              type="button"
              onClick={onToggleAutoSync}
              aria-pressed={autoSync}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] font-semibold transition-colors cursor-pointer ${
                autoSync
                  ? "border-[#CBE0D1] bg-[#E3EFE6] text-[#2F6B4F]"
                  : "border-[#E9DDD0] bg-[#FFFDFB] hover:bg-[#F7ECDF] text-[#4A423B]"
              }`}
              title="Automatically poll every 30 seconds for live updates"
            >
              <Radio
                className={`w-3 h-3 ${autoSync ? "text-[#2F6B4F] animate-pulse" : "text-[#6B615A]"}`}
                aria-hidden="true"
              />
              <span>{autoSync ? copy.autoSyncOn : copy.autoSyncOff}</span>
            </button>
          )}
          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[#E9DDD0] bg-[#FFFDFB] hover:bg-[#F7ECDF] text-[11px] font-semibold text-[#15110E] transition-colors disabled:opacity-60 cursor-pointer"
            >
              <RefreshCw
                className={`w-3 h-3 text-[#C24A18] ${refreshing ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              <span>{refreshing ? copy.refreshingBtn : copy.refreshBtn}</span>
            </button>
          )}
          {expandableKeys.length > 0 && (
            <button
              type="button"
              onClick={toggleExpandAll}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#E9DDD0] bg-[#FBF4EC] hover:bg-[#F7ECDF] text-[11px] font-semibold text-[#4A423B] transition-colors cursor-pointer"
            >
              {anyExpanded ? copy.collapseAll : copy.expandAll}
            </button>
          )}
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-md bg-[#FCEEE5] border border-[#E8D7C3] text-xs font-semibold text-[#C24A18]">
            <span>{copy.milestonesDone(completedCount, steps.length, progressPct)}</span>
          </div>
        </div>
      </div>

      {/* Progress Bar */}
      <div className="w-full h-2 rounded-full bg-[#F7ECDF] overflow-hidden" aria-hidden="true">
        <div
          className="h-full rounded-full bg-gradient-to-r from-[#C24A18] to-[#2F6B4F] transition-all duration-500"
          style={{ width: `${progressPct}%` }}
        />
      </div>

      {/* Live Milestone & SLA Snapshot Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
        <div className="rounded-lg border border-[#E9DDD0] bg-[#FBF4EC]/70 px-3 py-2 flex items-center gap-2 min-w-0">
          <Clock className="w-3.5 h-3.5 text-[#C24A18] shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-[#6B615A]">
              {copy.currentStatus}
            </div>
            <div className="font-bold text-[#15110E] truncate">{grievance.status}</div>
          </div>
        </div>

        <div className={`rounded-lg border px-3 py-2 flex items-center gap-2 min-w-0 ${slaBadgeClass}`}>
          <CalendarClock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <div className="text-[10px] font-semibold uppercase tracking-wider opacity-80">
              {copy.slaTarget} ({grievance.priority})
            </div>
            <div className="font-bold truncate">{slaSummary.label}</div>
          </div>
        </div>

        <div className="rounded-lg border border-[#E9DDD0] bg-[#FBF4EC]/70 px-3 py-2 flex items-center gap-2 min-w-0">
          <UserCheck className="w-3.5 h-3.5 text-[#2F6B4F] shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-[#6B615A]">
              {copy.assignedDesk}
            </div>
            <div className="font-bold text-[#15110E] truncate">{assignedDesk}</div>
          </div>
        </div>
      </div>

      {/* Filter Pills + Expected Next Step ETA + Last Synced */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] bg-[#FDF8F3] border border-[#E9DDD0] rounded-lg px-3 py-2">
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => setStepFilter("all")}
            className={`px-2.5 py-0.5 rounded-md font-semibold transition-colors cursor-pointer ${
              stepFilter === "all"
                ? "bg-[#C24A18] text-white"
                : "bg-[#FFFDFB] border border-[#E9DDD0] text-[#4A423B] hover:bg-[#F7ECDF]"
            }`}
          >
            {copy.filterAll} ({steps.length})
          </button>
          <button
            type="button"
            onClick={() => setStepFilter("completed")}
            className={`px-2.5 py-0.5 rounded-md font-semibold transition-colors cursor-pointer ${
              stepFilter === "completed"
                ? "bg-[#2F6B4F] text-white"
                : "bg-[#FFFDFB] border border-[#E9DDD0] text-[#4A423B] hover:bg-[#E3EFE6]"
            }`}
          >
            {copy.filterCompleted} ({completedCount})
          </button>
          <button
            type="button"
            onClick={() => setStepFilter("remaining")}
            className={`px-2.5 py-0.5 rounded-md font-semibold transition-colors cursor-pointer ${
              stepFilter === "remaining"
                ? "bg-[#C24A18] text-white"
                : "bg-[#FFFDFB] border border-[#E9DDD0] text-[#4A423B] hover:bg-[#FCEEE5]"
            }`}
          >
            {copy.filterRemaining} ({remainingCount})
          </button>
        </div>

        {lastSyncedFormatted && (
          <span className="text-[#6B615A] font-medium">
            {copy.lastSynced}: {lastSyncedFormatted}
          </span>
        )}
      </div>

      {nextEtaText && (
        <div className="rounded-lg border border-[#E8D7C3] bg-[#FCEEE5]/45 px-3.5 py-2 text-xs text-[#2B2420] flex items-center gap-2">
          <Sparkles className="w-3.5 h-3.5 text-[#C24A18] shrink-0" aria-hidden="true" />
          <span>
            <strong className="text-[#C24A18]">{copy.nextExpected}:</strong> {nextEtaText}
          </span>
        </div>
      )}

      {/* Vertical Timeline */}
      <ol className="relative space-y-3">
        {visibleSteps.map((step, idx) => {
          const isLast = idx === visibleSteps.length - 1;
          const isExpanded = Boolean(expandedKeys[step.key]);
          const hasExtra = Boolean(
            (step.evidence && step.evidence.length > 0) ||
              step.policyRationale ||
              step.actor ||
              (step.agentSummaries && step.agentSummaries.length > 0) ||
              (step.workOrderItems && step.workOrderItems.length > 0)
          );

          const badgeClass =
            step.state === "completed"
              ? "bg-[#E3EFE6] text-[#2F6B4F] border-[#CBE0D1]"
              : step.state === "current"
                ? "bg-[#C24A18] text-white border-[#C24A18]"
                : step.state === "attention"
                  ? "bg-amber-50 text-amber-800 border-amber-200"
                  : "bg-[#F7ECDF] text-[#6B615A] border-[#E9DDD0]";

          const cardClass =
            step.state === "current"
              ? "bg-[#FCEEE5]/55 border-[#C24A18]/50 ring-1 ring-[#C24A18]/15"
              : step.state === "attention"
                ? "bg-amber-50/50 border-amber-300"
                : step.state === "completed"
                  ? "bg-[#FFFDFB] border-[#E9DDD0] hover:border-[#D5C3B0]"
                  : "bg-[#FBF4EC]/70 border-[#E9DDD0] opacity-85";

          return (
            <li key={step.key} className="relative flex gap-3.5 sm:gap-4">
              <div className="flex flex-col items-center shrink-0">
                <div
                  className={`w-8 h-8 rounded-full flex items-center justify-center border-2 z-10 transition-colors ${
                    step.state === "completed"
                      ? "bg-[#2F6B4F] border-[#2F6B4F] text-white"
                      : step.state === "current"
                        ? "bg-[#C24A18] border-[#C24A18] text-white ring-4 ring-[#FCEEE5]"
                        : step.state === "attention"
                          ? "bg-amber-500 border-amber-500 text-white"
                          : "bg-[#FFFDFB] border-[#E9DDD0] text-[#9B8E83]"
                  }`}
                >
                  {step.state === "completed" ? (
                    <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                  ) : step.state === "current" ? (
                    <Sparkles className="w-4 h-4 animate-pulse" aria-hidden="true" />
                  ) : step.state === "attention" ? (
                    <AlertTriangle className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <Circle className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                </div>
                {!isLast && (
                  <div
                    className={`w-0.5 flex-1 my-1 ${
                      step.state === "completed" ? "bg-[#2F6B4F]/60" : "bg-[#E9DDD0]"
                    }`}
                    aria-hidden="true"
                  />
                )}
              </div>

              <div className={`flex-1 rounded-lg border p-3.5 sm:p-4 transition-all ${cardClass}`}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-[#6B615A]">
                        {copy.stepPrefix} {step.stepNumber}
                      </span>
                      <h4 className="text-sm font-bold text-[#15110E]">{step.title}</h4>
                    </div>
                    {step.timestamp ? (
                      <div className="inline-flex items-center gap-1 text-[11px] text-[#6B615A]">
                        <Clock className="w-3 h-3" aria-hidden="true" />
                        <span>{step.timestamp}</span>
                      </div>
                    ) : (
                      <div className="text-[11px] text-[#8C7E73]">{copy.awaitingMilestone}</div>
                    )}
                  </div>

                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-[11px] font-semibold border ${badgeClass}`}
                  >
                    {step.state === "current" && (
                      <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" aria-hidden="true" />
                    )}
                    {step.statusLabel}
                  </span>
                </div>

                <p className="mt-2 text-xs text-[#2B2420] leading-relaxed">{step.explanation}</p>
                {step.nextHint && (
                  <p className="mt-1 text-[11px] text-[#6B615A] italic">{step.nextHint}</p>
                )}

                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {step.department && (
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#C24A18] bg-[#F7ECDF] px-2.5 py-1 rounded-md border border-[#E9DDD0]">
                        <Building2 className="w-3 h-3 text-[#C24A18]" aria-hidden="true" />
                        {step.department}
                      </span>
                    )}
                    {step.tag && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#4A423B] bg-[#FBF4EC] px-2.5 py-1 rounded-md border border-[#E9DDD0]">
                        {step.key === "ai" ? (
                          <ShieldCheck className="w-3 h-3 text-[#2F6B4F]" aria-hidden="true" />
                        ) : step.key === "action" ? (
                          <Wrench className="w-3 h-3 text-[#C24A18]" aria-hidden="true" />
                        ) : null}
                        {step.tag}
                      </span>
                    )}
                  </div>

                  {hasExtra && (
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedKeys((prev) => ({ ...prev, [step.key]: !prev[step.key] }))
                      }
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#C24A18] hover:underline cursor-pointer"
                    >
                      <span>{isExpanded ? copy.hideAudit : copy.inspectAudit}</span>
                      {isExpanded ? (
                        <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                    </button>
                  )}
                </div>

                {isExpanded && hasExtra && (
                  <div className="mt-3 pt-2.5 border-t border-[#E9DDD0] space-y-2 text-[11px] text-[#2B2420] animate-fade-slide-up">
                    {step.actor && (
                      <div>
                        <strong className="text-[#15110E]">{copy.recordedActor}:</strong> {step.actor}
                      </div>
                    )}
                    {step.policyRationale && (
                      <div>
                        <strong className="text-[#15110E]">{copy.policyRule}:</strong> {step.policyRationale}
                      </div>
                    )}
                    {step.evidence && step.evidence.length > 0 && (
                      <div>
                        <strong className="text-[#15110E]">{copy.evidenceLabel}:</strong>{" "}
                        {step.evidence.join(" • ")}
                      </div>
                    )}
                    {step.agentSummaries && step.agentSummaries.length > 0 && (
                      <div className="space-y-1">
                        <strong className="text-[#15110E]">{copy.agentPipelineLabel}:</strong>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-0.5">
                          {step.agentSummaries.map((a, i) => (
                            <div
                              key={`${a.agent}-${i}`}
                              className="rounded border border-[#E9DDD0] bg-[#FBF4EC]/70 px-2 py-1 flex items-center justify-between gap-2"
                            >
                              <span className="font-medium text-[#15110E] truncate">{a.agent}</span>
                              <span className="text-[10px] font-semibold text-[#2F6B4F] shrink-0">
                                {a.outcome}
                                {a.confidence != null ? ` (${Math.round(a.confidence * 100)}%)` : ""}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                    {step.workOrderItems && step.workOrderItems.length > 0 && (
                      <div className="space-y-1">
                        <strong className="text-[#15110E]">{copy.workOrdersLabel}:</strong>
                        <div className="space-y-1 pt-0.5">
                          {step.workOrderItems.map((wo) => (
                            <div
                              key={wo.work_order_id}
                              className="rounded border border-[#E9DDD0] bg-[#FBF4EC]/70 px-2.5 py-1.5 flex items-center justify-between gap-2"
                            >
                              <span className="truncate">
                                <strong>{wo.work_order_id}:</strong> {cleanText(wo.title)}
                              </span>
                              <span className="text-[10px] font-semibold text-[#C24A18] shrink-0">
                                {formatWorkOrderStatus(wo.status)}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
