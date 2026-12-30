import { NextRequest, NextResponse } from "next/server";
import { getEffectiveCatScope, getEffectiveDeptScope, getSessionContext, isStaffRole } from "@/lib/auth";
import { getDepartmentMapData } from "@/lib/map-service";

export async function GET(req: NextRequest) {
  const session = await getSessionContext();
  if (!session.isAuthenticated || !session.userId) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }
  if (!isStaffRole(session.role) && session.role !== "DEPT_STAFF" && session.role !== "CITIZEN") {
    return NextResponse.json({ error: "Forbidden: authorized access required" }, { status: 403 });
  }

  const sp = req.nextUrl.searchParams;
  const reqDept = sp.get("departmentId") || "ALL";
  const reqCat = sp.get("categoryId") || "ALL";

  if (session.role === "DEPT_OFFICER" && reqDept !== "ALL") {
    const deptScope = getEffectiveDeptScope(session);
    if (!deptScope.includes(reqDept)) {
      return NextResponse.json({ error: "Forbidden: department outside your assigned scope." }, { status: 403 });
    }
  }
  if (session.role === "CATEGORY_OFFICER") {
    if (reqDept !== "ALL") {
      return NextResponse.json({ error: "Forbidden: Category Grievance Officers cannot filter by arbitrary department." }, { status: 403 });
    }
    if (reqCat !== "ALL") {
      const catScope = getEffectiveCatScope(session);
      if (!catScope.includes(reqCat)) {
        return NextResponse.json({ error: "Forbidden: category outside your assigned scope." }, { status: 403 });
      }
    }
  }
  try {
    const rawBbox = sp.get("bbox");
    let bbox: { minLng: number; minLat: number; maxLng: number; maxLat: number } | undefined;
    if (rawBbox) {
      const parts = rawBbox.split(",").map(Number);
      if (parts.length === 4 && parts.every((n) => Number.isFinite(n))) {
        bbox = { minLng: parts[0], minLat: parts[1], maxLng: parts[2], maxLat: parts[3] };
      }
    }
    const rawLimit = sp.get("limit");
    const limit = rawLimit ? Number(rawLimit) : undefined;

    const data = await getDepartmentMapData(session, {
      departmentId: sp.get("departmentId") || "ALL",
      categoryId: sp.get("categoryId") || "ALL",
      status: sp.get("status") || "ALL",
      slaRisk: sp.get("slaRisk") || "ALL",
      slaState: sp.get("slaState") || "ALL",
      priority: sp.get("priority") || "ALL",
      city: sp.get("city") || "ALL",
      taluka: sp.get("taluka") || "ALL",
      locality: sp.get("locality") || "ALL",
      assignedOfficerId: sp.get("assignedOfficerId") || "ALL",
      confirmedIncidentsOnly: sp.get("confirmedIncidentsOnly") === "true",
      dateFrom: sp.get("dateFrom") || undefined,
      dateTo: sp.get("dateTo") || undefined,
      bbox,
      limit: limit && Number.isFinite(limit) ? limit : undefined,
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
