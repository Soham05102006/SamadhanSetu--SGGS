"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  History,
  Paperclip,
  RefreshCw,
  Settings,
  ShieldAlert,
} from "lucide-react";
import type {
  GrievanceTaskEvidenceView,
  LoopDetectionRuleRecord,
  TaskHandoffAlertRecord,
  TaskTransferRecord,
} from "@/lib/task-dependency-service";
import type { DepartmentRecord } from "@/lib/types";

interface AlertWithContext extends TaskHandoffAlertRecord {
  task_description?: string;
  current_department_id?: string;
  progress_note?: string;
  transferHistory?: TaskTransferRecord[];
  evidence?: GrievanceTaskEvidenceView[];
}

export function HandoffAlertsMonitorPanel({
  departments,
  onOpenGrievance,
}: {
  departments: DepartmentRecord[];
  onOpenGrievance?: (grievanceId: string) => void;
}) {
  const [alerts, setAlerts] = useState<AlertWithContext[]>([]);
  const [rule, setRule] = useState<LoopDetectionRuleRecord | null>(null);
  const [statusFilter, setStatusFilter] = useState<"ALL" | "OPEN" | "UNDER_REVIEW" | "RESOLVED">("ALL");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [activeAlertId, setActiveAlertId] = useState<string | null>(null);
  const [actionType, setActionType] = useState<
    "ASSIGN_DEPARTMENT" | "APPROVE_TRANSFER" | "RETURN_FOR_CLARIFICATION"
  >("ASSIGN_DEPARTMENT");
  const [targetDeptId, setTargetDeptId] = useState("D002");
  const [remarks, setRemarks] = useState("");
  const [rulesOpen, setRulesOpen] = useState(false);
  const [maxRevisits, setMaxRevisits] = useState(1);
  const [minTransfers, setMinTransfers] = useState(2);

  const loadAlerts = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/handoff-alerts?status=${statusFilter}`, { cache: "no-store" });
      if (res.ok) {
        const json = (await res.json()) as {
          alerts?: AlertWithContext[];
          rule?: LoopDetectionRuleRecord;
        };
        setAlerts(json.alerts ?? []);
        if (json.rule) {
          setRule(json.rule);
          setMaxRevisits(json.rule.max_unchanged_revisits);
          setMinTransfers(json.rule.min_transfers_before_loop);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    void loadAlerts();
  }, [loadAlerts]);

  async function handleReview(alertId: string) {
    if (!remarks.trim()) {
      setMsg({ type: "err", text: "Please enter mandatory review remarks." });
      return;
    }
    setBusyId(alertId);
    setMsg(null);
    try {
      const res = await fetch(`/api/handoff-alerts/${encodeURIComponent(alertId)}/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ remarks: remarks.trim() }),
      });
      const json = await res.json();
      if (!res.ok) {
        setMsg({ type: "err", text: json.error || "Review failed." });
        return;
      }
      setMsg({ type: "ok", text: `Alert ${alertId} marked UNDER_REVIEW.` });
      await loadAlerts();
    } finally {
      setBusyId(null);
    }
  }

  async function handleResolve(e: React.FormEvent, alertId: string) {
    e.preventDefault();
    if (!remarks.trim()) {
      setMsg({ type: "err", text: "Mandatory remarks are required." });
      return;
    }
    setBusyId(alertId);
    setMsg(null);
    try {
      const res = await fetch(`/api/handoff-alerts/${encodeURIComponent(alertId)}/resolve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: actionType,
          targetDepartmentId: targetDeptId,
          remarks: remarks.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setMsg({ type: "err", text: json.error || "Resolution failed." });
        return;
      }
      setActiveAlertId(null);
      setRemarks("");
      setMsg({
        type: "ok",
        text: `Alert ${alertId} resolved (${actionType}) → ${json.assignedDepartmentId} (${json.status}).`,
      });
      await loadAlerts();
    } finally {
      setBusyId(null);
    }
  }

  async function handleSaveRule(e: React.FormEvent) {
    e.preventDefault();
    setBusyId("RULE");
    setMsg(null);
    try {
      const res = await fetch("/api/handoff-alerts", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ruleId: rule?.rule_id ?? "RULE-DEFAULT",
          maxUnchangedRevisits: maxRevisits,
          minTransfersBeforeLoop: minTransfers,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setMsg({ type: "err", text: json.error || "Unable to update loop rules." });
        return;
      }
      setRule(json.rule);
      setRulesOpen(false);
      setMsg({ type: "ok", text: "Loop detection rules updated." });
    } finally {
      setBusyId(null);
    }
  }

  const openCount = alerts.filter((a) => a.status !== "RESOLVED").length;

  return (
    <section className="bg-[#FFFDFB] rounded-2xl border border-[#E9DDD0] shadow-2xs overflow-hidden">
      <div className="px-4 py-3 bg-[#FDF8F3] border-b border-[#EFE5DA] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 text-rose-700" />
          <h3 className="text-sm font-bold text-[#15110E]">
            Hand-off Loop Monitoring &amp; Senior Officer Alerts
          </h3>
          <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-50 text-rose-800 border border-rose-200">
            {openCount} Pending
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
            className="h-7 px-2 rounded-lg border border-[#E5D6C6] bg-white text-xs text-[#2B2420]"
          >
            <option value="ALL">All Alerts</option>
            <option value="OPEN">Open</option>
            <option value="UNDER_REVIEW">Under Review</option>
            <option value="RESOLVED">Resolved</option>
          </select>
          <button
            type="button"
            onClick={() => setRulesOpen((v) => !v)}
            className="h-7 px-2.5 rounded-lg border border-[#E5D6C6] bg-white hover:bg-[#F7ECDF] text-xs font-semibold text-[#2B2420] inline-flex items-center gap-1 cursor-pointer"
          >
            <Settings className="w-3 h-3" /> Rules
          </button>
          <button
            type="button"
            onClick={() => void loadAlerts()}
            className="h-7 w-7 rounded-lg border border-[#E5D6C6] bg-white text-[#6B615A] inline-flex items-center justify-center cursor-pointer"
            aria-label="Refresh alerts"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      <div className="p-4 space-y-3">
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

        {rulesOpen && rule && (
          <form onSubmit={handleSaveRule} className="rounded-xl border border-[#E9DDD0] bg-[#FDF8F3] p-3 text-xs space-y-2">
            <div className="font-bold text-[#15110E]">{rule.rule_name}</div>
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-1.5">
                <span>Max Unchanged Revisits:</span>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={maxRevisits}
                  onChange={(e) => setMaxRevisits(Number(e.target.value))}
                  className="w-16 h-7 px-2 rounded border border-[#E5D6C6] bg-white"
                />
              </label>
              <label className="flex items-center gap-1.5">
                <span>Min Hops Before Loop:</span>
                <input
                  type="number"
                  min={2}
                  max={20}
                  value={minTransfers}
                  onChange={(e) => setMinTransfers(Number(e.target.value))}
                  className="w-16 h-7 px-2 rounded border border-[#E5D6C6] bg-white"
                />
              </label>
              <button
                type="submit"
                disabled={busyId === "RULE"}
                className="h-7 px-3 rounded-lg bg-[#142B49] text-white font-semibold cursor-pointer"
              >
                Save Rules
              </button>
            </div>
          </form>
        )}

        {loading && alerts.length === 0 ? (
          <div className="text-xs text-[#6B615A] py-4 text-center">Loading hand-off loop alerts...</div>
        ) : alerts.length === 0 ? (
          <div className="text-xs text-[#6B615A] py-4 text-center bg-[#FDF8F3] rounded-xl border border-[#EFE5DA]">
            No hand-off loop alerts matching filter ({statusFilter}).
          </div>
        ) : (
          <div className="space-y-2.5">
            {alerts.map((al) => (
              <div
                key={al.alert_id}
                className={`rounded-xl border p-3 text-xs space-y-2 ${
                  al.status === "RESOLVED"
                    ? "border-slate-200 bg-slate-50/70"
                    : "border-rose-200 bg-rose-50/40"
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono font-bold text-[#15110E]">{al.alert_id}</span>
                      <span className="px-1.5 py-0.5 rounded bg-white border border-slate-200 font-mono text-[10.5px]">
                        {al.grievance_id} • {al.task_code || al.task_id}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                          al.status === "RESOLVED"
                            ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                            : al.status === "UNDER_REVIEW"
                              ? "bg-amber-50 text-amber-800 border-amber-200"
                              : "bg-rose-100 text-rose-900 border-rose-300"
                        }`}
                      >
                        {al.status}
                      </span>
                    </div>
                    <p className="font-semibold text-[#2B2420]">{al.task_title}</p>
                    <p className="text-[#4A423B]">{al.reason}</p>
                    <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-[#6B615A]">
                      <span>
                        Cycle: <strong className="font-mono text-rose-800">{al.cycle_path}</strong>
                      </span>
                      <span>Transfers: <strong>{al.transfer_count}</strong></span>
                      <span>Accountable Dept: <strong>{al.accountable_department_id || al.current_department_id}</strong></span>
                      <span>Senior: <strong>{al.assigned_senior_name}</strong></span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {onOpenGrievance && (
                      <button
                        type="button"
                        onClick={() => onOpenGrievance(al.grievance_id)}
                        className="h-7 px-2.5 rounded-lg border border-[#E5D6C6] bg-white hover:bg-[#FDF8F3] font-semibold cursor-pointer"
                      >
                        Inspect Grievance
                      </button>
                    )}
                    {al.status !== "RESOLVED" && (
                      <button
                        type="button"
                        onClick={() => {
                          setActiveAlertId((prev) => (prev === al.alert_id ? null : al.alert_id));
                          setTargetDeptId(al.accountable_department_id || al.involved_departments[0] || "D002");
                        }}
                        className="h-7 px-2.5 rounded-lg bg-rose-700 hover:bg-rose-800 text-white font-semibold cursor-pointer"
                      >
                        Decide Ownership
                      </button>
                    )}
                  </div>
                </div>

                {al.transferHistory && al.transferHistory.length > 0 && (
                  <div className="bg-white rounded-lg border border-slate-200 p-2 space-y-1">
                    <div className="text-[10.5px] font-bold text-[#475569] inline-flex items-center gap-1">
                      <History className="w-3 h-3" /> Transfer Timeline ({al.transferHistory.length})
                    </div>
                    {al.transferHistory.map((tr) => (
                      <div key={tr.transfer_id} className="text-[11px] flex flex-wrap items-center gap-1.5 text-[#334155]">
                        <span className="font-semibold">{tr.from_department_id}</span>
                        <ArrowRight className="w-3 h-3" />
                        <span className="font-semibold">{tr.to_department_id}</span>
                        <span className="text-[#64748B]">• {tr.reason}</span>
                      </div>
                    ))}
                  </div>
                )}

                {al.evidence && al.evidence.length > 0 && (
                  <div className="text-[11px] text-[#475569] inline-flex items-center gap-1.5">
                    <Paperclip className="w-3 h-3" />
                    <span>{al.evidence.length} evidence item(s) attached to task.</span>
                  </div>
                )}

                {al.status === "RESOLVED" && al.resolution_remarks && (
                  <p className="text-[11px] text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1.5">
                    <strong>Resolution ({al.resolution_action}):</strong> {al.resolution_remarks} — by {al.reviewer_name}
                  </p>
                )}

                {activeAlertId === al.alert_id && al.status !== "RESOLVED" && (
                  <form
                    onSubmit={(e) => void handleResolve(e, al.alert_id)}
                    className="bg-white rounded-lg border border-rose-200 p-2.5 space-y-2"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={actionType}
                        onChange={(e) => setActionType(e.target.value as typeof actionType)}
                        className="h-8 px-2 rounded-md border border-[#CBD5E1] text-xs font-semibold"
                      >
                        <option value="ASSIGN_DEPARTMENT">Assign Responsible Dept</option>
                        <option value="APPROVE_TRANSFER">Approve Transfer</option>
                        <option value="RETURN_FOR_CLARIFICATION">Return for Clarification</option>
                      </select>
                      <select
                        value={targetDeptId}
                        onChange={(e) => setTargetDeptId(e.target.value)}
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
                        value={remarks}
                        onChange={(e) => setRemarks(e.target.value)}
                        placeholder="Mandatory senior decision remarks..."
                        className="flex-1 min-w-[180px] h-8 px-2.5 rounded-md border border-[#CBD5E1] text-xs"
                      />
                    </div>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        disabled={busyId === al.alert_id}
                        onClick={() => void handleReview(al.alert_id)}
                        className="h-7 px-2.5 rounded-md border border-amber-300 bg-amber-50 text-amber-900 font-semibold cursor-pointer"
                      >
                        Mark Under Review
                      </button>
                      <button
                        type="submit"
                        disabled={busyId === al.alert_id}
                        className="h-7 px-3 rounded-md bg-emerald-700 hover:bg-emerald-800 text-white font-semibold cursor-pointer"
                      >
                        Resolve &amp; Bind Ownership
                      </button>
                    </div>
                  </form>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
