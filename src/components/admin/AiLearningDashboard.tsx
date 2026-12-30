"use client";

import React, { useCallback, useEffect, useState } from "react";
import { InterviewerAvatarConfigCard } from "@/components/admin/InterviewerAvatarConfigCard";
import {
  Bot,
  CheckCircle2,
  Database,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  XCircle,
} from "lucide-react";

interface LearningDashboardData {
  overview: {
    totalSessions: number;
    consentedSessions: number;
    nonConsentedSessions: number;
    totalExamples: number;
    pendingReview: number;
    approvedExamples: number;
    rejectedExamples: number;
    needsReviewExamples: number;
    currentDatasetVersion: string;
    currentModelVersion: string;
  };
  languageAnalytics: {
    en: number;
    hi: number;
    mr: number;
  };
  retrievalAnalytics: {
    indexedApprovedCount: number;
    totalRequests: number;
    successfulRetrievals: number;
    avgLatencyMs: number;
  };
  errorAnalysis: {
    topErrors: Array<{ flag: string; count: number }>;
    correctionCount: number;
    repeatedCount: number;
  };
  preflight: {
    canTrainLocally: boolean;
    remoteServerConfigured: boolean;
    llmInferenceConfigured: boolean;
    datasetReady: boolean;
    missingRequirements: string[];
    statusMessage: string;
  };
  qualityMetrics: {
    repeatedQuestionRatePct: number;
    helpfulFeedbackPct: number | null;
    ratedCount: number;
  };
  examples: Array<Record<string, unknown>>;
  datasetVersions: Array<Record<string, unknown>>;
  trainingJobs: Array<Record<string, unknown>>;
  modelVersions: Array<Record<string, unknown>>;
}

export function AiLearningDashboard() {
  const [data, setData] = useState<LearningDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [tab, setTab] = useState<"review" | "datasets" | "models">("review");
  const [reviewFilter, setReviewFilter] = useState<"pending" | "approved" | "rejected" | "all">("pending");
  const [editIntent, setEditIntent] = useState<Record<string, string>>({});
  const [editQuestion, setEditQuestion] = useState<Record<string, string>>({});
  const [minThreshold, setMinThreshold] = useState(20);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/learning");
      const json = await res.json();
      if (res.ok) setData(json);
      else setMsg({ type: "err", text: json.error || "Unable to load learning dashboard." });
    } catch {
      setMsg({ type: "err", text: "Network error loading AI learning dashboard." });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleReview(
    exampleId: string,
    reviewStatus: "approved" | "rejected" | "needs_review"
  ) {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/admin/learning", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "REVIEW_EXAMPLE",
          exampleId,
          reviewStatus,
          expectedIntent: editIntent[exampleId],
          expectedNextQuestion: editQuestion[exampleId],
        }),
      });
      const json = await res.json();
      if (!res.ok) setMsg({ type: "err", text: json.error || "Review failed." });
      else {
        setMsg({ type: "ok", text: `Example ${exampleId} marked as ${reviewStatus}.` });
        await loadData();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateDataset() {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/admin/learning", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "CREATE_DATASET", minApprovedThreshold: 1 }),
      });
      const json = await res.json();
      if (!res.ok) setMsg({ type: "err", text: json.error || "Dataset build failed." });
      else {
        setMsg({
          type: "ok",
          text: `Dataset ${json.versionId} created (${json.trainCount} train, ${json.valCount} val, ${json.testCount} held-out test).`,
        });
        await loadData();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleTriggerTraining(datasetVersion: string) {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/admin/learning", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "TRIGGER_TRAINING",
          datasetVersion,
          minExamples: minThreshold,
        }),
      });
      const json = await res.json();
      if (!res.ok) setMsg({ type: "err", text: json.error || "Training trigger failed." });
      else {
        setMsg({
          type: json.status === "FAILED" ? "err" : "ok",
          text: json.message || `Training job ${json.jobId} status: ${json.status}`,
        });
        await loadData();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleModelAction(versionId: string, modelAction: "DEPLOY" | "ROLLBACK") {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/admin/learning", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "MANAGE_MODEL", versionId, modelAction }),
      });
      const json = await res.json();
      if (!res.ok) setMsg({ type: "err", text: json.error || "Model action failed." });
      else {
        setMsg({ type: "ok", text: `Model ${versionId} updated (${modelAction}).` });
        await loadData();
      }
    } finally {
      setBusy(false);
    }
  }

  if (loading && !data) {
    return (
      <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-xs text-[#64748B]">
        Loading Continuous Learning Dashboard...
      </div>
    );
  }

  const ov = data?.overview;

  return (
    <div className="space-y-4">
      <InterviewerAvatarConfigCard />
      {/* Learning Overview KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white rounded-lg border border-slate-200 p-4">
          <div className="text-[11px] font-semibold uppercase text-[#64748B]">
            Sessions (Consented / Declined)
          </div>
          <div className="text-2xl font-bold text-[#142B4A] mt-1 tabular-nums">
            {ov?.totalSessions ?? 0}{" "}
            <span className="text-xs font-medium text-[#64748B]">
              ({ov?.consentedSessions ?? 0} / {ov?.nonConsentedSessions ?? 0})
            </span>
          </div>
          <div className="text-[11px] text-[#64748B] mt-0.5">
            EN: {data?.languageAnalytics.en ?? 0} • HI: {data?.languageAnalytics.hi ?? 0} • MR:{" "}
            {data?.languageAnalytics.mr ?? 0}
          </div>
        </div>

        <div className="bg-white rounded-lg border border-amber-200 p-4">
          <div className="text-[11px] font-semibold uppercase text-amber-800">
            Pending Review / Examples
          </div>
          <div className="text-2xl font-bold text-amber-900 mt-1 tabular-nums">
            {ov?.pendingReview ?? 0}{" "}
            <span className="text-xs font-medium text-[#64748B]">
              / {ov?.totalExamples ?? 0} total
            </span>
          </div>
          <div className="text-[11px] text-[#64748B] mt-0.5">
            Approved: {ov?.approvedExamples ?? 0} • Rejected: {ov?.rejectedExamples ?? 0}
          </div>
        </div>

        <div className="bg-white rounded-lg border border-slate-200 p-4">
          <div className="text-[11px] font-semibold uppercase text-[#142B4A]">
            Layer A: Retrieval Learning
          </div>
          <div className="text-2xl font-bold text-[#142B4A] mt-1 tabular-nums">
            {data?.retrievalAnalytics.indexedApprovedCount ?? 0}{" "}
            <span className="text-xs font-medium text-[#64748B]">indexed</span>
          </div>
          <div className="text-[11px] text-[#64748B] mt-0.5">
            Hits: {data?.retrievalAnalytics.successfulRetrievals ?? 0}/
            {data?.retrievalAnalytics.totalRequests ?? 0} • Avg{" "}
            {data?.retrievalAnalytics.avgLatencyMs ?? 0} ms
          </div>
        </div>

        <div className="bg-white rounded-lg border border-emerald-200 p-4">
          <div className="text-[11px] font-semibold uppercase text-emerald-800">
            Active Model &amp; Dataset
          </div>
          <div className="text-lg font-bold text-emerald-900 mt-1 truncate">
            {ov?.currentModelVersion ?? "INT-V1.0"}
          </div>
          <div className="text-[11px] text-[#64748B] mt-0.5">
            Dataset: {ov?.currentDatasetVersion ?? "None yet"} • Repeat:{" "}
            {data?.qualityMetrics.repeatedQuestionRatePct ?? 0}%
          </div>
        </div>
      </div>

      {/* Error Analysis & Training Preflight Strip */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 text-xs">
        <div className="bg-white rounded-lg border border-slate-200 p-4 space-y-1.5">
          <div className="font-bold text-[#142B4A]">Error Analysis &amp; Corrections</div>
          {data?.errorAnalysis.topErrors.length === 0 ? (
            <div className="text-[#64748B]">No error flags recorded yet.</div>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {data?.errorAnalysis.topErrors.map((e) => (
                <span
                  key={e.flag}
                  className="px-2 py-0.5 rounded bg-rose-50 text-rose-800 border border-rose-200 font-semibold text-[11px]"
                >
                  {e.flag}: {e.count}
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white rounded-lg border border-slate-200 p-4 space-y-1">
          <div className="font-bold text-[#142B4A]">Training Environment Preflight</div>
          <div className="text-amber-800 font-medium">{data?.preflight.statusMessage}</div>
          <div className="text-[11px] text-[#64748B]">
            {data?.preflight.missingRequirements.join(" • ")}
          </div>
        </div>
      </div>

      {/* Navigation & Refresh */}
      <div className="bg-white rounded-lg border border-slate-200 p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {(
            [
              { id: "review", label: `Human Review (${ov?.pendingReview ?? 0} pending)` },
              { id: "datasets", label: `Datasets & Training (${data?.datasetVersions.length ?? 0})` },
              { id: "models", label: `Model Registry (${data?.modelVersions.length ?? 0})` },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`h-8 px-3.5 rounded-md text-xs font-semibold ${
                tab === t.id
                  ? "bg-[#142B4A] text-white"
                  : "bg-[#F8FAFC] text-[#142B4A] border border-slate-200"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => void loadData()}
          className="h-8 px-3 rounded-md border border-slate-200 bg-[#F8FAFC] text-xs font-semibold text-[#142B4A] inline-flex items-center gap-1.5"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      {msg && (
        <div
          className={`px-4 py-2.5 rounded-lg border text-xs font-semibold ${
            msg.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : "bg-rose-50 border-rose-200 text-rose-900"
          }`}
        >
          {msg.text}
        </div>
      )}

      {tab === "review" && (() => {
        const allExamples = data?.examples ?? [];
        const filteredExamples = allExamples.filter((ex) => {
          const st = String(ex.review_status ?? "pending").toLowerCase();
          if (reviewFilter === "pending") return st !== "approved" && st !== "rejected";
          if (reviewFilter === "approved") return st === "approved";
          if (reviewFilter === "rejected") return st === "rejected";
          return true;
        });
        const pendingCount = allExamples.filter((ex) => {
          const st = String(ex.review_status ?? "pending").toLowerCase();
          return st !== "approved" && st !== "rejected";
        }).length;
        const approvedCount = allExamples.filter(
          (ex) => String(ex.review_status ?? "").toLowerCase() === "approved"
        ).length;
        const rejectedCount = allExamples.filter(
          (ex) => String(ex.review_status ?? "").toLowerCase() === "rejected"
        ).length;

        return (
        <div className="bg-white rounded-lg border border-slate-200 divide-y divide-slate-100">
          <div className="px-4 py-3 bg-[#F8FAFC] flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-bold text-[#142B4A] flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-700" />
              Anonymized Learning Examples (PII Redacted)
            </span>
            <div className="inline-flex items-center gap-1 bg-slate-100 p-1 rounded-lg">
              {(
                [
                  { id: "pending", label: `Pending (${pendingCount})` },
                  { id: "approved", label: `Approved (${approvedCount})` },
                  { id: "rejected", label: `Rejected (${rejectedCount})` },
                  { id: "all", label: `All (${allExamples.length})` },
                ] as const
              ).map((pill) => (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setReviewFilter(pill.id)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all duration-200 active:scale-95 cursor-pointer ${
                    reviewFilter === pill.id
                      ? "bg-white text-[#142B4A] shadow-2xs"
                      : "text-[#64748B] hover:text-[#142B4A]"
                  }`}
                >
                  {pill.label}
                </button>
              ))}
            </div>
          </div>
          {!data || filteredExamples.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#64748B]">
              {allExamples.length === 0
                ? "No consented anonymized examples collected yet. Complete an interview with opt-in consent to populate this queue."
                : `No ${reviewFilter === "pending" ? "pending" : reviewFilter} examples in this view.`}
            </div>
          ) : (
            filteredExamples.map((ex) => {
              const id = String(ex.example_id);
              const conv = JSON.parse(String(ex.conversation_json || "[]")) as Array<{
                role: string;
                content: string;
              }>;
              const flags = JSON.parse(String(ex.error_flags_json || "[]")) as string[];
              return (
                <div key={id} className="p-4 space-y-2.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold text-[#142B4A]">{id}</span>
                      <span className="px-2 py-0.5 rounded bg-slate-100 font-semibold uppercase">
                        {String(ex.language)}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200 font-semibold">
                        {String(ex.review_status)}
                      </span>
                      {ex.citizen_rating ? (
                        <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-900 border border-amber-200">
                          Rating: {String(ex.citizen_rating)}
                        </span>
                      ) : null}
                      {flags.map((f) => (
                        <span
                          key={f}
                          className="px-2 py-0.5 rounded bg-rose-50 text-rose-800 border border-rose-200 text-[10px] font-semibold"
                        >
                          {f}
                        </span>
                      ))}
                    </div>
                    <span className="text-[11px] text-[#64748B]">
                      {String(ex.model_version)} • {new Date(String(ex.created_at)).toLocaleString()}
                    </span>
                  </div>

                  <div className="bg-[#F8FAFC] border border-slate-200 rounded-lg p-2.5 space-y-1 max-h-36 overflow-y-auto">
                    {conv.map((m, idx) => (
                      <div key={idx}>
                        <strong className="text-[#142B4A]">
                          {m.role === "assistant" ? "AI" : "Citizen"}:
                        </strong>{" "}
                        <span className="text-[#334155]">{m.content}</span>
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    <input
                      type="text"
                      placeholder={`Expected intent (${String(ex.expected_intent)})`}
                      value={editIntent[id] ?? ""}
                      onChange={(e) => setEditIntent({ ...editIntent, [id]: e.target.value })}
                      className="h-8 rounded-md border border-slate-200 px-2.5"
                    />
                    <input
                      type="text"
                      placeholder={`Expected next question (${String(ex.expected_next_question).slice(0, 50)})`}
                      value={editQuestion[id] ?? ""}
                      onChange={(e) => setEditQuestion({ ...editQuestion, [id]: e.target.value })}
                      className="h-8 rounded-md border border-slate-200 px-2.5"
                    />
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleReview(id, "approved")}
                      className="h-7 px-3 rounded-md bg-emerald-700 hover:bg-emerald-800 text-white font-semibold inline-flex items-center gap-1 transition-all active:scale-95 cursor-pointer disabled:opacity-60"
                    >
                      <CheckCircle2 className="w-3 h-3" /> Approve
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleReview(id, "needs_review")}
                      className="h-7 px-3 rounded-md bg-amber-100 hover:bg-amber-200 text-amber-900 font-semibold transition-all active:scale-95 cursor-pointer disabled:opacity-60"
                    >
                      Needs Review
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleReview(id, "rejected")}
                      className="h-7 px-3 rounded-md bg-rose-100 hover:bg-rose-200 text-rose-800 font-semibold inline-flex items-center gap-1 transition-all active:scale-95 cursor-pointer disabled:opacity-60"
                    >
                      <XCircle className="w-3 h-3" /> Reject
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
        );
      })()}

      {tab === "datasets" && (
        <div className="space-y-4">
          <div className="bg-white rounded-lg border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div>
              <div className="font-bold text-sm text-[#142B4A] flex items-center gap-1.5">
                <Database className="w-4 h-4 text-[#2563EB]" />
                Dataset Versioning &amp; QLoRA Training Worker
              </div>
              <div className="text-[#64748B]">
                Approved examples are user-grouped into train/val splits; held-out test.jsonl is never modified.
              </div>
            </div>
            <div className="flex items-center gap-2">
              <label className="flex items-center gap-1.5">
                <span className="text-[#64748B]">Min examples for training:</span>
                <input
                  type="number"
                  min={1}
                  value={minThreshold}
                  onChange={(e) => setMinThreshold(Number(e.target.value) || 20)}
                  className="w-16 h-8 rounded-md border border-slate-200 px-2 text-center"
                />
              </label>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleCreateDataset()}
                className="h-8 px-3.5 rounded-md bg-[#142B4A] text-white font-semibold"
              >
                Build Dataset Version
              </button>
            </div>
          </div>

          <div className="bg-white rounded-lg border border-slate-200 divide-y divide-slate-100 text-xs">
            {data?.datasetVersions.length === 0 ? (
              <div className="p-6 text-center text-[#64748B]">No dataset versions built yet.</div>
            ) : (
              data?.datasetVersions.map((d) => (
                <div key={String(d.version_id)} className="p-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="font-bold text-[#142B4A]">
                      {String(d.version_id)} • {String(d.example_count)} approved examples (
                      {String(d.train_count)} train / {String(d.val_count)} val / {String(d.test_count)} held-out test)
                    </div>
                    <div className="text-[11px] text-[#64748B]">{String(d.provenance)}</div>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleTriggerTraining(String(d.version_id))}
                    className="h-8 px-3 rounded-md bg-[#D9561F] text-white font-semibold inline-flex items-center gap-1"
                  >
                    <Play className="w-3 h-3" /> Start QLoRA Job
                  </button>
                </div>
              ))
            )}
          </div>

          <div className="bg-white rounded-lg border border-slate-200 divide-y divide-slate-100 text-xs">
            <div className="px-4 py-2.5 bg-[#F8FAFC] font-bold text-[#142B4A]">Training Jobs</div>
            {data?.trainingJobs.length === 0 ? (
              <div className="p-6 text-center text-[#64748B]">No training jobs triggered yet.</div>
            ) : (
              data?.trainingJobs.map((j) => (
                <div key={String(j.job_id)} className="p-4 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold text-[#142B4A]">
                      {String(j.job_id)} • {String(j.base_model)} ({String(j.fine_tune_method)})
                    </span>
                    <span className="px-2 py-0.5 rounded bg-slate-100 font-semibold">{String(j.status)}</span>
                  </div>
                  <pre className="p-2.5 rounded bg-slate-900 text-slate-100 text-[11px] overflow-x-auto whitespace-pre-wrap">
                    {String(j.logs_text)}
                  </pre>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {tab === "models" && (
        <div className="bg-white rounded-lg border border-slate-200 divide-y divide-slate-100 text-xs">
          <div className="px-4 py-3 bg-[#F8FAFC] font-bold text-[#142B4A] flex items-center gap-1.5">
            <Bot className="w-4 h-4 text-[#2563EB]" />
            Interviewer Model Registry (Deployment &amp; Rollback)
          </div>
          {data?.modelVersions.map((m) => (
            <div key={String(m.version_id)} className="p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="font-bold text-[#142B4A]">
                  {String(m.version_id)} — {String(m.model_name)}
                </div>
                <div className="text-[11px] text-[#64748B]">
                  Method: {String(m.fine_tuning_method)} • License: {String(m.license)} • Samples:{" "}
                  {String(m.training_sample_count)} • Status: <strong>{String(m.status)}</strong>
                </div>
                <div className="text-[11px] text-[#475569] mt-0.5">{String(m.notes)}</div>
              </div>
              <div className="flex gap-2">
                {m.status !== "ACTIVE" && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleModelAction(String(m.version_id), "ROLLBACK")}
                    className="h-8 px-3 rounded-md border border-slate-200 bg-[#F8FAFC] font-semibold inline-flex items-center gap-1"
                  >
                    <RotateCcw className="w-3 h-3" /> Rollback / Activate
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
