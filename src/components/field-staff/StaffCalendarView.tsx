"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
} from "lucide-react";
import type { StaffTaskRecord } from "@/lib/types";

type CalendarMode = "month" | "week" | "day";
type CalendarFilter =
  | "ALL"
  | "PENDING"
  | "IN_PROGRESS"
  | "SUBMITTED"
  | "COMPLETED"
  | "REJECTED"
  | "OVERDUE";

function isTaskOverdue(t: StaffTaskRecord, todayIso: string): boolean {
  return (
    t.status !== "Completed" &&
    t.status !== "Cancelled" &&
    Boolean(t.due_date && t.due_date.slice(0, 10) < todayIso)
  );
}

function isLateSubmission(t: StaffTaskRecord): boolean {
  return Boolean(
    t.submission_date &&
      t.due_date &&
      t.submission_date.slice(0, 10) > t.due_date.slice(0, 10)
  );
}

function badgeClassForTask(t: StaffTaskRecord, todayIso: string): string {
  if (isTaskOverdue(t, todayIso)) return "bg-rose-100 text-rose-900 border-rose-300";
  if (t.status === "Completed") return "bg-emerald-50 text-emerald-800 border-emerald-200";
  if (t.status === "Evidence Submitted" || t.status === "Under Review")
    return "bg-indigo-50 text-indigo-800 border-indigo-200";
  if (t.status === "Returned for Correction")
    return "bg-rose-50 text-rose-800 border-rose-200";
  if (t.status === "In Progress") return "bg-amber-50 text-amber-800 border-amber-200";
  if (t.status === "Cancelled") return "bg-slate-100 text-slate-500 border-slate-200";
  return "bg-sky-50 text-sky-800 border-sky-200";
}

function toIsoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function StaffCalendarView({ tasks }: { tasks: StaffTaskRecord[] }) {
  const [mode, setMode] = useState<CalendarMode>("month");
  const [filter, setFilter] = useState<CalendarFilter>("ALL");
  const [cursorDate, setCursorDate] = useState<Date>(() => new Date());
  const todayIso = toIsoDate(new Date());

  const filteredTasks = useMemo(() => {
    return tasks.filter((t) => {
      const overdue = isTaskOverdue(t, todayIso);
      if (filter === "PENDING") return t.status === "Assigned";
      if (filter === "IN_PROGRESS") return t.status === "In Progress";
      if (filter === "SUBMITTED")
        return t.status === "Evidence Submitted" || t.status === "Under Review";
      if (filter === "COMPLETED") return t.status === "Completed";
      if (filter === "REJECTED") return t.status === "Returned for Correction";
      if (filter === "OVERDUE") return overdue;
      return true;
    });
  }, [tasks, filter, todayIso]);

  const tasksByDate = useMemo(() => {
    const map = new Map<string, StaffTaskRecord[]>();
    for (const t of filteredTasks) {
      const key = (t.due_date || t.task_date || t.created_at).slice(0, 10);
      const arr = map.get(key) ?? [];
      arr.push(t);
      map.set(key, arr);
    }
    return map;
  }, [filteredTasks]);

  const daysToRender = useMemo(() => {
    const base = new Date(Date.UTC(cursorDate.getFullYear(), cursorDate.getMonth(), cursorDate.getDate()));
    if (mode === "day") {
      return [base];
    }
    if (mode === "week") {
      const day = base.getUTCDay();
      const start = new Date(base);
      start.setUTCDate(base.getUTCDate() - day);
      return Array.from({ length: 7 }, (_, i) => {
        const d = new Date(start);
        d.setUTCDate(start.getUTCDate() + i);
        return d;
      });
    }
    // month grid (35 or 42 days starting Sunday)
    const first = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), 1));
    const startOffset = first.getUTCDay();
    const gridStart = new Date(first);
    gridStart.setUTCDate(first.getUTCDate() - startOffset);
    return Array.from({ length: 35 }, (_, i) => {
      const d = new Date(gridStart);
      d.setUTCDate(gridStart.getUTCDate() + i);
      return d;
    });
  }, [cursorDate, mode]);

  function shiftCursor(dir: -1 | 1) {
    const next = new Date(cursorDate);
    if (mode === "day") next.setDate(next.getDate() + dir);
    else if (mode === "week") next.setDate(next.getDate() + dir * 7);
    else next.setMonth(next.getMonth() + dir);
    setCursorDate(next);
  }

  return (
    <div className="space-y-4">
      {/* Controls */}
      <div className="bg-white rounded-xl border border-slate-200 p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => shiftCursor(-1)}
            aria-label="Previous period"
            className="w-8 h-8 rounded-lg border border-slate-200 hover:bg-slate-50 flex items-center justify-center cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="text-sm font-bold text-[#142B4A] min-w-[140px] text-center">
            {mode === "day"
              ? toIsoDate(cursorDate)
              : cursorDate.toLocaleDateString("en-IN", { month: "long", year: "numeric" })}
          </span>
          <button
            type="button"
            onClick={() => shiftCursor(1)}
            aria-label="Next period"
            className="w-8 h-8 rounded-lg border border-slate-200 hover:bg-slate-50 flex items-center justify-center cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setCursorDate(new Date())}
            className="h-8 px-2.5 rounded-lg border border-slate-200 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
          >
            Today
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 p-0.5 bg-slate-50 text-xs font-semibold">
            {(["day", "week", "month"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                className={`px-2.5 py-1 rounded-md capitalize cursor-pointer ${
                  mode === m ? "bg-[#C65325] text-white" : "text-slate-700 hover:bg-white"
                }`}
              >
                {m}
              </button>
            ))}
          </div>

          <select
            aria-label="Filter calendar tasks"
            value={filter}
            onChange={(e) => setFilter(e.target.value as CalendarFilter)}
            className="h-8 px-2.5 rounded-lg border border-slate-200 text-xs bg-white"
          >
            <option value="ALL">All Statuses ({tasks.length})</option>
            <option value="PENDING">Pending (Assigned)</option>
            <option value="IN_PROGRESS">In Progress</option>
            <option value="SUBMITTED">Submitted</option>
            <option value="COMPLETED">Completed</option>
            <option value="REJECTED">Returned / Rejected</option>
            <option value="OVERDUE">Overdue</option>
          </select>
        </div>
      </div>

      {/* Calendar Grid */}
      <div
        className={`grid gap-2 ${
          mode === "day"
            ? "grid-cols-1"
            : mode === "week"
              ? "grid-cols-1 sm:grid-cols-7"
              : "grid-cols-2 sm:grid-cols-7"
        }`}
      >
        {daysToRender.map((d) => {
          const iso = toIsoDate(d);
          const dayTasks = tasksByDate.get(iso) ?? [];
          const isToday = iso === todayIso;
          return (
            <div
              key={iso}
              className={`rounded-xl border p-2.5 min-h-[110px] bg-white space-y-1.5 ${
                isToday ? "border-[#C65325] ring-1 ring-[#C65325]/30" : "border-slate-200"
              }`}
            >
              <div className="flex items-center justify-between text-[11px] font-bold">
                <span className={isToday ? "text-[#C65325]" : "text-slate-700"}>
                  {d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" })}
                </span>
                {dayTasks.length > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full bg-slate-100 text-slate-700 text-[10px]">
                    {dayTasks.length}
                  </span>
                )}
              </div>

              {dayTasks.length === 0 ? (
                mode === "day" && (
                  <p className="text-xs text-slate-400 py-4 text-center">No tasks scheduled for this date.</p>
                )
              ) : (
                <div className="space-y-1.5">
                  {dayTasks.map((t) => {
                    const overdue = isTaskOverdue(t, todayIso);
                    const late = isLateSubmission(t);
                    return (
                      <Link
                        key={t.task_id}
                        href={`/field-staff/tasks/${encodeURIComponent(t.task_id)}`}
                        className={`block rounded-lg border p-2 text-[11px] hover:shadow-xs transition ${badgeClassForTask(
                          t,
                          todayIso
                        )}`}
                      >
                        <div className="font-bold truncate">{t.title}</div>
                        <div className="flex items-center justify-between gap-1 mt-0.5 text-[10px] opacity-90">
                          <span>{t.status}</span>
                          {overdue && (
                            <span className="inline-flex items-center gap-0.5 font-bold text-rose-700">
                              <AlertTriangle className="w-2.5 h-2.5" /> Overdue
                            </span>
                          )}
                          {late && (
                            <span className="inline-flex items-center gap-0.5 font-bold text-amber-800">
                              <Clock className="w-2.5 h-2.5" /> Late
                            </span>
                          )}
                        </div>
                        {t.submission_date && (
                          <div className="text-[9.5px] mt-0.5 opacity-80">
                            Submitted: {t.submission_date.slice(0, 10)}
                          </div>
                        )}
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Past Task History Summary */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-2.5">
        <h4 className="text-xs font-bold text-[#142B4A] flex items-center gap-1.5 uppercase tracking-wider">
          <CalendarIcon className="w-3.5 h-3.5 text-[#C65325]" />
          Task Schedule &amp; Submission History ({filteredTasks.length})
        </h4>
        <div className="divide-y divide-slate-100">
          {filteredTasks.slice(0, 20).map((t) => {
            const late = isLateSubmission(t);
            const overdue = isTaskOverdue(t, todayIso);
            return (
              <div
                key={t.task_id}
                className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-[11px] text-slate-500">{t.task_id}</span>
                    <span className={`px-2 py-0.5 rounded border text-[10px] font-bold ${badgeClassForTask(t, todayIso)}`}>
                      {t.status}
                    </span>
                    {overdue && (
                      <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 text-[10px] font-bold">
                        OVERDUE
                      </span>
                    )}
                    {late && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-bold">
                        LATE SUBMISSION
                      </span>
                    )}
                  </div>
                  <p className="font-semibold text-[#172033] truncate mt-0.5">{t.title}</p>
                  <p className="text-[11px] text-slate-500">
                    Due: {t.due_date || "Not set"}
                    {t.due_time ? ` ${t.due_time}` : ""} •{" "}
                    {t.submission_date
                      ? `Submitted: ${new Date(t.submission_date).toLocaleString()}`
                      : "Not submitted yet"}
                  </p>
                </div>
                <Link
                  href={`/field-staff/tasks/${encodeURIComponent(t.task_id)}`}
                  className="h-8 px-3 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold inline-flex items-center gap-1"
                >
                  Open <ExternalLink className="w-3 h-3" />
                </Link>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
