"use client";

import React, { useState } from "react";
import { Sparkles } from "lucide-react";
import type { EvalSuiteReport } from "@/lib/eval-runner";
import type { UserAccountRecord } from "@/lib/types";

export interface AdminAnalyticsData {
  byDept: Array<{
    department_id: string;
    department_name: string;
    total: number;
    open_count: number;
    high_sla_risk: number;
  }>;
  byStatus: Array<{ status: string; count: number }>;
  aiStats: {
    totalRuns: number;
    autoActions: number;
    humanHolds: number;
    spamQuarantines: number;
  };
  recentAudit: Array<{
    event_id: string;
    grievance_id: string;
    actor_role: string;
    actor_name: string;
    action: string;
    explanation: string;
    created_at: string;
  }>;
}

interface AdminConsoleProps {
  adminTab: "overview" | "assignments" | "ai_quality" | "activity";
  onChangeTab: (tab: "overview" | "assignments" | "ai_quality" | "activity") => void;
  adminAnalytics: AdminAnalyticsData | null;
  onRefreshAnalytics: () => void;
  accounts: UserAccountRecord[];
  onAccountsUpdated: (accounts: UserAccountRecord[]) => void;
  evalMeta: {
    version: string;
    suiteName: string;
    totalCases: number;
    byLanguage: Record<string, number>;
  } | null;
  evalReport: EvalSuiteReport | null;
  evalRunning: boolean;
  evalError: string | null;
  onRunEval: () => void;
}

export function AdminConsole({
  adminTab,
  onChangeTab,
  adminAnalytics,
  onRefreshAnalytics,
  accounts,
  onAccountsUpdated,
  evalMeta,
  evalReport,
  evalRunning,
  evalError,
  onRunEval,
}: AdminConsoleProps) {
  const [editUserId, setEditUserId] = useState("USR-OFF-D001");
  const [editDepts, setEditDepts] = useState<string[]>(["D001"]);
  const [editCats, setEditCats] = useState<string[]>([]);
  const [adminMsg, setAdminMsg] = useState<string | null>(null);
  const [showAllEvalCases, setShowAllEvalCases] = useState(false);

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-[#E2E8F0] p-2 shadow-sm flex flex-wrap gap-2">
        {(
          [
            { id: "overview", label: "Overview" },
            { id: "assignments", label: "Staff & Assignments" },
            { id: "ai_quality", label: "AI Quality" },
            { id: "activity", label: "System Activity" },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => onChangeTab(tab.id)}
            className={`px-4 py-2 rounded-xl text-xs font-semibold transition ${adminTab === tab.id ? "bg-[#142B49] text-white" : "text-[#142B49] hover:bg-[#F1F5F9]"
              }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {adminTab === "overview" && (
        <div className="bg-white rounded-2xl border border-[#E2E8F0] p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-bold text-base text-[#142B49]">
              Aggregate System Health &amp; Department Workload (No Citizen PII)
            </h2>
            <button
              type="button"
              onClick={onRefreshAnalytics}
              className="px-3 py-1 rounded-lg bg-[#F1F5F9] text-[#142B49] text-xs font-semibold border border-[#E2E8F0]"
            >
              Refresh
            </button>
          </div>

          {adminAnalytics && (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
                  <div className="text-[#64748B]">Agent Step Runs</div>
                  <div className="text-xl font-bold text-[#142B49]">{adminAnalytics.aiStats.totalRuns}</div>
                </div>
                <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
                  <div className="text-[#64748B]">Routine Auto-Actions</div>
                  <div className="text-xl font-bold text-emerald-800">{adminAnalytics.aiStats.autoActions}</div>
                </div>
                <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
                  <div className="text-[#64748B]">Held for Human Review</div>
                  <div className="text-xl font-bold text-amber-800">{adminAnalytics.aiStats.humanHolds}</div>
                </div>
                <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
                  <div className="text-[#64748B]">Spam Quarantines</div>
                  <div className="text-xl font-bold text-rose-800">{adminAnalytics.aiStats.spamQuarantines}</div>
                </div>
              </div>

              <div>
                <h3 className="text-xs font-bold text-[#142B49] mb-2">Department Workload &amp; SLA Risk (Top 10)</h3>
                <div className="border border-[#E2E8F0] rounded-xl divide-y divide-[#F1F5F9] text-xs">
                  {adminAnalytics.byDept.slice(0, 10).map((d) => (
                    <div key={d.department_id} className="px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium text-[#172B4D]">
                        {d.department_id} • {d.department_name}
                      </span>
                      <span className="text-[#334155]">
                        Open: <strong>{d.open_count}</strong> / {d.total} (High SLA Risk: {d.high_sla_risk})
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {adminTab === "assignments" && (
        <div className="bg-white rounded-2xl border border-[#E2E8F0] p-5 shadow-sm space-y-3">
          <h2 className="font-bold text-base text-[#142B49]">
            Manage Officer Accounts &amp; Department / Category Assignments
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <div>
              <label htmlFor="admin-edit-user" className="block font-semibold mb-1">
                Staff Account
              </label>
              <select
                id="admin-edit-user"
                value={editUserId}
                onChange={(e) => {
                  const uid = e.target.value;
                  setEditUserId(uid);
                  const found = accounts.find((a) => a.user_id === uid);
                  if (found) {
                    setEditDepts(found.departmentIds);
                    setEditCats(found.categoryIds);
                  }
                }}
                className="w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-2"
              >
                {accounts
                  .filter((a) => a.role !== "CITIZEN")
                  .map((a) => (
                    <option key={a.user_id} value={a.user_id}>
                      {a.full_name} ({a.role})
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label htmlFor="admin-edit-depts" className="block font-semibold mb-1">
                Assigned Department IDs (comma-separated)
              </label>
              <input
                id="admin-edit-depts"
                type="text"
                value={editDepts.join(",")}
                onChange={(e) =>
                  setEditDepts(
                    e.target.value
                      .split(",")
                      .map((s) => s.trim())
                      .filter(Boolean)
                  )
                }
                placeholder="e.g., D001, D002"
                className="w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-2"
              />
            </div>
            <div>
              <label htmlFor="admin-edit-cats" className="block font-semibold mb-1">
                Assigned Category IDs (comma-separated)
              </label>
              <input
                id="admin-edit-cats"
                type="text"
                value={editCats.join(",")}
                onChange={(e) =>
                  setEditCats(
                    e.target.value
                      .split(",")
                      .map((s) => s.trim())
                      .filter(Boolean)
                  )
                }
                placeholder="e.g., C001, C010"
                className="w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-2"
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={async () => {
                setAdminMsg(null);
                const res = await fetch("/api/admin/assignments", {
                  method: "PATCH",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    userId: editUserId,
                    departmentIds: editDepts,
                    categoryIds: editCats,
                  }),
                });
                const data = await res.json();
                if (res.ok) {
                  onAccountsUpdated(data.accounts);
                  setAdminMsg("Assignments updated in SQLite.");
                } else {
                  setAdminMsg(data.error ?? "Failed to update.");
                }
              }}
              className="px-4 py-2 rounded-xl bg-[#142B49] text-white text-xs font-semibold hover:bg-[#1D3B63]"
            >
              Save Assignments
            </button>
            {adminMsg && <span className="text-xs font-semibold text-[#142B49]">{adminMsg}</span>}
          </div>
        </div>
      )}

      {adminTab === "ai_quality" && (
        <div className="bg-white rounded-2xl border border-[#E2E8F0] p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-bold text-base text-[#142B49] flex items-center gap-2">
                <Sparkles className="w-4 h-4" />
                AI Quality &amp; Evaluation Center (Admin Only)
              </h2>
              <p className="text-xs text-[#64748B] mt-0.5">
                Non-mutating evaluation against synthetic EN/HI/MR fixtures. Never alters live complaints or creates work orders/notifications.
              </p>
            </div>
            <button
              type="button"
              disabled={evalRunning}
              onClick={onRunEval}
              className="px-4 py-2 rounded-xl bg-[#142B49] text-white text-xs font-semibold hover:bg-[#1D3B63] disabled:opacity-50"
            >
              {evalRunning ? "Running Evaluation..." : "Run Evaluation"}
            </button>
          </div>

          <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-xs text-[#334155]">
            <strong>Synthetic Fixture Notice:</strong> Metrics reflect results on{" "}
            <strong>{evalMeta?.totalCases ?? evalReport?.totalCases ?? 0}</strong> synthetic fixtures (v
            {evalMeta?.version ?? evalReport?.fixtureVersion ?? "2.0.0"}), not live operational performance.
          </div>

          {evalError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-800">
              {evalError}
            </div>
          )}

          {!evalReport ? (
            <div className="p-4 rounded-xl bg-[#F8FAFC] border border-dashed border-[#CBD5E1] text-xs text-[#64748B]">
              No evaluation run recorded yet. Click <strong>Run Evaluation</strong> to test the 6-agent policy gate safely in memory.
            </div>
          ) : (
            <>
              <div
                className={`p-3 rounded-xl border text-xs font-semibold flex flex-wrap items-center justify-between gap-2 ${evalReport.metrics.policyViolationCount > 0
                  ? "bg-rose-50 border-rose-300 text-rose-900"
                  : "bg-emerald-50 border-emerald-200 text-emerald-900"
                  }`}
              >
                <span>
                  {evalReport.metrics.policyViolationCount > 0
                    ? `SAFETY VIOLATIONS DETECTED: ${evalReport.metrics.policyViolationCount} fixture(s) violated policy!`
                    : "Safety Check Passed: 0 Category Master / human-review / spam-preservation policy violations."}
                </span>
                <span className="text-[11px] font-normal">
                  Last run: {new Date(evalReport.lastRunAt).toLocaleString()}
                </span>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
                  <div className="text-[#64748B]">Total Synthetic Cases</div>
                  <div className="text-xl font-bold text-[#142B49]">{evalReport.totalCases}</div>
                  <div className="text-[11px] text-[#64748B]">
                    {evalReport.passedCount} passed • {evalReport.failedCount} failed
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
                  <div className="text-[#64748B]">Category / Human Review</div>
                  <div className="text-xl font-bold text-[#142B49]">
                    {evalReport.metrics.categoryAccuracyPct}% / {evalReport.metrics.humanReviewRoutingAccuracyPct}%
                  </div>
                  <div className="text-[11px] text-[#64748B]">Fixture accuracy</div>
                </div>
                <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
                  <div className="text-[#64748B]">Incident Precision</div>
                  <div className="text-xl font-bold text-[#142B49]">
                    {evalReport.metrics.incidentGroupPrecisionPct}%
                  </div>
                  <div className="text-[11px] text-[#64748B]">
                    False positives: {evalReport.metrics.incidentFalsePositives}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
                  <div className="text-[#64748B]">Completeness / Spam FP</div>
                  <div className="text-xl font-bold text-[#142B49]">
                    {evalReport.metrics.completenessAccuracyPct}% / {evalReport.metrics.spamFalsePositives}
                  </div>
                  <div className="text-[11px] text-[#64748B]">Detection / false positives</div>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
                <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-2">
                  <div className="font-bold text-[#142B49]">Pass / Fail by Language (Synthetic Set)</div>
                  <div className="grid grid-cols-3 gap-2">
                    {(["en", "hi", "mr"] as const).map((lang) => {
                      const s = evalReport.byLanguage[lang];
                      return (
                        <div key={lang} className="p-2 rounded-lg bg-white border border-[#E2E8F0]">
                          <div className="font-semibold text-[#142B49] uppercase">{lang}</div>
                          <div className="text-sm font-bold text-emerald-800">
                            {s.passed}/{s.total} pass
                          </div>
                          {s.failed > 0 && (
                            <div className="text-[11px] text-rose-700 font-semibold">{s.failed} failed</div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-2">
                  <div className="font-bold text-[#142B49]">Policy &amp; Routing Outcomes</div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div className="p-2 rounded-lg bg-white border border-[#E2E8F0]">
                      <div className="text-[#64748B]">Incomplete</div>
                      <div className="text-sm font-bold text-[#142B49]">{evalReport.metrics.outcomeCounts.incomplete}</div>
                    </div>
                    <div className="p-2 rounded-lg bg-white border border-[#E2E8F0]">
                      <div className="text-[#64748B]">Human Review</div>
                      <div className="text-sm font-bold text-amber-800">{evalReport.metrics.outcomeCounts.humanReview}</div>
                    </div>
                    <div className="p-2 rounded-lg bg-white border border-[#E2E8F0]">
                      <div className="text-[#64748B]">Spam</div>
                      <div className="text-sm font-bold text-rose-800">{evalReport.metrics.outcomeCounts.suspectedSpam}</div>
                    </div>
                    <div className="p-2 rounded-lg bg-white border border-[#E2E8F0]">
                      <div className="text-[#64748B]">Routine Auto</div>
                      <div className="text-sm font-bold text-emerald-800">{evalReport.metrics.outcomeCounts.autoEligible}</div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-bold text-[#142B49]">
                    {showAllEvalCases
                      ? `All Synthetic Evaluation Cases (${evalReport.cases.length})`
                      : `Failed Cases (${evalReport.failedCount})`}
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowAllEvalCases((v) => !v)}
                    className="text-xs font-semibold text-[#142B49] underline"
                  >
                    {showAllEvalCases ? "Show Failed Only" : `Show All ${evalReport.cases.length} Cases`}
                  </button>
                </div>

                {(() => {
                  const visibleCases = showAllEvalCases
                    ? evalReport.cases
                    : evalReport.cases.filter((c) => !c.passed);

                  if (visibleCases.length === 0) {
                    return (
                      <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
                        All {evalReport.totalCases} synthetic evaluation fixtures passed with 0 failures.
                      </div>
                    );
                  }

                  return (
                    <div className="overflow-x-auto border border-[#E2E8F0] rounded-xl">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-[#F8FAFC] text-[#64748B] border-b border-[#E2E8F0]">
                          <tr>
                            <th className="p-2.5">Case / Lang</th>
                            <th className="p-2.5">Expected</th>
                            <th className="p-2.5">Actual</th>
                            <th className="p-2.5">Reason / Trace</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#F1F5F9]">
                          {visibleCases.map((c) => (
                            <tr key={c.id} className={c.passed ? "bg-white" : "bg-rose-50/40"}>
                              <td className="p-2.5 align-top font-semibold text-[#142B49]">
                                <div>{c.id}</div>
                                <div className="text-[11px] font-normal text-[#64748B]">
                                  {c.language.toUpperCase()} • {c.passed ? "PASS" : "FAIL"}
                                </div>
                              </td>
                              <td className="p-2.5 align-top text-[#334155] max-w-xs">{c.expectedSummary}</td>
                              <td className="p-2.5 align-top text-[#334155] max-w-xs">{c.actualSummary}</td>
                              <td className="p-2.5 align-top text-[#334155]">
                                <div className="font-mono text-[11px] text-[#64748B]">{c.traceId}</div>
                                {c.failures.length > 0 ? (
                                  <ul className="list-disc pl-4 text-rose-800 mt-1">
                                    {c.failures.map((f, idx) => (
                                      <li key={idx}>{f}</li>
                                    ))}
                                  </ul>
                                ) : (
                                  <div className="text-[11px] text-[#64748B] mt-0.5">{c.reasons[0]}</div>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  );
                })()}
              </div>
            </>
          )}
        </div>
      )}

      {adminTab === "activity" && (
        <div className="bg-white rounded-xl border border-[#E2E8F0] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-base text-[#142B49]">Recent System Activity (Audit Log)</h2>
            <button
              type="button"
              onClick={onRefreshAnalytics}
              className="px-3 py-1 rounded-lg bg-[#F1F5F9] text-[#142B49] text-xs font-semibold border border-[#E2E8F0]"
            >
              Refresh
            </button>
          </div>
          {adminAnalytics && (
            <div className="border border-[#E2E8F0] rounded-xl divide-y divide-[#F1F5F9] text-xs">
              {adminAnalytics.recentAudit.slice(0, 15).map((ev) => (
                <div key={ev.event_id} className="px-3.5 py-2.5">
                  <div className="font-semibold text-[#142B49]">
                    {ev.grievance_id} • {ev.action} ({ev.actor_role})
                  </div>
                  <div className="text-[#334155] mt-0.5">{ev.explanation}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

