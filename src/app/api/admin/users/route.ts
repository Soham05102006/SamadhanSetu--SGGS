import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { buildCsvBuffer, buildXlsxBuffer } from "@/lib/export-utils";
import { recordSystemAuditEvent } from "@/lib/grievance-service";
import { getCitizenOverviewStats, listCitizens } from "@/lib/user-management-service";

export async function GET(req: Request) {
  const session = await getSessionContext();
  const { searchParams } = new URL(req.url);
  const filter = searchParams.get("filter") ?? "ALL";
  const verificationStatus = searchParams.get("verificationStatus") ?? "ALL";
  const accountStatus = searchParams.get("accountStatus") ?? "ALL";
  const district = searchParams.get("district") ?? "ALL";
  const taluka = searchParams.get("taluka") ?? "ALL";
  const datePreset = searchParams.get("datePreset") ?? "ALL";
  const dateFrom = searchParams.get("dateFrom") ?? undefined;
  const dateTo = searchParams.get("dateTo") ?? undefined;
  const flaggedOnly = searchParams.get("flaggedOnly") === "true";
  const q = searchParams.get("q") ?? undefined;
  const sortBy = searchParams.get("sortBy") ?? "created_at";
  const sortDir = searchParams.get("sortDir") ?? "desc";
  const idsParam = searchParams.get("ids");
  const ids = idsParam
    ? idsParam
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
    : undefined;
  const exportFormat = searchParams.get("export");
  const page = Number(searchParams.get("page") ?? 1);
  const pageSize = exportFormat ? 100 : Number(searchParams.get("pageSize") ?? 10);

  if (exportFormat === "csv" || exportFormat === "xlsx") {
    const exportRes = await listCitizens(session, {
      filter,
      verificationStatus,
      accountStatus,
      district,
      taluka,
      datePreset,
      dateFrom,
      dateTo,
      flaggedOnly,
      q,
      sortBy,
      sortDir,
      ids,
      page: 1,
      pageSize: 100,
    });
    if (!exportRes.ok) {
      return NextResponse.json({ error: exportRes.error }, { status: exportRes.httpStatus });
    }

    const headers = [
      "Citizen ID",
      "Name",
      "Email",
      "Mobile (Masked)",
      "District",
      "Taluka",
      "Status",
      "Verification Status",
      "Total Complaints",
      "Registration Date",
    ];
    const rows = exportRes.items.map((c) => [
      c.user_id,
      c.full_name,
      c.email_demo,
      c.mobile_masked,
      c.district,
      c.taluka,
      c.display_status,
      c.verification_status,
      c.total_complaints,
      c.created_at.slice(0, 10),
    ]);

    await recordSystemAuditEvent({
      module: "USER_DIRECTORY",
      targetId: `CITIZEN_EXPORT_${exportFormat.toUpperCase()}`,
      session,
      action: `EXPORT_CITIZENS_${exportFormat.toUpperCase()}`,
      reason: `Exported ${rows.length} citizen directory records`,
      details: { count: rows.length, idsCount: ids?.length ?? 0 },
    });

    if (exportFormat === "xlsx") {
      const buf = buildXlsxBuffer("Citizen Directory", headers, rows);
      return new NextResponse(new Uint8Array(buf), {
        status: 200,
        headers: {
          "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": 'attachment; filename="samadhan-citizen-directory.xlsx"',
        },
      });
    }

    const csvBuf = buildCsvBuffer(headers, rows);
    return new NextResponse(new Uint8Array(csvBuf), {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="samadhan-citizen-directory.csv"',
      },
    });
  }

  const [statsRes, listRes] = await Promise.all([
    getCitizenOverviewStats(session),
    listCitizens(session, {
      filter,
      verificationStatus,
      accountStatus,
      district,
      taluka,
      datePreset,
      dateFrom,
      dateTo,
      flaggedOnly,
      q,
      sortBy,
      sortDir,
      page,
      pageSize,
    }),
  ]);
  if (!statsRes.ok) {
    return NextResponse.json({ error: statsRes.error }, { status: statsRes.httpStatus });
  }
  if (!listRes.ok) {
    return NextResponse.json({ error: listRes.error }, { status: listRes.httpStatus });
  }

  return NextResponse.json({
    stats: statsRes.stats,
    recentVerifications: statsRes.recentVerifications,
    recentSuspensions: statsRes.recentSuspensions,
    ...listRes,
  });
}
