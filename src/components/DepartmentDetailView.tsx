"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Bell,
  Bot,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Layers,
  Lock,
  MapPin,
  Printer,
  Search,
  ShieldAlert,
  Sparkles,
  Wrench,
  X,
} from "lucide-react";
import { PolicyFlagBadge, PriorityBadge, StatusBadge } from "@/components/Badges";
import {
  DepartmentIcon,
  getDepartmentHealthStatus,
  getDepartmentTheme,
} from "@/components/DepartmentIcon";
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

type AiTab = "overview" | "queue" | "ai" | "policy";
type QuickQueuePill = "ALL" | "OPEN" | "SLA_RISK" | "SENSITIVE" | "RESOLVED";
type CitizenUiLang = "en" | "hi" | "mr";

const TALUKA_ZONES: Array<{ zone: string; talukas: string[] }> = [
  { zone: "Northern & Tribal Belt", talukas: ["Kinwat", "Mahur", "Himayatnagar", "Hadgaon"] },
  { zone: "Central & Godavari Corridor", talukas: ["Ardhapur", "Nanded", "Mudkhed", "Bhokar", "Umri"] },
  {
    zone: "Western & Southern Talukas",
    talukas: ["Loha", "Kandhar", "Naigaon", "Dharmabad", "Biloli", "Mukhed", "Degloor"],
  },
];

const SIMPLE_UI_COPY: Record<
  CitizenUiLang,
  {
    guideTitle: string;
    switchToAi: string;
    step1Title: string;
    step1Desc: string;
    step2Title: string;
    step2Desc: string;
    step3Title: string;
    step3Desc: string;
    totalCases: string;
    openQueue: string;
    resolvedClosed: string;
    avgTurnaround: string;
    servicesHeading: string;
    fileForCategory: string;
  }
> = {
  en: {
    guideTitle: "How This Department Works (3 Simple Steps)",
    switchToAi: "Switch to Full AI View (Charts, Zonal Map & Live AI Tester) →",
    step1Title: "1. Pick Service & Check SLA",
    step1Desc: "Choose the matching service below and click File Complaint to pre-fill your form.",
    step2Title: "2. Submit in EN / HI / MR",
    step2Desc: "Describe by text or voice — AI verifies Taluka, priority, and safety rules.",
    step3Title: "3. Track Your Grievance ID",
    step3Desc: "Click any complaint row below for Quick View or press Track for live updates.",
    totalCases: "Total Cases",
    openQueue: "Open Queue",
    resolvedClosed: "Resolved / Closed",
    avgTurnaround: "Avg Turnaround",
    servicesHeading: "Services Covered",
    fileForCategory: "File Complaint →",
  },
  hi: {
    guideTitle: "यह विभाग कैसे काम करता है (3 आसान चरण)",
    switchToAi: "फुल AI व्यू खोलें (चार्ट, तालुका मैप और लाइव AI टेस्टर) →",
    step1Title: "1. सेवा और SLA दिन देखें",
    step1Desc: "नीचे संबंधित सेवा चुनें और प्री-फिल्ड शिकायत दर्ज करने के लिए क्लिक करें।",
    step2Title: "2. हिंदी / मराठी / अंग्रेजी में भेजें",
    step2Desc: "बोलकर या लिखकर शिकायत दर्ज करें — AI तालुका, प्राथमिकता और सुरक्षा जांचता है।",
    step3Title: "3. शिकायत ID ट्रैक करें",
    step3Desc: "नीचे किसी भी शिकायत पर क्लिक कर तुरंत स्थिति देखें या Track दबाएं।",
    totalCases: "कुल शिकायतें",
    openQueue: "खुली कतार",
    resolvedClosed: "सुलझाई गई",
    avgTurnaround: "औसत समय",
    servicesHeading: "विभाग की प्रमुख सेवाएं",
    fileForCategory: "शिकायत दर्ज करें →",
  },
  mr: {
    guideTitle: "हा विभाग कसा काम करतो (३ सोपे टप्पे)",
    switchToAi: "फुल AI व्ह्यू पहा (चार्ट, तालुका नकाशा आणि AI टेस्टर) →",
    step1Title: "१. सेवा व SLA दिवस तपासा",
    step1Desc: "खालील योग्य सेवा निवडा आणि थेट तक्रार नोंदवण्यासाठी बटण दाबा.",
    step2Title: "२. मराठी / हिंदी / इंग्रजीमध्ये पाठवा",
    step2Desc: "आवाज किंवा मजकुरात तक्रार द्या — AI तालुका, प्राधान्य व सुरक्षा नियम तपासते.",
    step3Title: "३. तक्रार क्रमांक ट्रॅक करा",
    step3Desc: "खालील कोणत्याही तक्रारीवर क्लिक करून प्रगती तपासा किंवा Track दाबा.",
    totalCases: "एकूण तक्रारी",
    openQueue: "प्रलंबित तक्रारी",
    resolvedClosed: "निकाली काढलेल्या",
    avgTurnaround: "सरासरी कालावधी",
    servicesHeading: "विभागाअंतर्गत सेवा",
    fileForCategory: "तक्रार नोंदवा →",
  },
};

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

function getTimelineStage(status: string): number {
  if (status === "Resolved" || status === "Closed") return 4;
  if (status === "In Progress" || status === "Grievance Officer Review") return 3;
  if (status === "Under Operator Review" || status === "Forwarded to Officer") return 2;
  return 1;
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

  const router = useRouter();
  const searchParams = useSearchParams();
  const initialViewParam = searchParams.get("view") === "ai" ? "ai" : "simple";
  const tabQuery = searchParams.get("tab");
  const initialAiTab: AiTab =
    tabQuery === "queue" || tabQuery === "ai" || tabQuery === "policy" ? tabQuery : "overview";

  const [viewMode, setViewMode] = useState<"simple" | "ai">(initialViewParam);
  const [aiTab, setAiTab] = useState<AiTab>(initialAiTab);
  const [citizenLang, setCitizenLang] = useState<CitizenUiLang>("en");
  const [drawerTicket, setDrawerTicket] = useState<GrievanceRecord | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  const [quickPill, setQuickPill] = useState<QuickQueuePill>("ALL");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [priorityFilter, setPriorityFilter] = useState("ALL");
  const [talukaFilter, setTalukaFilter] = useState("ALL");
  const [clusterFilter, setClusterFilter] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const pageSize = 15;

  const [expandedIncidentId, setExpandedIncidentId] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (viewMode === "ai") {
      params.set("view", "ai");
      params.set("tab", aiTab);
    } else {
      params.delete("view");
      params.delete("tab");
    }
    const qs = params.toString();
    const nextUrl = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
    window.history.replaceState(null, "", nextUrl);
  }, [viewMode, aiTab]);

  useEffect(() => {
    if (!drawerTicket) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") setDrawerTicket(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [drawerTicket]);

  const samples = useMemo(
    () => buildDepartmentSamples(department, categories),
    [department, categories]
  );
  const [aiInput, setAiInput] = useState(samples[0]?.text ?? "");
  const [aiLang, setAiLang] = useState<"en" | "hi" | "mr">(samples[0]?.lang ?? "en");
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiPreview, setAiPreview] = useState<TriagePreviewResult | null>(null);

  const currentDeptIdx = useMemo(
    () => allDepartments.findIndex((d) => d.department_id === department.department_id),
    [allDepartments, department.department_id]
  );
  const prevDept = currentDeptIdx > 0 ? allDepartments[currentDeptIdx - 1] : null;
  const nextDept =
    currentDeptIdx >= 0 && currentDeptIdx < allDepartments.length - 1
      ? allDepartments[currentDeptIdx + 1]
      : null;

  const statuses = useMemo(
    () => Array.from(new Set(grievances.map((g) => g.status))).sort(),
    [grievances]
  );

  const talukas = useMemo(
    () => Array.from(new Set(grievances.map((g) => g.broad_location_taluka))).sort(),
    [grievances]
  );

  const pillCounts = useMemo(
    () => ({
      ALL: grievances.length,
      OPEN: grievances.filter((g) => !["Resolved", "Closed"].includes(g.status)).length,
      SLA_RISK: grievances.filter(
        (g) => !["Resolved", "Closed"].includes(g.status) && g.sla_risk_level === "HIGH"
      ).length,
      SENSITIVE: grievances.filter((g) => g.sensitive).length,
      RESOLVED: grievances.filter((g) => ["Resolved", "Closed"].includes(g.status)).length,
    }),
    [grievances]
  );

  const filteredGrievances = useMemo(() => {
    const q = search.trim().toLowerCase();
    return grievances.filter((g) => {
      if (quickPill === "OPEN" && ["Resolved", "Closed"].includes(g.status)) return false;
      if (
        quickPill === "SLA_RISK" &&
        (["Resolved", "Closed"].includes(g.status) || g.sla_risk_level !== "HIGH")
      ) {
        return false;
      }
      if (quickPill === "SENSITIVE" && !g.sensitive) return false;
      if (quickPill === "RESOLVED" && !["Resolved", "Closed"].includes(g.status)) return false;

      if (statusFilter !== "ALL" && g.status !== statusFilter) return false;
      if (priorityFilter !== "ALL" && g.priority !== priorityFilter) return false;
      if (talukaFilter !== "ALL" && g.broad_location_taluka !== talukaFilter) return false;
      if (clusterFilter && g.incident_id !== clusterFilter) return false;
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
  }, [grievances, quickPill, search, statusFilter, priorityFilter, talukaFilter, clusterFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredGrievances.length / pageSize));
  const pagedGrievances = filteredGrievances.slice((page - 1) * pageSize, page * pageSize);

  const totalFeedback =
    feedbackCounts.satisfied + feedbackCounts.partial + feedbackCounts.notSatisfied || 1;
  const satisfiedPct = Math.round((feedbackCounts.satisfied / totalFeedback) * 100);

  const ringRadius = 36;
  const ringCirc = 2 * Math.PI * ringRadius;
  const slaOffset = ringCirc - (Math.min(100, metrics.slaCompliancePct) / 100) * ringCirc;
  const maxTalukaTotal = Math.max(1, ...talukaGrid.map((t) => t.total));

  const healthStatus = getDepartmentHealthStatus(
    metrics.highSlaRiskCount,
    metrics.sensitiveCount > 0,
    metrics.slaCompliancePct
  );
  const deptTheme = getDepartmentTheme(department.department_id);
  const resolvedTotalSafe = metrics.resolvedCount || 1;
  const humanSplitPct = Math.round((metrics.humanResolvedCount / resolvedTotalSafe) * 100);
  const uiCopy = SIMPLE_UI_COPY[citizenLang];

  function copyTicketTrackingLink(grievanceId: string) {
    const url = `${window.location.origin}/citizen?tab=track&id=${encodeURIComponent(grievanceId)}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 1800);
  }

  function handleExportCsv() {
    const headers = [
      "grievance_id",
      "submission_date",
      "category_id",
      "subcategory",
      "taluka",
      "locality",
      "status",
      "priority",
      "sla_days",
      "sensitive",
    ];
    const escapeCell = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const lines = [
      headers.join(","),
      ...filteredGrievances.map((g) =>
        [
          g.grievance_id,
          g.submission_date,
          g.category_id,
          g.subcategory,
          g.broad_location_taluka,
          g.broad_location_locality,
          g.status,
          g.priority,
          g.sla_days,
          g.sensitive,
        ]
          .map(escapeCell)
          .join(",")
      ),
    ];
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${department.department_id}-grievances.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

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

  const queueSection = (
    <section className="bg-white rounded-2xl border border-[#cde4d8] p-5 shadow-sm space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-bold text-base text-[#102a1e]">
            Department Grievance Queue ({filteredGrievances.length} matching)
          </h2>
          <p className="text-xs text-[#527061]">
            Click any row or <strong>Quick View</strong> to inspect complaint timeline and actions.
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs text-[#527061] flex items-center gap-1">
            <Lock className="w-3.5 h-3.5" />
            Identity-hiding enforced
          </span>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#f4f9f6] hover:bg-[#e8f5ee] border border-[#cde4d8] text-xs font-semibold text-[#143d2b]"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      {/* Quick Filter Pills */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            { id: "ALL", label: `All (${pillCounts.ALL})` },
            { id: "OPEN", label: `Open (${pillCounts.OPEN})` },
            { id: "SLA_RISK", label: `High SLA Risk (${pillCounts.SLA_RISK})` },
            { id: "SENSITIVE", label: `Sensitive (${pillCounts.SENSITIVE})` },
            { id: "RESOLVED", label: `Resolved (${pillCounts.RESOLVED})` },
          ] as const
        ).map((pill) => (
          <button
            key={pill.id}
            type="button"
            onClick={() => {
              setQuickPill(pill.id);
              setPage(1);
            }}
            className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition ${
              quickPill === pill.id
                ? "bg-[#143d2b] text-white border-[#143d2b]"
                : "bg-[#f4f9f6] text-[#2f4f3f] border-[#cde4d8] hover:bg-[#e8f5ee]"
            }`}
          >
            {pill.label}
          </button>
        ))}
        {talukaFilter !== "ALL" && (
          <button
            type="button"
            onClick={() => {
              setTalukaFilter("ALL");
              setPage(1);
            }}
            className="px-3 py-1.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-900 border border-amber-300"
          >
            Taluka: {talukaFilter} ×
          </button>
        )}
        {clusterFilter && (
          <button
            type="button"
            onClick={() => {
              setClusterFilter(null);
              setPage(1);
            }}
            className="px-3 py-1.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-900 border border-amber-300"
          >
            Cluster: {clusterFilter} ×
          </button>
        )}
      </div>

      {/* Search & Dropdowns */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
        <div className="relative sm:col-span-2">
          <Search className="w-4 h-4 text-[#527061] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search GRV ID, complaint text, or locality..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-[#cde4d8] bg-[#f4f9f6] text-xs"
          />
        </div>

        <select
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2 rounded-xl border border-[#cde4d8] bg-[#f4f9f6] text-xs"
        >
          <option value="ALL">All Statuses</option>
          {statuses.map((st) => (
            <option key={st} value={st}>
              {st}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by priority"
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
          aria-label="Filter by taluka"
          value={talukaFilter}
          onChange={(e) => {
            setTalukaFilter(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2 rounded-xl border border-[#cde4d8] bg-[#f4f9f6] text-xs"
        >
          <option value="ALL">All 16 Talukas</option>
          {talukas.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-xs text-left">
          <thead>
            <tr className="border-b border-[#cde4d8] text-[#527061] uppercase text-[11px]">
              <th className="py-2.5 pr-3">Grievance</th>
              <th className="py-2.5 pr-3">Description &amp; Category</th>
              <th className="py-2.5 pr-3">Location</th>
              <th className="py-2.5 pr-3">Status &amp; SLA</th>
              <th className="py-2.5 pr-3">Priority</th>
              <th className="py-2.5 pr-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#e2efe8]">
            {pagedGrievances.length > 0 ? (
              pagedGrievances.map((g) => {
                const isUrgentRow =
                  !["Resolved", "Closed"].includes(g.status) &&
                  (g.priority === "CRITICAL" || g.sla_risk_level === "HIGH");
                return (
                  <tr
                    key={g.grievance_id}
                    onClick={() => setDrawerTicket(g)}
                    className={`hover:bg-[#f4f9f6] cursor-pointer transition ${
                      isUrgentRow ? "border-l-4 border-l-rose-500 bg-rose-50/20" : ""
                    }`}
                  >
                    <td className="py-3 pr-3 pl-2 whitespace-nowrap">
                      <div className="font-mono font-bold text-[#143d2b]">{g.grievance_id}</div>
                      <div className="text-[11px] text-[#527061]">{g.submission_date}</div>
                    </td>
                  <td className="py-3 pr-3 max-w-md">
                    <div className="text-[#102a1e] line-clamp-2">{g.complaint_text}</div>
                    <div className="text-[11px] text-[#527061] mt-0.5">
                      {g.category_id} • {g.subcategory}
                      {g.incident_id ? ` • ${g.incident_id}` : ""}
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
                  <td
                    className="py-3 pr-3 whitespace-nowrap text-right"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setDrawerTicket(g)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#e8f5ee] hover:bg-[#d8ede1] text-[#143d2b] font-semibold"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Quick View
                      </button>
                      <Link
                        href={`/citizen?tab=track&id=${g.grievance_id}`}
                        className="px-2.5 py-1.5 rounded-lg bg-[#143d2b] hover:bg-[#1b4d36] text-white font-semibold"
                      >
                        Track
                      </Link>
                    </div>
                  </td>
                </tr>
                );
              })
            ) : (
              <tr>
                <td colSpan={6} className="py-8 text-center text-[#527061]">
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
  );

  return (
    <>
      <main className="max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 flex-1 space-y-5 min-w-0">
        {/* Top Bar: Back + Clean Department Switcher + Lang & View Toggle */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-wrap">
            <Link
              href="/departments"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-[#dcebe2] text-xs font-semibold text-[#143d2b] hover:bg-[#eef6f1] transition"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              All 20
            </Link>

            <div className="inline-flex items-center rounded-xl border border-[#dcebe2] bg-white shadow-[0_1px_2px_rgba(16,42,30,0.03)]">
              <Link
                href={prevDept ? `/departments/${prevDept.department_id}` : "#"}
                aria-disabled={!prevDept}
                title={prevDept ? `${prevDept.department_id} — ${prevDept.department_name}` : "First department"}
                className={`p-1.5 border-r border-[#edf4f0] transition ${
                  prevDept ? "text-[#143d2b] hover:bg-[#eef6f1]" : "text-[#a4b8ad] pointer-events-none"
                }`}
              >
                <ChevronLeft className="w-4 h-4" />
              </Link>
              <select
                aria-label="Switch department"
                value={department.department_id}
                onChange={(e) => {
                  router.push(`/departments/${e.target.value}`);
                }}
                className="bg-transparent px-2.5 py-1.5 text-xs font-semibold text-[#102a1e] focus:outline-none max-w-[230px] sm:max-w-[300px]"
              >
                {allDepartments.map((d) => (
                  <option key={d.department_id} value={d.department_id}>
                    {d.department_id} — {d.department_name}
                  </option>
                ))}
              </select>
              <Link
                href={nextDept ? `/departments/${nextDept.department_id}` : "#"}
                aria-disabled={!nextDept}
                title={nextDept ? `${nextDept.department_id} — ${nextDept.department_name}` : "Last department"}
                className={`p-1.5 border-l border-[#edf4f0] transition ${
                  nextDept ? "text-[#143d2b] hover:bg-[#eef6f1]" : "text-[#a4b8ad] pointer-events-none"
                }`}
              >
                <ChevronRight className="w-4 h-4" />
              </Link>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {viewMode === "simple" && (
              <div
                className="inline-flex rounded-xl bg-white p-1 border border-[#dcebe2] shadow-[0_1px_2px_rgba(16,42,30,0.03)]"
                role="group"
                aria-label="Citizen view language"
              >
                {(
                  [
                    { id: "en", label: "EN" },
                    { id: "hi", label: "हिं" },
                    { id: "mr", label: "मर" },
                  ] as const
                ).map((l) => (
                  <button
                    key={l.id}
                    type="button"
                    onClick={() => setCitizenLang(l.id)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition ${
                      citizenLang === l.id
                        ? "bg-[#143d2b] text-white"
                        : "text-[#2f4f3f] hover:bg-[#e8f5ee]"
                    }`}
                  >
                    {l.label}
                  </button>
                ))}
              </div>
            )}

            <div
              className="inline-flex rounded-xl bg-white p-1 border border-[#dcebe2] shadow-[0_1px_2px_rgba(16,42,30,0.03)]"
              role="group"
              aria-label="Page view mode"
            >
              <button
                type="button"
                onClick={() => setViewMode("simple")}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                  viewMode === "simple"
                    ? "bg-[#143d2b] text-white"
                    : "text-[#2f4f3f] hover:bg-[#e8f5ee]"
                }`}
              >
                Simple View (Citizen)
              </button>
              <button
                type="button"
                onClick={() => setViewMode("ai")}
                className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                  viewMode === "ai"
                    ? "bg-[#143d2b] text-white"
                    : "text-[#2f4f3f] hover:bg-[#e8f5ee]"
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                Full AI View (Judge / Officer)
              </button>
            </div>
          </div>
        </div>

        {/* Clean Executive Hero Department Card */}
        <section className="bg-white rounded-2xl border border-[#dcebe2] p-5 sm:p-6 shadow-[0_1px_3px_rgba(16,42,30,0.04)] space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-4 max-w-2xl">
              <div
                className={`w-12 h-12 rounded-2xl border flex items-center justify-center shrink-0 ${deptTheme.iconBox}`}
              >
                <DepartmentIcon id={department.department_id} className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2 py-0.5 rounded-md text-xs font-bold bg-[#f4f9f6] text-[#143d2b] border border-[#dcebe2] font-mono">
                    {department.department_id}
                  </span>
                  <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${healthStatus.cls}`}>
                    {healthStatus.label}
                  </span>
                </div>
                <h1 className="text-2xl sm:text-3xl font-bold text-[#102a1e] tracking-tight">
                  {department.department_name}
                </h1>
                <p className="text-sm text-[#4a6658]">{department.service_scope}</p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <Link
                href={`/citizen?tab=submit&dept=${department.department_id}`}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#143d2b] hover:bg-[#1b4d36] text-white text-xs font-semibold shadow-sm transition"
              >
                <FileText className="w-3.5 h-3.5" />
                Submit Complaint
              </Link>
              <Link
                href={`/staff?dept=${department.department_id}`}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#f4f9f6] hover:bg-[#e8f5ee] text-[#143d2b] border border-[#dcebe2] text-xs font-semibold transition"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Staff Workbench
              </Link>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 pt-3 border-t border-[#edf4f0] text-xs text-[#4a6658] tabular-nums">
            <span>
              Coverage: <strong className="text-[#102a1e]">{department.jurisdiction_type} (16 Talukas)</strong>
            </span>
            <span>
              Covered Services: <strong className="text-[#102a1e]">{categories.length}</strong>
            </span>
            <span>
              SLA Met: <strong className="text-[#143d2b]">{metrics.slaCompliancePct}%</strong>
            </span>
            {metrics.sensitiveCount > 0 && (
              <span className="text-purple-800 font-semibold">
                • {metrics.sensitiveCount} Sensitive (100% Human Review)
              </span>
            )}
          </div>
        </section>

        {/* SIMPLE VIEW (CLEAN CITIZEN MODE) */}
        {viewMode === "simple" && (
          <>
            {/* Compact 1-Row Quick Guide Strip */}
            <section className="rounded-xl bg-[#eef6f1] border border-[#d6e8dd] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[#2f4f3f]">
                <span className="font-bold text-[#143d2b]">{uiCopy.step1Title}</span>
                <span className="hidden sm:inline text-[#8fb39f]">•</span>
                <span className="font-bold text-[#143d2b]">{uiCopy.step2Title}</span>
                <span className="hidden sm:inline text-[#8fb39f]">•</span>
                <span className="font-bold text-[#143d2b]">{uiCopy.step3Title}</span>
              </div>
              <button
                type="button"
                onClick={() => setViewMode("ai")}
                className="inline-flex items-center gap-1 text-xs font-bold text-[#143d2b] hover:underline"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {uiCopy.switchToAi}
              </button>
            </section>

            <section className="grid grid-cols-2 sm:grid-cols-4 gap-3 tabular-nums">
              <div className="bg-white rounded-2xl border border-[#dcebe2] p-4 shadow-[0_1px_2px_rgba(16,42,30,0.03)]">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#527061]">
                  <span className="w-2 h-2 rounded-full bg-[#143d2b]" />
                  {uiCopy.totalCases}
                </div>
                <div className="text-2xl font-bold text-[#102a1e] mt-1">{metrics.total}</div>
              </div>
              <div className="bg-white rounded-2xl border border-[#dcebe2] p-4 shadow-[0_1px_2px_rgba(16,42,30,0.03)]">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#527061]">
                  <span className="w-2 h-2 rounded-full bg-amber-500" />
                  {uiCopy.openQueue}
                </div>
                <div className="text-2xl font-bold text-amber-700 mt-1">{metrics.openCount}</div>
              </div>
              <div className="bg-white rounded-2xl border border-[#dcebe2] p-4 shadow-[0_1px_2px_rgba(16,42,30,0.03)]">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#527061]">
                  <span className="w-2 h-2 rounded-full bg-emerald-600" />
                  {uiCopy.resolvedClosed}
                </div>
                <div className="text-2xl font-bold text-emerald-700 mt-1">{metrics.resolvedCount}</div>
              </div>
              <div className="bg-white rounded-2xl border border-[#dcebe2] p-4 shadow-[0_1px_2px_rgba(16,42,30,0.03)]">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#527061]">
                  <span className="w-2 h-2 rounded-full bg-sky-600" />
                  {uiCopy.avgTurnaround}
                </div>
                <div className="text-2xl font-bold text-[#102a1e] mt-1">{metrics.avgResolutionDays}d</div>
              </div>
            </section>

            <section className="bg-white rounded-2xl border border-[#dcebe2] p-5 shadow-[0_1px_3px_rgba(16,42,30,0.04)] space-y-3">
              <h2 className="font-bold text-base text-[#102a1e]">
                {uiCopy.servicesHeading} — {department.department_name}
              </h2>
              {categories.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                  {categories.map((c) => (
                    <div
                      key={c.category_id}
                      className="rounded-xl bg-[#f7faf8] border border-[#dcebe2] hover:border-[#143d2b]/50 hover:shadow-sm transition p-3.5 flex flex-col justify-between gap-2.5"
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded-md bg-white border border-[#dcebe2] text-[#143d2b]">
                            {c.category_id}
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 font-semibold text-emerald-800 shrink-0 tabular-nums">
                            {c.sla_days}d SLA
                          </span>
                        </div>
                        <div className="font-bold text-sm text-[#102a1e]">{c.subcategory}</div>
                        <div className="text-[#527061]">{c.category}</div>
                        {c.sensitive && (
                          <div className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-800 bg-rose-50 border border-rose-200 px-2 py-0.5 rounded">
                            <ShieldAlert className="w-3 h-3" />
                            Confidential Human Review Protected
                          </div>
                        )}
                      </div>
                      <Link
                        href={`/citizen?tab=submit&dept=${department.department_id}&category=${c.category_id}`}
                        className="inline-flex items-center justify-center px-3 py-2 rounded-lg bg-[#e8f5ee] hover:bg-[#143d2b] text-[#143d2b] hover:text-white font-semibold transition text-center"
                      >
                        {uiCopy.fileForCategory}
                      </Link>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="rounded-xl bg-amber-50 border border-amber-200 p-4 text-xs text-amber-950 space-y-2">
                  <div className="font-semibold">
                    Confidential women &amp; child safety requests are handled by these specialized units:
                  </div>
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

            {queueSection}
          </>
        )}

        {/* FULL AI VIEW (4 EXECUTIVE TABS FOR JUDGES & OFFICERS) */}
        {viewMode === "ai" && (
          <>
            {/* 6 Executive KPIs */}
            <section className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3 tabular-nums">
              <div className="bg-white rounded-2xl border border-[#dcebe2] p-4 shadow-[0_1px_2px_rgba(16,42,30,0.03)]">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#527061]">
                  <span className="w-2 h-2 rounded-full bg-[#143d2b]" />
                  Total Cases
                </div>
                <div className="text-2xl font-bold text-[#102a1e] mt-1">{metrics.total}</div>
                <div className="text-[11px] text-[#527061]">Active + History</div>
              </div>
              <div className="bg-white rounded-2xl border border-[#dcebe2] p-4 shadow-[0_1px_2px_rgba(16,42,30,0.03)]">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#527061]">
                  <span className="w-2 h-2 rounded-full bg-amber-500" />
                  Open Queue
                </div>
                <div className="text-2xl font-bold text-amber-700 mt-1">{metrics.openCount}</div>
                <div className="text-[11px] text-[#527061]">Awaiting action</div>
              </div>
              <div className="bg-white rounded-2xl border border-[#dcebe2] p-4 shadow-[0_1px_2px_rgba(16,42,30,0.03)] space-y-1.5">
                <div>
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#527061]">
                    <span className="w-2 h-2 rounded-full bg-emerald-600" />
                    Resolved / Closed
                  </div>
                  <div className="text-2xl font-bold text-emerald-700 mt-1">{metrics.resolvedCount}</div>
                </div>
                <div className="h-1.5 rounded-full bg-[#e8f5ee] overflow-hidden flex">
                  <div className="bg-emerald-600" style={{ width: `${humanSplitPct}%` }} />
                  <div className="bg-sky-500" style={{ width: `${100 - humanSplitPct}%` }} />
                </div>
                <div className="text-[10px] text-[#527061]">
                  Human: {metrics.humanResolvedCount} • AI: {metrics.aiAutoClosedCount}
                </div>
              </div>
              <div className="bg-white rounded-2xl border border-[#dcebe2] p-4 shadow-[0_1px_2px_rgba(16,42,30,0.03)]">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#527061]">
                  <span className="w-2 h-2 rounded-full bg-sky-600" />
                  Avg Turnaround
                </div>
                <div className="text-2xl font-bold text-[#102a1e] mt-1">{metrics.avgResolutionDays}d</div>
                <div className="text-[11px] text-[#527061]">SLA Met: {metrics.slaCompliancePct}%</div>
              </div>
              <div className="bg-white rounded-2xl border border-[#dcebe2] p-4 shadow-[0_1px_2px_rgba(16,42,30,0.03)]">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#527061]">
                  <span className="w-2 h-2 rounded-full bg-rose-500" />
                  High SLA Risk
                </div>
                <div className="text-2xl font-bold text-rose-700 mt-1">{metrics.highSlaRiskCount}</div>
                <div className="text-[11px] text-[#527061]">Early-warning alerts</div>
              </div>
              <div className="bg-white rounded-2xl border border-[#dcebe2] p-4 shadow-[0_1px_2px_rgba(16,42,30,0.03)]">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#527061]">
                  <span className="w-2 h-2 rounded-full bg-purple-500" />
                  Sensitive Cases
                </div>
                <div className="text-2xl font-bold text-purple-800 mt-1">{metrics.sensitiveCount}</div>
                <div className="text-[11px] text-[#527061]">100% Human Review</div>
              </div>
            </section>

            {/* 4 Clean Workspace Tabs */}
            <div className="bg-white rounded-2xl border border-[#cde4d8] p-1.5 shadow-sm flex flex-wrap gap-1.5">
              {(
                [
                  { id: "overview", label: "1. Overview & Taluka Heatmap" },
                  { id: "queue", label: `2. Grievance Queue (${filteredGrievances.length})` },
                  { id: "ai", label: `3. AI Triage & Clusters (${incidents.length})` },
                  { id: "policy", label: `4. Policy & Activity (${categories.length})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setAiTab(tab.id)}
                  className={`flex-1 min-w-[160px] px-3.5 py-2.5 rounded-xl text-xs font-bold transition ${
                    aiTab === tab.id
                      ? "bg-[#143d2b] text-white shadow-sm"
                      : "text-[#2f4f3f] hover:bg-[#e8f5ee]"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* TAB 1: OVERVIEW & HEATMAP */}
            {aiTab === "overview" && (
              <div className="space-y-5">
                <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
                  <section className="bg-white rounded-2xl border border-[#cde4d8] p-5 shadow-sm space-y-4">
                    <div className="flex items-center justify-between">
                      <h2 className="font-bold text-base text-[#102a1e] flex items-center gap-2">
                        <Activity className="w-4 h-4 text-[#143d2b]" />
                        SLA Health &amp; Citizen Sentiment
                      </h2>
                      <span className="text-xs font-semibold text-emerald-800 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200">
                        {metrics.sensitiveAutoClosedCount} Sensitive Auto-Closed
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-6">
                      <div className="relative w-24 h-24 shrink-0">
                        <svg className="w-24 h-24 -rotate-90" viewBox="0 0 96 96">
                          <circle cx="48" cy="48" r={ringRadius} fill="none" stroke="#e2efe8" strokeWidth="10" />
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
                          <span className="text-base font-bold text-[#102a1e]">{metrics.slaCompliancePct}%</span>
                          <span className="text-[10px] text-[#527061]">SLA Met</span>
                        </div>
                      </div>

                      <div className="flex-1 min-w-[200px] space-y-2.5 text-xs">
                        <div>
                          <div className="flex justify-between mb-1">
                            <span className="font-semibold text-[#2f4f3f]">Citizen Verification Sentiment</span>
                            <span className="text-[#527061]">{satisfiedPct}% fully satisfied</span>
                          </div>
                          <div className="h-2.5 rounded-full bg-[#e8f5ee] overflow-hidden flex">
                            <div
                              className="bg-emerald-600"
                              style={{ width: `${(feedbackCounts.satisfied / totalFeedback) * 100}%` }}
                            />
                            <div
                              className="bg-amber-400"
                              style={{ width: `${(feedbackCounts.partial / totalFeedback) * 100}%` }}
                            />
                            <div
                              className="bg-rose-500"
                              style={{ width: `${(feedbackCounts.notSatisfied / totalFeedback) * 100}%` }}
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

                  <section className="bg-white rounded-2xl border border-[#cde4d8] p-5 shadow-sm space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h2 className="font-bold text-base text-[#102a1e] flex items-center gap-2">
                          <MapPin className="w-4 h-4 text-[#143d2b]" />
                          Nanded 16-Taluka Zonal Map (Click to Inspect)
                        </h2>
                        <div className="flex flex-wrap items-center gap-2 text-[10px] text-[#527061] mt-1">
                          <span className="inline-flex items-center gap-1">
                            <span className="w-2 h-2 rounded-full bg-rose-500" /> SLA Risk / High Load
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <span className="w-2 h-2 rounded-full bg-amber-500" /> Moderate Load
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <span className="w-2 h-2 rounded-full bg-emerald-600" /> Normal
                          </span>
                        </div>
                      </div>
                      {talukaFilter !== "ALL" && (
                        <button
                          type="button"
                          onClick={() => setTalukaFilter("ALL")}
                          className="text-xs font-semibold text-[#143d2b] underline"
                        >
                          Clear ({talukaFilter})
                        </button>
                      )}
                    </div>

                    <div className="space-y-3">
                      {TALUKA_ZONES.map((belt) => {
                        const zoneCells = belt.talukas
                          .map((tName) => talukaGrid.find((c) => c.taluka === tName))
                          .filter((c): c is NonNullable<typeof c> => Boolean(c));
                        const zoneOpen = zoneCells.reduce((sum, c) => sum + c.openCount, 0);
                        const zoneTotal = zoneCells.reduce((sum, c) => sum + c.total, 0);
                        return (
                          <div key={belt.zone} className="space-y-1.5">
                            <div className="flex items-center justify-between text-[11px] font-bold text-[#527061] uppercase tracking-wide tabular-nums">
                              <span>{belt.zone}</span>
                              <span className="px-2 py-0.5 rounded-full bg-[#f4f9f6] border border-[#cde4d8] text-[#143d2b] text-[10px]">
                                {zoneOpen} open / {zoneTotal} total
                              </span>
                            </div>
                            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                              {zoneCells.map((cell) => {
                                const ratio = cell.total / maxTalukaTotal;
                                const isSelected = talukaFilter === cell.taluka;
                                const heatCls = isSelected
                                  ? "bg-[#143d2b] text-white border-[#143d2b] shadow-sm"
                                  : cell.highRiskCount > 0 || ratio >= 0.7
                                    ? "bg-rose-50 border-rose-300 text-rose-950 hover:border-rose-500 hover:shadow-sm"
                                    : ratio >= 0.4
                                      ? "bg-amber-50 border-amber-300 text-amber-950 hover:border-amber-500 hover:shadow-sm"
                                      : cell.total > 0
                                        ? "bg-[#e8f5ee] border-[#b6dbc7] text-[#102a1e] hover:border-[#143d2b] hover:shadow-sm"
                                        : "bg-[#f8fbf9] border-[#e2efe8] text-[#527061]";
                                return (
                                  <button
                                    key={cell.taluka}
                                    type="button"
                                    onClick={() => {
                                      setTalukaFilter(cell.taluka);
                                      setPage(1);
                                      setAiTab("queue");
                                    }}
                                    className={`rounded-xl border p-2 text-left transition tabular-nums ${heatCls}`}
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
                          </div>
                        );
                      })}
                    </div>
                  </section>
                </div>

                {/* Pre-Emptive SLA Radar */}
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
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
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
                                  Overdue +{item.overdueBy}d
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 font-bold text-[10px]">
                                  {item.sla_risk_level} ({Math.round(item.sla_risk_score * 100)}%)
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
                            Escalate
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
              </div>
            )}

            {/* TAB 2: GRIEVANCE QUEUE */}
            {aiTab === "queue" && queueSection}

            {/* TAB 3: AI TRIAGE & CLUSTERS */}
            {aiTab === "ai" && (
              <div className="space-y-5">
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
                    <textarea
                      rows={2}
                      value={aiInput}
                      onChange={(e) => setAiInput(e.target.value)}
                      placeholder="Type a complaint in Marathi, Hindi, or English..."
                      className="w-full rounded-xl border border-[#cde4d8] bg-[#f4f9f6] px-3 py-2 text-xs text-[#102a1e]"
                    />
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

                <section className="bg-white rounded-2xl border border-[#cde4d8] p-5 shadow-sm space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-bold text-base text-[#102a1e] flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 text-amber-700" />
                      Root Incident Clusters — Drill-Down ({incidents.length})
                    </h2>
                  </div>

                  {incidents.length > 0 ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {incidents.map((inc) => {
                        const isOpen = expandedIncidentId === inc.incident_id;
                        const linked = grievances.filter((g) => g.incident_id === inc.incident_id);
                        return (
                          <div
                            key={inc.incident_id}
                            className="rounded-xl bg-[#f4f9f6] border border-[#cde4d8] p-3.5 text-xs space-y-2"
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
                                    setClusterFilter(inc.incident_id);
                                    setPage(1);
                                    setAiTab("queue");
                                  }}
                                  className="px-2.5 py-1 rounded-lg bg-[#143d2b] text-white text-[11px] font-semibold"
                                >
                                  Open Cluster in Queue →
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
            )}

            {/* TAB 4: POLICY & ACTIVITY */}
            {aiTab === "policy" && (
              <div className="space-y-5">
                <section className="bg-white rounded-2xl border border-[#dcebe2] p-4 shadow-[0_1px_2px_rgba(16,42,30,0.03)] flex flex-wrap items-center gap-3 text-xs text-[#2f4f3f]">
                  <span className="font-bold text-[#102a1e]">Routing Channel:</span>
                  <span className="px-2.5 py-1 rounded-lg bg-[#f4f9f6] border border-[#dcebe2]">
                    Webhook: <code className="font-semibold">{department.mock_webhook_id}</code>
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-[#f4f9f6] border border-[#dcebe2]">
                    Demo Email: <code className="font-semibold">{department.contact_email_demo}</code>
                  </span>
                </section>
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
                        Confidential women-safety and child-protection grievances route directly to dedicated statutory cells:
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

                <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
                  <section className="bg-white rounded-2xl border border-[#cde4d8] p-5 shadow-sm space-y-3">
                    <h2 className="font-bold text-base text-[#102a1e] flex items-center gap-2">
                      <Wrench className="w-4 h-4 text-[#143d2b]" />
                      Autonomous Work Orders ({workOrders.length})
                    </h2>
                    {workOrders.length > 0 ? (
                      <div className="space-y-2 max-h-60 overflow-y-auto pr-1 text-xs">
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
                        No runtime mock work orders generated yet for {department.department_id}.
                      </p>
                    )}
                  </section>

                  <section className="bg-white rounded-2xl border border-[#cde4d8] p-5 shadow-sm space-y-3">
                    <h2 className="font-bold text-base text-[#102a1e] flex items-center gap-2">
                      <Bell className="w-4 h-4 text-[#143d2b]" />
                      Department Notifications Log ({notifications.length})
                    </h2>
                    {notifications.length > 0 ? (
                      <div className="space-y-2 max-h-60 overflow-y-auto pr-1 text-xs">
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
              </div>
            )}
          </>
        )}
      </main>

      {/* Slide-Over Case Quick-Preview Drawer */}
      {drawerTicket && (() => {
        const ticketWorkOrders = workOrders.filter(
          (wo) => wo.grievance_id === drawerTicket.grievance_id
        );
        const ticketNotifications = notifications.filter(
          (ntf) => ntf.grievance_id === drawerTicket.grievance_id
        );
        const stage = getTimelineStage(drawerTicket.status);
        const stepLabels = ["Submitted", "Review", "In Progress", "Resolved"];

        return (
          <div
            className="fixed inset-0 z-50 bg-[#0b1f16]/40 backdrop-blur-[1px] flex justify-end"
            onClick={() => setDrawerTicket(null)}
          >
            <aside
              className="w-full max-w-lg bg-white h-full shadow-2xl border-l border-[#dcebe2] flex flex-col"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Sticky Drawer Header */}
              <div className="px-5 py-4 border-b border-[#edf4f0] flex items-start justify-between gap-3 shrink-0 bg-white">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-mono font-bold text-[#143d2b]">
                      {drawerTicket.grievance_id}
                    </span>
                    <StatusBadge status={drawerTicket.status} />
                    <PriorityBadge priority={drawerTicket.priority} />
                  </div>
                  <h3 className="text-base font-bold text-[#102a1e] mt-1">
                    {drawerTicket.subcategory}
                  </h3>
                  <div className="text-xs text-[#527061]">
                    {drawerTicket.broad_location_taluka} • {drawerTicket.broad_location_locality}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setDrawerTicket(null)}
                  className="p-1.5 rounded-lg bg-[#f4f9f6] hover:bg-[#e8f5ee] text-[#102a1e] shrink-0"
                  aria-label="Close drawer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Scrollable Drawer Body */}
              <div className="flex-1 overflow-y-auto p-5 space-y-4">
                {(drawerTicket.sensitive || drawerTicket.identity_hiding) && (
                  <div className="flex flex-wrap gap-1.5">
                    {drawerTicket.sensitive && (
                      <PolicyFlagBadge flag="SENSITIVE_MANDATORY_HUMAN_REVIEW" />
                    )}
                    {drawerTicket.identity_hiding && (
                      <PolicyFlagBadge flag="IDENTITY_PROTECTED" />
                    )}
                  </div>
                )}

                {/* Aligned 4-Step Progress Stepper */}
                <div className="rounded-xl bg-[#f7faf8] border border-[#dcebe2] p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#527061]">
                      Case Progress
                    </span>
                    <span className="text-[11px] font-bold text-[#143d2b] tabular-nums">
                      Stage {stage} / 4
                    </span>
                  </div>
                  <div className="flex items-start justify-between gap-1">
                    {stepLabels.map((step, idx) => {
                      const reached = idx + 1 <= stage;
                      return (
                        <React.Fragment key={step}>
                          <div className="flex flex-col items-center gap-1 min-w-0 shrink-0 w-16 text-center">
                            <span
                              className={`w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold border ${
                                reached
                                  ? "bg-[#143d2b] text-white border-[#143d2b]"
                                  : "bg-white text-[#527061] border-[#cde4d8]"
                              }`}
                            >
                              {reached ? <Check className="w-3 h-3" /> : idx + 1}
                            </span>
                            <span
                              className={`text-[10px] font-semibold whitespace-nowrap ${
                                reached ? "text-[#102a1e]" : "text-[#527061]"
                              }`}
                            >
                              {step}
                            </span>
                          </div>
                          {idx < 3 && (
                            <div
                              className={`h-0.5 flex-1 mt-3 rounded-full ${
                                idx + 1 < stage ? "bg-[#143d2b]" : "bg-[#cde4d8]"
                              }`}
                            />
                          )}
                        </React.Fragment>
                      );
                    })}
                  </div>
                </div>

                {/* Complaint & Resolution Text Data */}
                <div className="rounded-xl border border-[#dcebe2] overflow-hidden text-xs">
                  <div className="bg-[#f7faf8] px-3.5 py-2 border-b border-[#edf4f0] font-bold text-[#102a1e]">
                    Complaint &amp; AI Summary
                  </div>
                  <div className="p-3.5 space-y-2.5 bg-white">
                    <p className="text-[#102a1e] leading-relaxed">{drawerTicket.complaint_text}</p>
                    {drawerTicket.ai_summary && (
                      <div className="pt-2 border-t border-[#edf4f0] text-[11px] text-[#4a6658]">
                        <span className="font-semibold text-[#143d2b]">AI Summary:</span>{" "}
                        {drawerTicket.ai_summary}
                      </div>
                    )}
                    {drawerTicket.resolution_text && (
                      <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-2.5 text-emerald-950">
                        <div className="font-bold text-[11px] mb-0.5">Resolution Note</div>
                        {drawerTicket.resolution_text}
                      </div>
                    )}
                  </div>
                </div>

                {/* Structured Case & Work Data Table */}
                <div className="rounded-xl border border-[#dcebe2] overflow-hidden text-xs tabular-nums">
                  <div className="bg-[#f7faf8] px-3.5 py-2 border-b border-[#edf4f0] font-bold text-[#102a1e] flex items-center justify-between">
                    <span>Case &amp; Work Data</span>
                    <span className="font-mono text-[10px] text-[#527061]">
                      {drawerTicket.category_id} • {drawerTicket.language.toUpperCase()}
                    </span>
                  </div>
                  <dl className="divide-y divide-[#edf4f0] bg-white">
                    <div className="grid grid-cols-[130px_1fr] px-3.5 py-2 gap-2">
                      <dt className="text-[#527061]">Submitted / Closed</dt>
                      <dd className="font-semibold text-[#102a1e] text-right">
                        {drawerTicket.submission_date} → {drawerTicket.resolution_date || "Open"}
                      </dd>
                    </div>
                    <div className="grid grid-cols-[130px_1fr] px-3.5 py-2 gap-2">
                      <dt className="text-[#527061]">Target SLA &amp; Risk</dt>
                      <dd className="font-semibold text-[#102a1e] text-right">
                        {drawerTicket.sla_days} day(s) • {drawerTicket.sla_risk_level} (
                        {Math.round(drawerTicket.sla_risk_score * 100)}%)
                      </dd>
                    </div>
                    <div className="grid grid-cols-[130px_1fr] px-3.5 py-2 gap-2">
                      <dt className="text-[#527061]">Routing &amp; Team</dt>
                      <dd className="font-semibold text-[#102a1e] text-right">
                        {drawerTicket.assigned_team || drawerTicket.routing_mode}
                      </dd>
                    </div>
                    <div className="grid grid-cols-[130px_1fr] px-3.5 py-2 gap-2">
                      <dt className="text-[#527061]">Resolution Actor</dt>
                      <dd className="font-semibold text-[#102a1e] text-right">
                        {drawerTicket.resolution_actor}
                        {drawerTicket.ai_auto_closed ? " (AI Auto-Closed)" : ""}
                      </dd>
                    </div>
                    <div className="grid grid-cols-[130px_1fr] px-3.5 py-2 gap-2">
                      <dt className="text-[#527061]">AI Confidence</dt>
                      <dd className="font-semibold text-[#143d2b] text-right">
                        {Math.round(drawerTicket.ai_confidence * 100)}% ({drawerTicket.completeness_status})
                      </dd>
                    </div>
                    <div className="grid grid-cols-[130px_1fr] px-3.5 py-2 gap-2">
                      <dt className="text-[#527061]">Cluster Link</dt>
                      <dd className="font-semibold text-[#102a1e] text-right">
                        {drawerTicket.incident_id
                          ? `${drawerTicket.incident_id} (${drawerTicket.incident_match_status})`
                          : "Standalone"}
                      </dd>
                    </div>
                    <div className="grid grid-cols-[130px_1fr] px-3.5 py-2 gap-2">
                      <dt className="text-[#527061]">Citizen Feedback</dt>
                      <dd
                        className={`font-semibold text-right ${
                          drawerTicket.citizen_feedback === "Not satisfied"
                            ? "text-rose-700"
                            : drawerTicket.citizen_feedback === "Satisfied"
                              ? "text-emerald-700"
                              : "text-[#102a1e]"
                        }`}
                      >
                        {drawerTicket.citizen_feedback}
                        {drawerTicket.reopen_count > 0 ? ` • Reopened ${drawerTicket.reopen_count}x` : ""}
                      </dd>
                    </div>
                  </dl>
                </div>

                {/* Linked Work Orders & Dispatch Activity */}
                {(ticketWorkOrders.length > 0 || ticketNotifications.length > 0 || drawerTicket.sla_risk_factors.length > 0) && (
                  <div className="rounded-xl border border-[#dcebe2] overflow-hidden text-xs">
                    <div className="bg-[#f7faf8] px-3.5 py-2 border-b border-[#edf4f0] font-bold text-[#102a1e]">
                      Work Queue &amp; Risk Signals
                    </div>
                    <div className="p-3.5 space-y-2 bg-white">
                      {drawerTicket.sla_risk_factors.length > 0 && (
                        <div className="text-[11px] text-[#4a6658]">
                          <span className="font-semibold text-[#102a1e]">SLA Factors:</span>{" "}
                          {drawerTicket.sla_risk_factors.join(", ")}
                        </div>
                      )}
                      {ticketWorkOrders.map((wo) => (
                        <div key={wo.work_order_id} className="rounded-lg bg-[#f7faf8] border border-[#dcebe2] p-2">
                          <div className="flex justify-between font-mono text-[11px] font-bold text-[#143d2b]">
                            <span>{wo.work_order_id}</span>
                            <span>{wo.status}</span>
                          </div>
                          <div className="text-[#102a1e] mt-0.5">{wo.title}</div>
                        </div>
                      ))}
                      {ticketNotifications.map((ntf) => (
                        <div key={ntf.notification_id} className="rounded-lg bg-[#f7faf8] border border-[#dcebe2] p-2">
                          <div className="flex justify-between text-[11px] text-[#527061]">
                            <span className="font-mono font-bold text-[#143d2b]">{ntf.notification_id}</span>
                            <span>{ntf.channel}</span>
                          </div>
                          <div className="text-[#102a1e] mt-0.5">{ntf.message}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Sticky Action Footer */}
              <div className="p-4 border-t border-[#edf4f0] bg-white shrink-0 space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => copyTicketTrackingLink(drawerTicket.grievance_id)}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#f4f9f6] hover:bg-[#e8f5ee] text-[#143d2b] border border-[#dcebe2] text-xs font-semibold"
                  >
                    {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedLink ? "Link Copied" : "Copy Track Link"}
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#f4f9f6] hover:bg-[#e8f5ee] text-[#143d2b] border border-[#dcebe2] text-xs font-semibold"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    Print Brief
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <Link
                    href={`/citizen?tab=track&id=${drawerTicket.grievance_id}`}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-[#e8f5ee] hover:bg-[#d8ede1] text-[#143d2b] border border-[#dcebe2] text-xs font-semibold"
                  >
                    Citizen Tracker
                  </Link>
                  <Link
                    href={`/staff?dept=${department.department_id}&id=${drawerTicket.grievance_id}`}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-[#143d2b] hover:bg-[#1b4d36] text-white text-xs font-semibold"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Staff Workbench
                  </Link>
                </div>
              </div>
            </aside>
          </div>
        );
      })()}
    </>
  );
}
