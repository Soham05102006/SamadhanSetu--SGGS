import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { exportStaffTasksCsv } from "@/lib/field-staff-service";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const session = await getSessionContext();
  const { searchParams } = new URL(req.url);
  const res = await exportStaffTasksCsv(session, {
    status: searchParams.get("status") ?? undefined,
    priority: searchParams.get("priority") ?? undefined,
    dateFrom: searchParams.get("dateFrom") ?? undefined,
    dateTo: searchParams.get("dateTo") ?? undefined,
  });
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.httpStatus });

  return new NextResponse(res.csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="samadhansetu-staff-tasks-${new Date().toISOString().slice(0, 10)}.csv"`,
    },
  });
}
