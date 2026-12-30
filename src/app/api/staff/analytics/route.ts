import { NextResponse } from "next/server";
import { getRoleScopedAnalytics } from "@/lib/analytics-ai-service";
import { getSessionContext, isStaffRole } from "@/lib/auth";

export async function GET(req: Request) {
  const session = await getSessionContext();
  if (!isStaffRole(session.role) && session.role !== "DEPT_STAFF") {
    return NextResponse.json({ error: "Forbidden: Staff or Admin access required." }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const gran = searchParams.get("granularity");
  const granularity =
    gran === "daily" || gran === "weekly" || gran === "yearly" ? gran : "monthly";

  const res = await getRoleScopedAnalytics(session, {
    dateFrom: searchParams.get("dateFrom") ?? undefined,
    dateTo: searchParams.get("dateTo") ?? undefined,
    departmentId: searchParams.get("departmentId") ?? undefined,
    categoryId: searchParams.get("categoryId") ?? undefined,
    priority: searchParams.get("priority") ?? undefined,
    status: searchParams.get("status") ?? undefined,
    slaStatus: searchParams.get("slaStatus") ?? undefined,
    city: searchParams.get("city") ?? undefined,
    taluka: searchParams.get("taluka") ?? undefined,
    granularity,
  });

  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return NextResponse.json(res);
}
