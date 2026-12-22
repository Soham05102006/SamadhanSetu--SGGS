import { NextResponse } from "next/server";
import { getSessionContext, isStaffRole } from "@/lib/auth";
import { buildCsvBuffer, buildPdfBuffer, buildXlsxBuffer } from "@/lib/export-utils";
import { auditReportExport, generateReportData, type ReportType } from "@/lib/reports-service";

const VALID_TYPES = new Set<ReportType>(["complaints", "officers", "departments", "regional", "sla"]);

export async function GET(req: Request) {
  const session = await getSessionContext();
  if (!isStaffRole(session.role)) {
    return NextResponse.json({ error: "Forbidden: Staff or Admin access required." }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const rawType = (searchParams.get("reportType") ?? "complaints") as ReportType;
  const reportType: ReportType = VALID_TYPES.has(rawType) ? rawType : "complaints";
  const format = (searchParams.get("format") ?? "json").toLowerCase();

  const res = await generateReportData(session, {
    reportType,
    dateFrom: searchParams.get("dateFrom") ?? undefined,
    dateTo: searchParams.get("dateTo") ?? undefined,
    status: searchParams.get("status") ?? undefined,
    departmentId: searchParams.get("departmentId") ?? undefined,
    categoryId: searchParams.get("categoryId") ?? undefined,
    slaStatus: searchParams.get("slaStatus") ?? undefined,
    taluka: searchParams.get("taluka") ?? undefined,
    priority: searchParams.get("priority") ?? undefined,
  });

  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }

  if (format === "csv") {
    await auditReportExport(session, reportType, "csv", res.totalRows);
    const buf = buildCsvBuffer(res.headers, res.rows);
    return new NextResponse(new Uint8Array(buf), {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="samadhansetu-${reportType}-report.csv"`,
      },
    });
  }

  if (format === "xlsx") {
    await auditReportExport(session, reportType, "xlsx", res.totalRows);
    const buf = buildXlsxBuffer(reportType, res.headers, res.rows);
    return new NextResponse(new Uint8Array(buf), {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="samadhansetu-${reportType}-report.xlsx"`,
      },
    });
  }

  if (format === "pdf") {
    await auditReportExport(session, reportType, "pdf", res.totalRows);
    const buf = buildPdfBuffer(
      res.title,
      `Generated ${new Date().toISOString().slice(0, 19)}Z by ${session.actorName} (PII Masked)`,
      res.headers,
      res.rows
    );
    return new NextResponse(new Uint8Array(buf), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="samadhansetu-${reportType}-report.pdf"`,
      },
    });
  }

  return NextResponse.json(res);
}
