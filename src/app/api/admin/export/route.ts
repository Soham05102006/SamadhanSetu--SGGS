import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { listGrievances, recordSystemAuditEvent } from "@/lib/grievance-service";

function csvCell(v: unknown): string {
  const s = String(v ?? "").replace(/"/g, '""');
  return `"${s}"`;
}

export async function GET(req: Request) {
  const session = await getSessionContext();
  if (session.role !== "ADMIN") {
    return NextResponse.json(
      { error: "Forbidden: explicit Admin role required." },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(req.url);
  const res = await listGrievances(session, {
    status: searchParams.get("status") ?? undefined,
    departmentId: searchParams.get("departmentId") ?? undefined,
    categoryId: searchParams.get("categoryId") ?? undefined,
    priority: searchParams.get("priority") ?? undefined,
    slaRisk: searchParams.get("slaRisk") ?? undefined,
    taluka: searchParams.get("taluka") ?? undefined,
    language: searchParams.get("language") ?? undefined,
    dateFrom: searchParams.get("dateFrom") ?? undefined,
    dateTo: searchParams.get("dateTo") ?? undefined,
    humanReviewOnly: searchParams.get("humanReviewOnly") === "true" ? true : undefined,
    quarantined:
      searchParams.get("quarantined") === "true"
        ? true
        : searchParams.get("quarantined") === "false"
          ? false
          : undefined,
    search: searchParams.get("search") ?? undefined,
    page: 1,
    pageSize: 100,
  });

  const headers = [
    "grievance_id",
    "submission_date",
    "department_id",
    "category_id",
    "subcategory",
    "status",
    "priority",
    "sla_risk_level",
    "language",
    "taluka",
    "locality_masked_if_sensitive",
    "incident_id",
    "sensitive",
    "identity_hiding",
  ];

  const rows = res.items.map((g) => [
    g.grievance_id,
    g.submission_date,
    g.department_id,
    g.category_id,
    g.subcategory,
    g.status,
    g.priority,
    g.sla_risk_level,
    g.language,
    g.broad_location_taluka,
    g.sensitive || g.identity_hiding ? "Protected (Policy Masked)" : g.broad_location_locality,
    g.incident_id ?? "",
    g.sensitive ? "true" : "false",
    g.identity_hiding ? "true" : "false",
  ]);

  const csv = [headers.map(csvCell).join(","), ...rows.map((r) => r.map(csvCell).join(","))].join("\n");

  await recordSystemAuditEvent({
    module: "ADMIN_EXPORT",
    targetId: "CSV_EXPORT",
    session,
    action: "EXPORT_PRIVACY_SAFE_CSV",
    reason: `Exported ${res.items.length} privacy-safe grievance rows (max 100 per export)`,
    details: { rowCount: res.items.length, totalMatched: res.total },
  });

  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="samadhansetu-admin-export-masked.csv"',
    },
  });
}

