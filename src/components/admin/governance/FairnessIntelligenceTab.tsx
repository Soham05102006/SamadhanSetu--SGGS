"use client";

import React, { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Info, Scale } from "lucide-react";
import type { PolicyFairnessReport } from "@/lib/policy-engine/policy-fairness-detector";

interface FairnessIntelligenceTabProps {
  showToast: (type: "ok" | "err", msg: string) => void;
}

export function FairnessIntelligenceTab({ showToast }: FairnessIntelligenceTabProps) {
  const [minSample, setMinSample] = useState(5);
  const [loading, setLoading] = useState(false);
  const [report, setReport] = useState<PolicyFairnessReport | null>(null);

  const loadFairness = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/policies?fairness=1&minSample=${minSample}`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (!res.ok) {
        showToast("err", data.error || "Unable to load fairness analysis.");
        return;
      }
      setReport(data);
    } catch {
      showToast("err", "Network error loading fairness analysis.");
    } finally {
      setLoading(false);
    }
  }, [minSample, showToast]);

  useEffect(() => {
    void loadFairness();
  }, [loadFairness]);

  return (
    <div className="space-y-4 text-xs">
      <section className="rounded-lg border border-slate-200 bg-white p-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-[#142B4A] flex items-center gap-1.5">
            <Scale className="w-4 h-4 text-[#2563EB]" />
            AI Policy Fairness &amp; Geographic Equity Intelligence
          </h3>
          <p className="text-[11px] text-[#64748B]">
            Stratified urban vs. rural comparison within comparable (category, priority) groups. Alerts require admin review and never auto-modify policies.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <label className="text-[11px] text-[#475569]">Min Sample Size:</label>
          <input
            type="number"
            min={3}
            max={50}
            value={minSample}
            onChange={(e) => setMinSample(Math.max(3, Number(e.target.value) || 5))}
            className="w-16 h-8 px-2 rounded border border-slate-200 bg-[#F8FAFC]"
          />
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadFairness()}
            className="h-8 px-3 rounded bg-[#142B4A] text-white font-semibold cursor-pointer"
          >
            {loading ? "Analyzing..." : "Refresh"}
          </button>
        </div>
      </section>

      {report && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="rounded-lg border border-slate-200 bg-white p-3">
              <div className="text-[11px] text-[#64748B]">Geographic Fairness Indicator</div>
              <div className="text-xl font-bold text-[#142B4A]">{report.geographicFairnessScore}/100</div>
              <div className="text-[10px] text-[#64748B]">Heuristic index across qualified areas</div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-3">
              <div className="text-[11px] text-[#64748B]">Complaints Analyzed</div>
              <div className="text-xl font-bold text-[#142B4A]">{report.totalComplaintsAnalyzed}</div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-3">
              <div className="text-[11px] text-[#64748B]">Inequality Alerts</div>
              <div className="text-xl font-bold text-[#D9561F]">{report.inequalityAlerts.length}</div>
            </div>
          </div>

          {report.inequalityAlerts.length > 0 ? (
            <section className="space-y-2">
              {report.inequalityAlerts.map((a) => (
                <div
                  key={a.alertId}
                  className="rounded-lg border border-amber-300 bg-amber-50/70 p-3.5 space-y-1 text-amber-950"
                >
                  <div className="font-bold flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 text-amber-700" />
                    [{a.severity.toUpperCase()}] {a.categoryId} ({a.priority}) — {a.urbanTaluka} vs. {a.ruralTaluka}
                  </div>
                  <p>{a.message}</p>
                  <p className="text-[11px]">
                    <strong>Evidence:</strong> {a.evidence}
                  </p>
                  <p className="text-[11px]">
                    <strong>Recommended Improvement:</strong> {a.recommendedImprovement}
                  </p>
                </div>
              ))}
            </section>
          ) : (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-emerald-900">
              No statistically qualifying geographic service disparities detected at minimum sample size n &ge; {report.minSampleSize}.
            </div>
          )}

          <section className="rounded-lg border border-slate-200 bg-white overflow-hidden">
            <div className="px-4 py-2.5 bg-[#F8FAFC] border-b border-slate-200 font-bold text-[#142B4A]">
              Qualified Area Service Comparison (n &ge; {report.minSampleSize})
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F8FAFC] border-b border-slate-200 text-[#64748B]">
                  <tr>
                    <th className="p-2.5">Taluka</th>
                    <th className="p-2.5">Type</th>
                    <th className="p-2.5">Sample (Resolved)</th>
                    <th className="p-2.5">Avg Resolution</th>
                    <th className="p-2.5">SLA Breach Rate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {report.areaComparisons.map((c) => (
                    <tr key={c.taluka}>
                      <td className="p-2.5 font-semibold text-[#142B4A]">{c.taluka}</td>
                      <td className="p-2.5">{c.areaType}</td>
                      <td className="p-2.5">
                        {c.sampleSize} ({c.resolvedCount})
                      </td>
                      <td className="p-2.5">{c.avgResolutionDays}d</td>
                      <td className="p-2.5 font-semibold">{c.slaBreachRatePct}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {report.insufficientSampleAreas.length > 0 && (
            <div className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-3 text-[11px] text-[#475569]">
              <strong>Excluded for Insufficient Sample Size (&lt; {report.minSampleSize}):</strong>{" "}
              {report.insufficientSampleAreas.map((a) => `${a.taluka} (n=${a.sampleSize})`).join(", ")}
            </div>
          )}

          <div className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-3 text-[11px] text-[#475569] space-y-1">
            <div className="font-bold text-[#142B4A] flex items-center gap-1.5">
              <Info className="w-3.5 h-3.5 text-[#2563EB]" />
              Methodology &amp; Governance Disclaimer
            </div>
            <p>{report.methodology}</p>
            <p>{report.disclaimer}</p>
          </div>
        </>
      )}
    </div>
  );
}
