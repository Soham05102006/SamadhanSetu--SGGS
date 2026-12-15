import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { getDepartmentMapData } from "@/lib/map-service";

export async function GET(req: Request) {
  const session = await getSessionContext();
  const { searchParams } = new URL(req.url);

  const res = getDepartmentMapData(session, {
    departmentId: searchParams.get("departmentId") ?? undefined,
    categoryId: searchParams.get("categoryId") ?? undefined,
    status: searchParams.get("status") ?? undefined,
    slaRisk: searchParams.get("slaRisk") ?? undefined,
    confirmedIncidentsOnly: searchParams.get("confirmedIncidentsOnly") === "true",
    dateFrom: searchParams.get("dateFrom") ?? undefined,
    dateTo: searchParams.get("dateTo") ?? undefined,
  });

  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return NextResponse.json(res);
}

