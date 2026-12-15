"use client";

import React, { useEffect, useState } from "react";
import { AlertTriangle, Clock, ShieldAlert } from "lucide-react";
import { PriorityBadge, StatusBadge } from "@/components/Badges";

interface SlaPayload {
  ok: true;
  breached: Array<Record<string, unknown>>;
  atRisk: Array<Record<string, unknown>>;
  escalations: Array<Record<string, unknown>>;
  deptCompliance: Array<Record<string, unknown>>;
}

export function SlaMonitoringPanel({
  onOpenCase,
}: {
  onOpenCase: (grievanceId: string) => void;
}) {
  const [data, setData] = useState<SlaPayload | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetch("/api/admin/sla")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (active) setData(d);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return (
      <div className="bg-white rounded-xl border border-[#cde4d8] p-6 text-sm text-[#527061]">
        Loading SLA &amp; Escalation telemetry...
      </div>
    );
  }

  if (!data) {
    return (
      <div className="bg-rose-50 rounded-xl border border-rose-200 p-5 text-xs text-rose-900">
        Unable to load SLA monitoring data.
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white rounded-xl border border-rose-200 p-4">
          <div className="text-[11px] font-semibold uppercase text-rose-800">SLA Breached</div>
          <div className="text-2xl font-bold text-rose-900 mt-1 tabular-nums">{data.breached.length}</div>
          <div className="text-[11px] text-[#527061] mt-0.5">Open past Category Master SLA</div>
        </div>
        <div className="bg-white rounded-xl border border-amber-200 p-4">
          <div className="text-[11px] font-semibold uppercase text-amber-800">Approaching Deadline</div>
          <div className="text-2xl font-bold text-amber-900 mt-1 tabular-nums">{data.atRisk.length}</div>
          <div className="text-[11px] text-[#527061] mt-0.5">HIGH SLA risk estimate</div>
        </div>
        <div className="bg-white rounded-xl border border-[#cde4d8] p-4">
          <div className="text-[11px] font-semibold uppercase text-[#527061]">Escalations / Disputed</div>
          <div className="text-2xl font-bold text-[#102a1e] mt-1 tabular-nums">{data.escalations.length}</div>
          <div className="text-[11px] text-[#527061] mt-0.5">Grievance Officer / Reopened</div>
        </div>
        <div className="bg-white rounded-xl border border-[#cde4d8] p-4">
          <div className="text-[11px] font-semibold uppercase text-[#527061]">Escalation Policy</div>
          <div className="text-2xl font-bold text-[#143d2b] mt-1">4 Levels</div>
          <div className="text-[11px] text-[#527061] mt-0.5">Category Master SLA governed</div>
        </div>
      </div>

      {/* Policy Escalation Levels */}
      <div className="bg-white rounded-xl border border-[#cde4d8] p-4">
        <div className="text-xs font-semibold text-[#143d2b] mb-2.5 flex items-center gap-1.5">
          <ShieldAlert className="w-4 h-4" />
          Configured Escalation Thresholds (Human Oversight Preserved)
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
          <div className="p-2.5 rounded-lg bg-[#f4f9f6] border border-[#cde4d8]">
            <div className="font-semibold text-[#102a1e]">Level 1 · Approaching SLA</div>
            <div className="text-[11px] text-[#527061] mt-0.5">HIGH SLA delay estimate alerts Dept Officer</div>
          </div>
          <div className="p-2.5 rounded-lg bg-amber-50/60 border border-amber-200">
            <div className="font-semibold text-amber-950">Level 2 · SLA Breached</div>
            <div className="text-[11px] text-amber-900 mt-0.5">Age exceeds Category Master SLA days</div>
          </div>
          <div className="p-2.5 rounded-lg bg-rose-50/60 border border-rose-200">
            <div className="font-semibold text-rose-950">Level 3 · Critical / Disputed</div>
            <div className="text-[11px] text-rose-900 mt-0.5">Escalated to Category Grievance Officer</div>
          </div>
          <div className="p-2.5 rounded-lg bg-[#e8f5ee] border border-[#cde4d8]">
            <div className="font-semibold text-[#143d2b]">Level 4 · Admin Oversight</div>
            <div className="text-[11px] text-[#2f4f3f] mt-0.5">Admin supervisory review &amp; reassignment</div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-7 bg-white rounded-xl border border-[#cde4d8] overflow-hidden">
          <div className="px-4 py-3 bg-[#f4f9f6] border-b border-[#cde4d8] flex items-center gap-2 text-sm font-semibold text-[#102a1e]">
            <Clock className="w-4 h-4 text-rose-700" />
            SLA Breached &amp; High-Risk Cases
          </div>
          <div className="divide-y divide-[#e8f5ee] text-xs">
            {[...data.breached.slice(0, 8), ...data.atRisk.slice(0, 6)].map((item, idx) => (
              <div key={`${String(item.grievance_id)}-${idx}`} className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 hover:bg-[#f4f9f6]">
                <div className="min-w-0">
                  <div className="font-semibold text-[#143d2b]">
                    {String(item.grievance_id)} • {String(item.department_id)} • SLA {String(item.sla_days)}d
                    {item.age_days !== undefined && ` (Age: ${String(item.age_days)}d)`}
                  </div>
                  <div className="text-[#102a1e] truncate">{String(item.subcategory)}</div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <PriorityBadge priority={String(item.priority)} />
                  <StatusBadge status={String(item.status)} />
                  <button
                    type="button"
                    onClick={() => onOpenCase(String(item.grievance_id))}
                    className="h-7 px-2.5 rounded-lg bg-[#e8f5ee] text-[#143d2b] font-semibold hover:bg-[#cde4d8]"
                  >
                    Open
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-5 bg-white rounded-xl border border-[#cde4d8] overflow-hidden">
          <div className="px-4 py-3 bg-[#f4f9f6] border-b border-[#cde4d8] flex items-center gap-2 text-sm font-semibold text-[#102a1e]">
            <AlertTriangle className="w-4 h-4 text-amber-700" />
            Department SLA Health (Top 10)
          </div>
          <div className="divide-y divide-[#e8f5ee] text-xs">
            {data.deptCompliance.slice(0, 10).map((d) => (
              <div key={String(d.department_id)} className="px-4 py-2.5 flex items-center justify-between gap-2">
                <span className="font-medium text-[#102a1e] truncate">
                  {String(d.department_id)} • {String(d.department_name)}
                </span>
                <span className="shrink-0 flex items-center gap-2 tabular-nums">
                  <span className="text-rose-800 font-semibold">{String(d.breached ?? 0)} breached</span>
                  <span className="text-amber-800 font-semibold">{String(d.high_risk ?? 0)} risk</span>
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

