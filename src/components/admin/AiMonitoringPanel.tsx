"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Bot,
  CheckCircle2,
  Eye,
  Play,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { PriorityBadge, StatusBadge } from "@/components/Badges";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { useAdminContext } from "@/components/admin/AdminContext";
import { ComplaintDetailModal } from "@/components/admin/ComplaintDetailModal";
import { EmptyStateCard } from "@/components/ui/DesignSystem";
import type { EvalSuiteReport } from "@/lib/eval-runner";

interface AiMonitoringPayload {
  ok: true;
  serviceStatus: {
    engineName: string;
    status: string;
    externalLlmConfigured: boolean;
    externalLlmNote: string;
    totalRuns: number;
    totalTraces: number;
    avgDurationMs: number;
    avgConfidence: number;
    lastRunAt: string | null;
    policyGateEnforced: boolean;
  };
  agentPerformance: Array<{
    agent_name: string;
    runCount: number;
    avgDurationMs: number;
    avgConfidence: number;
    autoCount: number;
    humanReviewCount: number;
    quarantineCount: number;
    attentionCount: number;
  }>;
  classificationStats: {
    confidenceBuckets: { low: number; medium: number; high: number };
    routingDistribution: Array<{ routing_mode: string; count: number }>;
    priorityDistribution: Array<{ priority: string; count: number }>;
  };
  humanReviewQueue: Array<{
    grievance_id: string;
    category_id: string;
    category: string;
    subcategory: string;
    department_id: string;
    status: string;
    priority: string;
    ai_confidence: number;
    ai_summary: string;
    routing_mode: string;
    sensitive: boolean;
    identity_hiding: boolean;
    completeness_status: string;
    is_quarantined: boolean;
    incident_match_status: string;
    possible_incident_id: string | null;
    taluka: string;
    submission_date: string;
  }>;
  recentRuns: Array<{
    run_id: string;
    grievance_id: string;
    trace_id: string;
    agent_name: string;
    step_order: number;
    confidence: number;
    outcome: string;
    routing_decision: string;
    policy_rule: string;
    action_taken: string;
    duration_ms: number;
    created_at: string;
  }>;
  interviewerTelemetry?: {
    totalInterviews: number;
    completedInterviews: number;
    incompleteInterviews: number;
    completionRatePct: number;
    questionsAsked: number;
    repeatedQuestions: number;
    repeatedQuestionRatePct: number;
    avgLatencyMs: number;
    llmFailures: number;
    fieldCorrections: number;
    maskedExamples: Array<{
      exampleId: string;
      language: string;
      citizenTextMasked: string;
      predictedCategory: string;
      expectedIntent: string;
      expectedNextQuestion: string;
      reviewStatus: string;
      createdAt: string;
    }>;
  };
  evalMeta: {
    version: string;
    suiteName: string;
    totalCases: number;
    byLanguage: Record<string, number>;
  };
  decisionSupport?: {
    totalAnalyzed: number;
    totalRecommendations: number;
    acceptedCount: number;
    modifiedCount: number;
    rejectedCount: number;
    pendingCount: number;
    evaluatedOutcomes: number;
    accurateOutcomes: number;
    outcomeAccuracy: number | null;
    validatedTrainingCount: number;
    frequentDepts: Array<{ department: string; count: number }>;
    commonCategories: Array<{ category: string; count: number }>;
    resolutionPatterns: Array<{ workflow_action: string; outcome_status: string; count: number; avg_days: number | null }>;
    modelVersions: Array<Record<string, unknown>>;
    activeModel: { version_id: string; model_name: string };
  };
  evalReport: EvalSuiteReport | null;
}

export function AiMonitoringPanel() {
  const { session, categories, departments, showToast, refreshBadgeCounts } = useAdminContext();
  const [tab, setTab] = useState<"overview" | "dss" | "review" | "traces" | "eval">("overview");
  const [modelNotes, setModelNotes] = useState("");
  const [approvingModel, setApprovingModel] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<AiMonitoringPayload | null>(null);

  const [traceFilter, setTraceFilter] = useState<"ALL" | "ATTENTION">("ALL");
  const [overrideDeptByGid, setOverrideDeptByGid] = useState<Record<string, string>>({});
  const [overrideCatByGid, setOverrideCatByGid] = useState<Record<string, string>>({});
  const [overrideNoteByGid, setOverrideNoteByGid] = useState<Record<string, string>>({});
  const [busyGid, setBusyGid] = useState<string | null>(null);
  const [confirmRestoreGid, setConfirmRestoreGid] = useState<string | null>(null);

  const [evalRunning, setEvalRunning] = useState(false);
  const [showAllEvalCases, setShowAllEvalCases] = useState(false);

  const [selectedGrievanceId, setSelectedGrievanceId] = useState<string | null>(null);
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);

  const openComplaintDetails = useCallback((grievanceId: string) => {
    setSelectedGrievanceId(grievanceId);
    setIsDetailModalOpen(true);
  }, []);

  const closeComplaintDetails = useCallback(() => {
    setIsDetailModalOpen(false);
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/ai-monitoring");
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Unable to load AI monitoring metrics.");
      } else {
        setData(json as AiMonitoringPayload);
      }
    } catch {
      setError("Network error loading AI monitoring data.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (session?.role === "ADMIN") {
      void loadData();
    }
  }, [session?.role, loadData]);

  const filteredRuns = useMemo(() => {
    const runs = data?.recentRuns ?? [];
    if (traceFilter === "ALL") return runs;
    return runs.filter((r) => ["HUMAN_REVIEW", "NEEDS_INFO", "QUARANTINED", "ERROR"].includes(r.outcome));
  }, [data?.recentRuns, traceFilter]);

  async function handleHumanOverride(
    g: AiMonitoringPayload["humanReviewQueue"][number],
    action: "APPROVE_ROUTING" | "DIRECT_DEPT_OFFICER" | "RESTORE_FROM_QUARANTINE"
  ) {
    setBusyGid(g.grievance_id);
    try {
      const targetCategoryId = overrideCatByGid[g.grievance_id] || g.category_id;
      const selectedCat = categories.find((c) => c.category_id === targetCategoryId);
      const targetDepartmentId =
        overrideDeptByGid[g.grievance_id] || selectedCat?.responsible_department_id || g.department_id;
      const note =
        overrideNoteByGid[g.grievance_id]?.trim() ||
        (action === "RESTORE_FROM_QUARANTINE"
          ? "Restored from spam quarantine by Super Admin human review."
          : `Human AI review decision (${action}) recorded by Super Admin.`);

      const res = await fetch(`/api/grievances/${encodeURIComponent(g.grievance_id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          targetCategoryId,
          targetDepartmentId,
          note,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        showToast("err", json.error || "Override action failed.");
      } else {
        showToast("ok", `Human review decision saved for ${g.grievance_id}.`);
        await Promise.all([loadData(), refreshBadgeCounts()]);
      }
    } catch {
      showToast("err", "Network error applying override.");
    } finally {
      setBusyGid(null);
      setConfirmRestoreGid(null);
    }
  }

  async function handleRerunPipeline(grievanceId: string) {
    setBusyGid(grievanceId);
    try {
      const res = await fetch(`/api/grievances/${encodeURIComponent(grievanceId)}/agents`, {
        method: "POST",
      });
      const json = await res.json();
      if (!res.ok) {
        showToast("err", json.error || "Failed to re-run AI agent pipeline.");
      } else {
        showToast("ok", `Re-ran 6-agent AI pipeline on ${grievanceId}.`);
        await loadData();
      }
    } catch {
      showToast("err", "Network error re-running pipeline.");
    } finally {
      setBusyGid(null);
    }
  }

  async function handleRunEval() {
    setEvalRunning(true);
    try {
      const res = await fetch("/api/admin/eval", { method: "POST" });
      const json = await res.json();
      if (!res.ok) {
        showToast("err", json.error || "Failed to execute evaluation suite.");
      } else {
        showToast("ok", "Completed synthetic multilingual AI evaluation run.");
        await loadData();
      }
    } catch {
      showToast("err", "Network error executing evaluation suite.");
    } finally {
      setEvalRunning(false);
    }
  }

  if (loading && !data) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="h-28 rounded-lg bg-slate-200/70" />
        <div className="h-64 rounded-lg bg-slate-200/70" />
      </div>
    );
  }

  const totalConf =
    (data?.classificationStats.confidenceBuckets.low ?? 0) +
    (data?.classificationStats.confidenceBuckets.medium ?? 0) +
    (data?.classificationStats.confidenceBuckets.high ?? 0);

  return (
    <div className="space-y-5">
      {/* Header & Service Status */}
      <div className="bg-white rounded-lg border border-[#E2E8F0] p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-[#142B4A] flex items-center gap-2">
              <Bot className="w-5 h-5 text-[#2563EB]" />
              AI Monitoring &amp; Evaluation Center
            </h1>
            <p className="text-xs text-[#64748B] mt-1">
              Monitor AI classification, confidence calibration, policy-gate holds, human review overrides, and synthetic benchmarks.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadData()}
            className="h-9 inline-flex items-center gap-1.5 px-3.5 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] text-xs font-semibold text-[#142B4A] cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>

        {data && (
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
            <div className="p-3.5 rounded-lg border border-teal-200 bg-[#F0FDFA] md:col-span-2 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-[#142B4A]">{data.serviceStatus.engineName}</span>
                <span className="px-2 py-0.5 rounded-[4px] text-[10px] font-bold bg-emerald-700 text-white">
                  {data.serviceStatus.status}
                </span>
              </div>
              <p className="text-[11px] text-[#334155]">{data.serviceStatus.externalLlmNote}</p>
            </div>
            <div className="p-3.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC]">
              <div className="text-[#64748B]">Executed Runs / Traces</div>
              <div className="text-lg font-bold text-[#142B4A] mt-0.5">
                {data.serviceStatus.totalRuns} runs • {data.serviceStatus.totalTraces} traces
              </div>
              <div className="text-[11px] text-[#64748B]">Avg latency: {data.serviceStatus.avgDurationMs} ms</div>
            </div>
            <div className="p-3.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC]">
              <div className="text-[#64748B]">Policy Gate &amp; Confidence</div>
              <div className="text-lg font-bold text-[#142B4A] mt-0.5">
                {Math.round(data.serviceStatus.avgConfidence * 100)}% avg conf
              </div>
              <div className="text-[11px] text-[#0D9488] font-semibold">
                {data.serviceStatus.policyGateEnforced ? "Policy Gate Enforced (Safe Boundaries)" : "Warning"}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Policy Safeguard Notice */}
      <div className="rounded-lg bg-amber-50 border border-amber-200 px-4 py-3 text-xs text-amber-950 flex items-start gap-2">
        <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
        <span>
          <strong>Human-in-the-Loop Governance:</strong> AI classification, priority scoring, and incident cluster hints assist triage but never substitute final administrative authority on sensitive, low-confidence (&lt;0.72), disputed, or incomplete cases.
        </span>
      </div>

      {error && (
        <div className="p-4 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-900">
          {error}
        </div>
      )}

      {/* Sub-navigation tabs */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            ["overview", "Pipeline & Model Metrics", Activity],
            ["dss", "Decision Support & Learning", Sparkles],
            ["review", `Human Review & Overrides (${data?.humanReviewQueue.length ?? 0})`, AlertTriangle],
            ["traces", `Recent Runs & Errors (${data?.recentRuns.length ?? 0})`, Bot],
            ["eval", "Synthetic Benchmark Eval", Sparkles],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`h-9 inline-flex items-center gap-1.5 px-3.5 rounded-lg text-xs font-semibold cursor-pointer ${
              tab === id
                ? "bg-[#142B4A] text-white"
                : "bg-white text-[#142B4A] border border-[#E2E8F0] hover:bg-[#F8FAFC]"
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
            {label}
          </button>
        ))}
      </div>

      {tab === "dss" && data && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-6 gap-3 text-xs">
            <div className="bg-white rounded-lg border border-[#E2E8F0] p-4 shadow-sm">
              <div className="text-[#64748B]">Complaints Analyzed</div>
              <div className="text-xl font-bold text-[#142B4A] mt-1 tabular-nums">
                {data.decisionSupport?.totalAnalyzed ?? 0}
              </div>
            </div>
            <div className="bg-white rounded-lg border border-[#E2E8F0] p-4 shadow-sm">
              <div className="text-[#64748B]">Recommendations</div>
              <div className="text-xl font-bold text-[#142B4A] mt-1 tabular-nums">
                {data.decisionSupport?.totalRecommendations ?? 0}
              </div>
            </div>
            <div className="bg-white rounded-lg border border-emerald-200 p-4 shadow-sm">
              <div className="text-emerald-800">Accepted</div>
              <div className="text-xl font-bold text-emerald-700 mt-1 tabular-nums">
                {data.decisionSupport?.acceptedCount ?? 0}
              </div>
            </div>
            <div className="bg-white rounded-lg border border-amber-200 p-4 shadow-sm">
              <div className="text-amber-800">Modified</div>
              <div className="text-xl font-bold text-amber-700 mt-1 tabular-nums">
                {data.decisionSupport?.modifiedCount ?? 0}
              </div>
            </div>
            <div className="bg-white rounded-lg border border-rose-200 p-4 shadow-sm">
              <div className="text-rose-800">Rejected</div>
              <div className="text-xl font-bold text-rose-700 mt-1 tabular-nums">
                {data.decisionSupport?.rejectedCount ?? 0}
              </div>
            </div>
            <div className="bg-white rounded-lg border border-indigo-200 p-4 shadow-sm">
              <div className="text-indigo-800">Outcome Accuracy</div>
              <div className="text-xl font-bold text-indigo-900 mt-1 tabular-nums">
                {data.decisionSupport?.outcomeAccuracy !== null &&
                data.decisionSupport?.outcomeAccuracy !== undefined
                  ? `${data.decisionSupport.outcomeAccuracy}%`
                  : "No outcomes yet"}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="bg-white rounded-lg border border-[#E2E8F0] p-5 shadow-sm space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#64748B]">
                Frequently Recommended Departments
              </h3>
              {(data.decisionSupport?.frequentDepts?.length ?? 0) === 0 ? (
                <div className="text-xs text-[#64748B]">No recommendations generated yet.</div>
              ) : (
                <div className="space-y-2 text-xs">
                  {data.decisionSupport?.frequentDepts.map((d) => (
                    <div key={d.department} className="flex justify-between items-center">
                      <span className="font-medium text-[#334155] truncate">{d.department}</span>
                      <span className="font-bold text-[#142B4A] tabular-nums">{d.count}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white rounded-lg border border-[#E2E8F0] p-5 shadow-sm space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#64748B]">
                Common Analyzed Categories
              </h3>
              {(data.decisionSupport?.commonCategories?.length ?? 0) === 0 ? (
                <div className="text-xs text-[#64748B]">No category recommendations yet.</div>
              ) : (
                <div className="space-y-2 text-xs">
                  {data.decisionSupport?.commonCategories.map((c) => (
                    <div key={c.category} className="flex justify-between items-center">
                      <span className="font-medium text-[#334155] truncate">{c.category}</span>
                      <span className="font-bold text-[#142B4A] tabular-nums">{c.count}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white rounded-lg border border-[#E2E8F0] p-5 shadow-sm space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#64748B]">
                Validated Resolution Patterns
              </h3>
              {(data.decisionSupport?.resolutionPatterns?.length ?? 0) === 0 ? (
                <div className="text-xs text-[#64748B]">
                  No validated non-sensitive resolution patterns recorded yet.
                </div>
              ) : (
                <div className="space-y-2 text-xs">
                  {data.decisionSupport?.resolutionPatterns.map((p, idx) => (
                    <div key={idx} className="flex justify-between items-center gap-2">
                      <span className="font-medium text-[#334155] truncate">
                        {p.workflow_action} → {p.outcome_status}
                      </span>
                      <span className="font-bold text-emerald-700 shrink-0 tabular-nums">
                        {p.count}x{p.avg_days ? ` (${p.avg_days}d)` : ""}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="bg-white rounded-lg border border-[#E2E8F0] p-5 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-[#142B4A]">
                  Controlled Learning Pipeline &amp; Model Versions
                </h3>
                <p className="text-xs text-[#64748B] mt-0.5">
                  Active model: <strong>{data.decisionSupport?.activeModel.model_name}</strong> • Validated training records:{" "}
                  <strong>{data.decisionSupport?.validatedTrainingCount ?? 0}</strong> (sensitive/identity-hidden cases excluded)
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={modelNotes}
                  onChange={(e) => setModelNotes(e.target.value)}
                  placeholder="Release notes for model update..."
                  className="h-8 rounded-lg border border-slate-300 px-2.5 text-xs w-64"
                />
                <button
                  type="button"
                  disabled={approvingModel}
                  onClick={async () => {
                    setApprovingModel(true);
                    try {
                      const res = await fetch("/api/admin/ai-monitoring", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ notes: modelNotes.trim() || undefined }),
                      });
                      const json = await res.json();
                      if (!res.ok) {
                        showToast("err", json.error || "Failed to approve model update.");
                      } else {
                        setModelNotes("");
                        showToast("ok", `Approved controlled model update ${json.modelName}.`);
                        await loadData();
                      }
                    } catch {
                      showToast("err", "Network error approving model update.");
                    } finally {
                      setApprovingModel(false);
                    }
                  }}
                  className="h-8 px-3.5 rounded-lg bg-[#142B4A] hover:bg-[#1D3B63] text-white text-xs font-semibold disabled:opacity-50"
                >
                  {approvingModel ? "Approving..." : "Approve Controlled Model Update"}
                </button>
              </div>
            </div>

            <div className="overflow-x-auto border border-[#E2E8F0] rounded-md">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F8FAFC] text-[#64748B] border-b border-[#E2E8F0]">
                  <tr>
                    <th className="p-2.5">Version</th>
                    <th className="p-2.5">Status</th>
                    <th className="p-2.5">Validated Samples</th>
                    <th className="p-2.5">Outcome Accuracy</th>
                    <th className="p-2.5">Acceptance Rate</th>
                    <th className="p-2.5">Approved By</th>
                    <th className="p-2.5">Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {(data.decisionSupport?.modelVersions ?? []).map((v) => (
                    <tr key={String(v.version_id)}>
                      <td className="p-2.5 font-mono font-semibold text-[#142B4A]">{String(v.model_name)}</td>
                      <td className="p-2.5">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            String(v.status) === "ACTIVE"
                              ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                              : "bg-slate-100 text-slate-600"
                          }`}
                        >
                          {String(v.status)}
                        </span>
                      </td>
                      <td className="p-2.5 tabular-nums">{Number(v.training_sample_count ?? 0)}</td>
                      <td className="p-2.5 tabular-nums">
                        {v.accuracy_score !== null && v.accuracy_score !== undefined ? `${v.accuracy_score}%` : "—"}
                      </td>
                      <td className="p-2.5 tabular-nums">
                        {v.acceptance_rate !== null && v.acceptance_rate !== undefined ? `${v.acceptance_rate}%` : "—"}
                      </td>
                      <td className="p-2.5">{String(v.approved_by ?? "SYSTEM")}</td>
                      <td className="p-2.5 text-[#64748B]">{String(v.notes ?? "")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === "overview" && data && (
        <div className="space-y-5">
          <div className="bg-white rounded-lg border border-[#E2E8F0] p-5 shadow-sm space-y-3">
            <h2 className="text-sm font-bold text-[#142B4A]">6-Agent Pipeline Execution Breakdown</h2>
            <div className="overflow-x-auto border border-[#E2E8F0] rounded-md">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F8FAFC] text-[#64748B] border-b border-[#E2E8F0]">
                  <tr>
                    <th className="p-3">Agent</th>
                    <th className="p-3">Runs</th>
                    <th className="p-3">Avg Latency</th>
                    <th className="p-3">Avg Confidence</th>
                    <th className="p-3">Auto Action</th>
                    <th className="p-3">Human Review</th>
                    <th className="p-3">Quarantined</th>
                    <th className="p-3">Attention / Errors</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {data.agentPerformance.map((a) => (
                    <tr key={a.agent_name} className="hover:bg-[#F8FAFC]">
                      <td className="p-3 font-semibold text-[#142B4A]">{a.agent_name}</td>
                      <td className="p-3">{a.runCount}</td>
                      <td className="p-3">{a.avgDurationMs} ms</td>
                      <td className="p-3 font-semibold">{Math.round(a.avgConfidence * 100)}%</td>
                      <td className="p-3 text-emerald-700 font-semibold">{a.autoCount}</td>
                      <td className="p-3 text-amber-700 font-semibold">{a.humanReviewCount}</td>
                      <td className="p-3 text-slate-700">{a.quarantineCount}</td>
                      <td className="p-3 text-rose-700 font-semibold">{a.attentionCount}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="bg-white rounded-lg border border-[#E2E8F0] p-5 shadow-sm space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#64748B]">Confidence Calibration</h3>
              {(
                [
                  ["High (>= 85%)", data.classificationStats.confidenceBuckets.high, "bg-emerald-600"],
                  ["Medium (72% - 84%)", data.classificationStats.confidenceBuckets.medium, "bg-amber-500"],
                  ["Low (< 72% Hold)", data.classificationStats.confidenceBuckets.low, "bg-rose-600"],
                ] as const
              ).map(([label, val, color]) => (
                <div key={label} className="space-y-1 text-xs">
                  <div className="flex justify-between">
                    <span className="font-medium text-[#334155]">{label}</span>
                    <span className="font-bold text-[#142B4A]">{val}</span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className={`h-full ${color}`}
                      style={{ width: `${totalConf > 0 ? Math.round((val / totalConf) * 100) : 0}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="bg-white rounded-lg border border-[#E2E8F0] p-5 shadow-sm space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#64748B]">AI Routing Outcomes</h3>
              {data.classificationStats.routingDistribution.map((r) => (
                <div key={r.routing_mode} className="flex items-center justify-between text-xs py-1 border-b border-[#F1F5F9] last:border-0">
                  <span className="font-medium text-[#334155]">{r.routing_mode}</span>
                  <span className="font-bold text-[#142B4A]">{r.count}</span>
                </div>
              ))}
            </div>

            <div className="bg-white rounded-lg border border-[#E2E8F0] p-5 shadow-sm space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#64748B]">AI Priority Assignments</h3>
              {data.classificationStats.priorityDistribution.map((p) => (
                <div key={p.priority} className="flex items-center justify-between text-xs py-1 border-b border-[#F1F5F9] last:border-0">
                  <PriorityBadge priority={p.priority as "LOW" | "MEDIUM" | "HIGH" | "CRITICAL"} />
                  <span className="font-bold text-[#142B4A]">{p.count} complaints</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === "review" && data && (
        <div className="space-y-4">
          {data.humanReviewQueue.length === 0 ? (
            <div className="bg-white rounded-lg border border-[#E2E8F0] p-6">
              <EmptyStateCard
                icon={CheckCircle2}
                title="Human review queue is clear"
                description="No open complaints require manual AI routing review or quarantine override right now."
              />
            </div>
          ) : (
            data.humanReviewQueue.map((g) => (
              <div
                key={g.grievance_id}
                className="bg-white rounded-lg border border-[#E2E8F0] p-5 shadow-sm space-y-3 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-bold text-sm text-[#142B4A]">{g.grievance_id}</span>
                    <StatusBadge status={g.status} />
                    <PriorityBadge priority={g.priority as "LOW" | "MEDIUM" | "HIGH" | "CRITICAL"} />
                    <span className="px-2 py-0.5 rounded bg-slate-100 text-[#142B4A] font-semibold">
                      Conf: {Math.round(g.ai_confidence * 100)}% • {g.routing_mode}
                    </span>
                    {g.sensitive && (
                      <span className="px-2 py-0.5 rounded bg-rose-50 text-rose-800 border border-rose-200 font-bold">
                        SENSITIVE
                      </span>
                    )}
                    {g.is_quarantined && (
                      <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 font-bold">
                        QUARANTINED
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => openComplaintDetails(g.grievance_id)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] text-[#2563EB] font-semibold cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" /> Full Detail
                  </button>
                </div>

                <div className="text-[#334155]">
                  <strong>AI Classification:</strong> {g.category} / {g.subcategory} ({g.department_id}) • Taluka: {g.taluka}
                </div>
                {g.ai_summary && (
                  <div className="p-2.5 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] text-[#475569]">
                    <strong>AI Summary:</strong> {g.ai_summary}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                  <label className="space-y-1">
                    <span className="font-semibold text-[#64748B]">Override Category</span>
                    <select
                      value={overrideCatByGid[g.grievance_id] ?? g.category_id}
                      onChange={(e) => {
                        const cid = e.target.value;
                        const match = categories.find((c) => c.category_id === cid);
                        setOverrideCatByGid((prev) => ({ ...prev, [g.grievance_id]: cid }));
                        if (match) {
                          setOverrideDeptByGid((prev) => ({
                            ...prev,
                            [g.grievance_id]: match.responsible_department_id,
                          }));
                        }
                      }}
                      className="w-full h-8 px-2 rounded-lg border border-[#CBD5E1] bg-white"
                    >
                      {categories.map((c) => (
                        <option key={c.category_id} value={c.category_id}>
                          {c.subcategory} ({c.category})
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="space-y-1">
                    <span className="font-semibold text-[#64748B]">Override Department</span>
                    <select
                      value={overrideDeptByGid[g.grievance_id] ?? g.department_id}
                      onChange={(e) =>
                        setOverrideDeptByGid((prev) => ({ ...prev, [g.grievance_id]: e.target.value }))
                      }
                      className="w-full h-8 px-2 rounded-lg border border-[#CBD5E1] bg-white"
                    >
                      {departments.map((d) => (
                        <option key={d.department_id} value={d.department_id}>
                          {d.department_name}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="space-y-1">
                    <span className="font-semibold text-[#64748B]">Admin Review Note</span>
                    <input
                      type="text"
                      value={overrideNoteByGid[g.grievance_id] ?? ""}
                      onChange={(e) =>
                        setOverrideNoteByGid((prev) => ({ ...prev, [g.grievance_id]: e.target.value }))
                      }
                      placeholder="Rationale for human decision..."
                      className="w-full h-8 px-2.5 rounded-lg border border-[#CBD5E1]"
                    />
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={busyGid === g.grievance_id}
                    onClick={() => void handleHumanOverride(g, "APPROVE_ROUTING")}
                    className="h-8 px-3 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-semibold cursor-pointer disabled:opacity-60"
                  >
                    Approve / Override Routing
                  </button>
                  <button
                    type="button"
                    disabled={busyGid === g.grievance_id}
                    onClick={() => void handleHumanOverride(g, "DIRECT_DEPT_OFFICER")}
                    className="h-8 px-3 rounded-lg bg-[#142B4A] hover:bg-[#1D3B63] text-white font-semibold cursor-pointer disabled:opacity-60"
                  >
                    Direct to Dept Officer
                  </button>
                  {g.is_quarantined && (
                    <button
                      type="button"
                      disabled={busyGid === g.grievance_id}
                      onClick={() => setConfirmRestoreGid(g.grievance_id)}
                      className="h-8 px-3 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold cursor-pointer disabled:opacity-60"
                    >
                      Restore from Quarantine
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={busyGid === g.grievance_id}
                    onClick={() => void handleRerunPipeline(g.grievance_id)}
                    className="h-8 px-3 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] text-[#142B4A] font-semibold cursor-pointer disabled:opacity-60"
                  >
                    Re-run 6-Agent AI
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {tab === "traces" && data && (
        <div className="bg-white rounded-lg border border-[#E2E8F0] p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-bold text-[#142B4A]">Recent Agent Runs &amp; Attention Monitor</h2>
            <div className="flex items-center gap-2 text-xs">
              <button
                type="button"
                onClick={() => setTraceFilter("ALL")}
                className={`h-8 px-3 rounded-lg font-semibold cursor-pointer ${
                  traceFilter === "ALL" ? "bg-[#142B4A] text-white" : "bg-[#F8FAFC] border border-[#E2E8F0]"
                }`}
              >
                All Runs ({data.recentRuns.length})
              </button>
              <button
                type="button"
                onClick={() => setTraceFilter("ATTENTION")}
                className={`h-8 px-3 rounded-lg font-semibold cursor-pointer ${
                  traceFilter === "ATTENTION" ? "bg-rose-600 text-white" : "bg-[#F8FAFC] border border-[#E2E8F0]"
                }`}
              >
                Holds / Attention Only
              </button>
            </div>
          </div>

          {filteredRuns.length === 0 ? (
            <EmptyStateCard
              icon={Bot}
              title="No matching agent trace steps"
              description="No AI holds or errors match the current filter."
            />
          ) : (
            <div className="overflow-x-auto border border-[#E2E8F0] rounded-md">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F8FAFC] text-[#64748B] border-b border-[#E2E8F0]">
                  <tr>
                    <th className="p-2.5">Case / Trace</th>
                    <th className="p-2.5">Agent (Step)</th>
                    <th className="p-2.5">Confidence</th>
                    <th className="p-2.5">Outcome</th>
                    <th className="p-2.5">Policy Rule &amp; Action</th>
                    <th className="p-2.5">Latency</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {filteredRuns.map((r) => (
                    <tr key={r.run_id} className="hover:bg-[#F8FAFC]">
                      <td className="p-2.5">
                        <button
                          type="button"
                          onClick={() => openComplaintDetails(r.grievance_id)}
                          className="font-mono font-bold text-[#2563EB] hover:underline cursor-pointer"
                        >
                          {r.grievance_id}
                        </button>
                        <div className="font-mono text-[10px] text-[#64748B]">{r.trace_id}</div>
                      </td>
                      <td className="p-2.5 font-semibold text-[#142B4A]">
                        {r.agent_name} (#{r.step_order})
                      </td>
                      <td className="p-2.5">{Math.round(Number(r.confidence) * 100)}%</td>
                      <td className="p-2.5">
                        <span
                          className={`px-2 py-0.5 rounded-[4px] text-[10px] font-bold border ${
                            r.outcome === "AUTO_ACTION"
                              ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                              : r.outcome === "HUMAN_REVIEW"
                                ? "bg-amber-50 text-amber-800 border-amber-200"
                                : "bg-rose-50 text-rose-800 border-rose-200"
                          }`}
                        >
                          {r.outcome}
                        </span>
                      </td>
                      <td className="p-2.5 max-w-md">
                        <div className="font-mono text-[11px] text-[#64748B]">{r.policy_rule}</div>
                        <div className="text-[#334155] mt-0.5">{r.action_taken}</div>
                      </td>
                      <td className="p-2.5 text-[#64748B]">{r.duration_ms} ms</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === "eval" && data && (
        <div className="bg-white rounded-lg border border-[#E2E8F0] p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-sm font-bold text-[#142B4A]">
                {data.evalMeta.suiteName} ({data.evalMeta.version})
              </h2>
              <p className="text-xs text-[#64748B] mt-0.5">
                {data.evalMeta.totalCases} curated multilingual fixtures across EN / HI / MR — runs safely in-memory without modifying operational records.
              </p>
            </div>
            <button
              type="button"
              disabled={evalRunning}
              onClick={() => void handleRunEval()}
              className="h-9 inline-flex items-center gap-2 px-4 rounded-lg bg-[#142B4A] hover:bg-[#1D3B63] disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              {evalRunning ? "Running Benchmark..." : "Run Evaluation Suite"}
            </button>
          </div>

          {!data.evalReport ? (
            <EmptyStateCard
              icon={Sparkles}
              title="No evaluation run recorded in this session"
              description="Click Run Evaluation Suite above to execute all synthetic multilingual triage checks."
            />
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200">
                  <div className="text-emerald-800">Pass Rate</div>
                  <div className="text-xl font-bold text-emerald-900 mt-0.5">
                    {data.evalReport.totalCases > 0
                      ? Math.round((data.evalReport.passedCount / data.evalReport.totalCases) * 1000) / 10
                      : 0}
                    %
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0]">
                  <div className="text-[#64748B]">Passed Cases</div>
                  <div className="text-xl font-bold text-[#142B4A] mt-0.5">
                    {data.evalReport.passedCount} / {data.evalReport.totalCases}
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0]">
                  <div className="text-[#64748B]">Failed Cases</div>
                  <div className="text-xl font-bold text-rose-700 mt-0.5">{data.evalReport.failedCount}</div>
                </div>
                <div className="p-3 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0]">
                  <div className="text-[#64748B]">Run At</div>
                  <div className="font-semibold text-[#142B4A] mt-1">
                    {new Date(data.evalReport.lastRunAt).toLocaleString("en-IN")}
                  </div>
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setShowAllEvalCases((v) => !v)}
                  className="px-3 py-1.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-xs font-semibold text-[#142B4A] cursor-pointer"
                >
                  {showAllEvalCases ? "Show Failed Only" : `Show All ${data.evalReport.cases.length} Cases`}
                </button>
              </div>

              {(() => {
                const visible = showAllEvalCases
                  ? data.evalReport.cases
                  : data.evalReport.cases.filter((c) => !c.passed);
                if (visible.length === 0) {
                  return (
                    <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
                      All {data.evalReport.totalCases} multilingual synthetic fixtures passed with 0 failures.
                    </div>
                  );
                }
                return (
                  <div className="overflow-x-auto border border-[#E2E8F0] rounded-md">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[#F8FAFC] text-[#64748B] border-b border-[#E2E8F0]">
                        <tr>
                          <th className="p-2.5">Case / Lang</th>
                          <th className="p-2.5">Expected</th>
                          <th className="p-2.5">Actual</th>
                          <th className="p-2.5">Trace / Reasons</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F1F5F9]">
                        {visible.map((c) => (
                          <tr key={c.id} className={c.passed ? "bg-white" : "bg-rose-50/40"}>
                            <td className="p-2.5 font-semibold text-[#142B4A]">
                              <div>{c.id}</div>
                              <div className="text-[11px] font-normal text-[#64748B]">
                                {c.language.toUpperCase()} • {c.passed ? "PASS" : "FAIL"}
                              </div>
                            </td>
                            <td className="p-2.5 text-[#334155] max-w-xs">{c.expectedSummary}</td>
                            <td className="p-2.5 text-[#334155] max-w-xs">{c.actualSummary}</td>
                            <td className="p-2.5 text-[#334155]">
                              <div className="font-mono text-[11px] text-[#64748B]">{c.traceId}</div>
                              <div className="text-[11px] text-[#475569] mt-0.5">
                                {c.failures.length > 0 ? c.failures.join("; ") : c.reasons[0]}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                );
              })()}
            </div>
          )}
        </div>
      )}

      {data?.interviewerTelemetry && (
        <section className="bg-white rounded-xl border border-[#E2E8F0] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] pb-3">
            <div>
              <h3 className="text-sm font-bold text-[#142B49]">
                AI Virtual Interviewer Evaluation &amp; Masked Review
              </h3>
              <p className="text-xs text-[#64748B]">
                Tracks completion, repeated-question rate, field corrections, latency, and failures. Approved examples update retrieval/prompt guidance only (not automatic neural weight training).
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
            <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3">
              <div className="text-[#64748B]">Completion Rate</div>
              <div className="text-lg font-bold text-[#142B49] mt-0.5">
                {data.interviewerTelemetry.completionRatePct}%
              </div>
              <div className="text-[11px] text-[#64748B]">
                {data.interviewerTelemetry.completedInterviews} / {data.interviewerTelemetry.totalInterviews}
              </div>
            </div>
            <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3">
              <div className="text-[#64748B]">Repeated-Question Rate</div>
              <div className="text-lg font-bold text-[#142B49] mt-0.5">
                {data.interviewerTelemetry.repeatedQuestionRatePct}%
              </div>
              <div className="text-[11px] text-[#64748B]">
                {data.interviewerTelemetry.repeatedQuestions} / {data.interviewerTelemetry.questionsAsked}
              </div>
            </div>
            <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3">
              <div className="text-[#64748B]">Field Corrections</div>
              <div className="text-lg font-bold text-[#142B49] mt-0.5">
                {data.interviewerTelemetry.fieldCorrections}
              </div>
            </div>
            <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3">
              <div className="text-[#64748B]">Avg Response Latency</div>
              <div className="text-lg font-bold text-[#142B49] mt-0.5">
                {data.interviewerTelemetry.avgLatencyMs} ms
              </div>
            </div>
            <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3">
              <div className="text-[#64748B]">LLM Failures / Fallbacks</div>
              <div className="text-lg font-bold text-rose-700 mt-0.5">
                {data.interviewerTelemetry.llmFailures}
              </div>
            </div>
            <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3">
              <div className="text-[#64748B]">Masked Examples</div>
              <div className="text-lg font-bold text-[#142B49] mt-0.5">
                {data.interviewerTelemetry.maskedExamples.length}
              </div>
            </div>
          </div>

          {data.interviewerTelemetry.maskedExamples.length > 0 && (
            <div className="overflow-x-auto border border-[#E2E8F0] rounded-lg">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F8FAFC] text-[#64748B] border-b border-[#E2E8F0]">
                  <tr>
                    <th className="p-2.5">Example / Lang</th>
                    <th className="p-2.5">Masked Citizen Input</th>
                    <th className="p-2.5">Category / Next Question</th>
                    <th className="p-2.5">Status / Review</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {data.interviewerTelemetry.maskedExamples.map((ex) => (
                    <tr key={ex.exampleId} className="bg-white">
                      <td className="p-2.5 font-mono text-[11px] text-[#142B49]">
                        <div>{ex.exampleId}</div>
                        <div className="text-[#64748B] uppercase">{ex.language}</div>
                      </td>
                      <td className="p-2.5 text-[#334155] max-w-xs">{ex.citizenTextMasked}</td>
                      <td className="p-2.5 text-[#334155] max-w-xs">
                        <div className="font-semibold text-[#142B49]">{ex.predictedCategory}</div>
                        <div className="text-[11px] text-[#64748B]">{ex.expectedNextQuestion}</div>
                      </td>
                      <td className="p-2.5">
                        <div className="flex items-center gap-1.5">
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-700">
                            {ex.reviewStatus}
                          </span>
                          {ex.reviewStatus !== "approved" && (
                            <button
                              type="button"
                              onClick={async () => {
                                const r = await fetch("/api/admin/ai-monitoring", {
                                  method: "PATCH",
                                  headers: { "Content-Type": "application/json" },
                                  body: JSON.stringify({
                                    exampleId: ex.exampleId,
                                    reviewStatus: "approved",
                                  }),
                                });
                                if (r.ok) {
                                  showToast("ok", `Approved ${ex.exampleId} for retrieval guidance.`);
                                  await loadData();
                                }
                              }}
                              className="px-2 py-1 rounded bg-emerald-700 hover:bg-emerald-800 text-white text-[10px] font-semibold"
                            >
                              Approve Guidance
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      <ConfirmDialog
        open={Boolean(confirmRestoreGid)}
        title="Restore Complaint from Spam Quarantine"
        description={`Restore ${confirmRestoreGid ?? ""} back into active routing and flag it for officer handling?`}
        confirmLabel="Restore Case"
        tone="warning"
        busy={busyGid !== null}
        onCancel={() => setConfirmRestoreGid(null)}
        onConfirm={() => {
          const item = data?.humanReviewQueue.find((q) => q.grievance_id === confirmRestoreGid);
          if (item) {
            void handleHumanOverride(item, "RESTORE_FROM_QUARANTINE");
          }
        }}
      />
      <ComplaintDetailModal
        grievanceId={selectedGrievanceId}
        isOpen={isDetailModalOpen}
        onClose={closeComplaintDetails}
        categories={categories}
        departments={departments}
        showToast={showToast}
        onActionSuccess={async () => {
          await Promise.all([loadData(), refreshBadgeCounts()]);
        }}
      />
    </div>
  );
}
