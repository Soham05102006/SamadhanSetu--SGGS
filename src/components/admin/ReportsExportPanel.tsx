"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Download, FileSpreadsheet, FileText, Printer, RefreshCw } from "lucide-react";
import { useAdminContext } from "@/components/admin/AdminContext";
import { EmptyStateCard } from "@/components/ui/DesignSystem";
import type { ReportType } from "@/lib/reports-service";

const REPORT_TYPES: Array<{ id: ReportType; label: string; desc: string }> = [
  {
    id: "complaints",
    label: "Complaint Register",
    desc: "Filtered grievance register with PII-safe identifiers, SLA deadlines, and department routing.",
  },
  {
    id: "officers",
    label: "Officer Workload & SLA",
    desc: "Active and deactivated officer caseloads, resolution counts, and SLA breach tallies.",
  },
  {
    id: "departments",
    label: "Department Summary",
    desc: "Department-wise intake, open backlog, average resolution time, and SLA compliance.",
  },
  {
    id: "regional",
    label: "Regional (Taluka)",
    desc: "Taluka distribution of complaints, high-risk cases, resolved volume, and SLA compliance.",
  },
  {
    id: "sla",
    label: "SLA Compliance & Breaches",
    desc: "Open/at-risk SLA compliance audit with remaining/elapsed days vs configured target SLA.",
  },
];

const STATUS_OPTIONS = [
  "ALL",
  "Submitted",
  "Under Review",
  "In Progress",
  "Needs Info",
  "Assigned",
  "Escalated",
  "Resolved",
  "Closed",
  "Disputed",
  "Reopened",
];

interface ReportPreviewPayload {
  ok: true;
  reportType: ReportType;
  title: string;
  headers: string[];
  rows: Array<Array<string | number>>;
  totalRows: number;
}

export function ReportsExportPanel() {
  const { session, departments, talukas, showToast } = useAdminContext();
  const [reportType, setReportType] = useState<ReportType>("complaints");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [status, setStatus] = useState("ALL");
  const [departmentId, setDepartmentId] = useState("ALL");
  const [taluka, setTaluka] = useState("ALL");
  const [priority, setPriority] = useState("ALL");

  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<ReportPreviewPayload | null>(null);

  const buildQueryString = useCallback(
    (format: "json" | "csv" | "xlsx" | "pdf") => {
      const params = new URLSearchParams({
        reportType,
        format,
        status,
        departmentId,
        taluka,
        priority,
      });
      if (dateFrom) params.set("dateFrom", dateFrom);
      if (dateTo) params.set("dateTo", dateTo);
      return params.toString();
    },
    [reportType, dateFrom, dateTo, status, departmentId, taluka, priority]
  );

  const loadPreview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/reports?${buildQueryString("json")}`);
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Unable to generate report preview.");
        setPreview(null);
      } else {
        setPreview(json as ReportPreviewPayload);
      }
    } catch {
      setError("Network error while loading report preview.");
    } finally {
      setLoading(false);
    }
  }, [buildQueryString]);

  useEffect(() => {
    if (session?.role === "ADMIN") {
      void loadPreview();
    }
  }, [session?.role, loadPreview]);

  async function handleExport(format: "csv" | "xlsx" | "pdf") {
    setDownloading(format);
    try {
      const res = await fetch(`/api/admin/reports?${buildQueryString(format)}`);
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        showToast("err", (errJson as { error?: string }).error || `Export failed (${res.status})`);
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `samadhansetu-${reportType}-report.${format}`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      showToast("ok", `Exported ${reportType} report as ${format.toUpperCase()} (audited).`);
    } catch {
      showToast("err", "Network error exporting report file.");
    } finally {
      setDownloading(null);
    }
  }

  return (
    <div className="space-y-5">
      <div className="bg-white rounded-lg border border-[#E2E8F0] p-5 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#142B49] flex items-center gap-2">
            <FileText className="w-5 h-5 text-[#2563EB]" />
            Reports &amp; Export Center
          </h1>
          <p className="text-xs text-[#64748B] mt-1">
            Generate PII-protected operational reports from live PostgreSQL records and export to CSV, Excel (.xlsx), or PDF.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={downloading !== null || loading}
            onClick={() => void handleExport("csv")}
            className="h-9 inline-flex items-center gap-1.5 px-3.5 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] text-xs font-semibold text-[#142B49] cursor-pointer disabled:opacity-60"
          >
            <Download className="w-3.5 h-3.5 text-[#2563EB]" />
            {downloading === "csv" ? "Exporting..." : "Export CSV"}
          </button>
          <button
            type="button"
            disabled={downloading !== null || loading}
            onClick={() => void handleExport("xlsx")}
            className="h-9 inline-flex items-center gap-1.5 px-3.5 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] text-xs font-semibold text-[#142B49] cursor-pointer disabled:opacity-60"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-[#0D9488]" />
            {downloading === "xlsx" ? "Exporting..." : "Export Excel (.xlsx)"}
          </button>
          <button
            type="button"
            disabled={downloading !== null || loading}
            onClick={() => void handleExport("pdf")}
            className="h-9 inline-flex items-center gap-1.5 px-3.5 rounded-lg bg-[#142B49] hover:bg-[#1D3B63] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
          >
            <FileText className="w-3.5 h-3.5" />
            {downloading === "pdf" ? "Exporting..." : "Export PDF"}
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="h-9 inline-flex items-center gap-1.5 px-3 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] text-xs font-semibold text-[#475569] cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Print
          </button>
        </div>
      </div>

      {/* Report Type Selector */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        {REPORT_TYPES.map((rt) => {
          const active = reportType === rt.id;
          return (
            <button
              key={rt.id}
              type="button"
              onClick={() => setReportType(rt.id)}
              className={`text-left p-3.5 rounded-lg border transition-colors cursor-pointer ${
                active
                  ? "bg-blue-50/70 border-[#2563EB] text-[#142B49]"
                  : "bg-white border-[#E2E8F0] hover:bg-[#F8FAFC] text-[#142B49]"
              }`}
            >
              <div className="text-xs font-bold">{rt.label}</div>
              <div className="text-[11px] text-[#64748B] mt-1 leading-snug">{rt.desc}</div>
            </button>
          );
        })}
      </div>

      {/* Filters */}
      <div className="bg-white rounded-lg border border-[#E2E8F0] p-4 shadow-sm grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 text-xs">
        <label className="space-y-1">
          <span className="font-semibold text-[#334155]">From Date</span>
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="w-full h-9 px-2.5 rounded-lg border border-[#CBD5E1]"
          />
        </label>
        <label className="space-y-1">
          <span className="font-semibold text-[#334155]">To Date</span>
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="w-full h-9 px-2.5 rounded-lg border border-[#CBD5E1]"
          />
        </label>
        <label className="space-y-1">
          <span className="font-semibold text-[#334155]">Status</span>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="w-full h-9 px-2.5 rounded-lg border border-[#CBD5E1] bg-white"
          >
            {STATUS_OPTIONS.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1">
          <span className="font-semibold text-[#334155]">Department</span>
          <select
            value={departmentId}
            onChange={(e) => setDepartmentId(e.target.value)}
            className="w-full h-9 px-2.5 rounded-lg border border-[#CBD5E1] bg-white"
          >
            <option value="ALL">All Departments</option>
            {departments.map((d) => (
              <option key={d.department_id} value={d.department_id}>
                {d.department_name}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1">
          <span className="font-semibold text-[#334155]">Regional Taluka</span>
          <select
            value={taluka}
            onChange={(e) => setTaluka(e.target.value)}
            className="w-full h-9 px-2.5 rounded-lg border border-[#CBD5E1] bg-white"
          >
            <option value="ALL">All Talukas</option>
            {talukas.map((tk) => (
              <option key={tk} value={tk}>
                {tk}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1">
          <span className="font-semibold text-[#334155]">Priority</span>
          <select
            value={priority}
            onChange={(e) => setPriority(e.target.value)}
            className="w-full h-9 px-2.5 rounded-lg border border-[#CBD5E1] bg-white"
          >
            <option value="ALL">All Priorities</option>
            <option value="CRITICAL">CRITICAL</option>
            <option value="HIGH">HIGH</option>
            <option value="MEDIUM">MEDIUM</option>
            <option value="LOW">LOW</option>
          </select>
        </label>
      </div>

      {error && (
        <div className="p-4 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-900">
          {error}
        </div>
      )}

      {/* Preview Table */}
      <div className="bg-white rounded-lg border border-[#E2E8F0] p-5 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-[#142B49]">
              {preview?.title ?? "Report Data Preview"}
            </h2>
            <p className="text-xs text-[#64748B]">
              {preview ? `${preview.totalRows} matching database row(s) ready for export (PII masked).` : "Loading..."}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadPreview()}
            className="h-8 inline-flex items-center gap-1.5 px-3 rounded-lg border border-[#CBD5E1] bg-white text-xs font-semibold text-[#142B49] cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh Preview
          </button>
        </div>

        {loading && !preview ? (
          <div className="h-44 rounded-lg bg-slate-100 animate-pulse" />
        ) : !preview || preview.rows.length === 0 ? (
          <EmptyStateCard
            icon={FileText}
            title="No records match the selected filters"
            description="Clear or widen date, status, department, or taluka filters to generate report rows."
          />
        ) : (
          <div className="overflow-x-auto border border-[#E2E8F0] rounded-md max-h-[520px]">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8FAFC] text-[#64748B] border-b border-[#E2E8F0] sticky top-0">
                <tr>
                  {preview.headers.map((h) => (
                    <th key={h} className="p-2.5 whitespace-nowrap font-semibold">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {preview.rows.slice(0, 100).map((row, idx) => (
                  <tr key={idx} className="hover:bg-[#F8FAFC]">
                    {row.map((cell, cIdx) => (
                      <td key={cIdx} className="p-2.5 text-[#334155] whitespace-nowrap max-w-[260px] truncate">
                        {String(cell)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {preview && preview.rows.length > 100 && (
          <p className="text-[11px] text-[#64748B]">
            Showing first 100 rows in preview; all {preview.totalRows} rows are included in CSV, Excel, and PDF exports.
          </p>
        )}
      </div>
    </div>
  );
}
