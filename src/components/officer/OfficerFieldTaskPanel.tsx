"use client";

import React, { useCallback, useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, ClipboardCheck, Loader2, UserPlus, XCircle } from "lucide-react";
import { TaskEvidenceGallery } from "@/components/shared/TaskEvidenceGallery";
import { guardFormKeyDown, shouldSubmitOnEnter } from "@/lib/keyboard";
import type { PriorityLevel, StaffTaskRecord } from "@/lib/types";

interface AssignableStaffItem {
  staff_id: string;
  user_id: string;
  full_name: string;
  designation: string;
  assigned_taluka: string;
  activeTasks?: number;
  onApprovedLeave: string | null;
}

export function OfficerFieldTaskPanel({
  grievanceId,
  departmentId,
  defaultTitle,
  defaultLocation,
  defaultPriority,
  complaintStatus,
  canAssign,
}: {
  grievanceId: string;
  departmentId: string;
  defaultTitle: string;
  defaultLocation: string;
  defaultPriority: PriorityLevel;
  complaintStatus: string;
  canAssign: boolean;
}) {
  const [staffList, setStaffList] = useState<AssignableStaffItem[]>([]);
  const [tasks, setTasks] = useState<StaffTaskRecord[]>([]);
  const [selectedStaff, setSelectedStaff] = useState("");
  const [title, setTitle] = useState(defaultTitle);
  const [instructions, setInstructions] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [returnTaskId, setReturnTaskId] = useState<string | null>(null);
  const [returnReason, setReturnReason] = useState("");

  useEffect(() => {
    setTitle(defaultTitle);
    setMsg(null);
    setReturnTaskId(null);
  }, [grievanceId, defaultTitle]);

  const loadData = useCallback(async () => {
    const [tasksRes, staffRes] = await Promise.all([
      fetch(`/api/field-staff/tasks?grievanceId=${encodeURIComponent(grievanceId)}`, {
        cache: "no-store",
      }),
      canAssign
        ? fetch(
            `/api/field-staff/tasks?action=assignable-staff&departmentId=${encodeURIComponent(departmentId)}&dueDate=${encodeURIComponent(dueDate)}`,
            { cache: "no-store" }
          )
        : Promise.resolve(null),
    ]);
    if (tasksRes.ok) {
      const td = await tasksRes.json();
      setTasks(td.tasks ?? []);
    }
    if (staffRes && staffRes.ok) {
      const sd = await staffRes.json();
      setStaffList(sd.staff ?? []);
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
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMsg({ type: "err", text: data.error || "Unable to assign field task." });
      } else {
        setMsg({ type: "ok", text: `Task ${data.taskId} assigned to field staff.` });
        setSelectedStaff("");
        setInstructions("");
        await loadData();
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
        await loadData();
      }
    } finally {
      setBusy(false);
    }
  }

  const pickedStaffObj = staffList.find((s) => s.user_id === selectedStaff);

  return (
    <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold text-[#142B49] inline-flex items-center gap-1.5">
          <ClipboardCheck className="w-4 h-4 text-[#C24A18]" />
          Field Staff Tasks ({tasks.length})
        </span>
        <span className="text-[11px] text-[#64748B] truncate">{defaultLocation}</span>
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
          {tasks.map((t) => (
            <div key={t.task_id} className="rounded-lg bg-white border border-[#E2E8F0] p-2.5 text-xs space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono font-bold text-[#142B49]">
                  {t.task_id} • {t.assigned_staff_name || t.assigned_staff_id}
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-800">
                  {t.status}
                </span>
              </div>
              {t.progress_note && <p className="text-[#475569]">{t.progress_note}</p>}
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
          className="space-y-2 pt-1 border-t border-[#E2E8F0]"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <select
              value={selectedStaff}
              onChange={(e) => setSelectedStaff(e.target.value)}
              className="h-9 px-2.5 rounded-lg border border-[#E2E8F0] bg-white text-xs"
              aria-label="Select field staff member"
            >
              <option value="">Assign Field Staff ({departmentId})...</option>
              {staffList.map((s) => (
                <option key={s.user_id} value={s.user_id}>
                  {s.full_name} ({s.designation}) • {s.activeTasks ?? 0} active
                  {s.onApprovedLeave ? " [On Leave]" : " • Available"}
                </option>
              ))}
            </select>
            <input
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="h-9 px-2.5 rounded-lg border border-[#E2E8F0] bg-white text-xs"
              aria-label="Task due date"
            />
          </div>

          {pickedStaffObj?.onApprovedLeave && (
            <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded px-2.5 py-1.5 flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              Staff member has approved leave ({pickedStaffObj.onApprovedLeave}).
            </p>
          )}

          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Task title"
            className="w-full h-9 px-2.5 rounded-lg border border-[#E2E8F0] bg-white text-xs"
          />
          <div className="flex gap-2">
            <input
              type="text"
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              placeholder="Field instructions (optional)..."
              className="flex-1 h-9 px-2.5 rounded-lg border border-[#E2E8F0] bg-white text-xs"
            />
            <button
              type="submit"
              disabled={busy || !selectedStaff}
              className="h-9 px-3.5 rounded-lg bg-[#C24A18] hover:bg-[#A63D12] disabled:opacity-40 text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <UserPlus className="w-3.5 h-3.5" />}
              Assign Task
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
