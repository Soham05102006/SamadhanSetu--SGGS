"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Bell,
  Bot,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  FileText,
  Layers,
  Lock,
  MapPin,
  Search,
  ShieldAlert,
  Sparkles,
  Wrench,
} from "lucide-react";
import { PolicyFlagBadge, PriorityBadge, StatusBadge } from "@/components/Badges";
import type {
  CategoryRecord,
  DepartmentRecord,
  GrievanceRecord,
  IncidentRecord,
  PriorityLevel,
  TriagePreviewResult,
} from "@/lib/types";

export interface DepartmentOverviewData {
  department: DepartmentRecord;
  allDepartments: Array<{ department_id: string; department_name: string }>;
  relatedCells: DepartmentRecord[];
  categories: CategoryRecord[];
  metrics: {
    total: number;
    openCount: number;
    resolvedCount: number;
    highSlaRiskCount: number;
    sensitiveCount: number;
    sensitiveAutoClosedCount: number;
    aiAutoClosedCount: number;
    humanResolvedCount: number;
    avgResolutionDays: number;
    slaCompliancePct: number;
  };
  talukaBreakdown: Array<{ taluka: string; count: number }>;
  talukaGrid: Array<{
    taluka: string;
    total: number;
    openCount: number;
    highRiskCount: number;
    clusterCount: number;
  }>;
  feedbackCounts: {
    satisfied: number;
    partial: number;
    notSatisfied: number;
    pending: number;
  };
  priorityCounts: Record<PriorityLevel, number>;
  slaWatchlist: Array<{
    grievance_id: string;
    subcategory: string;
    taluka: string;
    locality: string;
    sla_days: number;
    daysOpen: number;
    overdueBy: number;
    sla_risk_level: string;
    sla_risk_score: number;
    sensitive: boolean;
    priority: PriorityLevel;
  }>;
  workOrders: Array<{
    work_order_id: string;
    grievance_id: string;
    title: string;
    status: string;
    actor: string;
    created_at: string;
  }>;
  notifications: Array<{
    notification_id: string;
    grievance_id: string;
    channel: string;
    recipient_demo: string;
    message: string;
    created_at: string;
  }>;
  incidents: IncidentRecord[];
  grievances: GrievanceRecord[];
}

function buildDepartmentSamples(
  department: DepartmentRecord,
  categories: CategoryRecord[]
): Array<{ label: string; lang: "mr" | "hi" | "en"; text: string }> {
  const firstSub = categories[0]?.subcategory ?? department.service_scope;
  const sensitiveCat = categories.find((c) => c.sensitive);
  const deptName = department.department_name;

  if (department.department_id === "D002") {
    return [
      {
        label: "Marathi (Leak)",
        lang: "mr",
        text: "वझिराबाद नांदेड येथे मुख्य पाईपलाईन फुटली असून गेल्या दोन दिवसांपासून पाणी वाया जात आहे.",
      },
      {
        label: "Hindi (Quality)",
        lang: "hi",
        text: "भोकर शहर में नल से गंदा और बदबूदार पानी आ रहा है, कृपया जांच करें।",
      },
      {
        label: "English (Supply)",
        lang: "en",
        text: "Low water pressure during morning supply in Kinwat Town for the last 4 days.",
      },
    ];
  }

  if (sensitiveCat) {
    return [
      {
        label: `Sensitive (${sensitiveCat.category_id})`,
        lang: "en",
        text: `CONFIDENTIAL: Urgent ${sensitiveCat.subcategory.toLowerCase()} reported near Vazirabad, Nanded. Please route for protected human review.`,
      },
      {
        label: "Hindi (Urgent)",
        lang: "hi",
        text: `भोकर क्षेत्र में ${sensitiveCat.subcategory} से जुड़ी गंभीर और गोपनीय शिकायत है, कृपया तुरंत मानवीय समीक्षा करें।`,
      },
      {
        label: "Marathi (Alert)",
        lang: "mr",
        text: `नांदेड शहरातील परिसरात ${firstSub} बाबत तातडीची तक्रार आहे.`,
      },
    ];
  }

  return [
    {
      label: "Marathi Sample",
      lang: "mr",
      text: `वझिराबाद, नांदेड येथे ${firstSub} ची समस्या गेल्या काही दिवसांपासून प्रलंबित आहे, कृपया कार्यवाही करावी.`,
    },
    {
      label: "Hindi Sample",
      lang: "hi",
      text: `भोकर क्षेत्र में ${firstSub} को लेकर परेशानी हो रही है, कृपया ${deptName} से जांच कराएं।`,
    },
    {
      label: "English Sample",
      lang: "en",
      text: `${firstSub} reported near Hadgaon Town requiring ${deptName} inspection.`,
    },
  ];
}

export function DepartmentDetailView({ data }: { data: DepartmentOverviewData }) {
  const {
    department,
    allDepartments,
    relatedCells,
    categories,
    metrics,
    talukaGrid,
    feedbackCounts,
    priorityCounts,
    slaWatchlist,
    workOrders,
    notifications,
    incidents,
    grievances,
  } = data;

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [priorityFilter, setPriorityFilter] = useState("ALL");
  const [talukaFilter, setTalukaFilter] = useState("ALL");
  const [clusterFilter, setClusterFilter] = useState<string | null>(null);
  const [sensitiveFilter, setSensitiveFilter] = useState<"ALL" | "SENSITIVE" | "STANDARD">("ALL");
  const [page, setPage] = useState(1);
  const pageSize = 20;

  // Expandable cluster state
  const [expandedIncidentId, setExpandedIncidentId] = useState<string | null>(null);

  // Live Department AI Triage Tester state
  const samples = useMemo(
    () => buildDepartmentSamples(department, categories),
    [department, categories]
  );
  const [aiInput, setAiInput] = useState(samples[0]?.text ?? "");
  const [aiLang, setAiLang] = useState<"en" | "hi" | "mr">(samples[0]?.lang ?? "en");
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiPreview, setAiPreview] = useState<TriagePreviewResult | null>(null);

  const talukas = useMemo(
    () => Array.from(new Set(grievances.map((g) => g.broad_location_taluka))).sort(),
    [grievances]
  );

  const filteredGrievances = useMemo(() => {
    const q = search.trim().toLowerCase();
    return grievances.filter((g) => {
      if (statusFilter !== "ALL" && g.status !== statusFilter) return false;
      if (priorityFilter !== "ALL" && g.priority !== priorityFilter) return false;
      if (talukaFilter !== "ALL" && g.broad_location_taluka !== talukaFilter) return false;
      if (clusterFilter && g.incident_id !== clusterFilter) return false;
      if (sensitiveFilter === "SENSITIVE" && !g.sensitive) return false;
      if (sensitiveFilter === "STANDARD" && g.sensitive) return false;
      if (
        q &&
        !`${g.grievance_id} ${g.complaint_text} ${g.subcategory} ${g.broad_location_taluka} ${g.broad_location_locality}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [grievances, search, statusFilter, priorityFilter, talukaFilter, clusterFilter, sensitiveFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredGrievances.length / pageSize));
  const pagedGrievances = filteredGrievances.slice((page - 1) * pageSize, page * pageSize);

  const totalFeedback =
    feedbackCounts.satisfied + feedbackCounts.partial + feedbackCounts.notSatisfied || 1;
  const satisfiedPct = Math.round((feedbackCounts.satisfied / totalFeedback) * 100);

  // SVG Ring math
  const ringRadius = 36;
  const ringCirc = 2 * Math.PI * ringRadius;
  const slaOffset = ringCirc - (Math.min(100, metrics.slaCompliancePct) / 100) * ringCirc;
  const maxTalukaTotal = Math.max(1, ...talukaGrid.map((t) => t.total));

  async function runLiveAiTest(e: React.FormEvent) {
    e.preventDefault();
    if (!aiInput.trim()) return;
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await fetch("/api/triage/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          complaintText: aiInput,
          language: aiLang,
          taluka: "",
          locality: "",
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setAiError(json.error ?? "Failed to run AI triage preview.");
      } else {
        setAiPreview(json);
      }
    } catch {
      setAiError("Network error while running live AI preview.");
    } finally {
      setAiLoading(false);
    }
  }

  return (
    <div className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 flex-1 grid grid-cols-1 lg:grid-cols-[255px_1fr] gap-6">
      {/* Connected 20-Department Sidebar Switcher */}
      <aside className="bg-white rounded-2xl border border-[#cde4d8] p-4 shadow-sm h-fit lg:sticky lg:top-20">
        <div className="flex items-center justify-between mb-3">
          <span className="text-xs font-bold uppercase tracking-wider text-[#527061]">
            All 20 Departments
          </span>
          <Link href="/departments" className="text-xs font-semibold text-[#143d2b] hover:underline">
            Directory
          </Link>
        </div>
        <nav className="space-y-1 max-h-[68vh] overflow-y-auto pr-1" aria-label="Department pages">
          {allDepartments.map((d) => {
            const active = d.department_id === department.department_id;
            return (
              <Link
                key={d.department_id}
                href={`/departments/${d.department_id}`}
                className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-xs transition ${
                  active
                    ? "bg-[#143d2b] text-white font-semibold"
                    : "text-[#2f4f3f] hover:bg-[#e8f5ee] hover:text-[#143d2b]"
                }`}
              >
                <span className="truncate">{d.department_name}</span>
                <span
                  className={`font-mono text-[10px] shrink-0 ${
                    active ? "text-[#cde4d8]" : "text-[#527061]"
                  }`}
                >
                  {d.department_id}
                </span>
              </Link>
            );
          })}
        </nav>
      </aside>

      {/* Main Department Workspace */}
      <main className="space-y-5 min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/departments"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#143d2b] hover:underline"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to All 20 Departments
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-900 border border-emerald-200 font-semibold">
              Policy Safe: {metrics.sensitiveAutoClosedCount} Sensitive Auto-Closed
            </span>
            <span className="text-[11px] px-2.5 py-1 rounded-full bg-amber-50 text-amber-900 border border-amber-200 font-medium">
              {department.notes}
            </span>
          </div>
        </div>

        {/* Hero Department Card */}
        <section className="bg-white rounded-2xl border border-[#cde4d8] p-6 shadow-sm space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1.5 max-w-2xl">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#143d2b] text-white">
                  <Building2 className="w-3.5 h-3.5" />
                  {department.department_id}
                </span>
                <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#e8f5ee] text-[#143d2b] border border-[#cde4d8]">
                  {department.jurisdiction_type}
                </span>
                <span className="px-2.5 py-0.5 rounded-full text-xs font-mono bg-[#f4f9f6] text-[#2f4f3f] border border-[#cde4d8]">
                  {department.mock_webhook_id}
                </span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-bold text-[#102a1e]">
                {department.department_name}
              </h1>
              <p className="text-sm text-[#2f4f3f]">{department.service_scope}</p>
            </div>

            <div className="flex flex-wrap gap-2">
              <Link
                href="/citizen?tab=submit"
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#143d2b] hover:bg-[#1b4d36] text-white text-xs font-semibold transition"
              >
                <FileText className="w-3.5 h-3.5" />
                Submit Complaint
              </Link>
              <Link
                href={`/staff?dept=${department.department_id}`}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#e8f5ee] hover:bg-[#d8ede1] text-[#143d2b] border border-[#cde4d8] text-xs font-semibold transition"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Open in Staff Workbench
              </Link>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 pt-2 border-t border-[#e2efe8] text-xs text-[#2f4f3f]">
            <span className="px-2.5 py-1 rounded-lg bg-[#f4f9f6] border border-[#cde4d8]">
              Demo Email: <code className="font-semibold">{department.contact_email_demo}</code>
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-[#f4f9f6] border border-[#cde4d8]">
              Channel: {department.contact_channel}
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-[#f4f9f6] border border-[#cde4d8]">
              Jurisdiction: {department.jurisdiction_mapping}
            </span>
          </div>
        </section>

        {/* KPI Grid */}
        <section className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3">
          <div className="bg-white rounded-2xl border border-[#cde4d8] p-4 shadow-sm">
            <div className="text-[11px] font-semibold text-[#527061]">Total Cases</div>
            <div className="text-2xl font-bold text-[#102a1e] mt-1">{metrics.total}</div>
            <div className="text-[11px] text-[#527061]">Active + History</div>
          </div>
          <div className="bg-white rounded-2xl border border-[#cde4d8] p-4 shadow-sm">
            <div className="text-[11px] font-semibold text-[#527061]">Open Queue</div>
            <div className="text-2xl font-bold text-amber-700 mt-1">{metrics.openCount}</div>
            <div className="text-[11px] text-[#527061]">Awaiting action</div>
          </div>
          <div className="bg-white rounded-2xl border border-[#cde4d8] p-4 shadow-sm">
            <div className="text-[11px] font-semibold text-[#527061]">Resolved / Closed</div>
            <div className="text-2xl font-bold text-emerald-700 mt-1">{metrics.resolvedCount}</div>
            <div className="text-[11px] text-[#527061]">
              Human: {metrics.humanResolvedCount} • AI: {metrics.aiAutoClosedCount}
            </div>
          </div>
          <div className="bg-white rounded-2xl border border-[#cde4d8] p-4 shadow-sm">
            <div className="text-[11px] font-semibold text-[#527061]">Avg Turnaround</div>
            <div className="text-2xl font-bold text-[#102a1e] mt-1">{metrics.avgResolutionDays}d</div>
            <div className="text-[11px] text-[#527061]">SLA Met: {metrics.slaCompliancePct}%</div>
          </div>
          <div className="bg-white rounded-2xl border border-[#cde4d8] p-4 shadow-sm">
            <div className="text-[11px] font-semibold text-[#527061]">High SLA Risk</div>
            <div className="text-2xl font-bold text-rose-700 mt-1">{metrics.highSlaRiskCount}</div>
            <div className="text-[11px] text-[#527061]">Early-warning alerts</div>
          </div>
          <div className="bg-white rounded-2xl border border-[#cde4d8] p-4 shadow-sm">
            <div className="text-[11px] font-semibold text-[#527061]">Sensitive Cases</div>
            <div className="text-2xl font-bold text-purple-800 mt-1">{metrics.sensitiveCount}</div>
            <div className="text-[11px] text-[#527061]">100% Human Review</div>
          </div>
        </section>

        {/* Feature 1 + Feature 2: SLA Health Ring, Sentiment & Priority + Interactive 16-Taluka Heatmap */}
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
          {/* Feature 2: SLA Health Ring & Citizen Sentiment Visuals */}
          <section className="bg-white rounded-2xl border border-[#cde4d8] p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-base text-[#102a1e] flex items-center gap-2">
                <Activity className="w-4 h-4 text-[#143d2b]" />
                SLA Health &amp; Citizen Sentiment
              </h2>
              <span className="text-xs font-semibold text-emerald-800 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200">
                0 Sensitive Auto-Closed
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-6">
              {/* SVG Ring */}
              <div className="relative w-24 h-24 shrink-0">
                <svg className="w-24 h-24 -rotate-90" viewBox="0 0 96 96">
                  <circle
                    cx="48"
                    cy="48"
                    r={ringRadius}
                    fill="none"
                    stroke="#e2efe8"
                    strokeWidth="10"
                  />
                  <circle
                    cx="48"
                    cy="48"
                    r={ringRadius}
                    fill="none"
                    stroke={metrics.slaCompliancePct >= 70 ? "#143d2b" : "#d97706"}
                    strokeWidth="10"
                    strokeLinecap="round"
                    strokeDasharray={ringCirc}
                    strokeDashoffset={slaOffset}
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-base font-bold text-[#102a1e]">
                    {metrics.slaCompliancePct}%
                  </span>
                  <span className="text-[10px] text-[#527061]">SLA Met</span>
                </div>
              </div>

              {/* Priority & Sentiment Bars */}
              <div className="flex-1 min-w-[200px] space-y-2.5 text-xs">
                <div>
                  <div className="flex justify-between mb-1">
                    <span className="font-semibold text-[#2f4f3f]">Citizen Verification Sentiment</span>
                    <span className="text-[#527061]">{satisfiedPct}% fully satisfied</span>
                  </div>
                  <div className="h-2.5 rounded-full bg-[#e8f5ee] overflow-hidden flex">
                    <div
                      className="bg-emerald-600"
                      style={{
                        width: `${(feedbackCounts.satisfied / totalFeedback) * 100}%`,
                      }}
                      title={`Satisfied: ${feedbackCounts.satisfied}`}
                    />
                    <div
                      className="bg-amber-400"
                      style={{
                        width: `${(feedbackCounts.partial / totalFeedback) * 100}%`,
                      }}
                      title={`Partially satisfied: ${feedbackCounts.partial}`}
                    />
                    <div
                      className="bg-rose-500"
                      style={{
                        width: `${(feedbackCounts.notSatisfied / totalFeedback) * 100}%`,
                      }}
                      title={`Not satisfied: ${feedbackCounts.notSatisfied}`}
                    />
                  </div>
                  <div className="flex flex-wrap gap-3 mt-1.5 text-[11px] text-[#527061]">
                    <span>Satisfied: {feedbackCounts.satisfied}</span>
                    <span>Partial: {feedbackCounts.partial}</span>
                    <span>Not satisfied: {feedbackCounts.notSatisfied}</span>
                  </div>
                </div>

                <div className="grid grid-cols-4 gap-1.5 pt-1">
                  {(["CRITICAL", "HIGH", "MEDIUM", "LOW"] as PriorityLevel[]).map((prio) => (
                    <div
                      key={prio}
                      className="rounded-lg bg-[#f4f9f6] border border-[#cde4d8] px-2 py-1.5 text-center"
                    >
                      <div className="text-[10px] font-bold text-[#527061]">{prio}</div>
                      <div className="text-sm font-bold text-[#102a1e]">{priorityCounts[prio]}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* Feature 1: Interactive 16-Taluka Heatmap Grid */}
          <section className="bg-white rounded-2xl border border-[#cde4d8] p-5 shadow-sm space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-bold text-base text-[#102a1e] flex items-center gap-2">
                <MapPin className="w-4 h-4 text-[#143d2b]" />
                16-Taluka Heatmap Grid (Click to Filter)
              </h2>
              {talukaFilter !== "ALL" && (
                <button
                  type="button"
                  onClick={() => {
                    setTalukaFilter("ALL");
                    setPage(1);
                  }}
                  className="text-xs font-semibold text-[#143d2b] underline"
                >
                  Clear Taluka ({talukaFilter})
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {talukaGrid.map((cell) => {
                const ratio = cell.total / maxTalukaTotal;
                const isSelected = talukaFilter === cell.taluka;
                const heatCls = isSelected
                  ? "bg-[#143d2b] text-white border-[#143d2b]"
                  : cell.highRiskCount > 0 || ratio >= 0.7
                    ? "bg-rose-50 border-rose-300 text-rose-950 hover:border-rose-500"
                    : ratio >= 0.4
                      ? "bg-amber-50 border-amber-300 text-amber-950 hover:border-amber-500"
                      : cell.total > 0
                        ? "bg-[#e8f5ee] border-[#b6dbc7] text-[#102a1e] hover:border-[#143d2b]"
                        : "bg-[#f8fbf9] border-[#e2efe8] text-[#527061]";
                return (
                  <button
                    key={cell.taluka}
                    type="button"
                    onClick={() => {
                      setTalukaFilter((prev) => (prev === cell.taluka ? "ALL" : cell.taluka));
                      setPage(1);
                    }}
                    className={`rounded-xl border p-2.5 text-left transition ${heatCls}`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-bold truncate">{cell.taluka}</span>
                      <span className="text-xs font-extrabold">{cell.total}</span>
                    </div>
                    <div className={`text-[10px] mt-0.5 ${isSelected ? "text-[#cde4d8]" : "opacity-80"}`}>
                      Open {cell.openCount} • Risk {cell.highRiskCount}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        </div>

        {/* Feature 3: Live "Test This Department's AI Agent" Mini-Simulator */}
        <section className="bg-white rounded-2xl border border-[#cde4d8] p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-bold text-base text-[#102a1e] flex items-center gap-2">
                <Bot className="w-4 h-4 text-[#143d2b]" />
                Test {department.department_id} AI Triage Agent (Live Multilingual Preview)
              </h2>
              <p className="text-xs text-[#527061]">
                Try Marathi, Hindi, or English complaints to inspect live categorization, Policy Gate, RAG evidence, and incident clustering.
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {samples.map((s) => (
                <button
                  key={s.label}
                  type="button"
                  onClick={() => {
                    setAiInput(s.text);
                    setAiLang(s.lang);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-[#e8f5ee] hover:bg-[#d8ede1] text-[#143d2b] border border-[#cde4d8] text-[11px] font-semibold"
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          <form onSubmit={runLiveAiTest} className="grid grid-cols-1 lg:grid-cols-[1fr_auto] gap-3 items-start">
            <div className="space-y-2">
              <textarea
                rows={2}
                value={aiInput}
                onChange={(e) => setAiInput(e.target.value)}
                placeholder="Type a complaint in Marathi, Hindi, or English..."
                className="w-full rounded-xl border border-[#cde4d8] bg-[#f4f9f6] px-3 py-2 text-xs text-[#102a1e]"
              />
            </div>
            <div className="flex gap-2">
              <select
                value={aiLang}
                onChange={(e) => setAiLang(e.target.value as "en" | "hi" | "mr")}
                className="rounded-xl border border-[#cde4d8] bg-[#f4f9f6] px-2.5 py-2 text-xs font-semibold"
              >
                <option value="mr">मराठी (MR)</option>
                <option value="hi">हिन्दी (HI)</option>
                <option value="en">English (EN)</option>
              </select>
              <button
                type="submit"
                disabled={aiLoading}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#143d2b] hover:bg-[#1b4d36] text-white text-xs font-semibold disabled:opacity-50"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {aiLoading ? "Analyzing..." : "Run 6-Agent Check"}
              </button>
            </div>
          </form>

          {aiError && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-800">
              {aiError}
            </div>
          )}

          {aiPreview && (
            <div className="rounded-xl bg-[#f4f9f6] border border-[#cde4d8] p-4 grid grid-cols-1 lg:grid-cols-3 gap-4 text-xs">
              <div className="space-y-1.5">
                <div className="font-bold text-[#102a1e]">1. Routed Category &amp; Policy Gate</div>
                <div>
                  <span className="font-mono font-bold text-[#143d2b]">{aiPreview.category.category_id}</span>{" "}
                  • {aiPreview.category.subcategory}
                </div>
                <div className="text-[#2f4f3f]">
                  Target: <strong>{aiPreview.department.department_id}</strong> ({aiPreview.department.department_name})
                </div>
                <div className="text-[#2f4f3f]">
                  Location: {aiPreview.locality || "Pending"}, {aiPreview.taluka || "Pending"} • Confidence:{" "}
                  <strong>{Math.round(aiPreview.confidence * 100)}%</strong>
                </div>
                <div className="flex flex-wrap gap-1 pt-1">
                  <PriorityBadge priority={aiPreview.priority} />
                  {aiPreview.policyFlags.map((flag) => (
                    <PolicyFlagBadge key={flag} flag={flag} />
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="font-bold text-[#102a1e]">2. Cluster &amp; Completeness</div>
                <div className="text-[#2f4f3f]">
                  Completeness: <strong>{aiPreview.completenessStatus}</strong>
                </div>
                <div className="text-[#2f4f3f]">
                  Cluster Match:{" "}
                  <strong>
                    {aiPreview.matchedIncident
                      ? `${aiPreview.matchedIncident.incident_id} (${aiPreview.matchedIncident.complaint_count} linked)`
                      : aiPreview.incidentMatchStatus}
                  </strong>
                </div>
                <div className="text-[11px] text-[#527061]">{aiPreview.policyRationale}</div>
              </div>

              <div className="space-y-1.5">
                <div className="font-bold text-[#102a1e]">3. Top RAG Evidence</div>
                {aiPreview.similarCases.slice(0, 2).map((sc) => (
                  <div key={sc.grievance_id} className="bg-white rounded-lg border border-[#cde4d8] p-2">
                    <div className="font-semibold text-[#143d2b]">
                      {sc.grievance_id} • {Math.round(sc.similarityScore * 100)}% match ({sc.status})
                    </div>
                    <div className="text-[11px] text-[#527061] line-clamp-1">{sc.complaint_text}</div>
                  </div>
                ))}
                <Link
                  href="/citizen?tab=submit"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#143d2b] hover:underline pt-1"
                >
                  Open Full Citizen Submit Form →
                </Link>
              </div>
            </div>
          )}
        </section>

        {/* Feature 4 + Feature 5: Proactive SLA Early-Warning Radar & Expandable Incident Clusters */}
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
          {/* Feature 4: Proactive SLA Radar */}
          <section className="bg-white rounded-2xl border border-[#cde4d8] p-5 shadow-sm space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-bold text-base text-[#102a1e] flex items-center gap-2">
                <Clock className="w-4 h-4 text-rose-700" />
                Pre-Emptive SLA Early-Warning Radar
              </h2>
              <span className="px-2.5 py-0.5 rounded-full bg-rose-50 text-rose-800 border border-rose-200 text-xs font-bold">
                Top {slaWatchlist.length} Watchlist
              </span>
            </div>

            {slaWatchlist.length > 0 ? (
              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                {slaWatchlist.map((item) => (
                  <div
                    key={item.grievance_id}
                    className="p-3 rounded-xl bg-[#f4f9f6] border border-[#cde4d8] flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono font-bold text-[#143d2b]">{item.grievance_id}</span>
                        <PriorityBadge priority={item.priority} />
                        {item.overdueBy > 0 ? (
                          <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 font-bold text-[10px]">
                            Overdue +{item.overdueBy}d (SLA {item.sla_days}d)
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 font-bold text-[10px]">
                            {item.sla_risk_level} RISK ({Math.round(item.sla_risk_score * 100)}%)
                          </span>
                        )}
                      </div>
                      <div className="text-[#102a1e] font-medium mt-1 truncate">{item.subcategory}</div>
                      <div className="text-[11px] text-[#527061]">
                        {item.taluka} / {item.locality}
                      </div>
                    </div>
                    <Link
                      href={`/staff?dept=${department.department_id}&id=${item.grievance_id}`}
                      className="px-2.5 py-1.5 rounded-lg bg-[#143d2b] hover:bg-[#1b4d36] text-white font-semibold shrink-0"
                    >
                      Escalate / Act
                    </Link>
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-900 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                No open tickets currently flagged on the SLA early-warning radar.
              </div>
            )}
          </section>

          {/* Feature 5: Expandable Cluster Drill-Down */}
          <section className="bg-white rounded-2xl border border-[#cde4d8] p-5 shadow-sm space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-bold text-base text-[#102a1e] flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-700" />
                Root Incident Clusters — Drill-Down ({incidents.length})
              </h2>
              {clusterFilter && (
                <button
                  type="button"
                  onClick={() => {
                    setClusterFilter(null);
                    setPage(1);
                  }}
                  className="text-xs font-semibold text-[#143d2b] underline"
                >
                  Clear Cluster ({clusterFilter})
                </button>
              )}
            </div>

            {incidents.length > 0 ? (
              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                {incidents.slice(0, 10).map((inc) => {
                  const isOpen = expandedIncidentId === inc.incident_id;
                  const linked = grievances.filter((g) => g.incident_id === inc.incident_id);
                  return (
                    <div
                      key={inc.incident_id}
                      className="rounded-xl bg-[#f4f9f6] border border-[#cde4d8] p-3 text-xs space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => setExpandedIncidentId(isOpen ? null : inc.incident_id)}
                          className="text-left flex-1 flex items-center gap-1.5 font-bold text-[#102a1e]"
                        >
                          {isOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                          <span>
                            {inc.incident_id} • {inc.title}
                          </span>
                        </button>
                        <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 font-bold shrink-0">
                          {inc.complaint_count} linked
                        </span>
                      </div>

                      {isOpen && (
                        <div className="pt-2 border-t border-[#cde4d8] space-y-2">
                          <div className="text-[11px] text-[#527061]">
                            Zero silent drops: every linked citizen keeps an individual tracking ID.
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {linked.map((lg) => (
                              <Link
                                key={lg.grievance_id}
                                href={`/citizen?tab=track&id=${lg.grievance_id}`}
                                className="px-2 py-1 rounded-lg bg-white border border-[#cde4d8] font-mono text-[11px] text-[#143d2b] hover:bg-[#e8f5ee]"
                              >
                                {lg.grievance_id} ({lg.status})
                              </Link>
                            ))}
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setClusterFilter((prev) =>
                                prev === inc.incident_id ? null : inc.incident_id
                              );
                              setPage(1);
                            }}
                            className="px-2.5 py-1 rounded-lg bg-[#143d2b] text-white text-[11px] font-semibold"
                          >
                            {clusterFilter === inc.incident_id
                              ? "Showing Cluster in Queue"
                              : "Filter Queue by This Cluster"}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-[#527061]">No grouped incident clusters currently recorded in this department.</p>
            )}
          </section>
        </div>

        {/* Category Master Source of Truth */}
        <section className="bg-white rounded-2xl border border-[#cde4d8] p-5 shadow-sm space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-bold text-base text-[#102a1e] flex items-center gap-2">
              <Layers className="w-4 h-4 text-[#143d2b]" />
              Category Master Rules ({categories.length} Categories)
            </h2>
            <span className="text-xs text-[#527061]">Source of Truth from categories.csv</span>
          </div>

          {categories.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-[#cde4d8] text-[#527061] uppercase text-[11px]">
                    <th className="py-2 pr-3">ID</th>
                    <th className="py-2 pr-3">Category / Subcategory</th>
                    <th className="py-2 pr-3">Default Assignee</th>
                    <th className="py-2 pr-3">SLA</th>
                    <th className="py-2 pr-3">Priority</th>
                    <th className="py-2 pr-3">Safety &amp; Policy</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e2efe8]">
                  {categories.map((c) => (
                    <tr key={c.category_id}>
                      <td className="py-2.5 pr-3 font-mono font-bold text-[#143d2b]">{c.category_id}</td>
                      <td className="py-2.5 pr-3">
                        <div className="font-semibold text-[#102a1e]">{c.subcategory}</div>
                        <div className="text-[#527061]">{c.category}</div>
                      </td>
                      <td className="py-2.5 pr-3 text-[#2f4f3f]">{c.default_assignee}</td>
                      <td className="py-2.5 pr-3 font-bold text-[#102a1e]">{c.sla_days}d</td>
                      <td className="py-2.5 pr-3">
                        <PriorityBadge priority={c.default_priority} />
                      </td>
                      <td className="py-2.5 pr-3 space-y-1">
                        <div className="flex flex-wrap gap-1">
                          {c.sensitive && <PolicyFlagBadge flag="SENSITIVE_MANDATORY_HUMAN_REVIEW" />}
                          {c.identity_hiding && <PolicyFlagBadge flag="IDENTITY_PROTECTED" />}
                          {!c.auto_resolution_allowed && <PolicyFlagBadge flag="NO_AUTO_CLOSE" />}
                        </div>
                        <div className="text-[11px] text-[#527061]">{c.policy_note}</div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="rounded-xl bg-amber-50 border border-amber-200 p-4 text-xs text-amber-950 space-y-2">
              <div className="font-semibold">
                Specialized Confidential Routing Note ({department.department_id})
              </div>
              <p>
                In the Category Master sheet, confidential women-safety and child-protection grievances route directly to dedicated statutory cells.
                Explore their live department pages below:
              </p>
              <div className="flex flex-wrap gap-2">
                {relatedCells.map((cell) => (
                  <Link
                    key={cell.department_id}
                    href={`/departments/${cell.department_id}`}
                    className="px-3 py-1.5 rounded-lg bg-white border border-amber-300 font-semibold text-[#143d2b] hover:bg-[#e8f5ee]"
                  >
                    {cell.department_id} • {cell.department_name} →
                  </Link>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Feature 6: Live Department Execution Feed (Work Orders & Notifications) */}
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
          <section className="bg-white rounded-2xl border border-[#cde4d8] p-5 shadow-sm space-y-3">
            <h2 className="font-bold text-base text-[#102a1e] flex items-center gap-2">
              <Wrench className="w-4 h-4 text-[#143d2b]" />
              Autonomous Work Orders ({workOrders.length})
            </h2>
            {workOrders.length > 0 ? (
              <div className="space-y-2 max-h-56 overflow-y-auto pr-1 text-xs">
                {workOrders.map((wo) => (
                  <div key={wo.work_order_id} className="p-2.5 rounded-xl bg-[#f4f9f6] border border-[#cde4d8]">
                    <div className="flex justify-between gap-2">
                      <strong className="font-mono text-[#143d2b]">{wo.work_order_id}</strong>
                      <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                        {wo.status}
                      </span>
                    </div>
                    <div className="text-[#102a1e] mt-0.5">{wo.title}</div>
                    <div className="text-[11px] text-[#527061]">
                      Ticket: {wo.grievance_id} • Actor: {wo.actor}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-[#527061]">
                No runtime mock work orders generated yet for {department.department_id}. Submit a complaint or dispatch from Staff Workbench to trigger <code>{department.mock_webhook_id}</code>.
              </p>
            )}
          </section>

          <section className="bg-white rounded-2xl border border-[#cde4d8] p-5 shadow-sm space-y-3">
            <h2 className="font-bold text-base text-[#102a1e] flex items-center gap-2">
              <Bell className="w-4 h-4 text-[#143d2b]" />
              Department Notifications Log ({notifications.length})
            </h2>
            {notifications.length > 0 ? (
              <div className="space-y-2 max-h-56 overflow-y-auto pr-1 text-xs">
                {notifications.map((ntf) => (
                  <div key={ntf.notification_id} className="p-2.5 rounded-xl bg-[#f4f9f6] border border-[#cde4d8]">
                    <div className="flex justify-between gap-2">
                      <strong className="font-mono text-[#143d2b]">{ntf.notification_id}</strong>
                      <span className="text-[10px] text-[#527061]">{ntf.channel}</span>
                    </div>
                    <div className="text-[#102a1e] mt-0.5">{ntf.message}</div>
                    <div className="text-[11px] text-[#527061]">
                      Ticket: {ntf.grievance_id} • To: {ntf.recipient_demo}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-[#527061]">
                No runtime notifications dispatched yet for {department.department_id}.
              </p>
            )}
          </section>
        </div>

        {/* Grievance Queue Table */}
        <section className="bg-white rounded-2xl border border-[#cde4d8] p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-bold text-base text-[#102a1e]">
              Department Grievance Queue ({filteredGrievances.length} matching)
            </h2>
            <span className="text-xs text-[#527061] flex items-center gap-1">
              <Lock className="w-3.5 h-3.5" />
              Identity-hiding enforced on protected cases
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
            <div className="relative lg:col-span-2">
              <Search className="w-4 h-4 text-[#527061] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search GRV ID, description, locality..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-[#cde4d8] bg-[#f4f9f6] text-xs"
              />
            </div>

            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2 rounded-xl border border-[#cde4d8] bg-[#f4f9f6] text-xs"
            >
              <option value="ALL">All Statuses</option>
              <option value="Submitted">Submitted</option>
              <option value="Under Operator Review">Under Operator Review</option>
              <option value="Forwarded to Officer">Forwarded to Officer</option>
              <option value="In Progress">In Progress</option>
              <option value="Grievance Officer Review">Grievance Officer Review</option>
              <option value="Resolved">Resolved</option>
              <option value="Closed">Closed</option>
            </select>

            <select
              value={priorityFilter}
              onChange={(e) => {
                setPriorityFilter(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2 rounded-xl border border-[#cde4d8] bg-[#f4f9f6] text-xs"
            >
              <option value="ALL">All Priorities</option>
              <option value="CRITICAL">CRITICAL</option>
              <option value="HIGH">HIGH</option>
              <option value="MEDIUM">MEDIUM</option>
              <option value="LOW">LOW</option>
            </select>

            <select
              value={talukaFilter}
              onChange={(e) => {
                setTalukaFilter(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2 rounded-xl border border-[#cde4d8] bg-[#f4f9f6] text-xs"
            >
              <option value="ALL">All Talukas</option>
              {talukas.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap gap-2">
            {(["ALL", "SENSITIVE", "STANDARD"] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => {
                  setSensitiveFilter(f);
                  setPage(1);
                }}
                className={`px-3 py-1 rounded-full text-xs font-semibold border transition ${
                  sensitiveFilter === f
                    ? "bg-[#143d2b] text-white border-[#143d2b]"
                    : "bg-[#f4f9f6] text-[#2f4f3f] border-[#cde4d8]"
                }`}
              >
                {f === "ALL" ? "All Sensitivity" : f === "SENSITIVE" ? "Sensitive Only" : "Standard Only"}
              </button>
            ))}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-[#cde4d8] text-[#527061] uppercase text-[11px]">
                  <th className="py-2 pr-3">ID &amp; Date</th>
                  <th className="py-2 pr-3">Complaint &amp; Subcategory</th>
                  <th className="py-2 pr-3">Location</th>
                  <th className="py-2 pr-3">Status &amp; SLA</th>
                  <th className="py-2 pr-3">Priority &amp; Flags</th>
                  <th className="py-2 pr-3">Connected Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e2efe8]">
                {pagedGrievances.length > 0 ? (
                  pagedGrievances.map((g) => (
                    <tr key={g.grievance_id} className="hover:bg-[#f4f9f6]">
                      <td className="py-3 pr-3 whitespace-nowrap">
                        <div className="font-mono font-bold text-[#143d2b]">{g.grievance_id}</div>
                        <div className="text-[11px] text-[#527061]">{g.submission_date}</div>
                      </td>
                      <td className="py-3 pr-3 max-w-md">
                        <div className="text-[#102a1e]">{g.complaint_text}</div>
                        <div className="text-[11px] text-[#527061] mt-0.5">
                          {g.category_id} • {g.subcategory}
                          {g.incident_id ? ` • Cluster ${g.incident_id}` : ""}
                        </div>
                      </td>
                      <td className="py-3 pr-3 whitespace-nowrap text-[#2f4f3f]">
                        <div>{g.broad_location_taluka}</div>
                        <div className="text-[11px] text-[#527061]">{g.broad_location_locality}</div>
                      </td>
                      <td className="py-3 pr-3 space-y-1">
                        <StatusBadge status={g.status} />
                        <div className="text-[11px] text-[#527061]">SLA: {g.sla_days}d</div>
                      </td>
                      <td className="py-3 pr-3 space-y-1">
                        <PriorityBadge priority={g.priority} />
                        {g.sensitive && (
                          <div className="inline-flex items-center gap-1 text-[10px] font-bold text-rose-800 bg-rose-50 border border-rose-200 px-1.5 py-0.5 rounded">
                            <ShieldAlert className="w-3 h-3" />
                            Sensitive
                          </div>
                        )}
                      </td>
                      <td className="py-3 pr-3 whitespace-nowrap">
                        <div className="flex flex-col gap-1.5">
                          <Link
                            href={`/citizen?tab=track&id=${g.grievance_id}`}
                            className="px-2.5 py-1 rounded-lg bg-[#e8f5ee] hover:bg-[#d8ede1] text-[#143d2b] font-semibold text-center"
                          >
                            Track Case
                          </Link>
                          <Link
                            href={`/staff?dept=${department.department_id}&id=${g.grievance_id}`}
                            className="px-2.5 py-1 rounded-lg bg-[#143d2b] hover:bg-[#1b4d36] text-white font-semibold text-center"
                          >
                            Work in Staff
                          </Link>
                        </div>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-[#527061]">
                      No grievances match the current filters for {department.department_id}.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-between pt-2 border-t border-[#e2efe8] text-xs">
              <span className="text-[#527061]">
                Page {page} of {totalPages}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1.5 rounded-lg border border-[#cde4d8] disabled:opacity-40"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="px-3 py-1.5 rounded-lg border border-[#cde4d8] disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
