"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  FlaskConical,
  GitBranch,
  History,
  Loader2,
  Lock,
  Play,
  Plus,
  RefreshCw,
  ShieldAlert,
  Unlock,
} from "lucide-react";
import type {
  GrievanceTaskView,
  TaskHandoffAlertRecord,
  TaskTransferRecord,
} from "@/lib/task-dependency-service";
import type { DepartmentRecord, SessionContext } from "@/lib/types";

interface WorkflowOverviewResponse {
  ok: boolean;
  grievanceId: string;
  tasks: GrievanceTaskView[];
  transfers: TaskTransferRecord[];
  alerts: TaskHandoffAlertRecord[];
  summary: {
    totalTasks: number;
    requiredTotal: number;
    requiredCompleted: number;
    canCloseGrievance: boolean;
    openLoopAlerts: number;
  };
}

const STATUS_STYLE: Record<string, string> = {
  READY: "bg-sky-50 text-sky-800 border-sky-200",
  IN_PROGRESS: "bg-amber-50 text-amber-800 border-amber-200",
  BLOCKED: "bg-slate-100 text-slate-700 border-slate-300",
  COMPLETED: "bg-emerald-50 text-emerald-800 border-emerald-200",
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
  const [newDeps, setNewDeps] = useState<string[]>([]);

  const [transferTaskId, setTransferTaskId] = useState<string | null>(null);
  const [transferDeptId, setTransferDeptId] = useState("D001");
  const [transferReason, setTransferReason] = useState("");

  const [resolveAlertTaskId, setResolveAlertTaskId] = useState<string | null>(null);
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
          text: "Loaded Burst-Pipe scenario: Task A (D002) & Task B (D005) are READY; Task C (D001) is BLOCKED until Task A completes.",
        });
      } else {
        const hop2Msg = json.hop2?.error || "Loop detected & frozen; senior responsibility assigned.";
        setFeedback({ type: "ok", text: `Loop Test complete — Hop 1 (D002→D001) allowed, Hop 2 stopped: ${hop2Msg}` });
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

  async function handleTaskAction(taskId: string, action: "START" | "COMPLETE") {
    setBusyKey(`${taskId}:${action}`);
    setFeedback(null);
    try {
      const res = await fetch(`/api/grievance-tasks/${encodeURIComponent(taskId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          progressNote: action === "COMPLETE" ? "Work verified & completed by owning department." : "Department team started work.",
          evidenceCountIncrement: action === "COMPLETE" ? 1 : 0,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", text: json.error || "Task update failed." });
        return;
      }
      await loadWorkflow();
      const unlocked = Array.isArray(json.unlockedTasks) ? json.unlockedTasks : [];
      setFeedback({
        type: "ok",
        text:
          unlocked.length > 0
            ? `Task completed! Auto-unlocked downstream task(s): ${unlocked.map((u: { task_code: string }) => u.task_code).join(", ")}.`
            : action === "COMPLETE"
              ? "Task marked COMPLETED."
              : "Task marked IN PROGRESS.",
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
      const res = await fetch(`/api/grievance-tasks/${encodeURIComponent(taskId)}/transfer`, {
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

  async function handleResolveLoop(e: React.FormEvent, taskId: string) {
    e.preventDefault();
    if (!resolveNote.trim()) return;
    setBusyKey(`${taskId}:RESOLVE_LOOP`);
    setFeedback(null);
    try {
      const res = await fetch(`/api/grievance-tasks/${encodeURIComponent(taskId)}/resolve-loop`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetDepartmentId: resolveDeptId,
          resolutionNote: resolveNote.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", text: json.error || "Could not resolve loop alert." });
        return;
      }
      setResolveAlertTaskId(null);
      setResolveNote("");
      await loadWorkflow();
      setFeedback({ type: "ok", text: `Senior override applied: loop cleared & responsibility assigned to ${resolveDeptId}.` });
      onWorkflowChanged?.();
    } finally {
      setBusyKey(null);
    }
  }

  const tasks = data?.tasks ?? [];
  const transfers = data?.transfers ?? [];
  const alerts = data?.alerts ?? [];
  const summary = data?.summary;
  const openAlerts = alerts.filter((a) => a.status === "OPEN");
  const isExpanded =
    manualExpanded || tasks.length > 0 || openAlerts.length > 0 || addOpen || demoOpen || Boolean(feedback);

  return (
    <div className="bg-white rounded-xl border border-[#E2E8F0] p-4 space-y-3">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <GitBranch className="w-4 h-4 text-[#2563EB]" />
          <span className="text-sm font-bold text-[#142B49]">
            Other Departments Needed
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
                ? `All ${summary.requiredTotal} tasks done`
                : `${summary.requiredCompleted}/${summary.requiredTotal} tasks done`}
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
              title="Demo & test presets"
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
          Only your department is handling this complaint right now. Click <strong className="text-[#142B49]">+ Add Department Task</strong> only if work from another department (like Water, Electricity, or Roads) is also needed.
        </p>
      ) : (
        <>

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

      {/* Collapsible E3 Demo Check Bar */}
      {demoOpen && (
        <div className="rounded-lg border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-3 space-y-2">
          <p className="text-[11px] text-[#475569] font-medium">
            Demo Check Presets (creates real linked tasks &amp; tests unchanged A → B → A loop guard in PostgreSQL):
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
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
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
                placeholder="e.g. Repair damaged road surface"
                className="w-full h-8 px-2.5 rounded-lg border border-[#CBD5E1] bg-white text-[#0F172A]"
              />
            </div>
          </div>
          <input
            type="text"
            value={newDesc}
            onChange={(e) => setNewDesc(e.target.value)}
            placeholder="Instructions / scope notes (optional)"
            className="w-full h-8 px-2.5 rounded-lg border border-[#CBD5E1] bg-white text-[#0F172A]"
          />
          {tasks.length > 0 && (
            <div>
              <span className="block font-semibold text-[#475569] mb-1">
                Blocked Until Prerequisite Tasks Complete (optional):
              </span>
              <div className="flex flex-wrap gap-2">
                {tasks.map((t) => (
                  <label key={t.task_id} className="inline-flex items-center gap-1.5 bg-white border border-[#E2E8F0] px-2 py-1 rounded-md cursor-pointer">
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
                  Hand-off Loop Stopped — Senior Officer Alert ({alert.task_code || alert.task_id})
                </p>
                <p className="mt-0.5 text-rose-900">{alert.reason}</p>
                <p className="mt-1 font-semibold">
                  Cycle: <span className="font-mono bg-white/80 px-1.5 py-0.5 rounded border border-rose-200">{alert.cycle_path}</span>
                  {" • "}Senior Responsible: <span className="underline">{alert.assigned_senior_name} ({alert.assigned_senior_user_id})</span>
                </p>
              </div>
            </div>
            {canResolveSeniorLoop ? (
              <button
                type="button"
                onClick={() =>
                  setResolveAlertTaskId((prev) => (prev === alert.task_id ? null : alert.task_id))
                }
                className="h-7 px-2.5 rounded-lg bg-rose-700 hover:bg-rose-800 text-white font-semibold shrink-0 cursor-pointer"
              >
                Senior Override &amp; Assign
              </button>
            ) : (
              <span className="px-2.5 py-1 rounded-lg bg-white/90 border border-rose-300 text-rose-900 text-[11px] font-semibold inline-flex items-center gap-1 shrink-0">
                <Lock className="w-3 h-3" />
                Login as {alert.assigned_senior_user_id} or Admin to Resolve
              </span>
            )}
          </div>

          {resolveAlertTaskId === alert.task_id && (
            <form
              onSubmit={(e) => void handleResolveLoop(e, alert.task_id)}
              className="bg-white rounded-lg border border-rose-200 p-2.5 flex flex-wrap items-center gap-2"
            >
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
                placeholder="Binding directive note..."
                className="flex-1 min-w-[180px] h-8 px-2.5 rounded-md border border-[#CBD5E1] text-xs"
              />
              <button
                type="submit"
                disabled={busyKey === `${alert.task_id}:RESOLVE_LOOP`}
                className="h-8 px-3 rounded-md bg-emerald-700 hover:bg-emerald-800 text-white font-semibold cursor-pointer"
              >
                Unfreeze &amp; Bind
              </button>
            </form>
          )}
        </div>
      ))}

      {/* Tasks List */}
      {loading && tasks.length === 0 ? (
        <div className="text-xs text-[#64748B] py-3">Loading multi-department workflow...</div>
      ) : tasks.length === 0 ? (
        <div className="text-xs text-[#64748B] bg-[#F8FAFC] rounded-lg border border-[#E2E8F0] px-3 py-2.5">
          No multi-department sub-tasks linked to {grievanceId} yet. Use <strong>Add Linked Task</strong> or <strong>E3 Demo Check</strong> above to coordinate multiple departments.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
          {tasks.map((task) => {
            const allowed = canActOnDeptTask(task);
            const isBlocked = task.status === "BLOCKED";
            const isFrozen = task.loop_frozen || task.status === "FROZEN_LOOP";
            const isDone = task.status === "COMPLETED";

            return (
              <div
                key={task.task_id}
                className="rounded-lg border border-[#E2E8F0] bg-[#FCFDFE] p-2.5 space-y-1.5 flex flex-col justify-between"
              >
                <div className="space-y-1">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-1">
                      <span className="px-1.5 py-0.5 rounded bg-[#142B49] text-white text-[10px] font-bold font-mono">
                        {task.task_code}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-[#EEF2FF] text-[#1E3A8A] border border-[#C7D2FE] text-[10px] font-semibold truncate max-w-[175px]">
                        {task.department_id} • {task.department_name}
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded-full border text-[10px] font-bold inline-flex items-center gap-1 ${
                          STATUS_STYLE[task.status] || STATUS_STYLE.READY
                        }`}
                      >
                        {isBlocked && <Lock className="w-2.5 h-2.5" />}
                        {task.status === "READY" && <Unlock className="w-2.5 h-2.5" />}
                        {task.status}
                      </span>
                    </div>
                    <p className="text-xs font-bold text-[#0F172A] leading-snug">{task.title}</p>
                    {task.description && (
                      <p className="text-[11px] text-[#475569] line-clamp-1" title={task.description}>
                        {task.description}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[10.5px] text-[#64748B]">
                      <span className="truncate">{task.assigned_owner_name || task.department_id}</span>
                      {task.due_date && (
                        <span className="inline-flex items-center gap-0.5">
                          <Clock className="w-2.5 h-2.5" /> {task.due_date}
                        </span>
                      )}
                      {task.senior_owner_name && (
                        <span className="text-rose-700 font-semibold">
                          Senior: {task.senior_owner_name}
                        </span>
                      )}
                      {task.blockedBy.length > 0 && (
                        <span className="text-amber-800 font-medium">
                          {isBlocked ? "Needs: " : "After: "}
                          {task.blockedBy.map((b) => `${b.task_code}`).join(", ")}
                        </span>
                      )}
                      {task.unlocks.length > 0 && (
                        <span className="text-sky-700 font-medium">
                          Unlocks: {task.unlocks.map((u) => u.task_code).join(", ")}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Actions */}
                  {!isDone && (
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0 text-[11px]">
                      {task.status === "READY" && (
                        <button
                          type="button"
                          disabled={!allowed || isFrozen || busyKey !== null}
                          onClick={() => void handleTaskAction(task.task_id, "START")}
                          className="h-7 px-2.5 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <Play className="w-3 h-3" /> Start
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={!allowed || isBlocked || isFrozen || busyKey !== null}
                        title={
                          isBlocked
                            ? "Blocked until upstream prerequisite task completes"
                            : !allowed
                              ? `Only ${task.department_id} or Admin can complete this task`
                              : undefined
                        }
                        onClick={() => void handleTaskAction(task.task_id, "COMPLETE")}
                        className="h-7 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-3 h-3" /> Complete
                      </button>
                      {session.role !== "DEPT_STAFF" && (
                        <button
                          type="button"
                          disabled={!allowed || isFrozen || busyKey !== null}
                          onClick={() => {
                            setTransferTaskId((prev) => (prev === task.task_id ? null : task.task_id));
                            setTransferDeptId(
                              departments.find((d) => d.department_id !== task.department_id)?.department_id || "D001"
                            );
                          }}
                          className="h-7 px-2.5 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F1F5F9] text-[#334155] font-semibold cursor-pointer disabled:opacity-50"
                        >
                          Transfer Dept
                        </button>
                      )}
                    </div>
                  )}
                </div>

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

      {/* Complete Transfer History Timeline (collapsible unless loop alert is open) */}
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
                      : tr.progress_detected
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-amber-100 text-amber-800"
                  }`}
                >
                  {tr.blocked_as_loop
                    ? "LOOP STOPPED"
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
