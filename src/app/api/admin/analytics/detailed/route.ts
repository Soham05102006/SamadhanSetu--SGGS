import { NextResponse } from "next/server";
import { getDetailedAnalytics } from "@/lib/analytics-ai-service";
import { getSessionContext } from "@/lib/auth";

export async function GET(req: Request) {
  const session = await getSessionContext();
  const { searchParams } = new URL(req.url);
  const granularityParam = searchParams.get("granularity");
  const granularity = granularityParam === "yearly" ? "yearly" : "monthly";

  const res = await getDetailedAnalytics(session, {
    dateFrom: searchParams.get("dateFrom") ?? undefined,
    dateTo: searchParams.get("dateTo") ?? undefined,
    departmentId: searchParams.get("departmentId") ?? undefined,
    categoryId: searchParams.get("categoryId") ?? undefined,
    priority: searchParams.get("priority") ?? undefined,
    status: searchParams.get("status") ?? undefined,
    assignedOfficerId: searchParams.get("assignedOfficerId") ?? undefined,
    taluka: searchParams.get("taluka") ?? undefined,
    granularity,
  });
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return NextResponse.json(res);
}
