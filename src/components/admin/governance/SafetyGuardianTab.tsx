"use client";

import React, { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Clock, RotateCcw, ShieldAlert, ShieldCheck, ShieldOff } from "lucide-react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import type { GuardianEvaluationResult, PolicyGuardianConfig } from "@/lib/policy-engine/policy-guardian";
import type { PolicyHealthMetrics } from "@/lib/policy-engine/policy-monitoring";
import type { PolicyActivationLogRecord } from "@/lib/policy-engine/policy-types";

interface SafetyGuardianTabProps {
  monitoring: PolicyHealthMetrics | null;
  logs: PolicyActivationLogRecord[];
  onRefreshParent: () => Promise<void>;
  showToast: (type: "ok" | "err", msg: string) => void;
}

export function SafetyGuardianTab({
  monitoring,
  logs,
  onRefreshParent,
  showToast,
}: SafetyGuardianTabProps) {
  const [config, setConfig] = useState<PolicyGuardianConfig | null>(null);
  const [evalResult, setEvalResult] = useState<GuardianEvaluationResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [obsHours, setObsHours] = useState(24);
  const [minSample, setMinSample] = useState(20);
  const [maxOverridePct, setMaxOverridePct] = useState(20);
  const [maxBreachPct, setMaxBreachPct] = useState(25);
  const [maxReopenPct, setMaxReopenPct] = useState(15);
  const [confirmState, setConfirmState] = useState<{
    type: "TOGGLE_AUTO" | "EMERGENCY_DISABLE";
    title: string;
    message: string;
  } | null>(null);

  const loadGuardian = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/policies?guardian=1", { cache: "no-store" });
      const data = await res.json();
      if (res.ok && data.config) {
        const c = data.config as PolicyGuardianConfig;
        setConfig(c);
        setObsHours(c.observationWindowHours);
        setMinSample(c.minSampleSize);
        setMaxOverridePct(Math.round(c.maxOverrideRate * 100));
        setMaxBreachPct(Math.round(c.maxSlaBreachRate * 100));
        setMaxReopenPct(Math.round(c.maxReopenRate * 100));
      }
    } catch {
      showToast("err", "Unable to load Policy Guardian configuration.");
    }
  }, [showToast]);

  useEffect(() => {
    void loadGuardian();
  }, [loadGuardian]);

  async function saveThresholds(autoRollbackEnabled: boolean, emergencyDisabled = false) {
    setBusy(true);
    try {
      const res = await fetch("/api/admin/policies", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "GUARDIAN_CONFIGURE",
          guardianConfig: {
            autoRollbackEnabled,
            emergencyDisabled,
            observationWindowHours: obsHours,
            minSampleSize: minSample,
            maxOverrideRate: maxOverridePct / 100,
            maxSlaBreachRate: maxBreachPct / 100,
            maxReopenRate: maxReopenPct / 100,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast("err", data.error || "Failed to update Guardian configuration.");
        return;
      }
      setConfig(data);
      showToast("ok", "Policy Safety Guardian configuration updated.");
      await onRefreshParent();
    } catch {
      showToast("err", "Network error updating Guardian.");
    } finally {
      setBusy(false);
    }
  }

  async function runEvaluation() {
    setBusy(true);
    try {
      const res = await fetch("/api/admin/policies", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "GUARDIAN_EVALUATE" }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast("err", data.error || "Guardian evaluation failed.");
        return;
      }
      setEvalResult(data);
      await onRefreshParent();
      showToast("ok", `On-demand evaluation complete: ${data.status}`);
    } catch {
      showToast("err", "Network error running Guardian evaluation.");
    } finally {
      setBusy(false);
    }
  }

  const guardianLogs = logs.filter((l) => l.action_type.startsWith("GUARDIAN_") || l.action_type === "ROLLBACK");

  return (
    <div className="space-y-4 text-xs">
      {/* Status Banner: On-demand vs Scheduled */}
      <section className="rounded-lg border border-slate-200 bg-white p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                  config?.emergencyDisabled
                    ? "bg-rose-100 text-rose-900 border border-rose-300"
                    : config?.autoRollbackEnabled
                      ? "bg-emerald-100 text-emerald-900 border border-emerald-300"
                      : "bg-slate-100 text-slate-800 border border-slate-300"
                }`}
              >
                {config?.emergencyDisabled
                  ? "EMERGENCY DISABLED"
                  : config?.autoRollbackEnabled
                    ? "AUTO-ROLLBACK OPT-IN ENABLED"
                    : "AUTO-ROLLBACK DISABLED (SAFE DEFAULT)"}
              </span>
              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-50 text-amber-900 border border-amber-200 inline-flex items-center gap-1">
                <Clock className="w-3 h-3" />
                SCHEDULED MONITORING: REQUIRES EXTERNAL CRON (NOT ACTIVE)
              </span>
            </div>
            <h3 className="text-sm font-bold text-[#142B4A] mt-1.5 flex items-center gap-1.5">
              <ShieldAlert className="w-4 h-4 text-[#2563EB]" />
              Policy Safety Guardian
            </h3>
            <p className="text-[11px] text-[#64748B]">
              Monitors active policy health against previous stable version. Never rolls back on insufficient data.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void runEvaluation()}
              className="h-8 px-3 rounded bg-[#142B4A] hover:bg-[#1D3B63] text-white font-semibold cursor-pointer disabled:opacity-50"
            >
              Run On-Demand Evaluation
            </button>
            <button
              type="button"
              disabled={busy || !config}
              onClick={() =>
                setConfirmState({
                  type: "TOGGLE_AUTO",
                  title: config?.autoRollbackEnabled
                    ? "Disable Automatic Rollback?"
                    : "Enable Automatic Rollback Opt-In?",
                  message: config?.autoRollbackEnabled
                    ? "Guardian will only raise safety alerts and will not automatically roll back policies."
                    : "Guardian will be permitted to automatically roll back a degraded policy only when min sample size and observation window safeguards are met.",
                })
              }
              className="h-8 px-3 rounded border border-slate-300 bg-[#F8FAFC] hover:bg-slate-100 font-semibold cursor-pointer"
            >
              {config?.autoRollbackEnabled ? "Disable Auto-Rollback" : "Enable Auto-Rollback"}
            </button>
            <button
              type="button"
              disabled={busy || config?.emergencyDisabled}
              onClick={() =>
                setConfirmState({
                  type: "EMERGENCY_DISABLE",
                  title: "Emergency-Disable Policy Guardian?",
                  message:
                    "Immediately disables automatic rollback and locks Guardian until reconfigured by an authorized administrator.",
                })
              }
              className="h-8 px-3 rounded border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-900 font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
            >
              <ShieldOff className="w-3.5 h-3.5" />
              Emergency Disable
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-2 border-t border-slate-100">
          <div>
            <label className="block text-[11px] text-[#64748B] mb-1">Obs. Window (hrs)</label>
            <input
              type="number"
              min={1}
              max={720}
              value={obsHours}
              onChange={(e) => setObsHours(Number(e.target.value) || 24)}
              className="w-full h-8 px-2 rounded border border-slate-200 bg-[#F8FAFC]"
            />
          </div>
          <div>
            <label className="block text-[11px] text-[#64748B] mb-1">Min Sample Size</label>
            <input
              type="number"
              min={5}
              max={1000}
              value={minSample}
              onChange={(e) => setMinSample(Number(e.target.value) || 20)}
              className="w-full h-8 px-2 rounded border border-slate-200 bg-[#F8FAFC]"
            />
          </div>
          <div>
            <label className="block text-[11px] text-[#64748B] mb-1">Max Override (%)</label>
            <input
              type="number"
              min={5}
              max={90}
              value={maxOverridePct}
              onChange={(e) => setMaxOverridePct(Number(e.target.value) || 20)}
              className="w-full h-8 px-2 rounded border border-slate-200 bg-[#F8FAFC]"
            />
          </div>
          <div>
            <label className="block text-[11px] text-[#64748B] mb-1">Max SLA Breach (%)</label>
            <input
              type="number"
              min={5}
              max={90}
              value={maxBreachPct}
              onChange={(e) => setMaxBreachPct(Number(e.target.value) || 25)}
              className="w-full h-8 px-2 rounded border border-slate-200 bg-[#F8FAFC]"
            />
          </div>
          <div className="flex items-end">
            <button
              type="button"
              disabled={busy}
              onClick={() => void saveThresholds(Boolean(config?.autoRollbackEnabled), false)}
              className="w-full h-8 px-3 rounded border border-slate-300 bg-white hover:bg-slate-50 font-semibold cursor-pointer"
            >
              Save Thresholds
            </button>
          </div>
        </div>
      </section>

      {monitoring && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-lg border border-slate-200 bg-white p-3">
            <div className="text-[11px] text-[#64748B]">Active Policy Health</div>
            <div className="text-xl font-bold text-emerald-700">{monitoring.healthScore}/100</div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white p-3">
            <div className="text-[11px] text-[#64748B]">Observed Complaints</div>
            <div className="text-xl font-bold text-[#142B4A]">{monitoring.totalRouted}</div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white p-3">
            <div className="text-[11px] text-[#64748B]">Override / Breach Rate</div>
            <div className="text-sm font-bold text-[#142B4A]">
              {(monitoring.humanOverrideRate * 100).toFixed(1)}% / {(monitoring.slaBreachRate * 100).toFixed(1)}%
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white p-3">
            <div className="text-[11px] text-[#64748B]">Reopen Rate</div>
            <div className="text-xl font-bold text-[#142B4A]">
              {(monitoring.citizenAppealRate * 100).toFixed(1)}%
            </div>
          </div>
        </div>
      )}

      {evalResult && (
        <section className="rounded-lg border border-blue-200 bg-blue-50/40 p-4 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 font-bold text-[#142B4A]">
            <span className="inline-flex items-center gap-1.5">
              {evalResult.rollbackExecuted ? (
                <RotateCcw className="w-4 h-4 text-rose-700" />
              ) : (
                <ShieldCheck className="w-4 h-4 text-[#2563EB]" />
              )}
              On-Demand Result: {evalResult.status}
            </span>
            <span className="text-[11px] font-normal text-[#475569]">
              Sample {evalResult.sampleSize}/{evalResult.requiredSampleSize} • Window {evalResult.hoursSinceActivation}h/{evalResult.observationWindowHours}h
            </span>
          </div>
          {evalResult.degradationReasons.length > 0 && (
            <ul className="list-disc pl-4 text-[11px] text-rose-900">
              {evalResult.degradationReasons.map((r, i) => (
                <li key={i}>{r}</li>
              ))}
            </ul>
          )}
          <div className="text-[11px] text-[#475569] flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
            <span>{evalResult.schedulingNote}</span>
          </div>
        </section>
      )}

      <section className="rounded-lg border border-slate-200 bg-white overflow-hidden">
        <div className="px-4 py-2.5 bg-[#F8FAFC] border-b border-slate-200 font-bold text-[#142B4A]">
          Recent Guardian Alerts &amp; Rollback History
        </div>
        <div className="divide-y divide-slate-100 max-h-60 overflow-y-auto">
          {guardianLogs.length === 0 ? (
            <div className="p-4 text-[#64748B]">No Guardian alerts or rollbacks recorded yet.</div>
          ) : (
            guardianLogs.map((l) => (
              <div key={l.log_id} className="px-4 py-2.5 flex flex-wrap justify-between gap-2">
                <div>
                  <span className="font-mono font-bold text-[#142B4A] mr-2">{l.action_type}</span>
                  <span>{l.summary}</span>
                </div>
                <span className="text-[11px] text-[#64748B]">
                  {l.actor_name} • {new Date(l.created_at).toLocaleString()}
                </span>
              </div>
            ))
          )}
        </div>
      </section>

      <ConfirmDialog
        open={Boolean(confirmState)}
        title={confirmState?.title ?? ""}
        description={confirmState?.message ?? ""}
        busy={busy}
        tone={confirmState?.type === "EMERGENCY_DISABLE" ? "danger" : "primary"}
        confirmLabel="Confirm"
        onCancel={() => setConfirmState(null)}
        onConfirm={() => {
          const t = confirmState?.type;
          setConfirmState(null);
          if (t === "EMERGENCY_DISABLE") {
            void saveThresholds(false, true);
          } else if (t === "TOGGLE_AUTO") {
            void saveThresholds(!config?.autoRollbackEnabled, false);
          }
        }}
      />
    </div>
  );
}
