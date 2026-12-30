"use client";

import React, { useCallback, useEffect, useState } from "react";
import { FlaskConical, Info, Save } from "lucide-react";
import type {
  DigitalTwinScenarioResult,
  SavedDigitalTwinScenario,
} from "@/lib/policy-engine/policy-digital-twin";
import type { PolicyVersionRecord } from "@/lib/policy-engine/policy-types";

interface PolicyDigitalTwinTabProps {
  versions: PolicyVersionRecord[];
  activeVersionId: string | null;
  showToast: (type: "ok" | "err", msg: string) => void;
}

export function PolicyDigitalTwinTab({
  versions,
  activeVersionId,
  showToast,
}: PolicyDigitalTwinTabProps) {
  const [candidateId, setCandidateId] = useState(versions[0]?.version_id ?? "");
  const [baselineId, setBaselineId] = useState(activeVersionId ?? "");
  const [horizonDays, setHorizonDays] = useState<7 | 30 | 90>(30);
  const [volumeMult, setVolumeMult] = useState(1);
  const [capacityMult, setCapacityMult] = useState(1);
  const [overrideCat, setOverrideCat] = useState("C001");
  const [overrideSla, setOverrideSla] = useState("");
  const [scenarioName, setScenarioName] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<DigitalTwinScenarioResult | null>(null);
  const [savedScenarios, setSavedScenarios] = useState<SavedDigitalTwinScenario[]>([]);
  const [compareScenario, setCompareScenario] = useState<SavedDigitalTwinScenario | null>(null);

  const loadScenarios = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/policies?digitalTwin=1", { cache: "no-store" });
      const data = await res.json();
      if (res.ok && Array.isArray(data.scenarios)) {
        setSavedScenarios(data.scenarios);
      }
    } catch {
      // ignore initial load error
    }
  }, []);

  useEffect(() => {
    void loadScenarios();
  }, [loadScenarios]);

  function buildConfig() {
    const slaOverrides: Record<string, number> = {};
    if (overrideCat.trim() && overrideSla.trim() && Number(overrideSla) > 0) {
      slaOverrides[overrideCat.trim()] = Math.round(Number(overrideSla));
    }
    return {
      candidateVersionId: candidateId,
      baselineVersionId: baselineId || null,
      horizonDays,
      slaOverrides,
      volumeMultiplier: volumeMult,
      capacityMultiplier: capacityMult,
    };
  }

  async function runTwin() {
    if (!candidateId) {
      showToast("err", "Select a candidate policy version.");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/admin/policies", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "DIGITAL_TWIN_RUN",
          digitalTwinConfig: buildConfig(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast("err", data.error || "Digital Twin simulation failed.");
        return;
      }
      setResult(data);
    } catch {
      showToast("err", "Network error running Digital Twin.");
    } finally {
      setBusy(false);
    }
  }

  async function saveScenario() {
    if (!scenarioName.trim()) {
      showToast("err", "Enter a scenario name before saving.");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/admin/policies", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "DIGITAL_TWIN_SAVE",
          scenarioName: scenarioName.trim(),
          digitalTwinConfig: buildConfig(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast("err", data.error || "Unable to save Digital Twin scenario.");
        return;
      }
      setResult(data.result);
      setScenarioName("");
      showToast("ok", `Saved scenario "${data.scenario_name}".`);
      await loadScenarios();
    } catch {
      showToast("err", "Network error saving scenario.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4 text-xs">
      <section className="rounded-lg border border-slate-200 bg-white p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-indigo-100 text-indigo-900">
              ISOLATED SIMULATION ONLY — NOT ACTUAL OUTCOMES
            </span>
            <h3 className="text-sm font-bold text-[#142B4A] mt-1 flex items-center gap-1.5">
              <FlaskConical className="w-4 h-4 text-[#2563EB]" />
              Policy Digital Twin Simulator
            </h3>
            <p className="text-[11px] text-[#64748B]">
              Read-only virtual environment. Never modifies grievances, staff tasks, or notifications.
            </p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={busy || !candidateId}
              onClick={() => void runTwin()}
              className="h-8 px-3 rounded bg-[#142B4A] hover:bg-[#1D3B63] text-white font-semibold cursor-pointer disabled:opacity-50"
            >
              {busy ? "Simulating..." : "Run Digital Twin"}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-2">
          <select
            value={candidateId}
            onChange={(e) => setCandidateId(e.target.value)}
            className="h-8 px-2 rounded border border-slate-200 bg-[#F8FAFC]"
          >
            {versions.map((v) => (
              <option key={v.version_id} value={v.version_id}>
                Candidate: {v.version_id}
              </option>
            ))}
          </select>
          <select
            value={baselineId}
            onChange={(e) => setBaselineId(e.target.value)}
            className="h-8 px-2 rounded border border-slate-200 bg-[#F8FAFC]"
          >
            <option value="">Baseline: Active ({activeVersionId ?? "None"})</option>
            {versions.map((v) => (
              <option key={v.version_id} value={v.version_id}>
                Baseline: {v.version_id}
              </option>
            ))}
          </select>
          <select
            value={horizonDays}
            onChange={(e) => setHorizonDays(Number(e.target.value) as 7 | 30 | 90)}
            className="h-8 px-2 rounded border border-slate-200 bg-[#F8FAFC]"
          >
            <option value={7}>Horizon: 7 Days</option>
            <option value={30}>Horizon: 30 Days</option>
            <option value={90}>Horizon: 90 Days</option>
          </select>
          <input
            type="number"
            step="0.25"
            min={0.25}
            max={5}
            value={volumeMult}
            onChange={(e) => setVolumeMult(Number(e.target.value) || 1)}
            placeholder="Volume mult (1.0)"
            title="Volume multiplier"
            className="h-8 px-2 rounded border border-slate-200 bg-[#F8FAFC]"
          />
          <input
            type="number"
            step="0.25"
            min={0.25}
            max={5}
            value={capacityMult}
            onChange={(e) => setCapacityMult(Number(e.target.value) || 1)}
            placeholder="Capacity mult (1.0)"
            title="Officer capacity multiplier"
            className="h-8 px-2 rounded border border-slate-200 bg-[#F8FAFC]"
          />
          <div className="flex gap-1">
            <input
              type="text"
              value={overrideCat}
              onChange={(e) => setOverrideCat(e.target.value)}
              placeholder="Cat"
              className="w-16 h-8 px-2 rounded border border-slate-200 bg-[#F8FAFC]"
            />
            <input
              type="number"
              min={1}
              max={60}
              value={overrideSla}
              onChange={(e) => setOverrideSla(e.target.value)}
              placeholder="SLA d"
              className="w-full h-8 px-2 rounded border border-slate-200 bg-[#F8FAFC]"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <input
            type="text"
            value={scenarioName}
            onChange={(e) => setScenarioName(e.target.value)}
            placeholder="Scenario name (e.g. Monsoon Surge 1.5x)"
            className="h-8 px-2.5 rounded border border-slate-200 bg-[#F8FAFC] w-64"
          />
          <button
            type="button"
            disabled={busy || !candidateId}
            onClick={() => void saveScenario()}
            className="h-8 px-3 rounded border border-slate-300 bg-white hover:bg-slate-50 font-semibold inline-flex items-center gap-1 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            Save Scenario
          </button>
        </div>
      </section>

      {result && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-lg border border-slate-200 bg-white p-3">
              <div className="text-[11px] text-[#64748B]">Projected Volume ({result.horizonDays}d)</div>
              <div className="text-xl font-bold text-[#142B4A]">{result.projectedComplaintsInHorizon}</div>
              <div className="text-[10px] text-[#64748B]">Base sample: {result.historicalSampleSize}</div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-3">
              <div className="text-[11px] text-[#64748B]">SLA Compliance (Sim)</div>
              <div className="text-xl font-bold text-emerald-700">
                {result.baselineSlaCompliancePct}% → {result.projectedSlaCompliancePct}%
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-3">
              <div className="text-[11px] text-[#64748B]">Avg Target SLA (Sim)</div>
              <div className="text-xl font-bold text-[#142B4A]">
                {result.avgResolutionBeforeDays}d → {result.avgResolutionAfterDays}d
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-3">
              <div className="text-[11px] text-[#64748B]">Confidence</div>
              <div className="text-xl font-bold text-[#142B4A]">{result.confidenceLevel}</div>
            </div>
          </div>

          <section className="rounded-lg border border-slate-200 bg-white p-4 space-y-2">
            <h4 className="font-bold text-[#142B4A]">Simulated Department Workloads</h4>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {result.departmentWorkloads.map((d) => (
                <div key={d.departmentId} className="rounded border border-slate-200 bg-[#F8FAFC] p-2.5">
                  <div className="font-bold text-[#142B4A] truncate">{d.departmentId} — {d.departmentName}</div>
                  <div className="text-[11px] text-[#475569]">
                    {d.baselineProjectedCount} → <strong>{d.candidateProjectedCount}</strong> ({d.utilizationPct}% util)
                  </div>
                </div>
              ))}
            </div>
          </section>

          <div className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-3 text-[11px] text-[#475569] space-y-1">
            <div className="font-bold text-[#142B4A] flex items-center gap-1.5">
              <Info className="w-3.5 h-3.5 text-[#2563EB]" />
              Simulation Assumptions &amp; Limitations
            </div>
            <ul className="list-disc pl-4">
              {[...result.assumptions, ...result.limitations].map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ul>
          </div>
        </>
      )}

      {/* Saved Scenarios & Side-by-Side Comparison */}
      <section className="rounded-lg border border-slate-200 bg-white overflow-hidden">
        <div className="px-4 py-2.5 bg-[#F8FAFC] border-b border-slate-200 font-bold text-[#142B4A]">
          Saved Digital Twin Scenarios ({savedScenarios.length})
        </div>
        {savedScenarios.length === 0 ? (
          <div className="p-4 text-[#64748B]">No saved simulation scenarios yet.</div>
        ) : (
          <div className="divide-y divide-slate-100">
            {savedScenarios.map((s) => (
              <div key={s.scenario_id} className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-bold text-[#142B4A]">{s.scenario_name}</span>{" "}
                  <span className="font-mono text-[11px] text-[#64748B]">
                    ({s.policy_version_id}, {s.horizon_days}d)
                  </span>
                  <div className="text-[11px] text-[#475569]">
                    SLA Compliance: {s.result.projectedSlaCompliancePct}% • Volume: {s.result.projectedComplaintsInHorizon} • By {s.created_by_name}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setCompareScenario(s)}
                  className="h-7 px-2.5 rounded border border-slate-200 bg-white hover:bg-slate-50 font-semibold cursor-pointer"
                >
                  Compare Side-by-Side
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {compareScenario && result && (
        <section className="rounded-lg border border-indigo-200 bg-indigo-50/40 p-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="rounded bg-white border border-slate-200 p-3">
            <div className="font-bold text-[#142B4A]">Current Run ({result.candidateVersionId}, {result.horizonDays}d)</div>
            <div>Compliance: {result.projectedSlaCompliancePct}% • Avg Target: {result.avgResolutionAfterDays}d</div>
          </div>
          <div className="rounded bg-white border border-slate-200 p-3">
            <div className="font-bold text-[#142B4A]">Saved: {compareScenario.scenario_name} ({compareScenario.horizon_days}d)</div>
            <div>Compliance: {compareScenario.result.projectedSlaCompliancePct}% • Avg Target: {compareScenario.result.avgResolutionAfterDays}d</div>
          </div>
        </section>
      )}
    </div>
  );
}
