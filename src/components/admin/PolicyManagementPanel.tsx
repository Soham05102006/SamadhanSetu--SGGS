"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Download,
  Eye,
  FileSpreadsheet,
  FlaskConical,
  History,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Upload,
  XCircle,
} from "lucide-react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { useAdminContext } from "@/components/admin/AdminContext";
import { AiImpactAnalysisTab } from "@/components/admin/governance/AiImpactAnalysisTab";
import { CitizenImpactPreviewTab } from "@/components/admin/governance/CitizenImpactPreviewTab";
import { ExplainabilityTimelineTab } from "@/components/admin/governance/ExplainabilityTimelineTab";
import { FairnessIntelligenceTab } from "@/components/admin/governance/FairnessIntelligenceTab";
import { PolicyDigitalTwinTab } from "@/components/admin/governance/PolicyDigitalTwinTab";
import { SafetyGuardianTab } from "@/components/admin/governance/SafetyGuardianTab";
import type {
  DetailedPolicyDiff,
  PolicyActivationLogRecord,
  PolicyApprovalRequestRecord,
  PolicyDiffFilterTag,
  PolicyRiskLevel,
  PolicyRolloutMode,
  PolicyValidationReport,
  PolicyVersionRecord,
} from "@/lib/policy-engine/policy-types";
import type { PolicyHealthMetrics } from "@/lib/policy-engine/policy-monitoring";
import type {
  BatchSimulationResult,
  SingleSimulationComparison,
} from "@/lib/policy-engine/policy-simulation";

type DiffPreviewPayload = DetailedPolicyDiff & {
  currentVersionId: string | null;
  targetVersionId: string;
  validationStatus: string;
  countsSummary: {
    departments: number;
    categories: number;
    localRules: number;
    fields: number;
  };
};

const STATUS_BADGE: Record<string, string> = {
  ACTIVE: "bg-emerald-100 text-emerald-900 border border-emerald-300",
  APPROVED: "bg-blue-100 text-blue-900 border border-blue-300",
  VALIDATED: "bg-cyan-100 text-cyan-900 border border-cyan-300",
  SCHEDULED: "bg-indigo-100 text-indigo-900 border border-indigo-300",
  DRAFT: "bg-slate-100 text-slate-800 border border-slate-300",
  ARCHIVED: "bg-slate-100 text-slate-600 border border-slate-200",
  ROLLED_BACK: "bg-amber-100 text-amber-900 border border-amber-300",
  INVALID: "bg-rose-100 text-rose-900 border border-rose-300",
};

const RISK_BADGE: Record<PolicyRiskLevel, string> = {
  LOW: "bg-emerald-50 text-emerald-800 border border-emerald-200",
  MEDIUM: "bg-amber-50 text-amber-900 border border-amber-200",
  HIGH: "bg-orange-50 text-orange-900 border border-orange-300",
  CRITICAL: "bg-rose-50 text-rose-900 border border-rose-300",
};

const DIFF_FILTERS: Array<{ key: "all" | PolicyDiffFilterTag; label: string }> = [
  { key: "all", label: "All" },
  { key: "added", label: "Added" },
  { key: "removed", label: "Removed" },
  { key: "changed", label: "Changed" },
  { key: "department", label: "Department" },
  { key: "sla", label: "SLA" },
  { key: "evidence", label: "Evidence" },
  { key: "priority", label: "Priority" },
  { key: "sensitive", label: "Sensitive" },
  { key: "high_risk", label: "High Risk" },
];

export function PolicyManagementPanel() {
  const { showToast } = useAdminContext();
  const [activeTab, setActiveTab] = useState<
    "management" | "impact" | "citizen" | "fairness" | "guardian" | "twin" | "timeline"
  >("management");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [environment, setEnvironment] = useState<string>("STAGING");
  const [activeVersionId, setActiveVersionId] = useState<string | null>(null);
  const [versions, setVersions] = useState<PolicyVersionRecord[]>([]);
  const [logs, setLogs] = useState<PolicyActivationLogRecord[]>([]);
  const [approvalRequests, setApprovalRequests] = useState<PolicyApprovalRequestRecord[]>([]);
  const [monitoring, setMonitoring] = useState<PolicyHealthMetrics | null>(null);

  // Upload state
  const [versionId, setVersionId] = useState("");
  const [versionName, setVersionName] = useState("");
  const [description, setDescription] = useState("");
  const [deptCsv, setDeptCsv] = useState("");
  const [catCsv, setCatCsv] = useState("");
  const [rulesCsv, setRulesCsv] = useState("");
  const [fieldsCsv, setFieldsCsv] = useState("");
  const [latestReport, setLatestReport] = useState<PolicyValidationReport | null>(null);
  const [reportVersionId, setReportVersionId] = useState<string | null>(null);

  // Comparison & Diff state
  const [compareNewId, setCompareNewId] = useState("");
  const [compareOldId, setCompareOldId] = useState("");
  const [diffFilter, setDiffFilter] = useState<"all" | PolicyDiffFilterTag>("all");
  const [previewData, setPreviewData] = useState<DiffPreviewPayload | null>(null);

  // Simulation state
  const [simCandidateId, setSimCandidateId] = useState("");
  const [simBaselineId, setSimBaselineId] = useState("");
  const [simText, setSimText] = useState("Potholes on main road near Vazirabad causing traffic");
  const [simTaluka, setSimTaluka] = useState("Nanded");
  const [simCategoryId, setSimCategoryId] = useState("");
  const [singleSim, setSingleSim] = useState<SingleSimulationComparison | null>(null);
  const [batchSim, setBatchSim] = useState<BatchSimulationResult | null>(null);

  // Governance / Confirmation dialogs
  const [actionReason, setActionReason] = useState("");
  const [approvalComment, setApprovalComment] = useState("");
  const [rolloutMode, setRolloutMode] = useState<PolicyRolloutMode>("CANARY");
  const [rolloutPct, setRolloutPct] = useState<number>(25);
  const [confirmAction, setConfirmAction] = useState<{
    type: "ACTIVATE" | "ROLLBACK" | "ROLLBACK_PREVIOUS" | "REEVALUATE_OPEN";
    versionId?: string;
    title: string;
    message: string;
  } | null>(null);

  const loadPolicies = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/policies", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) {
        showToast("err", data.error || "Unable to load policy versions.");
        return;
      }
      setEnvironment(data.environment || "STAGING");
      setActiveVersionId(data.activeVersionId ?? null);
      const vList: PolicyVersionRecord[] = Array.isArray(data.versions) ? data.versions : [];
      setVersions(vList);
      setLogs(Array.isArray(data.logs) ? data.logs : []);
      setApprovalRequests(Array.isArray(data.approvalRequests) ? data.approvalRequests : []);
      setMonitoring(data.monitoring ?? null);
      if (!compareNewId && vList.length > 0) setCompareNewId(vList[0].version_id);
      if (!compareOldId && data.activeVersionId) setCompareOldId(data.activeVersionId);
      if (!simCandidateId && vList.length > 0) setSimCandidateId(vList[0].version_id);
      if (!simBaselineId && data.activeVersionId) setSimBaselineId(data.activeVersionId);
    } catch {
      showToast("err", "Network error loading policy versions.");
    } finally {
      setLoading(false);
    }
  }, [compareNewId, compareOldId, showToast, simBaselineId, simCandidateId]);

  useEffect(() => {
    void loadPolicies();
  }, [loadPolicies]);

  async function readFileText(file: File | undefined, setter: (val: string) => void) {
    if (!file) return;
    setter(await file.text());
  }

  async function postGovernanceAction(payload: Record<string, unknown>, successMsg: string) {
    setBusy(true);
    try {
      const res = await fetch("/api/admin/policies", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast("err", data.error || "Policy action failed.");
        return null;
      }
      showToast("ok", successMsg);
      await loadPolicies();
      return data;
    } catch {
      showToast("err", "Network error while performing policy action.");
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function handleUploadValidate(e: React.FormEvent) {
    e.preventDefault();
    if (!versionId.trim() || !deptCsv || !catCsv || !rulesCsv || !fieldsCsv) {
      showToast("err", "Provide Version ID and all four policy CSV files.");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/admin/policies", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "UPLOAD_VALIDATE",
          versionId: versionId.trim(),
          versionName: versionName.trim() || versionId.trim(),
          description: description.trim(),
          files: {
            department_directory_csv: deptCsv,
            grievance_category_master_csv: catCsv,
            local_rules_csv: rulesCsv,
            fields_csv: fieldsCsv,
          },
        }),
      });
      const data = await res.json();
      if (data.report) {
        setLatestReport(data.report);
        setReportVersionId(versionId.trim());
      }
      if (!res.ok) {
        showToast("err", data.error || `Policy ${versionId.trim()} failed validation.`);
      } else {
        showToast("ok", `Policy ${versionId.trim()} uploaded as DRAFT (never auto-activated).`);
        setVersionId("");
        setVersionName("");
        setDescription("");
      }
      await loadPolicies();
    } catch {
      showToast("err", "Network error while uploading policy files.");
    } finally {
      setBusy(false);
    }
  }

  async function handleCompare(newId: string, oldId?: string | null) {
    if (!newId) return;
    setBusy(true);
    try {
      const qs = oldId
        ? `preview=${encodeURIComponent(newId)}&against=${encodeURIComponent(oldId)}`
        : `preview=${encodeURIComponent(newId)}`;
      const res = await fetch(`/api/admin/policies?${qs}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) {
        showToast("err", data.error || "Unable to generate policy comparison.");
        return;
      }
      setPreviewData(data.preview);
      setDiffFilter("all");
    } catch {
      showToast("err", "Network error generating policy diff.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSimulateSingle() {
    if (!simCandidateId || !simText.trim()) {
      showToast("err", "Select a candidate policy and enter a sample complaint.");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/admin/policies", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "SIMULATE_SINGLE",
          candidateVersionId: simCandidateId,
          baselineVersionId: simBaselineId || null,
          complaint: {
            description: simText.trim(),
            taluka: simTaluka.trim() || undefined,
            categoryId: simCategoryId.trim() || undefined,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast("err", data.error || "Simulation failed.");
        return;
      }
      setSingleSim(data);
      setBatchSim(null);
    } catch {
      showToast("err", "Network error running simulation.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSimulateBatch() {
    if (!simCandidateId) {
      showToast("err", "Select a candidate policy version.");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/admin/policies", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "SIMULATE_BATCH",
          candidateVersionId: simCandidateId,
          baselineVersionId: simBaselineId || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast("err", data.error || "Batch simulation failed.");
        return;
      }
      setBatchSim(data);
    } catch {
      showToast("err", "Network error running batch simulation.");
    } finally {
      setBusy(false);
    }
  }

  async function executeConfirmedAction() {
    if (!confirmAction) return;
    const reason = actionReason.trim() || "Confirmed via Policy Governance console";
    if (confirmAction.type === "ACTIVATE" && confirmAction.versionId) {
      await postGovernanceAction(
        { action: "ACTIVATE", versionId: confirmAction.versionId, reason },
        `Policy ${confirmAction.versionId} activated.`
      );
    } else if (confirmAction.type === "ROLLBACK" && confirmAction.versionId) {
      await postGovernanceAction(
        { action: "ROLLBACK", versionId: confirmAction.versionId, reason },
        `Rolled back to policy ${confirmAction.versionId}.`
      );
    } else if (confirmAction.type === "ROLLBACK_PREVIOUS") {
      await postGovernanceAction(
        { action: "ROLLBACK_PREVIOUS", reason },
        "Rolled back to immediately previous active policy."
      );
    } else if (confirmAction.type === "REEVALUATE_OPEN") {
      const data = await postGovernanceAction(
        { action: "REEVALUATE_OPEN" },
        "Re-evaluated open grievances."
      );
      if (data) {
        showToast(
          "ok",
          `Re-evaluated ${data.evaluatedCount} open cases (${data.updatedCount} updated, ${data.needsInfoCount} need info).`
        );
      }
    }
    setActionReason("");
    setConfirmAction(null);
  }

  const activeVersion = versions.find((v) => v.version_id === activeVersionId) ?? null;
  const filteredDiffItems = useMemo(() => {
    if (!previewData) return [];
    if (diffFilter === "all") return previewData.items;
    return previewData.items.filter((i) => i.filterTags.includes(diffFilter));
  }, [diffFilter, previewData]);

  return (
    <div className="space-y-6">
      {/* 1. Active Policy & Governance Banner */}
      <section className="rounded-lg border-2 border-emerald-300 bg-white p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                  environment === "PRODUCTION"
                    ? "bg-rose-100 text-rose-900 border border-rose-300"
                    : "bg-amber-100 text-amber-900 border border-amber-300"
                }`}
              >
                {environment}
              </span>
              <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-emerald-100 text-emerald-900 border border-emerald-300">
                ACTIVE POLICY IN USE
              </span>
              {activeVersion?.rollout_mode && activeVersion.rollout_mode !== "FULL" && (
                <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-indigo-100 text-indigo-900">
                  {activeVersion.rollout_mode} ({activeVersion.rollout_percentage ?? 100}%)
                </span>
              )}
            </div>
            <h2 className="text-lg font-bold text-[#142B4A] mt-1">
              Active Policy:{" "}
              <span className="font-mono text-emerald-700">{activeVersionId ?? "None"}</span>
              {activeVersion ? ` — ${activeVersion.version_name}` : ""}
            </h2>
            {activeVersion && (
              <div className="text-xs text-[#475569] mt-1 space-y-0.5">
                <p>
                  Last Activated By: <strong>{activeVersion.activated_by || activeVersion.uploaded_by || "System"}</strong> •
                  Time: <strong>{activeVersion.activated_at ? new Date(activeVersion.activated_at).toLocaleString() : "Baseline"}</strong> •
                  Health Score:{" "}
                  <strong className="text-emerald-700">{monitoring?.healthScore ?? 100}/100</strong>
                </p>
                <p className="font-mono text-[11px] text-[#64748B] break-all">
                  Full SHA-256: {activeVersion.checksum}
                </p>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {activeVersion?.previous_active_version_id && (
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  setConfirmAction({
                    type: "ROLLBACK_PREVIOUS",
                    versionId: activeVersion.previous_active_version_id ?? undefined,
                    title: `Roll Back to Previous Active (${activeVersion.previous_active_version_id})?`,
                    message: `Immediately restores ${activeVersion.previous_active_version_id} and marks ${activeVersion.version_id} as ROLLED_BACK.`,
                  })
                }
                className="h-9 px-3 rounded-lg border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-900 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                Rollback to {activeVersion.previous_active_version_id}
              </button>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                setConfirmAction({
                  type: "REEVALUATE_OPEN",
                  title: "Re-evaluate Open Grievances?",
                  message:
                    "Re-evaluates open cases under the active policy, preserving original submission dates, IDs, E3 tasks, and E7 timers.",
                })
              }
              className="h-9 px-3 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              Re-evaluate Open Cases
            </button>
            <button
              type="button"
              disabled={loading || busy}
              onClick={() => void loadPolicies()}
              className="h-9 px-3 rounded-lg border border-slate-200 bg-[#F8FAFC] hover:bg-slate-100 text-[#142B4A] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
              Refresh
            </button>
          </div>
        </div>
      </section>

      {/* 7-Tab Advanced Governance Navigation */}
      <nav
        aria-label="Advanced Policy Governance Sections"
        className="flex flex-wrap gap-1.5 rounded-lg border border-slate-200 bg-white p-2"
      >
        {[
          { id: "management" as const, label: "Policy Management" },
          { id: "impact" as const, label: "AI Impact Analysis" },
          { id: "citizen" as const, label: "Citizen Impact Preview" },
          { id: "fairness" as const, label: "Fairness Intelligence" },
          { id: "guardian" as const, label: "Safety Guardian" },
          { id: "twin" as const, label: "Policy Digital Twin" },
          { id: "timeline" as const, label: "Explainability Timeline" },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
              activeTab === tab.id
                ? "bg-[#142B4A] text-white"
                : "text-[#475569] hover:bg-[#F8FAFC] hover:text-[#142B4A]"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </nav>

      {activeTab === "impact" && (
        <AiImpactAnalysisTab
          versions={versions}
          activeVersionId={activeVersionId}
          showToast={showToast}
        />
      )}

      {activeTab === "citizen" && (
        <CitizenImpactPreviewTab
          versions={versions}
          activeVersionId={activeVersionId}
          showToast={showToast}
        />
      )}

      {activeTab === "fairness" && <FairnessIntelligenceTab showToast={showToast} />}

      {activeTab === "guardian" && (
        <SafetyGuardianTab
          monitoring={monitoring}
          logs={logs}
          onRefreshParent={loadPolicies}
          showToast={showToast}
        />
      )}

      {activeTab === "twin" && (
        <PolicyDigitalTwinTab
          versions={versions}
          activeVersionId={activeVersionId}
          showToast={showToast}
        />
      )}

      {activeTab === "timeline" && <ExplainabilityTimelineTab showToast={showToast} />}

      {activeTab === "management" && (
        <>

      {/* 2. Upload & Semantic Validation (Creates DRAFT only) */}
      <section className="rounded-lg border border-slate-200 bg-white p-4 sm:p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Upload className="w-4 h-4 text-[#2563EB]" aria-hidden="true" />
            <h3 className="text-sm font-bold text-[#142B4A]">
              Upload Policy Package (Creates DRAFT Only — Never Auto-Activates)
            </h3>
          </div>
        </div>

        <form onSubmit={handleUploadValidate} className="space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-[#334155] mb-1">Version ID</label>
              <input
                type="text"
                value={versionId}
                onChange={(e) => setVersionId(e.target.value)}
                placeholder="e.g. V2, V3, V4"
                className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-[#F8FAFC]"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#334155] mb-1">Version Name</label>
              <input
                type="text"
                value={versionName}
                onChange={(e) => setVersionName(e.target.value)}
                placeholder="e.g. District Policy V4"
                className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-[#F8FAFC]"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#334155] mb-1">Description</label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Release summary"
                className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-[#F8FAFC]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {[
              { label: "department_directory.csv", loaded: Boolean(deptCsv), setter: setDeptCsv },
              { label: "grievance_category_master.csv", loaded: Boolean(catCsv), setter: setCatCsv },
              { label: "local_rules.csv", loaded: Boolean(rulesCsv), setter: setRulesCsv },
              { label: "fields.csv", loaded: Boolean(fieldsCsv), setter: setFieldsCsv },
            ].map((item) => (
              <label
                key={item.label}
                className="block rounded-lg border border-dashed border-slate-300 bg-[#F8FAFC] p-3 cursor-pointer hover:border-[#2563EB]"
              >
                <div className="flex items-center justify-between gap-1 font-semibold text-[#142B4A]">
                  <span className="truncate flex items-center gap-1.5">
                    <FileSpreadsheet className="w-3.5 h-3.5 text-[#2563EB] shrink-0" />
                    {item.label}
                  </span>
                  {item.loaded && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />}
                </div>
                <input
                  type="file"
                  accept=".csv,text/csv"
                  onChange={(e) => void readFileText(e.target.files?.[0], item.setter)}
                  className="mt-2 block w-full text-[11px] text-[#64748B]"
                />
              </label>
            ))}
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={busy}
              className="h-9 px-4 rounded-lg bg-[#142B4A] hover:bg-[#1D3B63] text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <ShieldCheck className="w-4 h-4" aria-hidden="true" />
              {busy ? "Uploading..." : "Upload as DRAFT & Validate"}
            </button>
          </div>
        </form>

        {latestReport && (
          <div
            className={`rounded-lg border p-3.5 text-xs space-y-2 ${
              latestReport.valid
                ? "border-emerald-200 bg-emerald-50/70 text-emerald-950"
                : "border-rose-200 bg-rose-50/80 text-rose-950"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 font-bold">
              <span className="inline-flex items-center gap-1.5">
                {latestReport.valid ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                ) : (
                  <XCircle className="w-4 h-4 text-rose-600" />
                )}
                Semantic Validation ({reportVersionId}):{" "}
                {latestReport.valid
                  ? `VALID (${latestReport.warnings.length} warning(s))`
                  : `REJECTED (${latestReport.errors.length} error(s), ${latestReport.warnings.length} warning(s))`}
              </span>
              <span className="font-mono text-[11px]">
                {latestReport.summary.departmentsCount} depts • {latestReport.summary.categoriesCount} cats •{" "}
                {latestReport.summary.localRulesCount} rules • {latestReport.summary.fieldsCount} fields
              </span>
            </div>
            {[...latestReport.errors, ...latestReport.warnings].length > 0 && (
              <div className="max-h-56 overflow-y-auto space-y-1.5 pt-1">
                {[...latestReport.errors, ...latestReport.warnings].map((issue, idx) => (
                  <div
                    key={`${issue.file}-${issue.row}-${idx}`}
                    className={`rounded border bg-white px-2.5 py-2 text-[11px] ${
                      issue.severity === "error" ? "border-rose-200" : "border-amber-200"
                    }`}
                  >
                    <div
                      className={`font-semibold ${
                        issue.severity === "error" ? "text-rose-800" : "text-amber-800"
                      }`}
                    >
                      [{issue.severity.toUpperCase()} • {issue.code}] {issue.file}
                      {issue.row ? ` • Row ${issue.row}` : ""}
                      {issue.column ? ` • Field "${issue.column}"` : ""}
                    </div>
                    <div className="text-[#172033] mt-0.5">{issue.message}</div>
                    {issue.suggestion && (
                      <div className="text-[#64748B] mt-0.5">Recommended Fix: {issue.suggestion}</div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* 3. Unambiguous Version Comparison & Detailed Diff */}
      <section className="rounded-lg border border-slate-200 bg-white p-4 sm:p-5 space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-bold text-[#142B4A] flex items-center gap-1.5">
            <Eye className="w-4 h-4 text-[#2563EB]" />
            Version Comparison &amp; Impact Diff
          </h3>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="New policy version"
              value={compareNewId}
              onChange={(e) => setCompareNewId(e.target.value)}
              className="h-8 px-2 rounded border border-slate-200 bg-[#F8FAFC]"
            >
              {versions.map((v) => (
                <option key={v.version_id} value={v.version_id}>
                  New: {v.version_id} ({v.status})
                </option>
              ))}
            </select>
            <span className="text-[#64748B] font-semibold">against</span>
            <select
              aria-label="Old policy version"
              value={compareOldId}
              onChange={(e) => setCompareOldId(e.target.value)}
              className="h-8 px-2 rounded border border-slate-200 bg-[#F8FAFC]"
            >
              <option value="">Active Baseline</option>
              {versions.map((v) => (
                <option key={v.version_id} value={v.version_id}>
                  Old: {v.version_id} ({v.status})
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={busy || !compareNewId}
              onClick={() => void handleCompare(compareNewId, compareOldId || null)}
              className="h-8 px-3 rounded bg-[#142B4A] hover:bg-[#1D3B63] text-white font-semibold cursor-pointer"
            >
              Compare Versions
            </button>
            {previewData && (
              <>
                <a
                  href={`/api/admin/policies?preview=${encodeURIComponent(previewData.newVersionId)}&against=${encodeURIComponent(previewData.oldVersionId || "")}&export=csv`}
                  className="h-8 px-2.5 rounded border border-slate-200 bg-white hover:bg-slate-50 font-semibold inline-flex items-center gap-1"
                >
                  <Download className="w-3.5 h-3.5" /> Export CSV
                </a>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="h-8 px-2.5 rounded border border-slate-200 bg-white hover:bg-slate-50 font-semibold cursor-pointer"
                >
                  Print / PDF
                </button>
              </>
            )}
          </div>
        </div>

        {previewData && (
          <div className="rounded-lg border border-blue-200 bg-blue-50/40 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-[#142B4A] text-sm">{previewData.heading}</div>
              <span className={`px-2 py-0.5 rounded text-[11px] font-bold ${RISK_BADGE[previewData.riskSummary.level]}`}>
                Risk: {previewData.riskSummary.level} (Score {previewData.riskSummary.score}/100)
              </span>
            </div>

            {previewData.identicalContent && (
              <div className="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-amber-900 font-semibold flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                Duplicate Content Warning: {previewData.newVersionId} and {previewData.oldVersionId} have identical canonical SHA-256 manifests.
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
              <div className="rounded bg-white border border-slate-200 p-2">
                <div className="text-[#64748B]">Changed Files</div>
                <div className="font-mono font-semibold text-[#142B4A] truncate">
                  {previewData.changedFiles.length > 0 ? previewData.changedFiles.join(", ") : "None"}
                </div>
              </div>
              <div className="rounded bg-white border border-slate-200 p-2">
                <div className="text-[#64748B]">Added / Removed</div>
                <div className="font-bold text-[#142B4A]">
                  +{previewData.counts.added} / -{previewData.counts.removed}
                </div>
              </div>
              <div className="rounded bg-white border border-slate-200 p-2">
                <div className="text-[#64748B]">Dept / SLA / Evidence</div>
                <div className="font-bold text-[#142B4A]">
                  {previewData.counts.departmentChanges} / {previewData.counts.slaChanges} / {previewData.counts.evidenceChanges}
                </div>
              </div>
              <div className="rounded bg-white border border-slate-200 p-2">
                <div className="text-[#64748B]">Sensitive / High Risk</div>
                <div className="font-bold text-rose-700">
                  {previewData.counts.sensitiveChanges} / {previewData.counts.highRiskChanges}
                </div>
              </div>
            </div>

            {/* Filters */}
            <div className="flex flex-wrap gap-1.5">
              {DIFF_FILTERS.map((f) => (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => setDiffFilter(f.key)}
                  className={`px-2.5 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                    diffFilter === f.key
                      ? "bg-[#142B4A] text-white"
                      : "bg-white border border-slate-200 text-[#475569]"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="max-h-72 overflow-y-auto space-y-1.5">
              {filteredDiffItems.length === 0 ? (
                <div className="rounded bg-white border border-slate-200 p-3 text-[#64748B]">
                  No rule differences match this filter.
                </div>
              ) : (
                filteredDiffItems.map((item, idx) => (
                  <div
                    key={`${item.policyId}-${idx}`}
                    className="rounded border border-slate-200 bg-white p-2.5 space-y-1 text-[11px]"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-mono font-bold text-[#142B4A] mr-1.5">{item.policyId}</span>
                        <span className="font-semibold text-[#334155]">{item.categoryName}</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="px-1.5 py-0.5 rounded bg-slate-100 font-semibold">{item.changeType}</span>
                        <span className={`px-1.5 py-0.5 rounded font-bold ${RISK_BADGE[item.riskLevel]}`}>
                          {item.riskLevel}
                        </span>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-1 text-[#475569]">
                      <div>Dept: {item.oldDepartment ?? "—"} → <strong>{item.newDepartment ?? "—"}</strong></div>
                      <div>SLA: {item.oldSlaDays ?? "—"}d → <strong>{item.newSlaDays ?? "—"}d</strong></div>
                      <div>Evidence: {item.oldEvidenceMode ?? "—"} → <strong>{item.newEvidenceMode ?? "—"}</strong></div>
                      <div>Priority: {item.oldPriority ?? "—"} → <strong>{item.newPriority ?? "—"}</strong></div>
                      <div>
                        Human Review: {item.oldHumanReview === null ? "—" : String(item.oldHumanReview)} →{" "}
                        <strong>{item.newHumanReview === null ? "—" : String(item.newHumanReview)}</strong>
                      </div>
                    </div>
                    <div className="text-[#142B4A]">
                      <strong>Impact:</strong> {item.productionImpact}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </section>

      {/* 4. Policy Simulation (Read-Only) */}
      <section className="rounded-lg border border-slate-200 bg-white p-4 sm:p-5 space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-[#142B4A] flex items-center gap-1.5">
            <FlaskConical className="w-4 h-4 text-[#2563EB]" />
            Simulate Policy (Read-Only — Never Modifies Real Complaints)
          </h3>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={simCandidateId}
              onChange={(e) => setSimCandidateId(e.target.value)}
              className="h-8 px-2 rounded border border-slate-200 bg-[#F8FAFC]"
            >
              {versions.map((v) => (
                <option key={v.version_id} value={v.version_id}>
                  Candidate: {v.version_id}
                </option>
              ))}
            </select>
            <select
              value={simBaselineId}
              onChange={(e) => setSimBaselineId(e.target.value)}
              className="h-8 px-2 rounded border border-slate-200 bg-[#F8FAFC]"
            >
              <option value="">Baseline: Active Policy</option>
              {versions.map((v) => (
                <option key={v.version_id} value={v.version_id}>
                  Baseline: {v.version_id}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
          <input
            type="text"
            value={simText}
            onChange={(e) => setSimText(e.target.value)}
            placeholder="Sample complaint description"
            className="sm:col-span-2 h-9 px-3 rounded border border-slate-200 bg-[#F8FAFC]"
          />
          <input
            type="text"
            value={simTaluka}
            onChange={(e) => setSimTaluka(e.target.value)}
            placeholder="Taluka (e.g. Nanded)"
            className="h-9 px-3 rounded border border-slate-200 bg-[#F8FAFC]"
          />
          <input
            type="text"
            value={simCategoryId}
            onChange={(e) => setSimCategoryId(e.target.value)}
            placeholder="Optional Category ID (e.g. C001)"
            className="h-9 px-3 rounded border border-slate-200 bg-[#F8FAFC]"
          />
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleSimulateSingle()}
            className="h-8 px-3 rounded bg-[#142B4A] text-white font-semibold cursor-pointer"
          >
            Test with Sample Complaint
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleSimulateBatch()}
            className="h-8 px-3 rounded border border-slate-300 bg-[#F8FAFC] hover:bg-slate-100 font-semibold cursor-pointer"
          >
            Run Batch Simulation (Historical/Synthetic)
          </button>
        </div>

        {singleSim && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            {[
              { title: `Baseline (${singleSim.baseline?.versionId ?? "None"})`, outcome: singleSim.baseline },
              { title: `Candidate (${singleSim.candidate?.versionId ?? simCandidateId})`, outcome: singleSim.candidate },
            ].map((col) => (
              <div key={col.title} className="rounded border border-slate-200 bg-[#F8FAFC] p-3 space-y-1">
                <div className="font-bold text-[#142B4A]">{col.title}</div>
                {col.outcome ? (
                  <>
                    <div>Category: <strong>{col.outcome.categoryId}</strong> ({col.outcome.categoryLabel})</div>
                    <div>Department: <strong>{col.outcome.departmentId}</strong> ({col.outcome.departmentName})</div>
                    <div>Priority: <strong>{col.outcome.priority}</strong> • SLA: <strong>{col.outcome.slaDays}d</strong> • Evidence: <strong>{col.outcome.requiredEvidence}</strong></div>
                    <div>Human Review: <strong>{col.outcome.humanReviewRequired ? "Mandatory" : "Not Required"}</strong></div>
                    <div>Escalation: {col.outcome.escalationPath}</div>
                    <ul className="list-disc pl-4 text-[11px] text-[#475569] pt-1">
                      {col.outcome.explanations.map((e, idx) => (
                        <li key={idx}>{e}</li>
                      ))}
                    </ul>
                  </>
                ) : (
                  <div className="text-[#64748B]">No matching rule in this version.</div>
                )}
              </div>
            ))}
          </div>
        )}

        {batchSim && (
          <div className="rounded border border-indigo-200 bg-indigo-50/40 p-3 grid grid-cols-2 sm:grid-cols-5 gap-2 text-[11px]">
            <div>Evaluated: <strong>{batchSim.totalEvaluated}</strong></div>
            <div>Routing Changes: <strong>{batchSim.routingChanges}</strong></div>
            <div>SLA Changes: <strong>{batchSim.slaChanges}</strong></div>
            <div>Priority Changes: <strong>{batchSim.priorityChanges}</strong></div>
            <div>New Human Review / Higher Risk: <strong>{batchSim.newlyRequiringHumanReview} / {batchSim.becameHigherRisk}</strong></div>
          </div>
        )}
      </section>

      {/* 5. Policy Versions Lifecycle, Approval & Rollout Controls */}
      <section className="rounded-lg border border-slate-200 bg-white overflow-hidden">
        <div className="px-4 py-3 bg-[#F8FAFC] border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-[#142B4A]">Policy Versions &amp; Governance Lifecycle</h3>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <input
              type="text"
              value={approvalComment}
              onChange={(e) => setApprovalComment(e.target.value)}
              placeholder="Approval / review / rollout comment"
              className="h-7 px-2.5 rounded border border-slate-200 bg-white w-56"
            />
            <select
              value={rolloutMode}
              onChange={(e) => setRolloutMode(e.target.value as PolicyRolloutMode)}
              className="h-7 px-2 rounded border border-slate-200 bg-white"
            >
              <option value="SHADOW">Shadow Mode</option>
              <option value="CANARY">Canary Rollout</option>
              <option value="FULL">Full Rollout</option>
            </select>
            <select
              value={rolloutPct}
              onChange={(e) => setRolloutPct(Number(e.target.value))}
              className="h-7 px-2 rounded border border-slate-200 bg-white"
            >
              <option value={5}>5%</option>
              <option value={25}>25%</option>
              <option value={100}>100%</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F8FAFC] border-b border-slate-200 text-[#64748B]">
              <tr>
                <th className="p-3">Version</th>
                <th className="p-3">Lifecycle Status</th>
                <th className="p-3">Risk &amp; Approval</th>
                <th className="p-3">SHA-256 Manifest</th>
                <th className="p-3 text-right">Governance Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {versions.map((v) => (
                <tr key={v.version_id} className={v.status === "ACTIVE" ? "bg-emerald-50/40" : "hover:bg-[#F8FAFC]"}>
                  <td className="p-3">
                    <div className="font-mono font-bold text-[#142B4A]">{v.version_id}</div>
                    <div className="text-[11px] text-[#64748B]">{v.version_name}</div>
                    {v.duplicate_of_version_ids && v.duplicate_of_version_ids.length > 0 && (
                      <div className="text-[10px] font-semibold text-amber-700 mt-0.5">
                        Duplicate content of: {v.duplicate_of_version_ids.join(", ")}
                      </div>
                    )}
                  </td>
                  <td className="p-3 space-y-1">
                    <span className={`px-2 py-0.5 rounded text-[11px] font-bold ${STATUS_BADGE[v.status] || STATUS_BADGE.DRAFT}`}>
                      {v.status}
                    </span>
                    <div className="text-[10px] text-[#64748B]">
                      Validation: {v.validation_status}
                      {v.rollout_mode && v.rollout_mode !== "FULL" ? ` • ${v.rollout_mode} ${v.rollout_percentage}%` : ""}
                    </div>
                  </td>
                  <td className="p-3 space-y-1">
                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${RISK_BADGE[v.risk_level ?? "LOW"]}`}>
                      {v.risk_level ?? "LOW"}
                    </span>
                    <div className="text-[10px] text-[#475569]">
                      Approval: <strong>{v.approval_status ?? "NOT_REQUIRED"}</strong>
                      {v.approved_by ? ` (${v.approved_by})` : ""}
                    </div>
                  </td>
                  <td className="p-3 font-mono text-[10px] text-[#64748B]">
                    <div>{v.checksum.slice(0, 16)}...</div>
                    {v.file_hashes && (
                      <div className="text-[10px] text-[#94A3B8]">
                        4 files hashed
                      </div>
                    )}
                  </td>
                  <td className="p-3 text-right space-x-1 whitespace-nowrap">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleCompare(v.version_id, activeVersionId)}
                      className="h-7 px-2 rounded border border-slate-200 bg-white hover:bg-slate-50 font-semibold cursor-pointer"
                    >
                      Diff
                    </button>
                    {v.status === "DRAFT" && v.validation_status === "VALID" && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void postGovernanceAction(
                            { action: "VALIDATE_POLICY", versionId: v.version_id },
                            `${v.version_id} marked VALIDATED.`
                          )
                        }
                        className="h-7 px-2 rounded border border-cyan-300 bg-cyan-50 text-cyan-900 font-semibold cursor-pointer"
                      >
                        Validate
                      </button>
                    )}
                    {(v.status === "DRAFT" || v.status === "VALIDATED") &&
                      v.validation_status === "VALID" &&
                      v.approval_status !== "APPROVED" && (
                        <>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void postGovernanceAction(
                                {
                                  action: "SUBMIT_APPROVAL",
                                  versionId: v.version_id,
                                  comment: approvalComment || "Submitted for approval",
                                },
                                `Submitted ${v.version_id} for approval.`
                              )
                            }
                            className="h-7 px-2 rounded border border-blue-200 bg-blue-50 text-blue-900 font-semibold cursor-pointer"
                          >
                            Submit Approval
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void postGovernanceAction(
                                {
                                  action: "REVIEW_APPROVAL",
                                  versionId: v.version_id,
                                  decision: "APPROVE",
                                  comment: approvalComment || "Approved after diff & simulation review",
                                },
                                `Approved ${v.version_id}.`
                              )
                            }
                            className="h-7 px-2 rounded border border-emerald-300 bg-emerald-50 text-emerald-900 font-semibold cursor-pointer"
                          >
                            Approve
                          </button>
                        </>
                      )}
                    {v.validation_status === "VALID" && v.status !== "ACTIVE" && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void postGovernanceAction(
                            {
                              action: "CONFIGURE_ROLLOUT",
                              versionId: v.version_id,
                              rolloutMode,
                              rolloutPercentage: rolloutPct,
                              reason: approvalComment || "Rollout configured",
                            },
                            `Configured ${rolloutMode} (${rolloutPct}%) on ${v.version_id}.`
                          )
                        }
                        className="h-7 px-2 rounded border border-indigo-200 bg-indigo-50 text-indigo-900 font-semibold cursor-pointer"
                      >
                        Set Rollout
                      </button>
                    )}
                    {v.validation_status === "VALID" &&
                      v.status !== "ACTIVE" &&
                      (v.risk_level !== "CRITICAL" || v.approval_status === "APPROVED") && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            setConfirmAction({
                              type: "ACTIVATE",
                              versionId: v.version_id,
                              title: `Confirm Activation of ${v.version_id}`,
                              message: `Activating ${v.version_id} (Risk: ${v.risk_level ?? "LOW"}, Approval: ${v.approval_status ?? "NOT_REQUIRED"}, Rollback target: ${activeVersionId ?? "None"}). Existing complaints remain preserved.`,
                            })
                          }
                          className="h-7 px-2.5 rounded bg-emerald-700 hover:bg-emerald-800 text-white font-semibold cursor-pointer"
                        >
                          Activate
                        </button>
                      )}
                    {(v.status === "ARCHIVED" || v.status === "ROLLED_BACK") &&
                      v.validation_status === "VALID" && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            setConfirmAction({
                              type: "ROLLBACK",
                              versionId: v.version_id,
                              title: `Roll Back to ${v.version_id}?`,
                              message: `Restores ${v.version_id} as ACTIVE and marks current active policy as ROLLED_BACK.`,
                            })
                          }
                          className="h-7 px-2 rounded border border-amber-300 bg-amber-50 text-amber-900 font-semibold cursor-pointer"
                        >
                          Rollback
                        </button>
                      )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 6. Post-Activation Monitoring & Health Alerts */}
      {monitoring && (
        <section className="rounded-lg border border-slate-200 bg-white p-4 space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#142B4A] flex items-center gap-1.5">
              <Activity className="w-4 h-4 text-[#2563EB]" />
              Post-Activation Policy Monitoring ({monitoring.versionId})
            </h3>
            <span className="font-bold text-emerald-700">Health Score: {monitoring.healthScore}/100</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
            <div className="rounded bg-[#F8FAFC] border border-slate-200 p-2">
              Routed Complaints: <strong>{monitoring.totalRouted}</strong>
            </div>
            <div className="rounded bg-[#F8FAFC] border border-slate-200 p-2">
              Override / Misrouting: <strong>{(monitoring.humanOverrideRate * 100).toFixed(1)}%</strong>
            </div>
            <div className="rounded bg-[#F8FAFC] border border-slate-200 p-2">
              SLA Breach Rate: <strong>{(monitoring.slaBreachRate * 100).toFixed(1)}%</strong>
            </div>
            <div className="rounded bg-[#F8FAFC] border border-slate-200 p-2">
              Sensitive Review Accuracy: <strong>{(monitoring.sensitiveCaseAccuracy * 100).toFixed(0)}%</strong>
            </div>
          </div>
          {monitoring.alerts.map((a, i) => (
            <div
              key={i}
              className="rounded border border-rose-200 bg-rose-50 px-3 py-2 text-rose-900 font-semibold flex items-center gap-2"
            >
              <ShieldAlert className="w-4 h-4 shrink-0" />
              [{a.code}] {a.message}
            </div>
          ))}
        </section>
      )}

      {/* 7. Immutable Audit History */}
      <section className="rounded-lg border border-slate-200 bg-white overflow-hidden">
        <div className="px-4 py-3 bg-[#F8FAFC] border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-[#2563EB]" />
            <h3 className="text-sm font-bold text-[#142B4A]">Immutable Policy Governance Audit Log</h3>
          </div>
          <span className="text-[11px] text-[#64748B]">
            {approvalRequests.length} approval request(s) • {logs.length} audit event(s)
          </span>
        </div>
        <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto text-xs">
          {logs.map((log) => (
            <div key={log.log_id} className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="font-mono font-bold text-[#142B4A] mr-2">{log.action_type}</span>
                <span className="text-[#172033]">{log.summary}</span>
              </div>
              <div className="text-[11px] text-[#64748B]">
                {log.actor_name} • {new Date(log.created_at).toLocaleString()}
              </div>
            </div>
          ))}
        </div>
      </section>
        </>
      )}

      <ConfirmDialog
        open={Boolean(confirmAction)}
        title={confirmAction?.title ?? ""}
        description={confirmAction?.message ?? ""}
        busy={busy}
        confirmLabel={
          confirmAction?.type === "ACTIVATE"
            ? "Confirm Activation"
            : confirmAction?.type === "ROLLBACK" || confirmAction?.type === "ROLLBACK_PREVIOUS"
              ? "Confirm Rollback"
              : "Confirm Re-evaluation"
        }
        tone={
          confirmAction?.type === "ROLLBACK" || confirmAction?.type === "ROLLBACK_PREVIOUS"
            ? "danger"
            : "primary"
        }
        onCancel={() => setConfirmAction(null)}
        onConfirm={() => void executeConfirmedAction()}
      />
    </div>
  );
}
