"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  FileText,
  FlaskConical,
  GitBranch,
  History,
  Link2,
  Loader2,
  Lock,
  Paperclip,
  Play,
  Plus,
  RefreshCw,
  Send,
  ShieldAlert,
  Unlock,
  UserPlus,
  XCircle,
} from "lucide-react";
import type {
  GrievanceTaskView,
  TaskHandoffAlertRecord,
  TaskTransferRecord,
} from "@/lib/task-dependency-service";
import type { DepartmentRecord, PriorityLevel, SessionContext } from "@/lib/types";

interface WorkflowOverviewResponse {
  ok: boolean;
  grievanceId: string;
  grievanceStatus?: string;
  tasks: GrievanceTaskView[];
  transfers: TaskTransferRecord[];
  alerts: TaskHandoffAlertRecord[];
  summary: {
    totalTasks: number;
    requiredTotal: number;
    requiredCompleted: number;
    progressPercent?: number;
    canCloseGrievance: boolean;
    openLoopAlerts: number;
  };
}

interface AssignableStaffOption {
  user_id: string;
  full_name: string;
  designation: string;
  onApprovedLeave: string | null;
}

const STATUS_STYLE: Record<string, string> = {
  AVAILABLE: "bg-sky-50 text-sky-800 border-sky-200",
  READY: "bg-sky-50 text-sky-800 border-sky-200",
  ASSIGNED: "bg-indigo-50 text-indigo-800 border-indigo-200",
  IN_PROGRESS: "bg-amber-50 text-amber-800 border-amber-200",
  SUBMITTED_FOR_APPROVAL: "bg-purple-50 text-purple-800 border-purple-200",
  RETURNED_FOR_CORRECTION: "bg-orange-50 text-orange-900 border-orange-300",
  BLOCKED: "bg-slate-100 text-slate-700 border-slate-300",
  COMPLETED: "bg-emerald-50 text-emerald-800 border-emerald-200",
  CANCELLED: "bg-zinc-100 text-zinc-600 border-zinc-300",
  NEEDS_SENIOR_REVIEW: "bg-rose-50 text-rose-800 border-rose-300",
  FROZEN_LOOP: "bg-rose-50 text-rose-800 border-rose-300",
};

export function MultiDeptWorkflowPanel({
  grievanceId,
  departments,
  session,
  onWorkflowChanged,
}: {
  grievanceId: string;
  departments: DepartmentRecord[];
  session: SessionContext;
  onWorkflowChanged?: () => void;
}) {
  const [data, setData] = useState<WorkflowOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [demoOpen, setDemoOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [manualExpanded, setManualExpanded] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [newDeptId, setNewDeptId] = useState(departments[0]?.department_id || "D001");
  const [newTitle, setNewTitle] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [newPriority, setNewPriority] = useState<PriorityLevel>("HIGH");
  const [newDeps, setNewDeps] = useState<string[]>([]);

  // Per-task inline modals
  const [transferTaskId, setTransferTaskId] = useState<string | null>(null);
  const [transferDeptId, setTransferDeptId] = useState("D001");
  const [transferReason, setTransferReason] = useState("");

  const [depTaskId, setDepTaskId] = useState<string | null>(null);
  const [depUpstreamId, setDepUpstreamId] = useState("");

  const [assignTaskId, setAssignTaskId] = useState<string | null>(null);
  const [assignStaffList, setAssignStaffList] = useState<AssignableStaffOption[]>([]);
  const [assignStaffId, setAssignStaffId] = useState("");

  const [submitTaskId, setSubmitTaskId] = useState<string | null>(null);
  const [submitWorkText, setSubmitWorkText] = useState("");
  const [submitRemarksText, setSubmitRemarksText] = useState("");
  const [submitFile, setSubmitFile] = useState<File | null>(null);

  const [returnTaskId, setReturnTaskId] = useState<string | null>(null);
  const [returnReason, setReturnReason] = useState("");

  const [resolveAlertId, setResolveAlertId] = useState<string | null>(null);
  const [resolveAction, setResolveAction] = useState<
    "ASSIGN_DEPARTMENT" | "APPROVE_TRANSFER" | "RETURN_FOR_CLARIFICATION"
  >("ASSIGN_DEPARTMENT");
  const [resolveDeptId, setResolveDeptId] = useState("D002");
  const [resolveNote, setResolveNote] = useState("");

  const loadWorkflow = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/grievances/${encodeURIComponent(grievanceId)}/tasks`, {
        cache: "no-store",
      });
      if (res.ok) {
        const json = (await res.json()) as WorkflowOverviewResponse;
        setData(json);
      }
    } catch {
      // keep previous state cleanly
    } finally {
      setLoading(false);
    }
  }, [grievanceId]);

  useEffect(() => {
    void loadWorkflow();
  }, [loadWorkflow]);

  const canActOnDeptTask = (task: GrievanceTaskView) => {
    if (session.role === "ADMIN" || session.role === "CATEGORY_OFFICER") return true;
    const myDepts = session.departmentIds?.length
      ? session.departmentIds
      : session.departmentId
        ? [session.departmentId]
        : [];
    return myDepts.includes(task.department_id);
  };

  const canResolveSeniorLoop =
    session.role === "ADMIN" ||
    session.role === "CATEGORY_OFFICER" ||
    session.departmentId === "D020" ||
    Boolean(session.departmentIds?.includes("D020"));

  async function runDemo(scenario: "BURST_PIPE" | "LOOP_TEST") {
    setBusyKey(scenario);
    setFeedback(null);
    try {
      const res = await fetch(`/api/grievances/${encodeURIComponent(grievanceId)}/tasks`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ demoScenario: scenario }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", text: json.error || "Failed to load demo scenario." });
        return;
      }
      if (json.overview) setData(json.overview);
      else await loadWorkflow();
      if (scenario === "BURST_PIPE") {
        setFeedback({
          type: "ok",
          text: "Loaded Burst-Pipe scenario: Task A (D002 Water) & Task B (D005 Electricity) are AVAILABLE in parallel; Task C (D001 Road) is BLOCKED until Task A completes & is approved.",
        });
      } else {
        const hop2Msg = json.hop2?.error || "Loop detected & set to NEEDS_SENIOR_REVIEW.";
        setFeedback({
          type: "ok",
          text: `Loop Test complete — Hop 1 (D002→D001) allowed, Hop 2 stopped: ${hop2Msg}`,
        });
      }
      onWorkflowChanged?.();
    } finally {
      setBusyKey(null);
    }
  }

  async function handleAddTask(e: React.FormEvent) {
    e.preventDefault();
    if (!newTitle.trim()) return;
    setBusyKey("ADD");
    setFeedback(null);
    try {
      const res = await fetch(`/api/grievances/${encodeURIComponent(grievanceId)}/tasks`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          departmentId: newDeptId,
          title: newTitle.trim(),
          description: newDesc.trim(),
          priority: newPriority,
          dependsOnTaskIds: newDeps,
          isRequired: true,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", text: json.error || "Could not create linked task." });
        return;
      }
      setNewTitle("");
      setNewDesc("");
      setNewDeps([]);
      setAddOpen(false);
      if (json.overview) setData(json.overview);
      else await loadWorkflow();
      setFeedback({ type: "ok", text: `Created ${json.taskCode} (${json.status}).` });
      onWorkflowChanged?.();
    } finally {
      setBusyKey(null);
    }
  }

  async function handleAddDependency(e: React.FormEvent, taskId: string) {
    e.preventDefault();
    if (!depUpstreamId) return;
    setBusyKey(`${taskId}:DEP`);
    setFeedback(null);
    try {
      const res = await fetch(`/api/tasks/${encodeURIComponent(taskId)}/dependencies`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dependsOnTaskId: depUpstreamId }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", text: json.error || "Could not add dependency." });
        return;
      }
      setDepTaskId(null);
      setDepUpstreamId("");
      await loadWorkflow();
      setFeedback({ type: "ok", text: `Dependency linked. Task status is now ${json.status}.` });
      onWorkflowChanged?.();
    } finally {
      setBusyKey(null);
    }
  }

  async function openAssignStaff(task: GrievanceTaskView) {
    if (assignTaskId === task.task_id) {
      setAssignTaskId(null);
      return;
    }
    setAssignTaskId(task.task_id);
    setAssignStaffId("");
    setAssignStaffList([]);
    try {
      const res = await fetch(
        `/api/field-staff/tasks?action=assignable-staff&departmentId=${encodeURIComponent(task.department_id)}`
      );
      if (res.ok) {
        const json = (await res.json()) as { staff?: AssignableStaffOption[] };
        const list = json.staff ?? [];
        setAssignStaffList(list);
        if (list.length > 0) setAssignStaffId(list[0].user_id);
      }
    } catch {
      // ignore
    }
  }

  async function handleAssignStaff(e: React.FormEvent, taskId: string) {
    e.preventDefault();
    if (!assignStaffId) return;
    setBusyKey(`${taskId}:ASSIGN`);
    setFeedback(null);
    try {
      const res = await fetch(`/api/tasks/${encodeURIComponent(taskId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "ASSIGN_STAFF",
          assignedStaffUserId: assignStaffId,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", text: json.error || "Unable to assign staff." });
        return;
      }
      setAssignTaskId(null);
      await loadWorkflow();
      setFeedback({
        type: "ok",
        text: `Assigned task to ${json.assignedStaffName} (synced to Field Staff Portal).`,
      });
      onWorkflowChanged?.();
    } finally {
      setBusyKey(null);
    }
  }

  async function handleTaskAction(
    taskId: string,
    action: "START" | "APPROVE_COMPLETION" | "RETURN_FOR_CORRECTION" | "OVERRIDE_UNBLOCK",
    extra?: { reason?: string; progressNote?: string }
  ) {
    setBusyKey(`${taskId}:${action}`);
    setFeedback(null);
    try {
      const res = await fetch(`/api/tasks/${encodeURIComponent(taskId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          progressNote:
            extra?.progressNote ??
            (action === "APPROVE_COMPLETION"
              ? "Work verified and approved by Departmental Officer."
              : action === "START"
                ? "Department team started work."
                : undefined),
          reason: extra?.reason,
          completionRemarks:
            action === "APPROVE_COMPLETION" ? "Verified & approved." : undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", text: json.error || "Task update failed." });
        return;
      }
      setReturnTaskId(null);
      setReturnReason("");
      await loadWorkflow();
      const unlocked = Array.isArray(json.unlockedTasks) ? json.unlockedTasks : [];
      setFeedback({
        type: "ok",
        text:
          unlocked.length > 0
            ? `Task approved as COMPLETED! Auto-unlocked downstream task(s): ${unlocked.map((u: { task_code: string }) => u.task_code).join(", ")}.`
            : action === "APPROVE_COMPLETION"
              ? "Task approved and marked COMPLETED."
              : action === "RETURN_FOR_CORRECTION"
                ? "Task returned for correction."
                : action === "OVERRIDE_UNBLOCK"
                  ? "Blocked task overridden to AVAILABLE."
                  : "Task marked IN_PROGRESS.",
      });
      onWorkflowChanged?.();
    } finally {
      setBusyKey(null);
    }
  }

  async function handleSubmitEvidence(e: React.FormEvent, taskId: string) {
    e.preventDefault();
    if (!submitWorkText.trim()) return;
    setBusyKey(`${taskId}:SUBMIT`);
    setFeedback(null);
    try {
      const form = new FormData();
      form.set("workPerformed", submitWorkText.trim());
      form.set("completionRemarks", submitRemarksText.trim() || submitWorkText.trim());
      form.set("submitForApproval", "true");
      if (submitFile) {
        form.append("files", submitFile);
      }
      const res = await fetch(`/api/tasks/${encodeURIComponent(taskId)}/evidence`, {
        method: "POST",
        body: form,
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", text: json.error || "Failed to submit for approval." });
        return;
      }
      setSubmitTaskId(null);
      setSubmitWorkText("");
      setSubmitRemarksText("");
      setSubmitFile(null);
      await loadWorkflow();
      setFeedback({
        type: "ok",
        text: "Evidence recorded and task moved to SUBMITTED_FOR_APPROVAL.",
      });
      onWorkflowChanged?.();
    } finally {
      setBusyKey(null);
    }
  }

  async function handleTransfer(e: React.FormEvent, taskId: string) {
    e.preventDefault();
    if (!transferReason.trim()) return;
    setBusyKey(`${taskId}:TRANSFER`);
    setFeedback(null);
    try {
      const res = await fetch(`/api/tasks/${encodeURIComponent(taskId)}/transfer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          toDepartmentId: transferDeptId,
          reason: transferReason.trim(),
        }),
      });
      const json = await res.json();
      await loadWorkflow();
      if (!res.ok) {
        setFeedback({ type: "err", text: json.error || "Transfer stopped." });
        if (json.loopDetected) {
          setTransferTaskId(null);
          setTransferReason("");
        }
        return;
      }
      setTransferTaskId(null);
      setTransferReason("");
      setFeedback({
        type: "ok",
        text: `Transferred task from ${json.fromDepartmentId} to ${json.toDepartmentId}.`,
      });
      onWorkflowChanged?.();
    } finally {
      setBusyKey(null);
    }
  }

  async function handleResolveAlert(e: React.FormEvent, alertId: string) {
    e.preventDefault();
    if (!resolveNote.trim()) return;
    setBusyKey(`${alertId}:RESOLVE`);
    setFeedback(null);
    try {
      const res = await fetch(`/api/handoff-alerts/${encodeURIComponent(alertId)}/resolve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: resolveAction,
          targetDepartmentId: resolveDeptId,
          remarks: resolveNote.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", text: json.error || "Could not resolve hand-off alert." });
        return;
      }
      setResolveAlertId(null);
      setResolveNote("");
      await loadWorkflow();
      setFeedback({
        type: "ok",
        text: `Senior decision applied (${resolveAction}) — ownership assigned to ${json.assignedDepartmentId}, status ${json.status}.`,
      });
      onWorkflowChanged?.();
    } finally {
      setBusyKey(null);
    }
  }

  const tasks = data?.tasks ?? [];
  const transfers = data?.transfers ?? [];
  const alerts = data?.alerts ?? [];
  const summary = data?.summary;
  const openAlerts = alerts.filter((a) => a.status !== "RESOLVED");
  const isExpanded =
    manualExpanded || tasks.length > 0 || openAlerts.length > 0 || addOpen || demoOpen || Boolean(feedback);

  // Separate parallel & sequential tasks for the visual workflow graph
  const sequentialSources = tasks.filter((t) => t.unlocks.length > 0);
  const parallelIndependent = tasks.filter((t) => t.blockedBy.length === 0 && t.unlocks.length === 0);

  return (
    <div className="bg-white rounded-xl border border-[#E2E8F0] p-4 space-y-3">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <GitBranch className="w-4 h-4 text-[#2563EB]" />
          <span className="text-sm font-bold text-[#142B49]">
            Multi-Department Tasks &amp; Dependency Workflow
          </span>
          {summary && summary.requiredTotal > 0 ? (
            <span
              className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                summary.canCloseGrievance
                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                  : "bg-amber-50 text-amber-800 border-amber-200"
              }`}
            >
              {summary.canCloseGrievance
                ? `All ${summary.requiredTotal} required tasks completed`
                : `${summary.requiredCompleted}/${summary.requiredTotal} required tasks done (${summary.progressPercent ?? 0}%)`}
            </span>
          ) : (
            <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 text-slate-600">
              Single department
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {isExpanded && (
            <button
              type="button"
              onClick={() => setDemoOpen((v) => !v)}
              className="h-7 px-2.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] hover:bg-[#F1F5F9] text-[11px] font-medium text-[#475569] inline-flex items-center gap-1 cursor-pointer"
            >
              <FlaskConical className="w-3 h-3 text-[#C24A18]" />
              Test Demo
              {demoOpen ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
            </button>
          )}
          {session.role !== "DEPT_STAFF" && (
            <button
              type="button"
              onClick={() => {
                setAddOpen((v) => !v);
                setManualExpanded(true);
              }}
              className="h-7 px-2.5 rounded-lg bg-[#142B49] hover:bg-[#1E3A5F] text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3 h-3" />
              Add Department Task
            </button>
          )}
          {tasks.length === 0 && openAlerts.length === 0 && (
            <button
              type="button"
              onClick={() => setManualExpanded((v) => !v)}
              className="h-7 px-2 rounded-lg border border-[#E2E8F0] text-[11px] font-medium text-[#475569] hover:bg-[#F8FAFC] inline-flex items-center gap-1 cursor-pointer"
            >
              {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          )}
          {isExpanded && (
            <button
              type="button"
              onClick={() => void loadWorkflow()}
              aria-label="Refresh linked tasks"
              className="h-7 w-7 rounded-lg border border-[#E2E8F0] text-[#64748B] hover:text-[#142B49] inline-flex items-center justify-center cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            </button>
          )}
        </div>
      </div>

      {!isExpanded ? (
        <p className="text-xs text-[#64748B]">
          Only one department is handling this complaint right now. Click{" "}
          <strong className="text-[#142B49]">+ Add Department Task</strong> if additional departments (e.g., Water Supply, Electricity, Public Works) need coordinated sequential or parallel tasks.
        </p>
      ) : (
        <>
          {/* Progress Indicator Bar */}
          {summary && summary.totalTasks > 0 && (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] text-[#475569]">
                <span className="font-semibold">
                  Grievance Multi-Dept Completion Progress
                </span>
                <span className="font-mono font-bold text-[#142B49]">
                  {summary.requiredCompleted}/{summary.requiredTotal} Required ({summary.progressPercent ?? 0}%)
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden border border-slate-200">
                <div
                  className={`h-full transition-all duration-300 ${
                    summary.canCloseGrievance ? "bg-emerald-600" : "bg-[#2563EB]"
                  }`}
                  style={{ width: `${summary.progressPercent ?? 0}%` }}
                />
              </div>
            </div>
          )}

          {/* Visual Dependency Flow Diagram */}
          {tasks.length > 0 && (sequentialSources.length > 0 || parallelIndependent.length > 0) && (
            <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-2.5 space-y-1.5 text-[11px]">
              <div className="font-bold text-[#334155] flex items-center gap-1.5">
                <GitBranch className="w-3.5 h-3.5 text-[#2563EB]" />
                Execution Dependency Graph
              </div>
              <div className="flex flex-wrap gap-2">
                {sequentialSources.map((src) => (
                  <div
                    key={`flow-${src.task_id}`}
                    className="inline-flex flex-wrap items-center gap-1.5 bg-white border border-[#E2E8F0] rounded-lg px-2.5 py-1.5"
                  >
                    <span className="font-semibold text-[#0F172A]">
                      {src.department_name} ({src.task_code})
                    </span>
                    <span className={`px-1.5 py-0.2 rounded border text-[10px] font-bold ${STATUS_STYLE[src.status] || STATUS_STYLE.AVAILABLE}`}>
                      {src.status}
                    </span>
                    <ArrowRight className="w-3.5 h-3.5 text-[#64748B]" />
                    {src.unlocks.map((u) => (
                      <span key={u.task_id} className="inline-flex items-center gap-1">
                        <span className="font-semibold text-[#0F172A]">
                          {u.department_id} ({u.task_code})
                        </span>
                        <span className={`px-1.5 py-0.2 rounded border text-[10px] font-bold ${STATUS_STYLE[u.status] || STATUS_STYLE.BLOCKED}`}>
                          {u.status}
                        </span>
                      </span>
                    ))}
                  </div>
                ))}
                {parallelIndependent.map((par) => (
                  <div
                    key={`par-${par.task_id}`}
                    className="inline-flex items-center gap-1.5 bg-white border border-dashed border-sky-300 rounded-lg px-2.5 py-1.5"
                  >
                    <span className="px-1.5 py-0.2 rounded bg-sky-100 text-sky-900 font-bold text-[10px]">
                      PARALLEL
                    </span>
                    <span className="font-semibold text-[#0F172A]">
                      {par.department_name} ({par.task_code})
                    </span>
                    <span className={`px-1.5 py-0.2 rounded border text-[10px] font-bold ${STATUS_STYLE[par.status] || STATUS_STYLE.AVAILABLE}`}>
                      {par.status}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Feedback Banner */}
          {feedback && (
            <div
              className={`rounded-lg border px-3 py-2 text-xs font-medium flex items-start gap-2 ${
                feedback.type === "ok"
                  ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                  : "bg-rose-50 border-rose-200 text-rose-900"
              }`}
            >
              {feedback.type === "ok" ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <span>{feedback.text}</span>
            </div>
          )}

          {/* Collapsible Demo Check Bar */}
          {demoOpen && (
            <div className="rounded-lg border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-3 space-y-2">
              <p className="text-[11px] text-[#475569] font-medium">
                Extension 03 Demonstration Scenarios (persisted in PostgreSQL):
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busyKey !== null}
                  onClick={() => void runDemo("BURST_PIPE")}
                  className="h-8 px-3 rounded-lg bg-[#C24A18] hover:bg-[#A63D12] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  {busyKey === "BURST_PIPE" && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Load Burst-Pipe Scenario (D002 + D005 ∥ → D001)
                </button>
                <button
                  type="button"
                  disabled={busyKey !== null}
                  onClick={() => void runDemo("LOOP_TEST")}
                  className="h-8 px-3 rounded-lg bg-[#1E293B] hover:bg-[#0F172A] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  {busyKey === "LOOP_TEST" && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Run Unchanged A → B → A Loop Test
                </button>
              </div>
            </div>
          )}

          {/* Add Linked Task Form */}
          {addOpen && (
            <form onSubmit={handleAddTask} className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 space-y-2.5 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div>
                  <label className="block font-semibold text-[#475569] mb-1">Owning Department</label>
                  <select
                    value={newDeptId}
                    onChange={(e) => setNewDeptId(e.target.value)}
                    className="w-full h-8 px-2 rounded-lg border border-[#CBD5E1] bg-white text-[#0F172A]"
                  >
                    {departments.map((d) => (
                      <option key={d.department_id} value={d.department_id}>
                        {d.department_id} • {d.department_name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-[#475569] mb-1">Task Title</label>
                  <input
                    type="text"
                    required
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder="e.g. Repair damaged road"
                    className="w-full h-8 px-2.5 rounded-lg border border-[#CBD5E1] bg-white text-[#0F172A]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#475569] mb-1">Priority</label>
                  <select
                    value={newPriority}
                    onChange={(e) => setNewPriority(e.target.value as PriorityLevel)}
                    className="w-full h-8 px-2 rounded-lg border border-[#CBD5E1] bg-white text-[#0F172A]"
                  >
                    <option value="CRITICAL">CRITICAL</option>
                    <option value="HIGH">HIGH</option>
                    <option value="MEDIUM">MEDIUM</option>
                    <option value="LOW">LOW</option>
                  </select>
                </div>
              </div>
              <input
                type="text"
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder="Task description / scope instructions"
                className="w-full h-8 px-2.5 rounded-lg border border-[#CBD5E1] bg-white text-[#0F172A]"
              />
              {tasks.length > 0 && (
                <div>
                  <span className="block font-semibold text-[#475569] mb-1">
                    Blocked Until Prerequisite Tasks Are Approved &amp; Completed (optional):
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {tasks.map((t) => (
                      <label
                        key={t.task_id}
                        className="inline-flex items-center gap-1.5 bg-white border border-[#E2E8F0] px-2 py-1 rounded-md cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={newDeps.includes(t.task_id)}
                          onChange={(e) =>
                            setNewDeps((prev) =>
                              e.target.checked ? [...prev, t.task_id] : prev.filter((x) => x !== t.task_id)
                            )
                          }
                        />
                        <span>
                          {t.task_code}: {t.department_id} ({t.status})
                        </span>
                      </label>
                    ))}
                  </div>
                </div>
              )}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAddOpen(false)}
                  className="h-8 px-3 rounded-lg border border-[#CBD5E1] bg-white text-[#475569] font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busyKey === "ADD"}
                  className="h-8 px-3 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-semibold cursor-pointer disabled:opacity-60"
                >
                  {busyKey === "ADD" ? "Saving..." : "Create Linked Task"}
                </button>
              </div>
            </form>
          )}

          {/* Senior Hand-off Loop Alerts */}
          {openAlerts.map((alert) => (
            <div
              key={alert.alert_id}
              className="rounded-xl border border-rose-300 bg-rose-50/90 p-3 space-y-2 text-xs text-rose-950"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex items-start gap-2">
                  <ShieldAlert className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold">
                      Hand-off Loop Alert ({alert.alert_id}) — {alert.task_code || alert.task_id} [{alert.status}]
                    </p>
                    <p className="mt-0.5 text-rose-900">{alert.reason}</p>
                    <p className="mt-1 font-semibold">
                      Cycle:{" "}
                      <span className="font-mono bg-white/80 px-1.5 py-0.5 rounded border border-rose-200">
                        {alert.cycle_path}
                      </span>
                      {" • "}Accountable Dept: <span className="font-mono">{alert.accountable_department_id || "Preserved"}</span>
                      {" • "}Senior Reviewer: <span className="underline">{alert.assigned_senior_name} ({alert.assigned_senior_user_id})</span>
                    </p>
                  </div>
                </div>
                {canResolveSeniorLoop ? (
                  <button
                    type="button"
                    onClick={() =>
                      setResolveAlertId((prev) => (prev === alert.alert_id ? null : alert.alert_id))
                    }
                    className="h-7 px-2.5 rounded-lg bg-rose-700 hover:bg-rose-800 text-white font-semibold shrink-0 cursor-pointer"
                  >
                    Senior Review &amp; Resolve
                  </button>
                ) : (
                  <span className="px-2.5 py-1 rounded-lg bg-white/90 border border-rose-300 text-rose-900 text-[11px] font-semibold inline-flex items-center gap-1 shrink-0">
                    <Lock className="w-3 h-3" />
                    Senior Officer ({alert.assigned_senior_user_id}) or Admin Required
                  </span>
                )}
              </div>

              {resolveAlertId === alert.alert_id && (
                <form
                  onSubmit={(e) => void handleResolveAlert(e, alert.alert_id)}
                  className="bg-white rounded-lg border border-rose-200 p-2.5 flex flex-wrap items-center gap-2"
                >
                  <select
                    value={resolveAction}
                    onChange={(e) =>
                      setResolveAction(
                        e.target.value as
                          | "ASSIGN_DEPARTMENT"
                          | "APPROVE_TRANSFER"
                          | "RETURN_FOR_CLARIFICATION"
                      )
                    }
                    className="h-8 px-2 rounded-md border border-[#CBD5E1] text-xs font-semibold"
                  >
                    <option value="ASSIGN_DEPARTMENT">Assign Responsible Dept</option>
                    <option value="APPROVE_TRANSFER">Approve Transfer</option>
                    <option value="RETURN_FOR_CLARIFICATION">Return for Clarification</option>
                  </select>
                  <select
                    value={resolveDeptId}
                    onChange={(e) => setResolveDeptId(e.target.value)}
                    className="h-8 px-2 rounded-md border border-[#CBD5E1] text-xs"
                  >
                    {departments.map((d) => (
                      <option key={d.department_id} value={d.department_id}>
                        {d.department_id} • {d.department_name}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    required
                    value={resolveNote}
                    onChange={(e) => setResolveNote(e.target.value)}
                    placeholder="Mandatory senior decision remarks..."
                    className="flex-1 min-w-[180px] h-8 px-2.5 rounded-md border border-[#CBD5E1] text-xs"
                  />
                  <button
                    type="submit"
                    disabled={busyKey === `${alert.alert_id}:RESOLVE`}
                    className="h-8 px-3 rounded-md bg-emerald-700 hover:bg-emerald-800 text-white font-semibold cursor-pointer"
                  >
                    Resolve Alert
                  </button>
                </form>
              )}
            </div>
          ))}

          {/* Tasks Grid */}
          {loading && tasks.length === 0 ? (
            <div className="text-xs text-[#64748B] py-3">Loading multi-department workflow...</div>
          ) : tasks.length === 0 ? (
            <div className="text-xs text-[#64748B] bg-[#F8FAFC] rounded-lg border border-[#E2E8F0] px-3 py-2.5">
              No multi-department tasks linked to {grievanceId} yet.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {tasks.map((task) => {
                const allowed = canActOnDeptTask(task);
                const isBlocked = task.status === "BLOCKED";
                const isFrozen = task.loop_frozen || task.needs_senior_review || task.status === "NEEDS_SENIOR_REVIEW";
                const isDone = task.status === "COMPLETED";
                const isCancelled = task.status === "CANCELLED";
                const canStart =
                  task.status === "AVAILABLE" ||
                  task.status === "ASSIGNED" ||
                  task.status === "RETURNED_FOR_CORRECTION";
                const canSubmitApproval =
                  task.status === "AVAILABLE" ||
                  task.status === "ASSIGNED" ||
                  task.status === "IN_PROGRESS" ||
                  task.status === "RETURNED_FOR_CORRECTION";

                return (
                  <div
                    key={task.task_id}
                    className="rounded-lg border border-[#E2E8F0] bg-[#FCFDFE] p-3 space-y-2 flex flex-col justify-between"
                  >
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-1">
                        <span className="px-1.5 py-0.5 rounded bg-[#142B49] text-white text-[10px] font-bold font-mono">
                          {task.task_code}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-[#EEF2FF] text-[#1E3A8A] border border-[#C7D2FE] text-[10px] font-semibold truncate max-w-[180px]">
                          {task.department_id} • {task.department_name}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded-full border text-[10px] font-bold inline-flex items-center gap-1 ${
                            STATUS_STYLE[task.status] || STATUS_STYLE.AVAILABLE
                          }`}
                        >
                          {isBlocked && <Lock className="w-2.5 h-2.5" />}
                          {task.status === "AVAILABLE" && <Unlock className="w-2.5 h-2.5" />}
                          {task.status}
                        </span>
                      </div>

                      <p className="text-xs font-bold text-[#0F172A] leading-snug">{task.title}</p>
                      {task.description && (
                        <p className="text-[11px] text-[#475569]">{task.description}</p>
                      )}

                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[10.5px] text-[#64748B]">
                        <span>Officer: {task.assigned_owner_name || task.department_id}</span>
                        {task.assigned_staff_name && (
                          <span className="text-indigo-700 font-semibold">
                            Staff: {task.assigned_staff_name}
                          </span>
                        )}
                        {task.due_date && (
                          <span className="inline-flex items-center gap-0.5">
                            <Clock className="w-2.5 h-2.5" /> Due {task.due_date}
                          </span>
                        )}
                        {task.blockedBy.length > 0 && (
                          <span className="text-amber-800 font-medium">
                            {isBlocked ? "Blocked by: " : "Depends on: "}
                            {task.blockedBy.map((b) => `${b.task_code} (${b.status})`).join(", ")}
                          </span>
                        )}
                        {task.unlocks.length > 0 && (
                          <span className="text-sky-700 font-medium">
                            Unlocks: {task.unlocks.map((u) => u.task_code).join(", ")}
                          </span>
                        )}
                      </div>

                      {task.progress_note && (
                        <p className="text-[11px] text-[#0F766E] bg-teal-50/70 rounded px-2 py-1 border border-teal-100">
                          {task.progress_note}
                        </p>
                      )}
                      {task.reviewer_comment && (
                        <p className="text-[11px] text-[#475569] bg-slate-50 rounded px-2 py-1 border border-slate-200">
                          Review: {task.reviewer_comment}
                        </p>
                      )}

                      {task.evidence && task.evidence.length > 0 && (
                        <div className="space-y-1 pt-1">
                          {task.evidence.slice(0, 3).map((ev) => (
                            <div
                              key={ev.evidence_id}
                              className="flex items-center justify-between gap-2 text-[10.5px] bg-white border border-slate-200 rounded px-2 py-1"
                            >
                              <span className="truncate font-medium text-[#334155]">
                                <Paperclip className="w-3 h-3 inline mr-1 text-slate-500" />
                                {ev.work_performed || ev.file_name || ev.evidence_id}
                              </span>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <span className="text-[9.5px] font-bold px-1.5 rounded bg-slate-100 text-slate-700">
                                  {ev.review_status}
                                </span>
                                {ev.storage_path && (
                                  <a
                                    href={`/api/tasks/evidence/${encodeURIComponent(ev.evidence_id)}`}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="text-[#2563EB] hover:underline inline-flex items-center gap-0.5"
                                  >
                                    <FileText className="w-3 h-3" /> View
                                  </a>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Action Buttons */}
                    {!isDone && !isCancelled && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[11px]">
                        {session.role !== "DEPT_STAFF" && !isBlocked && !isFrozen && (
                          <button
                            type="button"
                            disabled={!allowed || busyKey !== null}
                            onClick={() => void openAssignStaff(task)}
                            className="h-7 px-2 rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-900 font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            <UserPlus className="w-3 h-3" /> Assign Staff
                          </button>
                        )}
                        {canStart && !isFrozen && (
                          <button
                            type="button"
                            disabled={!allowed || busyKey !== null}
                            onClick={() => void handleTaskAction(task.task_id, "START")}
                            className="h-7 px-2 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            <Play className="w-3 h-3" /> Start
                          </button>
                        )}
                        {canSubmitApproval && !isFrozen && (
                          <button
                            type="button"
                            disabled={!allowed || busyKey !== null}
                            onClick={() =>
                              setSubmitTaskId((prev) => (prev === task.task_id ? null : task.task_id))
                            }
                            className="h-7 px-2 rounded-lg border border-purple-300 bg-purple-50 hover:bg-purple-100 text-purple-900 font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            <Send className="w-3 h-3" /> Submit Evidence
                          </button>
                        )}
                        {session.role !== "DEPT_STAFF" && !isBlocked && !isFrozen && (
                          <>
                            <button
                              type="button"
                              disabled={!allowed || busyKey !== null}
                              onClick={() => void handleTaskAction(task.task_id, "APPROVE_COMPLETION")}
                              className="h-7 px-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                            >
                              <CheckCircle2 className="w-3 h-3" /> Approve
                            </button>
                            <button
                              type="button"
                              disabled={!allowed || busyKey !== null}
                              onClick={() =>
                                setReturnTaskId((prev) => (prev === task.task_id ? null : task.task_id))
                              }
                              className="h-7 px-2 rounded-lg border border-orange-300 bg-orange-50 hover:bg-orange-100 text-orange-900 font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                            >
                              <XCircle className="w-3 h-3" /> Return
                            </button>
                          </>
                        )}
                        {isBlocked && canResolveSeniorLoop && (
                          <button
                            type="button"
                            disabled={busyKey !== null}
                            onClick={() => {
                              const reason = window.prompt("Mandatory reason to override BLOCKED prerequisite:");
                              if (reason?.trim()) {
                                void handleTaskAction(task.task_id, "OVERRIDE_UNBLOCK", { reason: reason.trim() });
                              }
                            }}
                            className="h-7 px-2 rounded-lg border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-900 font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Unlock className="w-3 h-3" /> Senior Unblock
                          </button>
                        )}
                        {session.role !== "DEPT_STAFF" && (
                          <>
                            <button
                              type="button"
                              disabled={!allowed || isFrozen || busyKey !== null}
                              onClick={() => {
                                setTransferTaskId((prev) => (prev === task.task_id ? null : task.task_id));
                                setTransferDeptId(
                                  departments.find((d) => d.department_id !== task.department_id)?.department_id || "D001"
                                );
                              }}
                              className="h-7 px-2 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F1F5F9] text-[#334155] font-semibold cursor-pointer disabled:opacity-50"
                            >
                              Transfer Dept
                            </button>
                            <button
                              type="button"
                              disabled={busyKey !== null}
                              onClick={() => {
                                setDepTaskId((prev) => (prev === task.task_id ? null : task.task_id));
                                const firstCandidate = tasks.find((cand) => cand.task_id !== task.task_id)?.task_id || "";
                                setDepUpstreamId(firstCandidate);
                              }}
                              className="h-7 px-2 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F1F5F9] text-[#334155] font-semibold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Link2 className="w-3 h-3" /> Add Dep
                            </button>
                          </>
                        )}
                      </div>
                    )}

                    {/* Inline Assign Staff Form */}
                    {assignTaskId === task.task_id && (
                      <form
                        onSubmit={(e) => void handleAssignStaff(e, task.task_id)}
                        className="pt-2 border-t border-[#E2E8F0] flex flex-wrap items-center gap-2 text-xs"
                      >
                        <select
                          value={assignStaffId}
                          onChange={(e) => setAssignStaffId(e.target.value)}
                          required
                          className="flex-1 min-w-[160px] h-8 px-2 rounded-lg border border-[#CBD5E1] bg-white"
                        >
                          {assignStaffList.length === 0 ? (
                            <option value="">No active field staff in {task.department_id}</option>
                          ) : (
                            assignStaffList.map((s) => (
                              <option key={s.user_id} value={s.user_id}>
                                {s.full_name} ({s.designation}){s.onApprovedLeave ? " [On Leave]" : ""}
                              </option>
                            ))
                          )}
                        </select>
                        <button
                          type="submit"
                          disabled={!assignStaffId || busyKey === `${task.task_id}:ASSIGN`}
                          className="h-8 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold cursor-pointer disabled:opacity-50"
                        >
                          Assign
                        </button>
                      </form>
                    )}

                    {/* Inline Submit Evidence Form */}
                    {submitTaskId === task.task_id && (
                      <form
                        onSubmit={(e) => void handleSubmitEvidence(e, task.task_id)}
                        className="pt-2 border-t border-[#E2E8F0] space-y-2 text-xs"
                      >
                        <input
                          type="text"
                          required
                          value={submitWorkText}
                          onChange={(e) => setSubmitWorkText(e.target.value)}
                          placeholder="Work performed summary..."
                          className="w-full h-8 px-2.5 rounded-lg border border-[#CBD5E1] bg-white"
                        />
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="text"
                            value={submitRemarksText}
                            onChange={(e) => setSubmitRemarksText(e.target.value)}
                            placeholder="Completion remarks (optional)"
                            className="flex-1 min-w-[140px] h-8 px-2.5 rounded-lg border border-[#CBD5E1] bg-white"
                          />
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp,application/pdf"
                            onChange={(e) => setSubmitFile(e.target.files?.[0] ?? null)}
                            className="text-[11px] max-w-[180px]"
                          />
                          <button
                            type="submit"
                            disabled={busyKey === `${task.task_id}:SUBMIT`}
                            className="h-8 px-3 rounded-lg bg-purple-700 hover:bg-purple-800 text-white font-semibold cursor-pointer"
                          >
                            Submit
                          </button>
                        </div>
                      </form>
                    )}

                    {/* Inline Return for Correction Form */}
                    {returnTaskId === task.task_id && (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void handleTaskAction(task.task_id, "RETURN_FOR_CORRECTION", {
                            reason: returnReason,
                          });
                        }}
                        className="pt-2 border-t border-[#E2E8F0] flex flex-wrap items-center gap-2 text-xs"
                      >
                        <input
                          type="text"
                          required
                          value={returnReason}
                          onChange={(e) => setReturnReason(e.target.value)}
                          placeholder="Mandatory correction reason..."
                          className="flex-1 min-w-[160px] h-8 px-2.5 rounded-lg border border-[#CBD5E1] bg-white"
                        />
                        <button
                          type="submit"
                          disabled={busyKey === `${task.task_id}:RETURN_FOR_CORRECTION`}
                          className="h-8 px-3 rounded-lg bg-orange-600 hover:bg-orange-700 text-white font-semibold cursor-pointer"
                        >
                          Return Task
                        </button>
                      </form>
                    )}

                    {/* Inline Add Dependency Form */}
                    {depTaskId === task.task_id && (
                      <form
                        onSubmit={(e) => void handleAddDependency(e, task.task_id)}
                        className="pt-2 border-t border-[#E2E8F0] flex flex-wrap items-center gap-2 text-xs"
                      >
                        <span className="font-semibold text-[#475569]">Depends on:</span>
                        <select
                          value={depUpstreamId}
                          onChange={(e) => setDepUpstreamId(e.target.value)}
                          className="flex-1 min-w-[150px] h-8 px-2 rounded-lg border border-[#CBD5E1] bg-white"
                        >
                          {tasks
                            .filter((t) => t.task_id !== task.task_id)
                            .map((t) => (
                              <option key={t.task_id} value={t.task_id}>
                                {t.task_code} • {t.department_id} ({t.status})
                              </option>
                            ))}
                        </select>
                        <button
                          type="submit"
                          disabled={!depUpstreamId || busyKey === `${task.task_id}:DEP`}
                          className="h-8 px-3 rounded-lg bg-[#142B49] hover:bg-[#1E3A5F] text-white font-semibold cursor-pointer"
                        >
                          Link
                        </button>
                      </form>
                    )}

                    {/* Inline Transfer Form */}
                    {transferTaskId === task.task_id && (
                      <form
                        onSubmit={(e) => void handleTransfer(e, task.task_id)}
                        className="pt-2 border-t border-[#E2E8F0] flex flex-wrap items-center gap-2 text-xs"
                      >
                        <span className="font-semibold text-[#475569]">Hand-off to:</span>
                        <select
                          value={transferDeptId}
                          onChange={(e) => setTransferDeptId(e.target.value)}
                          className="h-8 px-2 rounded-lg border border-[#CBD5E1] bg-white"
                        >
                          {departments
                            .filter((d) => d.department_id !== task.department_id)
                            .map((d) => (
                              <option key={d.department_id} value={d.department_id}>
                                {d.department_id} • {d.department_name}
                              </option>
                            ))}
                        </select>
                        <input
                          type="text"
                          required
                          value={transferReason}
                          onChange={(e) => setTransferReason(e.target.value)}
                          placeholder="Transfer reason..."
                          className="flex-1 min-w-[160px] h-8 px-2.5 rounded-lg border border-[#CBD5E1] bg-white"
                        />
                        <button
                          type="submit"
                          disabled={busyKey === `${task.task_id}:TRANSFER`}
                          className="h-8 px-3 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-semibold cursor-pointer disabled:opacity-60"
                        >
                          Confirm Transfer
                        </button>
                      </form>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Transfer History Timeline */}
          {transfers.length > 0 && (
            <div className="pt-2 border-t border-[#E2E8F0] space-y-1.5">
              <button
                type="button"
                onClick={() => setHistoryOpen((v) => !v)}
                className="flex items-center justify-between w-full text-xs font-bold text-[#334155] hover:text-[#142B49] cursor-pointer"
              >
                <span className="inline-flex items-center gap-1.5">
                  <History className="w-3.5 h-3.5 text-[#64748B]" />
                  Department Transfer History ({transfers.length})
                </span>
                {historyOpen || openAlerts.length > 0 ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
              {(historyOpen || openAlerts.length > 0) && (
                <div className="space-y-1">
                  {transfers.map((tr) => (
                    <div
                      key={tr.transfer_id}
                      className={`text-[11px] px-2.5 py-1.5 rounded-lg border flex flex-wrap items-center justify-between gap-2 ${
                        tr.blocked_as_loop
                          ? "bg-rose-50 border-rose-200 text-rose-900"
                          : "bg-[#F8FAFC] border-[#E2E8F0] text-[#334155]"
                      }`}
                    >
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono font-bold">{tr.task_code || tr.task_id}</span>
                        <span className="font-semibold">{tr.from_department_id}</span>
                        <ArrowRight className="w-3 h-3" />
                        <span className="font-semibold">{tr.to_department_id}</span>
                        <span>• {tr.reason}</span>
                      </div>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                          tr.blocked_as_loop
                            ? "bg-rose-700 text-white"
                            : tr.transfer_status === "SENIOR_APPROVED"
                              ? "bg-indigo-100 text-indigo-800"
                              : tr.progress_detected
                                ? "bg-emerald-100 text-emerald-800"
                                : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {tr.blocked_as_loop
                          ? "LOOP STOPPED"
                          : tr.transfer_status === "SENIOR_APPROVED"
                            ? "Senior Directed"
                            : tr.progress_detected
                              ? "Progress Recorded"
                              : "Unchanged State"}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
