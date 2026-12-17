"use client";

import React from "react";
import {
  Activity,
  Bot,
  CheckCircle2,
  Clock,
  Database,
  GitMerge,
  Languages,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  Wrench,
} from "lucide-react";
import type { AgentRunRecord } from "@/lib/types";

const AGENT_ORDER = [
  {
    key: "INTAKE_AGENT",
    title: "1. Intake Agent",
    desc: "Multilingual extraction (EN/HI/MR) & completeness check",
    icon: Languages,
  },
  {
    key: "POLICY_GATE_AGENT",
    title: "2. Policy Gate Agent",
    desc: "Category Master sensitivity, identity & auto-close rules",
    icon: ShieldCheck,
  },
  {
    key: "CASE_MEMORY_RAG_AGENT",
    title: "3. Case Memory RAG Agent",
    desc: "Retrieves similar past cases as advisory evidence",
    icon: Database,
  },
  {
    key: "INCIDENT_GROUPING_AGENT",
    title: "4. Incident Grouping Agent",
    desc: "Clusters matching 14-day local reports without merging IDs",
    icon: GitMerge,
  },
  {
    key: "SLA_RISK_AGENT",
    title: "5. SLA Risk Agent",
    desc: "Estimates delay risk from SLA days & history",
    icon: Activity,
  },
  {
    key: "ACTION_TOOLS_AGENT",
    title: "6. Action Tools Agent",
    desc: "Idempotent mock work order & notification dispatch",
    icon: Wrench,
  },
] as const;

interface AgentPipelineVisualizerProps {
  agentRuns: AgentRunRecord[];
  traceId?: string | null;
  routingMode?: string;
  sensitive?: boolean;
}

export function AgentPipelineVisualizer({
  agentRuns,
  traceId,
  routingMode,
  sensitive = false,
}: AgentPipelineVisualizerProps) {
  const latestByAgent = new Map<string, AgentRunRecord>();
  for (const run of agentRuns) {
    if (!latestByAgent.has(run.agent_name)) {
      latestByAgent.set(run.agent_name, run);
    }
  }

  const totalDuration = Array.from(latestByAgent.values()).reduce(
    (sum, r) => sum + (r.duration_ms || 0),
    0
  );

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-[#142B4A] text-white flex items-center justify-center">
            <Bot className="w-4 h-4" aria-hidden="true" />
          </div>
          <div>
            <h4 className="text-xs font-bold text-[#172033]">
              6-Agent AI Triage Pipeline (Advisory + Policy Gate)
            </h4>
            <p className="text-[11px] text-[#64748B]">
              AI generates structured recommendations; sensitive, disputed, or low-confidence cases require human officer approval.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          {traceId && (
            <span className="font-mono font-semibold px-2 py-0.5 rounded bg-white border border-slate-200 text-[#142B4A]">
              {traceId}
            </span>
          )}
          {totalDuration > 0 && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white border border-slate-200 text-[#64748B] tabular-nums">
              <Clock className="w-3 h-3" aria-hidden="true" />
              {totalDuration} ms
            </span>
          )}
          {(sensitive || routingMode === "HUMAN_REVIEW") && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800 font-semibold">
              <UserCheck className="w-3 h-3" aria-hidden="true" />
              Human Review Enforced
            </span>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
        {AGENT_ORDER.map((stage) => {
          const run = latestByAgent.get(stage.key);
          const Icon = stage.icon;
          const outcome = run?.outcome ?? "PENDING";
          const isHumanHold = outcome === "HUMAN_REVIEW" || outcome === "QUARANTINED";
          const isAuto = outcome === "AUTO_ACTION" || outcome === "COMPLETE" || outcome === "EXECUTED";

          return (
            <div
              key={stage.key}
              className="rounded-lg bg-white border border-slate-200 p-3 space-y-1.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-6 h-6 rounded-md bg-blue-50 border border-blue-100 text-[#2563EB] flex items-center justify-center shrink-0">
                    <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                  </div>
                  <div className="text-xs font-semibold text-[#172033] truncate">
                    {stage.title}
                  </div>
                </div>
                {run ? (
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold border shrink-0 ${
                      isHumanHold
                        ? "bg-amber-50 text-amber-800 border-amber-200"
                        : isAuto
                          ? "bg-teal-50 text-[#0D9488] border-teal-200"
                          : "bg-slate-100 text-slate-700 border-slate-200"
                    }`}
                  >
                    {isHumanHold ? (
                      <ShieldAlert className="w-3 h-3" aria-hidden="true" />
                    ) : (
                      <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                    )}
                    {outcome.replace(/_/g, " ")}
                  </span>
                ) : (
                  <span className="text-[10px] font-medium px-2 py-0.5 rounded bg-slate-100 text-slate-500 border border-slate-200">
                    Not run
                  </span>
                )}
              </div>

              {run ? (
                <div className="space-y-1 text-[11px] text-[#64748B]">
                  <div className="text-[#172033] font-medium">{run.routing_decision}</div>
                  {run.policy_rule && (
                    <div className="line-clamp-2">
                      <span className="font-semibold text-[#142B4A]">Rule:</span> {run.policy_rule}
                    </div>
                  )}
                  {run.action_taken && (
                    <div className="text-[#0D9488] font-medium">{run.action_taken}</div>
                  )}
                </div>
              ) : (
                <p className="text-[11px] text-[#64748B]">{stage.desc}</p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
