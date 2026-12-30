"use client";

import React, { useState } from "react";
import { AlertTriangle, BarChart3, Brain, Info, TrendingUp } from "lucide-react";
import type { PolicyImpactPrediction } from "@/lib/policy-engine/policy-impact-predictor";
import type { PolicyVersionRecord } from "@/lib/policy-engine/policy-types";

interface AiImpactAnalysisTabProps {
  versions: PolicyVersionRecord[];
  activeVersionId: string | null;
  showToast: (type: "ok" | "err", msg: string) => void;
}

export function AiImpactAnalysisTab({
  versions,
  activeVersionId,
  showToast,
}: AiImpactAnalysisTabProps) {
  const [candidateId, setCandidateId] = useState(versions[0]?.version_id ?? "");
  const [baselineId, setBaselineId] = useState(activeVersionId ?? "");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<PolicyImpactPrediction | null>(null);

  async function runPrediction() {
    if (!candidateId) {
      showToast("err", "Select a candidate policy version.");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/admin/policies", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "PREDICT_IMPACT",
          candidateVersionId: candidateId,
          baselineVersionId: baselineId || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast("err", data.error || "Unable to compute policy impact prediction.");
        return;
      }
      setResult(data);
    } catch {
      showToast("err", "Network error computing impact prediction.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-4 text-xs">
      <section className="rounded-lg border border-slate-200 bg-white p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-[#142B4A] flex items-center gap-1.5">
              <Brain className="w-4 h-4 text-[#2563EB]" />
              AI Policy Impact Predictor
            </h3>
            <p className="text-[11px] text-[#64748B]">
              Deterministic counterfactual replay over historical grievances (capped at 500 most recent records, non-PII).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Candidate policy version"
              value={candidateId}
              onChange={(e) => setCandidateId(e.target.value)}
              className="h-8 px-2 rounded border border-slate-200 bg-[#F8FAFC]"
            >
              {versions.map((v) => (
                <option key={v.version_id} value={v.version_id}>
                  Proposed: {v.version_id} ({v.status})
                </option>
              ))}
            </select>
            <select
              aria-label="Baseline policy version"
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
            <button
              type="button"
              disabled={loading || !candidateId}
              onClick={() => void runPrediction()}
              className="h-8 px-3 rounded bg-[#142B4A] hover:bg-[#1D3B63] text-white font-semibold cursor-pointer disabled:opacity-50"
            >
              {loading ? "Analyzing..." : "Analyze Impact"}
            </button>
          </div>
        </div>
      </section>

      {!result ? (
        <div className="rounded-lg border border-dashed border-slate-300 bg-white p-6 text-center text-[#64748B]">
          Select a proposed policy version and click <strong>Analyze Impact</strong> to estimate workload, SLA breach risk, and citizen service benefits from real historical complaints.
        </div>
      ) : (
        <>
          {!result.sufficientData && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-amber-900 font-semibold flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              Insufficient Historical Data Warning: Only {result.sampleSize} record(s) found. Estimates carry LOW confidence.
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-lg border border-slate-200 bg-white p-3">
              <div className="text-[11px] text-[#64748B]">Impact Score (Estimated)</div>
              <div className="text-xl font-bold text-[#142B4A]">{result.impactScore}/100</div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-3">
              <div className="text-[11px] text-[#64748B]">Historical Sample Size</div>
              <div className="text-xl font-bold text-[#142B4A]">{result.sampleSize}</div>
              <div className="text-[10px] text-[#64748B]">Actual DB records</div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-3">
              <div className="text-[11px] text-[#64748B]">Affected Complaints (Est.)</div>
              <div className="text-xl font-bold text-[#D9561F]">
                {result.affectedComplaintsEstimate} ({result.affectedPercentage}%)
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-3">
              <div className="text-[11px] text-[#64748B]">Confidence Level</div>
              <div className="text-xl font-bold text-[#142B4A]">
                {result.confidenceLevel} ({result.confidenceScore}%)
              </div>
              <div className="text-[10px] text-[#64748B]">Sample-size heuristic, not statistical accuracy</div>
            </div>
          </div>

          {/* SLA Breach & Resolution Shift */}
          <section className="rounded-lg border border-slate-200 bg-white p-4 grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <h4 className="font-bold text-[#142B4A] flex items-center gap-1.5">
                <BarChart3 className="w-4 h-4 text-[#2563EB]" />
                SLA Breach Probability (Historical Replay)
              </h4>
              <div className="space-y-2">
                <div>
                  <div className="flex justify-between text-[11px]">
                    <span>Current Baseline ({result.baselineVersionId ?? "None"})</span>
                    <strong>{result.slaBreachProbabilityBefore}%</strong>
                  </div>
                  <div className="h-2.5 rounded bg-slate-100 overflow-hidden mt-1">
                    <div
                      className="h-full bg-slate-500"
                      style={{ width: `${Math.min(100, result.slaBreachProbabilityBefore)}%` }}
                    />
                  </div>
                </div>
                <div>
                  <div className="flex justify-between text-[11px]">
                    <span>Proposed Policy ({result.candidateVersionId})</span>
                    <strong>{result.slaBreachProbabilityAfter}%</strong>
                  </div>
                  <div className="h-2.5 rounded bg-slate-100 overflow-hidden mt-1">
                    <div
                      className={`h-full ${
                        result.slaBreachProbabilityAfter > result.slaBreachProbabilityBefore
                          ? "bg-rose-600"
                          : "bg-emerald-600"
                      }`}
                      style={{ width: `${Math.min(100, result.slaBreachProbabilityAfter)}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <h4 className="font-bold text-[#142B4A] flex items-center gap-1.5">
                <TrendingUp className="w-4 h-4 text-emerald-700" />
                Estimated Citizen Service Impact
              </h4>
              <p className="text-[#334155]">
                <strong>Target SLA Shift:</strong>{" "}
                {result.expectedResolutionTimeChangeDays > 0
                  ? `+${result.expectedResolutionTimeChangeDays}`
                  : result.expectedResolutionTimeChangeDays}{" "}
                working day(s)
              </p>
              <p className="text-[#334155]">{result.citizenServiceImprovementEstimate}</p>
            </div>
          </section>

          {/* Department Impacts */}
          <section className="rounded-lg border border-slate-200 bg-white p-4 space-y-2">
            <h4 className="font-bold text-[#142B4A]">Affected Departments (Workload &amp; Capacity Estimate)</h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {result.departmentImpacts.map((d) => (
                <div key={d.departmentId} className="rounded border border-slate-200 bg-[#F8FAFC] p-3 space-y-1">
                  <div className="font-bold text-[#142B4A] truncate">
                    {d.departmentId} — {d.departmentName}
                  </div>
                  <div className="text-[11px] text-[#475569]">
                    Workload: {d.baselineComplaints} → <strong>{d.projectedComplaints}</strong> (
                    {d.workloadDeltaPct >= 0 ? `+${d.workloadDeltaPct}%` : `${d.workloadDeltaPct}%`})
                  </div>
                  <div className="text-[11px] text-[#475569]">
                    Est. Officer Capacity Delta: <strong>{d.estimatedOfficerCapacityDelta}</strong> • Breach Risk:{" "}
                    <strong>{d.slaBreachRiskPct}%</strong>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Warnings + Methodology */}
          {result.riskWarnings.length > 0 && (
            <section className="rounded-lg border border-rose-200 bg-rose-50/70 p-3.5 space-y-1 text-rose-950">
              <div className="font-bold flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-rose-700" />
                Operational Risk Warnings
              </div>
              <ul className="list-disc pl-4 space-y-0.5 text-[11px]">
                {result.riskWarnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </section>
          )}

          <section className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-3.5 space-y-1.5 text-[11px] text-[#475569]">
            <div className="font-bold text-[#142B4A] flex items-center gap-1.5">
              <Info className="w-3.5 h-3.5 text-[#2563EB]" />
              Methodology &amp; Limitations
            </div>
            <p>{result.methodology}</p>
            <ul className="list-disc pl-4 space-y-0.5">
              {result.limitations.map((l, i) => (
                <li key={i}>{l}</li>
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}
