"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  GitBranch,
  Lock,
  Play,
  RefreshCw,
  Send,
} from "lucide-react";
import type { GrievanceTaskView } from "@/lib/task-dependency-service";

export function StaffMultiDeptTasksPanel({
  currentUserId,
  onUpdated,
}: {
  currentUserId?: string | null;
  onUpdated?: () => void;
}) {
  const [tasks, setTasks] = useState<Array<GrievanceTaskView & { taluka?: string; locality?: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [submitId, setSubmitId] = useState<string | null>(null);
  const [workPerformed, setWorkPerformed] = useState("");
  const [remarks, setRemarks] = useState("");
  const [file, setFile] = useState<File | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/department-tasks", { cache: "no-store" });
      if (res.ok) {
        const json = (await res.json()) as {
          tasks?: Array<GrievanceTaskView & { taluka?: string; locality?: string }>;
        };
        setTasks(json.tasks ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleStart(taskId: string) {
    setBusyId(taskId);
    setMsg(null);
    try {
      const res = await fetch(`/api/tasks/${encodeURIComponent(taskId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "START",
          progressNote: "Accepted and started by Department Field Staff.",
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setMsg({ type: "err", text: json.error || "Unable to start task." });
        return;
      }
      setMsg({ type: "ok", text: "Task accepted & marked IN_PROGRESS." });
      await load();
      onUpdated?.();
    } finally {
      setBusyId(null);
    }
  }

  async function handleSubmit(e: React.FormEvent, taskId: string) {
    e.preventDefault();
    if (!workPerformed.trim()) return;
    setBusyId(taskId);
    setMsg(null);
    try {
      const form = new FormData();
      form.set("workPerformed", workPerformed.trim());
      form.set("completionRemarks", remarks.trim() || workPerformed.trim());
      form.set("submitForApproval", "true");
      if (file) form.append("files", file);

      const res = await fetch(`/api/tasks/${encodeURIComponent(taskId)}/evidence`, {
        method: "POST",
        body: form,
      });
      const json = await res.json();
      if (!res.ok) {
        setMsg({ type: "err", text: json.error || "Failed to submit completion evidence." });
        return;
      }
      setSubmitId(null);
      setWorkPerformed("");
      setRemarks("");
      setFile(null);
      setMsg({ type: "ok", text: "Evidence uploaded and submitted for Officer Approval." });
      await load();
      onUpdated?.();
    } finally {
      setBusyId(null);
    }
  }

  if (!loading && tasks.length === 0) return null;

  return (
    <div className="rounded-2xl border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-slate-900 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <GitBranch className="w-4 h-4 text-[#2563EB]" />
          <h3 className="text-sm font-bold text-[#142B49] dark:text-white">
            Multi-Department Linked Tasks ({tasks.length})
          </h3>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="h-7 w-7 rounded-lg border border-[#E2E8F0] dark:border-slate-700 text-[#64748B] inline-flex items-center justify-center cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
        </button>
      </div>

      {msg && (
        <div
          className={`rounded-lg border px-3 py-2 text-xs font-medium flex items-center gap-2 ${
            msg.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : "bg-rose-50 border-rose-200 text-rose-900"
          }`}
        >
          {msg.type === "ok" ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
          <span>{msg.text}</span>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
        {tasks.map((t) => {
          const isBlocked = t.status === "BLOCKED";
          const isMine = Boolean(currentUserId && t.assigned_staff_id === currentUserId);
          const canStart =
            t.status === "AVAILABLE" ||
            t.status === "ASSIGNED" ||
            t.status === "RETURNED_FOR_CORRECTION";
          const canSubmit =
            t.status === "AVAILABLE" ||
            t.status === "ASSIGNED" ||
            t.status === "IN_PROGRESS" ||
            t.status === "RETURNED_FOR_CORRECTION";

          return (
            <div
              key={t.task_id}
              className="rounded-xl border border-[#E2E8F0] dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800/60 p-3 space-y-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <span className="font-mono font-bold text-[#142B49] dark:text-slate-100">
                  {t.grievance_id} • {t.task_code}
                </span>
                <div className="flex items-center gap-1">
                  {isMine && (
                    <span className="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-800 text-[10px] font-bold">
                      Assigned to Me
                    </span>
                  )}
                  <span className="px-2 py-0.5 rounded-full border text-[10px] font-bold bg-white text-slate-800 border-slate-300">
                    {t.status}
                  </span>
                </div>
              </div>

              <p className="font-semibold text-[#0F172A] dark:text-white">{t.title}</p>
              {t.description && (
                <p className="text-[11px] text-[#475569] dark:text-slate-300">{t.description}</p>
              )}

              <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-[#64748B] dark:text-slate-400">
                {t.due_date && (
                  <span className="inline-flex items-center gap-1">
                    <Clock className="w-3 h-3" /> Due {t.due_date}
                  </span>
                )}
                {isBlocked && t.blockedBy.length > 0 && (
                  <span className="text-amber-800 dark:text-amber-300 inline-flex items-center gap-1 font-medium">
                    <Lock className="w-3 h-3" />
                    Blocked until {t.blockedBy.map((b) => `${b.task_code} (${b.status})`).join(", ")} completes
                  </span>
                )}
              </div>

              {!isBlocked && t.status !== "COMPLETED" && t.status !== "CANCELLED" && t.status !== "NEEDS_SENIOR_REVIEW" && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {canStart && (
                    <button
                      type="button"
                      disabled={busyId === t.task_id}
                      onClick={() => void handleStart(t.task_id)}
                      className="h-7 px-2.5 rounded-lg bg-[#142B49] hover:bg-[#1E3A5F] text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Play className="w-3 h-3" /> {t.status === "AVAILABLE" ? "Accept & Start" : "Start Work"}
                    </button>
                  )}
                  {canSubmit && (
                    <button
                      type="button"
                      disabled={busyId === t.task_id}
                      onClick={() => setSubmitId((prev) => (prev === t.task_id ? null : t.task_id))}
                      className="h-7 px-2.5 rounded-lg bg-purple-700 hover:bg-purple-800 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Send className="w-3 h-3" /> Submit Evidence
                    </button>
                  )}
                </div>
              )}

              {submitId === t.task_id && (
                <form onSubmit={(e) => void handleSubmit(e, t.task_id)} className="pt-2 border-t border-slate-200 space-y-1.5">
                  <input
                    type="text"
                    required
                    value={workPerformed}
                    onChange={(e) => setWorkPerformed(e.target.value)}
                    placeholder="Work performed..."
                    className="w-full h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900"
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={remarks}
                      onChange={(e) => setRemarks(e.target.value)}
                      placeholder="Completion remarks"
                      className="flex-1 min-w-[120px] h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900"
                    />
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,application/pdf"
                      onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                      className="text-[11px] max-w-[170px]"
                    />
                    <button
                      type="submit"
                      disabled={busyId === t.task_id}
                      className="h-8 px-3 rounded-lg bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                    >
                      Submit
                    </button>
                  </div>
                </form>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
