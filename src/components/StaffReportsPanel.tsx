"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Download, FileSpreadsheet, FileText, RefreshCw } from "lucide-react";
import { cachedFetchJson, invalidateClientCache } from "@/lib/client-cache";
import type { ReportType } from "@/lib/reports-service";
import type { CategoryRecord, DepartmentRecord, SessionContext } from "@/lib/types";

interface ReportPreviewPayload {
  ok: true;
  reportType: ReportType;
  title: string;
  headers: string[];
  rows: Array<Array<string | number>>;
  totalRows: number;
}

export function StaffReportsPanel({
  session,
  departments,
  categories,
  talukas,
}: {
  session: SessionContext;
  departments: DepartmentRecord[];
  categories: CategoryRecord[];
  talukas: string[];
}) {
  const isCatOfficer = session.role === "CATEGORY_OFFICER";
  const isDeptOfficer = session.role === "DEPT_OFFICER";

  const [reportType, setReportType] = useState<ReportType>("complaints");
  const [categoryId, setCategoryId] = useState("ALL");
  const [status, setStatus] = useState("ALL");
  const [priority, setPriority] = useState("ALL");
  const [slaStatus, setSlaStatus] = useState("ALL");
  const [taluka, setTaluka] = useState("ALL");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<ReportPreviewPayload | null>(null);

  const buildParams = useCallback(
    (format: string) => {
      const params = new URLSearchParams({ reportType, format });
      if (categoryId !== "ALL") params.set("categoryId", categoryId);
      if (status !== "ALL") params.set("status", status);
      if (priority !== "ALL") params.set("priority", priority);
      if (slaStatus !== "ALL") params.set("slaStatus", slaStatus);
      if (taluka !== "ALL") params.set("taluka", taluka);
      if (dateFrom) params.set("dateFrom", dateFrom);
      if (dateTo) params.set("dateTo", dateTo);
      return params.toString();
    },
    [reportType, categoryId, status, priority, slaStatus, taluka, dateFrom, dateTo]
  );

  const loadPreview = useCallback(async (force = false) => {
    setLoading(true);
    setError(null);
    try {
      const url = `/api/staff/reports?${buildParams("json")}`;
      if (force) invalidateClientCache("/api/staff/reports");
      const json = await cachedFetchJson<ReportPreviewPayload>(url, 30_000);
      setData(json);
    } catch {
      setError("Network error while loading report preview.");
    } finally {
      setLoading(false);
    }
  }, [buildParams]);

  useEffect(() => {
    void loadPreview();
  }, [loadPreview]);

  const reportPresets = isCatOfficer
    ? [
        { id: "complaints", label: "Category-wise Complaint Report", apply: () => { setReportType("complaints"); setStatus("ALL"); setPriority("ALL"); setSlaStatus("ALL"); } },
        { id: "pending", label: "Pending Complaints", apply: () => { setReportType("complaints"); setStatus("Submitted"); setPriority("ALL"); setSlaStatus("ALL"); } },
        { id: "resolved", label: "Resolved Complaints", apply: () => { setReportType("complaints"); setStatus("Resolved"); setPriority("ALL"); setSlaStatus("ALL"); } },
        { id: "critical", label: "Critical Complaints", apply: () => { setReportType("complaints"); setStatus("ALL"); setPriority("CRITICAL"); setSlaStatus("ALL"); } },
        { id: "overdue", label: "Overdue Complaints", apply: () => { setReportType("complaints"); setStatus("ALL"); setPriority("ALL"); setSlaStatus("BREACHED"); } },
        { id: "sla", label: "SLA Performance Report", apply: () => { setReportType("sla"); setStatus("ALL"); setPriority("ALL"); setSlaStatus("ALL"); } },
        { id: "regional", label: "Location-wise Report", apply: () => { setReportType("regional"); setStatus("ALL"); setPriority("ALL"); setSlaStatus("ALL"); } },
      ]
    : [
        { id: "complaints", label: "Departmental Complaint Report", apply: () => { setReportType("complaints"); setStatus("ALL"); setPriority("ALL"); setSlaStatus("ALL"); } },
        { id: "pending", label: "Pending Complaints", apply: () => { setReportType("complaints"); setStatus("Submitted"); setPriority("ALL"); setSlaStatus("ALL"); } },
        { id: "resolved", label: "Resolved Complaints", apply: () => { setReportType("complaints"); setStatus("Resolved"); setPriority("ALL"); setSlaStatus("ALL"); } },
        { id: "critical", label: "Critical Complaints", apply: () => { setReportType("complaints"); setStatus("ALL"); setPriority("CRITICAL"); setSlaStatus("ALL"); } },
        { id: "overdue", label: "Overdue Complaints", apply: () => { setReportType("complaints"); setStatus("ALL"); setPriority("ALL"); setSlaStatus("BREACHED"); } },
        { id: "sla", label: "SLA Performance Report", apply: () => { setReportType("sla"); setStatus("ALL"); setPriority("ALL"); setSlaStatus("ALL"); } },
        { id: "regional", label: "Location-wise Report", apply: () => { setReportType("regional"); setStatus("ALL"); setPriority("ALL"); setSlaStatus("ALL"); } },
        { id: "officers", label: "Departmental Workload Report", apply: () => { setReportType("officers"); setStatus("ALL"); setPriority("ALL"); setSlaStatus("ALL"); } },
      ];

  return (
    <div className="space-y-5">
      <div className="bg-white rounded-xl border border-[#E2E8F0] p-4 sm:p-5 shadow-2xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-[#142B4A] flex items-center gap-2">
              <FileText className="w-5 h-5 text-[#2563EB]" />
              {isCatOfficer
                ? "Category Grievance Officer Reports & Export"
                : isDeptOfficer
                  ? `Departmental Reports (${departments[0]?.department_name || session.departmentIds?.join(", ") || "Department"})`
                  : "Role-Scoped Reports & Export"}
            </h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              {isCatOfficer
                ? `Exports strictly contain records from your ${categories.length} assigned category(ies) with PII masked.`
                : "Exports strictly contain records from your assigned department with PII masked."}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={`/api/staff/reports?${buildParams("csv")}`}
              className="h-9 px-3 rounded-lg bg-[#142B4A] hover:bg-[#1D3B63] text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" /> CSV
            </a>
            <a
              href={`/api/staff/reports?${buildParams("xlsx")}`}
              className="h-9 px-3 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" /> Excel (XLSX)
            </a>
            <a
              href={`/api/staff/reports?${buildParams("pdf")}`}
              className="h-9 px-3 rounded-lg bg-rose-700 hover:bg-rose-800 text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <FileText className="w-3.5 h-3.5" /> PDF
            </a>
            <button
              type="button"
              onClick={() => void loadPreview()}
              className="h-9 px-3 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] text-xs font-semibold text-[#142B4A] inline-flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              Refresh
            </button>
          </div>
        </div>

        {/* Report Type Quick Presets */}
        <div className="flex flex-wrap gap-1.5">
          {reportPresets.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={p.apply}
              className="px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-[#142B4A] transition"
            >
              {p.label}
            </button>
          ))}
        </div>

        {/* Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-2.5 text-xs">
          <select
            aria-label="Report category filter"
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            className="w-full h-9 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 text-[#172B4D]"
          >
            <option value="ALL">All Scoped Categories ({categories.length})</option>
            {categories.map((c) => (
              <option key={c.category_id} value={c.category_id}>
                {c.category_id}: {c.subcategory}
              </option>
            ))}
          </select>

          <select
            aria-label="Report status filter"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="w-full h-9 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 text-[#172B4D]"
          >
            <option value="ALL">All Statuses</option>
            <option value="Submitted">Submitted</option>
            <option value="In Progress">In Progress</option>
            <option value="Grievance Officer Review">Grievance Officer Review</option>
            <option value="Needs Info">Needs Info</option>
            <option value="Disputed">Disputed</option>
            <option value="Resolved">Resolved</option>
            <option value="Closed">Closed</option>
          </select>

          <select
            aria-label="Report priority filter"
            value={priority}
            onChange={(e) => setPriority(e.target.value)}
            className="w-full h-9 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 text-[#172B4D]"
          >
            <option value="ALL">All Priorities</option>
            <option value="CRITICAL">CRITICAL</option>
            <option value="HIGH">HIGH</option>
            <option value="MEDIUM">MEDIUM</option>
            <option value="LOW">LOW</option>
          </select>

          <select
            aria-label="Report SLA filter"
            value={slaStatus}
            onChange={(e) => setSlaStatus(e.target.value)}
            className="w-full h-9 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 text-[#172B4D]"
          >
            <option value="ALL">All SLA States</option>
            <option value="BREACHED">SLA Breached</option>
            <option value="AT_RISK">High Risk</option>
            <option value="ON_TRACK">Within SLA</option>
          </select>

          <select
            aria-label="Report taluka filter"
            value={taluka}
            onChange={(e) => setTaluka(e.target.value)}
            className="w-full h-9 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 text-[#172B4D]"
          >
            <option value="ALL">All Talukas</option>
            {talukas.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>

          <input
            type="date"
            aria-label="Report date from"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="w-full h-9 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 text-[#172B4D]"
          />
          <input
            type="date"
            aria-label="Report date to"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="w-full h-9 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 text-[#172B4D]"
          />
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">{error}</div>
      )}

      {/* Report Preview Table */}
      <div className="bg-white rounded-xl border border-[#E2E8F0] overflow-hidden shadow-2xs">
        <div className="px-4 py-3 bg-[#F8FAFC] border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-bold text-[#142B4A]">
            {data?.title ?? "Report Preview"}
          </span>
          <span className="text-[#64748B] tabular-nums">
            {data ? `${data.totalRows} record(s) in authorized scope` : ""}
          </span>
        </div>
        {loading && !data ? (
          <div className="p-8 text-center text-xs text-[#64748B]">Generating report preview...</div>
        ) : !data || data.rows.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#64748B]">
            No records match your selected report filters within your authorized scope.
          </div>
        ) : (
          <div className="overflow-x-auto max-h-[520px]">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8FAFC] text-[#64748B] border-b border-[#E2E8F0] sticky top-0">
                <tr>
                  {data.headers.map((h) => (
                    <th key={h} className="px-3 py-2.5 font-semibold whitespace-nowrap">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.rows.slice(0, 100).map((row, idx) => (
                  <tr key={idx} className="hover:bg-slate-50">
                    {row.map((cell, cIdx) => (
                      <td key={cIdx} className="px-3 py-2 text-[#172B4D] whitespace-nowrap">
                        {String(cell)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
