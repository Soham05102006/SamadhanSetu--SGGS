"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  Clock,
  Sparkles,
} from "lucide-react";
import type {
  AgentRunRecord,
  AuditEventRecord,
  GrievanceRecord,
  MockWorkOrderRecord,
} from "@/lib/types";

type StepState = "completed" | "current" | "pending" | "attention";

interface TimelineStep {
  key: string;
  stepNumber: number;
  title: string;
  statusLabel: string;
  state: StepState;
  timestamp: string | null;
  explanation: string;
  department?: string | null;
  actor?: string | null;
  evidence?: string[];
  policyRationale?: string | null;
}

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

function findLastEvent(events: AuditEventRecord[], actions: string[]): AuditEventRecord | undefined {
  for (let i = events.length - 1; i >= 0; i--) {
    if (actions.includes(events[i].action)) return events[i];
  }
  return undefined;
}

function findFirstEvent(events: AuditEventRecord[], actions: string[]): AuditEventRecord | undefined {
  return events.find((e) => actions.includes(e.action));
}

interface InteractiveComplaintTimelineProps {
  grievance: GrievanceRecord;
  auditEvents: AuditEventRecord[];
  agentRuns: AgentRunRecord[];
  workOrders: MockWorkOrderRecord[];
  heading: string;
}

export function InteractiveComplaintTimeline({
  grievance,
  auditEvents,
  agentRuns,
  workOrders,
  heading,
}: InteractiveComplaintTimelineProps) {
  const [expandedKey, setExpandedKey] = useState<string | null>(null);

  const steps: TimelineStep[] = useMemo(() => {
    const status = grievance.status;
    const deptLabel = grievance.department_name ?? grievance.department_id;

    const isResolved = status === "Resolved" || status === "Closed";
    const isInProgress = status === "In Progress" || status === "Forwarded to Officer";
    const isReviewStage =
      status === "Under Operator Review" ||
      status === "Grievance Officer Review" ||
      status === "Needs Info" ||
      status === "Returned for Correction";
    const isAttentionStage =
      status === "Disputed" ||
      status === "Reopened" ||
      status === "Quarantined for Review";

    const submitEvt = findFirstEvent(auditEvents, [
      "CITIZEN_CONFIRMED_SUBMISSION",
      "SEED_IMPORT",
    ]);
    const aiEvt = findLastEvent(auditEvents, [
      "AI_TRIAGED_AND_ROUTED",
      "QUARANTINED_SUSPECTED_SPAM",
      "RERUN_AGENT_PIPELINE",
    ]);
    const assignEvt = findLastEvent(auditEvents, [
      "FORWARD_TO_OFFICER",
      "ACCEPT_CASE",
      "ASSIGN_OPERATOR_TEAM",
      "APPROVE_ROUTING",
      "AI_TRIAGED_AND_ROUTED",
    ]);
    const reviewEvt = findLastEvent(auditEvents, [
      "OPERATOR_REVIEW",
      "FORWARD_TO_CATEGORY_OFFICER",
      "REQUEST_INFO",
      "RETURN_FOR_CORRECTION",
      "CITIZEN_INFO_RESPONSE",
      "QUARANTINED_SUSPECTED_SPAM",
      "RESTORE_FROM_QUARANTINE",
      "CITIZEN_DISPUTE",
      "CITIZEN_REOPEN",
    ]);
    const actionEvt = findLastEvent(auditEvents, [
      "CREATE_MOCK_WORK_ORDER",
      "UPDATE_STATUS",
      "DIRECT_DEPT_OFFICER",
      "DEMO_DISPATCH",
    ]);
    const resolvedEvt = findLastEvent(auditEvents, ["RESOLVE", "CLOSE"]);

    const progressLevel = isResolved
      ? 6
      : isInProgress || workOrders.length > 0
        ? 5
        : isReviewStage || isAttentionStage
          ? 4
          : assignEvt
            ? 3
            : aiEvt || agentRuns.length > 0
              ? 2
              : 1;

    const s1: TimelineStep = {
      key: "submitted",
      stepNumber: 1,
      title: "Complaint Submitted",
      statusLabel: "Completed",
      state: "completed",
      timestamp: formatTimestamp(submitEvt?.created_at ?? grievance.created_at ?? grievance.submission_date),
      explanation:
        submitEvt?.explanation ??
        `Complaint registered with Grievance ID ${grievance.grievance_id} on ${grievance.submission_date}.`,
      actor: submitEvt?.actor_name ?? null,
      evidence: submitEvt?.evidence,
      policyRationale: submitEvt?.policy_rationale,
    };

    const aiCompleted = Boolean(aiEvt || agentRuns.length > 0 || grievance.ai_summary || progressLevel >= 2);
    const s2: TimelineStep = {
      key: "ai",
      stepNumber: 2,
      title: "AI Analysis Completed",
      statusLabel: aiCompleted ? "Completed" : "Pending",
      state: aiCompleted ? "completed" : "pending",
      timestamp: aiCompleted
        ? formatTimestamp(aiEvt?.created_at ?? agentRuns[0]?.created_at ?? grievance.created_at)
        : null,
      explanation:
        aiEvt?.explanation ??
        (grievance.ai_summary
          ? grievance.ai_summary
          : `Classified under ${grievance.category_id} (${grievance.subcategory}).`),
      actor: aiEvt?.actor_name ?? (agentRuns.length > 0 ? "6-Agent Triage Pipeline" : null),
      evidence: aiEvt?.evidence,
      policyRationale: aiEvt?.policy_rationale,
    };

    const assignedDone = progressLevel >= 3 && !grievance.is_quarantined;
    const s3: TimelineStep = {
      key: "assigned",
      stepNumber: 3,
      title: "Complaint Assigned to Department",
      statusLabel: grievance.is_quarantined
        ? "Held Pending Verification"
        : assignedDone
          ? "Completed"
          : "Pending",
      state: grievance.is_quarantined
        ? "attention"
        : assignedDone
          ? "completed"
          : progressLevel === 2
            ? "current"
            : "pending",
      timestamp: assignedDone
        ? formatTimestamp(assignEvt?.created_at ?? grievance.created_at ?? grievance.submission_date)
        : null,
      explanation: grievance.is_quarantined
        ? "Quarantined for human officer verification before departmental dispatch."
        : assignEvt?.explanation ??
          `Routed to ${deptLabel} with ${grievance.priority} priority.`,
      department: deptLabel,
      actor: assignEvt?.actor_name ?? grievance.assigned_team ?? null,
      evidence: assignEvt?.evidence,
      policyRationale: assignEvt?.policy_rationale,
    };

    const reviewDone = progressLevel >= 5;
    const reviewCurrent = progressLevel === 4;
    const s4: TimelineStep = {
      key: "review",
      stepNumber: 4,
      title: "Department Reviewing Complaint",
      statusLabel: isAttentionStage
        ? status
        : reviewDone
          ? "Completed"
          : reviewCurrent
            ? status
            : "Pending",
      state: isAttentionStage
        ? "attention"
        : reviewDone
          ? "completed"
          : reviewCurrent
            ? "current"
            : "pending",
      timestamp:
        reviewDone || reviewCurrent || isAttentionStage
          ? formatTimestamp(reviewEvt?.created_at ?? grievance.updated_at)
          : null,
      explanation:
        reviewEvt?.explanation ??
        (status === "Needs Info"
          ? "Awaiting additional details from citizen before departmental action."
          : status === "Grievance Officer Review"
            ? "Under mandatory Category Grievance Officer review per district policy."
            : reviewDone
              ? `Reviewed by ${deptLabel} intake / officer team.`
              : `Queued for ${deptLabel} verification.`),
      department: deptLabel,
      actor: reviewEvt?.actor_name ?? null,
      evidence: reviewEvt?.evidence,
      policyRationale: reviewEvt?.policy_rationale,
    };

    const actionDone = isResolved;
    const actionCurrent = !isResolved && (isInProgress || workOrders.length > 0);
    const latestWo = workOrders[0];
    const s5: TimelineStep = {
      key: "action",
      stepNumber: 5,
      title: "Action Taken",
      statusLabel: actionDone
        ? "Completed"
        : actionCurrent
          ? "In Progress"
          : "Pending",
      state: actionDone ? "completed" : actionCurrent ? "current" : "pending",
      timestamp:
        actionDone || actionCurrent
          ? formatTimestamp(actionEvt?.created_at ?? latestWo?.created_at ?? grievance.updated_at)
          : null,
      explanation:
        actionEvt?.explanation ??
        (latestWo
          ? `Work order ${latestWo.work_order_id} (${latestWo.status}): ${latestWo.title}`
          : actionDone
            ? `Department action completed by ${deptLabel}.`
            : actionCurrent
              ? `Active field / departmental processing underway in ${deptLabel}.`
              : "Pending field execution / work order updates."),
      department: deptLabel,
      actor: actionEvt?.actor_name ?? latestWo?.actor ?? null,
      evidence: actionEvt?.evidence,
      policyRationale: actionEvt?.policy_rationale,
    };

    const s6: TimelineStep = {
      key: "resolved",
      stepNumber: 6,
      title: "Complaint Resolved",
      statusLabel: isResolved
        ? status
        : status === "Disputed" || status === "Reopened"
          ? status
          : "Pending",
      state: isResolved
        ? "completed"
        : status === "Disputed" || status === "Reopened"
          ? "attention"
          : "pending",
      timestamp: isResolved
        ? formatTimestamp(resolvedEvt?.created_at ?? grievance.resolution_date ?? grievance.updated_at)
        : null,
      explanation: isResolved
        ? grievance.resolution_text ||
          resolvedEvt?.explanation ||
          `Case marked ${status} on ${grievance.resolution_date ?? grievance.updated_at}.`
        : status === "Disputed" || status === "Reopened"
          ? `Citizen requested review (${grievance.dispute_reason ?? status}). Pending Category Grievance Officer decision.`
          : `Target resolution SLA: ${grievance.sla_days} day(s) from submission.`,
      department: isResolved ? deptLabel : null,
      actor: isResolved ? resolvedEvt?.actor_name ?? grievance.resolution_actor : null,
      evidence: resolvedEvt?.evidence,
      policyRationale: resolvedEvt?.policy_rationale,
    };

    return [s1, s2, s3, s4, s5, s6];
  }, [grievance, auditEvents, agentRuns, workOrders]);

  const completedCount = steps.filter((s) => s.state === "completed").length;

  return (
    <section
      aria-label={heading}
      className="bg-[#FFFDFB] rounded-lg border border-[#E9DDD0] p-5 sm:p-6 shadow-2xs space-y-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-serif text-base sm:text-lg font-bold text-[#15110E]">{heading}</h3>
          <p className="text-xs text-[#6B615A] mt-0.5">
            Generated directly from live database status, AI agent runs, and audit history.
          </p>
        </div>
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-md bg-[#FCEEE5] border border-[#E8D7C3] text-xs font-semibold text-[#C24A18]">
          <span>
            {completedCount} of {steps.length} milestones completed
          </span>
        </div>
      </div>

      <div className="w-full h-2 rounded-full bg-[#F7ECDF] overflow-hidden" aria-hidden="true">
        <div
          className="h-full rounded-full bg-gradient-to-r from-[#C24A18] to-[#2F6B4F] transition-all duration-500"
          style={{ width: `${Math.round((completedCount / steps.length) * 100)}%` }}
        />
      </div>

      <ol className="relative space-y-3">
        {steps.map((step, idx) => {
          const isLast = idx === steps.length - 1;
          const isExpanded = expandedKey === step.key;
          const hasExtra = Boolean(
            (step.evidence && step.evidence.length > 0) ||
              step.policyRationale ||
              step.actor
          );

          const badgeClass =
            step.state === "completed"
              ? "bg-[#E3EFE6] text-[#2F6B4F] border-[#CBE0D1]"
              : step.state === "current"
                ? "bg-[#C24A18] text-white border-[#C24A18]"
                : step.state === "attention"
                  ? "bg-amber-50 text-amber-800 border-amber-200"
                  : "bg-[#F7ECDF] text-slate-600 border-[#E9DDD0]";

          const cardClass =
            step.state === "current"
              ? "bg-[#FCEEE5]/50 border-blue-300 ring-1 ring-[#C24A18]/15"
              : step.state === "attention"
                ? "bg-amber-50/50 border-amber-300"
                : step.state === "completed"
                  ? "bg-[#FFFDFB] border-[#E9DDD0] hover:border-slate-300"
                  : "bg-[#FBF4EC]/70 border-[#E9DDD0] opacity-80";

          return (
            <li key={step.key} className="relative flex gap-3.5 sm:gap-4">
              <div className="flex flex-col items-center shrink-0">
                <div
                  className={`w-8 h-8 rounded-full flex items-center justify-center border-2 z-10 transition-colors ${
                    step.state === "completed"
                      ? "bg-[#2F6B4F] border-[#2F6B4F] text-white"
                      : step.state === "current"
                        ? "bg-[#C24A18] border-[#C24A18] text-white ring-4 ring-blue-100"
                        : step.state === "attention"
                          ? "bg-amber-500 border-amber-500 text-white"
                          : "bg-[#FFFDFB] border-[#E9DDD0] text-slate-400"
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
                      step.state === "completed" ? "bg-[#2F6B4F]/60" : "bg-slate-200"
                    }`}
                    aria-hidden="true"
                  />
                )}
              </div>

              <div
                className={`flex-1 rounded-lg border p-3.5 sm:p-4 transition-all ${cardClass}`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-[#6B615A]">
                        Step {step.stepNumber}
                      </span>
                      <h4 className="text-sm font-bold text-[#15110E]">{step.title}</h4>
                    </div>
                    {step.timestamp ? (
                      <div className="inline-flex items-center gap-1 text-[11px] text-[#6B615A]">
                        <Clock className="w-3 h-3" aria-hidden="true" />
                        <span>{step.timestamp}</span>
                      </div>
                    ) : (
                      <div className="text-[11px] text-slate-400">Awaiting milestone</div>
                    )}
                  </div>

                  <span
                    className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-[11px] font-semibold border ${badgeClass}`}
                  >
                    {step.statusLabel}
                  </span>
                </div>

                <p className="mt-2 text-xs text-[#2B2420] leading-relaxed">{step.explanation}</p>

                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                  {step.department ? (
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#C24A18] bg-[#F7ECDF] px-2.5 py-1 rounded-md border border-[#E9DDD0]">
                      <Building2 className="w-3 h-3 text-[#C24A18]" aria-hidden="true" />
                      {step.department}
                    </span>
                  ) : (
                    <span />
                  )}

                  {hasExtra && (
                    <button
                      type="button"
                      onClick={() => setExpandedKey(isExpanded ? null : step.key)}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#C24A18] hover:underline cursor-pointer"
                    >
                      <span>{isExpanded ? "Hide audit details" : "Inspect audit details"}</span>
                      {isExpanded ? (
                        <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                    </button>
                  )}
                </div>

                {isExpanded && hasExtra && (
                  <div className="mt-3 pt-2.5 border-t border-[#E9DDD0] space-y-1.5 text-[11px] text-[#2B2420] animate-fade-slide-up">
                    {step.actor && (
                      <div>
                        <strong className="text-[#15110E]">Recorded Actor:</strong> {step.actor}
                      </div>
                    )}
                    {step.policyRationale && (
                      <div>
                        <strong className="text-[#15110E]">Policy Rule:</strong> {step.policyRationale}
                      </div>
                    )}
                    {step.evidence && step.evidence.length > 0 && (
                      <div>
                        <strong className="text-[#15110E]">Evidence:</strong>{" "}
                        {step.evidence.join(" • ")}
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
