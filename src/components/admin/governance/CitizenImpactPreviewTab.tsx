"use client";

import dynamic from "next/dynamic";
import React, { useState } from "react";
import { AlertTriangle, MapPin, ShieldCheck, Users } from "lucide-react";
import type { CitizenImpactPreviewResult } from "@/lib/policy-engine/citizen-impact-preview";
import type { PolicyVersionRecord } from "@/lib/policy-engine/policy-types";

const GovernanceMapView = dynamic(() => import("./GovernanceMapView"), {
  ssr: false,
  loading: () => (
    <div className="w-full h-[360px] rounded-lg border border-slate-200 bg-[#F8FAFC] flex items-center justify-center text-xs text-[#64748B]">
      Loading privacy-preserving Nanded impact map...
    </div>
  ),
});

interface CitizenImpactPreviewTabProps {
  versions: PolicyVersionRecord[];
  activeVersionId: string | null;
  showToast: (type: "ok" | "err", msg: string) => void;
}

export function CitizenImpactPreviewTab({
  versions,
  activeVersionId,
  showToast,
}: CitizenImpactPreviewTabProps) {
  const [candidateId, setCandidateId] = useState(versions[0]?.version_id ?? "");
  const [baselineId, setBaselineId] = useState(activeVersionId ?? "");
  const [deptFilter, setDeptFilter] = useState("");
  const [catFilter, setCatFilter] = useState("");
  const [talukaFilter, setTalukaFilter] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<CitizenImpactPreviewResult | null>(null);

  async function runPreview() {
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
          action: "CITIZEN_IMPACT_PREVIEW",
          candidateVersionId: candidateId,
          baselineVersionId: baselineId || null,
          filters: {
            departmentId: deptFilter.trim() || undefined,
            categoryId: catFilter.trim() || undefined,
            taluka: talukaFilter.trim() || undefined,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast("err", data.error || "Unable to load citizen impact preview.");
        return;
      }
      setResult(data);
    } catch {
      showToast("err", "Network error loading citizen impact preview.");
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
              <Users className="w-4 h-4 text-[#2563EB]" />
              Citizen Impact Preview (Zero PII)
            </h3>
            <p className="text-[11px] text-[#64748B]">
              Distinguishes verified GPS pins from approximate centroids and suppresses clusters &lt; 3 complaints.
            </p>
          </div>
          <button
            type="button"
            disabled={loading || !candidateId}
            onClick={() => void runPreview()}
            className="h-8 px-3 rounded bg-[#142B4A] hover:bg-[#1D3B63] text-white font-semibold cursor-pointer disabled:opacity-50"
          >
            {loading ? "Loading..." : "Preview Citizen Impact"}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
          <select
            value={candidateId}
            onChange={(e) => setCandidateId(e.target.value)}
            className="h-8 px-2 rounded border border-slate-200 bg-[#F8FAFC]"
          >
            {versions.map((v) => (
              <option key={v.version_id} value={v.version_id}>
                Proposed: {v.version_id}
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
          <input
            type="text"
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
            placeholder="Filter Dept ID (e.g. D021)"
            className="h-8 px-2.5 rounded border border-slate-200 bg-[#F8FAFC]"
          />
          <input
            type="text"
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value)}
            placeholder="Filter Category (e.g. C001)"
            className="h-8 px-2.5 rounded border border-slate-200 bg-[#F8FAFC]"
          />
          <input
            type="text"
            value={talukaFilter}
            onChange={(e) => setTalukaFilter(e.target.value)}
            placeholder="Filter Taluka (e.g. Nanded)"
            className="h-8 px-2.5 rounded border border-slate-200 bg-[#F8FAFC]"
          />
        </div>
      </section>

      {!result ? (
        <div className="rounded-lg border border-dashed border-slate-300 bg-white p-6 text-center text-[#64748B]">
          Click <strong>Preview Citizen Impact</strong> to view affected Nanded talukas, wards, and privacy-safe geographic clusters.
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-lg border border-slate-200 bg-white p-3">
              <div className="text-[11px] text-[#64748B]">Affected Complaints</div>
              <div className="text-xl font-bold text-[#142B4A]">
                {result.totalAffectedComplaints} / {result.totalEvaluatedComplaints}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-3">
              <div className="text-[11px] text-[#64748B]">Open Complaints Impacted</div>
              <div className="text-xl font-bold text-[#D9561F]">{result.openAffectedComplaints}</div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-3">
              <div className="text-[11px] text-[#64748B]">Verified GPS Pins</div>
              <div className="text-xl font-bold text-emerald-700">{result.verifiedGpsCount}</div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-3">
              <div className="text-[11px] text-[#64748B]">Approximate Centroids</div>
              <div className="text-xl font-bold text-amber-700">{result.centroidApproximateCount}</div>
            </div>
          </div>

          <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3 text-emerald-950 flex items-center gap-2 text-[11px]">
            <ShieldCheck className="w-4 h-4 shrink-0 text-emerald-700" />
            <span>
              {result.privacyNote} ({result.suppressedSmallClusterCount} small cluster(s) suppressed).
            </span>
          </div>

          <section className="rounded-lg border border-slate-200 bg-white p-4 space-y-2">
            <h4 className="font-bold text-[#142B4A] flex items-center gap-1.5">
              <MapPin className="w-4 h-4 text-[#2563EB]" />
              Nanded Aggregated Geographic Impact Map
            </h4>
            <GovernanceMapView clusters={result.mapClusters} />
          </section>

          {result.inequalityWarnings.length > 0 && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-amber-950 space-y-1">
              <div className="font-bold flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4" />
                Service &amp; Data Quality Warnings
              </div>
              <ul className="list-disc pl-4 text-[11px]">
                {result.inequalityWarnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </div>
          )}

          <section className="rounded-lg border border-slate-200 bg-white overflow-hidden">
            <div className="px-4 py-2.5 bg-[#F8FAFC] border-b border-slate-200 font-bold text-[#142B4A]">
              Area-wise Before vs. After SLA Comparison
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F8FAFC] border-b border-slate-200 text-[#64748B]">
                  <tr>
                    <th className="p-2.5">Taluka / Ward</th>
                    <th className="p-2.5">Complaints (Open)</th>
                    <th className="p-2.5">GPS / Centroid</th>
                    <th className="p-2.5">Baseline → Proposed SLA</th>
                    <th className="p-2.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {result.areaBreakdowns.map((a, idx) => (
                    <tr key={`${a.taluka}-${a.wardOrLocality}-${idx}`}>
                      <td className="p-2.5 font-semibold text-[#142B4A]">
                        {a.taluka} — {a.wardOrLocality}
                      </td>
                      <td className="p-2.5">
                        {a.totalComplaints} ({a.openComplaints} open)
                      </td>
                      <td className="p-2.5 text-[11px]">
                        {a.verifiedGpsCount} / {a.centroidApproximateCount}
                      </td>
                      <td className="p-2.5">
                        {a.avgBaselineSlaDays}d → <strong>{a.avgProposedSlaDays}d</strong>
                      </td>
                      <td className="p-2.5">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            a.status === "IMPROVED"
                              ? "bg-emerald-100 text-emerald-900"
                              : a.status === "EXTENDED"
                                ? "bg-rose-100 text-rose-900"
                                : "bg-slate-100 text-slate-700"
                          }`}
                        >
                          {a.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
