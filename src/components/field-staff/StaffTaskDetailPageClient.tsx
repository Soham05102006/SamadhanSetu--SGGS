"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Clock,
  ExternalLink,
  Loader2,
  MapPin,
  Play,
  Send,
  Upload,
  XCircle,
} from "lucide-react";
import { TaskEvidenceGallery } from "@/components/shared/TaskEvidenceGallery";
import type { StaffTaskEvidenceRecord, StaffTaskRecord, UserRole } from "@/lib/types";

export function StaffTaskDetailPageClient({
  initialTask,
  initialEvidence,
  sessionRole,
  actorName,
}: {
  initialTask: StaffTaskRecord;
  initialEvidence: StaffTaskEvidenceRecord[];
  sessionRole: UserRole;
  actorName: string;
}) {
  const [task, setTask] = useState<StaffTaskRecord>(initialTask);
  const [evidence, setEvidence] = useState<StaffTaskEvidenceRecord[]>(initialEvidence);
  const [progressNote, setProgressNote] = useState("");
  const [workPerformed, setWorkPerformed] = useState("");
  const [completionNotes, setCompletionNotes] = useState("");
  const [completionStatus, setCompletionStatus] = useState<"COMPLETED" | "INCOMPLETE">("COMPLETED");
  const [incompleteReason, setIncompleteReason] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [reviewComment, setReviewComment] = useState("");
  const [rescheduleDue, setRescheduleDue] = useState(task.due_date || "");
  const [rescheduleTime, setRescheduleTime] = useState(task.due_time || "");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const isStaff = sessionRole === "DEPT_STAFF";
  const isOfficer = sessionRole === "DEPT_OFFICER" || sessionRole === "ADMIN";
  const isClosed = task.status === "Completed" || task.status === "Cancelled";
  const isLate = Boolean(
    task.submission_date &&
      task.due_date &&
      task.submission_date.slice(0, 10) > task.due_date.slice(0, 10)
  );

  async function refreshTask() {
    const res = await fetch(`/api/field-staff/tasks/${encodeURIComponent(task.task_id)}`, {
      cache: "no-store",
    });
    if (res.ok) {
      const json = await res.json();
      if (json.task) setTask(json.task);
      if (json.evidence) setEvidence(json.evidence);
    }
  }

  async function runAction(
    action: string,
    payload: Record<string, unknown> = {}
  ) {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/field-staff/tasks/${encodeURIComponent(task.task_id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, ...payload }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", text: json.error || "Action failed." });
      } else {
        setFeedback({ type: "ok", text: `Task updated (${json.status || action}).` });
        setProgressNote("");
        setReviewComment("");
        await refreshTask();
      }
    } catch {
      setFeedback({ type: "err", text: "Network error updating task." });
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmitCompletion(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const form = new FormData();
      form.append("completionStatus", completionStatus);
      form.append("workPerformed", workPerformed);
      form.append("completionNotes", completionNotes);
      if (completionStatus === "INCOMPLETE") {
        form.append("incompleteReason", incompleteReason);
      }
      for (const f of files) {
        form.append("files", f);
      }

      const res = await fetch(`/api/field-staff/tasks/${encodeURIComponent(task.task_id)}`, {
        method: "POST",
        body: form,
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", text: json.error || "Submission failed." });
      } else {
        setFeedback({
          type: "ok",
          text: `Task submitted for review at ${new Date(json.submissionDate).toLocaleString()}.`,
        });
        setWorkPerformed("");
        setCompletionNotes("");
        setIncompleteReason("");
        setFiles([]);
        await refreshTask();
      }
    } catch {
      setFeedback({ type: "err", text: "Network error submitting task." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#FAF5ED] text-[#15110E] pb-12">
      <header className="bg-[#142B4A] text-white px-4 py-3.5 sticky top-0 z-20 shadow-sm">
        <div className="max-w-3xl mx-auto flex items-center justify-between gap-3">
          <Link
            href={isStaff ? "/field-staff" : "/staff"}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-white/90 hover:text-white"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Portal
          </Link>
          <span className="text-xs font-mono text-white/80">{task.task_id}</span>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 pt-5 space-y-4">
        {feedback && (
          <div
            className={`rounded-xl border px-4 py-3 text-xs font-semibold ${
              feedback.type === "ok"
                ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                : "bg-rose-50 border-rose-200 text-rose-900"
            }`}
          >
            {feedback.text}
          </div>
        )}

        {/* Task Header Card */}
        <section className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-3 shadow-2xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full bg-sky-50 text-sky-900 border border-sky-200 text-xs font-bold">
              {task.status}
            </span>
            <span className="px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-900 border border-amber-200 text-xs font-bold">
              {task.priority}
            </span>
            {isLate && (
              <span className="px-2.5 py-0.5 rounded-full bg-rose-100 text-rose-900 border border-rose-300 text-xs font-bold">
                LATE SUBMISSION
              </span>
            )}
          </div>

          <h1 className="text-lg sm:text-xl font-bold text-[#142B4A]">{task.title}</h1>
          <p className="text-sm text-slate-700 whitespace-pre-wrap">{task.instructions}</p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 text-xs text-slate-600 border-t border-slate-100">
            <div className="flex items-center gap-1.5">
              <MapPin className="w-4 h-4 text-[#C65325] shrink-0" />
              <span>{task.location_text || "Nanded"}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <Calendar className="w-4 h-4 text-[#142B4A] shrink-0" />
              <span>
                Due: <strong>{task.due_date || "Not set"}</strong>
                {task.due_time ? ` at ${task.due_time}` : ""}
              </span>
            </div>
            {task.submission_date && (
              <div className="flex items-center gap-1.5 text-indigo-800">
                <Clock className="w-4 h-4 shrink-0" />
                <span>
                  Submitted: <strong>{new Date(task.submission_date).toLocaleString()}</strong>
                </span>
              </div>
            )}
            <div className="flex items-center gap-1.5">
              <span>
                Google Calendar:{" "}
                <strong>{task.google_sync_status || "NOT_CONNECTED"}</strong>
              </span>
              {task.google_event_link && (
                <a
                  href={task.google_event_link}
                  target="_blank"
                  rel="noreferrer"
                  className="text-[#C65325] font-semibold inline-flex items-center gap-0.5 hover:underline"
                >
                  Open Event <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          </div>

          {task.reviewer_comment && (
            <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-950">
              <strong>Officer Feedback:</strong> {task.reviewer_comment}
            </div>
          )}
        </section>

        {/* Staff Controls */}
        {isStaff && !isClosed && (
          <section className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-4 shadow-2xs">
            <h2 className="text-sm font-bold text-[#142B4A]">
              Update Progress &amp; Submit Completion ({actorName})
            </h2>

            <div className="flex flex-wrap gap-2">
              {task.status === "Assigned" && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void runAction("START_WORK")}
                  className="h-9 px-3.5 rounded-lg bg-[#142B4A] hover:bg-[#1D3B63] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" /> Mark In Progress
                </button>
              )}
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={progressNote}
                onChange={(e) => setProgressNote(e.target.value)}
                placeholder="Add field progress note..."
                className="flex-1 h-9 px-3 rounded-lg border border-slate-200 text-xs"
              />
              <button
                type="button"
                disabled={busy || !progressNote.trim()}
                onClick={() => void runAction("UPDATE_PROGRESS", { note: progressNote })}
                className="h-9 px-3.5 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                Save Progress Note
              </button>
            </div>

            <form onSubmit={handleSubmitCompletion} className="space-y-3 pt-3 border-t border-slate-100">
              <div className="flex gap-2">
                {(["COMPLETED", "INCOMPLETE"] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setCompletionStatus(st)}
                    className={`h-8 px-3 rounded-lg text-xs font-semibold border cursor-pointer ${
                      completionStatus === st
                        ? "bg-[#C65325] text-white border-[#C65325]"
                        : "bg-white text-slate-700 border-slate-200"
                    }`}
                  >
                    {st === "COMPLETED" ? "Mark Completed & Submit" : "Report Incomplete"}
                  </button>
                ))}
              </div>

              <input
                type="text"
                required
                value={workPerformed}
                onChange={(e) => setWorkPerformed(e.target.value)}
                placeholder="Work performed summary (required)..."
                className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs"
              />
              <textarea
                rows={3}
                value={completionNotes}
                onChange={(e) => setCompletionNotes(e.target.value)}
                placeholder="Detailed completion notes..."
                className="w-full p-3 rounded-lg border border-slate-200 text-xs"
              />
              {completionStatus === "INCOMPLETE" && (
                <input
                  type="text"
                  required
                  value={incompleteReason}
                  onChange={(e) => setIncompleteReason(e.target.value)}
                  placeholder="Reason work could not be completed..."
                  className="w-full h-9 px-3 rounded-lg border border-rose-200 text-xs"
                />
              )}

              <label className="flex items-center gap-2 text-xs font-semibold text-[#142B4A] cursor-pointer">
                <Upload className="w-4 h-4 text-[#C65325]" />
                <span>Attach Proof Photos / PDF (max 5 MB each)</span>
                <input
                  type="file"
                  multiple
                  accept="image/jpeg,image/png,image/webp,application/pdf"
                  onChange={(e) => setFiles(Array.from(e.target.files ?? []))}
                  className="text-xs"
                />
              </label>

              <button
                type="submit"
                disabled={busy || !workPerformed.trim()}
                className="w-full sm:w-auto h-10 px-5 rounded-lg bg-[#2F6B4F] hover:bg-[#23543D] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                {task.status === "Returned for Correction"
                  ? "Resubmit Task for Review"
                  : "Submit Task for Officer Review"}
              </button>
            </form>
          </section>
        )}

        {/* Officer Controls */}
        {isOfficer && !isClosed && (
          <section className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-3 shadow-2xs">
            <h2 className="text-sm font-bold text-[#142B4A]">Officer Review &amp; Schedule Controls</h2>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                type="date"
                value={rescheduleDue}
                onChange={(e) => setRescheduleDue(e.target.value)}
                className="h-9 px-2.5 rounded-lg border border-slate-200 text-xs"
              />
              <input
                type="time"
                value={rescheduleTime}
                onChange={(e) => setRescheduleTime(e.target.value)}
                className="h-9 px-2.5 rounded-lg border border-slate-200 text-xs"
              />
              <button
                type="button"
                disabled={busy || !rescheduleDue}
                onClick={() =>
                  void runAction("RESCHEDULE_TASK", {
                    dueDate: rescheduleDue,
                    dueTime: rescheduleTime,
                  })
                }
                className="h-9 px-3 rounded-lg bg-[#142B4A] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                Reschedule &amp; Sync Calendar
              </button>
            </div>

            <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-slate-100">
              <input
                type="text"
                value={reviewComment}
                onChange={(e) => setReviewComment(e.target.value)}
                placeholder="Approval note or rejection/cancellation reason..."
                className="flex-1 h-9 px-3 rounded-lg border border-slate-200 text-xs"
              />
              <button
                type="button"
                disabled={busy}
                onClick={() => void runAction("APPROVE_COMPLETION", { note: reviewComment })}
                className="h-9 px-3.5 rounded-lg bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" /> Approve
              </button>
              <button
                type="button"
                disabled={busy || !reviewComment.trim()}
                onClick={() => void runAction("RETURN_FOR_CORRECTION", { reason: reviewComment })}
                className="h-9 px-3.5 rounded-lg bg-amber-600 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                <AlertTriangle className="w-3.5 h-3.5" /> Return / Reject
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void runAction("CANCEL_TASK", { reason: reviewComment || "Cancelled by officer" })
                }
                className="h-9 px-3.5 rounded-lg bg-rose-700 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <XCircle className="w-3.5 h-3.5" /> Cancel
              </button>
            </div>
          </section>
        )}

        {/* Submitted Evidence */}
        <section className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-3 shadow-2xs">
          <h2 className="text-sm font-bold text-[#142B4A]">
            Submitted Evidence &amp; Attachments ({evidence.length})
          </h2>
          <TaskEvidenceGallery evidence={evidence} />
        </section>
      </main>
    </div>
  );
}
