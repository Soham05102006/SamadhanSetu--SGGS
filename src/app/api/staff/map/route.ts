import { NextRequest, NextResponse } from "next/server";
import { getSessionContext, isStaffRole } from "@/lib/auth";
import { getDepartmentMapData } from "@/lib/map-service";

export async function GET(req: NextRequest) {
  const session = await getSessionContext();
  if (!isStaffRole(session.role)) {
    return NextResponse.json({ error: "Forbidden: staff access required" }, { status: 403 });
  }

  const sp = req.nextUrl.searchParams;
  try {
    const data = getDepartmentMapData(session, {
      departmentId: sp.get("departmentId") || "ALL",
      categoryId: sp.get("categoryId") || "ALL",
      status: sp.get("status") || "ALL",
      slaRisk: sp.get("slaRisk") || "ALL",
      slaState: sp.get("slaState") || "ALL",
      priority: sp.get("priority") || "ALL",
      taluka: sp.get("taluka") || "ALL",
      confirmedIncidentsOnly: sp.get("confirmedIncidentsOnly") === "true",
      dateFrom: sp.get("dateFrom") || undefined,
      dateTo: sp.get("dateTo") || undefined,
    });
    return NextResponse.json(data);
  } catch (err) {
    if (err instanceof Error && err.message === "FORBIDDEN_MAP_ACCESS") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    console.error("Map data error:", err);
    return NextResponse.json({ error: "Failed to load map data" }, { status: 500 });
  }
}
