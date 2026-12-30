"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  ExternalLink,
  Loader2,
  Send,
  UserCheck,
  UserPlus,
  XCircle,
} from "lucide-react";
import { TaskEvidenceGallery } from "@/components/shared/TaskEvidenceGallery";
import { EvidenceVerificationPanel } from "@/components/officer/EvidenceVerificationPanel";
import { guardFormKeyDown, shouldSubmitOnEnter } from "@/lib/keyboard";
import { cachedFetchJson, invalidateClientCache } from "@/lib/client-cache";
import type { PriorityLevel, StaffTaskRecord } from "@/lib/types";

interface AssignableStaffItem {
  staff_id: string;
  user_id: string;
  full_name: string;
  designation: string;
  assigned_taluka: string;
  activeTasks?: number;
  onApprovedLeave: string | null;
  googleCalendarConnected?: boolean;
  googleAccountEmail?: string | null;
}

function addDaysIso(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

export function OfficerFieldTaskPanel({
  grievanceId,
  departmentId,
  defaultTitle,
  defaultLocation,
  defaultPriority,
  complaintStatus,
  canAssign,
  onTaskChanged,
}: {
  grievanceId: string;
  departmentId: string;
  defaultTitle: string;
  defaultLocation: string;
  defaultPriority: PriorityLevel;
  complaintStatus: string;
  canAssign: boolean;
  onTaskChanged?: () => void | Promise<void>;
}) {
  const [staffList, setStaffList] = useState<AssignableStaffItem[]>([]);
  const [loadingStaff, setLoadingStaff] = useState(false);
  const [tasks, setTasks] = useState<StaffTaskRecord[]>([]);
  const [selectedStaff, setSelectedStaff] = useState("");
  const [title, setTitle] = useState(defaultTitle);
  const [instructions, setInstructions] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [dueTime, setDueTime] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [returnTaskId, setReturnTaskId] = useState<string | null>(null);
  const [returnReason, setReturnReason] = useState("");

  useEffect(() => {
    setTitle(defaultTitle);
    setInstructions("");
    setMsg(null);
    setReturnTaskId(null);
  }, [grievanceId, defaultTitle]);

  const loadData = useCallback(async (force = false) => {
    if (canAssign) setLoadingStaff(true);
    try {
      const tasksUrl = `/api/field-staff/tasks?grievanceId=${encodeURIComponent(grievanceId)}`;
      const staffUrl = `/api/field-staff/tasks?action=assignable-staff&departmentId=${encodeURIComponent(departmentId)}&dueDate=${encodeURIComponent(dueDate)}`;
      if (force) {
        invalidateClientCache("/api/field-staff/tasks");
      }
      const [td, sd] = await Promise.all([
        cachedFetchJson<{ tasks?: StaffTaskRecord[] }>(tasksUrl, 20_000).catch(() => null),
        canAssign
          ? cachedFetchJson<{ staff?: AssignableStaffItem[] }>(staffUrl, 30_000).catch(() => null)
          : Promise.resolve(null),
      ]);
      if (td?.tasks) {
        setTasks(td.tasks);
      }
      if (sd?.staff) {
        const nextStaff: AssignableStaffItem[] = sd.staff;
        setStaffList(nextStaff);
        if (nextStaff.length === 1 && !nextStaff[0].onApprovedLeave) {
          setSelectedStaff((cur) => cur || nextStaff[0].user_id);
        }
      }
    } finally {
      if (canAssign) setLoadingStaff(false);
    }
  }, [grievanceId, departmentId, dueDate, canAssign]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleAssign(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedStaff) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/field-staff/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          grievanceId,
          assignedStaffUserId: selectedStaff,
          title,
          instructions,
          priority: defaultPriority,
          dueDate: dueDate || undefined,
          dueTime: dueTime || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMsg({ type: "err", text: data.error || "Unable to assign field task." });
      } else {
        const assignedObj = staffList.find((s) => s.user_id === selectedStaff);
        const syncNote = data.calendarSync?.ok
          ? " Synced to Google Calendar."
          : data.calendarSync?.syncStatus === "NOT_CONNECTED"
            ? " Note: Staff member has not connected Google Calendar yet (portal notification sent)."
            : data.calendarSync?.error
              ? ` Google Calendar sync warning: ${data.calendarSync.error}`
              : "";
        setMsg({
          type: "ok",
          text: `Task ${data.taskId} sent to ${assignedObj?.full_name ?? "Department Staff"}!${syncNote}`,
        });
        setInstructions("");
        setDueTime("");
        await loadData(true);
        await onTaskChanged?.();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleReview(taskId: string, action: "APPROVE_COMPLETION" | "RETURN_FOR_CORRECTION") {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch(`/api/field-staff/tasks/${encodeURIComponent(taskId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          reason: action === "RETURN_FOR_CORRECTION" ? returnReason : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMsg({ type: "err", text: data.error || "Review action failed." });
      } else {
        setMsg({
          type: "ok",
          text:
            action === "APPROVE_COMPLETION"
              ? `Task ${taskId} approved and marked Completed.`
              : `Task ${taskId} returned to staff for correction.`,
        });
        setReturnTaskId(null);
        setReturnReason("");
        await loadData(true);
        await onTaskChanged?.();
        await onTaskChanged?.();
      }
    } finally {
      setBusy(false);
    }
  }

  const pickedStaffObj = staffList.find((s) => s.user_id === selectedStaff);
  const activeTaskUserIds = new Set(
    tasks
      .filter((t) => t.status !== "Completed" && t.status !== "Cancelled")
      .map((t) => t.assigned_user_id)
      .filter(Boolean)
  );

  return (
    <div className="rounded-xl border border-[#EBDCD0] bg-[#FFFDFB] p-4 space-y-3.5 shadow-xs">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-[#142B49] inline-flex items-center gap-1.5">
              <ClipboardCheck className="w-4 h-4 text-[#C24A18]" />
              {canAssign ? "Step 1: Assign Work to Field Staff" : `Field Staff Tasks (${tasks.length})`}
            </span>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#FCEEE5] text-[#C24A18] border border-[#F3D7C4]">
              {tasks.length} Task{tasks.length === 1 ? "" : "s"} Sent
            </span>
          </div>
          {canAssign && (
            <p className="text-[11px] text-[#64748B] mt-1">
              Select a Department Staff member below and click{" "}
              <strong className="text-[#142B49]">Assign &amp; Send Task</strong> — it goes straight to their{" "}
              <span className="font-semibold text-[#142B49]">My Assigned Tasks</span> portal and updates status to In Progress.
            </p>
          )}
        </div>
        <span className="text-[11px] font-medium text-[#64748B] bg-[#FDF8F3] border border-[#EFE3D8] px-2.5 py-1 rounded-lg truncate">
          {defaultLocation}
        </span>
      </div>

      {msg && (
        <div
          className={`rounded-lg px-3 py-2 text-xs font-medium ${
            msg.type === "ok"
              ? "bg-emerald-50 text-emerald-900 border border-emerald-200"
              : "bg-rose-50 text-rose-900 border border-rose-200"
          }`}
        >
          {msg.text}
        </div>
      )}

      {tasks.length > 0 && (
        <div className="space-y-2">
          <div className="text-[11px] font-bold uppercase tracking-wide text-[#64748B]">
            Assigned Field Tasks
          </div>
          {tasks.map((t) => (
            <div key={t.task_id} className="rounded-lg bg-white border border-[#E2E8F0] p-3 text-xs space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono font-bold text-[#142B49]">
                  {t.task_id} • {t.assigned_staff_name || t.assigned_staff_id}
                </span>
                <div className="flex items-center gap-1.5 flex-wrap">
                  {t.due_date && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-amber-50 text-amber-800 border border-amber-200">
                      Due {t.due_date}{t.due_time ? ` ${t.due_time}` : ""}
                    </span>
                  )}
                  {t.submission_date && t.due_date && t.submission_date.slice(0, 10) > t.due_date.slice(0, 10) && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-900 border border-rose-300">
                      Late Submission
                    </span>
                  )}
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                      t.google_sync_status === "SYNCED"
                        ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                        : t.google_sync_status === "FAILED"
                          ? "bg-rose-50 text-rose-800 border-rose-200"
                          : "bg-slate-50 text-slate-600 border-slate-200"
                    }`}
                  >
                    GCal: {t.google_sync_status || "NOT_CONNECTED"}
                  </span>
                  {t.google_event_link && (
                    <a
                      href={t.google_event_link}
                      target="_blank"
                      rel="noreferrer"
                      className="text-[10px] font-semibold text-[#C24A18] inline-flex items-center gap-0.5 hover:underline"
                    >
                      Open Event <ExternalLink className="w-2.5 h-2.5" />
                    </a>
                  )}
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-800">
                    {t.status}
                  </span>
                </div>
              </div>
              {t.instructions && <p className="text-[#475569]">{t.instructions}</p>}
              {t.progress_note && <p className="text-[#0F766E] font-medium">Staff Note: {t.progress_note}</p>}
              {t.incomplete_reason && (
                <p className="text-amber-800 font-medium">Incomplete: {t.incomplete_reason}</p>
              )}
              {t.evidence && t.evidence.length > 0 && (
                <div className="pt-1.5">
                  <TaskEvidenceGallery evidence={t.evidence} />
                </div>
              )}
              {canAssign &&
                (t.status === "Evidence Submitted" || t.status === "Under Review") && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleReview(t.task_id, "APPROVE_COMPLETION")}
                      className="h-7 px-2.5 rounded bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-semibold inline-flex items-center gap-1"
                    >
                      <CheckCircle2 className="w-3 h-3" />
                      Approve Completion
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setReturnTaskId(t.task_id)}
                      className="h-7 px-2.5 rounded bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-200 text-[11px] font-semibold inline-flex items-center gap-1"
                    >
                      <XCircle className="w-3 h-3" />
                      Return for Correction
                    </button>
                  </div>
                )}
              {returnTaskId === t.task_id && (
                <div className="flex gap-2 pt-1">
                  <input
                    type="text"
                    value={returnReason}
                    onChange={(e) => setReturnReason(e.target.value)}
                    onKeyDown={(e) => {
                      if (returnReason.trim() && shouldSubmitOnEnter(e, { busy })) {
                        e.preventDefault();
                        void handleReview(t.task_id, "RETURN_FOR_CORRECTION");
                      }
                    }}
                    placeholder="Reason for returning evidence..."
                    className="flex-1 h-8 px-2.5 rounded border border-rose-300 text-xs"
                  />
                  <button
                    type="button"
                    disabled={busy || !returnReason.trim()}
                    onClick={() => void handleReview(t.task_id, "RETURN_FOR_CORRECTION")}
                    className="h-8 px-2.5 rounded bg-rose-700 text-white text-[11px] font-semibold disabled:opacity-50"
                  >
                    Send Return
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {canAssign && complaintStatus !== "Closed" && tasks.length === 0 && (
        <form
          onSubmit={handleAssign}
          onKeyDown={(e) => guardFormKeyDown(e, busy)}
          className="space-y-3 pt-2.5 border-t border-[#EFE3D8]"
        >
          {/* 1. Pick Staff Member */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-bold text-[#142B49]">
                1. Choose Department Staff ({departmentId})
              </label>
              {loadingStaff && staffList.length === 0 && (
                <span className="text-[10px] text-[#64748B] inline-flex items-center gap-1">
                  <Loader2 className="w-3 h-3 animate-spin" /> Loading staff...
                </span>
              )}
            </div>

            {staffList.length === 0 && !loadingStaff ? (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
                No active field staff accounts (`DEPT_STAFF`) found for department {departmentId}.
              </div>
            ) : staffList.length <= 6 ? (
              <div className={`grid gap-2 ${staffList.length === 1 ? "grid-cols-1" : "grid-cols-1 sm:grid-cols-2"}`}>
                {staffList.map((s) => {
                  const isSelected = selectedStaff === s.user_id;
                  const alreadyActiveOnThis = activeTaskUserIds.has(s.user_id);
                  return (
                    <button
                      key={s.user_id}
                      type="button"
                      onClick={() => setSelectedStaff(s.user_id)}
                      className={`text-left rounded-lg border p-2.5 transition flex items-start justify-between gap-2 ${
                        isSelected
                          ? "border-[#C24A18] bg-[#FCEEE5]/70 ring-1 ring-[#C24A18]"
                          : "border-[#E2E8F0] bg-white hover:border-[#D9BBA5] hover:bg-[#FDF8F3]"
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[#142B49] flex items-center gap-1.5 truncate">
                          {isSelected ? (
                            <UserCheck className="w-3.5 h-3.5 text-[#C24A18] shrink-0" />
                          ) : (
                            <UserPlus className="w-3.5 h-3.5 text-[#64748B] shrink-0" />
                          )}
                          <span className="truncate">{s.full_name}</span>
                        </div>
                        <div className="text-[11px] text-[#64748B] truncate mt-0.5">
                          {s.designation} • {s.assigned_taluka}
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-1 shrink-0">
                        <span
                          className={`px-1.5 py-0.5 rounded-full text-[10px] font-semibold ${
                            s.onApprovedLeave
                              ? "bg-amber-100 text-amber-800"
                              : "bg-emerald-50 text-emerald-700 border border-emerald-200"
                          }`}
                        >
                          {s.onApprovedLeave ? "On Leave" : "Available"}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded-full text-[10px] font-semibold ${
                            s.googleCalendarConnected
                              ? "bg-sky-50 text-sky-800 border border-sky-200"
                              : "bg-slate-100 text-slate-600 border border-slate-200"
                          }`}
                        >
                          {s.googleCalendarConnected ? "GCal Connected" : "GCal Not Connected"}
                        </span>
                        <span className="text-[10px] text-[#64748B] tabular-nums">
                          {alreadyActiveOnThis ? "Already on case" : `${s.activeTasks ?? 0} active`}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <select
                value={selectedStaff}
                onChange={(e) => setSelectedStaff(e.target.value)}
                className="h-9 w-full px-2.5 rounded-lg border border-[#E2E8F0] bg-white text-xs"
                aria-label="Select field staff member"
              >
                <option value="">Choose Department Staff ({departmentId})...</option>
                {staffList.map((s) => (
                  <option key={s.user_id} value={s.user_id}>
                    {s.full_name} ({s.designation}) • {s.activeTasks ?? 0} active
                    {s.onApprovedLeave ? " [On Leave]" : " • Available"}
                  </option>
                ))}
              </select>
            )}
          </div>

          {pickedStaffObj?.onApprovedLeave && (
            <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              Note: {pickedStaffObj.full_name} has approved leave ({pickedStaffObj.onApprovedLeave}).
            </p>
          )}

          {/* 2. Deadline + Task Title */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <div className="sm:col-span-7 space-y-1">
              <label className="block text-[11px] font-bold text-[#142B49]">
                2. Task Title
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Inspect & repair pothole near main road"
                className="w-full h-9 px-2.5 rounded-lg border border-[#E2E8F0] bg-white text-xs text-[#172B4D]"
              />
            </div>
            <div className="sm:col-span-5 space-y-1">
              <div className="flex items-center justify-between gap-1">
                <label className="text-[11px] font-bold text-[#142B49] inline-flex items-center gap-1">
                  <Calendar className="w-3 h-3 text-[#64748B]" />
                  Due Date (Optional)
                </label>
                <div className="flex items-center gap-1">
                  {[
                    { label: "Today", days: 0 },
                    { label: "+2d", days: 2 },
                    { label: "+5d", days: 5 },
                  ].map((d) => (
                    <button
                      key={d.label}
                      type="button"
                      onClick={() => setDueDate(addDaysIso(d.days))}
                      className="px-1.5 py-0.5 rounded bg-[#FDF8F3] hover:bg-[#FCEEE5] border border-[#EBDCD0] text-[10px] font-semibold text-[#C24A18]"
                    >
                      {d.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex gap-1.5">
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="flex-1 h-9 px-2.5 rounded-lg border border-[#E2E8F0] bg-white text-xs text-[#172B4D]"
                  aria-label="Task due date"
                />
                <input
                  type="time"
                  value={dueTime}
                  onChange={(e) => setDueTime(e.target.value)}
                  className="w-28 h-9 px-2 rounded-lg border border-[#E2E8F0] bg-white text-xs text-[#172B4D]"
                  aria-label="Task due time"
                />
              </div>
            </div>
          </div>

          {/* 3. Instructions + Submit */}
          <div className="space-y-1">
            <label className="block text-[11px] font-bold text-[#142B49]">
              3. Instructions for Field Staff (Optional)
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                placeholder="Write clear site instructions (or leave blank to send full complaint details)..."
                className="flex-1 h-9 px-3 rounded-lg border border-[#E2E8F0] bg-white text-xs text-[#172B4D]"
              />
              <button
                type="submit"
                disabled={busy || !selectedStaff}
                className="h-9 px-4 rounded-lg bg-[#C24A18] hover:bg-[#A63D12] disabled:opacity-40 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 shadow-xs transition"
              >
                {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                {pickedStaffObj
                  ? `Assign & Send to ${pickedStaffObj.full_name.split(" ")[0]}`
                  : "Assign & Send Task"}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* HackFusion 4.0 E4 – Automated Field Evidence Verification */}
      <div className="pt-4 border-t border-[#E2E8F0]">
        <EvidenceVerificationPanel grievanceIdFilter={grievanceId} />
      </div>
    </div>
  );
}
