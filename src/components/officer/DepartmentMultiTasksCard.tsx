"use client";

import React, { useCallback, useEffect, useState } from "react";
import { ArrowRight, Bell, Clock, GitBranch, Lock, RefreshCw } from "lucide-react";
import type { GrievanceTaskView, TaskTransferRecord } from "@/lib/task-dependency-service";

interface DeptTasksPayload {
  ok: boolean;
  tasks: Array<GrievanceTaskView & { taluka?: string; locality?: string }>;
  counts: {
    total: number;
    available: number;
    assigned: number;
    inProgress: number;
    blocked: number;
    submittedForApproval: number;
    returnedForCorrection: number;
    needsSeniorReview: number;
    completed: number;
  };
  transfers: TaskTransferRecord[];
  notifications: Array<{
    notification_id: string;
    grievance_id: string;
    channel: string;
    message: string;
    created_at: string;
  }>;
}

export function DepartmentMultiTasksCard({
  onOpenGrievance,
}: {
  onOpenGrievance: (grievanceId: string) => void;
}) {
  const [data, setData] = useState<DeptTasksPayload | null>(null);
  const [filter, setFilter] = useState<string>("ALL");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/department-tasks?status=${encodeURIComponent(filter)}`, {
        cache: "no-store",
      });
      if (res.ok) {
        const json = (await res.json()) as DeptTasksPayload;
        setData(json);
      }
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    void load();
  }, [load]);

  const counts = data?.counts;
  const tasks = data?.tasks ?? [];
  const notifications = data?.notifications ?? [];

  return (
    <section className="bg-[#FFFDFB] rounded-2xl border border-[#E9DDD0] shadow-2xs overflow-hidden">
      <div className="px-4 py-3 bg-[#FDF8F3] border-b border-[#EFE5DA] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <GitBranch className="w-4 h-4 text-[#2563EB]" />
          <h3 className="text-sm font-bold text-[#15110E]">
            Department Multi-Dept Tasks &amp; Dependencies
          </h3>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            className="h-7 px-2 rounded-lg border border-[#E5D6C6] bg-white text-xs"
          >
            <option value="ALL">All Statuses</option>
            <option value="AVAILABLE">Available</option>
            <option value="BLOCKED">Blocked</option>
            <option value="IN_PROGRESS">In Progress</option>
            <option value="SUBMITTED_FOR_APPROVAL">Waiting Approval</option>
            <option value="RETURNED_FOR_CORRECTION">Returned</option>
            <option value="NEEDS_SENIOR_REVIEW">Needs Senior Review</option>
          </select>
          <button
            type="button"
            onClick={() => void load()}
            className="h-7 w-7 rounded-lg border border-[#E5D6C6] bg-white text-[#6B615A] inline-flex items-center justify-center cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      <div className="p-4 space-y-3 text-xs">
        {counts && (
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
            {[
              { label: "Available", val: counts.available, cls: "bg-sky-50 text-sky-900 border-sky-200" },
              { label: "Blocked", val: counts.blocked, cls: "bg-slate-100 text-slate-800 border-slate-300" },
              { label: "In Progress", val: counts.inProgress + counts.assigned, cls: "bg-amber-50 text-amber-900 border-amber-200" },
              { label: "Approval", val: counts.submittedForApproval, cls: "bg-purple-50 text-purple-900 border-purple-200" },
              { label: "Loop Alert", val: counts.needsSeniorReview, cls: "bg-rose-50 text-rose-900 border-rose-200" },
              { label: "Completed", val: counts.completed, cls: "bg-emerald-50 text-emerald-900 border-emerald-200" },
            ].map((chip) => (
              <div key={chip.label} className={`rounded-lg border px-2.5 py-1.5 ${chip.cls}`}>
                <div className="text-[10px] font-semibold uppercase">{chip.label}</div>
                <div className="text-base font-bold tabular-nums">{chip.val}</div>
              </div>
            ))}
          </div>
        )}

        {tasks.length === 0 ? (
          <div className="text-center text-[#6B615A] py-3 bg-[#FDF8F3] rounded-xl border border-[#EFE5DA]">
            No multi-department linked tasks in this filter.
          </div>
        ) : (
          <div className="divide-y divide-[#EFE5DA] border border-[#EFE5DA] rounded-xl overflow-hidden">
            {tasks.slice(0, 6).map((t) => (
              <button
                key={t.task_id}
                type="button"
                onClick={() => onOpenGrievance(t.grievance_id)}
                className="w-full text-left px-3 py-2.5 bg-white hover:bg-[#FDF8F3] transition flex flex-wrap items-center justify-between gap-2 cursor-pointer"
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono font-bold text-[#142B49]">{t.grievance_id}</span>
                    <span className="font-mono text-[10.5px] px-1.5 py-0.2 rounded bg-slate-100 text-slate-700">
                      {t.task_code}
                    </span>
                    <span className="font-semibold text-[#15110E] truncate">{t.title}</span>
                  </div>
                  <div className="text-[11px] text-[#6B615A] flex flex-wrap gap-x-2">
                    {t.status === "BLOCKED" && t.blockedBy.length > 0 && (
                      <span className="text-amber-800 inline-flex items-center gap-1">
                        <Lock className="w-3 h-3" />
                        Blocked by {t.blockedBy.map((b) => `${b.task_code} (${b.department_id})`).join(", ")}
                      </span>
                    )}
                    {t.due_date && (
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" /> Due {t.due_date}
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="px-2 py-0.5 rounded-full border text-[10px] font-bold bg-slate-50 text-slate-800 border-slate-200">
                    {t.status}
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 text-[#C24A18]" />
                </div>
              </button>
            ))}
          </div>
        )}

        {notifications.length > 0 && (
          <div className="rounded-xl border border-[#EFE5DA] bg-[#FDF8F3] p-2.5 space-y-1">
            <div className="text-[11px] font-bold text-[#15110E] inline-flex items-center gap-1">
              <Bell className="w-3.5 h-3.5 text-[#C24A18]" /> Department Task Notifications
            </div>
            {notifications.slice(0, 3).map((n) => (
              <div key={n.notification_id} className="text-[11px] text-[#4A423B] truncate">
                • [{n.grievance_id}] {n.message}
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
